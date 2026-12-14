"""Rebuild the curated writing library from original HTML and sidecar .url.txt files.
Run: python scripts/build_writing_library.py <sample-folder>   (beautifulsoup4)
Original documents stay outside the application. Published outlines are not fact sources.
"""
import argparse
from collections import Counter
from datetime import datetime
import hashlib
import json
from pathlib import Path
import re

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("folder", type=Path)
folder = parser.parse_args().folder
graphs = []
references = {}
manifest = []


def page(key):
    html = (folder / f"{key}.html").read_bytes()
    url = (folder / f"{key}.url.txt").read_text(encoding="utf8").strip()
    assert url.startswith("https://")
    doc = BeautifulSoup(html, "html.parser")
    title = doc.title.get_text(" ", strip=True).split(" | ")[0]
    manifest.append(dict(file=key+".html", title=title, url=url, sha256=hashlib.sha256(html).hexdigest()))
    return doc, dict(key=key, title=title, url=url, path=[], anchors=[])


def step(sample, label, anchor):
    if label not in sample["path"]:
        sample["path"].append(label)
        sample["anchors"].append(anchor)


def add_graph(key, name, category, description, example, skills, samples, *, base="general", method="提取原文标题，按写作目的合并同义章节。"):
    """Frequencies count distinct supporting documents, not occurrences within a document."""
    rules = dict(line.strip().split("|", 1) for line in skills.strip().splitlines())
    paths = [s["path"] for s in samples] or [list(rules)]
    assert all(len(p) >= 4 for p in paths) and set().union(*paths) == set(rules), (key, paths)
    support = Counter()
    transitions = Counter()
    for path in paths:
        support.update(path)
        transitions.update(zip(["入口", *path], path))
    total = len(samples)
    ids = {label: f"S{i}" for i, label in enumerate(["入口", *rules])}
    nodes = []
    for label, node_id in ids.items():
        entry = label == "入口"
        count = total if entry else support[label] if total else 0
        guide = rules.get(label, description)
        nodes.append(dict(id=node_id, label=name+"入口" if entry else label, type="root" if entry else "leaf",
                          level=0 if entry else int(node_id[1:]), parent=None if entry else "S0",
                          children=[], guideline=guide,
                          materials=[] if entry else [guide], support_documents=count,
                          frequency=count/total if total else 0))
    edges = []
    for i, ((a,b), count) in enumerate(transitions.most_common(), 1):
        edges.append(dict(id=f"T{i}", source=ids[a], target=ids[b], priority=i, predicate="TRUE",
                          condition_label=f"转入{b}", support_documents=count if total else 0,
                          frequency=count/total if total else 1, origin="sample" if total else "editorial"))
    for node in nodes:
        node["children"] = [edge["target"] for edge in edges if edge["source"] == node["id"]]
    graphs.append(dict(id="library:"+key, name=name, baseDomain=base, category=category, origin="library",
                       description=description, example=example, method=method, nodes=nodes, edges=edges, samples=samples))
    print(name, len(samples), "documents,",len(nodes)-1,"sections,",len(edges),"edges")


def headings(keys, mapping):
    samples = []
    for key in keys:
        doc,s = page(key)
        for h in doc.select("h1,h2,h3,h4,b,strong"):
            text = " ".join(h.get_text(" ", strip=True).split()).rstrip(":")
            for pattern, label in mapping.items():
                if re.fullmatch(pattern, text, re.I):
                    step(s, label, text)
                    break
        samples.append(s)
    return samples


add_graph("equity", "个股研究", "领域", "从股价表现进入公司经营和财报，结合行业事件与估值条件判断风险。适合研究英伟达等单一公司。",
          "分析 2026-11-13 至 2026-12-11 英伟达 NVDA 的股价表现、基本面、业务变化和重大新闻，说明估值风险。", """
行情回顾|比较区间价格、成交量和波动，注明交易日期与币种。
经营与业务驱动|根据公司披露和新闻梳理产品需求、业务驱动和竞争格局。
财报与盈利质量|区分财报披露日和所属财季，核对营收、净利润和可比口径。
事件与催化因素|按时间核实重大新闻和公司公告，区分相关性与因果关系。
估值与利率敏感性|分析利率与股价关系。缺少每股盈利等输入时不得给出估值倍数或目标价。
风险与跟踪指标|列出可能使判断失效的条件和下一次需要关注的披露。
""", [], method="人工设计的个股研究框架，没有样本频率。")

