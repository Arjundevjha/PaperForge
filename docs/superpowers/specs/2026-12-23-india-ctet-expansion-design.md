# PaperForge — Multi-Region Isolation & India CTET Expansion Design

**Date:** 2026-12-23  
**Status:** Approved (Ready for Implementation Plan)  
**Project Order:**  
1. **Project 1 (This Design):** Three-surface isolation (`/sg`, `/india`, `/dashboard`) + India **CTET** B2C Platform (built unslopped from day one).  
2. **Project 2 (Follow-on):** Full UI unslop pass on the existing Singapore GCE A-Level workspace (`/sg`).

---

## 1. Intent & Why

PaperForge currently operates as a single-curriculum Singapore GCE A-Level question bank and printable worksheet foundry for JC teachers. The goal is to expand PaperForge into the Indian competitive exam market to build a monetizable B2C test-prep product, starting with **CTET (Central Teacher Eligibility Test — CBSE)**, while keeping Singapore GCE A-Level and Indian competitive exams strictly isolated in UX, routes, code, and database tables.

Candidates preparing for CTET need more than a static question bank:
- **Flexible practice**: full-length past/mock papers or targeted topical drills by Paper, Subject, and Chapter.
- **Authentic CBT simulation**: a Computer-Based Test interface matching real CBSE/NTA exam mechanics (timer, section tabs, question status palette).
- **1-to-1 Question Analysis & Self-Progress Tracking** (inspired by eSaral): post-test question-by-question inspection showing your answer vs. the correct answer, exact time spent per question, self-tagged mistake reasons (conceptual gap, silly mistake, time pressure, etc.), and longitudinal progress tracking across attempts so candidates can systematically fix recurring errors.

While V1 targets **B2C candidates**, the data model must stay cleanly decoupled (with optional organization/batch hooks) so PaperForge can later expand into **B2B coaching centers** (custom tests, student batches, cohort analytics) and additional Indian exams (JEE, NEET, CUET, etc.) without a rewrite.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Strict Region & Exam Isolation**:
   - `/sg/*` — Singapore GCE A-Level Teacher Foundry (isolated shell, isolated tables, zero India clutter).
   - `/india/*` — India Competitive Exams Portal, starting with `/india/ctet/*` (isolated consumer shell, isolated tables, zero Singapore JC/SEAB chrome).
   - `/dashboard` — Unified PaperForge Admin Console (Admin-only) that observes both Singapore and India inventory, ingestion, review queues, and candidate activity in one place.
2. **Complete CTET B2C Core Loop**:
   - Paper 1 (Classes I–V) and Paper 2 (Classes VI–VIII) syllabus & subject coverage.
   - Topical practice mode + Full-paper / sectional **CBT simulator**.
   - **1-to-1 Question Analysis** with per-question timing, explanation, mistake tagging, personal notes, and mistake-based retry drills.
   - **Progress Dashboard** tracking score trends, subject/chapter accuracy, and mistake distribution over time.
3. **English-First, Hindi-Ready Data Model**:
   - V1 ships in English, with localized JSONB question/option/explanation fields (`{ en: ..., hi?: ... }`) so Hindi and bilingual toggle mode drop in later with zero schema migration.
4. **Ingestion-Ready Without Existing PDFs**:
   - Structured MCQ schema (text + 4 options + correct key + explanation + optional diagram URL) with a validated CLI ingestion pipeline (`JSON`/`CSV` now, extensible to CBSE PDF parsers when PDFs are sourced) plus a realistic starter seed bank spanning CTET Paper 1 & Paper 2 subjects so the entire platform is immediately usable end-to-end.
5. **Consumer-Grade Unslopped UI (CTET First)**:
   - `/india/ctet/*` is built cleanly from day one: daylight paper-first reading aesthetic built for long MCQ/CBT sessions, crisp typographic hierarchy, hairline rules, `tabular-nums`, zero AI-slop card-soup, zero eyebrow kickers, zero fake telemetry.

