import { DEMO_ACCOUNTS, E2E_API_URL } from './env';

export interface LoginResponse {
  access_token: string;
  user_id: string;
  role: string;
  username: string | null;
  email: string | null;
}

export async function apiLogin(identifier: string, password: string): Promise<LoginResponse> {
  const res = await fetch(`${E2E_API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  if (!res.ok) {
    throw new Error(`API login failed for ${identifier}: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as LoginResponse;
}

export async function adminLogin(): Promise<LoginResponse> {
  const admin = DEMO_ACCOUNTS.ADMIN;
  return apiLogin(admin.identifier, admin.password);
}

export async function createUnverifiedEmployerViaApi(
  prefix: string,
  password = 'EduShift123!',
  taxCode: string | null = '0300588569',
): Promise<{
  id: string;
  username: string;
  email: string;
  password: string;
  companyName: string;
}> {
  const admin = await adminLogin();
  const username = `${prefix}`.slice(0, 80);
  const email = `${prefix}@example.com`.toLowerCase();
  const companyName = `Company ${prefix}`;

  const createRes = await fetch(`${E2E_API_URL}/api/admin/users`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${admin.access_token}`,
    },
    body: JSON.stringify({
      username,
      email,
      password,
      role: 'EMPLOYER',
      name: companyName,
      tax_code: taxCode,
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Failed to create employer via admin API: ${createRes.status} ${await createRes.text()}`);
  }
  const created = (await createRes.json()) as { id: string };
  return { id: created.id, username, email, password, companyName };
}

export async function createVerifiedEmployerViaApi(
  prefix: string,
  password = 'EduShift123!',
): Promise<{
  id: string;
  username: string;
  email: string;
  password: string;
  companyName: string;
  token: string;
}> {
  const created = await createUnverifiedEmployerViaApi(prefix, password);
  await verifyEmployerViaAdminApi(created.id);
  const loginData = await apiLogin(created.email, password);
  return {
    ...created,
    token: loginData.access_token,
  };
}

export async function verifyEmployerViaAdminApi(employerId: string): Promise<void> {
  const admin = await adminLogin();
  const res = await fetch(`${E2E_API_URL}/api/admin/employers/${encodeURIComponent(employerId)}/verify`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${admin.access_token}`,
    },
    body: JSON.stringify({ is_verified: true }),
  });
  if (!res.ok) {
    throw new Error(`Failed to verify employer ${employerId}: ${res.status} ${await res.text()}`);
  }
}

/** Without `times`, the shift starts in 5 days and lasts 3 hours. */
export async function createShiftViaApi(
  employerToken: string,
  title: string,
  times?: { start: Date; end: Date },
): Promise<string> {
  const start = times?.start ?? new Date(Date.now() + 5 * 24 * 3600 * 1000);
  const end = times?.end ?? new Date(start.getTime() + 3 * 3600 * 1000);
  const res = await fetch(`${E2E_API_URL}/api/shifts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${employerToken}` },
    body: JSON.stringify({
      title,
      location: 'Cầu Giấy, Hà Nội',
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      required_workers: 1,
    }),
  });
  if (!res.ok) {
    throw new Error(`Failed to create shift via API: ${res.status} ${await res.text()}`);
  }
  return ((await res.json()) as { id: string }).id;
}

export async function inviteStudentViaApi(
  employerToken: string,
  shiftId: string,
  studentId: string,
): Promise<void> {
  const res = await fetch(`${E2E_API_URL}/api/shifts/${encodeURIComponent(shiftId)}/invitations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${employerToken}` },
    body: JSON.stringify({ student_id: studentId }),
  });
  if (!res.ok) throw new Error(`Failed to invite student: ${res.status} ${await res.text()}`);
}

export async function closeShiftViaApi(employerToken: string, shiftId: string): Promise<void> {
  await fetch(`${E2E_API_URL}/api/shifts/${encodeURIComponent(shiftId)}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${employerToken}`,
    },
    body: JSON.stringify({ status: 'CLOSED' }),
  }).catch(() => undefined);
}

export async function softDeleteUserViaApi(userId: string): Promise<void> {
  try {
    const admin = await adminLogin();
    await fetch(`${E2E_API_URL}/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.access_token}` },
    });
  } catch {
    // Best-effort cleanup
  }
}

export async function findUserIdByEmailViaAdminApi(email: string): Promise<string | null> {
  const admin = await adminLogin();
  const res = await fetch(`${E2E_API_URL}/api/admin/users?q=${encodeURIComponent(email)}`, {
    headers: { Authorization: `Bearer ${admin.access_token}` },
  });
  if (!res.ok) return null;
  const rows = (await res.json()) as Array<{ id: string; email: string | null }>;
  const match = rows.find((row) => row.email?.toLowerCase() === email.toLowerCase());
  return match?.id ?? null;
}

export async function createPlanViaAdminApi(prefix: string): Promise<{ id: string; name: string }> {
  const admin = await adminLogin();
  const code = prefix
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '_')
    .slice(0, 40);
  const name = `Gói ${prefix}`.slice(0, 120);
  const res = await fetch(`${E2E_API_URL}/api/admin/plans`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.access_token}` },
    body: JSON.stringify({ code, name, post_limit: 5, price: 1000, duration_days: 30 }),
  });
  if (!res.ok) {
    throw new Error(`Failed to create plan via admin API: ${res.status} ${await res.text()}`);
  }
  return { id: ((await res.json()) as { id: string }).id, name };
}

export async function deactivatePlanViaAdminApi(planId: string): Promise<void> {
  try {
    const admin = await adminLogin();
    await fetch(`${E2E_API_URL}/api/admin/plans/${encodeURIComponent(planId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.access_token}` },
      body: JSON.stringify({ is_active: false }),
    });
  } catch {
    // Best-effort cleanup
  }
}

/** A verified student with an empty schedule, so tests never clash with the demo student's shifts. */
export async function createStudentViaApi(
  prefix: string,
  password = 'EduShift123!',
): Promise<{ id: string; email: string }> {
  const admin = await adminLogin();
  const email = `${prefix}@example.com`.toLowerCase();
  const res = await fetch(`${E2E_API_URL}/api/admin/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.access_token}` },
    body: JSON.stringify({
      username: prefix.slice(0, 80),
      email,
      password,
      role: 'STUDENT',
      name: `Sinh viên ${prefix}`.slice(0, 150),
    }),
  });
  if (!res.ok) throw new Error(`Failed to create student: ${res.status} ${await res.text()}`);
  return { id: ((await res.json()) as { id: string }).id, email };
}
