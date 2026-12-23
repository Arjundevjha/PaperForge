# PaperForge Multi-Region Isolation & India CTET Expansion — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Isolate Singapore GCE A-Level (`/sg/*`), India Competitive Exams starting with CTET (`/india/ctet/*`), and a unified Admin Console (`/dashboard`) inside `apps/web`, backed by an isolated `@paperforge/competitive` package and `competitive_*` Postgres tables, delivering an unslopped B2C CTET platform with topical practice, CBT simulation, 1-to-1 question analysis, and longitudinal progress tracking.

**Architecture:** Single Next.js 16 App Router deployment (`apps/web`) split into three isolated shells and route trees (`/sg/*`, `/india/*`, `/dashboard`). All Indian competitive exam domain logic, official CTET Paper 1 & Paper 2 taxonomies, scoring, 1-to-1 analysis aggregations, and local fallback storage live in a new workspace package `packages/competitive`, paired with isolated `competitive_*` Supabase tables (zero foreign keys to Singapore tables, strict `auth.uid()` RLS, localized `{ en, hi? }` JSONB content, and nullable `org_id` B2B hooks).

**Tech Stack:** Next.js 16.3.5 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 3, Zod 4, Drizzle ORM, Supabase Auth & PostgreSQL (migrations via Supabase CLI), KaTeX, Lucide icons, Node `tsx --test`, Fallow dead-code gate.

**Spec:** `docs/superpowers/specs/2026-12-23-india-ctet-expansion-design.md`

## Global Constraints

- Strict isolation: zero Singapore JC / SEAB / H2 A-Level branding, types, or DB foreign keys anywhere in `packages/competitive`, `competitive_*` tables, or `/india/*`.
- Account-required access (no guest sessions): every `/india/ctet/*` workflow requires an authenticated account (`CANDIDATE` or `ADMIN`); unauthenticated requests redirect to `/india/login`.
- Role boundaries enforced server-side (never trusting client-mutable `user_metadata.role`): `CANDIDATE` blocked from `/sg/*` and `/dashboard`; `TEACHER` blocked from `/dashboard`; `ADMIN` allowed everywhere.
- English-first, Hindi-ready schema: all MCQ stems, options, and explanations stored in localized JSONB `{ en: { stem, options, explanation }, hi?: { ... } }`.
- Future B2B hook: nullable `org_id` column on `competitive_papers`, `competitive_questions`, and `competitive_attempts`.
- Consumer-grade unslopped UI on `/india/*`: daylight paper-first palette, hairline rules, `tabular-nums` for timers/scores/palettes, max 1 primary + 1 secondary CTA per view, zero eyebrow kickers, zero neon card-soup, zero fake telemetry.
- Live Supabase migrations must be verified locally first and executed via the Supabase CLI (`npx supabase`).
- Quality gates after every milestone: `npm run test:fallow`, targeted `npx tsx --test`, `npx tsc --noEmit -p apps/web/tsconfig.json`, and Snyk code scan on new first-party code.

## Review Focus

1. **Double-submit & late-save race in CBT**: submitting an already-submitted attempt or sending an auto-save response patch after `SUBMITTED` must be rejected idempotently without mutating final score or `submitted_at` (pinned in Task 2 & Task 5 tests).
2. **Paper 2 stream leakage**: launching a Paper 2 `CBT_FULL` with `stream: 'math_sci_p2'` must never include `social_studies` questions (and vice versa), and launching Paper 2 without a valid stream must fail validation with 400 (pinned in Task 2 & Task 5 tests).
3. **Cross-user attempt / response IDOR**: a `CANDIDATE` attempting to read, patch, submit, or analyze another user's `attemptId` must receive `403`/`404` even when passing a valid attempt UUID (pinned in Task 5 tests).
4. **Role escalation via Supabase `user_metadata`**: a user whose `user_metadata.role` is tampered to `'ADMIN'` or `'TEACHER'` must still resolve to `'CANDIDATE'` unless authorized by the server-side `users` table / `ADMIN_DEFAULT_EMAIL` allowlist (pinned in Task 4 tests).
5. **Empty mistake-retry pool & zero-attempt progress**: clicking "Retry My Mistakes" or opening `/india/ctet/progress` for a brand-new candidate with 0 attempts or 0 incorrect answers must return a clean empty state (never `NaN%` accuracy, division by zero, or 500 error) (pinned in Task 2 & Task 5 tests).

---

### Task 1: `@paperforge/competitive` Core Package — Types, Validation, Official CTET Syllabus & Starter Seed Bank

**Files:**
- Create: `packages/competitive/package.json`
- Create: `packages/competitive/tsconfig.json`
- Create: `packages/competitive/src/types.ts`
- Create: `packages/competitive/src/validation.ts`
- Create: `packages/competitive/src/ctet-syllabus.ts`
- Create: `packages/competitive/src/seed-ctet.ts`
- Create: `packages/competitive/src/index.ts`
- Test: `packages/competitive/tests/competitive-core.test.mjs`

