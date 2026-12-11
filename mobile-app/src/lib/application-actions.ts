import { api } from './api';

const base = (applicationId: string) => '/api/applications/' + encodeURIComponent(applicationId);

export const applyToShift = (token: string, shiftId: string) =>
  api('/api/applications', { method: 'POST', token, body: { shift_id: shiftId } });

export const withdrawApplication = (token: string, applicationId: string) =>
  api(base(applicationId) + '/withdraw', { method: 'POST', token });

export const respondToInvitation = (token: string, applicationId: string, accept: boolean) =>
  api(base(applicationId) + '/respond', { method: 'PATCH', token, body: { accept } });

export const attend = (token: string, applicationId: string, action: 'check-in' | 'check-out') =>
  api(base(applicationId) + '/' + action, { method: 'PATCH', token });

export const requestLeave = (token: string, applicationId: string, reason: string) =>
  api(base(applicationId) + '/leave-request', { method: 'POST', token, body: { reason } });

export const reviewEmployer = (token: string, applicationId: string, rating: number, comment: string) =>
  api(base(applicationId) + '/reviews', { method: 'POST', token, body: { rating, comment } });

/** Same limits as backend/app/schemas/applications.py CancellationRequest. */
export const LEAVE_REASON_MIN = 5;
export const LEAVE_REASON_MAX = 1000;
