#!/usr/bin/env python3
"""Build a compact, attributed CIQUAL 2025 JSON index for EAT.

Primary source: Recherche Data Gouv (ANSES DOI 10.57745/RDMHWY).
Fallback mirror: Zenodo record 17550133, which republishes the CIQUAL XML files.
"""
import io
import json
import re
import sys
import time
import tempfile
import urllib.request
import urllib.error
import unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path
from openpyxl import load_workbook

API = "https://entrepot.recherche.data.gouv.fr"
PID = "doi:10.57745/RDMHWY"
ZENODO_RECORD = "https://zenodo.org/api/records/17550133"
OUT = Path("public/data/ciqual-2025.json")
HEADERS = {"User-Agent": "EAT-food-catalog/1.0 (+https://eatmange-94fe6.web.app)", "Accept": "application/json"}

def open_retry(request, timeout=120, attempts=4):
    for attempt in range(attempts):
        try:
            return urllib.request.urlopen(request, timeout=timeout)
        except (urllib.error.HTTPError, urllib.error.URLError) as error:
            if attempt == attempts - 1:
                raise
            delay = min(12, 2 ** (attempt + 1))
            print(f"Source CIQUAL temporairement indisponible ({error}); nouvel essai dans {delay}s.", file=sys.stderr)
            time.sleep(delay)

def get_json(url):
    request = urllib.request.Request(url, headers=HEADERS)
    with open_retry(request, timeout=45, attempts=3) as response:
        return json.load(response)

def normalize(value):
    return re.sub(
        r"[^a-z0-9]+", " ",
        unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode().lower()
    ).strip()

def parse_number(value):
    text = str(value or "").strip().replace(",", ".")
    if not text or text in {"-", "—"} or text.lower() in {"traces", "trace"} or text.startswith("<"):
        return None
    try:
        return float(text)
    except ValueError:
        return None

def write_output(foods):
    if len(foods) < 1000:
        raise RuntimeError(f"Import CIQUAL incomplet : seulement {len(foods)} aliments.")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        json.dumps({"version": "2025", "source": "ANSES CIQUAL", "products": foods}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8"
    )
    print(f"CIQUAL 2025 importé : {len(foods)} aliments -> {OUT}")

def import_dataverse():
    endpoint = f"{API}/api/datasets/:persistentId/versions/:latest/files?persistentId={PID}"
    payload = get_json(endpoint)
    entry = next((item for item in payload.get("data", []) if str(item.get("dataFile", {}).get("filename", "")).lower().endswith(".xlsx")), None)
    if not entry:
        raise RuntimeError("Fichier XLSX officiel CIQUAL 2025 introuvable.")
    request = urllib.request.Request(
        f"{API}/api/access/datafile/{entry['dataFile']['id']}",
        headers={"User-Agent": "EAT-food-catalog/1.0"}
    )
    with open_retry(request, timeout=180, attempts=3) as response:
        workbook = load_workbook(io.BytesIO(response.read()), read_only=True, data_only=True)
    sheet = next((ws for ws in workbook.worksheets if "composition" in normalize(ws.title)), workbook.worksheets[0])
    rows = sheet.iter_rows(values_only=True)
    header = None
    for row in rows:
        values = [str(value or "").strip() for value in row]
        if "alim_nom_fr" in values and "alim_code" in values:
            header = values
            break
    if header is None:
        workbook.close()
        raise RuntimeError("Colonnes alim_code / alim_nom_fr absentes du fichier CIQUAL.")
    indexes = {name: index for index, name in enumerate(header)}
    patterns = {
        "energie_kcal_100g": [r"energie.*kcal"],
        "proteines_g_100g": [r"proteines.*g 100 g"],
        "glucides_g_100g": [r"glucides.*g 100 g"],
        "lipides_g_100g": [r"lipides.*g 100 g"],
        "sucres_g_100g": [r"sucres.*g 100 g"],
        "fibres_g_100g": [r"fibres.*g 100 g"],
        "sel_g_100g": [r"sel.*g 100 g"],
        "calcium_mg_100g": [r"calcium.*100 g"],
        "magnesium_mg_100g": [r"magnesium.*100 g"],
        "potassium_mg_100g": [r"potassium.*100 g"],
        "sodium_mg_100g": [r"sodium.*100 g"],
        "phosphorus_mg_100g": [r"phosphore.*100 g"],
        "fer_mg_100g": [r"fer.*100 g"],
        "zinc_mg_100g": [r"zinc.*100 g"],
        "cuivre_mg_100g": [r"cuivre.*100 g"],
        "manganese_mg_100g": [r"manganese.*100 g"],
        "iode_µg_100g": [r"iode.*100 g"],
        "selenium_µg_100g": [r"selenium.*100 g"],
    }
    columns = {key: next((i for i, name in enumerate(header) if any(re.search(p, normalize(name)) for p in pats)), None) for key, pats in patterns.items()}
    if columns["energie_kcal_100g"] is None or columns["proteines_g_100g"] is None:
        workbook.close()
        raise RuntimeError("Colonnes nutritionnelles principales introuvables dans CIQUAL.")
    foods = []
    for row in rows:
        if not row or len(row) <= indexes["alim_nom_fr"]:
            continue
        name = str(row[indexes["alim_nom_fr"]] or "").strip()
        code = str(row[indexes["alim_code"]] or "").strip()
        if not name or not code:
            continue
        item = {"alim_code": code, "alim_nom_fr": name}
        for key, index in columns.items():
            item[key] = parse_number(row[index]) if index is not None and index < len(row) else None
        foods.append(item)
    workbook.close()
    write_output(foods)