**Interfaces:**
- Consumes: `zod` (workspace dependency)
- Produces:
  - Types: `CompetitiveExamId`, `CtetPaperCode`, `CtetPaper2Stream`, `CompetitiveQuestionType`, `CompetitiveDifficulty`, `McqOptionKey`, `LocalizedQuestionContent`, `CompetitiveExam`, `CompetitivePaper`, `CompetitiveQuestion`, `AttemptMode`, `AttemptStatus`, `CbtPaletteState`, `MistakeTag`, `CompetitiveAttempt`, `CompetitiveAttemptResponse`, `CompetitiveSubjectDef`, `CompetitiveChapterDef`
  - Constants/Helpers: `CTET_EXAM_CONFIG`, `CTET_SYLLABUS`, `getCtetSubjectsForPaper(paperCode, stream?)`, `computeQuestionTextHash(stem)`, `buildCtetStarterSeed()`
  - Schemas: `CreateAttemptPayloadSchema`, `UpdateResponsePayloadSchema`, `TagMistakePayloadSchema`, `IngestPaperPackSchema`

- [ ] **Step 1: Scaffold `packages/competitive/package.json` and `packages/competitive/tsconfig.json`**

Configure `@paperforge/competitive` matching `packages/shared/package.json` (`main: "src/index.ts"`, `types: "src/index.ts"`, dependency `zod: "^4.6.5"`).

- [ ] **Step 2: Write the failing core unit tests in `packages/competitive/tests/competitive-core.test.mjs`**

```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CTET_EXAM_CONFIG,
  getCtetSubjectsForPaper,
  computeQuestionTextHash,
  buildCtetStarterSeed,
  IngestPaperPackSchema,
  CreateAttemptPayloadSchema,
} from '../src/index.ts';

test('CTET exam config defines +1 / 0 marking and 150-min duration', () => {
  assert.equal(CTET_EXAM_CONFIG.id, 'ctet');
  assert.equal(CTET_EXAM_CONFIG.region, 'IN');
  assert.equal(CTET_EXAM_CONFIG.defaultMarks, 1);
  assert.equal(CTET_EXAM_CONFIG.defaultNegativeMarks, 0);
  assert.equal(CTET_EXAM_CONFIG.durationMinutes, 150);
});

test('Paper 1 returns 5 subjects; Paper 2 filters by mandatory stream', () => {
  const p1 = getCtetSubjectsForPaper('PAPER_1');
  assert.deepEqual(p1.map((s) => s.id), ['cdp', 'lang1_en', 'lang2_en', 'math_p1', 'evs']);
  const p2MathSci = getCtetSubjectsForPaper('PAPER_2', 'math_sci_p2');
  assert.deepEqual(p2MathSci.map((s) => s.id), ['cdp', 'lang1_en', 'lang2_en', 'math_sci_p2']);
  const p2Social = getCtetSubjectsForPaper('PAPER_2', 'social_studies');
  assert.deepEqual(p2Social.map((s) => s.id), ['cdp', 'lang1_en', 'lang2_en', 'social_studies']);
});

test('Starter seed covers all Paper 1 and Paper 2 subjects and validates against IngestPaperPackSchema', () => {
  const seed = buildCtetStarterSeed();
  assert.ok(seed.papers.length >= 2);
  assert.ok(seed.questions.length >= 35);
  const subjectIds = new Set(seed.questions.map((q) => q.subjectId));
  for (const id of ['cdp', 'lang1_en', 'lang2_en', 'math_p1', 'evs', 'math_sci_p2', 'social_studies']) {
    assert.ok(subjectIds.has(id), `Missing starter questions for ${id}`);
  }
  for (const q of seed.questions) {
    assert.equal(q.content.en.options.length, 4);
    assert.ok(q.content.en.explanation.length > 10);
  }
  const parsed = IngestPaperPackSchema.safeParse({ examId: 'ctet', papers: seed.papers, questions: seed.questions });
  assert.equal(parsed.success, true);
});

test('computeQuestionTextHash normalizes whitespace and casing deterministically', () => {
  const a = computeQuestionTextHash('  According to Piaget,   conservation develops in? ');
  const b = computeQuestionTextHash('according to piaget, conservation develops in?');
  assert.equal(a, b);
  assert.equal(a.length, 64);
});

test('CreateAttemptPayloadSchema rejects Paper 2 CBT_FULL without stream', () => {
  const bad = CreateAttemptPayloadSchema.safeParse({
    examId: 'ctet',
    mode: 'CBT_FULL',
    paperCode: 'PAPER_2',
    paperId: 'ctet-sample-p2',
  });
  assert.equal(bad.success, false);
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx tsx --test packages/competitive/tests/competitive-core.test.mjs`
Expected: FAIL (module not found).

- [ ] **Step 4: Implement `types.ts`, `validation.ts`, `ctet-syllabus.ts`, `seed-ctet.ts`, and `index.ts` in `packages/competitive/src/`**

