"""Protocol tests use a test double, not a claim about any provider's accuracy."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services import hub_store, online_execution as oe
from app.services.pipeline import build_analysis, read_system_writing_dfa

QUERY = ("Analyze NVDA and the Nasdaq Composite from November 1 to December 11, 2026. "
         "Compare trading volume, industrial activity, domestic demand, external demand, "
         "WTI prices, US 10-year Treasury yields and risk.")


def example_model(decision):
    def invoke(system, request):
        mid = request["sections"][0]["node_id"]
        ref = request["evidence_catalog"][0]["evidence_id"]
        if system == oe.WRITE:
            return {"content":"Observation "+mid, "summary":"Memory "+mid,
                    "citations":[{"quote":"Observation "+mid, "evidence_ids":[ref]}]}, {}
        assert system == oe.CHECK
        assert request["new_section"] == "Observation "+mid
        assert "Memory S4" in request["previous_summary"]
        assert "Memory S5" not in request["previous_summary"]
        assert [c["predicate"] for c in request["conditions"]] == ["market.price.up", "risk.signal.volatile"]
        return {"supported":[dict(edge_id=eid, reason="Test fixture", evidence_ids=[
                                  next(x["evidence_id"] for x in request["evidence_catalog"]
                                       if x.get("instrument")==("CL=F" if eid=="T010" else "NVDA"))],
                                  quote=request["new_section"]) for eid in decision]}, {}
    return invoke


class OnlineExecutionTests(unittest.TestCase):
    def test_stream_emits_once_and_skips_batch_writer(self):
        from app import main
        from threading import Thread
        from urllib.request import Request, urlopen
        model = example_model(["T011"])
        def reply(profile, system, raw, timeout, temperature):
            obj, _ = model(oe.WRITE if system.startswith(oe.WRITE) else oe.CHECK, json.loads(raw))
            return json.dumps(obj)
        with tempfile.TemporaryDirectory() as tmp, patch.object(hub_store,"DB", Path(tmp)/"run.db"), \
                patch.object(main, "save_run", return_value=10), \
                patch.object(main, "generate_sections", side_effect=AssertionError("batch writer")), \
                patch.object(type(main.settings), "active_generation_profile",
                             return_value={"api_key":"fixture","provider":"test","model":"fixture"}), \
                patch.object(oe.deepseek, "_report_text", side_effect=reply), \
                main.ThreadingHTTPServer(("127.0.0.1",0),main.ApiHandler) as server:
            t=Thread(target=server.serve_forever,daemon=True)
            t.start()
            try:
                data=dict(query=QUERY,language="en",domain="macro",execution_mode="online",
                          remote_embedding=False,data_source="demo",tau=.2)
                req=Request("http://127.0.0.1:%d/api/v1/runs/stream"%server.server_port,
                            data=json.dumps(data).encode(),headers={"Content-Type":"application/json"})
                with urlopen(req,timeout=15) as response:
                    lines=response.read().decode().splitlines()
            finally:
                server.shutdown()
                t.join(2)
            events=[line[7:] for line in lines if line.startswith("event: ")]
            result=json.loads([line[6:] for line in lines if line.startswith("data: ")][-1])
            self.assertEqual(events[-1],"run_completed",str(result.get("error")))
            self.assertEqual(events.count("state_writing_chunk"),5)
            self.assertEqual(events.count("state_checking"),1)
            self.assertTrue(result["ai_used"])
            self.assertEqual(result["analysis"]["runtime"]["execution_mode"],"online")
            self.assertNotIn("S6",result["analysis"]["materials"])

    def execute(self, chosen, query=QUERY):
        events = []
        run = oe.Execution(example_model(chosen), lambda event, data: events.append(
            (event, data.get("state_id", data.get("from_state")))))
        with tempfile.TemporaryDirectory() as tmp, patch.object(hub_store, "DB", Path(tmp)/"store.db"), \
                patch("app.services.equity_macro.prepare", side_effect=AssertionError("legacy adapter")), \
                patch("query_processing.select_execution_path", side_effect=AssertionError("preselected path")):
            result = build_analysis(query, .2, {"domain":"macro","data_source":"demo",
                                    "remote_embedding":False,"language":"en"}, online=run)
        return result, events

    def test_write_precedes_check_and_unvisited_state_is_not_retrieved(self):
        result, events = self.execute(["T011"])
        self.assertEqual(result["run_status"],"COMPLETED")
        self.assertEqual(result["subdfa"]["node_ids"],["S0","S1","S2","S4","S5","S7"])
        self.assertNotIn(("state_retrieving","S6"), events)
        self.assertNotIn("S6",result["materials"])
        self.assertEqual([key for key,mid in events if mid=="S5"],[
            "state_retrieving","state_evidence_bound","state_writing","state_writing_chunk",
            "state_checking","state_transition_checked"])
        self.assertEqual(result["runtime"]["state_model_calls"],6)
        self.assertEqual(result["report_sections"][-1]["node_id"],"S7")
        self.assertTrue(all(s["citations"] for s in result["report_sections"]))

    def test_frequency_tie_break_uses_all_supported_ids(self):
        result, _ = self.execute(["T011","T010"], QUERY.replace("November 1 to December 11","November 23 to December 2"))
        self.assertIn("S6",result["execution_order"])
        self.assertEqual(result["evidence_steps"][-3]["decision"]["edge_id"],"T010")
        self.assertEqual(result["runtime"]["state_model_calls"],7)

    def test_invalid_or_absent_decision_stops_after_the_draft(self):
        for choices in [[],["unknown"],["T011","T011"],["T010"]]:
            result, events = self.execute(choices)
            self.assertEqual(result["report_status"],"blocked")
            self.assertEqual(result["report_sections"][-1]["node_id"],"S5")
            self.assertIsNone(result["evidence_steps"][-1]["next_state_id"])
            self.assertNotIn(("state_retrieving","S7"),events)

    def test_no_evidence_no_section(self):
        graph = {"nodes":[dict(id="a",type="leaf",label="Empty")],"edges":[]}
        run = oe.Execution(lambda *args: self.fail("model cannot run without evidence"))
        run.execute(graph, "a", lambda *args: [], "q","","","en",{})
        self.assertEqual(run.stop["code"],"no_evidence")
        self.assertFalse(run.sections)

    def test_explicit_property_match_is_preserved(self):
        graph = read_system_writing_dfa("macro", "en")["template"]
        sub = oe.candidates(graph,"S0",[{"id":"S3"},{"id":"S7"}],False)
        self.assertIn("S3",[n["id"] for n in sub["nodes"]])
        self.assertTrue(any(e["predicate"]=="market.price.present" for e in sub["edges"]))

    def test_no_untraceable_support_or_wrong_numeric_test(self):
        edge = dict(id="x",target="b",label="NVDA.pct_change > 0%",
                    condition_label="NVDA.pct_change > 0%")
        card = dict(catalog_id="E1",instrument="NVDA",status="found",key_metrics={"pct_change":-2})
        row = dict(edge_id="x",quote="fell",reason="fixture",evidence_ids=["E1"])
        args = ("NVDA fell", [{"evidence_id":"E1"}], [card])
        self.assertIsNone(oe.choose([edge],[row],*args)[0])
        for invalid in [dict(row,evidence_ids=["E99"]),dict(row,quote="rose")]:
            with self.assertRaises(ValueError):
                oe.choose([edge],[invalid],*args)

    def test_bounded_memory(self):
        graph={"nodes":[dict(id=str(i),label="Test",type="leaf") for i in range(5)],
               "edges":[dict(id=str(i),source=str(i),target=str(i+1),label="continue") for i in range(4)]}
        def write(system, payload):
            self.assertEqual(system,oe.WRITE)
            self.assertLessEqual(len(payload["previous_summary"]),oe.MEMORY)
            return {"content":"Data","summary":"x"*800},{}
        run=oe.Execution(write)
        run.execute(graph,"0",lambda *args:[dict(status="found",records=[{"value":1}])],
                    "q","","","en",dict(min=10,max=20,unit="words"))
        self.assertEqual(len(run.sections),5)
        self.assertEqual(len(run.steps[-1]["summary_in"]),oe.MEMORY)