add_graph("transmission", "宏观因素与个股", "领域", "围绕利率、通胀和政策如何传导到股价展开。适合研究宏观变量与 NVDA 的联动。",
          "对照 2026-11-13 至 2026-12-11 美国 CPI、十年期美债收益率和英伟达 NVDA 股价，分析利率变化可能通过哪些渠道影响估值。", """
宏观环境|核对宏观统计的所属月份与实际公布日。
通胀与利率|比较 CPI、就业和美债收益率，区分基点和百分比。
政策事件|核对政策发布时点和新闻来源，区分政策预期与正式决定。
个股行情对照|用个股价格与宏观利率对齐交易日期，区分同步变化与先后关系。
传导机制与风险|分析利率如何影响折现与需求，列出公司消息等替代解释。
结论与观察条件|总结证据支持的判断，给出可复核的条件。
""", [], base="macro", method="为宏观视角的公司研究人工设计，保留原有宏观 DFA。")

# An explicitly authored, executable decision rule for the paper walkthrough.
add_graph("nvda", "NVDA · 波动归因核查", "领域", "对照纳斯达克综合指数，按 NVDA 区间涨跌选择分析方向，再核查利率、油价和公司披露。演示可选离线快照。",
          "Compare NVDA with the Nasdaq Composite from 2026-11-13 to 2026-12-11. Did rising US 10-year Treasury yields or higher WTI crude prices coincide with the move? Check company news and SEC filings. Separate observations from possible causes.", """
Stock vs. benchmark|Compare NVDA and Nasdaq Composite close-to-close returns on matched dates. Express the difference in percentage points.
Downside review|Use NVDA price records to identify the largest daily decline within the period. Name the two closes.
Upside review|Check the largest daily gain within the period and distinguish it from the period return.
Treasury yields|Compare the first and last available US 10-year yields within the window. Do not substitute the previous day's change or a policy rate.
Oil prices|Compare WTI futures closes over the same window. Do not infer supply disruption or conflict from a price change.
Company disclosures|Check SEC filing dates and forms separately from news. A form code alone cannot establish a personnel change.
Assessment|Test the proposed explanations against the direction of yields and oil. Discuss co-movement without attributing causality.
""", [],method="为演示人工设置两条互斥规则。NVDA 区间收益率为负时检查下跌，否则检查上行。未取得该指标时停止。")
case = graphs[-1]
case.update(nameEn="NVDA · Driver check", descriptionEn="Compare NVDA with the Nasdaq Composite. Follow the return branch, then check yields, oil and company filings.",
            methodEn="Analyst-defined rules. A missing NVDA return stops the run.")
case["nodes"][0]["label"]="NVDA review"
case["edges"]=[]
for a,b,test in [(0,1,""),(1,2,"NVDA.pct_change < 0%"),(1,3,"NVDA.pct_change >= 0%"),
                 (2,4,""),(3,4,""),(4,5,""),(5,6,""),(6,7,"")]:
    case["edges"].append(dict(id=f"NV{a}{b}",source=f"S{a}",target=f"S{b}",condition_label=test or "Continue",
                               predicate=test or "TRUE",priority=b,frequency=1,support_documents=0,origin="editorial"))
for node in case["nodes"]:
    node["children"] = [edge["target"] for edge in case["edges"] if edge["source"]==node["id"]]