- `types.ts`: Define all domain interfaces matching Section 4.3 of the spec (English-first `content: { en: LocalizedBlock; hi?: LocalizedBlock }`, nullable `orgId`, 5-state `CbtPaletteState`, 6 `MistakeTag` values).
- `ctet-syllabus.ts`: Define `CTET_EXAM_CONFIG`, official CBSE chapters for Paper 1 (`cdp`, `lang1_en`, `lang2_en`, `math_p1`, `evs`) and Paper 2 (`cdp`, `lang1_en`, `lang2_en`, `math_sci_p2`, `social_studies`), and `getCtetSubjectsForPaper(paperCode, stream?)`.
- `validation.ts`: Define Zod schemas (`CreateAttemptPayloadSchema` with `.superRefine` enforcing `stream` for Paper 2 `CBT_FULL`, `UpdateResponsePayloadSchema`, `TagMistakePayloadSchema`, `IngestPaperPackSchema`) and `computeQuestionTextHash(stem)` using `node:crypto` SHA-256.
- `seed-ctet.ts`: Author realistic, original CTET-aligned starter questions (at least 5 per core subject across Paper 1 and Paper 2, >= 40 total) + 2 runnable sample mock papers (`ctet-sample-p1`, `ctet-sample-p2`) with rich explanations.
- `index.ts`: Barrel export.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx tsx --test packages/competitive/tests/competitive-core.test.mjs`
Expected: PASS (all 5 tests).

- [ ] **Step 6: Commit**

```bash
git add packages/competitive
git commit -m "feat(competitive): add core types, CTET syllabus, validation, and starter seed"
```

---

### Task 2: Competitive Engine — Attempt Generator, CBT Scoring, 1-to-1 Analysis & Progress Store

**Files:**
- Create: `packages/competitive/src/engine.ts`
- Create: `packages/competitive/src/analytics.ts`
- Create: `packages/competitive/src/store.ts`
- Modify: `packages/competitive/src/index.ts`
- Test: `packages/competitive/tests/competitive-engine.test.mjs`

**Interfaces:**
- Consumes: All types & `buildCtetStarterSeed` / `getCtetSubjectsForPaper` from Task 1
- Produces:
  - `selectQuestionsForAttempt(questions, payload)` → `CompetitiveQuestion[]`
  - `scoreAttempt(attempt, responses, questionMap)` → `{ score, maxScore, correctCount, incorrectCount, unattemptedCount, totalTimeMs, scoredResponses }`
  - `buildAttemptAnalysis(attempt, responses, questions)` → `AttemptAnalysisSummary` (overall stats, section breakdown, per-question 1-to-1 items with `isSlow: timeSpentMs > 60_000`, mistake tag counts, `analyzedCount`)
  - `buildCandidateProgress(attempts, responsesByAttempt, questions, opts?: { includeTopicalInTrend?: boolean })` → `CandidateProgressSummary` (score trend defaulting to CBT modes, subject/chapter mastery, mistake distribution, `mistakeQuestionIds`)
  - `CompetitiveRepository` interface + `LocalCompetitiveStore` (JSON-file or in-memory store pre-seeded with `buildCtetStarterSeed()`) + `getLocalCompetitiveStore()`

- [ ] **Step 1: Write the failing engine & analytics tests in `packages/competitive/tests/competitive-engine.test.mjs`**

Test cases covering:
1. Paper 2 `CBT_FULL` with `stream: 'math_sci_p2'` excludes all `social_studies` questions; `stream: 'social_studies'` excludes all `math_sci_p2` questions.
2. Submitting an attempt computes exact `+1 / 0` score, `correctCount`, `incorrectCount`, `unattemptedCount`, and `totalTimeMs`; calling `submitAttempt` a second time or patching a response after `SUBMITTED` throws/rejects with an explicit `ATTEMPT_ALREADY_SUBMITTED` error without mutating state.
3. `buildAttemptAnalysis` computes section-wise accuracy, flags questions with `timeSpentMs > 60_000` as `isSlow: true`, and tracks `analyzedCount` as `mistakeTag` is saved.
4. `buildCandidateProgress` returns safe zeros (`0` accuracy, empty arrays, no `NaN`) when a candidate has 0 attempts; defaults `scoreTrend` to CBT modes (`CBT_FULL` / `CBT_SECTIONAL`) unless `includeTopicalInTrend: true`; returns `mistakeQuestionIds` for "Retry My Mistakes".
5. `MISTAKE_RETRY` attempt with empty mistake pool returns an explicit `NO_MISTAKES_AVAILABLE` error rather than an empty attempt.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test packages/competitive/tests/competitive-engine.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement `engine.ts`, `analytics.ts`, `store.ts`, and re-export in `index.ts`**

- `engine.ts`: Implement `selectQuestionsForAttempt`, `scoreAttempt`, and `AttemptError` error codes (`ATTEMPT_ALREADY_SUBMITTED`, `NO_MISTAKES_AVAILABLE`, `NO_QUESTIONS_MATCHED`, `FORBIDDEN`).
- `analytics.ts`: Implement `buildAttemptAnalysis` and `buildCandidateProgress` with zero-division guards (`denominator === 0 ? 0 : Math.round(...)`).
- `store.ts`: Implement `CompetitiveRepository` interface and `LocalCompetitiveStore` (backed by `.paperforge-competitive-dev.json` in dev or in-memory in tests, initialized with `buildCtetStarterSeed()`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx tsx --test packages/competitive/tests/competitive-core.test.mjs packages/competitive/tests/competitive-engine.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/competitive
git commit -m "feat(competitive): add CBT engine, 1-to-1 analysis, progress aggregator, and local store"
```

