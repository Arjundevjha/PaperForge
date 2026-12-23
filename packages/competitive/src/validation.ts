import { createHash } from 'node:crypto';
import { z } from 'zod';

export const CompetitiveExamIdSchema = z.enum(['ctet']);
export const CtetPaperCodeSchema = z.enum(['PAPER_1', 'PAPER_2']);
export const CtetPaper2StreamSchema = z.enum(['math_sci_p2', 'social_studies']);
export const CompetitiveQuestionTypeSchema = z.enum([
  'MCQ_SINGLE',
  'MCQ_MULTI',
  'NUMERICAL',
]);
export const CompetitiveDifficultySchema = z.enum(['EASY', 'MEDIUM', 'HARD']);
export const McqOptionKeySchema = z.enum(['A', 'B', 'C', 'D']);
export const AttemptModeSchema = z.enum([
  'CBT_FULL',
  'CBT_SECTIONAL',
  'TOPICAL_PRACTICE',
  'MISTAKE_RETRY',
]);
export const CbtPaletteStateSchema = z.enum([
  'NOT_VISITED',
  'NOT_ANSWERED',
  'ANSWERED',
  'MARKED_REVIEW',
  'ANSWERED_MARKED',
]);
export const MistakeTagSchema = z.enum([
  'CONCEPT_GAP',
  'SILLY_MISTAKE',
  'TIME_PRESSURE',
  'MISREAD_QUESTION',
  'GUESSED_RIGHT',
  'SURE_SHOT',
]);

export const McqOptionSchema = z.object({
  key: McqOptionKeySchema,
  text: z.string().min(1),
});

export const LocalizedQuestionBlockSchema = z.object({
  stem: z.string().min(5),
  options: z
    .array(McqOptionSchema)
    .length(4)
    .refine(
      (opts) => {
        const keys = new Set(opts.map((o) => o.key));
        return keys.size === 4 && keys.has('A') && keys.has('B') && keys.has('C') && keys.has('D');
      },
      { message: 'Options must contain exactly one entry each for A, B, C, and D' },
    ),
  explanation: z.string().min(1),
});

export const LocalizedQuestionContentSchema = z.object({
  en: LocalizedQuestionBlockSchema,
  hi: LocalizedQuestionBlockSchema.optional(),
});

export const CreateAttemptPayloadSchema = z
  .object({
    examId: CompetitiveExamIdSchema.default('ctet'),
    mode: AttemptModeSchema,
    paperCode: CtetPaperCodeSchema,
    paperId: z.string().min(1).optional(),
    stream: CtetPaper2StreamSchema.optional(),
    subjectIds: z.array(z.string().min(1)).optional(),
    chapterIds: z.array(z.string().min(1)).optional(),
    difficulty: CompetitiveDifficultySchema.optional(),
    mistakeTags: z.array(MistakeTagSchema).optional(),
    questionCount: z.number().int().min(1).max(150).optional(),
    durationMinutes: z.number().int().min(1).max(300).optional(),
    title: z.string().min(1).max(200).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.paperCode === 'PAPER_2' && data.mode === 'CBT_FULL' && !data.stream) {
      ctx.addIssue({
        code: 'custom',
        path: ['stream'],
        message: 'Paper 2 CBT_FULL requires selecting a stream (math_sci_p2 or social_studies).',
      });
    }
  });

export const UpdateResponsePayloadSchema = z.object({
  questionId: z.string().min(1),
  selectedOption: McqOptionKeySchema.nullable().optional(),
  paletteState: CbtPaletteStateSchema.optional(),
  timeSpentMsDelta: z.number().int().min(0).max(3_600_000).optional(),
  timeSpentMs: z.number().int().min(0).max(18_000_000).optional(),
  visitCountDelta: z.number().int().min(0).max(1_000).optional(),
  visitCount: z.number().int().min(0).max(10_000).optional(),
});

export const TagMistakePayloadSchema = z.object({
  questionId: z.string().min(1),
  mistakeTag: MistakeTagSchema.nullable().optional(),
  userNote: z.string().max(2000).nullable().optional(),
});

export const IngestPaperSchema = z.object({
  id: z.string().min(1),
  examId: CompetitiveExamIdSchema.default('ctet'),
  paperCode: CtetPaperCodeSchema,
  title: z.string().min(3),
  cycle: z.string().min(1),
  year: z.number().int().min(2011).max(2100),
  shift: z.string().nullable().optional(),
  setCode: z.string().nullable().optional(),
  totalQuestions: z.number().int().min(1).max(300),
  durationMinutes: z.number().int().min(1).max(360),
  isOfficialPyq: z.boolean().default(false),
  status: z.enum(['DRAFT', 'PUBLISHED']).default('PUBLISHED'),
  orgId: z.string().nullable().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export const IngestQuestionSchema = z.object({
  id: z.string().min(1).optional(),
  examId: CompetitiveExamIdSchema.default('ctet'),
  paperId: z.string().min(1).nullable().optional(),
  paperCode: CtetPaperCodeSchema,
  subjectId: z.string().min(1),
  chapterId: z.string().min(1),
  topic: z.string().min(1),
  questionNumber: z.number().int().min(1).nullable().optional(),
  questionType: CompetitiveQuestionTypeSchema.default('MCQ_SINGLE'),
  difficulty: CompetitiveDifficultySchema.default('MEDIUM'),
  marks: z.number().min(0).default(1),
  negativeMarks: z.number().min(0).default(0),
  content: LocalizedQuestionContentSchema,
  correctOption: McqOptionKeySchema,
  diagramUrl: z.string().url().nullable().optional(),
  sourceCitation: z.string().min(1).default('Original CTET Practice'),
  textHash: z.string().length(64).optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'FLAGGED']).default('PUBLISHED'),
  orgId: z.string().nullable().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export const IngestPaperPackSchema = z.object({
  examId: CompetitiveExamIdSchema,
  papers: z.array(IngestPaperSchema).default([]),
  questions: z.array(IngestQuestionSchema).min(1),
});

export const UpdateCompetitiveQuestionSchema = z.object({
  status: z.enum(['DRAFT', 'PUBLISHED', 'FLAGGED']).optional(),
  difficulty: CompetitiveDifficultySchema.optional(),
  subjectId: z.string().min(1).optional(),
  chapterId: z.string().min(1).optional(),
  topic: z.string().min(1).optional(),
  correctOption: McqOptionKeySchema.optional(),
  sourceCitation: z.string().min(1).optional(),
  content: LocalizedQuestionContentSchema.optional(),
});

export function computeQuestionTextHash(stem: string): string {
  const normalized = stem.trim().toLowerCase().replace(/\s+/g, ' ');
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}
