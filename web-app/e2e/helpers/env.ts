export const E2E_BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';
export const E2E_API_URL = process.env.E2E_API_URL || 'http://localhost:8000';
export const E2E_MAILPIT_URL = process.env.E2E_MAILPIT_URL || 'http://localhost:8025';

export type Role = 'STUDENT' | 'EMPLOYER' | 'ADMIN';

export const DEMO_ACCOUNTS: Record<
  Role,
  { identifier: string; email: string; password: string; homePath: string }
> = {
  STUDENT: {
    identifier: 'sv001',
    email: 'student@edushift.vn',
    password: 'EduShift123!',
    homePath: '/student',
  },
  EMPLOYER: {
    identifier: 'greencoffee',
    email: 'employer@edushift.vn',
    password: 'EduShift123!',
    homePath: '/dashboard',
  },
  ADMIN: {
    identifier: 'admin',
    email: 'admin@edushift.vn',
    password: 'EduShift123!',
    homePath: '/admin',
  },
};

export function uniquePrefix(label: string): string {
  const stamp = Date.now();
  const rand = Math.random().toString(36).slice(2, 6);
  return `e2e-${stamp}-${rand}-${label}`;
}
