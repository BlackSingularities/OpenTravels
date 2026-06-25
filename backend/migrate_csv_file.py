"""
One-time migration: copy csvFile / gpxUrl from JSON export to SQLite.

The original JSON→DB import omitted these fields, so flight route queries
always returned [] and maps showed dashed lines instead of actual GPS paths.

Run from the backend/ directory:
    python migrate_csv_file.py
"""
import sqlite3
import json
from pathlib import Path

BASE = Path(__file__).parent
DB_PATH = BASE / "data" / "travels.db"
FLIGHTS_JSON = BASE / "data" / "transports" / "flights.json"


def main():
    with open(FLIGHTS_JSON, encoding="utf-8") as f:
        raw = json.load(f)
    json_flights = raw if isinstance(raw, list) else raw.get("flights", [])
    json_map = {fl["id"]: fl for fl in json_flights if "id" in fl}

    conn = sqlite3.connect(DB_PATH)
    rows = conn.execute("SELECT rowid, data FROM flights").fetchall()
    updated = 0
    for rowid, data_str in rows:
        d = json.loads(data_str)
        fid = d.get("id")
        if fid and fid in json_map:
            jf = json_map[fid]
            changed = False
            for field in ("csvFile", "gpxUrl"):
                if jf.get(field) and not d.get(field):
                    d[field] = jf[field]
                    changed = True
            if changed:
                conn.execute(
                    "UPDATE flights SET data=? WHERE rowid=?",
                    (json.dumps(d, ensure_ascii=False), rowid),
                )
                updated += 1
                print(f"Updated {fid}: csvFile={d.get('csvFile', '')}")

    conn.commit()
    conn.close()
    print(f"\nDone — updated {updated} flights")


if __name__ == "__main__":
    main()
