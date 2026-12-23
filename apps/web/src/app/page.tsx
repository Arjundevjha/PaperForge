import { redirect } from 'next/navigation';
import { getAuthenticatedSession, getDefaultHomeForRole } from '../lib/auth/server-role';

export default async function HomePage() {
  const session = await getAuthenticatedSession();

  if (session) {
    redirect(getDefaultHomeForRole(session.role));
  }

  // B2C India front door — never expose admin or private educator portals from root.
  redirect('/india/login');
}
