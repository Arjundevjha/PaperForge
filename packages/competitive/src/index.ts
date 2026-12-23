export type {
  CompetitiveExamId,
  CtetPaperCode,
  CtetPaper2Stream,
  CompetitiveQuestionType,
  CompetitiveDifficulty,
  McqOptionKey,
  CompetitivePaperStatus,
  CompetitiveQuestionStatus,
  AttemptMode,
  AttemptStatus,
  CbtPaletteState,
  MistakeTag,
  McqOption,
  LocalizedQuestionBlock,
  LocalizedQuestionContent,
  CompetitiveChapterDef,
  CompetitiveSubjectDef,
  CompetitiveExam,
  CompetitivePaper,
  CompetitiveQuestion,
  CompetitiveAttemptConfig,
  CompetitiveAttempt,
  CompetitiveAttemptResponse,
} from './types';

export {
  CTET_EXAM_CONFIG,
  CTET_SYLLABUS,
  getCtetSubjectsForPaper,
} from './ctet-syllabus';

export {
  CompetitiveExamIdSchema,
  CtetPaperCodeSchema,
  CtetPaper2StreamSchema,
  CompetitiveQuestionTypeSchema,
  CompetitiveDifficultySchema,
  McqOptionKeySchema,
  AttemptModeSchema,
  CbtPaletteStateSchema,
  MistakeTagSchema,
  McqOptionSchema,
  LocalizedQuestionBlockSchema,
  LocalizedQuestionContentSchema,
  CreateAttemptPayloadSchema,
  UpdateResponsePayloadSchema,
  TagMistakePayloadSchema,
  IngestPaperSchema,
  IngestQuestionSchema,
  IngestPaperPackSchema,
  UpdateCompetitiveQuestionSchema,
  computeQuestionTextHash,
} from './validation';

export { buildCtetStarterSeed } from './seed-ctet';

export {
  AttemptError,
  selectQuestionsForAttempt,
  scoreAttempt,
  type AttemptErrorCode,
  type SelectQuestionsPayload,
  type ScoreAttemptResult,
} from './engine';

export {
  SLOW_QUESTION_THRESHOLD_MS,
  ALL_MISTAKE_TAGS,
  buildAttemptAnalysis,
  buildCandidateProgress,
  type SectionBreakdownItem,
  type QuestionAnalysisItem,
  type AttemptAnalysisSummary,
  type ScoreTrendPoint,
  type ChapterMasteryItem,
  type SubjectMasteryItem,
  type CandidateProgressSummary,
} from './analytics';

export {
  LocalCompetitiveStore,
  getLocalCompetitiveStore,
  type CreateAttemptInput,
  type UpdateResponseInput,
  type TagMistakeInput,
  type ListPapersFilter,
  type ListQuestionsFilter,
  type AttemptBundle,
  type SubmitAttemptResult,
  type UpsertQuestionsResult,
  type CompetitiveOverviewStats,
  type CompetitiveRepository,
  type LocalCompetitiveStoreOptions,
} from './store';
