"""USDA WASDE. Use the publication date from the paired monthly bulletin, never the file month as a proxy."""
from __future__ import annotations

import calendar
from datetime import date
from io import BytesIO
import re

PRODUCTS = {"C0":"Corn", "M0":"Soybean Meal", "CF0":"Cotton"}
BASE = "https://www.usda.gov/oce/commodity/wasde/wasde"


def release_info(pdf):
    from pypdf import PdfReader
    text = " ".join(PdfReader(BytesIO(pdf)).pages[0].extract_text().split())
    issue = re.search(r"WASDE\s*-\s*(\d+)",text,re.I)
    stamp = re.search(r"World Agricultural Outlook Board\s+([A-Za-z]+) (\d{1,2}), (\d{4})",text)
    if not issue or not stamp:
        raise ValueError("Unknown WASDE publication date")
    return issue[1], date(int(stamp[3]),list(calendar.month_name).index(stamp[1]),int(stamp[2]))


def china_rows(workbook, issue, published, link):
    import xlrd
    book = xlrd.open_workbook(file_contents=workbook,on_demand=True)
    rows = []
    try:
        for tab in book.sheet_names():
            if not tab.startswith("Page "):
                continue
            sheet = book.sheet_by_name(tab)
            titles = " ".join(str(cell) for i in range(min(8,sheet.nrows)) for cell in sheet.row_values(i) if cell)
            symbol = next((k for k,name in PRODUCTS.items() if "World "+name+" Supply and Use" in titles),None)
            if not symbol or not re.search(r"WASDE\s*-\s*"+issue+r"\b",titles):
                continue
            unit = "Million 480-Pound Bales" if symbol=="CF0" else "Million Metric Tons"
            if unit.lower() not in titles.lower():
                continue
            season = header = None
            for i in range(sheet.nrows-1):
                row = sheet.row_values(i)
                heading = re.search(r"(\d{4}/\d{2})\s+Proj",str(row[0]))
                if heading:
                    season = heading[1]
                    header = [" ".join(str(cell).split()).lower() for cell in row]
                if not season or str(row[0]).strip()!="China":
                    continue
                for candidate in [row,sheet.row_values(i+1)]:
                    if str(candidate[0]).strip() not in ("","China") or not str(candidate[1]).lower().startswith(calendar.month_abbr[published.month].lower()):
                        continue
                    fields = {"production":"production","imports":"imports","ending_stocks":"ending stocks",
                              "domestic_use":"domestic use" if symbol=="CF0" else "domestic total", "feed":"domestic feed"}
                    values = {}
                    for key,title in fields.items():
                        val = next((v for h,v in zip(header,candidate) if h.startswith(title)),None)
                        if isinstance(val,(int,float)):
                            values[key] = val
                    if {"production","imports","domestic_use","ending_stocks"} <= values.keys():
                        rows.append(dict(date=published.isoformat(),product=symbol,unit=unit,season=season,
                                         issue=issue,table=tab,url=link,**values))
    finally:
        book.release_resources()
    return rows


def load_month(end,deadline,get):
    month = date.fromisoformat(end)
    link = BASE + month.strftime("%m%y")
    issue, published = release_info(get(link+".pdf",deadline=deadline))
    if published.isoformat()>end or published.strftime("%Y-%m")!=end[:7]:
        return []
    return china_rows(get(link+".xls",deadline=deadline),issue,published,link+".xls")