who = headings(["whohypertension","whodiabetes","whoasthma","whochronic-obstructive-pulmonary-disease-(copd)"], {
    "重要事实":"疾病负担", "概述":"疾病概述", "影响":"人群影响", "症状":"常见表现",
    "风险因素|病因|起因":"风险因素", "1型糖尿病":"疾病分型", "预防|自我保健|与慢性阻塞性肺病共处":"预防与自我管理",
    "(诊断和)?治疗":"诊疗原则", ".*并发症":"并发症", "世卫组织的(应对|反应)":"公共卫生措施"})
add_graph("medical", "医疗 · 疾病综述", "领域", "面向健康科普和疾病研究。内置 WHO 中文资料覆盖高血压、糖尿病、哮喘和慢阻肺。不能用于个人诊断或开具处方。",
          "依据 WHO 资料撰写高血压综述，说明疾病负担、风险因素、症状和日常管理。", """
疾病负担|用有年份和人群口径的资料说明疾病负担。
疾病概述|解释疾病定义和基本机制，不推断个人诊断。
人群影响|解释疾病对日常生活或服务可及性的影响。
风险因素|区分风险关联和直接病因。
常见表现|概括典型表现，说明仅凭症状判断的局限。
疾病分型|说明主要分型及差异。
诊疗原则|仅讨论公共卫生资料中的一般管理原则，不给出个体处方或剂量。
预防与自我管理|说明可调整因素与长期管理方式。
并发症|说明疾病控制不佳可能影响哪些器官。
公共卫生措施|概括公共卫生机构的行动和适用对象。
""", who)

law = []
for key in ["law18-956","case_usa","law17-571","law18-1150"]:
    doc,s = page(key)
    syllabus = doc.select(".syllabus p")
    ix = next(i for i,p in enumerate(syllabus) if p.get_text(strip=True).startswith("Held"))
    assert ix > 5 and doc.select_one(".opinion") and len(syllabus) > ix+1
    for label, anchor in [("案情与程序","Syllabus · Facts"),("裁判要旨","Syllabus · Held"),
                          ("适用规则","Syllabus · (a)"),("争点与论证","Opinion")]:
        step(s,label,anchor)
    for selector, label in [(".concurrence","协同意见"),(".dissent","反对意见")]:
        if doc.select_one(selector):
            step(s,label,selector[1:].title())
    law.append(s)
add_graph("legal", "法律 · 版权判例分析", "领域", "分析美国最高法院版权判例，区分裁判理由和其他意见。内置四案，可用双方名称或案号检索。不可直接套用中国法。",
          "分析美国最高法院 Google v. Oracle 案中 Java API 的合理使用争议，比较多数意见与反对意见。", """
案情与程序|注明法域、案号和程序背景，区分当事人主张与法院认定。
裁判要旨|说明裁判结论的适用范围，区分案情摘要和判决原文。
适用规则|说明法院采用的版权法规则及适用条件。
争点与论证|将关键事实与规则逐项对应，解释多数意见的理由。
协同意见|单列赞同结论但另行阐述理由的意见。
反对意见|解释分歧点，不把反对意见写成法院裁判。
""", law, method="识别判例摘要、Held、法院意见及单独意见，人工校对各段法律功能。")

add_graph("weather", "天气 · 区域气候回顾", "领域", "按气候月报组织历史数据。接入皖北五市 ERA5，按资料覆盖范围选取章节。历史再分析不能用作未来预报。",
          "请回顾 2023-11-01 至 2024-03-31 安徽皖北五市的气温、降水、降雪与显著天气过程。", """
区域与时段概览|说明城市范围、统计时间和资料性质。
气温变化|按城市和月份比较平均气温，注明摄氏度。
降水与降雪|对照累计降水毫米数和降雪厘米数。
灾害损失|需要独立的灾害损失统计。
显著天气过程|比较单日降水峰值与对应日期。
干旱状况|仅使用独立的干旱监测结果。
后期展望|只采用有明确发布日期和预报时效的预报资料。
""", headings(["noaa1","noaa3","noaa6","noaa10"], {"Key Points":"区域与时段概览","Temperature":"气温变化",
    "Precipitation":"降水与降雪","Billion-Dollar Disasters":"灾害损失","Other Notable Events":"显著天气过程",
    "Drought":"干旱状况","Monthly Outlook":"后期展望"}))

