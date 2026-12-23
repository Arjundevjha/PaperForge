import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const MIGRATION_PATH = resolve(
  process.cwd(),
  'packages/db/supabase/migrations/20261223000000_create_competitive_exam_tables.sql',
);
const USERS_RLS_MIGRATION_PATH = resolve(
  process.cwd(),
  'packages/db/supabase/migrations/20261223000001_enable_candidate_signups_and_users_rls.sql',
);

test('migration SQL creates all 5 isolated competitive_* tables with RLS, indexes, org_id, and zero SG table references', () => {
  assert.equal(existsSync(MIGRATION_PATH), true, 'Competitive migration SQL file must exist');
  const sql = readFileSync(MIGRATION_PATH, 'utf8');

  const requiredTables = [
    'competitive_exams',
    'competitive_papers',
    'competitive_questions',
    'competitive_attempts',
    'competitive_attempt_responses',
  ];

  for (const table of requiredTables) {
    assert.match(
      sql,
      new RegExp(`CREATE\\s+TABLE\\s+IF\\s+NOT\\s+EXISTS\\s+(?:public\\.)?${table}\\b`, 'i'),
      `Migration must idempotently create ${table}`,
    );
    assert.match(
      sql,
      new RegExp(`ALTER\\s+TABLE\\s+(?:public\\.)?${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`, 'i'),
      `Migration must enable RLS on ${table}`,
    );
  }

  // Required indexes
  const requiredIndexes = [
    'idx_comp_questions_exam_paper_subj',
    'idx_comp_questions_text_hash',
    'idx_comp_attempts_user_exam',
    'idx_comp_responses_attempt',
  ];
  for (const idx of requiredIndexes) {
    assert.match(
      sql,
      new RegExp(`CREATE\\s+INDEX\\s+IF\\s+NOT\\s+EXISTS\\s+${idx}\\b`, 'i'),
      `Migration must create index ${idx}`,
    );
  }

  // Nullable org_id on papers, questions, attempts
  for (const table of ['competitive_papers', 'competitive_questions', 'competitive_attempts']) {
    const tableBlockMatch = sql.match(
      new RegExp(`CREATE\\s+TABLE\\s+IF\\s+NOT\\s+EXISTS\\s+(?:public\\.)?${table}\\s*\\(([\\s\\S]*?)\\);`, 'i'),
    );
    assert.ok(tableBlockMatch, `Should parse CREATE TABLE block for ${table}`);
    const body = tableBlockMatch[1];
    assert.match(body, /\borg_id\s+TEXT\b/i, `${table} must include org_id TEXT column`);
    assert.doesNotMatch(body, /\borg_id\s+TEXT\s+NOT\s+NULL\b/i, `${table}.org_id must be nullable`);
  }

  // UNIQUE (attempt_id, question_id) constraint on competitive_attempt_responses
  const responsesTableMatch = sql.match(
    /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+(?:public\.)?competitive_attempt_responses\s*\(([\s\S]*?)\);/i,
  );
  assert.ok(responsesTableMatch, 'Should parse CREATE TABLE block for competitive_attempt_responses');
  assert.match(
    responsesTableMatch[1],
    /UNIQUE\s*\(\s*attempt_id\s*,\s*question_id\s*\)/i,
    'competitive_attempt_responses must enforce UNIQUE (attempt_id, question_id)',
  );

  // Strict user_id = auth.uid()::text RLS policies for attempts and responses
  assert.match(
    sql,
    /ON\s+(?:public\.)?competitive_attempts[\s\S]*?user_id\s*=\s*auth\.uid\(\)::text/i,
    'competitive_attempts RLS policy must restrict access to user_id = auth.uid()::text',
  );
  assert.match(
    sql,
    /ON\s+(?:public\.)?competitive_attempt_responses[\s\S]*?user_id\s*=\s*auth\.uid\(\)::text/i,
    'competitive_attempt_responses RLS policy must restrict access via attempt user_id = auth.uid()::text',
  );

  // Published catalog read policies
  assert.match(
    sql,
    /ON\s+(?:public\.)?competitive_papers\s+FOR\s+SELECT[\s\S]*?status\s*=\s*'PUBLISHED'/i,
    'competitive_papers SELECT policy must restrict to PUBLISHED rows',
  );
  assert.match(
    sql,
    /ON\s+(?:public\.)?competitive_questions\s+FOR\s+SELECT[\s\S]*?status\s*=\s*'PUBLISHED'/i,
    'competitive_questions SELECT policy must restrict to PUBLISHED rows',
  );

  // Zero references or FKs to Singapore GCE A-Level tables
  const sgTables = [
    'sources',
    'questions',
    'answers',
    'worksheets',
    'question_regions',
    'answer_regions',
    'worksheet_questions',
  ];
  for (const sgTable of sgTables) {
    assert.doesNotMatch(
      sql,
      new RegExp(`REFERENCES\\s+(?:public\\.)?${sgTable}\\b`, 'i'),
      `Migration must not have FK referencing SG table ${sgTable}`,
    );
    assert.doesNotMatch(
      sql,
      new RegExp(`(?:ALTER|DROP|INSERT\\s+INTO|UPDATE|ON)\\s+(?:TABLE\\s+)?(?:public\\.)?${sgTable}\\b`, 'i'),
      `Migration must not touch SG table ${sgTable}`,
    );
  }
});

