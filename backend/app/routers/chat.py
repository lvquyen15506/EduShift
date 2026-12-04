from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session, joinedload

from .. import models
from ..chat_advice import schedule_advice_context
from ..core.deps import current_user, get_db, user_or_401
from ..schemas.chat import ChatRequest
from ..services import chat as chat_service

router = APIRouter()


@router.get('/api/chat/history')
def chat_history(user: models.User = Depends(user_or_401), db: Session = Depends(get_db)):
    rows = (
        db.query(models.ChatMessage)
        .filter(models.ChatMessage.user_id == user.id)
        .order_by(models.ChatMessage.created_at.desc(), models.ChatMessage.id.desc())
        .limit(100)
        .all()
    )
    return [{'role': item.role, 'content': item.content} for item in reversed(rows)]


@router.delete('/api/chat/history', status_code=204)
def clear_chat_history(user: models.User = Depends(user_or_401), db: Session = Depends(get_db)):
    db.query(models.ChatMessage).filter(models.ChatMessage.user_id == user.id).delete()
    db.commit()


@router.post('/api/chat')
def chat(req: ChatRequest, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    user = current_user(authorization, db)
    if authorization and not user:
        raise HTTPException(401, 'Token không hợp lệ hoặc đã hết hạn')
    if user:
        previous = (
            db.query(models.ChatMessage)
            .filter(models.ChatMessage.user_id == user.id)
            .order_by(models.ChatMessage.created_at.desc(), models.ChatMessage.id.desc())
            .limit(8)
            .all()
        )
        history = [{'role': item.role, 'content': item.content} for item in reversed(previous)]
    else:
        history = req.history[-8:]
    history_context = ' '.join(item.get('content', '') for item in history if item.get('content'))
    conversation_text = f'{history_context} {req.message}'
    context = chat_service._chat_sources(db, conversation_text)
    schedule_terms = ['lịch', 'ca', 'làm', 'rảnh', 'tư vấn', 'nghỉ', 'thời gian']
    is_schedule_question = any(term in conversation_text.lower() for term in schedule_terms)
    if user and user.role == 'STUDENT' and is_schedule_question:
        now = datetime.utcnow()
        schedules = (
            db.query(models.Schedule)
            .filter(models.Schedule.student_id == user.id, models.Schedule.end_time > now)
            .order_by(models.Schedule.start_time)
            .limit(100)
            .all()
        )
        shifts = (
            db.query(models.JobShift)
            .join(models.JobShift.employer)
            .options(joinedload(models.JobShift.employer))
            .filter(
                models.JobShift.status == 'OPEN',
                models.JobShift.start_time > now,
                models.JobShift.start_time < now + timedelta(days=14),
                models.Employer.is_verified.is_(True),
            )
            .order_by(models.JobShift.start_time)
            .limit(100)
            .all()
        )
        context.extend(schedule_advice_context(schedules, shifts, now))
    answer = chat_service._gemini_chat(req.message, history, context)
    if answer and chat_service._chat_is_guide_request(conversation_text) and len(answer) < 220:
        answer = None
    mode = 'gemini' if answer else 'local'
    fallback_message = req.message if len(chat_service._chat_tokens(req.message)) > 1 else conversation_text
    if not answer and user and user.role == 'STUDENT' and is_schedule_question:
        advised = [item for item in context if item.get('type') == 'advised_shift']
        planned = [item for item in context if item.get('type') == 'my_schedule']
        if advised:
            lines = (
                ['Dựa trên lịch học và ca đã nhận của bạn, mình gợi ý:']
                if planned
                else [
                    'Bạn chưa có lịch học/làm trong 14 ngày tới; hãy nhập lịch để tư vấn chính xác hơn. Một số ca đang tuyển:'
                ]
            )
            for item in advised[:3]:
                caution = (
                    '; '.join(item['warnings'])
                    if item['warnings']
                    else 'Chưa thấy trùng lịch; hãy tính thêm thời gian di chuyển và nghỉ'
                )
                lines.append(
                    f'• {item["title"]} tại {item["company_name"]}: {item["start_time"]} đến {item["end_time"]}. {caution}.'
                )
            lines.append('Đây là gợi ý để bạn cân nhắc, không giới hạn quyền ứng tuyển của bạn.')
            answer = '\n'.join(lines)
        elif planned:
            answer = 'Mình đã đọc lịch của bạn nhưng chưa thấy ca đang tuyển trong 14 ngày tới. Bạn có thể xem lại sau hoặc cho mình biết khung giờ mong muốn.'
    final_answer = answer or chat_service._local_chat_answer(fallback_message, context, bool(user))
    if user:
        db.add(models.ChatMessage(user_id=user.id, role='user', content=req.message))
        db.add(models.ChatMessage(user_id=user.id, role='assistant', content=final_answer))
        db.commit()
    return {'answer': final_answer, 'mode': mode, 'authenticated': bool(user), 'sources': context}
