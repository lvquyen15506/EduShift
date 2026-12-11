import type { ApplicationStatus } from '@/lib/applications';

/** One row of GET /api/shifts/{id}/applications. */
export type EmployerApplication = {
  id: string;
  student_id: string;
  name: string;
  university?: string | null;
  status: ApplicationStatus;
  match_score: number;
  applied_at: string;
  checked_in_at: string | null;
  checked_out_at: string | null;
  completed_at: string | null;
  cancellation_reason: string | null;
  cancellation_requested_by: 'STUDENT' | 'EMPLOYER' | null;
  reviewed?: boolean;
};

/** GET /api/shifts/{id} for an employer. */
export type EmployerShift = {
  id: string;
  title: string;
  description: string | null;
  location: string;
  latitude: number | null;
  longitude: number | null;
  start_time: string;
  end_time: string;
  hourly_rate: number | null;
  required_workers: number;
  required_skills: string[];
  status: string;
};

/** Values of the shift form, ready to send to the API. */
export type ShiftValues = {
  title: string;
  description: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
  start_time: string;
  end_time: string;
  hourly_rate: number;
  required_workers: number;
  required_skills: string[];
};
