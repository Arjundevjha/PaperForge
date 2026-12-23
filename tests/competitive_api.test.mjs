import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GET as getExams,
} from '../apps/web/src/app/api/competitive/exams/route.ts';
import {
  GET as getQuestions,
} from '../apps/web/src/app/api/competitive/questions/route.ts';
import {
  GET as listAttempts,
  POST as createAttempt,
} from '../apps/web/src/app/api/competitive/attempts/route.ts';
import {
  GET as getAttempt,
} from '../apps/web/src/app/api/competitive/attempts/[id]/route.ts';
import {
  POST as submitAttempt,
} from '../apps/web/src/app/api/competitive/attempts/[id]/submit/route.ts';
import {
  PATCH as patchResponse,
} from '../apps/web/src/app/api/competitive/attempts/[id]/responses/[questionId]/route.ts';
import {
  GET as getProgress,
} from '../apps/web/src/app/api/competitive/progress/route.ts';
import {
  GET as getAdminOverview,
} from '../apps/web/src/app/api/admin/overview/route.ts';

function makeAuthHeaders(role, userId) {
  const cookies = [`paperforge_dev_role=${role}`];
  if (userId) {
    cookies.push(`paperforge_dev_user_id=${userId}`);
  }
  return {
    cookie: cookies.join('; '),
    'content-type': 'application/json',
  };
}

