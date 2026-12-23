-- ==============================================================================
-- PaperForge — Isolated India Competitive Exams Schema & RLS Migration
-- Strictly isolated from Singapore GCE A-Level tables (zero FKs to SG tables)
-- ==============================================================================

-- 1. Competitive Exams Catalog
CREATE TABLE IF NOT EXISTS public.competitive_exams (
  id TEXT PRIMARY KEY,
  region TEXT NOT NULL,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  description TEXT NOT NULL,
  config JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed CTET exam definition idempotently
INSERT INTO public.competitive_exams (id, region, name, short_name, description, config)
VALUES (
  'ctet',
  'IN',
  'Central Teacher Eligibility Test',
  'CTET',
  'CBSE national eligibility examination for Primary (Classes I–V) and Elementary (Classes VI–VIII) teaching posts in India.',
  '{
    "defaultMarks": 1,
    "defaultNegativeMarks": 0,
    "durationMinutes": 150,
    "totalQuestions": 150,
    "papers": {
      "PAPER_1": {
        "code": "PAPER_1",
        "label": "Paper 1 (Classes I–V)",
        "stage": "Primary Stage",
        "totalQuestions": 150,
        "durationMinutes": 150
      },
      "PAPER_2": {
        "code": "PAPER_2",
        "label": "Paper 2 (Classes VI–VIII)",
        "stage": "Elementary Stage",
        "totalQuestions": 150,
        "durationMinutes": 150,
        "streams": ["math_sci_p2", "social_studies"]
      }
    }
  }'::jsonb
)
ON CONFLICT (id) DO NOTHING;

