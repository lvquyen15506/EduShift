import hashlib
import os

_UNSET = object()
KNOWN_DEFAULT_JWT_SECRETS = {
    'edushift-development-secret-change-me',
    'edushift-compose-secret-change-me',
}
DEFAULT_DEV_CORS_ORIGINS = 'http://localhost:3000,http://127.0.0.1:3000'
PASSWORD_POLICY_MESSAGE = 'Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số'
REFRESH_COOKIE_NAME = 'edushift_refresh'
REFRESH_COOKIE_PATH = '/api/auth'
REFRESH_ROTATION_GRACE_SECONDS = 60
ALGORITHM = 'HS256'


def validate_runtime_config(
    app_env=_UNSET,
    jwt_secret=_UNSET,
    cors_origins_raw=_UNSET,
) -> tuple[str, list[str]]:
    """Validate JWT_SECRET and CORS_ORIGINS; fail fast when APP_ENV=production."""
    env_raw = os.getenv('APP_ENV', 'development') if app_env is _UNSET else app_env
    env = (env_raw or 'development').strip().lower() or 'development'
    secret_raw = os.getenv('JWT_SECRET') if jwt_secret is _UNSET else jwt_secret
    cors_raw = os.getenv('CORS_ORIGINS') if cors_origins_raw is _UNSET else cors_origins_raw

    if env == 'production':
        secret = (secret_raw or '').strip()
        if not secret or secret in KNOWN_DEFAULT_JWT_SECRETS or len(secret) < 32:
            raise RuntimeError(
                'APP_ENV=production requires a non-default JWT_SECRET of at least 32 characters'
            )
        origins = [origin.strip() for origin in (cors_raw or '').split(',') if origin.strip()]
        if not origins or any('*' in origin for origin in origins):
            raise RuntimeError('APP_ENV=production requires explicit CORS_ORIGINS without wildcard (*)')
        return secret, origins

    secret = secret_raw if secret_raw is not None else 'edushift-development-secret-change-me'
    origins_text = cors_raw if (cors_raw is not None and cors_raw.strip()) else DEFAULT_DEV_CORS_ORIGINS
    origins = [origin.strip() for origin in origins_text.split(',') if origin.strip()]
    if any('*' in origin for origin in origins):
        raise RuntimeError('CORS_ORIGINS cannot contain wildcard (*) when allow_credentials=True')
    return secret, origins


APP_ENV = (os.getenv('APP_ENV', 'development') or 'development').strip().lower() or 'development'
SECRET_KEY, cors_origins = validate_runtime_config()


def access_token_minutes() -> int:
    """Read access token TTL in minutes from ACCESS_TOKEN_MINUTES (default 30)."""
    return max(1, int(os.getenv('ACCESS_TOKEN_MINUTES', '30') or '30'))


def refresh_token_days() -> int:
    """Read refresh token TTL in days from REFRESH_TOKEN_DAYS (default 30)."""
    return max(1, int(os.getenv('REFRESH_TOKEN_DAYS', '30') or '30'))


def is_production_cookie() -> bool:
    """Return True when refresh cookies should require HTTPS (APP_ENV=production)."""
    return (os.getenv('APP_ENV') or APP_ENV or 'development').strip().lower() == 'production'


def auth_rate_limit_settings() -> tuple[int, int, int]:
    """Read login/auth brute-force limits from environment with safe defaults."""
    max_fails = max(1, int(os.getenv('LOGIN_MAX_FAILS', '5')))
    max_fails_per_ip = max(1, int(os.getenv('LOGIN_MAX_FAILS_PER_IP', '30')))
    lock_minutes = max(1, int(os.getenv('LOGIN_LOCK_MINUTES', '15')))
    return max_fails, max_fails_per_ip, lock_minutes


PAYMENT_ORDER_TTL_MINUTES = 15
PAYMENT_MODES = ('disabled', 'mock')


def payments_mode() -> str:
    """Return 'mock' or 'disabled'. 'sandbox' is the legacy alias of 'mock'; unknown values disable."""
    raw = (os.getenv('PAYMENTS_MODE') or 'disabled').strip().lower()
    if raw == 'sandbox':
        raw = 'mock'
    return raw if raw in PAYMENT_MODES else 'disabled'


def payment_orders_per_hour() -> int:
    """Max checkout orders one employer may create per hour (PAYMENT_ORDERS_PER_HOUR, default 10)."""
    try:
        return max(1, int(os.getenv('PAYMENT_ORDERS_PER_HOUR') or '10'))
    except ValueError:
        return 10


def payment_signing_secret() -> bytes:
    """HMAC key for payment callbacks: PAYMENT_WEBHOOK_SECRET, else derived from JWT_SECRET."""
    explicit = (os.getenv('PAYMENT_WEBHOOK_SECRET') or '').strip()
    if explicit:
        return explicit.encode()
    return hashlib.sha256(b'edushift-payments:' + SECRET_KEY.encode()).hexdigest().encode()


def validate_payments_config(app_env=_UNSET, mode_raw=_UNSET, secret_raw=_UNSET) -> None:
    """Fail fast in production only for values that are genuinely invalid."""
    env = (os.getenv('APP_ENV', 'development') if app_env is _UNSET else app_env) or 'development'
    if env.strip().lower() != 'production':
        return
    mode = (os.getenv('PAYMENTS_MODE') if mode_raw is _UNSET else mode_raw) or 'disabled'
    if mode.strip().lower() not in (*PAYMENT_MODES, 'sandbox'):
        raise RuntimeError('PAYMENTS_MODE must be one of: disabled, mock')
    secret = ((os.getenv('PAYMENT_WEBHOOK_SECRET') if secret_raw is _UNSET else secret_raw) or '').strip()
    if secret and len(secret) < 32:
        raise RuntimeError('PAYMENT_WEBHOOK_SECRET must be at least 32 characters when set in production')


validate_payments_config()
