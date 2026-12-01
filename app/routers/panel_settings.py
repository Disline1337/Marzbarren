from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.exc import IntegrityError

from app import xray
from app.db import Session, crud, get_db
from app.models.admin import Admin
from app.models.panel_settings import PanelSettingsResponse, PanelSettingsUpdate
from app.utils import responses

router = APIRouter(
    tags=["Panel Settings"],
    prefix="/api",
    responses={401: responses._401, 403: responses._403, 409: responses._409},
)


@router.get("/panel-settings", response_model=PanelSettingsResponse)
def get_panel_settings(
    db: Session = Depends(get_db),
    admin: Admin = Depends(Admin.check_sudo_admin),
) -> PanelSettingsResponse:
    """Return runtime panel settings (falling back to .env defaults when unset)."""
    return crud.get_panel_settings(db)


@router.put("/panel-settings", response_model=PanelSettingsResponse)
def put_panel_settings(
    settings: PanelSettingsUpdate,
    bg: BackgroundTasks,
    db: Session = Depends(get_db),
    admin: Admin = Depends(Admin.check_sudo_admin),
) -> PanelSettingsResponse:
    """Persist runtime panel settings. Resyncs Xray cores when HWID Xray gate changes."""
    before = crud.get_panel_settings(db)
    before_gate = bool(before.hwid_enabled and before.hwid_require_device_for_xray)

    try:
        saved = crud.update_panel_settings(db, settings)
    except IntegrityError:
        raise HTTPException(
            status_code=409,
            detail="Panel settings changed; reload and try again",
        ) from None

    after_gate = bool(saved.hwid_enabled and saved.hwid_require_device_for_xray)
    if before_gate != after_gate:
        ops = getattr(xray, "operations", None)
        if ops is not None and hasattr(ops, "sync_all_cores"):
            bg.add_task(ops.sync_all_cores)

    return saved
