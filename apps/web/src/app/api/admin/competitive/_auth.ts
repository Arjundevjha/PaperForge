import { NextResponse } from 'next/server';
import { getAuthenticatedSession, type AuthenticatedSession } from '../../../../lib/auth/server-role';

export async function requireAdminSession(
  request: Request,
): Promise<{ session: AuthenticatedSession; error: null } | { session: null; error: NextResponse }> {
  const session = await getAuthenticatedSession(request);
  if (!session) {
    return {
      session: null,
      error: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }),
    };
  }
  if (session.role !== 'ADMIN') {
    return {
      session: null,
      error: NextResponse.json({ error: 'Admin access required.' }, { status: 403 }),
    };
  }
  return { session, error: null };
}
