#!/usr/bin/env python3
"""Превращает каталог (CSV или YML/XML-фид) в catalog.js для сайта.
Использование:  python3 build_catalog.py [файл]   (по умолчанию catalog_demo.csv)
"""
import csv, json, sys, re, xml.etree.ElementTree as ET

src = sys.argv[1] if len(sys.argv) > 1 else "catalog_demo.csv"
HW = re.compile(r"сервер|оборудован|ноутбук|компьютер|монитор|принтер|схд|коммутатор|маршрутизатор|планшет", re.I)

def to_num(x):
    try: return float(str(x).replace(" ", "").replace(",", "."))
    except Exception: return 0

items = []
if src.lower().endswith((".yml", ".xml")):
    root = ET.parse(src).getroot()
    cats = {c.get("id"): (c.text or "").strip() for c in root.iter("category")}
    for o in root.iter("offer"):
        g = lambda t: (o.findtext(t) or "").strip()
        cat = cats.get(g("categoryId"), g("categoryId")) or "Прочее"
        price, old = to_num(g("price")), to_num(g("oldprice"))
        items.append({
            "id": o.get("id") or str(len(items)), "name": g("name"), "vendor": g("vendor"),
            "category": cat, "type": "hardware" if HW.search(cat + " " + g("name")) else "software",
            "url": g("url"), "price": price,
            "promo": f"Скидка −{round((1-price/old)*100)}%" if old and old > price else "",
            "competitor_price": 0, "popularity": 0.3,
            "keywords": re.sub(r"\s+", " ", g("description"))[:250], "bundle": ""})
else:
    for r in csv.DictReader(open(src, encoding="utf-8")):
        r["price"] = to_num(r["price"]); r["competitor_price"] = to_num(r["competitor_price"])
        r["popularity"] = to_num(r["popularity"]) or 0.3
        items.append(r)

open("catalog.js", "w", encoding="utf-8").write(
    "window.CATALOG = " + json.dumps(items, ensure_ascii=False) + ";\n")
print(f"OK: {len(items)} товаров -> catalog.js")