add_graph("ecb", "欧洲央行 · 经济公报", "机构", "从经济活动和物价进入风险评估，再看金融条件和政策决定。归纳自欧洲央行 2025 年四期经济公报的综述部分。",
          "分析 2026-11-13 至 2026-12-11 美国宏观经济，比较就业、CPI、利率与货币政策风险。", """
形势概览|概述宏观环境和评估时点。
经济活动|依据宏观增长与就业指标讨论需求变化。
通胀走势|区分总体 CPI 与核心指标，标明月份。
风险评估|讨论增长与通胀分别面临的风险。
金融与货币条件|根据利率和信贷数据梳理融资条件。
货币政策决定|区分已发布的政策和市场预期。
综合结论|综合宏观数据和风险条件，不代表任何机构发言。
""", headings(["ecb2","ecb4","ecb6","ecb8"], {"Overview":"形势概览","Economic activity":"经济活动",
    "Inflation":"通胀走势","Risk assessment":"风险评估","Financial and monetary conditions":"金融与货币条件",
    "Monetary policy decisions":"货币政策决定","Conclusion":"综合结论"}),base="macro")

add_graph("nvidia", "NVIDIA · 季度业绩公告", "机构", "先列业绩，再谈指引与业务进展，最后交代财务口径。归纳自英伟达 2025 财年第四季度至 2026 财年第三季度公告。",
          "回顾 2025-11-01 至 2025-11-30 英伟达 NVDA 发布的季度财报与业务进展，区分实际业绩和公司指引。", """
季度业绩摘要|按所属财季说明财报营收和净利润。
财务指标对照|按公司披露区分 GAAP 与非 GAAP，不跨口径比较。
业绩指引|只用公司公告中的前瞻信息，注明对应财季。
业务进展|依据新闻和公告说明产品及合作变化。
数据中心业务|核对财报中数据中心业务的表现。
游戏与专业可视化|分别说明相关业务的公司披露，不用总营收代替分部数字。
汽车与机器人|核对公司披露的汽车和机器人业务进展。
财务口径说明|说明财报数据调整与可比性。
""", headings(["nvda1","nvda2","nvda3","nvda4"], {"Q. Fiscal .* Summary":"季度业绩摘要","GAAP":"财务指标对照",
    "Outlook":"业绩指引","Highlights":"业务进展","Data Center":"数据中心业务","Gaming and AI PC":"游戏与专业可视化",
    "Automotive and Robotics":"汽车与机器人","Non-GAAP (Financial )?Measures":"财务口径说明"}))

# Human-coded rhetorical anchors, indexed in #article .col-sm-8 > p, excluding navigation and notes.
speeches = []
for year, indices in {
    2022:{5:"政策目标与问题",7:"经济现状",8:"政策取向",11:"历史经验与框架",18:"总结与观察重点"},
    2023:{3:"政策目标与问题",5:"经济现状",8:"通胀机制",17:"劳动力市场",20:"风险权衡",24:"总结与观察重点"},
    2024:{4:"政策目标与问题",5:"经济现状",8:"劳动力市场",11:"政策取向",13:"通胀机制",33:"总结与观察重点"},
    2025:{4:"政策目标与问题",5:"经济现状",8:"劳动力市场",11:"通胀机制",16:"风险权衡",17:"政策取向",18:"历史经验与框架",35:"总结与观察重点"}
}.items():
    doc,s = page(f"powell{year}")
    ps = doc.select("#article .col-sm-8 > p")
    assert "Powell" in ps[1].text and str(year) in ps[0].text
    s["title"] = str(year)+" · "+s["title"].split(" - Federal")[0]
    for i,label in indices.items():
        step(s,label, f"¶ {i-2} · "+" ".join(ps[i].get_text(" ",strip=True).split())[:40]+"…")
    speeches.append(s)