def xml_local_name(tag):
    return str(tag).split("}")[-1].lower()

def xml_records(path):
    for _, element in ET.iterparse(path, events=("end",)):
        fields = {}
        for child in list(element):
            key = xml_local_name(child.tag)
            if child.text and child.text.strip():
                fields[key] = child.text.strip()
        is_food = "alim_code" in fields and "alim_nom_fr" in fields
        is_component = "const_code" in fields and ("const_nom_fr" in fields or "const_nom_eng" in fields)
        is_composition = "alim_code" in fields and "const_code" in fields and "teneur" in fields
        if is_food or is_component or is_composition:
            yield fields
            element.clear()

def import_zenodo_xml():
    metadata = get_json(ZENODO_RECORD)
    files = {item.get("key"): item for item in metadata.get("files", [])}
    required = ["alim_2025_11_03.xml", "const_2025_11_03.xml", "compo_2025_11_03.xml"]
    missing = [name for name in required if name not in files]
    if missing:
        raise RuntimeError("Fichiers XML CIQUAL absents du miroir Zenodo : " + ", ".join(missing))
    with tempfile.TemporaryDirectory(prefix="eat-ciqual-") as directory:
        paths = {}
        for filename in required:
            file_info = files[filename]
            url = file_info.get("links", {}).get("self") or file_info.get("links", {}).get("download")
            if not url:
                raise RuntimeError(f"Lien de téléchargement absent pour {filename}.")
            request = urllib.request.Request(url, headers={"User-Agent": "EAT-food-catalog/1.0"})
            target = Path(directory) / filename
            with open_retry(request, timeout=240, attempts=3) as response, target.open("wb") as output:
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break
                    output.write(chunk)
            paths[filename] = target

        foods = {}
        for fields in xml_records(paths["alim_2025_11_03.xml"]):
            code = fields.get("alim_code")
            name = fields.get("alim_nom_fr")
            if code and name:
                foods[code] = {"alim_code": code, "alim_nom_fr": name.strip()}

        component_targets = {}
        for fields in xml_records(paths["const_2025_11_03.xml"]):
            code = fields.get("const_code")
            label = normalize(fields.get("const_nom_fr") or fields.get("const_nom_eng"))
            if not code or not label:
                continue
            target = None
            if "energie" in label and "kcal" in label:
                target = "energie_kcal_100g"
            elif label.startswith("proteines"):
                target = "proteines_g_100g"
            elif label.startswith("glucides"):
                target = "glucides_g_100g"
            elif label.startswith("lipides"):
                target = "lipides_g_100g"
            elif label.startswith("sucres"):
                target = "sucres_g_100g"
            elif "fibres" in label and "alimentaires" in label:
                target = "fibres_g_100g"
            elif label.startswith("sel") or label.startswith("sel nacl"):
                target = "sel_g_100g"
            # Mineral names in the official XML are expressed per 100 g.
            # CIQUAL uses mg for minerals except iodine and selenium (µg).
            if not target:
                mineral_targets = [
                    ("calcium", "calcium_mg_100g"), ("magnesium", "magnesium_mg_100g"),
                    ("potassium", "potassium_mg_100g"), ("sodium", "sodium_mg_100g"),
                    ("phosphore", "phosphorus_mg_100g"), ("fer", "fer_mg_100g"),
                    ("zinc", "zinc_mg_100g"), ("cuivre", "cuivre_mg_100g"),
                    ("manganese", "manganese_mg_100g"), ("iode", "iode_µg_100g"),
                    ("selenium", "selenium_µg_100g"),
                ]
                target = next((field for prefix, field in mineral_targets if label.startswith(prefix)), None)
            if target:
                component_targets[code] = target

        for item in foods.values():
            for field in ["energie_kcal_100g", "proteines_g_100g", "glucides_g_100g", "lipides_g_100g", "sucres_g_100g", "fibres_g_100g", "sel_g_100g", "calcium_mg_100g", "magnesium_mg_100g", "potassium_mg_100g", "sodium_mg_100g", "phosphorus_mg_100g", "fer_mg_100g", "zinc_mg_100g", "cuivre_mg_100g", "manganese_mg_100g", "iode_µg_100g", "selenium_µg_100g"]:
                item[field] = None

        for fields in xml_records(paths["compo_2025_11_03.xml"]):
            food = foods.get(fields.get("alim_code"))
            target = component_targets.get(fields.get("const_code"))
            if food is not None and target:
                value = parse_number(fields.get("teneur"))
                if value is not None:
                    food[target] = value

        write_output(list(foods.values()))

def main():
    try:
        import_dataverse()
        print("Source primaire utilisée : Recherche Data Gouv / ANSES.")
    except Exception as primary_error:
        print(f"Import Dataverse indisponible ({primary_error}); bascule vers le miroir Zenodo.", file=sys.stderr)
        import_zenodo_xml()
        print("Source miroir utilisée : Zenodo, enregistrement 17550133.")

if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"ÉCHEC de l'import CIQUAL (sources primaire et miroir) : {error}", file=sys.stderr)
        sys.exit(1)