### Non-Goals (V1)
- Payment gateway / subscription checkout (Razorpay/Stripe will layer onto `CANDIDATE` accounts in Phase 2 once the core product is live).
- Full B2B coaching center portal, teacher seat management, or white-label domains (only nullable `org_id` columns are reserved in V1).
- Authoring Hindi translations in V1 (schema supports it; UI toggle activates once Hindi content is populated).
- Scraping third-party websites or pirating copyrighted coaching materials.
- Modifying, migrating, or risking the live 1,390-question Singapore GCE A-Level tables (`sources`, `questions`, `answers`, `worksheets`).
- Unslopping the existing Singapore GCE A-Level UI (explicitly deferred to Project 2, right after CTET ships cleanly).

### Anti-Goals (Failure Even If Technically Working)
- Any Singapore JC, SEAB, or H2 A-Level terminology or chrome appearing anywhere inside `/india/*`.
- Mixing MCQs, CBT attempt state, or mistake tags into the Singapore `questions`/`answers` tables.
- Forcing B2C CTET candidates through a Singapore teacher-only login wall or admin dashboard.
- Shipping a generic dark-neon AI template UI with cluttered cards, decorative gradients, or non-functional buttons.

---

## 3. Architectural Approaches Considered

| Approach | Summary | Trade-offs | Decision |
| :--- | :--- | :--- | :--- |
| **A. Single Next.js App (`apps/web`) with 3 Isolated Route Trees + Dedicated `packages/competitive` & Isolated DB Tables** | Keep one Vercel deployment (`apps/web`), split into `/sg/*`, `/india/*`, and unified admin `/dashboard` using Next.js route groups & separate shells; put Indian exam domain logic in `packages/competitive` and dedicated `competitive_*` Postgres tables. | One deployment, one Supabase project, zero risk to live SG tables, easy future subdomain routing (`ctet.paperforge.in` → `/india/ctet`) via middleware. Shared deployment lifecycle. | **Picked (with explicit 3-surface split: `sg`, `india`, `dashboard`)** |
| **B. Separate Next.js Apps (`apps/sg`, `apps/india`, `apps/dashboard`)** | Three standalone Next.js apps in the monorepo, each with its own Vercel project and domain. | Maximum deployment isolation, but 3× Vercel projects, 3× env configs, duplicated Next.js/Tailwind/Supabase client setup, slower solo iteration. | Not picked for V1 (clean route-group + package boundaries let us split into separate apps later if needed). |
| **C. Unified `exam_id` Column on Existing SG Tables** | Add `exam_id` to `sources`, `questions`, `answers` and branch UI/logic. | Forces structured multi-part PDF crops and bilingual-ready 4-option MCQs + CBT timing/mistake logs into the same schema. Creates nullable-column soup and risks SG regressions. | Rejected. |

---

## 4. Constraints & System Boundaries

### 4.1 Route & Shell Isolation (Inside `apps/web`)
- **Root (`/`)**: Clean, minimal PaperForge portal chooser (or role-aware redirect: `CANDIDATE` → `/india/ctet`, `TEACHER` → `/sg`, `ADMIN` → `/dashboard`, unauthenticated visitor sees a crisp entry chooser for **Singapore GCE A-Level** vs **India Competitive Exams (CTET)**).
- **Singapore GCE A-Level (`/sg/*`)**:
  - Canonical routes: `/sg` (Teacher Resource Hub), `/sg/dashboard` (relocated existing Singapore GCE A-Level `DashboardOverview` telemetry — *architect call*), `/sg/questions`, `/sg/syllabus`, `/sg/analytics`, `/sg/review`, `/sg/sources`.
  - Existing legacy top-level routes (`/questions`, `/syllabus`, `/analytics`, `/review`, `/sources`) redirect cleanly to `/sg/*` so existing bookmarks and tests don't break.
  - Uses existing `AppShell` and Singapore tables exclusively.
