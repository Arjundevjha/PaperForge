import { getCtetSubjectsForPaper } from './ctet-syllabus';
import type {
  AttemptMode,
  CompetitiveAttempt,
  CompetitiveAttemptResponse,
  CompetitiveDifficulty,
  CompetitiveExamId,
  CompetitiveQuestion,
  CtetPaper2Stream,
  CtetPaperCode,
  MistakeTag,
} from './types';

export type AttemptErrorCode =
  | 'ATTEMPT_ALREADY_SUBMITTED'
  | 'NO_MISTAKES_AVAILABLE'
  | 'NO_QUESTIONS_MATCHED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'INVALID_PAYLOAD';

const ERROR_STATUS_MAP: Record<AttemptErrorCode, number> = {
  ATTEMPT_ALREADY_SUBMITTED: 409,
  NO_MISTAKES_AVAILABLE: 400,
  NO_QUESTIONS_MATCHED: 400,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  INVALID_PAYLOAD: 400,
};

export class AttemptError extends Error {
  readonly code: AttemptErrorCode;
  readonly statusCode: number;

  constructor(code: AttemptErrorCode, message: string) {
    super(message);
    this.name = 'AttemptError';
    this.code = code;
    this.statusCode = ERROR_STATUS_MAP[code];
  }
}

export interface SelectQuestionsPayload {
  examId?: CompetitiveExamId;
  mode: AttemptMode;
  paperCode: CtetPaperCode;
  paperId?: string;
  stream?: CtetPaper2Stream;
  subjectIds?: string[];
  chapterIds?: string[];
  difficulty?: CompetitiveDifficulty;
  mistakeTags?: MistakeTag[];
  questionCount?: number;
  mistakeQuestionIds?: string[];
}

export interface ScoreAttemptResult {
  score: number;
  maxScore: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
  totalTimeMs: number;
  scoredResponses: CompetitiveAttemptResponse[];
}

