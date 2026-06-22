import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..config import settings
from .image_service import ensure_thumbnail, rewrite_path, rewrite_paths
from .currency_service import currency_service


def _read_json(path: Path) -> Optional[Any]:
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def _rewrite_travel(travel: dict) -> dict:
    travel["coverImage"] = rewrite_path(travel.get("coverImage"))
    travel["cover-thumbnail"] = rewrite_path(travel.get("cover-thumbnail"))

    for acc in travel.get("accommodation", []):
        acc["photos"] = rewrite_paths(acc.get("photos", []))

    for entry in travel.get("timeline", []):
        entry["photos"] = rewrite_paths(entry.get("photos", []))

    return travel


def _rewrite_photo(photo: dict) -> dict:
    raw_image = photo.get("imagePath")
    raw_thumb = photo.get("thumbnailPath")
    photo["imagePath"] = rewrite_path(raw_image)
    photo["thumbnailPath"] = ensure_thumbnail(raw_image, raw_thumb)
    return photo


def _rewrite_souvenir(souvenir: dict) -> dict:
    souvenir["imagePath"] = rewrite_path(souvenir.get("imagePath"))
    souvenir["thumbnailPath"] = rewrite_path(souvenir.get("thumbnailPath"))
    return souvenir


class DataLoader:
    def __init__(self):
        self.travels: List[dict] = []
        self.photos: List[dict] = []
        self.flights: List[dict] = []
        self.car_trips: List[dict] = []
        self.other_transports: List[dict] = []
        self.souvenirs: List[dict] = []
        self.airports: Dict[str, Any] = {}
        self.exchange_rates: List[dict] = []
        self._loaded = False

    def load_all(self) -> None:
        if self._loaded:
            return

        data_path = settings.data_path

        # Exchange rates first (needed for currency conversions)
        rates_data = _read_json(data_path / "data" / "exchange-rates.json")
        if rates_data:
            self.exchange_rates = rates_data.get("rates", [])
            currency_service.load(self.exchange_rates)

        # Travels from index
        index = _read_json(data_path / "data" / "travels-index.json")
        if index and index.get("travels"):
            for entry in index["travels"]:
                rel_path = entry.get("path", "").lstrip("./")
                travel = _read_json(data_path / rel_path)
                if travel:
                    self.travels.append(_rewrite_travel(travel))

        # Sort travels by startDate descending (newest first)
        self.travels.sort(key=lambda t: t.get("startDate", ""), reverse=True)

        # Photos
        photos_data = _read_json(data_path / "data" / "photos.json")
        if photos_data:
            self.photos = [_rewrite_photo(p) for p in photos_data.get("photos", [])]

        # Flights
        flights_data = _read_json(data_path / "data" / "transports" / "flights.json")
        if flights_data:
            self.flights = flights_data.get("flights", [])

        # Car trips
        car_data = _read_json(data_path / "data" / "transports" / "car-trips.json")
        if car_data:
            self.car_trips = car_data.get("carTrips", [])

        # Other transports
        other_data = _read_json(data_path / "data" / "transports" / "other-transports.json")
        if other_data:
            self.other_transports = other_data.get("transports", [])

        # Souvenirs
        souvenirs_data = _read_json(data_path / "data" / "souvenirs.json")
        if souvenirs_data:
            self.souvenirs = [_rewrite_souvenir(s) for s in souvenirs_data.get("souvenirs", [])]

        # Airports
        airports_data = _read_json(data_path / "data" / "airports.json")
        if airports_data:
            self.airports = airports_data.get("airports", airports_data)

        self._loaded = True

    def get_travel_by_id(self, travel_id: str) -> Optional[dict]:
        return next((t for t in self.travels if t["id"] == travel_id), None)

    def get_photos_by_travel_id(self, travel_id: str) -> List[dict]:
        travel = self.get_travel_by_id(travel_id)
        photo_ids: set = set()

        def collect_ids(obj):
            if isinstance(obj, list):
                for item in obj:
                    if isinstance(item, str) and item.startswith("photo"):
                        photo_ids.add(item)
                    elif isinstance(item, dict):
                        collect_ids(item)
            elif isinstance(obj, dict):
                for k, v in obj.items():
                    collect_ids(v)

        if travel:
            collect_ids(travel)

        return [p for p in self.photos if p.get("id") in photo_ids or p.get("travelId") == travel_id]

    def get_flights_by_travel_id(self, travel_id: str) -> List[dict]:
        return [f for f in self.flights if f.get("travelId") == travel_id]

    def get_car_trips_by_travel_id(self, travel_id: str) -> List[dict]:
        return [c for c in self.car_trips if c.get("travelId") == travel_id]

    def get_other_transports_by_travel_id(self, travel_id: str) -> List[dict]:
        return [t for t in self.other_transports if t.get("travelId") == travel_id]

    def get_souvenirs_by_travel_id(self, travel_id: str) -> List[dict]:
        return [s for s in self.souvenirs if s.get("travelId") == travel_id]

    def get_accommodations(self) -> List[dict]:
        result = []
        for travel in self.travels:
            for acc in travel.get("accommodation", []):
                result.append({
                    **acc,
                    "travelId": travel["id"],
                    "travelName": travel["name"],
                    "travelCountries": travel.get("countries", []),
                })
        return result

    def get_all_places(self) -> List[dict]:
        seen = set()
        places = []
        for travel in self.travels:
            for entry in travel.get("timeline", []):
                if entry.get("type") == "activity":
                    key = (entry.get("name", ""), entry.get("location", ""))
                    if key not in seen:
                        seen.add(key)
                        places.append({**entry, "travelId": travel["id"], "travelName": travel["name"]})
        return places


@lru_cache(maxsize=1)
def get_data_loader() -> DataLoader:
    loader = DataLoader()
    loader.load_all()
    return loader