-- 2. Competitive Papers
CREATE TABLE IF NOT EXISTS public.competitive_papers (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL REFERENCES public.competitive_exams(id),
  paper_code TEXT NOT NULL,
  title TEXT NOT NULL,
  cycle TEXT NOT NULL,
  year INTEGER NOT NULL,
  shift TEXT,
  set_code TEXT,
  total_questions INTEGER NOT NULL,
  duration_minutes INTEGER NOT NULL,
  is_official_pyq BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'PUBLISHED',
  org_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Competitive Questions (English-first, Hindi-ready JSONB content)
CREATE TABLE IF NOT EXISTS public.competitive_questions (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL REFERENCES public.competitive_exams(id),
  paper_id TEXT REFERENCES public.competitive_papers(id) ON DELETE SET NULL,
  paper_code TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  question_number INTEGER,
  question_type TEXT NOT NULL DEFAULT 'MCQ_SINGLE',
  difficulty TEXT NOT NULL DEFAULT 'MEDIUM',
  marks DOUBLE PRECISION NOT NULL DEFAULT 1,
  negative_marks DOUBLE PRECISION NOT NULL DEFAULT 0,
  content JSONB NOT NULL,
  correct_option TEXT NOT NULL,
  diagram_url TEXT,
  source_citation TEXT NOT NULL,
  text_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PUBLISHED',
  org_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Competitive Attempts (Candidate-owned CBT & Topical sessions)
CREATE TABLE IF NOT EXISTS public.competitive_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  exam_id TEXT NOT NULL REFERENCES public.competitive_exams(id),
  mode TEXT NOT NULL,
  paper_id TEXT REFERENCES public.competitive_papers(id) ON DELETE SET NULL,
  paper_code TEXT NOT NULL,
  title TEXT NOT NULL,
  config JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submitted_at TIMESTAMPTZ,
  total_time_ms INTEGER NOT NULL DEFAULT 0,
  score DOUBLE PRECISION,
  max_score DOUBLE PRECISION NOT NULL,
  correct_count INTEGER NOT NULL DEFAULT 0,
  incorrect_count INTEGER NOT NULL DEFAULT 0,
  unattempted_count INTEGER NOT NULL DEFAULT 0,
  org_id TEXT
);

-- 5. Competitive Attempt Responses (Per-question CBT state, timing, & 1-to-1 mistake tags)
CREATE TABLE IF NOT EXISTS public.competitive_attempt_responses (
  id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL REFERENCES public.competitive_attempts(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES public.competitive_questions(id),
  position INTEGER NOT NULL,
  selected_option TEXT,
  is_correct BOOLEAN,
  palette_state TEXT NOT NULL DEFAULT 'NOT_VISITED',
  time_spent_ms INTEGER NOT NULL DEFAULT 0,
  visit_count INTEGER NOT NULL DEFAULT 0,
  mistake_tag TEXT,
  user_note TEXT,
  reviewed_at TIMESTAMPTZ,
  UNIQUE (attempt_id, question_id)
);

-- ==============================================================================
-- Indexes
-- ==============================================================================

CREATE INDEX IF NOT EXISTS idx_comp_questions_exam_paper_subj
  ON public.competitive_questions (exam_id, paper_code, subject_id, chapter_id);

CREATE INDEX IF NOT EXISTS idx_comp_questions_text_hash
  ON public.competitive_questions (text_hash);

CREATE INDEX IF NOT EXISTS idx_comp_attempts_user_exam
  ON public.competitive_attempts (user_id, exam_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_comp_responses_attempt
  ON public.competitive_attempt_responses (attempt_id, position);

-- ==============================================================================
-- Row-Level Security (RLS)
-- ==============================================================================

ALTER TABLE public.competitive_exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitive_papers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitive_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitive_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitive_attempt_responses ENABLE ROW LEVEL SECURITY;

-- Catalog tables: authenticated users can read published catalog; admins manage all
DROP POLICY IF EXISTS "Authenticated users can read competitive exams" ON public.competitive_exams;
CREATE POLICY "Authenticated users can read competitive exams"
  ON public.competitive_exams FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can manage competitive exams" ON public.competitive_exams;
CREATE POLICY "Admins can manage competitive exams"
  ON public.competitive_exams FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Authenticated users can read published competitive papers" ON public.competitive_papers;
CREATE POLICY "Authenticated users can read published competitive papers"
  ON public.competitive_papers FOR SELECT
  TO authenticated
  USING (status = 'PUBLISHED' OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage competitive papers" ON public.competitive_papers;
CREATE POLICY "Admins can manage competitive papers"
  ON public.competitive_papers FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Authenticated users can read published competitive questions" ON public.competitive_questions;
CREATE POLICY "Authenticated users can read published competitive questions"
  ON public.competitive_questions FOR SELECT
  TO authenticated
  USING (status = 'PUBLISHED' OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage competitive questions" ON public.competitive_questions;
CREATE POLICY "Admins can manage competitive questions"
  ON public.competitive_questions FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Candidate attempts: strictly restricted to user_id = auth.uid()::text (plus admin oversight)
DROP POLICY IF EXISTS "Users can read own competitive attempts" ON public.competitive_attempts;
CREATE POLICY "Users can read own competitive attempts"
  ON public.competitive_attempts FOR SELECT
  TO authenticated
  USING (user_id = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS "Users can insert own competitive attempts" ON public.competitive_attempts;
CREATE POLICY "Users can insert own competitive attempts"
  ON public.competitive_attempts FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS "Users can update own competitive attempts" ON public.competitive_attempts;
CREATE POLICY "Users can update own competitive attempts"
  ON public.competitive_attempts FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid()::text OR public.is_admin())
  WITH CHECK (user_id = auth.uid()::text OR public.is_admin());

-- Candidate attempt responses: strictly scoped via parent attempt's user_id = auth.uid()::text
DROP POLICY IF EXISTS "Users can read own competitive attempt responses" ON public.competitive_attempt_responses;
CREATE POLICY "Users can read own competitive attempt responses"
  ON public.competitive_attempt_responses FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.competitive_attempts a
      WHERE a.id = attempt_id AND (a.user_id = auth.uid()::text OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS "Users can insert own competitive attempt responses" ON public.competitive_attempt_responses;
CREATE POLICY "Users can insert own competitive attempt responses"
  ON public.competitive_attempt_responses FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.competitive_attempts a
      WHERE a.id = attempt_id AND (a.user_id = auth.uid()::text OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS "Users can update own competitive attempt responses" ON public.competitive_attempt_responses;
CREATE POLICY "Users can update own competitive attempt responses"
  ON public.competitive_attempt_responses FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.competitive_attempts a
      WHERE a.id = attempt_id AND (a.user_id = auth.uid()::text OR public.is_admin())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.competitive_attempts a
      WHERE a.id = attempt_id AND (a.user_id = auth.uid()::text OR public.is_admin())
    )
  );
