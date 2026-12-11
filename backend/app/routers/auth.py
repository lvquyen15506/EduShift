import json
from datetime import datetime, timedelta

from fastapi import APIRouter, BackgroundTasks, Body, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import models
from ..core.config import REFRESH_COOKIE_NAME
from ..core.deps import get_client_ip, get_db, user_or_401
from ..core.rate_limit import check_auth_rate_limit, record_auth_attempt
from ..core.security import (
    auth_session_response,
    clear_refresh_cookie,
    hash_refresh_token,
    issue_tokens,
    pwd_context,
    revoke_refresh_tokens_by_hashes,
    revoke_user_sessions,
    rotate_refresh_token,
    unauthorized_refresh_response,
)
from ..schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    PasswordResetConfirm,
    PasswordResetRequest,
    RefreshRequest,
    RegisterRequest,
    RegisterVerifyRequest,
)
from ..services.otp import issue_email_otp, verified_email_otp
from ..services.profile import account_dict

router = APIRouter()


@router.post('/api/auth/register', status_code=202)
def register(
    req: RegisterRequest, request: Request, background: BackgroundTasks, db: Session = Depends(get_db)
):
    role = req.role.upper()
    email = str(req.email).strip().lower()
    client_ip = get_client_ip(request)
    check_auth_rate_limit(db, email, client_ip, action='register')
    try:
        if role not in {'STUDENT', 'EMPLOYER'}:
            raise HTTPException(400, 'Role phải là STUDENT hoặc EMPLOYER')
        if role == 'STUDENT' and (not req.username or not req.full_name):
            raise HTTPException(422, 'Sinh viên cần username và full_name')
        if role == 'EMPLOYER' and not req.company_name:
            raise HTTPException(422, 'Doanh nghiệp cần company_name')
        if req.username and db.query(models.User).filter(models.User.username == req.username).first():
            raise HTTPException(409, 'Username đã tồn tại')
        if db.query(models.User).filter(func.lower(models.User.email) == email).first():
            raise HTTPException(409, 'Email đã tồn tại')
        payload = req.model_dump(mode='json', exclude={'password'})
        payload['role'] = role
        payload['email'] = email
        payload['password_hash'] = pwd_context.hash(req.password)
        issue_email_otp(db, background, email, 'REGISTER', payload)
    except HTTPException:
        record_auth_attempt(db, email, client_ip, success=False, action='register')
        raise
    record_auth_attempt(db, email, client_ip, success=True, action='register')
    return {'message': 'Đã gửi mã OTP đến email. Mã có hiệu lực trong 10 phút.'}


@router.post('/api/auth/register/verify', status_code=201)
def verify_registration(req: RegisterVerifyRequest, request: Request, db: Session = Depends(get_db)):
    email = str(req.email).strip().lower()
    client_ip = get_client_ip(request)
    check_auth_rate_limit(db, email, client_ip, action='otp_verify', check_identifier=False)
    try:
        item = verified_email_otp(db, email, 'REGISTER', req.code)
    except HTTPException:
        record_auth_attempt(db, email, client_ip, success=False, action='otp_verify')
        raise
    payload = json.loads(item.payload or '{}')
    username = payload.get('username')
    if (
        username
        and db.query(models.User).filter(models.User.username == username).first()
        or db.query(models.User).filter(func.lower(models.User.email) == email).first()
    ):
        raise HTTPException(409, 'Tài khoản đã tồn tại')
    user = models.User(
        username=username, email=email, password_hash=payload['password_hash'], role=payload['role']
    )
    try:
        db.add(user)
        db.flush()
        if user.role == 'STUDENT':
            db.add(
                models.Student(
                    user_id=user.id,
                    full_name=payload['full_name'],
                    phone=payload.get('phone'),
                    university=payload.get('university'),
                    major=payload.get('major'),
                )
            )
        else:
            db.add(
                models.Employer(
                    user_id=user.id,
                    company_name=payload['company_name'],
                    tax_code=payload.get('tax_code'),
                    phone=payload.get('phone'),
                    address=payload.get('address'),
                )
            )
        db.delete(item)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, 'Tài khoản đã tồn tại') from exc
    record_auth_attempt(db, email, client_ip, success=True, action='otp_verify')
    is_mobile = (req.client or 'web').lower() == 'mobile'
    access_token, raw_refresh, expires_in = issue_tokens(
        db, user, user_agent=request.headers.get('user-agent')
    )
    return auth_session_response(
        status.HTTP_201_CREATED,
        {
            'message': 'Đăng ký thành công',
            'user_id': str(user.id),
            'role': user.role,
            'username': user.username,
            'email': user.email,
            'access_token': access_token,
            'token_type': 'bearer',
            'expires_in': expires_in,
        },
        raw_refresh,
        is_mobile,
    )


@router.post('/api/auth/password-reset/request', status_code=202)
def request_password_reset(
    req: PasswordResetRequest, request: Request, background: BackgroundTasks, db: Session = Depends(get_db)
):
    email = str(req.email).strip().lower()
    client_ip = get_client_ip(request)
    check_auth_rate_limit(db, email, client_ip, action='password_reset_request')
    record_auth_attempt(db, email, client_ip, success=False, action='password_reset_request')
    message = {'message': 'Nếu email có tài khoản, mã OTP đã được gửi.'}
    if not db.query(models.User).filter(func.lower(models.User.email) == email).first():
        return message
    recent = db.query(models.EmailOtp).filter_by(email=email, purpose='RESET').first()
    if recent and recent.requested_at > datetime.utcnow() - timedelta(seconds=60):
        return message
    issue_email_otp(db, background, email, 'RESET')
    return message


