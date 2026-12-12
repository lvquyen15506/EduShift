"""The in-app assistant: history, the chat call itself, and the admin view of the AI providers."""

import os
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import models
from ..core.deps import current_user, get_client_ip, get_db, require_role, user_or_401
from ..schemas.chat import ChatRequest
from ..services import chat as chat_service
from ..services import llm

router = APIRouter()

GUEST_ACTION = 'chat'  # one login_attempts row per guest message, for the per-IP limit
LLM_ACTION = 'llm'  # one row per model call: identifier_key = provider, success = answered


def _limits() -> tuple[int, int]:
    def read(name: str, default: int) -> int:
        try:
            return max(1, int(os.getenv(name, default)))
        except ValueError:
            return default

    return read('CHAT_LIMIT_PER_MINUTE', 20), read('CHAT_LIMIT_PER_DAY', 200)


def _check_limit(times: list[datetime], now: datetime) -> None:
    """Raise 429 with how long to wait when the minute or day allowance is used up."""
    per_minute, per_day = _limits()
    recent = sorted(moment for moment in times if moment > now - timedelta(minutes=1))
    if len(recent) >= per_minute:
        wait = max(1, int((recent[-per_minute] + timedelta(minutes=1) - now).total_seconds()) + 1)
        raise HTTPException(
            429, f'Bạn gửi hơi nhanh, thử lại sau {wait} giây nhé.', headers={'Retry-After': str(wait)}
        )
    if len(times) >= per_day:
        raise HTTPException(
            429, 'Bạn đã gửi rất nhiều tin hôm nay, mai nhắn tiếp nhé.', headers={'Retry-After': '3600'}
        )


def _record(db: Session, action: str, key: str, ip: str, success: bool = True) -> None:
    db.add(
        models.LoginAttempt(
            identifier_key=key[:255], ip=ip[:64], action=action, success=success, created_at=datetime.utcnow()
        )
    )


@router.get('/api/chat/history')
def chat_history(
    rich: bool = Query(default=False),
    user: models.User = Depends(user_or_401),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(models.ChatMessage)
        .filter(models.ChatMessage.user_id == user.id)
        .order_by(models.ChatMessage.created_at.desc(), models.ChatMessage.id.desc())
        .limit(100)
        .all()
    )
    show = (lambda text: text) if rich else chat_service.plain_text
    return [{'role': item.role, 'content': show(item.content)} for item in reversed(rows)]


@router.delete('/api/chat/history', status_code=204)
def clear_chat_history(user: models.User = Depends(user_or_401), db: Session = Depends(get_db)):
    db.query(models.ChatMessage).filter(models.ChatMessage.user_id == user.id).delete()
    db.commit()


@router.post('/api/chat')
def chat(
    req: ChatRequest,
    request: Request,
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    user = current_user(authorization, db)
    if authorization and not user:
        raise HTTPException(401, 'Token không hợp lệ hoặc đã hết hạn')
    now = datetime.utcnow()
    ip = get_client_ip(request)
    question = req.message.strip()[:1000]
    if not question:
        raise HTTPException(422, 'Bạn chưa nhập câu hỏi')

    if user:
        sent = [
            moment
            for (moment,) in db.query(models.ChatMessage.created_at).filter(
                models.ChatMessage.user_id == user.id,
                models.ChatMessage.role == 'user',
                models.ChatMessage.created_at > now - timedelta(days=1),
            )
        ]
        _check_limit(sent, now)
        previous = (
            db.query(models.ChatMessage)
            .filter(models.ChatMessage.user_id == user.id)
            .order_by(models.ChatMessage.created_at.desc(), models.ChatMessage.id.desc())
            .limit(6)
            .all()
        )
        history = [
            {'role': item.role, 'content': chat_service.plain_text(item.content)}
            for item in reversed(previous)
        ]
        earlier = ' '.join(item['content'] for item in history if item['role'] == 'user')[-600:]
    else:
        sent = [
            moment
            for (moment,) in db.query(models.LoginAttempt.created_at).filter(
                models.LoginAttempt.action == GUEST_ACTION,
                models.LoginAttempt.ip == ip,
                models.LoginAttempt.created_at > now - timedelta(days=1),
            )
        ]
        _check_limit(sent, now)
        _record(db, GUEST_ACTION, 'guest', ip)
        db.commit()
        # A guest's browser sends its own copy of the conversation, which anyone can edit. It is
        # passed to the model only as unverified background, never as turns the assistant said.
        turns = [
            item
            for item in req.history[-6:]
            if item.get('role') in ('user', 'assistant') and isinstance(item.get('content'), str)
        ]
        history = []
        earlier = ' | '.join(
            ('Người dùng: ' if item['role'] == 'user' else 'Trợ lý (theo trình duyệt): ')
            + item['content'][:500]
            for item in turns
        )

    context = chat_service.build_context(db, user, question, earlier)
    attempts: list[tuple[str, bool]] = []
    reply = chat_service.ask_model(
        question, history, context, on_attempt=lambda name, ok: attempts.append((name, ok))
    )
    for name, ok in attempts:
        _record(db, LLM_ACTION, name, ip, ok)
    answer = chat_service.keep_known_links(
        reply.text if reply else chat_service.written_answer(question, context), context.allowed_links()
    )
    if user:
        db.add(models.ChatMessage(user_id=user.id, role='user', content=question))
        db.add(models.ChatMessage(user_id=user.id, role='assistant', content=answer))
    db.query(models.LoginAttempt).filter(models.LoginAttempt.created_at < now - timedelta(days=1)).delete(
        synchronize_session=False
    )
    db.commit()
    return {
        'answer': answer if req.rich else chat_service.plain_text(answer),
        'mode': 'ai' if reply else 'local',
        'provider': reply.provider if reply else None,
        'authenticated': bool(user),
        'suggestions': chat_service.suggestions_for(context.role, question),
        'sources': context.sources(),
    }


@router.get('/api/admin/ai-status')
def ai_status(user: models.User = Depends(require_role('ADMIN')), db: Session = Depends(get_db)):
    """Which AI providers are set up, in order, and how they did over the last 24 hours. No keys."""
    since = datetime.utcnow() - timedelta(days=1)
    counts = {
        (name, ok): total
        for name, ok, total in db.query(
            models.LoginAttempt.identifier_key,
            models.LoginAttempt.success,
            func.count(models.LoginAttempt.id),
        )
        .filter(models.LoginAttempt.action == LLM_ACTION, models.LoginAttempt.created_at >= since)
        .group_by(models.LoginAttempt.identifier_key, models.LoginAttempt.success)
    }
    providers = llm.configured_providers()
    legacy = not os.getenv('LLM_PROVIDERS', '').strip() and bool(providers)
    return {
        'legacy_gemini_config': legacy,
        'providers': [
            {
                'name': item.name,
                'model': item.model,
                'host': item.base_url.split('//', 1)[-1].split('/', 1)[0],
                'ready': item.ready,
                'answered_24h': counts.get((item.name, True), 0),
                'failed_24h': counts.get((item.name, False), 0),
                'cooling_down_seconds': int(llm.cooling_down(item.name)),
            }
            for item in providers
        ],
        'written_fallback_only': not any(item.ready for item in providers),
    }
