"""Browser smoke test. Install Playwright and Chromium separately. No provider access."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

FRONT = Path(__file__).resolve().parents[1] / "frontend"
SITE = "https://autologic.example.invalid/"
ENDPOINT = "https://model.example.invalid/v1"
calls = []


def serve(route):
    req = route.request
    if req.url.startswith(SITE):
        path = FRONT / req.url.split("?")[0][len(SITE):]
        if path.resolve().parent == FRONT and path.is_file():
            return route.fulfill(path=path)
    if req.url == ENDPOINT + "/chat/completions":
        data = json.loads(req.post_data_json["messages"][1]["content"])
        calls.append(data)
        if "conditions" in data:
            assert data["new_section"] == "Current External Demand"
            assert "Domestic Demand" in data["previous_summary"]
            assert len(data["conditions"]) == 2
            output = {"supported":[{"edge_id":"T011","quote":data["new_section"],
                                    "evidence_ids":["E2"],"reason":"Test response"}]}
        else:
            output = {"content":"Current " + data["state"], "ids":[data["evidence"][0]["id"]]}
        return route.fulfill(headers={"Access-Control-Allow-Origin": "*"},
                             json={"choices":[{"message":{"content":json.dumps(output)}}]})
    route.abort()


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.route("**/*", serve)
        page.goto(SITE + "execute.html")
        def complete():
            page.locator("#run:enabled").wait_for()
            return page.locator("#path button").all_text_contents()
        assert complete() == ["S0","S1","S2","S4","S5","S7"]
        page.locator("#rise").click()
        assert complete() == ["S0","S1","S2","S4","S5","S6","S7"]
        page.locator("#omit").check()
        page.locator("#run").click()
        assert complete()[-1] == "S5"
        assert "No matching evidence" in page.locator("#status").inner_text()
        page.locator("#full").click()
        complete()
        page.locator("#to").fill("2026-11-03")
        page.locator("#run").click()
        assert complete()[-1] == "S5"
        assert "No supported" in page.locator("#status").inner_text()
        assert not calls
        page.locator("#full").click()
        complete()
        page.locator("#engine").select_option("api")
        page.locator("#endpoint").fill(ENDPOINT)
        page.locator("#model").fill("fixture")
        page.locator("#token").fill("fixture-secret")
        page.on("dialog",lambda dialog: dialog.accept())
        page.locator("#run").click()
        assert complete() == ["S0","S1","S2","S4","S5","S7"]
        assert len(calls) == 6
        assert page.locator("#token").input_value() == ""
        with page.expect_download() as dl:
            page.locator("#export").click()
        raw = dl.value.path().read_text(encoding="utf8")
        assert "fixture-secret" not in raw
        assert [e["phase"] for e in json.loads(raw)["events"] if e["state"]=="S5"] == [
            "Retrieve","Write","Check","Move"]
        assert not errors, errors
        browser.close()
        print("Browser tests passed for both branches, missing evidence, unsupported conditions and mock LLM.")


if __name__ == "__main__":
    main()
