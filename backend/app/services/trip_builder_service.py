"""From one sentence to a finished Plan ("Zaplanuj 10 dni w Japonii w kwietniu").

Joins the three planning parts of the app into one job, started by the Assistant:

1. ``trip_planner_service`` researches the destination and proposes the programme
   (the person's travel style, Wikivoyage, OSM, climate, their request),
2. the programme is written to the trip's scratchpad ("Brudnopis"), where it can be
   read and edited like any other notes; for a new destination the trip is created,
3. ``plan_view_service`` lays the scratchpad out into the Plan tab: a timetable of
   every day with journeys, prices, a map, bookings and tips.

Blocks written here have ids starting with ``aip-``; planning the same trip again
replaces only them. ``undo`` puts everything back.
"""
from __future__ import annotations

import json
from datetime import date, timedelta
from typing import Any, Callable, Dict, List, Optional

from ..database import db
from . import editor_service, plan_view_service, trip_planner_service as planner
from .travel_plan_service import clean_blocks, legacy_fields

BLOCK_PREFIX = "aip-"
STAGE_RESEARCH = "Zbieram informacje o miejscu i układam program…"
STAGE_DAYS = "Rozpisuję dni: godziny, przejazdy, ceny i mapę…"

Progress = Callable[[str], None]


# ── the programme as scratchpad blocks ───────────────────────────────────────

def _t(value: Any) -> str:
    """Text of whatever the model put in a text field."""
    if value is None or isinstance(value, bool):
        return ""
    if isinstance(value, (list, tuple)):
        return ", ".join(x for x in map(_t, value) if x)
    if isinstance(value, dict):
        return ", ".join(x for x in map(_t, value.values()) if x)
    return str(value).strip()


def _list(value: Any) -> list:
    return value if isinstance(value, list) else []


def _dict(value: Any) -> dict:
    return value if isinstance(value, dict) else {}


def _minutes(value: Any) -> str:
    return f"{_t(value)} min" if _t(value) else ""


def _bullets(values: Any) -> str:
    return "\n".join(f"- {x}" for x in map(_t, _list(values)) if x)


def _section(title: str, body: str) -> str:
    return f"### {title}\n{body}" if body.strip() else ""


def _join(*parts: str) -> str:
    return "\n\n".join(p for p in parts if p and p.strip())


def _day_rows(plan: dict, start: date) -> List[dict]:
    rows: List[dict] = []
    for index, day in enumerate(_list(plan.get("itinerary"))):
        if not isinstance(day, dict):
            continue
        when = (start + timedelta(days=index)).isoformat()
        currency = _t(_dict(plan.get("meta")).get("currency"))

        def add(place: str, description: str, time: str = "") -> None:
            if place or description:
                rows.append({"id": f"{BLOCK_PREFIX}d{index + 1}-{len(rows)}", "date": when, "time": time, "place": place[:300],
                             "description": description[:6000]})

        head = [x for x in (_t(day.get("theme")), f"nocleg: {_t(day.get('accommodationSuggestion'))}" if day.get("accommodationSuggestion") else "") if x]
        add(_t(day.get("city")), ". ".join(head))
        for block in _list(day.get("blocks")):
            if not isinstance(block, dict):
                continue
            facts = [
                "" if block.get("time") else _t(block.get("partOfDay")),
                _t(block.get("description")),
                f"czas: {_minutes(block['durationMin'])}" if block.get("durationMin") else "",
                f"koszt ok. {_t(block['costEstimate'])} {_t(block.get('currency')) or currency} za osobę" if block.get("costEstimate") else "",
                "wymaga rezerwacji" if block.get("bookingNeeded") is True else "",
                _t(block.get("tip")),
            ]
            add(_t(block.get("name")), ". ".join(x.rstrip(".") for x in facts if x), _t(block.get("time")))
        for leg in _list(day.get("transportLegs")):
            if isinstance(leg, dict):
                facts = [_t(leg.get("mode")), _minutes(leg.get("durationMin")),
                         f"ok. {_t(leg['costEstimate'])} {currency}" if leg.get("costEstimate") else ""]
                add(f"{_t(leg.get('from'))} → {_t(leg.get('to'))}", "Przejazd: " + ", ".join(x for x in facts if x))
        meals = [": ".join(x for x in (_t(m.get("type")), _t(m.get("suggestion"))) if x) for m in _list(day.get("meals")) if isinstance(m, dict)]
        if meals:
            add("Jedzenie", "; ".join(meals))
        if day.get("backupPlan"):
            add("Plan awaryjny", _t(day["backupPlan"]))
    return rows


