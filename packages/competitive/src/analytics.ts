import { CTET_SYLLABUS } from './ctet-syllabus';
import type {
  AttemptMode,
  AttemptStatus,
  CbtPaletteState,
  CompetitiveAttempt,
  CompetitiveAttemptResponse,
  CompetitiveDifficulty,
  CompetitiveQuestion,
  CtetPaperCode,
  McqOption,
  McqOptionKey,
  MistakeTag,
} from './types';

export const SLOW_QUESTION_THRESHOLD_MS = 60_000;

export const ALL_MISTAKE_TAGS: readonly MistakeTag[] = [
  'CONCEPT_GAP',
  'SILLY_MISTAKE',
  'TIME_PRESSURE',
  'MISREAD_QUESTION',
  'GUESSED_RIGHT',
  'SURE_SHOT',
] as const;

const NEGATIVE_MISTAKE_TAGS = new Set<MistakeTag>([
  'CONCEPT_GAP',
  'SILLY_MISTAKE',
  'TIME_PRESSURE',
  'MISREAD_QUESTION',
]);

const CBT_MODES = new Set<AttemptMode>(['CBT_FULL', 'CBT_SECTIONAL']);

export interface SectionBreakdownItem {
  subjectId: string;
  subjectName: string;
  shortName: string;
  total: number;
  attempted: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  score: number;
  maxScore: number;
  accuracyPct: number;
  avgTimeMs: number;
}

export interface QuestionAnalysisItem {
  responseId: string;
  questionId: string;
  position: number;
  subjectId: string;
  subjectName: string;
  chapterId: string;
  chapterName: string;
  topic: string;
  difficulty: CompetitiveDifficulty;
  stem: string;
  options: McqOption[];
  explanation: string;
  diagramUrl: string | null;
  sourceCitation: string;
  correctOption: McqOptionKey;
  selectedOption: McqOptionKey | null;
  isCorrect: boolean | null;
  outcome: 'CORRECT' | 'INCORRECT' | 'UNATTEMPTED';
  paletteState: CbtPaletteState;
  timeSpentMs: number;
  isSlow: boolean;
  visitCount: number;
  mistakeTag: MistakeTag | null;
  userNote: string | null;
  reviewedAt: string | null;
}

export interface AttemptAnalysisSummary {
  attemptId: string;
  title: string;
  mode: AttemptMode;
  paperCode: CtetPaperCode;
  status: AttemptStatus;
  submittedAt: string | null;
  overall: {
    score: number;
    maxScore: number;
    percentage: number;
    accuracyPct: number;
    totalQuestions: number;
    attempted: number;
    correctCount: number;
    incorrectCount: number;
    unattemptedCount: number;
    totalTimeMs: number;
    avgTimePerQuestionMs: number;
    slowQuestionCount: number;
  };
  sections: SectionBreakdownItem[];
  items: QuestionAnalysisItem[];
  mistakeTagCounts: Record<MistakeTag, number>;
  analyzedCount: number;
  incorrectOrUnattemptedCount: number;
}

export interface ScoreTrendPoint {
  attemptId: string;
  title: string;
  mode: AttemptMode;
  paperCode: CtetPaperCode;
  submittedAt: string;
  score: number;
  maxScore: number;
  percentage: number;
  accuracyPct: number;
  totalTimeMs: number;
}

export interface ChapterMasteryItem {
  chapterId: string;
  chapterName: string;
  subjectId: string;
  total: number;
  attempted: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  accuracyPct: number;
  avgTimeMs: number;
}

export interface SubjectMasteryItem {
  subjectId: string;
  subjectName: string;
  shortName: string;
  total: number;
  attempted: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  accuracyPct: number;
  avgTimeMs: number;
  chapters: ChapterMasteryItem[];
}

export interface CandidateProgressSummary {
  totalAttempts: number;
  cbtAttempts: number;
  topicalAttempts: number;
  overallAccuracyPct: number;
  averageScorePct: number;
  totalQuestionsAnswered: number;
  totalTimeSpentMs: number;
  scoreTrend: ScoreTrendPoint[];
  subjectMastery: SubjectMasteryItem[];
  weakestChapters: ChapterMasteryItem[];
  mistakeDistribution: Record<MistakeTag, number>;
  mistakeQuestionIds: string[];
}

