import RegisterForm from './register-form';

// /register?role=employer opens on the business tab (the landing page's employer links use it).
export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { role } = await searchParams;
  return <RegisterForm initialRole={role === 'employer' ? 'EMPLOYER' : 'STUDENT'} />;
}