function makeRequest(url, { method = 'GET', role, userId, body } = {}) {
  const headers = role ? makeAuthHeaders(role, userId) : { 'content-type': 'application/json' };
  return new Request(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

test('competitive API contract and IDOR security suite', async (t) => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;

  process.env.NODE_ENV = 'test';
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  t.after(() => {
    process.env.NODE_ENV = prevNodeEnv;
    if (prevSupabaseUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevSupabaseUrl;
    if (prevServiceRole !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceRole;
  });

  await t.test('1. Unauthenticated call to POST /api/competitive/attempts returns 401', async () => {
    const req = makeRequest('http://localhost:3000/api/competitive/attempts', {
      method: 'POST',
      body: {
        examId: 'ctet',
        mode: 'CBT_FULL',
        paperCode: 'PAPER_1',
      },
    });
    const res = await createAttempt(req);
    assert.equal(res.status, 401);
  });

  await t.test('2. TEACHER role is blocked (403) from /api/competitive/* routes', async () => {
    const examsReq = makeRequest('http://localhost:3000/api/competitive/exams', {
      role: 'TEACHER',
      userId: 'teacher-1',
    });
    const examsRes = await getExams(examsReq);
    assert.equal(examsRes.status, 403);

    const attemptReq = makeRequest('http://localhost:3000/api/competitive/attempts', {
      method: 'POST',
      role: 'TEACHER',
      userId: 'teacher-1',
      body: { examId: 'ctet', mode: 'CBT_FULL', paperCode: 'PAPER_1' },
    });
    const attemptRes = await createAttempt(attemptReq);
    assert.equal(attemptRes.status, 403);
  });

  await t.test('3. Paper 2 CBT_FULL requires stream; with math_sci_p2 returns only valid stream subjects', async () => {
    const missingStreamReq = makeRequest('http://localhost:3000/api/competitive/attempts', {
      method: 'POST',
      role: 'CANDIDATE',
      userId: 'cand-stream-test',
      body: {
        examId: 'ctet',
        mode: 'CBT_FULL',
        paperCode: 'PAPER_2',
      },
    });
    const badRes = await createAttempt(missingStreamReq);
    assert.equal(badRes.status, 400);

    const validStreamReq = makeRequest('http://localhost:3000/api/competitive/attempts', {
      method: 'POST',
      role: 'CANDIDATE',
      userId: 'cand-stream-test',
      body: {
        examId: 'ctet',
        mode: 'CBT_FULL',
        paperCode: 'PAPER_2',
        stream: 'math_sci_p2',
      },
    });
    const okRes = await createAttempt(validStreamReq);
    assert.equal(okRes.status, 201);
    const json = await okRes.json();
    assert.equal(json.success, true);
    assert.ok(json.data.questions.length > 0);

    const allowedSubjects = new Set(['cdp', 'lang1_en', 'lang2_en', 'math_sci_p2']);
    for (const q of json.data.questions) {
      assert.ok(
        allowedSubjects.has(q.subjectId),
        `Unexpected subjectId ${q.subjectId} in Paper 2 math_sci_p2 attempt`,
      );
      assert.equal(q.correctOption, undefined, 'POST response must strip correctOption for IN_PROGRESS CBT');
      assert.equal(q.content.en.explanation, undefined, 'POST response must strip explanation for IN_PROGRESS CBT');
    }
  });

  let userAAttemptId = '';
  let userAFirstQuestionId = '';

  await t.test('4. GET attempt strips correctOption/explanation while IN_PROGRESS CBT, and returns full analysis after submit', async () => {
    const createReq = makeRequest('http://localhost:3000/api/competitive/attempts', {
      method: 'POST',
      role: 'CANDIDATE',
      userId: 'user-A',
      body: {
        examId: 'ctet',
        mode: 'CBT_FULL',
        paperCode: 'PAPER_1',
      },
    });
    const createRes = await createAttempt(createReq);
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    userAAttemptId = created.data.attempt.id;
    userAFirstQuestionId = created.data.questions[0].id;

    // GET while IN_PROGRESS
    const getReq = makeRequest(`http://localhost:3000/api/competitive/attempts/${userAAttemptId}`, {
      role: 'CANDIDATE',
      userId: 'user-A',
    });
    const getRes = await getAttempt(getReq, { params: Promise.resolve({ id: userAAttemptId }) });
    assert.equal(getRes.status, 200);
    const inProgressBody = await getRes.json();
    assert.equal(inProgressBody.data.attempt.status, 'IN_PROGRESS');
    assert.equal(inProgressBody.data.analysis, null);
    for (const q of inProgressBody.data.questions) {
      assert.equal(q.correctOption, undefined);
      assert.equal(q.content.en.explanation, undefined);
      if (q.content.hi) {
        assert.equal(q.content.hi.explanation, undefined);
      }
    }

    // Answer first question
    const patchReq = makeRequest(
      `http://localhost:3000/api/competitive/attempts/${userAAttemptId}/responses/${userAFirstQuestionId}`,
      {
        method: 'PATCH',
        role: 'CANDIDATE',
        userId: 'user-A',
        body: {
          selectedOption: 'A',
          paletteState: 'ANSWERED',
          timeSpentMs: 12000,
          visitCount: 1,
        },
      },
    );
    const patchRes = await patchResponse(patchReq, {
      params: Promise.resolve({ id: userAAttemptId, questionId: userAFirstQuestionId }),
    });
    assert.equal(patchRes.status, 200);
  });

  await t.test('5. Cross-user IDOR: user-B calling GET/PATCH/POST submit on user-A attempt returns 403', async () => {
    const getReq = makeRequest(`http://localhost:3000/api/competitive/attempts/${userAAttemptId}`, {
      role: 'CANDIDATE',
      userId: 'user-B',
    });
    const getRes = await getAttempt(getReq, { params: Promise.resolve({ id: userAAttemptId }) });
    assert.equal(getRes.status, 403);

    const patchReq = makeRequest(
      `http://localhost:3000/api/competitive/attempts/${userAAttemptId}/responses/${userAFirstQuestionId}`,
      {
        method: 'PATCH',
        role: 'CANDIDATE',
        userId: 'user-B',
        body: { selectedOption: 'B', paletteState: 'ANSWERED' },
      },
    );
    const patchRes = await patchResponse(patchReq, {
      params: Promise.resolve({ id: userAAttemptId, questionId: userAFirstQuestionId }),
    });
    assert.equal(patchRes.status, 403);

    const submitReq = makeRequest(
      `http://localhost:3000/api/competitive/attempts/${userAAttemptId}/submit`,
      {
        method: 'POST',
        role: 'CANDIDATE',
        userId: 'user-B',
      },
    );
    const submitRes = await submitAttempt(submitReq, {
      params: Promise.resolve({ id: userAAttemptId }),
    });
    assert.equal(submitRes.status, 403);
  });

  await t.test('6. Submit returns full 1-to-1 analysis; double-submit and post-submit answer patch return 409; mistakeTag/userNote patch returns 200', async () => {
    // First submit succeeds
    const submitReq1 = makeRequest(
      `http://localhost:3000/api/competitive/attempts/${userAAttemptId}/submit`,
      {
        method: 'POST',
        role: 'CANDIDATE',
        userId: 'user-A',
      },
    );
    const submitRes1 = await submitAttempt(submitReq1, {
      params: Promise.resolve({ id: userAAttemptId }),
    });
    assert.equal(submitRes1.status, 200);
    const submitted = await submitRes1.json();
    assert.equal(submitted.data.attempt.status, 'SUBMITTED');
    assert.ok(submitted.data.analysis);
    assert.ok(submitted.data.analysis.items.length > 0);
    assert.ok(submitted.data.analysis.items[0].correctOption);
    assert.ok(submitted.data.analysis.items[0].explanation);

    // GET after submit returns full 1-to-1 analysis + explanations
    const getAfterReq = makeRequest(
      `http://localhost:3000/api/competitive/attempts/${userAAttemptId}`,
      {
        role: 'CANDIDATE',
        userId: 'user-A',
      },
    );
    const getAfterRes = await getAttempt(getAfterReq, {
      params: Promise.resolve({ id: userAAttemptId }),
    });
    assert.equal(getAfterRes.status, 200);
    const afterBody = await getAfterRes.json();
    assert.ok(afterBody.data.analysis);
    assert.ok(afterBody.data.questions[0].correctOption);
    assert.ok(afterBody.data.questions[0].content.en.explanation);

    // Double submit returns 409 ATTEMPT_ALREADY_SUBMITTED
    const submitReq2 = makeRequest(
      `http://localhost:3000/api/competitive/attempts/${userAAttemptId}/submit`,
      {
        method: 'POST',
        role: 'CANDIDATE',
        userId: 'user-A',
      },
    );
    const submitRes2 = await submitAttempt(submitReq2, {
      params: Promise.resolve({ id: userAAttemptId }),
    });
    assert.equal(submitRes2.status, 409);
    const errBody = await submitRes2.json();
    assert.equal(errBody.code, 'ATTEMPT_ALREADY_SUBMITTED');

    // Patching selectedOption after submit returns 409
    const patchAnsReq = makeRequest(
      `http://localhost:3000/api/competitive/attempts/${userAAttemptId}/responses/${userAFirstQuestionId}`,
      {
        method: 'PATCH',
        role: 'CANDIDATE',
        userId: 'user-A',
        body: { selectedOption: 'C' },
      },
    );
    const patchAnsRes = await patchResponse(patchAnsReq, {
      params: Promise.resolve({ id: userAAttemptId, questionId: userAFirstQuestionId }),
    });
    assert.equal(patchAnsRes.status, 409);

    // Patching mistakeTag and userNote after submit succeeds (200)
    const patchTagReq = makeRequest(
      `http://localhost:3000/api/competitive/attempts/${userAAttemptId}/responses/${userAFirstQuestionId}`,
      {
        method: 'PATCH',
        role: 'CANDIDATE',
        userId: 'user-A',
        body: {
          mistakeTag: 'CONCEPT_GAP',
          userNote: 'Review Piaget developmental stages.',
        },
      },
    );
    const patchTagRes = await patchResponse(patchTagReq, {
      params: Promise.resolve({ id: userAAttemptId, questionId: userAFirstQuestionId }),
    });
    assert.equal(patchTagRes.status, 200);
    const tagged = await patchTagRes.json();
    assert.equal(tagged.data.mistakeTag, 'CONCEPT_GAP');
    assert.equal(tagged.data.userNote, 'Review Piaget developmental stages.');
  });

  await t.test('7. GET /api/competitive/progress for brand-new user returns valid zeroed JSON', async () => {
    const req = makeRequest('http://localhost:3000/api/competitive/progress?examId=ctet&includeTopical=false', {
      role: 'CANDIDATE',
      userId: 'brand-new-candidate-999',
    });
    const res = await getProgress(req);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.accuracy, 0);
    assert.equal(body.data.overallAccuracyPct, 0);
    assert.deepEqual(body.data.attempts, []);
    assert.deepEqual(body.data.mistakeQuestionIds, []);
  });

  await t.test('8. GET /api/competitive/exams, questions, attempts list, and /api/admin/overview work with proper auth', async () => {
    const examsRes = await getExams(
      makeRequest('http://localhost:3000/api/competitive/exams', { role: 'CANDIDATE', userId: 'user-A' }),
    );
    assert.equal(examsRes.status, 200);
    const examsJson = await examsRes.json();
    assert.equal(examsJson.exam.id, 'ctet');
    assert.ok(Array.isArray(examsJson.papers));

    const qRes = await getQuestions(
      makeRequest('http://localhost:3000/api/competitive/questions?examId=ctet&paperCode=PAPER_1', {
        role: 'CANDIDATE',
        userId: 'user-A',
      }),
    );
    assert.equal(qRes.status, 200);
    const qJson = await qRes.json();
    assert.ok(qJson.count > 0);
    for (const q of qJson.data) {
      assert.equal(q.correctOption, undefined, 'CANDIDATE must not receive correctOption from /questions');
      assert.equal(q.content.en.explanation, undefined, 'CANDIDATE must not receive explanation from /questions');
    }

    const adminQRes = await getQuestions(
      makeRequest('http://localhost:3000/api/competitive/questions?examId=ctet&paperCode=PAPER_1', {
        role: 'ADMIN',
        userId: 'admin-1',
      }),
    );
    assert.equal(adminQRes.status, 200);
    const adminQJson = await adminQRes.json();
    assert.ok(adminQJson.count > 0);
    assert.ok(adminQJson.data[0].correctOption, 'ADMIN must receive correctOption from /questions');
    assert.ok(adminQJson.data[0].content.en.explanation, 'ADMIN must receive explanation from /questions');

    const listRes = await listAttempts(
      makeRequest('http://localhost:3000/api/competitive/attempts?examId=ctet', {
        role: 'CANDIDATE',
        userId: 'user-A',
      }),
    );
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.ok(listJson.count >= 1);

    // Admin overview auth gates
    assert.equal((await getAdminOverview(makeRequest('http://localhost:3000/api/admin/overview'))).status, 401);
    assert.equal(
      (await getAdminOverview(makeRequest('http://localhost:3000/api/admin/overview', { role: 'CANDIDATE', userId: 'user-A' }))).status,
      403,
    );
    assert.equal(
      (await getAdminOverview(makeRequest('http://localhost:3000/api/admin/overview', { role: 'TEACHER', userId: 'teacher-1' }))).status,
      403,
    );
    const adminRes = await getAdminOverview(
      makeRequest('http://localhost:3000/api/admin/overview', { role: 'ADMIN', userId: 'admin-1' }),
    );
    assert.equal(adminRes.status, 200);
    const adminJson = await adminRes.json();
    assert.ok(adminJson.sg);
    assert.ok(adminJson.india);
    assert.equal(typeof adminJson.sg.totalQuestions, 'number');
    assert.equal(typeof adminJson.india.totalQuestions, 'number');
  });

  await t.test('9. POST /api/competitive/attempts blocks orgId mass-assignment from CANDIDATE', async () => {
    const res = await createAttempt(
      makeRequest('http://localhost:3000/api/competitive/attempts', {
        method: 'POST',
        role: 'CANDIDATE',
        userId: 'user-org-check',
        body: {
          examId: 'ctet',
          mode: 'TOPICAL_PRACTICE',
          paperCode: 'PAPER_1',
          questionCount: 2,
          orgId: 'evil-org',
        },
      }),
    );
    assert.equal(res.status, 201);
    const json = await res.json();
    assert.equal(json.data.attempt.orgId, null);
  });

  await t.test('10. PATCH response preserves mistakeTag on note-only save and rejects invalid mixed PATCH before mutating answer', async () => {
    // Note-only save on user-A submitted attempt preserves CONCEPT_GAP and sets reviewedAt
    const noteOnlyRes = await patchResponse(
      makeRequest(
        `http://localhost:3000/api/competitive/attempts/${userAAttemptId}/responses/${userAFirstQuestionId}`,
        {
          method: 'PATCH',
          role: 'CANDIDATE',
          userId: 'user-A',
          body: { userNote: 'Updated personal note without sending mistakeTag' },
        },
      ),
      { params: Promise.resolve({ id: userAAttemptId, questionId: userAFirstQuestionId }) },
    );
    assert.equal(noteOnlyRes.status, 200);
    const noteOnlyJson = await noteOnlyRes.json();
    assert.equal(noteOnlyJson.data.mistakeTag, 'CONCEPT_GAP');
    assert.equal(noteOnlyJson.data.userNote, 'Updated personal note without sending mistakeTag');
    assert.ok(noteOnlyJson.data.reviewedAt);

    // Mixed PATCH with valid selectedOption + invalid mistakeTag must return 400 without mutating selectedOption
    const createRes = await createAttempt(
      makeRequest('http://localhost:3000/api/competitive/attempts', {
        method: 'POST',
        role: 'CANDIDATE',
        userId: 'user-mixed-patch',
        body: {
          examId: 'ctet',
          mode: 'TOPICAL_PRACTICE',
          paperCode: 'PAPER_1',
          questionCount: 2,
        },
      }),
    );
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    const attemptId = created.data.attempt.id;
    const questionId = created.data.questions[0].id;

    const badMixedRes = await patchResponse(
      makeRequest(
        `http://localhost:3000/api/competitive/attempts/${attemptId}/responses/${questionId}`,
        {
          method: 'PATCH',
          role: 'CANDIDATE',
          userId: 'user-mixed-patch',
          body: {
            selectedOption: 'B',
            paletteState: 'ANSWERED',
            mistakeTag: 'NOT_A_VALID_TAG',
          },
        },
      ),
      { params: Promise.resolve({ id: attemptId, questionId }) },
    );
    assert.equal(badMixedRes.status, 400);

    const checkAttemptRes = await getAttempt(
      makeRequest(`http://localhost:3000/api/competitive/attempts/${attemptId}`, {
        role: 'CANDIDATE',
        userId: 'user-mixed-patch',
      }),
      { params: Promise.resolve({ id: attemptId }) },
    );
    assert.equal(checkAttemptRes.status, 200);
    const checkJson = await checkAttemptRes.json();
    const targetResp = checkJson.data.responses.find((r) => r.questionId === questionId);
    assert.equal(targetResp.selectedOption, null, 'Rejected mixed PATCH must not mutate selectedOption');
    assert.equal(targetResp.paletteState, 'NOT_VISITED', 'Rejected mixed PATCH must not mutate paletteState');
  });

  await t.test('11. GET /api/competitive/progress?paperCode=PAPER_2 strictly scopes KPIs, mistakes, and attempts to Paper 2', async () => {
    const userId = 'user-paper-scope';

    // Create & submit a Paper 1 attempt with a tagged mistake
    const p1Create = await (
      await createAttempt(
        makeRequest('http://localhost:3000/api/competitive/attempts', {
          method: 'POST',
          role: 'CANDIDATE',
          userId,
          body: {
            examId: 'ctet',
            mode: 'CBT_SECTIONAL',
            paperCode: 'PAPER_1',
            questionCount: 2,
          },
        }),
      )
    ).json();
    const p1Id = p1Create.data.attempt.id;
    const p1QId = p1Create.data.questions[0].id;
    await patchResponse(
      makeRequest(`http://localhost:3000/api/competitive/attempts/${p1Id}/responses/${p1QId}`, {
        method: 'PATCH',
        role: 'CANDIDATE',
        userId,
        body: { selectedOption: 'A', paletteState: 'ANSWERED', mistakeTag: 'SILLY_MISTAKE' },
      }),
      { params: Promise.resolve({ id: p1Id, questionId: p1QId }) },
    );
    await submitAttempt(
      makeRequest(`http://localhost:3000/api/competitive/attempts/${p1Id}/submit`, {
        method: 'POST',
        role: 'CANDIDATE',
        userId,
      }),
      { params: Promise.resolve({ id: p1Id }) },
    );

    // Create & submit a Paper 2 attempt with a tagged mistake
    const p2Create = await (
      await createAttempt(
        makeRequest('http://localhost:3000/api/competitive/attempts', {
          method: 'POST',
          role: 'CANDIDATE',
          userId,
          body: {
            examId: 'ctet',
            mode: 'CBT_SECTIONAL',
            paperCode: 'PAPER_2',
            stream: 'math_sci_p2',
            questionCount: 2,
          },
        }),
      )
    ).json();
    const p2Id = p2Create.data.attempt.id;
    const p2QId = p2Create.data.questions[0].id;
    await patchResponse(
      makeRequest(`http://localhost:3000/api/competitive/attempts/${p2Id}/responses/${p2QId}`, {
        method: 'PATCH',
        role: 'CANDIDATE',
        userId,
        body: { selectedOption: 'B', paletteState: 'ANSWERED', mistakeTag: 'CONCEPT_GAP' },
      }),
      { params: Promise.resolve({ id: p2Id, questionId: p2QId }) },
    );
    await submitAttempt(
      makeRequest(`http://localhost:3000/api/competitive/attempts/${p2Id}/submit`, {
        method: 'POST',
        role: 'CANDIDATE',
        userId,
      }),
      { params: Promise.resolve({ id: p2Id }) },
    );

    const p2ProgressRes = await getProgress(
      makeRequest(
        'http://localhost:3000/api/competitive/progress?examId=ctet&paperCode=PAPER_2&includeTopical=true',
        { role: 'CANDIDATE', userId },
      ),
    );
    assert.equal(p2ProgressRes.status, 200);
    const p2Progress = (await p2ProgressRes.json()).data;

    assert.equal(p2Progress.totalAttempts, 1, 'Paper 2 filter must count only Paper 2 attempts');
    assert.equal(p2Progress.attempts.length, 1);
    assert.equal(p2Progress.attempts[0].paperCode, 'PAPER_2');
    assert.equal(p2Progress.mistakeDistribution.CONCEPT_GAP, 1);
    assert.equal(p2Progress.mistakeDistribution.SILLY_MISTAKE, 0, 'Paper 1 mistake tags must not leak into Paper 2');
    assert.ok(p2Progress.mistakeQuestionIds.includes(p2QId));
    assert.equal(p2Progress.mistakeQuestionIds.includes(p1QId), false, 'Paper 1 mistakeQuestionIds must not leak into Paper 2');
  });
});
