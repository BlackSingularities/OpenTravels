"""Version of the server and its updates (services/update_service.py)."""
from fastapi import APIRouter, Body, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool

from ..dependencies import get_admin_user, get_current_user
from ..services import update_service as svc
from ..services.user_service import User

router = APIRouter(tags=["updates"])


@router.get("/api/about")
async def about(_: User = Depends(get_current_user)):
    return {"version": svc.VERSION}


@router.get("/api/admin/update")
async def state(_: User = Depends(get_admin_user)):
    return svc.view()


@router.post("/api/admin/update/check")
async def check(_: User = Depends(get_admin_user)):
    await run_in_threadpool(svc.check_all)
    return svc.view()


@router.post("/api/admin/update")
async def install(version: str = Body(..., embed=True), _: User = Depends(get_admin_user)):
    try:
        svc.install(version)
    except svc.UpdateError as exc:
        raise HTTPException(400, str(exc))
    return svc.view()
