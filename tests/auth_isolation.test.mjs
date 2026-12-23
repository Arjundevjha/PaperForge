import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveTrustedRole,
  canAccessRoute,
  getDefaultHomeForRole,
  getAuthenticatedSession,
  lookupDbUserRole,
} from '../apps/web/src/lib/auth/server-role.ts';

test('resolveTrustedRole blocks user_metadata escalation to ADMIN', () => {
  assert.equal(
    resolveTrustedRole('candidate@example.com', 'CANDIDATE', 'ADMIN'),
    'CANDIDATE',
  );
});

test('resolveTrustedRole never grants TEACHER from client metadata alone', () => {
  assert.equal(
    resolveTrustedRole('candidate@example.com', null, 'TEACHER'),
    'CANDIDATE',
  );
});

test('resolveTrustedRole grants ADMIN only to designated admin email regardless of metadata', () => {
  assert.equal(
    resolveTrustedRole('arjundevjha111@gmail.com', null, 'CANDIDATE'),
    'ADMIN',
  );
  assert.equal(
    resolveTrustedRole('  ArjunDevJha111@Gmail.com ', 'CANDIDATE', 'CANDIDATE'),
    'ADMIN',
  );
});

test('resolveTrustedRole grants TEACHER only from server-side DB role', () => {
  assert.equal(
    resolveTrustedRole('teacher@school.edu.sg', 'TEACHER', 'CANDIDATE'),
    'TEACHER',
  );
  assert.equal(
    resolveTrustedRole('staff@school.edu.sg', 'ADMIN', 'ADMIN'),
    'TEACHER',
  );
  assert.equal(
    resolveTrustedRole('newuser@example.com', undefined, undefined),
    'CANDIDATE',
  );
});

test('canAccessRoute enforces CANDIDATE isolation to /india/ctet', () => {
  assert.deepEqual(canAccessRoute('CANDIDATE', '/sg'), {
    allowed: false,
    redirectTo: '/india/ctet',
  });
  assert.deepEqual(canAccessRoute('CANDIDATE', '/sg/worksheets'), {
    allowed: false,
    redirectTo: '/india/ctet',
  });
  assert.deepEqual(canAccessRoute('CANDIDATE', '/dashboard'), {
    allowed: false,
    redirectTo: '/india/ctet',
  });
  assert.deepEqual(canAccessRoute('CANDIDATE', '/india/ctet'), {
    allowed: true,
  });
  assert.deepEqual(canAccessRoute('CANDIDATE', '/india/ctet/attempt/123'), {
    allowed: true,
  });
});

test('canAccessRoute restricts TEACHER from /dashboard and allows /sg', () => {
  assert.deepEqual(canAccessRoute('TEACHER', '/dashboard'), {
    allowed: false,
    redirectTo: '/sg',
  });
  assert.deepEqual(canAccessRoute('TEACHER', '/dashboard/review'), {
    allowed: false,
    redirectTo: '/sg',
  });
  assert.deepEqual(canAccessRoute('TEACHER', '/sg'), {
    allowed: true,
  });
  assert.deepEqual(canAccessRoute('TEACHER', '/sg/worksheets'), {
    allowed: true,
  });
  assert.deepEqual(canAccessRoute('TEACHER', '/api/competitive/exams'), {
    allowed: false,
    redirectTo: '/sg',
  });
  assert.deepEqual(canAccessRoute('TEACHER', '/sg/review'), {
    allowed: false,
    redirectTo: '/sg',
  });
});

test('lookupDbUserRole falls back to authenticated Supabase client when service role is unset even if URL and anon key are set', async () => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const prevServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let fallbackQueried = false;
  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-should-not-shadow-fallback';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const mockClient = {
      from(table) {
        fallbackQueried = true;
        assert.equal(table, 'users');
        return {
          select() {
            return {
              eq(_col, val) {
                return {
                  async maybeSingle() {
                    return { data: val === 'teacher-uid' ? { role: 'TEACHER' } : null };
                  },
                };
              },
            };
          },
        };
      },
    };
    const role = await lookupDbUserRole('teacher-uid', 'teacher@school.edu.sg', mockClient);
    assert.equal(fallbackQueried, true, 'fallbackClient must be queried when SUPABASE_SERVICE_ROLE_KEY is unset');
    assert.equal(role, 'TEACHER');
  } finally {
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    else delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (prevAnon !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
    else delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (prevServiceRole !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceRole;
    else delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  }
});

test('canAccessRoute allows ADMIN on /dashboard, /sg, and /india/ctet', () => {
  assert.deepEqual(canAccessRoute('ADMIN', '/dashboard'), { allowed: true });
  assert.deepEqual(canAccessRoute('ADMIN', '/sg'), { allowed: true });
  assert.deepEqual(canAccessRoute('ADMIN', '/india/ctet'), { allowed: true });
});

test('getDefaultHomeForRole maps each role to its canonical home route', () => {
  assert.equal(getDefaultHomeForRole('ADMIN'), '/dashboard');
  assert.equal(getDefaultHomeForRole('TEACHER'), '/sg');
  assert.equal(getDefaultHomeForRole('CANDIDATE'), '/india/ctet');
});

test('getAuthenticatedSession honors paperforge_dev_role only in development mode', async () => {
  const prevEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'development';
    const devReq = new Request('http://localhost:3000/api/competitive/exams', {
      headers: { cookie: 'paperforge_dev_role=CANDIDATE' },
    });
    const session = await getAuthenticatedSession(devReq);
    assert.ok(session);
    assert.equal(session.role, 'CANDIDATE');
    assert.equal(session.userId, 'dev-candidate-01');

    process.env.NODE_ENV = 'production';
    const prodSession = await getAuthenticatedSession(devReq);
    assert.equal(prodSession, null);
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
});

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

test('Root page renders PublicCtetLanding with zero admin/SG links and points candidates to /india/login', () => {
  const rootPage = readFileSync(resolve('apps/web/src/app/page.tsx'), 'utf8');
  const landingComponent = readFileSync(
    resolve('apps/web/src/components/india/PublicCtetLanding.tsx'),
    'utf8',
  );
  assert.match(rootPage, /PublicCtetLanding/);
  assert.match(landingComponent, /href="\/india\/login"/);
  assert.doesNotMatch(rootPage, /href="\/login"/);
  assert.doesNotMatch(rootPage, /href="\/sg"/);
  assert.doesNotMatch(landingComponent, /href="\/login"/);
  assert.doesNotMatch(landingComponent, /href="\/sg"/);
  assert.doesNotMatch(landingComponent, /href="\/dashboard"/);
});

test('India login page has zero links to root (/), /login, /sg, or /dashboard', () => {
  const indiaLogin = readFileSync(resolve('apps/web/src/app/india/login/page.tsx'), 'utf8');
  assert.doesNotMatch(indiaLogin, /Switch Region/);
  assert.doesNotMatch(indiaLogin, /href="\/"/);
  assert.doesNotMatch(indiaLogin, /href="\/login"/);
  assert.doesNotMatch(indiaLogin, /href="\/dashboard"/);
});

test('Private /login page is sign-in only (no public signUp) and does not cross-link to /india/login', () => {
  const privateLogin = readFileSync(resolve('apps/web/src/app/login/page.tsx'), 'utf8');
  assert.doesNotMatch(privateLogin, /auth\.signUp/);
  assert.doesNotMatch(privateLogin, /Register as Educator/);
  assert.doesNotMatch(privateLogin, /\/india\/login/);
});
