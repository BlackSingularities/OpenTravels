from fastapi import APIRouter, Depends, Query
from typing import Optional
from collections import defaultdict

from ..dependencies import get_current_user
from ..services.user_service import User
from ..services.data_service import get_data_service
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
    current_user: User = Depends(get_current_user),
):
    ds = get_data_service(current_user.id)
    expenses = build_all_expenses(ds.travels, ds.flights, ds.car_trips, ds.other_transports, ds.expense_items, with_source=True)

    if travel_id:
        expenses = [e for e in expenses if e.get("travelId") == travel_id]
    if category:
        expenses = [e for e in expenses if e.get("category") == category]
    if payment_method:
        expenses = [e for e in expenses if e.get("paymentMethod") == payment_method]
    if search:
        q = search.lower()
        expenses = [e for e in expenses if q in (e.get("name") or "").lower()]

    reverse = sort.endswith("_desc") if sort else True
    sort_key_name = sort.split("_")[0] if sort else "date"
    key = {"date": "date", "amount": "amountPln", "name": "name"}.get(sort_key_name, "date")
    expenses.sort(key=lambda e: e.get(key) or "", reverse=reverse)

    total = len(expenses)
    total_pln = sum(e.get("amountPln", 0) or 0 for e in expenses)
    start = (page - 1) * per_page
    return {
        "total": total, "totalPln": round(total_pln, 2), "page": page, "perPage": per_page,
        "totalPages": (total + per_page - 1) // per_page,
        "items": expenses[start:start + per_page],
    }


@router.get("/summary")
async def expenses_summary(current_user: User = Depends(get_current_user)):
    from datetime import date as date_type
    ds = get_data_service(current_user.id)
    expenses = build_all_expenses(ds.travels, ds.flights, ds.car_trips, ds.other_transports, ds.expense_items)
    by_cat, by_travel, by_pay = defaultdict(float), defaultdict(float), defaultdict(float)
    total = 0.0
    dates = []
    for e in expenses:
        pln = e.get("amountPln", 0) or 0
        total += pln
        by_cat[e.get("category", "inne")] += pln
        by_travel[e.get("travelId", "")] += pln
        by_pay[e.get("paymentMethod", "inne")] += pln
        d = (e.get("date") or "")[:10]
        if d:
            dates.append(d)
    count = len(expenses)
    avg_per_transaction = round(total / count, 2) if count else 0
    if dates:
        min_d = min(dates)
        max_d = max(dates)
        try:
            days = (date_type.fromisoformat(max_d) - date_type.fromisoformat(min_d)).days + 1
        except Exception:
            days = 1
    else:
        days = 1
    avg_per_day = round(total / days, 2) if days else 0
    return {
        "totalPln": round(total, 2),
        "count": count,
        "avgPerTransaction": avg_per_transaction,
        "avgPerDay": avg_per_day,
        "byCategory": {k: round(v, 2) for k, v in by_cat.items()},
        "byTravel": {k: round(v, 2) for k, v in by_travel.items()},
        "byPaymentMethod": {k: round(v, 2) for k, v in by_pay.items()},
    }
