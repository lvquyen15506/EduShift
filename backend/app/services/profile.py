from .. import models
from .avatars import avatar_url


def account_dict(user: models.User):
    profile = user.student_profile or user.employer_profile
    profile_data = None
    if profile:
        profile_data = {column.name: getattr(profile, column.name) for column in profile.__table__.columns}
        if 'user_id' in profile_data:
            profile_data['user_id'] = str(profile_data['user_id'])
    return {
        'id': str(user.id),
        'username': user.username,
        'email': user.email,
        'role': user.role,
        'avatar_url': avatar_url(user),
        # Deprecated: avatars are files now; kept (always null) for one release for old clients.
        'avatar_data': None,
        'profile': profile_data,
    }