add_graph("powell", "鲍威尔 · 政策讲话", "作者", "从政策目标出发，权衡就业与通胀，再讨论政策条件。样本限于 2022—2025 年四次杰克逊霍尔讲话，只借鉴论证顺序。",
          "根据 2026-11-13 至 2026-12-11 美国非农就业、CPI 和利率数据，分析美联储如何权衡就业与通胀风险。", """
政策目标与问题|从宏观就业和价格稳定目标切入，不冒用作者身份。
经济现状|用已公布的宏观数据说明当前经济活动。
劳动力市场|结合非农就业与失业率讨论供需状况。
通胀机制|比较 CPI 和核心通胀，分析价格压力来源。
风险权衡|分析操作过早与过晚的双向风险。
政策取向|区分正式政策决定和基于数据的情景分析。
历史经验与框架|仅在宏观证据支持时讨论历史参照和政策框架。
总结与观察重点|说明判断成立的条件与下一步需要观察的宏观数据。
""", speeches,base="macro",method="定位讲话正文并人工标注论证功能，按自然段顺序统计相邻转移。段号从讲话正文首段起算。")

# Reference summaries are bound only to a specifically named topic, never to a whole field.
def reference(s, date, pattern, notes):
    values = notes.strip().splitlines()
    assert len(values)==len(s["path"]), (s["key"], s["path"], values)
    references[s["key"]] = dict(date=date,pattern=pattern,notes=dict(zip(s["path"],values)))


for s, pattern in zip(who, ["高血压|hypertension","糖尿病|diabetes","哮喘|asthma","慢阻肺|慢性阻塞性肺病|COPD"]):
    doc = BeautifulSoup((folder/(s["key"]+".html")).read_bytes(), "html.parser")
    date = datetime.strptime(doc.select_one(".date,.dateTime").get_text(strip=True).split("日")[0], "%Y年%m月%d").date()
    notes = []
    for anchor in s["anchors"]:
        h = next(e for e in doc.select("h2,h3") if e.get_text(strip=True)==anchor)
        text = h.find_next(["li","p"]).get_text(" ",strip=True)
        claim = re.split("(?<=。)",text)[0]
        if claim.endswith(("：",":")):
            claim += "、".join(e.get_text(strip=True).rstrip("。；") for e in h.find_next("ul").select("li")[:3])+"。"
        notes.append(claim)
    reference(s,date.isoformat(),pattern,"\n".join(notes))

reference(law[0],"2021-04-05",r"18[-–]956|(?:Google|谷歌).{0,32}(?:Oracle|甲骨文)|(?:Oracle|甲骨文).{0,32}(?:Google|谷歌)", """
美国最高法院第 18-956 号案涉及 Google 在 Android 中使用部分 Java SE API 声明代码。联邦巡回上诉法院推翻了陪审团关于合理使用的裁决。
最高法院在假设相关代码受到版权保护的前提下认定本案使用构成合理使用，未就 API 能否一概获得版权保护作出结论。
美国版权法第 107 条列出使用目的和性质、作品性质、使用部分的数量与实质性以及对潜在市场的影响。法院结合软件接口的功能审查这些因素。
多数意见考虑到声明代码与程序员已有技能的关系，以及让程序员在新的移动平台运用这些技能所需的复制范围。裁判针对本案的具体使用方式。
托马斯大法官提出反对意见，阿利托大法官加入。他们尤其关注复制对既有许可市场的影响，并质疑多数意见对声明代码性质的处理。
""")
reference(law[1],"2023-05-18",r"21[-–]869|Warhol|沃霍尔|沃荷|Goldsmith", """
美国最高法院第 21-869 号案涉及基金会向杂志出版商许可使用以 Goldsmith 的 Prince 摄影作品为基础创作的 Orange Prince。
法院认定，就本次商业许可而言，合理使用的第一项因素不利于基金会。这一裁判没有评价系列作品的所有可能用途。
美国版权法第 107 条第一项因素考察具体使用的目的与性质，包括使用是否具有商业性质。
多数意见认为这次许可与原摄影作品用于杂志人物配图的目的相近。新作表达上的区别不足以单独决定该项因素。
戈萨奇大法官的协同意见关注被诉的具体使用，指出其他使用场景可能需要另作分析。
卡根大法官的反对意见认为，多数意见没有充分重视沃霍尔对原照片的创造性改变。
""")
reference(law[2],"2019-03-04",r"17[-–]571|Fourth Estate|第四产业", """
美国最高法院第 17-571 号案中，新闻机构提交作品登记申请后，在版权局作出决定前即提起了侵权诉讼。
法院认为通常须等待版权局对登记申请作出处理，仅递交申请不足以满足本案的起诉条件。
美国版权法第 411 条第 a 款规定了相关作品的登记要求，并规定登记遭拒等情况下的程序安排。
法院结合条文中申请、登记和拒绝登记的区别解释起诉时点。完成登记后，在法定范围内仍可追究登记前发生的侵权。
""")
reference(law[3],"2020-04-27",r"18[-–]1150|Public\.?Resource|佐治亚州法典", """
美国最高法院第 18-1150 号案涉及佐治亚州官方法典注释的版权归属。公益机构公开了包含注释的法典，引发诉讼。
法院认定涉案官方法典注释不具备版权保护资格。
政府法令原则关注创作主体及其职责，立法者在履行立法职责时创作的作品不受版权保护。
多数意见认为负责编制注释的委员会属于立法机关的延伸。即使注释本身不具有法律约束力，也不能仅据此确定其可受保护。
反对意见对政府法令原则适用的范围及注释是否属于立法职责提出不同看法。
""")