---

### Task 3: Isolated `competitive_*` Database Schema, RLS Migration, Supabase Repository & CLI Ingestion

**Files:**
- Create: `packages/db/src/competitive-schema.ts`
- Modify: `packages/db/src/schema.ts` (re-export `competitive-schema.ts` without modifying any SG table)
- Create: `packages/db/supabase/migrations/20261223000000_create_competitive_exam_tables.sql`
- Create: `apps/web/src/lib/supabase/competitive-repo.ts`
- Create: `scripts/ingest_competitive_mcq.ts`
- Modify: `package.json` (add `"ingest:competitive": "tsx scripts/ingest_competitive_mcq.ts"` and `"@paperforge/competitive": "*"` to `apps/web/package.json`)
- Test: `tests/competitive_migration_and_ingest.test.mjs`

**Interfaces:**
- Consumes: `CompetitiveRepository`, `IngestPaperPackSchema`, `computeQuestionTextHash`, `buildCtetStarterSeed` from `@paperforge/competitive`; `getSupabaseAdmin` from `apps/web/src/lib/supabase/admin.ts`
- Produces:
  - Drizzle tables: `competitiveExamsTable`, `competitivePapersTable`, `competitiveQuestionsTable`, `competitiveAttemptsTable`, `competitiveAttemptResponsesTable`
  - `getCompetitiveRepo()` in `apps/web/src/lib/supabase/competitive-repo.ts` (returns Supabase-backed `CompetitiveRepository` when Supabase service role is configured, otherwise `LocalCompetitiveStore`)
  - CLI: `npm run ingest:competitive -- --file <path.json> [--dry-run] [--seed-starter]`

- [ ] **Step 1: Write the failing migration & ingestion tests in `tests/competitive_migration_and_ingest.test.mjs`**

Assert:
1. Migration SQL creates all 5 `competitive_*` tables, enables RLS on all 5, contains zero references/FKs to SG tables (`sources`, `questions`, `answers`, `worksheets`), includes nullable `org_id` on papers/questions/attempts, and restricts `competitive_attempts` / `competitive_attempt_responses` policies to `user_id = auth.uid()::text`.
2. Ingestion helper (`ingestCompetitivePack`) validates JSON packs, deduplicates repeated questions by `textHash`, and rejects malformed packs with structured errors.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test tests/competitive_migration_and_ingest.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement Drizzle schema, SQL migration, Supabase repo, and ingestion CLI**