function safePercent(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    return 0;
  }
  return Math.round((numerator / denominator) * 1000) / 10;
}

function safeAverage(total: number, count: number): number {
  if (count <= 0) {
    return 0;
  }
  return Math.round(total / count);
}

function createEmptyMistakeCounts(): Record<MistakeTag, number> {
  return {
    CONCEPT_GAP: 0,
    SILLY_MISTAKE: 0,
    TIME_PRESSURE: 0,
    MISREAD_QUESTION: 0,
    GUESSED_RIGHT: 0,
    SURE_SHOT: 0,
  };
}

function buildTaxonomyLookups() {
  const subjectNames = new Map<string, { name: string; shortName: string; order: number }>();
  const chapterNames = new Map<string, string>();

  CTET_SYLLABUS.forEach((subject, idx) => {
    subjectNames.set(subject.id, {
      name: subject.name,
      shortName: subject.shortName,
      order: idx,
    });
    for (const chapter of subject.chapters) {
      chapterNames.set(chapter.id, chapter.name);
    }
  });

  return { subjectNames, chapterNames };
}

export function buildAttemptAnalysis(
  attempt: CompetitiveAttempt,
  responses: CompetitiveAttemptResponse[],
  questions: CompetitiveQuestion[],
): AttemptAnalysisSummary {
  const { subjectNames, chapterNames } = buildTaxonomyLookups();
  const questionMap = new Map<string, CompetitiveQuestion>(questions.map((q) => [q.id, q]));

  const sortedResponses = [...responses].sort((a, b) => a.position - b.position);
  const mistakeTagCounts = createEmptyMistakeCounts();
  let analyzedCount = 0;
  let slowQuestionCount = 0;
  let totalTimeMs = 0;
  let totalScore = 0;
  let totalMaxScore = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unattemptedCount = 0;

  interface SectionAcc {
    subjectId: string;
    total: number;
    attempted: number;
    correct: number;
    incorrect: number;
    unattempted: number;
    score: number;
    maxScore: number;
    timeMs: number;
  }

  const sectionAccMap = new Map<string, SectionAcc>();
  const items: QuestionAnalysisItem[] = [];

  for (const response of sortedResponses) {
    const question = questionMap.get(response.questionId);
    if (!question) {
      continue;
    }

    const isSlow = response.timeSpentMs > SLOW_QUESTION_THRESHOLD_MS;
    if (isSlow) {
      slowQuestionCount += 1;
    }

    if (response.mistakeTag) {
      mistakeTagCounts[response.mistakeTag] += 1;
      analyzedCount += 1;
    }

    const timeMs = Math.max(0, response.timeSpentMs);
    totalTimeMs += timeMs;
    totalMaxScore += question.marks;

    let outcome: 'CORRECT' | 'INCORRECT' | 'UNATTEMPTED';
    let isCorrect: boolean | null = response.isCorrect;

    if (response.selectedOption === null) {
      outcome = 'UNATTEMPTED';
      isCorrect = null;
      unattemptedCount += 1;
    } else if (response.selectedOption === question.correctOption) {
      outcome = 'CORRECT';
      isCorrect = true;
      correctCount += 1;
      totalScore += question.marks;
    } else {
      outcome = 'INCORRECT';
      isCorrect = false;
      incorrectCount += 1;
      totalScore -= question.negativeMarks;
    }

    const subjectMeta = subjectNames.get(question.subjectId);
    const subjectName = subjectMeta?.name ?? question.subjectId;
    const chapterName = chapterNames.get(question.chapterId) ?? question.chapterId;

    let acc = sectionAccMap.get(question.subjectId);
    if (!acc) {
      acc = {
        subjectId: question.subjectId,
        total: 0,
        attempted: 0,
        correct: 0,
        incorrect: 0,
        unattempted: 0,
        score: 0,
        maxScore: 0,
        timeMs: 0,
      };
      sectionAccMap.set(question.subjectId, acc);
    }

    acc.total += 1;
    acc.maxScore += question.marks;
    acc.timeMs += timeMs;
    if (outcome === 'CORRECT') {
      acc.attempted += 1;
      acc.correct += 1;
      acc.score += question.marks;
    } else if (outcome === 'INCORRECT') {
      acc.attempted += 1;
      acc.incorrect += 1;
      acc.score -= question.negativeMarks;
    } else {
      acc.unattempted += 1;
    }

    items.push({
      responseId: response.id,
      questionId: question.id,
      position: response.position,
      subjectId: question.subjectId,
      subjectName,
      chapterId: question.chapterId,
      chapterName,
      topic: question.topic,
      difficulty: question.difficulty,
      stem: question.content.en.stem,
      options: question.content.en.options,
      explanation: question.content.en.explanation,
      diagramUrl: question.diagramUrl,
      sourceCitation: question.sourceCitation,
      correctOption: question.correctOption,
      selectedOption: response.selectedOption,
      isCorrect,
      outcome,
      paletteState: response.paletteState,
      timeSpentMs: timeMs,
      isSlow,
      visitCount: response.visitCount,
      mistakeTag: response.mistakeTag,
      userNote: response.userNote,
      reviewedAt: response.reviewedAt,
    });
  }

  const totalQuestions = items.length;
  const attempted = correctCount + incorrectCount;

  const sections: SectionBreakdownItem[] = Array.from(sectionAccMap.values())
    .sort((a, b) => {
      const orderA = subjectNames.get(a.subjectId)?.order ?? Number.MAX_SAFE_INTEGER;
      const orderB = subjectNames.get(b.subjectId)?.order ?? Number.MAX_SAFE_INTEGER;
      return orderA - orderB;
    })
    .map((acc) => {
      const meta = subjectNames.get(acc.subjectId);
      return {
        subjectId: acc.subjectId,
        subjectName: meta?.name ?? acc.subjectId,
        shortName: meta?.shortName ?? acc.subjectId,
        total: acc.total,
        attempted: acc.attempted,
        correct: acc.correct,
        incorrect: acc.incorrect,
        unattempted: acc.unattempted,
        score: acc.score,
        maxScore: acc.maxScore,
        accuracyPct: safePercent(acc.correct, acc.attempted),
        avgTimeMs: safeAverage(acc.timeMs, acc.total),
      };
    });

  return {
    attemptId: attempt.id,
    title: attempt.title,
    mode: attempt.mode,
    paperCode: attempt.paperCode,
    status: attempt.status,
    submittedAt: attempt.submittedAt,
    overall: {
      score: attempt.score ?? totalScore,
      maxScore: attempt.maxScore > 0 ? attempt.maxScore : totalMaxScore,
      percentage: safePercent(
        attempt.score ?? totalScore,
        attempt.maxScore > 0 ? attempt.maxScore : totalMaxScore,
      ),
      accuracyPct: safePercent(correctCount, attempted),
      totalQuestions,
      attempted,
      correctCount,
      incorrectCount,
      unattemptedCount,
      totalTimeMs,
      avgTimePerQuestionMs: safeAverage(totalTimeMs, totalQuestions),
      slowQuestionCount,
    },
    sections,
    items,
    mistakeTagCounts,
    analyzedCount,
    incorrectOrUnattemptedCount: incorrectCount + unattemptedCount,
  };
}