test('candidate signup & public.users RLS migration enables safe B2C signups and SELECT-only self policy', () => {
  assert.equal(
    existsSync(USERS_RLS_MIGRATION_PATH),
    true,
    'Candidate signup & users RLS migration SQL file must exist',
  );
  const sql = readFileSync(USERS_RLS_MIGRATION_PATH, 'utf8');

  assert.match(
    sql,
    /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.handle_new_user\(\)/i,
    'Must replace public.handle_new_user()',
  );
  assert.match(sql, /SECURITY\s+DEFINER/i, 'handle_new_user must be SECURITY DEFINER');
  assert.match(sql, /arjundevjha111@gmail\.com/i, 'Admin allowlist email must still receive ADMIN');
  assert.match(sql, /'CANDIDATE'/, 'Non-admin signups must default to CANDIDATE');
  assert.match(
    sql,
    /ON\s+CONFLICT\s*\(\s*id\s*\)\s+DO\s+UPDATE[\s\S]*?public\.users\.role/i,
    'ON CONFLICT (id) DO UPDATE must preserve existing server-assigned public.users.role',
  );
  assert.doesNotMatch(
    sql,
    /raw_user_meta_data\s*->>\s*'role'/i,
    'handle_new_user must never read client-mutable raw_user_meta_data->>role',
  );
  assert.doesNotMatch(
    sql,
    /RAISE\s+EXCEPTION\s+'Access Denied/i,
    'Must remove legacy single-email RAISE EXCEPTION signup blocker',
  );
  assert.match(
    sql,
    /ALTER\s+TABLE\s+public\.users\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i,
    'Must enable RLS on public.users',
  );
  assert.match(
    sql,
    /ON\s+public\.users\s+FOR\s+SELECT[\s\S]*?id\s*=\s*auth\.uid\(\)::text\s+OR\s+public\.is_admin\(\)/i,
    'Must allow authenticated users SELECT-only access to own public.users row',
  );
  assert.match(
    sql,
    /ON\s+public\.users\s+FOR\s+ALL[\s\S]*?USING\s*\(\s*public\.is_admin\(\)\s*\)[\s\S]*?WITH\s+CHECK\s*\(\s*public\.is_admin\(\)\s*\)/i,
    'Must restrict public.users write/ALL policy to public.is_admin()',
  );
  assert.doesNotMatch(
    sql,
    /ON\s+public\.users\s+FOR\s+(?:INSERT|UPDATE)/i,
    'Must never grant client INSERT or UPDATE policy on public.users to non-admins',
  );
});

test('Drizzle schema exports all 5 competitive_* tables alongside untouched SG tables', async () => {
  const schema = await import('../packages/db/src/schema.ts');
  assert.ok(schema.competitiveExamsTable, 'competitiveExamsTable should be exported');
  assert.ok(schema.competitivePapersTable, 'competitivePapersTable should be exported');
  assert.ok(schema.competitiveQuestionsTable, 'competitiveQuestionsTable should be exported');
  assert.ok(schema.competitiveAttemptsTable, 'competitiveAttemptsTable should be exported');
  assert.ok(schema.competitiveAttemptResponsesTable, 'competitiveAttemptResponsesTable should be exported');

  // Existing SG tables remain untouched and exported
  assert.ok(schema.sourcesTable, 'sourcesTable must remain exported');
  assert.ok(schema.questionsTable, 'questionsTable must remain exported');
  assert.ok(schema.answersTable, 'answersTable must remain exported');
  assert.ok(schema.worksheetsTable, 'worksheetsTable must remain exported');
});

