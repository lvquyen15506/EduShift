import re

from fastapi import HTTPException
from sqlalchemy.orm import Session

from .. import models


def notification_policy_dict(policy: models.NotificationPolicy):
    return {
        'kind': policy.kind,
        'title_template': policy.title_template,
        'body_template': policy.body_template,
        'in_app_enabled': policy.in_app_enabled,
        'email_enabled': policy.email_enabled,
        'push_enabled': policy.push_enabled,
        'version': policy.version,
        'updated_at': policy.updated_at,
    }


def validate_notification_template(value: str):
    if any(field not in {'{title}', '{body}'} for field in re.findall(r'\{[^{}]*\}', value)):
        raise HTTPException(422, 'Mẫu chỉ được dùng {title} và {body}')
    residue = value.replace('{title}', '').replace('{body}', '')
    if '{' in residue or '}' in residue:
        raise HTTPException(422, 'Dấu ngoặc trong mẫu không hợp lệ')


def build_notification(db: Session, **kwargs):
    kind = kwargs.get('kind') or 'INFO'
    policy = db.query(models.NotificationPolicy).filter_by(kind=kind).first()
    if not policy:
        return models.Notification(**kwargs)
    title, body = kwargs['title'], kwargs['body']
    kwargs['title'] = policy.title_template.replace('{title}', title).replace('{body}', body)
    kwargs['body'] = policy.body_template.replace('{title}', title).replace('{body}', body)
    kwargs.update(
        template_version=policy.version,
        in_app_enabled=policy.in_app_enabled,
        email_enabled=policy.email_enabled,
        push_enabled=policy.push_enabled,
    )
    return models.Notification(**kwargs)