export function buildCandidateProgress(
  attempts: CompetitiveAttempt[],
  responsesByAttempt:
    | Map<string, CompetitiveAttemptResponse[]>
    | Record<string, CompetitiveAttemptResponse[]>,
  questions: CompetitiveQuestion[],
  opts?: { includeTopicalInTrend?: boolean; paperCode?: CtetPaperCode },
): CandidateProgressSummary {
  const submittedAttempts = attempts
    .filter(
      (a) =>
        a.status === 'SUBMITTED' &&
        (!opts?.paperCode || a.paperCode === opts.paperCode),
    )
    .sort((a, b) => {
      const timeA = a.submittedAt ?? a.startedAt;
      const timeB = b.submittedAt ?? b.startedAt;
      return timeA.localeCompare(timeB);
    });

  const mistakeDistribution = createEmptyMistakeCounts();

  if (submittedAttempts.length === 0) {
    return {
      totalAttempts: 0,
      cbtAttempts: 0,
      topicalAttempts: 0,
      overallAccuracyPct: 0,
      averageScorePct: 0,
      totalQuestionsAnswered: 0,
      totalTimeSpentMs: 0,
      scoreTrend: [],
      subjectMastery: [],
      weakestChapters: [],
      mistakeDistribution,
      mistakeQuestionIds: [],
    };
  }

  const { subjectNames, chapterNames } = buildTaxonomyLookups();
  const questionMap = new Map<string, CompetitiveQuestion>(questions.map((q) => [q.id, q]));

  const getResponses = (attemptId: string): CompetitiveAttemptResponse[] =>
    responsesByAttempt instanceof Map
      ? (responsesByAttempt.get(attemptId) ?? [])
      : (responsesByAttempt[attemptId] ?? []);

  let cbtAttempts = 0;
  let topicalAttempts = 0;
  let totalCorrect = 0;
  let totalAttempted = 0;
  let totalTimeSpentMs = 0;
  let scorePctSum = 0;

  const scoreTrend: ScoreTrendPoint[] = [];

  interface MasteryAcc {
    total: number;
    attempted: number;
    correct: number;
    incorrect: number;
    unattempted: number;
    timeMs: number;
  }

  const subjectAcc = new Map<string, MasteryAcc>();
  const chapterAcc = new Map<string, MasteryAcc & { subjectId: string }>();

  // Track latest outcome per questionId so resolved mistakes leave the retry pool
  const latestQuestionState = new Map<
    string,
    { isMistake: boolean; timestamp: string; order: number }
  >();
  let sequence = 0;

  for (const attempt of submittedAttempts) {
    if (CBT_MODES.has(attempt.mode)) {
      cbtAttempts += 1;
    } else if (attempt.mode === 'TOPICAL_PRACTICE') {
      topicalAttempts += 1;
    }

    const score = attempt.score ?? 0;
    const maxScore = attempt.maxScore;
    const percentage = safePercent(score, maxScore);
    scorePctSum += percentage;

    const attemptedInAttempt = attempt.correctCount + attempt.incorrectCount;
    const attemptAccuracyPct = safePercent(attempt.correctCount, attemptedInAttempt);
    totalTimeSpentMs += Math.max(0, attempt.totalTimeMs);

    const includeInTrend = opts?.includeTopicalInTrend === true || CBT_MODES.has(attempt.mode);
    if (includeInTrend) {
      scoreTrend.push({
        attemptId: attempt.id,
        title: attempt.title,
        mode: attempt.mode,
        paperCode: attempt.paperCode,
        submittedAt: attempt.submittedAt ?? attempt.startedAt,
        score,
        maxScore,
        percentage,
        accuracyPct: attemptAccuracyPct,
        totalTimeMs: attempt.totalTimeMs,
      });
    }

    const attemptResponses = getResponses(attempt.id);
    const attemptTimestamp = attempt.submittedAt ?? attempt.startedAt;

    for (const response of attemptResponses) {
      const question = questionMap.get(response.questionId);
      if (!question || (opts?.paperCode && question.paperCode !== opts.paperCode)) {
        continue;
      }

      if (response.mistakeTag) {
        mistakeDistribution[response.mistakeTag] += 1;
      }

      const isAttempted = response.selectedOption !== null;
      const isCorrect =
        isAttempted &&
        (response.isCorrect !== null
          ? response.isCorrect
          : response.selectedOption === question.correctOption);
      const isIncorrect = isAttempted && !isCorrect;

      if (isAttempted) {
        totalAttempted += 1;
      }
      if (isCorrect) {
        totalCorrect += 1;
      }

      const timeMs = Math.max(0, response.timeSpentMs);

      let sAcc = subjectAcc.get(question.subjectId);
      if (!sAcc) {
        sAcc = { total: 0, attempted: 0, correct: 0, incorrect: 0, unattempted: 0, timeMs: 0 };
        subjectAcc.set(question.subjectId, sAcc);
      }
      sAcc.total += 1;
      sAcc.timeMs += timeMs;
      if (isCorrect) {
        sAcc.attempted += 1;
        sAcc.correct += 1;
      } else if (isIncorrect) {
        sAcc.attempted += 1;
        sAcc.incorrect += 1;
      } else {
        sAcc.unattempted += 1;
      }

      let cAcc = chapterAcc.get(question.chapterId);
      if (!cAcc) {
        cAcc = {
          subjectId: question.subjectId,
          total: 0,
          attempted: 0,
          correct: 0,
          incorrect: 0,
          unattempted: 0,
          timeMs: 0,
        };
        chapterAcc.set(question.chapterId, cAcc);
      }
      cAcc.total += 1;
      cAcc.timeMs += timeMs;
      if (isCorrect) {
        cAcc.attempted += 1;
        cAcc.correct += 1;
      } else if (isIncorrect) {
        cAcc.attempted += 1;
        cAcc.incorrect += 1;
      } else {
        cAcc.unattempted += 1;
      }

      const hasNegativeTag =
        response.mistakeTag !== null && NEGATIVE_MISTAKE_TAGS.has(response.mistakeTag);
      if (isIncorrect || hasNegativeTag) {
        sequence += 1;
        latestQuestionState.set(question.id, {
          isMistake: true,
          timestamp: attemptTimestamp,
          order: sequence,
        });
      } else if (isCorrect) {
        sequence += 1;
        latestQuestionState.set(question.id, {
          isMistake: false,
          timestamp: attemptTimestamp,
          order: sequence,
        });
      }
    }
  }

  const allChapters: ChapterMasteryItem[] = Array.from(chapterAcc.entries()).map(
    ([chapterId, acc]) => ({
      chapterId,
      chapterName: chapterNames.get(chapterId) ?? chapterId,
      subjectId: acc.subjectId,
      total: acc.total,
      attempted: acc.attempted,
      correct: acc.correct,
      incorrect: acc.incorrect,
      unattempted: acc.unattempted,
      accuracyPct: safePercent(acc.correct, acc.attempted),
      avgTimeMs: safeAverage(acc.timeMs, acc.total),
    }),
  );

  const subjectMastery: SubjectMasteryItem[] = Array.from(subjectAcc.entries())
    .sort(([a], [b]) => {
      const orderA = subjectNames.get(a)?.order ?? Number.MAX_SAFE_INTEGER;
      const orderB = subjectNames.get(b)?.order ?? Number.MAX_SAFE_INTEGER;
      return orderA - orderB;
    })
    .map(([subjectId, acc]) => {
      const meta = subjectNames.get(subjectId);
      const chapters = allChapters
        .filter((c) => c.subjectId === subjectId)
        .sort((a, b) => a.accuracyPct - b.accuracyPct);
      return {
        subjectId,
        subjectName: meta?.name ?? subjectId,
        shortName: meta?.shortName ?? subjectId,
        total: acc.total,
        attempted: acc.attempted,
        correct: acc.correct,
        incorrect: acc.incorrect,
        unattempted: acc.unattempted,
        accuracyPct: safePercent(acc.correct, acc.attempted),
        avgTimeMs: safeAverage(acc.timeMs, acc.total),
        chapters,
      };
    });

  const weakestChapters = [...allChapters]
    .filter((c) => c.attempted > 0)
    .sort((a, b) => a.accuracyPct - b.accuracyPct || b.incorrect - a.incorrect)
    .slice(0, 5);

  const mistakeQuestionIds = Array.from(latestQuestionState.entries())
    .filter(([, state]) => state.isMistake)
    .sort((a, b) => b[1].order - a[1].order)
    .map(([questionId]) => questionId);

  return {
    totalAttempts: submittedAttempts.length,
    cbtAttempts,
    topicalAttempts,
    overallAccuracyPct: safePercent(totalCorrect, totalAttempted),
    averageScorePct: Math.round((scorePctSum / submittedAttempts.length) * 10) / 10,
    totalQuestionsAnswered: totalAttempted,
    totalTimeSpentMs,
    scoreTrend,
    subjectMastery,
    weakestChapters,
    mistakeDistribution,
    mistakeQuestionIds,
  };
}
