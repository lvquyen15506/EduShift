import type { ApplicationStatus } from './applications';

export type ScheduleItem = {
  id: string;
  title: string;
  type: 'STUDY' | 'BUSY' | 'FREE' | 'WORK';
  source: 'SCHOOL' | 'MANUAL' | 'SHIFT';
  application_id?: string | null;
  shift_id?: string | null;
  start_time: string;
  end_time: string;
};

export type Shift = {
  id: string;
  employer_id: string;
  title: string;
  description: string;
  company_name: string;
  /** Demo employer; missing on older servers. */
  is_simulated?: boolean;
  location: string;
  latitude?: number | null;
  longitude?: number | null;
  start_time: string;
  end_time: string;
  hourly_rate: number;
  required_workers: number;
  required_skills: string[];
  status: string;
  applicants: number;
  match_score?: number;
  application_id?: string | null;
  application_status?: ApplicationStatus | null;
};

export type EmployerProfile = {
  id: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  verified: boolean;
  /** Demo employer; missing on older servers. */
  is_simulated?: boolean;
  rating: number | null;
  following: boolean;
  open_shifts?: {
    id: string;
    title: string;
    location: string;
    start_time: string;
    end_time: string;
    hourly_rate: number | null;
  }[];
  history: { id: string; title: string; location: string; status: string; start_time: string }[];
  reviews: { rating: number; comment?: string; created_at: string }[];
};

export type ShiftDetail = Shift & {
  match_score: number;
  match_reasons: string[];
  available: boolean;
  /** Overlaps a shift the student was already accepted for; missing on older servers. */
  shift_conflict?: boolean;
  applied: boolean;
  invitation_id?: string | null;
  application_id?: string | null;
  application_status?: ApplicationStatus | null;
  cancellation_reason?: string | null;
  cancellation_requested_by?: 'STUDENT' | 'EMPLOYER' | null;
  checked_in_at?: string | null;
  checked_out_at?: string | null;
  completed_at?: string | null;
  reviewed?: boolean;
};

export type StudentDashboard = {
  stats: { available_shifts: number; pending_applications: number; accepted_applications: number };
  recommended_shifts: Shift[];
};

export type NotificationItem = {
  id: string;
  shift_id: string | null;
  title: string;
  body: string;
  kind: string;
  is_read: boolean;
  created_at: string;
};
