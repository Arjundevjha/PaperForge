export type CompetitiveExamId = 'ctet';

export type CtetPaperCode = 'PAPER_1' | 'PAPER_2';

export type CtetPaper2Stream = 'math_sci_p2' | 'social_studies';

export type CompetitiveQuestionType = 'MCQ_SINGLE' | 'MCQ_MULTI' | 'NUMERICAL';

export type CompetitiveDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export type McqOptionKey = 'A' | 'B' | 'C' | 'D';

export type CompetitivePaperStatus = 'DRAFT' | 'PUBLISHED';

export type CompetitiveQuestionStatus = 'DRAFT' | 'PUBLISHED' | 'FLAGGED';

export type AttemptMode =
  | 'CBT_FULL'
  | 'CBT_SECTIONAL'
  | 'TOPICAL_PRACTICE'
  | 'MISTAKE_RETRY';

export type AttemptStatus = 'IN_PROGRESS' | 'SUBMITTED';

export type CbtPaletteState =
  | 'NOT_VISITED'
  | 'NOT_ANSWERED'
  | 'ANSWERED'
  | 'MARKED_REVIEW'
  | 'ANSWERED_MARKED';

export type MistakeTag =
  | 'CONCEPT_GAP'
  | 'SILLY_MISTAKE'
  | 'TIME_PRESSURE'
  | 'MISREAD_QUESTION'
  | 'GUESSED_RIGHT'
  | 'SURE_SHOT';

export interface McqOption {
  key: McqOptionKey;
  text: string;
}

export interface LocalizedQuestionBlock {
  stem: string;
  options: McqOption[];
  explanation: string;
}

export interface LocalizedQuestionContent {
  en: LocalizedQuestionBlock;
  hi?: LocalizedQuestionBlock;
}

export interface CompetitiveChapterDef {
  id: string;
  name: string;
  description: string;
}

export interface CompetitiveSubjectDef {
  id: string;
  name: string;
  shortName: string;
  paperCodes: CtetPaperCode[];
  questionCount: number;
  stream?: CtetPaper2Stream;
  chapters: CompetitiveChapterDef[];
}

export interface CompetitiveExam {
  id: CompetitiveExamId;
  region: 'IN';
  name: string;
  shortName: string;
  description: string;
  defaultMarks: number;
  defaultNegativeMarks: number;
  durationMinutes: number;
  totalQuestions: number;
  papers: Record<
    CtetPaperCode,
    {
      code: CtetPaperCode;
      label: string;
      stage: string;
      totalQuestions: number;
      durationMinutes: number;
      streams?: CtetPaper2Stream[];
    }
  >;
}

export interface CompetitivePaper {
  id: string;
  examId: CompetitiveExamId;
  paperCode: CtetPaperCode;
  title: string;
  cycle: string;
  year: number;
  shift: string | null;
  setCode: string | null;
  totalQuestions: number;
  durationMinutes: number;
  isOfficialPyq: boolean;
  status: CompetitivePaperStatus;
  orgId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CompetitiveQuestion {
  id: string;
  examId: CompetitiveExamId;
  paperId: string | null;
  paperCode: CtetPaperCode;
  subjectId: string;
  chapterId: string;
  topic: string;
  questionNumber: number | null;
  questionType: CompetitiveQuestionType;
  difficulty: CompetitiveDifficulty;
  marks: number;
  negativeMarks: number;
  content: LocalizedQuestionContent;
  correctOption: McqOptionKey;
  diagramUrl: string | null;
  sourceCitation: string;
  textHash: string;
  status: CompetitiveQuestionStatus;
  orgId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CompetitiveAttemptConfig {
  stream?: CtetPaper2Stream;
  subjectIds?: string[];
  chapterIds?: string[];
  difficulty?: CompetitiveDifficulty;
  mistakeTags?: MistakeTag[];
  durationMinutes: number;
}

export interface CompetitiveAttempt {
  id: string;
  userId: string;
  examId: CompetitiveExamId;
  mode: AttemptMode;
  paperId: string | null;
  paperCode: CtetPaperCode;
  title: string;
  config: CompetitiveAttemptConfig;
  status: AttemptStatus;
  startedAt: string;
  submittedAt: string | null;
  totalTimeMs: number;
  score: number | null;
  maxScore: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
  orgId: string | null;
}

export interface CompetitiveAttemptResponse {
  id: string;
  attemptId: string;
  questionId: string;
  position: number;
  selectedOption: McqOptionKey | null;
  isCorrect: boolean | null;
  paletteState: CbtPaletteState;
  timeSpentMs: number;
  visitCount: number;
  mistakeTag: MistakeTag | null;
  userNote: string | null;
  reviewedAt: string | null;
}
