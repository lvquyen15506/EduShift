from .. import models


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
        'avatar_data': user.avatar_data,
        'profile': profile_data,
    }
