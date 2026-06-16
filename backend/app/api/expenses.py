from fastapi import APIRouter, Depends, Query
from typing import Optional

from ..dependencies import get_current_user
from ..services.data_loader import get_data_loader
from ..services.expense_aggregator import build_all_expenses

router = APIRouter(prefix="/api/expenses", tags=["expenses"])


@router.get("")
async def list_expenses(
    travel_id: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    payment_method: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    sort: Optional[str] = Query("date_desc"),
    page: int = Query(1, ge=1),
    per_page: int = Query(100, ge=1, le=500),
    _: str = Depends(get_current_user),
):
    loader = get_data_loader()
    expenses = build_all_expenses(
        loader.travels,
        loader.flights,
        loader.car_trips,
        loader.other_transports,
        loader.souvenirs,
    )

    if travel_id:
        expenses = [e for e in expenses if e.get("travelId") == travel_id]
    if category:
        expenses = [e for e in expenses if e.get("category") == category]
    if payment_method:
        expenses = [e for e in expenses if e.get("paymentMethod") == payment_method]
    if search:
        q = search.lower()
        expenses = [
            e for e in expenses
            if q in (e.get("name") or "").lower()
            or q in (e.get("location") or "").lower()
        ]

    # Sort
    reverse = sort.endswith("_desc") if sort else True
    sort_key_name = sort.split("_")[0] if sort else "date"
    key_map = {"date": "date", "amount": "amountPln", "name": "name"}
    key = key_map.get(sort_key_name, "date")
    expenses.sort(key=lambda e: e.get(key) or "", reverse=reverse)

    total = len(expenses)
    total_pln = sum(e.get("amountPln", 0) or 0 for e in expenses)
    start = (page - 1) * per_page

    return {
        "total": total,
        "totalPln": round(total_pln, 2),
        "page": page,
        "perPage": per_page,
        "totalPages": (total + per_page - 1) // per_page,
        "items": expenses[start:start + per_page],
    }


@router.get("/summary")
async def expenses_summary(_: str = Depends(get_current_user)):
    loader = get_data_loader()
    expenses = build_all_expenses(
        loader.travels,
        loader.flights,
        loader.car_trips,
        loader.other_transports,
        loader.souvenirs,
    )

    from collections import defaultdict
    by_category = defaultdict(float)
    by_travel = defaultdict(float)
    by_payment = defaultdict(float)
    total = 0.0

    for e in expenses:
        pln = e.get("amountPln", 0) or 0
        total += pln
        by_category[e.get("category", "inne")] += pln
        by_travel[e.get("travelId", "")] += pln
        by_payment[e.get("paymentMethod", "inne")] += pln

    return {
        "totalPln": round(total, 2),
        "byCategory": {k: round(v, 2) for k, v in by_category.items()},
        "byTravel": {k: round(v, 2) for k, v in by_travel.items()},
        "byPaymentMethod": {k: round(v, 2) for k, v in by_payment.items()},
    }