- **India Competitive Exams (`/india/*`, starting with `/india/ctet/*`)**:
  - Dedicated `IndiaShell` layout (completely separate from `AppShell`, zero shared SG components).
  - Routes:
    - `/india` → India Exams Hub (currently features CTET; structured as an exam directory for future JEE/NEET/CUET).
    - `/india/ctet` → CTET Candidate Hub (Paper 1 / Paper 2 switcher, quick launch Full Paper CBT, Topical Practice, recent attempts, personal accuracy & mistake summary).
    - `/india/ctet/practice` → Topical Practice workspace (filter by Paper 1/2, Subject, Chapter, Difficulty, Attempt Status; instant-feedback drill or timed topical CBT).
    - `/india/ctet/cbt/[attemptId]` → Full-screen CBT Simulator (distraction-free, no sidebar).
    - `/india/ctet/analysis/[attemptId]` → 1-to-1 Question Analysis workspace.
    - `/india/ctet/progress` → Candidate Progress & Mistake Analytics + "Retry My Mistakes" launcher.
- **Unified Admin Dashboard (`/dashboard`)**:
  - Admin-only (`role === 'ADMIN'`), rendered in its own neutral cross-region admin shell (*architect call*, separate from both `AppShell` and `IndiaShell`).
  - Displays a unified cross-region overview:
    - **Singapore GCE A-Level** summary (sources, questions, worksheets, pending review/mismatch queue) with direct links to `/sg` and `/sg/dashboard`.
    - **India Competitive Exams (CTET)** summary (papers, MCQ bank counts by Paper 1/2 & subject, candidate attempts, question quality flags) with direct link to `/india/ctet`.
  - Reads from both SG store and `packages/competitive` store via dedicated APIs — never couples their schemas.

### 4.2 Auth & Role Isolation
- Extend `UserRole` in `packages/shared/src/types.ts` to `'ADMIN' | 'TEACHER' | 'CANDIDATE'`.
- **Dedicated India Auth (`/india/login`)**:
  - Daylight-themed candidate sign-in/sign-up page with zero Singapore A-Level branding.
  - Supports email + password (and Google OAuth when configured in Supabase) and always creates accounts with role `CANDIDATE`.
  - Existing `/login` remains for Singapore `TEACHER` and `ADMIN` sign-in.
  - Server-side role verification checks the `users` table / `ADMIN_DEFAULT_EMAIL` allowlist rather than trusting client-mutable `user_metadata.role` so a `CANDIDATE` cannot self-escalate to `TEACHER` or `ADMIN`.
- **Account-Required Access (No Guest Sessions)**:
  - All CTET practice, CBT attempts, 1-to-1 question analysis, and progress tracking require an authenticated account (`CANDIDATE` or `ADMIN`).
  - Unauthenticated visitors hitting `/india/ctet/*` are redirected to `/india/login` (with a clean public `/india` landing overview if desired, or straight to `/india/login` when starting any practice/CBT).
  - Because every user has a real `auth.uid()`, all `competitive_attempts` and `competitive_attempt_responses` rows are strictly owned by `user_id = auth.uid()` with no guest cookies or claim flows needed.
  - Dev-mode role switcher cookie (`paperforge_dev_role`) supports `ADMIN`, `TEACHER`, and `CANDIDATE` so all 3 surfaces are testable locally without Supabase credentials.
- **Strict Role Boundaries**:
  - `CANDIDATE` cannot access `/sg/*` or `/dashboard`.
  - `TEACHER` accesses `/sg/*` (not `/dashboard`).
  - `ADMIN` accesses `/dashboard`, `/sg/*`, and `/india/*`.

### 4.3 Database & Package Isolation
- New workspace package: **`packages/competitive`** (`@paperforge/competitive`).
  - Owns all Indian competitive exam types, Zod schemas, CTET Paper 1 & Paper 2 official syllabus taxonomy, CBT scoring/analytics engine, 1-to-1 analysis aggregations, ingestion validator, and repository abstraction (Supabase + local JSON/memory fallback for dev & automated tests).
