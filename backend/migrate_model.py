"""
One-time migration: clean up legacy fields in the DB.
Run locally: python backend/migrate_model.py
Run on server: copy script there and run it, or use SSH.
"""
import json
import sqlite3
import sys
from pathlib import Path

DB_PATH = Path(__file__).parent / "data" / "travels.db"
if len(sys.argv) > 1:
    DB_PATH = Path(sys.argv[1])

conn = sqlite3.connect(DB_PATH)
conn.row_factory = sqlite3.Row

LEGACY_TRANSPORT_FIELDS = {"routerFile", "routeFile", "csvFile", "vehicleType"}
LEGACY_TRAVEL_FIELDS = {"_sortKey"}  # in timeline events

stats = {
    "travels": 0,
    "car_trips": 0,
    "flights": 0,
    "other_transports": 0,
}


# ── travels: fix cover-thumbnail → coverThumbnail, strip _sortKey from timeline ──
for row in conn.execute("SELECT id, data FROM travels").fetchall():
    d = json.loads(row["data"])
    changed = False

    # cover-thumbnail → coverThumbnail
    if "cover-thumbnail" in d:
        d["coverThumbnail"] = d.pop("cover-thumbnail")
        changed = True

    # strip _sortKey from timeline events
    for ev in d.get("timeline", []):
        if "_sortKey" in ev:
            del ev["_sortKey"]
            changed = True

    if changed:
        conn.execute("UPDATE travels SET data=? WHERE id=?", (json.dumps(d), row["id"]))
        stats["travels"] += 1

# ── car_trips: rentalCost → tripCost, rentalCurrency → tripCurrency, strip legacy ──
for row in conn.execute("SELECT id, data FROM car_trips").fetchall():
    d = json.loads(row["data"])
    changed = False

    if "rentalCost" in d:
        d["tripCost"] = d.pop("rentalCost")
        changed = True
    if "rentalCurrency" in d:
        d["tripCurrency"] = d.pop("rentalCurrency")
        changed = True
    for f in LEGACY_TRANSPORT_FIELDS:
        if f in d:
            del d[f]
            changed = True

    if changed:
        conn.execute("UPDATE car_trips SET data=? WHERE id=?", (json.dumps(d), row["id"]))
        stats["car_trips"] += 1

# ── flights: strip legacy GPS fields ──
for row in conn.execute("SELECT id, data FROM flights").fetchall():
    d = json.loads(row["data"])
    changed = False

    for f in LEGACY_TRANSPORT_FIELDS:
        if f in d:
            del d[f]
            changed = True

    if changed:
        conn.execute("UPDATE flights SET data=? WHERE id=?", (json.dumps(d), row["id"]))
        stats["flights"] += 1

# ── other_transports: strip legacy GPS fields ──
for row in conn.execute("SELECT id, data FROM other_transports").fetchall():
    d = json.loads(row["data"])
    changed = False

    for f in LEGACY_TRANSPORT_FIELDS:
        if f in d:
            del d[f]
            changed = True

    if changed:
        conn.execute("UPDATE other_transports SET data=? WHERE id=?", (json.dumps(d), row["id"]))
        stats["other_transports"] += 1

conn.commit()
conn.close()

print("Migration complete:")
for k, v in stats.items():
    print(f"  {k}: {v} records updated")
