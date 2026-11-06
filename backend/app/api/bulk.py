"""Bulk editor API — cross-travel listing, bulk delete, and travel reassignment."""
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Body, Depends, HTTPException

from ..dependencies import get_premium_writable_user as get_writable_user
from ..services.user_service import User, get_effective_user_id
from ..services.data_service import DataService, get_data_service
from ..services import editor_service as svc

router = APIRouter(prefix="/api/bulk", tags=["bulk"])

_FLAT_TABLES = {
    "flights": "flights",
    "car-trips": "car_trips",
    "other-transports": "other_transports",
    "expenses": "expenses",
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


@router.get("/expenses")
async def list_expense_items(current_user: User = Depends(get_writable_user)):
    uid = get_effective_user_id(current_user.id)
    ds = get_data_service(uid)
    names = _travel_name_map(ds)
    return [{**e, "travelName": names.get(e.get("travelId", ""), "")} for e in ds.expense_items]


@router.put("/{entity}/save")
async def save_grid(
    entity: str,
    rows: List[Dict[str, Any]] = Body(..., embed=True),
    current_user: User = Depends(get_writable_user),
):
    """Persist many spreadsheet-edited rows in one request."""
    uid = get_effective_user_id(current_user.id)
    handlers = {
        "flights": lambda row: svc.update_flight(uid, str(row["id"]), row),
        "car-trips": lambda row: svc.update_car_trip(uid, str(row["id"]), row),
        "other-transports": lambda row: svc.update_other_transport(uid, str(row["id"]), row),
        "expenses": lambda row: svc.update_expense_item(uid, str(row["id"]), row),
        "accommodations": lambda row: svc.update_accommodation(uid, str(row["travelId"]), str(row["id"]), row),
    }
    handler = handlers.get(entity)
    if not handler:
        raise HTTPException(400, "Nieprawidłowy typ danych")
    saved = 0
    for row in rows:
        if not row.get("id"):
            continue
        clean = {k: v for k, v in row.items() if k not in {"travelName"}}
        if handler(clean):
            saved += 1
    return {"saved": saved, "requested": len(rows)}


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


@router.delete("/expenses")
async def bulk_delete_expenses(ids: List[str] = Body(..., embed=True), current_user: User = Depends(get_writable_user)):
    uid = get_effective_user_id(current_user.id)
    count = svc.bulk_delete_flat(uid, "expenses", ids)
    return {"deleted": count}


@router.put("/photos/coordinates")
async def bulk_set_photo_coordinates(
    ids: List[str] = Body(...),
    coordinates: Optional[List[float]] = Body(None),
    current_user: User = Depends(get_writable_user),
):
    uid = get_effective_user_id(current_user.id)
    # The photo editor works across both sources, so one call may carry
    # uploaded ids and NAS-library ids (prefixed "lib:") at the same time.
    library_ids = [i for i in ids if i.startswith("lib:")]
    own_ids = [i for i in ids if not i.startswith("lib:")]
    count = svc.bulk_set_photo_coordinates(uid, own_ids, coordinates) if own_ids else 0
    if library_ids:
        from ..services import library_service as lib
        count += lib.set_coordinates_bulk(uid, library_ids, coordinates)
    return {"updated": count}


@router.delete("/photos")
async def bulk_delete_photos(ids: List[str] = Body(..., embed=True), current_user: User = Depends(get_writable_user)):
    uid = get_effective_user_id(current_user.id)
    count = svc.bulk_delete_flat(uid, "photos", ids)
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


@router.put("/photos/reassign")
async def reassign_photos(
    body: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_writable_user)
):
    uid = get_effective_user_id(current_user.id)
    count = svc.reassign_flat(uid, "photos", body.get("ids", []), body["travel_id"])
    return {"moved": count}


@router.put("/expenses/reassign")
async def reassign_expenses(
    body: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_writable_user)
):
    uid = get_effective_user_id(current_user.id)
    count = svc.reassign_flat(uid, "expenses", body.get("ids", []), body["travel_id"])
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