- New isolated Supabase migration & Drizzle tables (all prefixed `competitive_`, zero foreign keys touching SG tables):
  1. **`competitive_exams`**:
     - `id` (`'ctet'`), `region` (`'IN'`), `name`, `short_name`, `description`, `config` JSONB (marking rules: `+1` correct, `0` negative for CTET; duration `150` min; paper definitions).
  2. **`competitive_papers`**:
     - `id`, `exam_id`, `paper_code` (`'PAPER_1' | 'PAPER_2'`), `title`, `cycle` (e.g. `'Dec 2024'`, `'Sample Set 1'`), `year`, `shift`, `set_code`, `total_questions`, `duration_minutes`, `is_official_pyq` boolean, `status` (`'DRAFT' | 'PUBLISHED'`), `org_id` (nullable text — future B2B hook), `created_at`, `updated_at`.
  3. **`competitive_questions`**:
     - `id`, `exam_id`, `paper_id` (nullable FK → `competitive_papers.id`), `paper_code` (`'PAPER_1' | 'PAPER_2'`), `subject_id` (e.g. `'cdp'`, `'math_p1'`, `'evs'`, `'math_sci_p2'`, `'social_studies'`, `'lang1_en'`, `'lang2_en'`), `chapter_id`, `topic`, `question_number` (nullable int for full-paper ordering), `question_type` (`'MCQ_SINGLE' | 'MCQ_MULTI' | 'NUMERICAL'`), `difficulty` (`'EASY' | 'MEDIUM' | 'HARD'`), `marks` (default `1`), `negative_marks` (default `0`), `content` JSONB:
       ```ts
       {
         en: {
           stem: string;
           options: { key: 'A' | 'B' | 'C' | 'D'; text: string }[];
           explanation: string;
         };
         hi?: {
           stem: string;
           options: { key: 'A' | 'B' | 'C' | 'D'; text: string }[];
           explanation: string;
         };
       }
       ```
     - `correct_option` (`'A' | 'B' | 'C' | 'D'`), `diagram_url` (nullable), `source_citation`, `text_hash` (SHA-256 of normalized English stem for deduplication), `status` (`'DRAFT' | 'PUBLISHED' | 'FLAGGED'`), `org_id` (nullable), `created_at`, `updated_at`.
  4. **`competitive_attempts`**:
     - `id`, `user_id` (text — authenticated Supabase auth UUID), `exam_id`, `mode` (`'CBT_FULL' | 'CBT_SECTIONAL' | 'TOPICAL_PRACTICE' | 'MISTAKE_RETRY'`), `paper_id` (nullable), `paper_code`, `title`, `config` JSONB (selected subjects/chapters, time limit), `status` (`'IN_PROGRESS' | 'SUBMITTED'`), `started_at`, `submitted_at`, `total_time_ms`, `score`, `max_score`, `correct_count`, `incorrect_count`, `unattempted_count`, `org_id` (nullable).
  5. **`competitive_attempt_responses`**:
     - `id`, `attempt_id` (FK → `competitive_attempts.id` ON DELETE CASCADE), `question_id` (FK → `competitive_questions.id`), `position` (int), `selected_option` (nullable), `is_correct` (nullable boolean), `palette_state` (`'NOT_VISITED' | 'NOT_ANSWERED' | 'ANSWERED' | 'MARKED_REVIEW' | 'ANSWERED_MARKED'`), `time_spent_ms` (int, default `0`), `visit_count` (int, default `0`), `mistake_tag` (nullable: `'CONCEPT_GAP' | 'SILLY_MISTAKE' | 'TIME_PRESSURE' | 'MISREAD_QUESTION' | 'GUESSED_RIGHT' | 'SURE_SHOT'`), `user_note` (nullable text), `reviewed_at` (nullable timestamp).
- **RLS Policies & Migration Execution**: Candidates can read published `competitive_exams`, `competitive_papers`, `competitive_questions`, and can read/write only their own `competitive_attempts` and `competitive_attempt_responses` (`user_id = auth.uid()`). Admins have full access. All database migrations must be verified/tested first and executed via the **Supabase CLI** (`supabase db push` / `supabase migration up`).

