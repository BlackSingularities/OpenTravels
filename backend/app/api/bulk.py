"""Bulk editor API — cross-travel listing, bulk delete, and travel reassignment."""
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Body, Depends, HTTPException

from ..dependencies import get_writable_user
from ..services.user_service import User, get_effective_user_id
from ..services.data_service import DataService, get_data_service
from ..services import editor_service as svc

router = APIRouter(prefix="/api/bulk", tags=["bulk"])

_FLAT_TABLES = {
    "flights": "flights",
    "car-trips": "car_trips",
    "other-transports": "other_transports",
    "souvenirs": "souvenirs",
    "photos": "photos",
}


def _travel_name_map(ds: DataService) -> Dict[str, str]:
    return {t["id"]: t.get("name", t["id"]) for t in ds.travels}


# ── List endpoints ────────────────────────────────────────────────────────────

@router.get("/accommodations")
async def list_accommodations(current_user: User = Depends(get_writable_user)):
    uid = get_effective_user_id(current_user.id)
    ds = get_data_service(uid)
    result = []
    for travel in ds.travels:
        tid = travel.get("id", "")
        tname = travel.get("name", tid)
        accs = travel.get("accommodation", [])
        needs_save = any(not a.get("id") for a in accs)
        if needs_save:
            for a in accs:
                if not a.get("id"):
                    a["id"] = svc.generate_id()
            travel["accommodation"] = accs
            from ..database import db
            import json as _json
            with db() as conn:
                conn.execute(
                    "UPDATE travels SET data=? WHERE id=? AND user_id=?",
                    (_json.dumps(travel), tid, uid),
                )
        for acc in accs:
            result.append({**acc, "travelId": tid, "travelName": tname})
    return result


@router.get("/flights")
async def list_flights(current_user: User = Depends(get_writable_user)):
    uid = get_effective_user_id(current_user.id)
    ds = get_data_service(uid)
    names = _travel_name_map(ds)
    return [{**f, "travelName": names.get(f.get("travelId", ""), "")} for f in ds.flights]


@router.get("/car-trips")
async def list_car_trips(current_user: User = Depends(get_writable_user)):
    uid = get_effective_user_id(current_user.id)
    ds = get_data_service(uid)
    names = _travel_name_map(ds)
    return [{**t, "travelName": names.get(t.get("travelId", ""), "")} for t in ds.car_trips]


@router.get("/other-transports")
async def list_other_transports(current_user: User = Depends(get_writable_user)):
    uid = get_effective_user_id(current_user.id)
    ds = get_data_service(uid)
    names = _travel_name_map(ds)
    return [{**t, "travelName": names.get(t.get("travelId", ""), "")} for t in ds.other_transports]


@router.get("/souvenirs")
async def list_souvenirs(current_user: User = Depends(get_writable_user)):
    uid = get_effective_user_id(current_user.id)
    ds = get_data_service(uid)
    names = _travel_name_map(ds)
    return [{**s, "travelName": names.get(s.get("travelId", ""), "")} for s in ds.souvenirs]


@router.get("/timeline")
async def list_timeline(current_user: User = Depends(get_writable_user)):
    uid = get_effective_user_id(current_user.id)
    ds = get_data_service(uid)
    result = []
    for travel in ds.travels:
        tid = travel.get("id", "")
        tname = travel.get("name", tid)
        for ev in travel.get("timeline", []):
            if ev.get("type") == "activity":
                result.append({**ev, "travelId": tid, "travelName": tname})
    return result


# ── Bulk delete ───────────────────────────────────────────────────────────────

@router.delete("/flights")
async def bulk_delete_flights(ids: List[str] = Body(..., embed=True), current_user: User = Depends(get_writable_user)):
    uid = get_effective_user_id(current_user.id)
    count = svc.bulk_delete_flat(uid, "flights", ids)
    return {"deleted": count}


@router.delete("/car-trips")
async def bulk_delete_car_trips(ids: List[str] = Body(..., embed=True), current_user: User = Depends(get_writable_user)):
    uid = get_effective_user_id(current_user.id)
    count = svc.bulk_delete_flat(uid, "car_trips", ids)
    return {"deleted": count}


@router.delete("/other-transports")
async def bulk_delete_other_transports(ids: List[str] = Body(..., embed=True), current_user: User = Depends(get_writable_user)):
    uid = get_effective_user_id(current_user.id)
    count = svc.bulk_delete_flat(uid, "other_transports", ids)
    return {"deleted": count}


@router.delete("/souvenirs")
async def bulk_delete_souvenirs(ids: List[str] = Body(..., embed=True), current_user: User = Depends(get_writable_user)):
    uid = get_effective_user_id(current_user.id)
    count = svc.bulk_delete_flat(uid, "souvenirs", ids)
    return {"deleted": count}


@router.delete("/accommodations")
async def bulk_delete_accommodations(
    items: List[Dict[str, str]] = Body(..., embed=True),
    current_user: User = Depends(get_writable_user)
):
    """items: [{travel_id, acc_id}]"""
    uid = get_effective_user_id(current_user.id)
    count = svc.bulk_delete_accommodations(uid, items)
    return {"deleted": count}


@router.delete("/timeline")
async def bulk_delete_timeline(
    items: List[Dict[str, str]] = Body(..., embed=True),
    current_user: User = Depends(get_writable_user)
):
    """items: [{travel_id, event_id}]"""
    uid = get_effective_user_id(current_user.id)
    count = svc.bulk_delete_timeline(uid, items)
    return {"deleted": count}


# ── Reassign to different travel ──────────────────────────────────────────────

@router.put("/flights/reassign")
async def reassign_flights(
    body: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_writable_user)
):
    uid = get_effective_user_id(current_user.id)
    count = svc.reassign_flat(uid, "flights", body.get("ids", []), body["travel_id"])
    return {"moved": count}


@router.put("/car-trips/reassign")
async def reassign_car_trips(
    body: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_writable_user)
):
    uid = get_effective_user_id(current_user.id)
    count = svc.reassign_flat(uid, "car_trips", body.get("ids", []), body["travel_id"])
    return {"moved": count}


@router.put("/other-transports/reassign")
async def reassign_other_transports(
    body: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_writable_user)
):
    uid = get_effective_user_id(current_user.id)
    count = svc.reassign_flat(uid, "other_transports", body.get("ids", []), body["travel_id"])
    return {"moved": count}


@router.put("/souvenirs/reassign")
async def reassign_souvenirs(
    body: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_writable_user)
):
    uid = get_effective_user_id(current_user.id)
    count = svc.reassign_flat(uid, "souvenirs", body.get("ids", []), body["travel_id"])
    return {"moved": count}


@router.put("/accommodations/reassign")
async def reassign_accommodations(
    body: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_writable_user)
):
    """body: {items: [{travel_id, acc_id}], travel_id: str}"""
    uid = get_effective_user_id(current_user.id)
    to_travel = body.get("travel_id", "")
    count = 0
    for item in body.get("items", []):
        if svc.reassign_accommodation(uid, item["travel_id"], item["acc_id"], to_travel):
            count += 1
    return {"moved": count}


@router.put("/timeline/reassign")
async def reassign_timeline(
    body: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_writable_user)
):
    """body: {items: [{travel_id, event_id}], travel_id: str}"""
    uid = get_effective_user_id(current_user.id)
    to_travel = body.get("travel_id", "")
    count = 0
    for item in body.get("items", []):
        if svc.reassign_timeline_event(uid, item["travel_id"], item["event_id"], to_travel):
            count += 1
    return {"moved": count}
