"""Canonical data-model migration for Travels 2.0.

Brings the JSON blobs in the SQLite database to one consistent shape so the API
contract is clean before building the mobile app. Pure stdlib (sqlite3/json) so
it runs anywhere, including against a pulled production snapshot with any Python.

Transforms (all idempotent):
  1. Transport ``type`` → canonical English slug (other_transports + timeline).
  2. ``odwiedzone_miasta`` → ``visitedCities`` ([{country, city, dates}]).
  3. Accommodation ``usługodawca`` → ``provider``.
  4. Coordinates everywhere → ``[lat, lng]`` float array (was "lat,lng" string).
  5. Car-trip ``date`` + time-only ``departureTime``/``arrivalTime`` → ISO
     ``YYYY-MM-DDTHH:MM`` (keeps ``date`` for backward compatibility).
  6. Tickets: merge ``ticketFile`` into ``ticketUrls`` (single list).
  7. GPX ABSOLUTE RULE: wherever a record has ``gpxStats``, force
     ``distance`` = distanceKm and start/end coordinates = startCoord/endCoord,
     unconditionally overwriting manual values.

Usage:
  python canonical_model.py --db PATH            # dry run, prints what would change
  python canonical_model.py --db PATH --apply    # writes changes in a transaction
"""
import argparse
import json
import sqlite3
from collections import Counter

# ── canonical transport slugs ────────────────────────────────────────────────
CANONICAL_TYPES = {"train", "bus", "ferry", "metro", "tram", "taxi", "walk", "bicycle", "scooter", "cable_car", "tuk-tuk", "mixed", "other"}

TYPE_MAP = {
    # Polish → canonical
    "pociąg": "train", "pociag": "train",
    "autobus": "bus",
    "prom": "ferry",
    "tramwaj": "tram",
    "taksówka": "taxi", "taksowka": "taxi",
    "pieszo": "walk",
    "inne": "other",
    # legacy English variants that are not canonical
    "tuk_tuk": "tuk-tuk", "cablecar": "cable_car", "bike": "bicycle",
    "mieszany": "mixed", "mieszana": "mixed",
    "walking": "walk", "foot": "walk",
    # already-canonical map to themselves
    **{t: t for t in CANONICAL_TYPES},
}


def canon_type(value):
    if not value:
        return None
    v = str(value).strip().lower()
    return TYPE_MAP.get(v, "other")


def parse_coord(v):
    """Return [lat, lng] floats, or None. Accepts array or 'lat,lng' string."""
    if v is None or v == "":
        return None
    if isinstance(v, (list, tuple)) and len(v) >= 2:
        try:
            return [float(v[0]), float(v[1])]
        except (TypeError, ValueError):
            return None
    if isinstance(v, str):
        parts = v.split(",")
        if len(parts) >= 2:
            try:
                return [float(parts[0].strip()), float(parts[1].strip())]
            except ValueError:
                return None
    return None


def merge_tickets(d, stats):
    # Key presence, not truthiness: records often carry ``ticketFile: null`` which
    # must still be dropped. Empty result → store no key at all (canonical: no
    # empty arrays). Non-empty → single deduped ``ticketUrls`` list.
    if "ticketFile" not in d and "ticketUrls" not in d:
        return False
    merged, seen = [], set()
    for src in (d.get("ticketUrls"), d.get("ticketFile")):
        if isinstance(src, list):
            for u in src:
                if u and u not in seen:
                    seen.add(u); merged.append(u)
        elif isinstance(src, str) and src and src not in seen:
            seen.add(src); merged.append(src)
    before = ("ticketFile" in d, d.get("ticketUrls"))
    d.pop("ticketFile", None)
    if merged:
        d["ticketUrls"] = merged
    else:
        d.pop("ticketUrls", None)
    changed = before != (False, d.get("ticketUrls"))
    if changed:
        stats["tickets_merged"] += 1
    return changed


def apply_gpx_rule(d, stats, coord_setter):
    """GPX ABSOLUTE RULE: gpxStats wins over manual distance + start/end coords."""
    st = d.get("gpxStats")
    if not d.get("gpxUrl") or not isinstance(st, dict):
        return False
    changed = False
    gdist = st.get("distanceKm")
    if gdist is not None and d.get("distance") != gdist:
        d["distance"] = gdist
        stats["gpx_distance_fixed"] += 1
        changed = True
    sc, ec = parse_coord(st.get("startCoord")), parse_coord(st.get("endCoord"))
    if sc and coord_setter(d, "start", sc):
        stats["gpx_startcoord_fixed"] += 1; changed = True
    if ec and coord_setter(d, "end", ec):
        stats["gpx_endcoord_fixed"] += 1; changed = True
    return changed


# ── per-entity transforms ─────────────────────────────────────────────────────