---

## 5. Core CTET Workflows

### 5.1 Official CTET Taxonomy (`packages/competitive/src/ctet-syllabus.ts`)
- **Paper 1 (Primary Stage — Classes I–V)**:
  1. Child Development and Pedagogy (`cdp`) — 30 Qs
  2. Language I — English (`lang1_en`) — 30 Qs
  3. Language II — English (`lang2_en`) — 30 Qs *(schema ready for Hindi `lang_hi` later)*
  4. Mathematics (`math_p1`) — 30 Qs
  5. Environmental Studies (`evs`) — 30 Qs
- **Paper 2 (Elementary Stage — Classes VI–VIII)**:
  1. Child Development and Pedagogy (`cdp`) — 30 Qs
  2. Language I — English (`lang1_en`) — 30 Qs
  3. Language II — English (`lang2_en`) — 30 Qs
  4. Stream choice: **Mathematics & Science** (`math_sci_p2`, 60 Qs) **OR** **Social Studies / Social Science** (`social_studies`, 60 Qs)
  - *Architect call (Paper 2 modeling)*: A single Paper 2 exam record holds all sections (CDP, Lang I, Lang II, Math & Science, Social Studies). When launching a Paper 2 CBT attempt, the candidate selects their stream (`math_sci_p2` or `social_studies`), and the attempt generator filters the paper's questions to that stream's 150-question exam (stored in `attempt.config.stream`).
- Each subject defines structured official CBSE chapters/units (e.g., for CDP: Child Development, Inclusive Education, Learning & Pedagogy) so topical practice and syllabus progress map cleanly.
- *Architect call (Topical Drills vs. Score Trends)*: Both instant-feedback topical drills (`mode = 'TOPICAL_PRACTICE'`) and timed CBTs (`CBT_FULL` / `CBT_SECTIONAL`) create `competitive_attempts` + `competitive_attempt_responses` rows so every question feeds into 1-to-1 analysis, mistake tags, and subject/chapter mastery. On `/india/ctet/progress`, the Score Trend chart defaults to CBT mocks (`CBT_FULL` / `CBT_SECTIONAL`) with a filter toggle to include topical drills, so short drills don't distort full-paper score trajectories.

### 5.2 CBT Simulator (`/india/ctet/cbt/[attemptId]`)
- Full-viewport, distraction-free exam layout modeled after real CBSE/NTA CBT:
  - **Top bar**: Exam & Paper title, live countdown timer (`tabular-nums`, warning color under 10 min, auto-submit on 00:00), Language indicator (`English`, with future `EN / HI` switcher slot), Submit Test button.
  - **Section tabs**: Switch directly between Paper sections (e.g., CDP, Language I, Language II, Mathematics, EVS) with answered count per section.
  - **Main question pane**: Question number, marks (`+1 / 0`), stem (with KaTeX math support for Math/Science), 4 radio-button options, action bar: **Clear Response**, **Mark for Review & Next**, **Save & Next**.
  - **Right Question Palette**: Compact numbered grid color-coded by standard NTA/CBSE 5-state legend (Not Visited, Not Answered, Answered, Marked for Review, Answered & Marked for Review) + live counts.
  - **Per-question timer**: Silently accumulates active `time_spent_ms` and `visit_count` whenever a question is on screen, auto-saving progress to the API so refreshes don't lose state.