def plan_blocks(plan: dict, start: date) -> List[dict]:
    """The stored proposal as blocks of the scratchpad."""
    meta, overview, budget = _dict(plan.get("meta")), _dict(plan.get("overview")), _dict(plan.get("budget"))
    transport, food, practical = _dict(plan.get("transport")), _dict(plan.get("food")), _dict(plan.get("practical"))
    culture, packing, other = _dict(plan.get("culture")), _dict(plan.get("packing")), _dict(plan.get("alternatives"))
    climate = _dict(plan.get("climate"))
    safety, health = _dict(practical.get("safety")), _dict(practical.get("health"))

    def pairs(*rows: tuple) -> str:
        return "\n".join(f"- **{label}:** {_t(value)}" for label, value in rows if _t(value))

    blocks: List[dict] = [
        {"id": "lead", "type": "callout", "tone": "info", "title": _t(meta.get("title"))[:200],
         "md": _join(_t(overview.get("pitch")), _bullets(overview.get("whyItFitsYou")), _t(overview.get("ourDatesVerdict")))},
        {"id": "days", "type": "days", "title": "Program dzień po dniu", "rows": _day_rows(plan, start)},
        {"id": "stays", "type": "text", "md": _section("Gdzie nocować", "\n".join(
            f"- **{_t(o.get('area'))}** ({_t([o.get('type'), o.get('priceBand')])}): {_t(o.get('whyThisArea'))}"
            for o in _list(plan.get("accommodationOptions")) if isinstance(o, dict)))},
        {"id": "transport", "type": "text", "md": _join(
            _section("Dojazd", "\n".join(
                f"- {_t(o.get('from'))} → {_t(o.get('to'))}: {_t([o.get('mode'), _minutes(o.get('durationMin')), o.get('priceBand'), o.get('notes')])}"
                for o in _list(transport.get("gettingThere")) if isinstance(o, dict))),
            _section("Na miejscu", "\n".join(
                f"- **{_t(o.get('mode'))}**: {_t([o.get('cost'), o.get('passes'), o.get('tips')])}"
                for o in _list(transport.get("gettingAround")) if isinstance(o, dict))))},
        {"id": "budget", "type": "text", "md": _section("Budżet", _join(
            pairs(("Razem", budget.get("estimatedTotalPln")), ("Na dzień", budget.get("perDayPln")), ("Na tle Twoich wyjazdów", budget.get("comparedToYourAverage"))),
            "\n".join(f"- {_t(b.get('category'))}: {_t([b.get('amountPln'), b.get('note')])}" for b in _list(budget.get("breakdown")) if isinstance(b, dict)),
            _bullets(budget.get("savingTips"))))},
        {"id": "food", "type": "text", "md": _section("Co zjeść", _join("\n".join(
            f"- **{_t(d.get('dish'))}**: {_t(d.get('description'))}" for d in _list(food.get("mustTry")) if isinstance(d, dict)), _bullets(food.get("etiquette"))))},
        {"id": "practical", "type": "text", "md": _section("Praktycznie", _join(pairs(
            ("Wiza", practical.get("visa")), ("Wjazd", practical.get("entryRequirements")), ("Płatności", _dict(practical.get("currency")).get("cashVsCard")),
            ("Gniazdka", practical.get("power")), ("Internet", practical.get("connectivity")), ("Napiwki", practical.get("tipping")),
            ("Bezpieczeństwo", safety.get("watchOutFor")), ("Numery alarmowe", safety.get("emergencyNumbers")), ("Woda", health.get("water")),
            ("Szczepienia", health.get("vaccines")), ("Godziny otwarcia", practical.get("businessHours")), ("Święta", practical.get("publicHolidays")),
            ("Pogoda", climate.get("whatToExpect")), ("Strój", culture.get("dressCode"))), _bullets(culture.get("etiquette"))))},
        {"id": "variants", "type": "text", "md": _section("Warianty", _join(
            _join("**Gdy pada:**", _bullets(other.get("ifRainy"))) if _list(other.get("ifRainy")) else "",
            _join("**Gdy jest więcej czasu:**", _bullets(other.get("ifLonger"))) if _list(other.get("ifLonger")) else "",
            "\n".join(f"- {_t(x.get('name'))}: {_t(x.get('why'))}" for x in _list(other.get("nearbyDayTrips")) if isinstance(x, dict))))},
        {"id": "check", "type": "checklist", "title": "Do załatwienia", "items": [
            {"text": f"{_t(group.get('when'))}: {_t(item.get('text') if isinstance(item, dict) else item)}"[:1000]}
            for group in _list(plan.get("checklist")) if isinstance(group, dict) for item in _list(group.get("items"))]},
        {"id": "packing", "type": "checklist", "title": "Do spakowania", "items": [
            {"text": _t(x)[:1000]} for key in ("documents", "essentials", "climateSpecific", "gadgets") for x in _list(packing.get(key)) if _t(x)]},
    ]
    kept = [b for b in blocks if b.get("rows") or b.get("items") or (b.get("md") or "").strip()]
    return clean_blocks([{**b, "id": BLOCK_PREFIX + b["id"]} for b in kept], lambda sheet: sheet)


