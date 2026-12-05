from datetime import UTC

from .. import models


def shift_dict(shift: models.JobShift):
    data = {
        k: getattr(shift, k)
        for k in [
            'id',
            'title',
            'description',
            'location',
            'latitude',
            'longitude',
            'start_time',
            'end_time',
            'hourly_rate',
            'required_workers',
            'status',
        ]
    }
    for key in ('start_time', 'end_time'):
        if data[key] is not None and data[key].tzinfo is None:
            data[key] = data[key].replace(tzinfo=UTC)
    return {
        **data,
        'employer_id': str(shift.employer_id),
        'company_name': shift.employer.company_name,
        'required_skills': [x for x in (shift.required_skills or '').split(',') if x],
        'applicants': len(shift.applications),
    }
