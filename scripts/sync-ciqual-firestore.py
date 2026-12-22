#!/usr/bin/env python3
"""Synchronise the ANSES CIQUAL 2025 fruit and vegetable reference into Firestore.

Every nutrient is retained with its original unit and source header. Missing and
non-quantified values are omitted, never replaced with zero.
"""
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path
from openpyxl import load_workbook
import google.auth
from google.auth.transport.requests import Request

PROJECT = "eatmange-94fe6"
PID = "doi:10.57745/RDMHWY"
API = "https://entrepot.recherche.data.gouv.fr"
SCOPE = "https://www.googleapis.com/auth/datastore"
SOURCE = "Anses. 2025. Table de composition nutritionnelle des aliments Ciqual 2025. https://doi.org/10.57745/RDMHWY"
HEADERS = {"User-Agent": "EAT-food-catalog/1.0", "Accept": "application/json"}

def request_json(url, headers=None, data=None, method=None):
    req = urllib.request.Request(url, headers=headers or HEADERS, data=data, method=method)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=180) as response:
                raw = response.read()
                return json.loads(raw) if raw[:1] in (b"{", b"[") else raw
        except (urllib.error.HTTPError, urllib.error.URLError) as error:
            if attempt == 3:
                raise
            time.sleep(2 ** (attempt + 1))

def normalize(value):
    return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode().lower()).strip()

def slug(value):
    return re.sub(r"[^a-z0-9]+", "_", normalize(value)).strip("_")[:90] or "nutrient"

def numeric(value):
    raw = str(value or "").strip().replace(",", ".")
    if not raw or raw in {"-", "—"} or raw.lower() in {"traces", "trace"} or raw.startswith("<"):
        return None
    try:
        result = float(raw)
        return result if result == result and abs(result) != float("inf") else None
    except ValueError:
        return None

def classify(groups):
    group = normalize(groups[0] if groups else "")
    subgroup = normalize(groups[-1] if groups else "")
    if "fruit" in subgroup:
        return "fruit"
    if "legume" in subgroup or "legumineuse" in subgroup:
        return "vegetable"
    if "fruit" in group and "legume" not in group:
        return "fruit"
    if "legume" in group and "fruit" not in group:
        return "vegetable"
    return None

def firestore_value(value):
    if value is None:
        return {"nullValue": None}
    if isinstance(value, bool):
        return {"booleanValue": value}
    if isinstance(value, int):
        return {"integerValue": str(value)}
    if isinstance(value, float):
        return {"doubleValue": value}
    if isinstance(value, str):
        return {"stringValue": value}
    if isinstance(value, dict):
        return {"mapValue": {"fields": {str(k): firestore_value(v) for k, v in value.items() if v is not None}}}
    if isinstance(value, list):
        return {"arrayValue": {"values": [firestore_value(v) for v in value]}}
    raise TypeError(f"Unsupported Firestore value: {type(value)}")

def get_column(headers, pattern):
    return next((i for i, header in enumerate(headers) if re.search(pattern, normalize(header))), None)