def _own_blocks(plan_doc: dict) -> List[dict]:
    """What the person already has in the scratchpad, also from before it had blocks."""
    if isinstance(plan_doc.get("blocks"), list):
        return plan_doc["blocks"]
    out: List[dict] = []
    if _t(plan_doc.get("notes")):
        out.append({"id": "old-notes", "type": "text", "md": plan_doc["notes"]})
    if _list(plan_doc.get("days")):
        out.append({"id": "old-days", "type": "days", "rows": plan_doc["days"]})
    out += [{"id": f"old-sheet-{i}", "type": "sheet", "sheet": s} for i, s in enumerate(_list(plan_doc.get("sheets")))]
    return out


def _write_scratchpad(user_id: int, travel_id: str, blocks: List[dict]) -> List[dict]:
    """Put the generated blocks after the person's own; returns the generated ones they replace."""
    with db() as conn:
        travel = plan_view_service._load(conn, user_id, travel_id)
    existing = _own_blocks(_dict(travel.get("plan")))
    replaced = [b for b in existing if str(b.get("id") or "").startswith(BLOCK_PREFIX)]
    merged = [b for b in existing if b not in replaced] + blocks
    editor_service.save_travel_plan(user_id, travel_id, {"version": 2, "blocks": merged, **legacy_fields(merged)})
    return replaced


# ── the trip ─────────────────────────────────────────────────────────────────

def _start_date(plan: dict, request: dict) -> date:
    asked = planner._parse_date(request.get("startDate"))
    if asked:
        return asked
    proposed = planner._parse_date(_dict(plan.get("meta")).get("startDate"))
    return proposed if proposed and proposed > date.today() else date.today() + timedelta(days=60)


def _create_trip(user_id: int, plan: dict, request: dict, start: date) -> str:
    meta = _dict(plan.get("meta"))
    destination = _dict(meta.get("destination"))
    days = [d for d in _list(plan.get("itinerary")) if isinstance(d, dict)]
    count = len(days) or int(meta.get("days") or 1)
    country = _t(destination.get("country")) or _t(request.get("country"))
    cities: Dict[str, List[str]] = {}
    for i, day in enumerate(days):
        if _t(day.get("city")):
            cities.setdefault(_t(day["city"]), []).append((start + timedelta(days=i)).isoformat())
    return editor_service.create_travel(user_id, {
        "name": _t(meta.get("title")) or _t(request.get("destination")) or "Nowa podróż",
        "description": _t(_dict(plan.get("overview")).get("pitch")),
        "startDate": start.isoformat(),
        "endDate": (start + timedelta(days=count - 1)).isoformat(),
        "countries": [country] if country else [],
        "participants": [x for x in map(_t, _list(request.get("participants"))) if x],
        "visitedCities": [{"country": country, "city": city, "dates": dates} for city, dates in cities.items()],
        "tags": [x for x in map(_t, _list(meta.get("themes"))) if x],
    })