- `packages/db/src/competitive-schema.ts`: Drizzle `pgTable` definitions matching Section 4.3 exactly.
- `packages/db/supabase/migrations/20261223000000_create_competitive_exam_tables.sql`: Idempotent `CREATE TABLE IF NOT EXISTS`, indexes (`idx_comp_questions_exam_paper_subj`, `idx_comp_questions_text_hash`, `idx_comp_attempts_user_exam`, `idx_comp_responses_attempt`), `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`, and strict `SELECT`/`INSERT`/`UPDATE` policies (`user_id = auth.uid()::text` + published read for catalog tables).
- `apps/web/src/lib/supabase/competitive-repo.ts`: Implements `CompetitiveRepository` against Supabase PostgREST (`getSupabaseAdmin()`) with fallback to `getLocalCompetitiveStore()`.
- `scripts/ingest_competitive_mcq.ts`: Export `ingestCompetitivePack(pack, repo)` + CLI entrypoint supporting `--file <json>`, `--seed-starter`, and `--dry-run`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx tsx --test tests/competitive_migration_and_ingest.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/db apps/web/src/lib/supabase/competitive-repo.ts apps/web/package.json package.json scripts/ingest_competitive_mcq.ts tests/competitive_migration_and_ingest.test.mjs
git commit -m "feat(db): add isolated competitive_* schema, RLS migration, repo, and MCQ ingestion CLI"
```

---

### Task 4: Auth Role Expansion (`CANDIDATE`), Server-Side Role Guard, Middleware Routing & Dedicated `/india/login`

**Files:**
- Modify: `packages/shared/src/types.ts` (extend `UserRole` to `'ADMIN' | 'TEACHER' | 'CANDIDATE'`)
- Create: `apps/web/src/lib/auth/server-role.ts`
- Modify: `apps/web/src/lib/supabase/middleware.ts`
- Modify: `apps/web/src/components/auth/AuthProvider.tsx`
- Create: `apps/web/src/app/india/login/page.tsx`
- Modify: `apps/web/src/app/page.tsx` (role-aware redirect / clean PaperForge region portal)
- Test: `tests/auth_isolation.test.mjs`

**Interfaces:**
- Consumes: `ALLOWED_ADMIN_EMAIL`, `UserRole` from `@paperforge/shared`; `createServerSupabaseClient` / `getSupabaseAdmin`
- Produces:
  - `resolveTrustedRole(email, dbRole, metadataRole?)` → `UserRole` (pure, testable: `ADMIN` iff email matches `ADMIN_DEFAULT_EMAIL`; `TEACHER` iff `dbRole === 'TEACHER'`; otherwise `'CANDIDATE'` — ignores tampered `metadataRole` for escalation)
  - `canAccessRoute(role, pathname)` → `{ allowed: boolean; redirectTo?: string }`
  - `getAuthenticatedSession(request?)` → `{ userId: string; email: string; name: string; role: UserRole } | null`
  - Daylight-themed `/india/login` page (email/password + sign-up creating `CANDIDATE`, zero SG branding, dev-mode `CANDIDATE` quick-login in `NODE_ENV=development`)

- [ ] **Step 1: Write the failing auth isolation tests in `tests/auth_isolation.test.mjs`**

Test cases:
1. `resolveTrustedRole('candidate@example.com', 'CANDIDATE', 'ADMIN')` returns `'CANDIDATE'` (blocks `user_metadata` escalation).
2. `resolveTrustedRole('candidate@example.com', null, 'TEACHER')` returns `'CANDIDATE'` (never grants `TEACHER` from client metadata alone).
3. `resolveTrustedRole('arjundevjha111@gmail.com', null, 'CANDIDATE')` returns `'ADMIN'`.
4. `canAccessRoute('CANDIDATE', '/sg')` → `{ allowed: false, redirectTo: '/india/ctet' }`; `canAccessRoute('CANDIDATE', '/dashboard')` → `{ allowed: false, redirectTo: '/india/ctet' }`; `canAccessRoute('CANDIDATE', '/india/ctet')` → `{ allowed: true }`.
5. `canAccessRoute('TEACHER', '/dashboard')` → `{ allowed: false, redirectTo: '/sg' }`; `canAccessRoute('TEACHER', '/sg')` → `{ allowed: true }`.
6. `canAccessRoute('ADMIN', '/dashboard')`, `'/sg'`, `'/india/ctet'` → all `{ allowed: true }`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test tests/auth_isolation.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement `server-role.ts`, update `types.ts`, `middleware.ts`, `AuthProvider.tsx`, `/india/login/page.tsx`, and root `page.tsx`**

- `middleware.ts`: Allow `/india/login` as an auth route; redirect unauthenticated `/india/*` visitors to `/india/login?redirectTo=...` and unauthenticated `/sg/*` or `/dashboard` visitors to `/login?redirectTo=...`; enforce `canAccessRoute(role, pathname)` for authenticated users (and dev cookie `ADMIN` | `TEACHER` | `CANDIDATE`).
- `apps/web/src/app/india/login/page.tsx`: Crisp, daylight paper-first login/sign-up form for PaperForge India (CTET). Zero SG A-Level copy or dark neon styling. On sign-up, writes `CANDIDATE` profile and redirects to `/india/ctet`.
- `apps/web/src/app/page.tsx`: Redirects authenticated `CANDIDATE` → `/india/ctet`, `TEACHER` → `/sg`, `ADMIN` → `/dashboard`, or renders a minimal region chooser if landing unauthenticated.

- [ ] **Step 4: Run tests & typecheck**

Run: `npx tsx --test tests/auth_isolation.test.mjs && npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: PASS, 0 TS errors.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/types.ts apps/web/src/lib/auth apps/web/src/lib/supabase/middleware.ts apps/web/src/components/auth/AuthProvider.tsx apps/web/src/app/india/login apps/web/src/app/page.tsx tests/auth_isolation.test.mjs
git commit -m "feat(auth): add CANDIDATE role, server-side role guard, and dedicated /india/login"
```

---

### Task 5: Three-Surface Route Split (`/sg/*`, Unified `/dashboard`) & `/api/competitive/*` REST Endpoints

**Files:**
- Create: `apps/web/src/app/sg/page.tsx` (SG Teacher Resource Hub)
- Create: `apps/web/src/app/sg/dashboard/page.tsx` (relocated existing SG `DashboardOverview`)
- Create: `apps/web/src/app/sg/{questions,syllabus,analytics,review,sources}/page.tsx` (mount existing SG views under `/sg/*`)
- Modify: `apps/web/src/components/layout/AppShell.tsx` (point SG nav links to `/sg/*`)
- Modify: `apps/web/src/app/{questions,syllabus,analytics,review,sources}/page.tsx` (clean redirects to `/sg/*`)
- Modify: `apps/web/src/app/dashboard/page.tsx` (unified neutral cross-region Admin Console showing SG + India metrics)
- Create: `apps/web/src/app/api/admin/overview/route.ts`
- Create: `apps/web/src/app/api/competitive/exams/route.ts`
- Create: `apps/web/src/app/api/competitive/questions/route.ts`
- Create: `apps/web/src/app/api/competitive/attempts/route.ts`
- Create: `apps/web/src/app/api/competitive/attempts/[id]/route.ts`
- Create: `apps/web/src/app/api/competitive/attempts/[id]/submit/route.ts`
- Create: `apps/web/src/app/api/competitive/attempts/[id]/responses/[questionId]/route.ts`
- Create: `apps/web/src/app/api/competitive/progress/route.ts`
- Test: `tests/competitive_api.test.mjs`

**Interfaces:**
- Consumes: `getAuthenticatedSession` (Task 4), `getCompetitiveRepo` (Task 3), `selectQuestionsForAttempt`, `scoreAttempt`, `buildAttemptAnalysis`, `buildCandidateProgress` (Task 2)
- Produces:
  - `GET /api/admin/overview` (ADMIN only → `{ sg: {...}, india: {...} }`)
  - `GET /api/competitive/exams` → CTET config, syllabus, and published papers
  - `GET /api/competitive/questions?examId=ctet&paperCode=...&subjectId=...&chapterId=...&difficulty=...`
  - `GET /api/competitive/attempts` & `POST /api/competitive/attempts` (creates CBT / Topical / Mistake Retry attempt for authenticated user)
  - `GET /api/competitive/attempts/[id]` (returns attempt + questions + responses; includes full 1-to-1 analysis when `SUBMITTED`, hides `correctOption` & `explanation` during `IN_PROGRESS` CBT!)
  - `PATCH /api/competitive/attempts/[id]/responses/[questionId]` (updates selected option / palette state / `timeSpentMs` while `IN_PROGRESS`, OR saves `mistakeTag` + `userNote` after `SUBMITTED`)
  - `POST /api/competitive/attempts/[id]/submit` (idempotency-guarded CBT scoring & submission)
  - `GET /api/competitive/progress?examId=ctet&includeTopical=false`

- [ ] **Step 1: Write the failing API contract & IDOR security tests in `tests/competitive_api.test.mjs`**

Test via route handlers directly (using mocked session context / dev store):
1. Unauthenticated call to `POST /api/competitive/attempts` returns `401`.
2. Creating a Paper 2 `CBT_FULL` without `stream` returns `400`; with `stream: 'math_sci_p2'` returns `201` with only `cdp`/`lang1_en`/`lang2_en`/`math_sci_p2` questions.
3. `GET /api/competitive/attempts/[id]` while `IN_PROGRESS` strips `correctOption` and `explanation` (prevents answer leakage during CBT); once submitted, returns full 1-to-1 analysis.
4. Another candidate (`user-B`) calling `GET`/`PATCH`/`POST submit` on `user-A`'s attempt returns `403`.
5. Double-submitting an attempt returns `409` (`ATTEMPT_ALREADY_SUBMITTED`); patching `selectedOption` after submit returns `409`, while patching `mistakeTag` and `userNote` after submit succeeds (`200`).
6. `GET /api/competitive/progress` for a brand-new user returns valid zeroed JSON (`accuracy: 0`, `attempts: []`, `mistakeQuestionIds: []`).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test tests/competitive_api.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement `/sg/*` route split, unified `/dashboard`, and all `/api/competitive/*` + `/api/admin/overview` routes**

Ensure `GET /api/competitive/attempts/[id]` strips `correctOption` & `explanation` for `CBT_FULL` / `CBT_SECTIONAL` while `IN_PROGRESS` (for `TOPICAL_PRACTICE` instant-feedback mode, returning correctness on answered questions is allowed).

- [ ] **Step 4: Run tests & typecheck**

Run: `npx tsx --test tests/competitive_api.test.mjs && npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: PASS, 0 TS errors.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app apps/web/src/components/layout/AppShell.tsx tests/competitive_api.test.mjs
git commit -m "feat(web): split /sg, /dashboard admin console, and add /api/competitive endpoints"
```

---

### Task 6: Unslopped `IndiaShell`, `/india` Directory, `/india/ctet` Candidate Hub & `/india/ctet/practice` Topical Workspace

**Files:**
- Create: `apps/web/src/components/india/IndiaShell.tsx`
- Create: `apps/web/src/components/india/CtetHub.tsx`
- Create: `apps/web/src/components/india/TopicalPractice.tsx`
- Create: `apps/web/src/app/india/page.tsx`
- Create: `apps/web/src/app/india/ctet/page.tsx`
- Create: `apps/web/src/app/india/ctet/practice/page.tsx`

**Interfaces:**
- Consumes: `GET /api/competitive/exams`, `GET /api/competitive/progress`, `POST /api/competitive/attempts`, `PATCH /api/competitive/attempts/[id]/responses/[questionId]`
- Produces: Consumer-grade daylight UI for Indian exams (zero SG branding, zero eyebrow kickers, hairline borders, `tabular-nums`, Paper 1 / Paper 2 switcher, Paper 2 stream selector, Full Paper CBT launcher, Topical Practice with instant-feedback drill OR timed topical CBT launcher).

- [ ] **Step 1: Implement `IndiaShell.tsx` and `/india/page.tsx`**

Clean top navigation (`CTET Hub`, `Topical Practice`, `Progress`, account menu with Sign Out; plus an `Admin Dashboard` link visible strictly when `isAdmin`). Daylight palette (`bg-[#fafaf8]` surface, `#ffffff` reading cards, `#111827` primary ink, `#4b5563` secondary ink, hairline `#e5e7eb` borders, restrained `#1d4ed8` primary CTA).

- [ ] **Step 2: Implement `CtetHub.tsx` and `/india/ctet/page.tsx`**

- Clean Paper 1 (Classes I–V) vs. Paper 2 (Classes VI–VIII) segmented control; Paper 2 shows explicit `Math & Science` vs. `Social Studies` stream selector.
- Primary CTA: **Start Full Paper CBT** (picks a published mock paper and routes to `/india/ctet/cbt/[attemptId]`); Secondary CTA: **Topical Practice** (`/india/ctet/practice`).
- Concise tabular summary of available mock papers, recent attempts (with direct `Resume CBT` or `1-to-1 Analysis` links), and top mistake pattern summary.

- [ ] **Step 3: Implement `TopicalPractice.tsx` and `/india/ctet/practice/page.tsx`**

- Filter by Paper 1/2, Subject, Chapter, Difficulty (`All` / `Easy` / `Medium` / `Hard`), and Mode (`Instant Feedback` vs `Timed Topical CBT`).
- In Instant Feedback mode: creates a `TOPICAL_PRACTICE` attempt, lets the candidate answer question-by-question with immediate correctness + explanation + quick mistake tag, and finishes into `/india/ctet/analysis/[attemptId]`.
- In Timed Topical CBT mode: creates a `CBT_SECTIONAL` attempt and routes to `/india/ctet/cbt/[attemptId]`.

- [ ] **Step 4: Verify TypeScript & Next.js build**

Run: `npx tsc --noEmit -p apps/web/tsconfig.json && npm run build --workspace=@paperforge/web`
Expected: Clean build, 0 errors.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/india apps/web/src/app/india
git commit -m "feat(india): build unslopped IndiaShell, CTET hub, and topical practice workspace"
```

---

### Task 7: Authentic CBT Simulator (`/india/ctet/cbt/[attemptId]`)

**Files:**
- Create: `apps/web/src/components/india/CbtSimulator.tsx`
- Create: `apps/web/src/app/india/ctet/cbt/[attemptId]/page.tsx`

**Interfaces:**
- Consumes: `GET /api/competitive/attempts/[id]`, `PATCH /api/competitive/attempts/[id]/responses/[questionId]`, `POST /api/competitive/attempts/[id]/submit`
- Produces: Distraction-free full-viewport CBSE/NTA CBT exam interface with live countdown timer, section tabs, 5-state NTA palette, silent per-question `timeSpentMs` + `visitCount` tracking, debounced auto-save, and submit confirmation modal redirecting to `/india/ctet/analysis/[attemptId]`.

- [ ] **Step 1: Implement `CbtSimulator.tsx` and `/india/ctet/cbt/[attemptId]/page.tsx`**

Key mechanics:
- Full-viewport distraction-free layout (no `IndiaShell` sidebar).
- Header bar: Exam/Paper title, section-aware progress, live `HH:MM:SS` countdown timer (`tabular-nums`, amber `< 10m`, auto-submits cleanly at `00:00`), language badge (`English`), and **Submit Test** button.
- Section tabs (CDP, Language I, Language II, Mathematics, EVS / Stream) showing `answered / total` per section.
- Main question pane: `Q.N`, `+1 / 0` marking pill, stem (supporting math rendering via KaTeX when LaTeX delimiters are present), 4 accessible radio-style option rows (`A`–`D`), bottom action bar: **Clear Response**, **Mark for Review & Next**, **Save & Next**.
- Right Question Palette (collapsible drawer on mobile): 5-state NTA color legend (`Not Visited`, `Not Answered`, `Answered`, `Marked for Review`, `Answered & Marked`) + live counts + numbered question grid.
- Per-question active timer: tracks elapsed ms while question is active (pauses when `document.visibilityState === 'hidden'`), flushes delta to `PATCH .../responses/[questionId]` on navigation/answer change and before submit.
- Confirmation modal summarizing Answered / Not Answered / Marked for Review counts before final submit → redirects to `/india/ctet/analysis/[attemptId]`.

- [ ] **Step 2: Verify TypeScript & Next.js build**

Run: `npx tsc --noEmit -p apps/web/tsconfig.json && npm run build --workspace=@paperforge/web`
Expected: Clean build, 0 errors.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/india/CbtSimulator.tsx apps/web/src/app/india/ctet/cbt
git commit -m "feat(india): build authentic CBSE/NTA CTET CBT simulator"
```

---

### Task 8: 1-to-1 Question Analysis (`/india/ctet/analysis/[attemptId]`) & Progress Tracker (`/india/ctet/progress`)

**Files:**
- Create: `apps/web/src/components/india/QuestionAnalysis.tsx`
- Create: `apps/web/src/app/india/ctet/analysis/[attemptId]/page.tsx`
- Create: `apps/web/src/components/india/ProgressDashboard.tsx`
- Create: `apps/web/src/app/india/ctet/progress/page.tsx`

**Interfaces:**
- Consumes: `GET /api/competitive/attempts/[id]`, `PATCH /api/competitive/attempts/[id]/responses/[questionId]`, `GET /api/competitive/progress`, `POST /api/competitive/attempts` (`mode: 'MISTAKE_RETRY'`)
- Produces: eSaral-inspired 1-to-1 question analysis inspector + longitudinal progress tracker with one-click "Retry My Mistakes".

- [ ] **Step 1: Implement `QuestionAnalysis.tsx` and `/india/ctet/analysis/[attemptId]/page.tsx`**

- Top summary strip: Score / Max Marks, Accuracy %, Attempted / Unattempted, Total Time, and analyzed progress (`X / N analyzed`).
- Section-wise tabular breakdown (Section, Attempted, Correct, Incorrect, Accuracy, Avg Time/Q).
- Filter bar: `All`, `Incorrect`, `Unattempted`, `Correct`, `Marked for Review`, `Slow (>60s)`, and Mistake Tag filter.
- 1-to-1 Inspector split view:
  - Left rail: compact question number list with Correct/Incorrect/Unattempted status + dot showing if reviewed/tagged.
  - Right focused card: Question stem, all 4 options clearly highlighting **Your Choice** vs **Correct Answer**, detailed **Explanation**, **Time Spent** vs 60s CTET benchmark badge, **1-click Mistake / Outcome Tagging Strip** (`Concept Gap`, `Silly Mistake`, `Misread Question`, `Time Pressure` for wrong/skipped; `Sure Shot`, `Guessed Right` for correct), **Personal Note** input with instant save feedback, and Previous / Next Question navigation.

- [ ] **Step 2: Implement `ProgressDashboard.tsx` and `/india/ctet/progress/page.tsx`**

- Header with Paper 1 / Paper 2 filter and primary CTA **Retry My Mistakes** (disabled with clear copy when 0 mistakes exist; otherwise creates `MISTAKE_RETRY` attempt and routes into practice/CBT).
- Score & Accuracy Trend (defaults to CBT mocks with a toggle to include topical drills), rendered cleanly with tabular history + lightweight SVG trend line (no heavy bloated chart libs).
- Subject & Chapter Mastery table highlighting weak chapters (`< 60%` accuracy) with a direct "Practice Chapter" action link.
- Mistake Pattern Breakdown bar/table aggregating the candidate's 1-to-1 tags across all attempts.

- [ ] **Step 3: Verify TypeScript & Next.js build**

Run: `npx tsc --noEmit -p apps/web/tsconfig.json && npm run build --workspace=@paperforge/web`
Expected: Clean build, 0 errors.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/india/QuestionAnalysis.tsx apps/web/src/components/india/ProgressDashboard.tsx apps/web/src/app/india/ctet/analysis apps/web/src/app/india/ctet/progress
git commit -m "feat(india): add 1-to-1 question analysis and candidate progress tracker"
```

---

### Task 9: Full Verification, Visual De-Slop Audit, Security Scan & Supabase CLI Migration

**Files:**
- Modify: `handoff.md` (document new architecture & verification results)

- [ ] **Step 1: Run full automated test suite, Fallow dead-code check, TypeScript check, and production build**

Run:
```bash
npm run test:fallow && npx tsx --test packages/competitive/tests/**/*.test.mjs tests/competitive_*.test.mjs tests/auth_isolation.test.mjs && npx tsc --noEmit -p apps/web/tsconfig.json && npm run build --workspace=@paperforge/web
```
Expected: 0 dead-code issues, all competitive & auth tests PASS, 0 TS errors, clean production build.

- [ ] **Step 2: Run Snyk Code scan on newly introduced first-party code**

Run `Snyk__snyk_code_scan` against `packages/competitive` and `apps/web/src` (fix any new issues and rescan until 0 new issues).

- [ ] **Step 3: Live browser verification & visual de-slop check**

Start dev server, inspect `/india/login`, `/india/ctet`, `/india/ctet/practice`, `/india/ctet/cbt/[id]`, `/india/ctet/analysis/[id]`, `/india/ctet/progress`, `/dashboard`, and `/sg` on desktop + mobile viewports to confirm zero SG leakage in India, zero broken flows, and consumer-grade visual polish.

- [ ] **Step 4: Execute tested migration via Supabase CLI & seed starter CTET bank**

Verify Supabase CLI link (`npx supabase migration list`), apply `20261223000000_create_competitive_exam_tables.sql` via `npx supabase db push`, and run `npm run ingest:competitive -- --seed-starter` to populate the starter CTET bank in Supabase.

- [ ] **Step 5: Update `graphify` (`graphify update .`) and `handoff.md`, then commit**

```bash
git add handoff.md
git commit -m "docs: update handoff with India CTET expansion and verification evidence"
```
