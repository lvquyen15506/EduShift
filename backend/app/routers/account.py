import json

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from .. import models
from ..core.deps import get_client_ip, get_db, user_or_401
from ..core.rate_limit import check_auth_rate_limit, record_auth_attempt
from ..core.security import clear_refresh_cookie, pwd_context
from ..schemas.auth import AccountDeleteRequest
from ..services.account_data import EXPORT_ACTION, build_export, check_export_rate_limit, delete_account

router = APIRouter()


@router.get('/api/me/export')
def export_my_data(request: Request, user: models.User = Depends(user_or_401), db: Session = Depends(get_db)):
    check_export_rate_limit(db, user)
    record_auth_attempt(db, str(user.id), get_client_ip(request), success=True, action=EXPORT_ACTION)
    body = json.dumps(build_export(db, user), ensure_ascii=False, indent=2, default=str)
    return Response(
        body,
        media_type='application/json',
        headers={
            'Content-Disposition': 'attachment; filename="edushift-du-lieu-cua-toi.json"',
            'Cache-Control': 'no-store',
        },
    )


@router.delete('/api/me', status_code=204)
def delete_my_account(
    req: AccountDeleteRequest,
    request: Request,
    user: models.User = Depends(user_or_401),
    db: Session = Depends(get_db),
):
    client_ip = get_client_ip(request)
    key = str(user.id)
    check_auth_rate_limit(db, key, client_ip, action='account_delete')
    if not pwd_context.verify(req.password, user.password_hash):
        record_auth_attempt(db, key, client_ip, success=False, action='account_delete')
        raise HTTPException(403, 'Mật khẩu không đúng')
    delete_account(db, user)
    resp = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_refresh_cookie(resp)
    return resp