export function selectQuestionsForAttempt(
  questions: CompetitiveQuestion[],
  payload: SelectQuestionsPayload,
): CompetitiveQuestion[] {
  const examId: CompetitiveExamId = payload.examId ?? 'ctet';

  if (payload.paperCode === 'PAPER_2' && payload.mode === 'CBT_FULL' && !payload.stream) {
    throw new AttemptError(
      'INVALID_PAYLOAD',
      'Paper 2 CBT_FULL requires selecting a stream (math_sci_p2 or social_studies).',
    );
  }

  const allowedSubjects = getCtetSubjectsForPaper(payload.paperCode, payload.stream);
  const subjectOrder = new Map<string, number>();
  allowedSubjects.forEach((subject, idx) => {
    subjectOrder.set(subject.id, idx);
  });

  if (payload.mode === 'MISTAKE_RETRY') {
    const mistakeIds = payload.mistakeQuestionIds ?? [];
    if (mistakeIds.length === 0) {
      throw new AttemptError(
        'NO_MISTAKES_AVAILABLE',
        'No mistake questions are available to retry yet.',
      );
    }

    const mistakeIdSet = new Set(mistakeIds);
    let pool = questions.filter(
      (q) =>
        q.status === 'PUBLISHED' &&
        q.examId === examId &&
        q.paperCode === payload.paperCode &&
        mistakeIdSet.has(q.id),
    );

    if (payload.paperCode === 'PAPER_2' && payload.stream) {
      pool = pool.filter((q) => subjectOrder.has(q.subjectId));
    }
    if (payload.subjectIds && payload.subjectIds.length > 0) {
      const subjectSet = new Set(payload.subjectIds);
      pool = pool.filter((q) => subjectSet.has(q.subjectId));
    }
    if (payload.chapterIds && payload.chapterIds.length > 0) {
      const chapterSet = new Set(payload.chapterIds);
      pool = pool.filter((q) => chapterSet.has(q.chapterId));
    }
    if (payload.difficulty) {
      pool = pool.filter((q) => q.difficulty === payload.difficulty);
    }

    if (pool.length === 0) {
      throw new AttemptError(
        'NO_MISTAKES_AVAILABLE',
        'No mistake questions match the selected filters.',
      );
    }

    const mistakeRank = new Map<string, number>();
    mistakeIds.forEach((id, idx) => mistakeRank.set(id, idx));
    pool.sort((a, b) => (mistakeRank.get(a.id) ?? 0) - (mistakeRank.get(b.id) ?? 0));

    return payload.questionCount ? pool.slice(0, payload.questionCount) : pool;
  }

  let pool = questions.filter(
    (q) =>
      q.status === 'PUBLISHED' &&
      q.examId === examId &&
      q.paperCode === payload.paperCode,
  );

  if (payload.paperCode === 'PAPER_2' && (payload.mode === 'CBT_FULL' || payload.stream)) {
    pool = pool.filter((q) => subjectOrder.has(q.subjectId));
  }

  if (payload.paperId) {
    pool = pool.filter((q) => q.paperId === payload.paperId);
  }

  if (payload.subjectIds && payload.subjectIds.length > 0) {
    const subjectSet = new Set(payload.subjectIds);
    pool = pool.filter((q) => subjectSet.has(q.subjectId));
  }

  if (payload.chapterIds && payload.chapterIds.length > 0) {
    const chapterSet = new Set(payload.chapterIds);
    pool = pool.filter((q) => chapterSet.has(q.chapterId));
  }

  if (payload.difficulty) {
    pool = pool.filter((q) => q.difficulty === payload.difficulty);
  }

  if (pool.length === 0) {
    throw new AttemptError(
      'NO_QUESTIONS_MATCHED',
      'No published questions matched the requested attempt configuration.',
    );
  }

  pool.sort((a, b) => {
    const subA = subjectOrder.get(a.subjectId) ?? Number.MAX_SAFE_INTEGER;
    const subB = subjectOrder.get(b.subjectId) ?? Number.MAX_SAFE_INTEGER;
    if (subA !== subB) {
      return subA - subB;
    }
    const numA = a.questionNumber ?? Number.MAX_SAFE_INTEGER;
    const numB = b.questionNumber ?? Number.MAX_SAFE_INTEGER;
    if (numA !== numB) {
      return numA - numB;
    }
    return a.id.localeCompare(b.id);
  });

  return payload.questionCount ? pool.slice(0, payload.questionCount) : pool;
}

export function scoreAttempt(
  attempt: CompetitiveAttempt,
  responses: CompetitiveAttemptResponse[],
  questionMap: Map<string, CompetitiveQuestion> | Record<string, CompetitiveQuestion>,
): ScoreAttemptResult {
  if (attempt.status === 'SUBMITTED') {
    throw new AttemptError(
      'ATTEMPT_ALREADY_SUBMITTED',
      `Attempt ${attempt.id} has already been submitted.`,
    );
  }

  const lookup =
    questionMap instanceof Map
      ? (id: string) => questionMap.get(id)
      : (id: string) => questionMap[id];

  let score = 0;
  let maxScore = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unattemptedCount = 0;
  let totalTimeMs = 0;

  const scoredResponses: CompetitiveAttemptResponse[] = responses.map((response) => {
    const question = lookup(response.questionId);
    const marks = question ? question.marks : 1;
    const negativeMarks = question ? question.negativeMarks : 0;

    maxScore += marks;
    totalTimeMs += Math.max(0, response.timeSpentMs);

    if (response.selectedOption === null) {
      unattemptedCount += 1;
      return {
        ...response,
        isCorrect: null,
      };
    }

    if (question && response.selectedOption === question.correctOption) {
      correctCount += 1;
      score += marks;
      return {
        ...response,
        isCorrect: true,
      };
    }

    incorrectCount += 1;
    score -= negativeMarks;
    return {
      ...response,
      isCorrect: false,
    };
  });

  return {
    score,
    maxScore,
    correctCount,
    incorrectCount,
    unattemptedCount,
    totalTimeMs,
    scoredResponses,
  };
}