# Edited summaries of explicitly dated source passages. No implied current observations.
references["whohypertension"]["notes"].update({
    "常见表现":"很多高血压患者没有明显症状。判断血压是否偏高需要实际测量，不能以是否头痛作为依据。",
    "诊疗原则":"饮食和活动方式的改变有助于控制血压，但部分人仍需要药物治疗。具体治疗方案取决于个人健康状况。",
    "预防与自我管理":"减少钠摄入、保持规律活动和控制体重是长期管理的组成部分。"
})
references["whodiabetes"]["notes"].update({
    "疾病概述":"胰岛素分泌不足或身体不能有效利用胰岛素，都会影响血糖调节。长期高血糖会损伤多个器官。",
    "疾病分型":"1 型糖尿病主要表现为胰岛素分泌不足，2 型与机体不能有效利用胰岛素有关。妊娠期间也可能出现血糖异常。"
})
nvda_release = next(g["samples"][-1] for g in graphs if g["id"]=="library:nvidia")
reference(nvda_release,"2025-11-19","NVDA|NVIDIA|英伟达","""
英伟达于 2025 年 11 月 19 日公布截至 2025 年 10 月 26 日的 2026 财年第三季度业绩。季度营收约 570 亿美元，环比增长 22%，同比增长 62%。
本季 GAAP 毛利率为 73.4%，上季为 72.4%。按非 GAAP 口径，本季毛利率为 73.6%，上季为 72.7%。
公司当时预计下一财季营收约为 650 亿美元，允许上下浮动 2%。该数字是当期展望，不能视为已实现收入。
公司在公告中披露与多家云计算企业开展基础设施合作，并披露与 Intel 合作开发数据中心和个人电脑产品的计划。
数据中心季度营收为 512 亿美元，环比增长 25%，同比增长 66%。
游戏业务营收为 43 亿美元，环比下降 1%。专业可视化业务营收为 7.60 亿美元，环比增长 26%。
汽车业务营收为 5.92 亿美元，环比增长 1%，同比增长 32%。这一口径不能直接代表机器人业务的独立收入。
公司同时披露 GAAP 和调整后财务指标，后者用于补充说明，比较不同期间应使用相同口径。
""")

output = ROOT / "backend/app/services/writing_library.json"
output.write_text(json.dumps(dict(graphs=graphs, references=references), ensure_ascii=False, indent=2)+"\n",encoding="utf8")
(folder/"归纳样本清单.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding="utf8")
