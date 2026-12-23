/**
 * PaperForge — Isolated India Competitive Exams Drizzle ORM Schema
 * Strictly isolated from Singapore GCE A-Level tables (zero FKs to SG tables).
 */

import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const competitiveExamsTable = pgTable('competitive_exams', {
  id: text('id').primaryKey(),
  region: text('region').notNull(),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  description: text('description').notNull(),
  config: jsonb('config').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const competitivePapersTable = pgTable('competitive_papers', {
  id: text('id').primaryKey(),
  examId: text('exam_id')
    .references(() => competitiveExamsTable.id)
    .notNull(),
  paperCode: text('paper_code').notNull(),
  title: text('title').notNull(),
  cycle: text('cycle').notNull(),
  year: integer('year').notNull(),
  shift: text('shift'),
  setCode: text('set_code'),
  totalQuestions: integer('total_questions').notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  isOfficialPyq: boolean('is_official_pyq').default(false).notNull(),
  status: text('status').default('PUBLISHED').notNull(),
  orgId: text('org_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const competitiveQuestionsTable = pgTable(
  'competitive_questions',
  {
    id: text('id').primaryKey(),
    examId: text('exam_id')
      .references(() => competitiveExamsTable.id)
      .notNull(),
    paperId: text('paper_id').references(() => competitivePapersTable.id, {
      onDelete: 'set null',
    }),
    paperCode: text('paper_code').notNull(),
    subjectId: text('subject_id').notNull(),
    chapterId: text('chapter_id').notNull(),
    topic: text('topic').notNull(),
    questionNumber: integer('question_number'),
    questionType: text('question_type').default('MCQ_SINGLE').notNull(),
    difficulty: text('difficulty').default('MEDIUM').notNull(),
    marks: doublePrecision('marks').default(1).notNull(),
    negativeMarks: doublePrecision('negative_marks').default(0).notNull(),
    content: jsonb('content').notNull(),
    correctOption: text('correct_option').notNull(),
    diagramUrl: text('diagram_url'),
    sourceCitation: text('source_citation').notNull(),
    textHash: text('text_hash').notNull(),
    status: text('status').default('PUBLISHED').notNull(),
    orgId: text('org_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_comp_questions_exam_paper_subj').on(
      table.examId,
      table.paperCode,
      table.subjectId,
      table.chapterId,
    ),
    index('idx_comp_questions_text_hash').on(table.textHash),
  ],
);

export const competitiveAttemptsTable = pgTable(
  'competitive_attempts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    examId: text('exam_id')
      .references(() => competitiveExamsTable.id)
      .notNull(),
    mode: text('mode').notNull(),
    paperId: text('paper_id').references(() => competitivePapersTable.id, {
      onDelete: 'set null',
    }),
    paperCode: text('paper_code').notNull(),
    title: text('title').notNull(),
    config: jsonb('config').notNull(),
    status: text('status').default('IN_PROGRESS').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    totalTimeMs: integer('total_time_ms').default(0).notNull(),
    score: doublePrecision('score'),
    maxScore: doublePrecision('max_score').notNull(),
    correctCount: integer('correct_count').default(0).notNull(),
    incorrectCount: integer('incorrect_count').default(0).notNull(),
    unattemptedCount: integer('unattempted_count').default(0).notNull(),
    orgId: text('org_id'),
  },
  (table) => [
    index('idx_comp_attempts_user_exam').on(table.userId, table.examId, table.startedAt),
  ],
);

export const competitiveAttemptResponsesTable = pgTable(
  'competitive_attempt_responses',
  {
    id: text('id').primaryKey(),
    attemptId: text('attempt_id')
      .references(() => competitiveAttemptsTable.id, { onDelete: 'cascade' })
      .notNull(),
    questionId: text('question_id')
      .references(() => competitiveQuestionsTable.id)
      .notNull(),
    position: integer('position').notNull(),
    selectedOption: text('selected_option'),
    isCorrect: boolean('is_correct'),
    paletteState: text('palette_state').default('NOT_VISITED').notNull(),
    timeSpentMs: integer('time_spent_ms').default(0).notNull(),
    visitCount: integer('visit_count').default(0).notNull(),
    mistakeTag: text('mistake_tag'),
    userNote: text('user_note'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_comp_responses_attempt').on(table.attemptId, table.position),
    uniqueIndex('uq_comp_responses_attempt_question').on(table.attemptId, table.questionId),
  ],
);