@router.post('/api/auth/password-reset/confirm')
def confirm_password_reset(req: PasswordResetConfirm, request: Request, db: Session = Depends(get_db)):
    email = str(req.email).strip().lower()
    client_ip = get_client_ip(request)
    check_auth_rate_limit(db, email, client_ip, action='otp_verify', check_identifier=False)
    try:
        item = verified_email_otp(db, email, 'RESET', req.code)
    except HTTPException:
        record_auth_attempt(db, email, client_ip, success=False, action='otp_verify')
        raise
    user = db.query(models.User).filter(func.lower(models.User.email) == email).first()
    if not user:
        db.delete(item)
        db.commit()
        raise HTTPException(400, 'Mã OTP không hợp lệ hoặc đã hết hạn')
    user.password_hash = pwd_context.hash(req.new_password)
    revoke_user_sessions(db, user)
    db.delete(item)
    db.commit()
    record_auth_attempt(db, email, client_ip, success=True, action='otp_verify')
    return {'message': 'Đã đổi mật khẩu. Bạn có thể đăng nhập.'}


@router.post('/api/auth/login')
def login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    identifier = req.identifier.strip()
    identifier_key = identifier.lower()
    client_ip = get_client_ip(request)
    check_auth_rate_limit(db, identifier_key, client_ip, action='login')
    user = (
        db.query(models.User)
        .filter(or_(models.User.email == identifier, models.User.username == identifier))
        .first()
    )
    if (
        not user
        or not user.is_active
        or user.deleted_at is not None
        or not pwd_context.verify(req.password, user.password_hash)
    ):
        record_auth_attempt(db, identifier_key, client_ip, success=False, action='login')
        raise HTTPException(401, 'Sai thông tin đăng nhập hoặc mật khẩu')
    record_auth_attempt(db, identifier_key, client_ip, success=True, action='login')
    is_mobile = (req.client or 'web').lower() == 'mobile'
    access_token, raw_refresh, expires_in = issue_tokens(
        db, user, user_agent=request.headers.get('user-agent')
    )
    return auth_session_response(
        status.HTTP_200_OK,
        {
            'message': 'Đăng nhập thành công',
            'user_id': str(user.id),
            'role': user.role,
            'username': user.username,
            'email': user.email,
            'access_token': access_token,
            'token_type': 'bearer',
            'expires_in': expires_in,
        },
        raw_refresh,
        is_mobile,
    )


@router.post('/api/auth/change-password')
def change_password(
    req: ChangePasswordRequest,
    request: Request,
    user: models.User = Depends(user_or_401),
    db: Session = Depends(get_db),
):
    client_ip = get_client_ip(request)
    key = str(user.id)
    check_auth_rate_limit(db, key, client_ip, action='change_password')
    db.refresh(user, with_for_update=True)  # serialise concurrent changes of one account
    if not pwd_context.verify(req.current_password, user.password_hash):
        record_auth_attempt(db, key, client_ip, success=False, action='change_password')
        raise HTTPException(403, 'Mật khẩu hiện tại không đúng')
    if pwd_context.verify(req.new_password, user.password_hash):
        raise HTTPException(422, 'Mật khẩu mới phải khác mật khẩu hiện tại')
    user.password_hash = pwd_context.hash(req.new_password)
    revoke_user_sessions(db, user)
    access_token, raw_refresh, expires_in = issue_tokens(
        db, user, user_agent=request.headers.get('user-agent'), commit=False
    )
    db.commit()
    record_auth_attempt(db, key, client_ip, success=True, action='change_password')
    return auth_session_response(
        status.HTTP_200_OK,
        {
            'message': 'Đã đổi mật khẩu',
            'user_id': str(user.id),
            'role': user.role,
            'username': user.username,
            'email': user.email,
            'access_token': access_token,
            'token_type': 'bearer',
            'expires_in': expires_in,
        },
        raw_refresh,
        req.client == 'mobile',
    )


@router.post('/api/auth/refresh')
def refresh_session(
    request: Request,
    req: RefreshRequest | None = Body(default=None),
    db: Session = Depends(get_db),
):
    body_token = (req.refresh_token or '').strip() if req and req.refresh_token else ''
    cookie_token = (request.cookies.get(REFRESH_COOKIE_NAME) or '').strip()
    came_from_body = bool(body_token)
    raw_token = body_token if came_from_body else cookie_token
    rotated = rotate_refresh_token(db, raw_token, user_agent=request.headers.get('user-agent'))
    if not rotated:
        return unauthorized_refresh_response()
    access_token, new_raw_refresh, expires_in = rotated
    return auth_session_response(
        status.HTTP_200_OK,
        {
            'access_token': access_token,
            'token_type': 'bearer',
            'expires_in': expires_in,
        },
        new_raw_refresh,
        came_from_body,
    )


@router.post('/api/auth/logout', status_code=204)
def logout(
    request: Request,
    req: RefreshRequest | None = Body(default=None),
    db: Session = Depends(get_db),
):
    token_hashes: list[str] = []
    if req and req.refresh_token and req.refresh_token.strip():
        token_hashes.append(hash_refresh_token(req.refresh_token.strip()))
    cookie_token = (request.cookies.get(REFRESH_COOKIE_NAME) or '').strip()
    if cookie_token:
        token_hashes.append(hash_refresh_token(cookie_token))
    if token_hashes:
        revoke_refresh_tokens_by_hashes(db, token_hashes)
        db.commit()
    resp = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_refresh_cookie(resp)
    return resp


@router.post('/api/auth/logout-all', status_code=204)
def logout_all(
    user: models.User = Depends(user_or_401),
    db: Session = Depends(get_db),
):
    revoke_user_sessions(db, user)
    db.commit()
    resp = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_refresh_cookie(resp)
    return resp


@router.get('/api/auth/me')
def me(user: models.User = Depends(user_or_401)):
    return account_dict(user)
