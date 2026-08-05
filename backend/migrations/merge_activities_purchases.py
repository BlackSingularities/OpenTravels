"""Merge activities + purchases into the unified ``expenses`` table.

Activities lived only inside ``travels.data.timeline`` (entries with
``type == "activity"``, no SQL table of their own). Purchases lived in the
``souvenirs`` table. Both are now first-class rows in ``expenses`` with a
``kind`` field ("activity" | "purchase") so they can be edited and displayed
as one thing — the Wydatki (expenses) list — instead of two parallel models.

Pure stdlib (sqlite3/json), same shape as canonical_model.py, so it runs
anywhere including against a pulled production snapshot. Idempotent: reruns
on every server startup are no-ops after the first successful run, because
rows are inserted with ``INSERT OR IGNORE`` keyed on the same ``(id, user_id)``
primary key as the source record (or a deterministic id derived from
travel_id+date+name for legacy activity entries that never had one).

This migration COPIES — it never deletes rows from ``souvenirs`` or entries
from ``travels.data.timeline``. Those become inert, unread backups; nothing
in the application reads them once the rest of the merge lands.

Usage:
  python merge_activities_purchases.py --db PATH            # dry run
  python merge_activities_purchases.py --db PATH --apply    # writes changes
"""
import argparse
import hashlib
import json
import sqlite3
from collections import Counter


def _souvenir_to_expense(row_id, data: dict) -> dict:
    out = dict(data)
    out["id"] = row_id
    out["kind"] = "purchase"
    # Old souvenir "type" (Magnes/Koszulka/Wiza/...) becomes the purchase category.
    if "type" in out:
        out["category"] = out.pop("type")
    return out


def _activity_entry_id(travel_id: str, entry: dict) -> str:
    existing = entry.get("id")
    if existing:
        return str(existing)
    basis = f"{travel_id}|{entry.get('date', '')}|{entry.get('name', '')}"
    return hashlib.sha1(basis.encode("utf-8")).hexdigest()[:12]


def _activity_to_expense(travel_id: str, entry: dict) -> dict:
    out = dict(entry)
    out["id"] = _activity_entry_id(travel_id, entry)
    out["kind"] = "activity"
    out["travelId"] = travel_id
    out.pop("type", None)  # "activity"/"purchase" now lives in "kind"
    return out


def run(db_path, apply=False):
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    stats = Counter()

    to_insert = []  # (id, user_id, travel_id, data_dict)

    for r in conn.execute("SELECT id, user_id, travel_id, data FROM souvenirs").fetchall():
        try:
            d = json.loads(r["data"])
        except (TypeError, json.JSONDecodeError):
            continue
        if not isinstance(d, dict):
            continue
        expense = _souvenir_to_expense(r["id"], d)
        to_insert.append((r["id"], r["user_id"], r["travel_id"], expense))
        stats["purchases_migrated"] += 1

    for r in conn.execute("SELECT id, user_id, data FROM travels").fetchall():
        try:
            d = json.loads(r["data"])
        except (TypeError, json.JSONDecodeError):
            continue
        if not isinstance(d, dict) or not d.get("id"):
            continue
        travel_id = d["id"]
        for entry in d.get("timeline", []) or []:
            if entry.get("type") != "activity":
                continue
            expense = _activity_to_expense(travel_id, entry)
            to_insert.append((expense["id"], r["user_id"], travel_id, expense))
            stats["activities_migrated"] += 1

    inserted = 0
    if apply:
        for item_id, user_id, travel_id, data in to_insert:
            cur = conn.execute(
                "INSERT OR IGNORE INTO expenses (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
                (item_id, user_id, travel_id, json.dumps(data, ensure_ascii=False)),
            )
            if cur.rowcount:
                inserted += 1
        conn.commit()
    conn.close()

    print("=== merge_activities_purchases ===")
    print(f"  purchases seen     {stats['purchases_migrated']}")
    print(f"  activities seen    {stats['activities_migrated']}")
    if apply:
        print(f"  rows inserted      {inserted} (rest already present — idempotent)")
    print(f"=== MODE: {'APPLIED (written)' if apply else 'DRY RUN (no writes)'} ===")
    return stats, inserted


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", required=True, help="path to travels.db")
    ap.add_argument("--apply", action="store_true", help="write changes (default: dry run)")
    args = ap.parse_args()
    run(args.db, apply=args.apply)
