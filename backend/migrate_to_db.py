#!/usr/bin/env python3
"""
One-time migration: JSON files → SQLite DB.
Creates admin user from user.json and imports all data.

Usage:
    cd backend
    python migrate_to_db.py
"""
import json
import sys
import uuid
from pathlib import Path

# Ensure app package is importable
sys.path.insert(0, str(Path(__file__).parent))

from app.database import init_db, db
from app.services.user_service import create_user, get_user_by_username, has_any_admin
from app.config import settings

DATA_PATH = settings.data_path / "data"


def _read_json(path: Path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"  [skip] {path.name}: {e}")
        return None


def _migrate_user() -> int:
    user_file = DATA_PATH / "user.json"
    username = "admin"
    email = "admin@localhost"
    existing_hash = None

    if user_file.exists():
        data = _read_json(user_file)
        if data:
            raw_username = data.get("username", username)
            if "@" in raw_username:
                email = raw_username
                username = raw_username.split("@")[0]
            else:
                username = raw_username
                email = data.get("email", email)
            existing_hash = data.get("password_hash") or data.get("hashed_password")

    existing = get_user_by_username(username)
    if existing:
        print(f"  Admin '{username}' already exists (id={existing.id})")
        return existing.id

    if existing_hash:
        with db() as conn:
            cur = conn.execute(
                """INSERT INTO users (email, username, hashed_password, is_active, is_approved,
                   is_admin, approval_token) VALUES (?,?,?,?,?,?,?)""",
                (email, username, existing_hash, 1, 1, 1, None)
            )
            new_id = cur.lastrowid
        from app.services.user_service import get_user_by_id
        user = get_user_by_id(new_id)
        print(f"  Created admin '{username}' from existing hash (id={user.id})")
    else:
        user = create_user(username=username, email=email, password="changeme",
                           is_admin=True, is_active=True, is_approved=True)
        print(f"  Created admin '{username}' with password 'changeme' (id={user.id})")
        print("  !! Change this password immediately !!")

    return user.id


_TABLES_WITH_TRAVEL_ID = {"flights", "car_trips", "other_transports", "photos", "souvenirs"}


def _insert_rows(table: str, user_id: int, rows: list):
    with db() as conn:
        for row in rows:
            row_id = row.get("id") or str(uuid.uuid4())
            if table in _TABLES_WITH_TRAVEL_ID:
                conn.execute(
                    f"INSERT OR REPLACE INTO {table} (id, user_id, travel_id, data) VALUES (?,?,?,?)",
                    (row_id, user_id, row.get("travelId", ""), json.dumps(row, ensure_ascii=False))
                )
            else:
                conn.execute(
                    f"INSERT OR REPLACE INTO {table} (id, user_id, data) VALUES (?,?,?)",
                    (row_id, user_id, json.dumps(row, ensure_ascii=False))
                )
    print(f"  {table}: {len(rows)} rows")


def migrate(admin_id: int):
    # Travels
    index = _read_json(DATA_PATH / "travels-index.json")
    travels = []
    if index and index.get("travels"):
        for entry in index["travels"]:
            rel = entry.get("path", "").lstrip("./")
            travel = _read_json(settings.data_path / rel)
            if travel:
                travels.append(travel)
    _insert_rows("travels", admin_id, travels)

    # Photos
    photos_data = _read_json(DATA_PATH / "photos.json")
    if photos_data:
        photos = photos_data.get("photos", [])
        _insert_rows("photos", admin_id, photos)

    # Flights
    flights_data = _read_json(DATA_PATH / "transports" / "flights.json")
    if flights_data:
        _insert_rows("flights", admin_id, flights_data.get("flights", []))

    # Car trips
    car_data = _read_json(DATA_PATH / "transports" / "car-trips.json")
    if car_data:
        _insert_rows("car_trips", admin_id, car_data.get("carTrips", []))

    # Other transports
    other_data = _read_json(DATA_PATH / "transports" / "other-transports.json")
    if other_data:
        _insert_rows("other_transports", admin_id, other_data.get("transports", []))

    # Souvenirs
    souvenirs_data = _read_json(DATA_PATH / "souvenirs.json")
    if souvenirs_data:
        _insert_rows("souvenirs", admin_id, souvenirs_data.get("souvenirs", []))


if __name__ == "__main__":
    print("=== Travels 2.0 - migracja JSON -> SQLite ===")
    print(f"DB: {settings.db_path}")
    print()

    print("1. Inicjalizacja bazy danych...")
    init_db()
    print("   OK")

    print("2. Tworzenie/wykrywanie użytkownika admin...")
    admin_id = _migrate_user()

    print("3. Import danych...")
    migrate(admin_id)

    print()
    print("=== Migracja zakończona ===")
    print("Możesz teraz uruchomić backend. Zaloguj się jako admin i zmień hasło.")
