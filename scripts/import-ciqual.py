#!/usr/bin/env python3
"""Download ANSES-Ciqual 2025 XLSX and create a compact public JSON search index."""
import io, json, re, sys, time, urllib.request, urllib.error, unicodedata, unicodedata
from pathlib import Path
from openpyxl import load_workbook
API="https://entrepot.recherche.data.gouv.fr"
PID="doi:10.57745/RDMHWY"
OUT=Path("public/data/ciqual-2025.json")
def open_retry(request, timeout=120):
 for attempt in range(6):
  try:return urllib.request.urlopen(request,timeout=timeout)
  except (urllib.error.HTTPError, urllib.error.URLError) as error:
   if attempt==5:raise
   delay=min(30,2**attempt*2)
   print(f"Source CIQUAL temporairement indisponible ({error}); nouvel essai dans {delay}s.",file=sys.stderr)
   time.sleep(delay)
def get_json(url):
 req=urllib.request.Request(url,headers={"User-Agent":"EAT-food-catalog/1.0","Accept":"application/json"})
 with open_retry(req,60) as res:return json.load(res)
def norm(value):return re.sub(r"[^a-z0-9]+"," ",unicodedata.normalize("NFKD",str(value or "")).encode("ascii","ignore").decode().lower()).strip()
def main():
 data=get_json(f"{API}/api/datasets/:persistentId/versions/:latest/files?persistentId={PID}")
 file=next((x for x in data.get("data",[]) if str(x.get("dataFile",{}).get("filename","")).lower().endswith(".xlsx")),None)
 if not file:raise RuntimeError("XLSX officiel CIQUAL 2025 introuvable.")
 req=urllib.request.Request(f"{API}/api/access/datafile/{file['dataFile']['id']}",headers={"User-Agent":"EAT-food-catalog/1.0"})
 with open_retry(req,180) as res:book=load_workbook(io.BytesIO(res.read()),read_only=True,data_only=True)
 sheet=next((s for s in book.worksheets if "composition" in norm(s.title)),book.worksheets[0]);rows=sheet.iter_rows(values_only=True)
 header=None
 for row in rows:
  values=[str(v or "").strip() for v in row]
  if "alim_nom_fr" in values and "alim_code" in values:header=values;break
 if header is None:raise RuntimeError("Colonnes alim_code / alim_nom_fr absentes.")
 indexes={name:i for i,name in enumerate(header)}
 patterns={"energie_kcal_100g":[r"energie.*kcal"],"proteines_g_100g":[r"proteines.*g 100 g"],"glucides_g_100g":[r"glucides.*g 100 g"],"lipides_g_100g":[r"lipides.*g 100 g"],"sucres_g_100g":[r"sucres.*g 100 g"],"fibres_g_100g":[r"fibres.*g 100 g"],"sel_g_100g":[r"sel.*g 100 g"]}
 columns={key:next((i for i,name in enumerate(header) if any(re.search(p,norm(name)) for p in pats)),None) for key,pats in patterns.items()}
 if columns["energie_kcal_100g"] is None or columns["proteines_g_100g"] is None:raise RuntimeError("Colonnes nutritionnelles principales introuvables dans CIQUAL.")
 def number(v):
  if v is None or v=="":return None
  try:return float(str(v).replace(",",".").replace("<","").strip())
  except ValueError:return None
 foods=[]
 for row in rows:
  if not row or len(row)<=indexes["alim_nom_fr"]:continue
  name=str(row[indexes["alim_nom_fr"]] or "").strip();code=str(row[indexes["alim_code"]] or "").strip()
  if not name or not code:continue
  item={"alim_code":code,"alim_nom_fr":name}
  for key,index in columns.items():item[key]=number(row[index]) if index is not None and index<len(row) else None
  foods.append(item)
 book.close()
 if len(foods)<1000:raise RuntimeError(f"Import incomplet : {len(foods)} aliments.")
 OUT.parent.mkdir(parents=True,exist_ok=True)
 OUT.write_text(json.dumps({"version":"2025","source":"ANSES CIQUAL","products":foods},ensure_ascii=False,separators=(",",":")),encoding="utf-8")
 print(f"CIQUAL 2025 importé : {len(foods)} aliments.")
if __name__=="__main__":
 try:main()
 except Exception as error:print(f"CIQUAL indisponible : {error}",file=sys.stderr);sys.exit(1)
