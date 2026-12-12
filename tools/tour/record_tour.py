"""Record the API answers the tour plays back (see seed_tour.py).

Usage: record_tour.py <base_url> <ids.json> <out_dir>
"""
import json, re, sys, urllib.request, datetime as dt
BASE, OUT = sys.argv[1].rstrip("/"), sys.argv[3]
ids = json.load(open(sys.argv[2]))
PICS = ["etna", "taormina", "teatro", "siracusa", "ortigia", "noto", "palermo", "mondello", "cefalu"]
PATHS = """/api/instance
/api/auth/me
/api/travels
/api/travels/meta
/api/statistics
/api/map/world
/api/photos/meta
/api/photos?page=1&per_page=72
/api/expenses?page=1&per_page=500
/api/pool
/api/pool/count
/api/reminders
/api/recorder/recordings
/api/recorder/recordings/{rec}
/api/recorder/recordings/{rec}/track
/api/transport/car-trips
/api/transport/flights?per_page=10000
/api/transport/other""".split("\n")
for t in ("lis", "sic", "vie"):
    PATHS += [p.replace("T", "{%s}" % t) for p in """/api/travels/T
/api/travels/T/accommodations
/api/travels/T/expense-items
/api/travels/T/expenses
/api/travels/T/photos
/api/travels/T/timeline
/api/travels/T/transport
/api/travels/T/plan-view
/api/travels/T/summary-metrics
/api/map/travel/T
/api/weather/travel/T""".split("\n")]
TOK = {"lis": "tour-lisbon", "sic": "tour-sicily", "vie": "tour-vienna", "rec": "tour-rec"}

def get(path, lang):
    req = urllib.request.Request(BASE + path, headers={"Authorization": "Bearer " + ids[lang]["token"], "Accept-Language": lang})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, r.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8")

for lang in ("pl", "en"):
    out = {"recordedOn": dt.date.today().isoformat(), "responses": {}}
    for p in PATHS:
        real = p.format(**{k: ids[lang][k] for k in ("lis", "sic", "vie", "rec")})
        status, body = get(real, lang)
        if status != 200:
            print(lang, status, p, body[:120]); continue
        for k, tok in TOK.items():
            body = body.replace(ids[lang][k], tok)
        body = re.sub(r"\?expires=\d+(?:&|&amp;|\\u0026)sig=[0-9a-f]+", "", body)
        body = re.sub(r"/api/images/[^\"]*?IMG_(41\d\d)\.\w+", lambda m: "/tour/%s.jpg" % PICS[int(m.group(1)) - 4100], body)
        body = body.replace("ola.en@example.com", "ola@example.com").replace('"ola.en"', '"ola"')
        key = p.format(**TOK)
        out["responses"][key] = json.loads(body)
    s = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    open(f"{OUT}/{lang}.json", "w", encoding="utf-8", newline="\n").write(s)
    print(lang, len(s), "bytes", len(out["responses"]), "responses")
    left = set(re.findall(r"/api/(?:images|gpx|tickets)[^\"]{0,80}", s))
    if left: print("unmapped media:", list(left)[:5])