def read_ciqual():
    listing = request_json(f"{API}/api/datasets/:persistentId/versions/:latest/files?persistentId={PID}")
    entry = next((item for item in listing.get("data", []) if str(item.get("dataFile", {}).get("filename", "")).lower().endswith(".xlsx")), None)
    if not entry:
        raise RuntimeError("Fichier XLSX officiel CIQUAL 2025 introuvable.")
    file_data = request_json(f"{API}/api/access/datafile/{entry['dataFile']['id']}", {"User-Agent": "EAT-food-catalog/1.0"})
    workbook = load_workbook(__import__("io").BytesIO(file_data), read_only=True, data_only=True)
    sheet = next((ws for ws in workbook.worksheets if "composition" in normalize(ws.title)), workbook.worksheets[0])
    rows = sheet.iter_rows(values_only=True)
    headers = None
    for row in rows:
        candidate = [str(value or "").strip() for value in row]
        if "alim_nom_fr" in candidate and "alim_code" in candidate:
            headers = candidate
            break
    if headers is None:
        raise RuntimeError("En-têtes CIQUAL introuvables.")
    index = {name: i for i, name in enumerate(headers)}
    required = ["alim_code", "alim_nom_fr", "alim_grp_nom_fr", "alim_ssgrp_nom_fr"]
    missing = [key for key in required if key not in index]
    if missing:
        raise RuntimeError("Colonnes de classification manquantes : " + ", ".join(missing))
    meta = set(index[key] for key in index if key.startswith("alim_") or key in {"alim_nom_sci", "facteur_jones"})
    nutrient_columns = []
    for i, header in enumerate(headers):
        if i in meta or not header:
            continue
        unit_match = re.search(r"\(([^()]*/\s*100\s*g)\)", header, re.I)
        unit = re.sub(r"\s+", "", unit_match.group(1)).replace("100g", "100 g") if unit_match else "per 100 g (unit in source header)"
        nutrient_columns.append((i, slug(re.sub(r"\s*\([^()]*\)\s*$", "", header)), unit, header))
    foods = []
    for row in rows:
        if not row or len(row) <= index["alim_nom_fr"]:
            continue
        code = str(row[index["alim_code"]] or "").strip()
        name = str(row[index["alim_nom_fr"]] or "").strip()
        if not code or not name:
            continue
        group_names = [str(row[index[key]] or "").strip() for key in ("alim_grp_nom_fr", "alim_ssgrp_nom_fr") if index[key] < len(row)]
        category = classify(group_names)
        if not category:
            continue
        nutrition = {}
        for col, key, unit, original_header in nutrient_columns:
            if col >= len(row):
                continue
            value = numeric(row[col])
            if value is not None:
                nutrition[key] = {"value": value, "unit": unit, "sourceLabel": original_header}
        # Keep the existing EAT nutrient keys for immediate journal compatibility.
        aliases = {
            "energie_kcal": "energy-kcal_100g", "energie_reglement_ue_n_1169_2011_kcal": "energy-kcal_100g",
            "proteines": "proteins_100g", "glucides": "carbohydrates_100g", "lipides": "fat_100g",
            "sucres": "sugars_100g", "fibres_alimentaires": "fiber_100g", "sel": "salt_100g",
            "calcium": "calcium_100g", "magnesium": "magnesium_100g", "potassium": "potassium_100g",
            "sodium": "sodium_100g", "phosphore": "phosphorus_100g", "fer": "iron_100g",
            "zinc": "zinc_100g", "cuivre": "copper_100g", "manganese": "manganese_100g",
            "iode": "iodine_100g", "selenium": "selenium_100g",
        }
        nutriments = {}
        for key, item in nutrition.items():
            target = aliases.get(key)
            label = normalize(item.get("sourceLabel", key))
            if not target:
                if "energie" in label and "kcal" in label:
                    target = "energy-kcal_100g"
                elif label.startswith("proteines"):
                    target = "proteins_100g"
                elif label.startswith("glucides"):
                    target = "carbohydrates_100g"
                elif label.startswith("lipides"):
                    target = "fat_100g"
                elif label.startswith("sucres") and "alcool" not in label:
                    target = "sugars_100g"
                elif "fibres" in label and "alimentaires" in label:
                    target = "fiber_100g"
                elif label.startswith("sel"):
                    target = "salt_100g"
                else:
                    mineral_aliases = {
                        "calcium": "calcium_100g", "magnesium": "magnesium_100g",
                        "potassium": "potassium_100g", "sodium": "sodium_100g",
                        "phosphore": "phosphorus_100g", "fer": "iron_100g",
                        "zinc": "zinc_100g", "cuivre": "copper_100g",
                        "manganese": "manganese_100g", "iode": "iodine_100g",
                        "selenium": "selenium_100g",
                    }
                    target = next((value for prefix, value in mineral_aliases.items() if label.startswith(prefix)), None)
            if target:
                nutriments[target] = item["value"]
        food = {
            "id": f"ciqual_{code}", "ciqualCode": code, "name": name,
            "nameNormalized": normalize(name), "foodCategory": category,
            "group": group_names[0] if group_names else "",
            "subgroup": group_names[1] if len(group_names) > 1 else "",
            "scientificName": str(row[index["alim_nom_sci"]] or "").strip() if "alim_nom_sci" in index and index["alim_nom_sci"] < len(row) else "",
            "nutritionPer100": nutrition, "nutriments": nutriments,
            "referenceWeight": "100 g", "source": "ciqual",
            "sourceVersion": "2025", "sourceReference": SOURCE,
            "license": "Licence Ouverte / Open Licence 2.0",
        }
        foods.append(food)
    workbook.close()
    if len(foods) < 100:
        raise RuntimeError(f"Import interrompu : seulement {len(foods)} fruits/légumes classés ({len(foods)}).")
    return foods

def sync_firestore(foods):
    credentials, _ = google.auth.default(scopes=[SCOPE])
    credentials.refresh(Request())
    token = credentials.token
    endpoint = f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents:commit"
    writes = []
    for food in foods:
        fields = {key: firestore_value(value) for key, value in food.items() if key != "id"}
        writes.append({"update": {"name": f"projects/{PROJECT}/databases/(default)/documents/foodCatalog/{food['id']}", "fields": fields}})
    for start in range(0, len(writes), 200):
        batch = writes[start:start + 200]
        body = json.dumps({"writes": batch}, ensure_ascii=False).encode("utf-8")
        request_json(endpoint, {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}, body, "POST")
        print(f"Firestore : {min(start + len(batch), len(writes))}/{len(writes)} fiches synchronisées.")
    print(f"Catalogue Firestore prêt : {len(foods)} fruits et légumes CIQUAL 2025.")

if __name__ == "__main__":
    try:
        records = read_ciqual()
        sync_firestore(records)
    except Exception as error:
        print(f"ÉCHEC synchronisation CIQUAL vers Firestore : {error}", file=sys.stderr)
        sys.exit(1)