def build(user_id: int, request: Dict[str, Any], travel_id: Optional[str] = None, plan_id: Optional[str] = None,
          progress: Optional[Progress] = None) -> Dict[str, Any]:
    """Plan a trip from a request (or lay out the stored proposal ``plan_id``).

    Returns ``{"travelId", "planId", "created", "days", "error"?}``; ``error`` means the
    programme is in the scratchpad but the timetable could not be made from it."""
    say = progress or (lambda _stage: None)
    request = dict(request or {})
    if travel_id:
        try:
            facts = plan_view_service.trip_facts(user_id, travel_id)
        except LookupError:
            raise ValueError("Nie znaleziono podróży")
        trip = facts["travel"]
        if trip["days"]:
            # An existing trip keeps its dates; the programme has to fit them.
            request.update(startDate=trip["days"][0], endDate=trip["days"][-1], days=len(trip["days"]))
        request["destination"] = request.get("destination") or ", ".join(
            [c["city"] for c in trip["cities"] if c.get("city")] or trip["countries"]) or trip["name"]
        request["country"] = request.get("country") or (trip["countries"] or [""])[0]
        request["travelers"] = request.get("travelers") or facts["people"]
        request["tripFacts"] = {k: facts[k] for k in ("party", "flights", "stays", "transports", "activities")}

    if plan_id:
        plan = planner.get_plan(user_id, plan_id)
        if plan is None:
            raise ValueError("Nie znaleziono planu")
        request = {**_dict(plan.get("request")), **{k: v for k, v in request.items() if v}}
    else:
        say(STAGE_RESEARCH)
        plan = planner.generate_plan(user_id, request)

    start = _start_date(plan, request)
    created = not travel_id
    if created:
        travel_id = _create_trip(user_id, plan, request, start)
    replaced = _write_scratchpad(user_id, travel_id, plan_blocks(plan, start))
    with db() as conn:
        had_view = isinstance(plan_view_service._load(conn, user_id, travel_id).get("planView"), dict)
    plan["convertedTravelId"] = travel_id
    plan["built"] = {"travelId": travel_id, "created": created, "hadView": had_view, "replacedBlocks": replaced, "viewSaved": False}
    planner.save_plan(user_id, plan, plan["id"])

    result = {"travelId": travel_id, "planId": plan["id"], "created": created, "days": 0}
    say(STAGE_DAYS)
    try:
        view = plan_view_service.generate(user_id, travel_id, "all", **({"instruction": request["command"]} if request.get("command") else {}))
    except Exception as exc:
        return {**result, "error": str(exc) or exc.__class__.__name__}
    plan["built"]["viewSaved"] = True
    planner.save_plan(user_id, plan, plan["id"])
    return {**result, "days": len(_list(_dict(view.get("modules")).get("days")))}


def _untouched(user_id: int, travel_id: str) -> bool:
    """Nothing but the generated plan is in the trip, so removing it loses no one's work."""
    with db() as conn:
        travel = plan_view_service._load(conn, user_id, travel_id)
        if travel.get("accommodation") or travel.get("summary"):
            return False
        if any(not str(b.get("id") or "").startswith(BLOCK_PREFIX) for b in _list(_dict(travel.get("plan")).get("blocks"))):
            return False
        return not any(conn.execute(f"SELECT 1 FROM {table} WHERE travel_id=? AND user_id=? LIMIT 1", (travel_id, user_id)).fetchone()
                       for table in ("flights", "car_trips", "other_transports", "expenses", "photos", "souvenirs"))


def undo(user_id: int, plan_id: str) -> Dict[str, Any]:
    """Take back what :func:`build` did. The proposal itself stays in the list of plans."""
    plan = planner.get_plan(user_id, plan_id)
    built = _dict((plan or {}).get("built"))
    if not built:
        raise ValueError("Tego nie można cofnąć")
    travel_id = built["travelId"]
    if built.get("created"):
        try:
            if not _untouched(user_id, travel_id):
                raise ValueError("W tej podróży są już inne wpisy. Usuń ją w edytorze, jeśli nie jest potrzebna.")
            editor_service.delete_travel(user_id, travel_id)
        except LookupError:
            pass  # removed by hand already
    else:
        with db() as conn:
            try:
                travel = plan_view_service._load(conn, user_id, travel_id)
            except LookupError:
                raise ValueError("Nie znaleziono podróży")
            own = [b for b in _own_blocks(_dict(travel.get("plan"))) if not str(b.get("id") or "").startswith(BLOCK_PREFIX)]
            blocks = own + _list(built.get("replacedBlocks"))
            travel["plan"] = {**_dict(travel.get("plan")), "version": 2, "blocks": blocks, **legacy_fields(blocks)}
            if built.get("viewSaved"):
                if built.get("hadView") and isinstance(travel.get("planViewPrevious"), dict):
                    travel["planView"], travel["planViewPrevious"] = travel["planViewPrevious"], travel.get("planView")
                elif not built.get("hadView"):
                    travel.pop("planView", None)
            conn.execute("UPDATE travels SET data=? WHERE id=? AND user_id=?", (json.dumps(travel), travel_id, user_id))
    plan.pop("built", None)
    plan["convertedTravelId"] = None
    planner.save_plan(user_id, plan, plan_id)
    return {"travelRemoved": bool(built.get("created"))}