def migrate_travel(d, stats):
    changed = False
    # visitedCities
    if "odwiedzone_miasta" in d and "visitedCities" not in d:
        out = []
        for m in d.get("odwiedzone_miasta") or []:
            out.append({
                "country": m.get("kraj") or m.get("country") or "",
                "city": m.get("miasto") or m.get("city") or "",
                "dates": m.get("daty") or m.get("dates") or [],
            })
        d["visitedCities"] = out
        d.pop("odwiedzone_miasta", None)
        stats["visitedCities_migrated"] += 1
        changed = True
    # accommodations
    for a in d.get("accommodation", []):
        if a.get("usługodawca") and not a.get("provider"):
            a["provider"] = a.pop("usługodawca")
            stats["provider_renamed"] += 1
            changed = True
        elif "usługodawca" in a:
            a.pop("usługodawca", None); changed = True
        co = parse_coord(a.get("coordinates"))
        if co is not None and a.get("coordinates") != co:
            a["coordinates"] = co; stats["acc_coord_arrayified"] += 1; changed = True
    # timeline
    for e in d.get("timeline", []):
        if e.get("transportType"):
            ct = canon_type(e["transportType"])
            if ct and e["transportType"] != ct:
                e["transportType"] = ct; stats["timeline_type_canon"] += 1; changed = True
        co = parse_coord(e.get("coordinates"))
        if co is not None and e.get("coordinates") != co:
            e["coordinates"] = co; stats["timeline_coord_arrayified"] += 1; changed = True
    return changed


def _flight_coord_setter(d, which, coord):
    key = "from" if which == "start" else "to"
    node = d.setdefault(key, {})
    if node.get("coordinates") != coord:
        node["coordinates"] = coord
        return True
    return False


def migrate_flight(d, stats):
    changed = False
    for key in ("from", "to"):
        node = d.get(key)
        if isinstance(node, dict):
            co = parse_coord(node.get("coordinates"))
            if co is not None and node.get("coordinates") != co:
                node["coordinates"] = co; stats["flight_coord_arrayified"] += 1; changed = True
    changed |= merge_tickets(d, stats)
    changed |= apply_gpx_rule(d, stats, _flight_coord_setter)
    return changed


def _flat_coord_setter(d, which, coord):
    key = "fromCoordinates" if which == "start" else "toCoordinates"
    if d.get(key) != coord:
        d[key] = coord
        return True
    return False


def migrate_car_trip(d, stats):
    changed = False
    for key in ("fromCoordinates", "toCoordinates"):
        co = parse_coord(d.get(key))
        if co is not None and d.get(key) != co:
            d[key] = co; stats["car_coord_arrayified"] += 1; changed = True
    # date + time-only → ISO departureTime/arrivalTime
    date = d.get("date")
    for tkey, dkey in (("departureTime", "date"), ("arrivalTime", "arrivalDate")):
        t = d.get(tkey)
        base = d.get(dkey) or date
        if t and "T" not in str(t) and base and len(str(t)) <= 5:
            d[tkey] = f"{base}T{t}"
            stats["car_datetime_iso"] += 1
            changed = True
    changed |= merge_tickets(d, stats)
    changed |= apply_gpx_rule(d, stats, _flat_coord_setter)
    return changed


def migrate_other(d, stats):
    changed = False
    ct = canon_type(d.get("type"))
    if ct and d.get("type") != ct:
        d["type"] = ct; stats["other_type_canon"] += 1; changed = True
    for key in ("fromCoordinates", "toCoordinates"):
        co = parse_coord(d.get(key))
        if co is not None and d.get(key) != co:
            d[key] = co; stats["other_coord_arrayified"] += 1; changed = True
    changed |= merge_tickets(d, stats)
    changed |= apply_gpx_rule(d, stats, _flat_coord_setter)
    return changed


def migrate_simple_coord(d, stats, key="coordinates", counter="coord_arrayified"):
    co = parse_coord(d.get(key))
    if co is not None and d.get(key) != co:
        d[key] = co; stats[counter] += 1
        return True
    return False


TABLE_MIGRATORS = {
    "travels": migrate_travel,
    "flights": migrate_flight,
    "car_trips": migrate_car_trip,
    "other_transports": migrate_other,
    "photos": lambda d, s: migrate_simple_coord(d, s, counter="photo_coord_arrayified"),
    "souvenirs": lambda d, s: migrate_simple_coord(d, s, counter="souvenir_coord_arrayified"),
}


def run(db_path, apply=False):
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    stats = Counter()
    rows_changed = Counter()
    for table, migrator in TABLE_MIGRATORS.items():
        for r in conn.execute(f"SELECT id, user_id, data FROM {table}").fetchall():
            try:
                d = json.loads(r["data"])
            except (TypeError, json.JSONDecodeError):
                continue
            if not isinstance(d, dict):
                continue
            if migrator(d, stats):
                rows_changed[table] += 1
                if apply:
                    conn.execute(
                        f"UPDATE {table} SET data=? WHERE id=? AND user_id=?",
                        (json.dumps(d, ensure_ascii=False), r["id"], r["user_id"]),
                    )
    if apply:
        conn.commit()
    conn.close()

    print("=== rows changed per table ===")
    for t in TABLE_MIGRATORS:
        print(f"  {t:18s} {rows_changed[t]}")
    print("=== transform counts ===")
    for k in sorted(stats):
        print(f"  {k:28s} {stats[k]}")
    print(f"=== MODE: {'APPLIED (written)' if apply else 'DRY RUN (no writes)'} ===")
    return stats, rows_changed


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", required=True, help="path to travels.db")
    ap.add_argument("--apply", action="store_true", help="write changes (default: dry run)")
    args = ap.parse_args()
    run(args.db, apply=args.apply)
