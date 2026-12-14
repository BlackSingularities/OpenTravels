"""Cached GPX/CSV track-point parsing.

Parsing a GPX file (ElementTree over potentially thousands of trkpt nodes) is
the single most expensive step in building travel summaries and map data —
and both api/map.py and api/transport.py re-parsed every file from disk on
every request. Track files are immutable once uploaded (a re-upload changes
mtime), so caching on (path, mtime) gives correct invalidation for free.
"""
import csv as csv_mod
import xml.etree.ElementTree as ET
from functools import lru_cache
from pathlib import Path
from typing import List, Tuple


def _parse_gpx_file(path_str: str) -> Tuple[Tuple[float, float], ...]:
    coords: List[Tuple[float, float]] = []
    try:
        tree = ET.parse(path_str)
        root = tree.getroot()
        ns = root.tag.split("}")[0] + "}" if root.tag.startswith("{") else ""
        for trkpt in root.findall(f".//{ns}trkpt"):
            lat, lon = trkpt.get("lat"), trkpt.get("lon")
            if lat and lon:
                coords.append((float(lat), float(lon)))
    except Exception:
        pass
    return tuple(coords)


def _parse_fr24_csv_file(path_str: str) -> Tuple[Tuple[float, float], ...]:
    coords: List[Tuple[float, float]] = []
    try:
        with open(path_str, encoding="utf-8") as f:
            for row in csv_mod.DictReader(f):
                pos = row.get("Position", "").strip('"')
                if pos:
                    parts = pos.split(",")
                    if len(parts) == 2:
                        try:
                            coords.append((float(parts[0]), float(parts[1])))
                        except ValueError:
                            pass
    except Exception:
        pass
    return tuple(coords)


@lru_cache(maxsize=4096)
def _parse_gpx_cached(path_str: str, mtime_ns: int) -> Tuple[Tuple[float, float], ...]:
    return _parse_gpx_file(path_str)


@lru_cache(maxsize=1024)
def _parse_fr24_csv_cached(path_str: str, mtime_ns: int) -> Tuple[Tuple[float, float], ...]:
    return _parse_fr24_csv_file(path_str)


def parse_gpx_trackpoints(path: Path) -> List[List[float]]:
    """Return [[lat, lon], ...] for a GPX file's trkpt nodes, cached by (path, mtime)."""
    try:
        mtime_ns = path.stat().st_mtime_ns
    except OSError:
        return []
    return [[lat, lon] for lat, lon in _parse_gpx_cached(str(path), mtime_ns)]


def parse_fr24_csv_trackpoints(path: Path) -> List[List[float]]:
    """Return [[lat, lon], ...] for a FlightRadar24 CSV file, cached by (path, mtime)."""
    try:
        mtime_ns = path.stat().st_mtime_ns
    except OSError:
        return []
    return [[lat, lon] for lat, lon in _parse_fr24_csv_cached(str(path), mtime_ns)]


@lru_cache(maxsize=512)
def _parse_timed_cached(path_str: str, mtime_ns: int) -> Tuple[Tuple[float, float, float], ...]:
    from .recorder_service import parse_csv_points, parse_gpx_points
    try:
        data = Path(path_str).read_bytes()
        pts = parse_csv_points(data) if path_str.lower().endswith(".csv") else parse_gpx_points(data)
    except Exception:
        return ()
    timed = sorted((p["t"], p["lat"], p["lon"]) for p in pts if p.get("t") is not None)
    return tuple(timed)


def parse_timed_trackpoints(path: Path) -> List[Tuple[float, float, float]]:
    """[(unix_utc, lat, lon), ...] sorted by time — only the points that carry a
    time (FR24 CSV `Timestamp`/`UTC`, GPX `<time>`); cached by (path, mtime)."""
    try:
        mtime_ns = path.stat().st_mtime_ns
    except OSError:
        return []
    return list(_parse_timed_cached(str(path), mtime_ns))
