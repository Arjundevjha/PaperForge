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

test('lookupDbUserRole falls back to authenticated Supabase client when service role is unset', async () => {
  const prevServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const mockClient = {
      from(table) {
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
    assert.equal(role, 'TEACHER');
  } finally {
    if (prevServiceRole !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceRole;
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
