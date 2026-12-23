import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const MIGRATION_PATH = resolve(
  process.cwd(),
  'packages/db/supabase/migrations/20261223000000_create_competitive_exam_tables.sql',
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