### 5.3 1-to-1 Question Analysis (`/india/ctet/analysis/[attemptId]`)
- Triggered automatically upon submitting any CBT or topical session (and accessible anytime from Attempt History):
  - **Attempt Summary Bar**: Total Score / Max Marks, Accuracy %, Attempted / Unattempted, Total Time vs. Allotted, and a clean tabular Section-wise Breakdown (Attempted, Correct, Incorrect, Accuracy, Avg Time/Q).
  - **1-to-1 Question Inspector**:
    - Filter pills: `All`, `Incorrect`, `Unattempted`, `Correct`, `Marked for Review`, `Slowest`, or by `Mistake Tag`.
    - Compact question rail on the left (color-coded Correct / Incorrect / Unattempted + dot indicator if tagged/reviewed) and the focused 1-to-1 review card on the right.
    - Displays: Question stem, all 4 options highlighting **Your Answer** vs **Correct Answer**, **Official/Detailed Explanation**, **Time Spent** on this question (flagged if above the ideal 60s/Q CTET pace), and a **Self-Analysis Tagging Strip**:
      - For incorrect/unattempted: `Concept Gap`, `Silly Mistake`, `Misread Question`, `Time Pressure`.
      - For correct: `Sure Shot`, `Guessed Right`.
      - Plus a short **Personal Takeaway / Note** input saved per response.
    - Progress counter showing how many questions in the attempt have been analyzed (`e.g. 14 / 30 analyzed`), encouraging complete 1-to-1 review.

### 5.4 Candidate Progress & Mistake Loop (`/india/ctet/progress`)
- **Score & Accuracy Trend**: Attempt history table/chart split by Paper 1 / Paper 2.
- **Subject & Chapter Mastery**: Tabular breakdown showing accuracy, questions attempted, and average time per question for every CTET subject/chapter, highlighting weak chapters.
- **Mistake Pattern Breakdown**: Aggregates the candidate's 1-to-1 tags across all attempts (e.g. "42% Concept Gap, 31% Silly Mistake, 19% Misread Question, 8% Time Pressure") so they see *why* they lose marks.
- **One-Click "Retry My Mistakes"**: Launches a targeted practice/CBT session drawn from previously incorrect or `Concept Gap` / `Silly Mistake` questions.

### 5.5 Content Ingestion & Starter Bank
- **CLI Ingestion Pipeline** (`scripts/ingest_competitive_mcq.ts`):
  - Accepts validated JSON/CSV files containing CTET papers or topical question packs, validates against Zod schemas, computes `text_hash` to prevent duplicates, and upserts into `competitive_papers` + `competitive_questions` (Supabase or local store).
  - Designed so a future CBSE PDF-to-JSON extractor can plug straight into this CLI.
- **Starter Seed Bank** (`packages/competitive/src/seed-ctet.ts`):
  - Realistic, original CTET-aligned starter questions covering **Paper 1** (CDP, Language I, Language II, Mathematics, EVS) and **Paper 2** (CDP, Mathematics & Science, Social Studies) — enough to run complete topical drills, sectional CBTs, full-flow CBT simulations, and 1-to-1 analysis right away.

### 5.6 Visual Direction (Unslopped Consumer-Grade UI)
- `/india/*` uses a **daylight, paper-first academic palette** (crisp white/warm-paper surfaces, high-contrast slate typography, restrained single-accent indigo/blue for primary actions, semantic emerald/amber/rose strictly for correctness and CBT palette states) — optimized for 2.5-hour reading endurance and unmistakably distinct from the dark SG foundry.
- **Strict De-Slop Rules**:
  - No eyebrow/kicker labels above headings.
  - One primary CTA + at most one secondary CTA per view.
  - Hairline borders and tabular layouts instead of nested `rounded-2xl` card-soup or glassmorphism.
  - Monospace reserved strictly for timers, scores, question numbers, and IDs (`tabular-nums`).
  - Zero fake metrics, zero hardcoded sync dates, zero dead buttons.

---

## 6. What's Left to the Builder

- Exact Tailwind design tokens, spacing scale, and responsive breakpoints for `IndiaShell` and the CBT simulator.
- Exact API route paths and request/response payload shapes under `/api/competitive/*` and `/api/admin/overview`.
- Auto-save debounce strategy and `beforeunload` / visibility-change timer pausing inside the CBT simulator.
- Exact number of starter seed questions per subject (recommended: at least 5–10 per core subject across Paper 1 & Paper 2, plus 1–2 runnable mock paper definitions).
- Detailed unit, API, and E2E test structure.