test('getCompetitiveRepo falls back to LocalCompetitiveStore when Supabase service role is not configured', async () => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  try {
    const { getCompetitiveRepo } = await import('../apps/web/src/lib/supabase/competitive-repo.ts');
    const repo = getCompetitiveRepo();
    const papers = await repo.listPapers({ examId: 'ctet' });
    assert.ok(papers.length >= 2, 'Fallback store should serve CTET starter papers');
  } finally {
    if (prevUrl !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

test('ingestCompetitivePack validates packs, deduplicates by textHash, supports dryRun, and rejects malformed packs', async () => {
  const { LocalCompetitiveStore, computeQuestionTextHash } = await import(
    '../packages/competitive/src/index.ts'
  );
  const { ingestCompetitivePack, IngestValidationError } = await import(
    '../scripts/ingest_competitive_mcq.ts'
  );

  const store = new LocalCompetitiveStore({ filePath: null, seed: false });

  const samplePack = {
    examId: 'ctet',
    papers: [
      {
        id: 'ctet-ingest-test-p1',
        examId: 'ctet',
        paperCode: 'PAPER_1',
        title: 'CTET Paper 1 — Ingest Test Set',
        cycle: 'Dec 2024',
        year: 2024,
        totalQuestions: 2,
        durationMinutes: 30,
        isOfficialPyq: false,
        status: 'PUBLISHED',
      },
    ],
    questions: [
      {
        paperId: 'ctet-ingest-test-p1',
        paperCode: 'PAPER_1',
        subjectId: 'cdp',
        chapterId: 'cdp_child_dev',
        topic: 'Vygotsky Scaffolding',
        questionNumber: 1,
        difficulty: 'EASY',
        content: {
          en: {
            stem: 'Which psychologist introduced the concept of the Zone of Proximal Development (ZPD)?',
            options: [
              { key: 'A', text: 'Lev Vygotsky' },
              { key: 'B', text: 'Jean Piaget' },
              { key: 'C', text: 'B. F. Skinner' },
              { key: 'D', text: 'Lawrence Kohlberg' },
            ],
            explanation: 'Lev Vygotsky defined the ZPD as the gap between independent and guided performance.',
          },
        },
        correctOption: 'A',
      },
      // Duplicate stem with different whitespace/casing — must be deduplicated by textHash
      {
        paperId: 'ctet-ingest-test-p1',
        paperCode: 'PAPER_1',
        subjectId: 'cdp',
        chapterId: 'cdp_child_dev',
        topic: 'Vygotsky Scaffolding',
        questionNumber: 2,
        difficulty: 'EASY',
        content: {
          en: {
            stem: '  which psychologist introduced   the concept of the Zone of Proximal Development (ZPD)? ',
            options: [
              { key: 'A', text: 'Lev Vygotsky' },
              { key: 'B', text: 'Jean Piaget' },
              { key: 'C', text: 'B. F. Skinner' },
              { key: 'D', text: 'Lawrence Kohlberg' },
            ],
            explanation: 'Duplicate entry to verify textHash deduplication.',
          },
        },
        correctOption: 'A',
      },
      {
        paperId: 'ctet-ingest-test-p1',
        paperCode: 'PAPER_1',
        subjectId: 'evs',
        chapterId: 'evs_content',
        topic: 'Environmental Themes',
        questionNumber: 3,
        difficulty: 'MEDIUM',
        content: {
          en: {
            stem: 'How many broad themes are prescribed in the NCERT Primary EVS syllabus?',
            options: [
              { key: 'A', text: 'Four' },
              { key: 'B', text: 'Five' },
              { key: 'C', text: 'Six' },
              { key: 'D', text: 'Eight' },
            ],
            explanation: 'NCERT EVS is organized around 6 broad themes.',
          },
        },
        correctOption: 'C',
      },
    ],
  };

  // Dry run does not mutate repository
  const dryResult = await ingestCompetitivePack(samplePack, store, { dryRun: true });
  assert.equal(dryResult.dryRun, true);
  assert.equal(dryResult.inserted, 2);
  assert.equal(dryResult.skippedDuplicates, 1);
  assert.equal((await store.listQuestions({ examId: 'ctet' })).length, 0);

  // Real ingestion inserts 2 unique questions and skips 1 duplicate
  const firstRun = await ingestCompetitivePack(samplePack, store);
  assert.equal(firstRun.dryRun, false);
  assert.equal(firstRun.papersUpserted, 1);
  assert.equal(firstRun.inserted, 2);
  assert.equal(firstRun.skippedDuplicates, 1);

  const storedQuestions = await store.listQuestions({ examId: 'ctet' });
  assert.equal(storedQuestions.length, 2);
  assert.equal(
    storedQuestions[0].textHash,
    computeQuestionTextHash(
      'Which psychologist introduced the concept of the Zone of Proximal Development (ZPD)?',
    ),
  );

  // Re-running the same pack deduplicates against existing repository questions
  const secondRun = await ingestCompetitivePack(samplePack, store);
  assert.equal(secondRun.inserted, 0);
  assert.equal(secondRun.skippedDuplicates, 3);

  // Malformed pack is rejected with structured IngestValidationError
  const malformedPack = {
    examId: 'ctet',
    papers: [],
    questions: [
      {
        paperCode: 'PAPER_1',
        subjectId: 'cdp',
        chapterId: 'cdp_child_dev',
        topic: 'Broken',
        content: {
          en: {
            stem: 'Bad', // too short (< 5 chars)
            options: [
              { key: 'A', text: 'Only one option' },
            ],
            explanation: '',
          },
        },
        correctOption: 'Z', // invalid option key
      },
    ],
  };

  await assert.rejects(
    () => ingestCompetitivePack(malformedPack, store),
    (err) => {
      assert.ok(err instanceof IngestValidationError, 'Must throw IngestValidationError');
      assert.ok(Array.isArray(err.issues) && err.issues.length >= 2, 'Must include structured issues');
      return true;
    },
  );
});

test('SupabaseCompetitiveRepository avoids over-fetching on response updates, orders submit writes with optimistic lock, and cleans up orphaned attempts', async () => {
  const { SupabaseCompetitiveRepository } = await import(
    '../apps/web/src/lib/supabase/competitive-repo.ts'
  );
  const { AttemptError, buildCtetStarterSeed } = await import(
    '../packages/competitive/src/index.ts'
  );

  const seed = buildCtetStarterSeed();
  const sampleQuestion = seed.questions[0];

  const sampleAttemptRow = {
    id: 'att-1',
    user_id: 'user-1',
    exam_id: 'ctet',
    mode: 'TOPICAL_PRACTICE',
    paper_id: null,
    paper_code: sampleQuestion.paperCode,
    title: 'Test Attempt',
    config: { durationMinutes: 15 },
    status: 'IN_PROGRESS',
    started_at: '2026-12-23T00:00:00.000Z',
    submitted_at: null,
    total_time_ms: 0,
    score: null,
    max_score: 1,
    correct_count: 0,
    incorrect_count: 0,
    unattempted_count: 1,
    org_id: null,
  };

  const sampleResponseRow = {
    id: 'resp-1',
    attempt_id: 'att-1',
    question_id: sampleQuestion.id,
    position: 1,
    selected_option: null,
    is_correct: null,
    palette_state: 'NOT_VISITED',
    time_spent_ms: 0,
    visit_count: 0,
    mistake_tag: null,
    user_note: null,
    reviewed_at: null,
  };

  const sampleQuestionRow = {
    id: sampleQuestion.id,
    exam_id: sampleQuestion.examId,
    paper_id: sampleQuestion.paperId,
    paper_code: sampleQuestion.paperCode,
    subject_id: sampleQuestion.subjectId,
    chapter_id: sampleQuestion.chapterId,
    topic: sampleQuestion.topic,
    question_number: sampleQuestion.questionNumber,
    question_type: sampleQuestion.questionType,
    difficulty: sampleQuestion.difficulty,
    marks: sampleQuestion.marks,
    negative_marks: sampleQuestion.negativeMarks,
    content: sampleQuestion.content,
    correct_option: sampleQuestion.correctOption,
    diagram_url: sampleQuestion.diagramUrl,
    source_citation: sampleQuestion.sourceCitation,
    text_hash: sampleQuestion.textHash,
    status: sampleQuestion.status,
    org_id: sampleQuestion.orgId,
    created_at: sampleQuestion.createdAt,
    updated_at: sampleQuestion.updatedAt,
  };

  // Helper to build a chainable mock Supabase client that records every operation
  function createMockClient(handlers) {
    const ops = [];
    const client = {
      ops,
      from(table) {
        const ctx = { table, action: null, columns: null, eqs: {}, ins: {}, range: null, payload: null };
        const execute = () => {
          ops.push({ ...ctx, eqs: { ...ctx.eqs }, range: ctx.range ? { ...ctx.range } : null });
          return Promise.resolve(handlers(ctx));
        };
        const builder = {
          select(cols) {
            if (!ctx.action) ctx.action = 'select';
            ctx.columns = cols;
            return builder;
          },
          insert(payload) {
            ctx.action = 'insert';
            ctx.payload = payload;
            return builder;
          },
          update(payload) {
            ctx.action = 'update';
            ctx.payload = payload;
            return builder;
          },
          upsert(payload) {
            ctx.action = 'upsert';
            ctx.payload = payload;
            return builder;
          },
          delete() {
            ctx.action = 'delete';
            return builder;
          },
          eq(col, val) {
            ctx.eqs[col] = val;
            return builder;
          },
          in(col, vals) {
            ctx.ins[col] = vals;
            return builder;
          },
          order() {
            return builder;
          },
          range(from, to) {
            ctx.range = { from, to };
            return builder;
          },
          maybeSingle: execute,
          single: execute,
          then(resolveFn, rejectFn) {
            return execute().then(resolveFn, rejectFn);
          },
        };
        return builder;
      },
    };
    return client;
  }

  // 1. updateAttemptResponse & tagAttemptResponseMistake must NOT query competitive_questions
  const hotPathClient = createMockClient((ctx) => {
    if (ctx.table === 'competitive_attempts' && ctx.action === 'select') {
      return { data: { id: 'att-1', user_id: 'user-1', status: 'IN_PROGRESS' }, error: null };
    }
    if (ctx.table === 'competitive_attempt_responses' && ctx.action === 'select') {
      return { data: sampleResponseRow, error: null };
    }
    if (ctx.table === 'competitive_attempt_responses' && ctx.action === 'update') {
      return { data: { ...sampleResponseRow, ...ctx.payload }, error: null };
    }
    throw new Error(`Unexpected query: ${ctx.table} ${ctx.action}`);
  });
  const hotPathRepo = new SupabaseCompetitiveRepository(hotPathClient);

  const updated = await hotPathRepo.updateAttemptResponse('att-1', 'user-1', {
    questionId: sampleQuestion.id,
    selectedOption: 'A',
    paletteState: 'ANSWERED',
    timeSpentMsDelta: 5000,
  });
  assert.equal(updated.selectedOption, 'A');
  assert.equal(
    hotPathClient.ops.some((op) => op.table === 'competitive_questions'),
    false,
    'updateAttemptResponse must not query competitive_questions',
  );
  const respSelectOp = hotPathClient.ops.find(
    (op) => op.table === 'competitive_attempt_responses' && op.action === 'select',
  );
  assert.equal(respSelectOp.eqs.attempt_id, 'att-1');
  assert.equal(respSelectOp.eqs.question_id, sampleQuestion.id);

  hotPathClient.ops.length = 0;
  const tagged = await hotPathRepo.tagAttemptResponseMistake('att-1', 'user-1', {
    questionId: sampleQuestion.id,
    mistakeTag: 'SILLY_MISTAKE',
    userNote: 'Rushed read',
  });
  assert.equal(tagged.mistakeTag, 'SILLY_MISTAKE');
  assert.equal(
    hotPathClient.ops.some((op) => op.table === 'competitive_questions'),
    false,
    'tagAttemptResponseMistake must not query competitive_questions',
  );

  // 2. submitAttempt writes responses BEFORE updating attempt with optimistic lock, and throws on lock miss
  let simulateRaceMiss = false;
  const submitClient = createMockClient((ctx) => {
    if (ctx.table === 'competitive_attempts' && ctx.action === 'select') {
      return { data: sampleAttemptRow, error: null };
    }
    if (ctx.table === 'competitive_attempt_responses' && ctx.action === 'select') {
      return { data: [{ ...sampleResponseRow, selected_option: sampleQuestion.correctOption }], error: null };
    }
    if (ctx.table === 'competitive_questions' && ctx.action === 'select') {
      return { data: [sampleQuestionRow], error: null };
    }
    if (ctx.table === 'competitive_attempt_responses' && ctx.action === 'upsert') {
      return { data: null, error: null };
    }
    if (ctx.table === 'competitive_attempts' && ctx.action === 'update') {
      return { data: simulateRaceMiss ? null : { id: 'att-1' }, error: null };
    }
    throw new Error(`Unexpected query: ${ctx.table} ${ctx.action}`);
  });
  const submitRepo = new SupabaseCompetitiveRepository(submitClient);

  const submitted = await submitRepo.submitAttempt('att-1', 'user-1');
  assert.equal(submitted.attempt.status, 'SUBMITTED');
  const writeOps = submitClient.ops.filter((op) => op.action === 'upsert' || op.action === 'update');
  assert.equal(writeOps.length, 2);
  assert.equal(writeOps[0].table, 'competitive_attempt_responses', 'Responses must be written first');
  assert.equal(writeOps[1].table, 'competitive_attempts', 'Attempt status update must happen second');
  assert.equal(writeOps[1].eqs.status, 'IN_PROGRESS', 'Attempt update must use optimistic lock');

  simulateRaceMiss = true;
  await assert.rejects(
    () => submitRepo.submitAttempt('att-1', 'user-1'),
    (err) => err instanceof AttemptError && err.code === 'ATTEMPT_ALREADY_SUBMITTED',
  );

  // 3. createAttempt cleans up orphaned competitive_attempts row if response insert fails
  let insertedAttemptId = null;
  const cleanupClient = createMockClient((ctx) => {
    if (ctx.table === 'competitive_questions' && ctx.action === 'select') {
      return { data: [sampleQuestionRow], error: null };
    }
    if (ctx.table === 'competitive_attempts' && ctx.action === 'insert') {
      insertedAttemptId = ctx.payload.id;
      return { data: null, error: null };
    }
    if (ctx.table === 'competitive_attempt_responses' && ctx.action === 'insert') {
      return { data: null, error: { message: 'simulated response insert failure' } };
    }
    if (ctx.table === 'competitive_attempts' && ctx.action === 'delete') {
      return { data: null, error: null };
    }
    throw new Error(`Unexpected query: ${ctx.table} ${ctx.action}`);
  });
  const cleanupRepo = new SupabaseCompetitiveRepository(cleanupClient);

  await assert.rejects(
    () =>
      cleanupRepo.createAttempt({
        userId: 'user-1',
        examId: 'ctet',
        mode: 'TOPICAL_PRACTICE',
        paperCode: sampleQuestion.paperCode,
        subjectIds: [sampleQuestion.subjectId],
        questionCount: 1,
      }),
    /simulated response insert failure/,
  );
  const deleteOp = cleanupClient.ops.find(
    (op) => op.table === 'competitive_attempts' && op.action === 'delete',
  );
  assert.ok(deleteOp, 'Failed createAttempt must delete the orphaned attempt row');
  assert.equal(deleteOp.eqs.id, insertedAttemptId);

  // 4. Paginated queries fetch >1,000 rows without PostgREST 1,000-row truncation
  const allQuestionRows = Array.from({ length: 1205 }, (_, idx) => ({
    ...sampleQuestionRow,
    id: `q-paginated-${idx + 1}`,
    question_number: idx + 1,
  }));
  const allAttemptRows = Array.from({ length: 1050 }, (_, idx) => ({
    id: `att-paginated-${idx + 1}`,
    status: idx % 2 === 0 ? 'SUBMITTED' : 'IN_PROGRESS',
  }));
  const paginationClient = createMockClient((ctx) => {
    const sliceByRange = (arr) =>
      ctx.range ? arr.slice(ctx.range.from, ctx.range.to + 1) : arr;
    if (ctx.table === 'competitive_questions' && ctx.action === 'select') {
      return { data: sliceByRange(allQuestionRows), error: null };
    }
    if (ctx.table === 'competitive_papers' && ctx.action === 'select') {
      return { data: [], error: null };
    }
    if (ctx.table === 'competitive_attempts' && ctx.action === 'select') {
      return { data: sliceByRange(allAttemptRows), error: null };
    }
    throw new Error(`Unexpected pagination query: ${ctx.table} ${ctx.action}`);
  });
  const paginationRepo = new SupabaseCompetitiveRepository(paginationClient);
  const fetchedQuestions = await paginationRepo.listQuestions({ examId: 'ctet' });
  assert.equal(fetchedQuestions.length, 1205, 'listQuestions must paginate past 1,000 rows');
  const qRanges = paginationClient.ops
    .filter((op) => op.table === 'competitive_questions')
    .map((op) => op.range);
  assert.deepEqual(qRanges, [
    { from: 0, to: 999 },
    { from: 1000, to: 1999 },
  ]);

  const overview = await paginationRepo.getOverviewStats('ctet');
  assert.equal(overview.totalQuestions, 1205);
  assert.equal(overview.totalAttempts, 1050);
  assert.equal(overview.submittedAttempts, 525);
});
