import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { z } from 'zod';
import {
  buildAttemptAnalysis,
  buildCandidateProgress,
  type AttemptAnalysisSummary,
  type CandidateProgressSummary,
} from './analytics';
import { CTET_EXAM_CONFIG } from './ctet-syllabus';
import { AttemptError, scoreAttempt, selectQuestionsForAttempt } from './engine';
import { buildCtetStarterSeed } from './seed-ctet';
import type {
  CompetitiveAttempt,
  CompetitiveAttemptResponse,
  CompetitiveDifficulty,
  CompetitiveExamId,
  CompetitivePaper,
  CompetitivePaperStatus,
  CompetitiveQuestion,
  CompetitiveQuestionStatus,
  CtetPaperCode,
  MistakeTag,
} from './types';
import {
  CreateAttemptPayloadSchema,
  TagMistakePayloadSchema,
  UpdateResponsePayloadSchema,
} from './validation';

export type CreateAttemptInput = z.input<typeof CreateAttemptPayloadSchema> & {
  userId: string;
  orgId?: string | null;
};

export type UpdateResponseInput = z.input<typeof UpdateResponsePayloadSchema>;

export type TagMistakeInput = z.input<typeof TagMistakePayloadSchema>;

export interface ListPapersFilter {
  examId?: CompetitiveExamId;
  paperCode?: CtetPaperCode;
  status?: CompetitivePaperStatus;
}

export interface ListQuestionsFilter {
  examId?: CompetitiveExamId;
  paperCode?: CtetPaperCode;
  paperId?: string;
  subjectId?: string;
  chapterId?: string;
  difficulty?: CompetitiveDifficulty;
  status?: CompetitiveQuestionStatus;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface AttemptBundle {
  attempt: CompetitiveAttempt;
  responses: CompetitiveAttemptResponse[];
  questions: CompetitiveQuestion[];
}

export interface SubmitAttemptResult {
  attempt: CompetitiveAttempt;
  responses: CompetitiveAttemptResponse[];
  analysis: AttemptAnalysisSummary;
}

export interface UpsertQuestionsResult {
  inserted: number;
  updated: number;
  total: number;
}

export interface CompetitiveOverviewStats {
  totalPapers: number;
  publishedPapers: number;
  totalQuestions: number;
  publishedQuestions: number;
  flaggedQuestions: number;
  totalAttempts: number;
  submittedAttempts: number;
  questionsByPaper: Record<CtetPaperCode, number>;
  questionsBySubject: Record<string, number>;
}

export interface CompetitiveRepository {
  listPapers(filter?: ListPapersFilter): Promise<CompetitivePaper[]>;
  getPaperById(paperId: string): Promise<CompetitivePaper | null>;
  upsertPaper(paper: CompetitivePaper): Promise<CompetitivePaper>;
  listQuestions(filter?: ListQuestionsFilter): Promise<CompetitiveQuestion[]>;
  getQuestionsByIds(ids: string[]): Promise<CompetitiveQuestion[]>;
  upsertQuestions(questions: CompetitiveQuestion[]): Promise<UpsertQuestionsResult>;
  createAttempt(input: CreateAttemptInput): Promise<AttemptBundle>;
  getAttemptById(attemptId: string, userId?: string): Promise<AttemptBundle | null>;
  listAttemptsByUser(
    userId: string,
    examId?: CompetitiveExamId,
  ): Promise<CompetitiveAttempt[]>;
  updateAttemptResponse(
    attemptId: string,
    userId: string,
    patch: UpdateResponseInput,
  ): Promise<CompetitiveAttemptResponse>;
  tagAttemptResponseMistake(
    attemptId: string,
    userId: string,
    input: TagMistakeInput,
  ): Promise<CompetitiveAttemptResponse>;
  submitAttempt(attemptId: string, userId: string): Promise<SubmitAttemptResult>;
  getCandidateProgress(
    userId: string,
    opts?: {
      examId?: CompetitiveExamId;
      paperCode?: CtetPaperCode;
      includeTopicalInTrend?: boolean;
    },
  ): Promise<CandidateProgressSummary>;
  getOverviewStats(examId?: CompetitiveExamId): Promise<CompetitiveOverviewStats>;
}

interface PersistedCompetitiveState {
  papers: CompetitivePaper[];
  questions: CompetitiveQuestion[];
  attempts: CompetitiveAttempt[];
  responses: CompetitiveAttemptResponse[];
}

export interface LocalCompetitiveStoreOptions {
  /** Path to JSON persistence file. Pass `null` for pure in-memory storage (default in tests). */
  filePath?: string | null;
  /** Whether to pre-seed with the CTET starter bank when empty. Defaults to `true`. */
  seed?: boolean;
}

function defaultAttemptTitle(
  paperCode: CtetPaperCode,
  mode: CompetitiveAttempt['mode'],
  paper?: CompetitivePaper,
): string {
  if (paper) {
    return paper.title;
  }
  const paperLabel = paperCode === 'PAPER_1' ? 'CTET Paper 1' : 'CTET Paper 2';
  switch (mode) {
    case 'CBT_FULL':
      return `${paperLabel} — Full CBT Mock`;
    case 'CBT_SECTIONAL':
      return `${paperLabel} — Sectional CBT`;
    case 'TOPICAL_PRACTICE':
      return `${paperLabel} — Topical Practice`;
    case 'MISTAKE_RETRY':
      return `${paperLabel} — Mistake Retry`;
  }
}

export class LocalCompetitiveStore implements CompetitiveRepository {
  private readonly filePath: string | null;
  private papers = new Map<string, CompetitivePaper>();
  private questions = new Map<string, CompetitiveQuestion>();
  private attempts = new Map<string, CompetitiveAttempt>();
  private responsesByAttempt = new Map<string, CompetitiveAttemptResponse[]>();

  constructor(options: LocalCompetitiveStoreOptions = {}) {
    this.filePath = options.filePath ?? null;
    const shouldSeed = options.seed ?? true;

    const loaded = this.loadFromDisk();
    if (!loaded && shouldSeed) {
      const seed = buildCtetStarterSeed();
      for (const paper of seed.papers) {
        this.papers.set(paper.id, paper);
      }
      for (const question of seed.questions) {
        this.questions.set(question.id, question);
      }
      this.saveToDisk();
    }
  }

  private loadFromDisk(): boolean {
    if (!this.filePath || !existsSync(this.filePath)) {
      return false;
    }
    try {
      const raw = readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedCompetitiveState>;
      for (const paper of parsed.papers ?? []) {
        this.papers.set(paper.id, paper);
      }
      for (const question of parsed.questions ?? []) {
        this.questions.set(question.id, question);
      }
      for (const attempt of parsed.attempts ?? []) {
        this.attempts.set(attempt.id, attempt);
      }
      for (const response of parsed.responses ?? []) {
        const list = this.responsesByAttempt.get(response.attemptId) ?? [];
        list.push(response);
        this.responsesByAttempt.set(response.attemptId, list);
      }
      return this.papers.size > 0 || this.questions.size > 0;
    } catch {
      return false;
    }
  }

  private saveToDisk(): void {
    if (!this.filePath) {
      return;
    }
    const dir = dirname(this.filePath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const allResponses: CompetitiveAttemptResponse[] = [];
    for (const list of this.responsesByAttempt.values()) {
      allResponses.push(...list);
    }
    const state: PersistedCompetitiveState = {
      papers: Array.from(this.papers.values()),
      questions: Array.from(this.questions.values()),
      attempts: Array.from(this.attempts.values()),
      responses: allResponses,
    };
    writeFileSync(this.filePath, JSON.stringify(state, null, 2), 'utf8');
  }

  async listPapers(filter?: ListPapersFilter): Promise<CompetitivePaper[]> {
    let items = Array.from(this.papers.values());
    if (filter?.examId) {
      items = items.filter((p) => p.examId === filter.examId);
    }
    if (filter?.paperCode) {
      items = items.filter((p) => p.paperCode === filter.paperCode);
    }
    if (filter?.status) {
      items = items.filter((p) => p.status === filter.status);
    }
    return items.sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
  }

  async getPaperById(paperId: string): Promise<CompetitivePaper | null> {
    return this.papers.get(paperId) ?? null;
  }

  async upsertPaper(paper: CompetitivePaper): Promise<CompetitivePaper> {
    const now = new Date().toISOString();
    const existing = this.papers.get(paper.id);
    const saved: CompetitivePaper = {
      ...paper,
      createdAt: existing?.createdAt ?? paper.createdAt ?? now,
      updatedAt: now,
    };
    this.papers.set(saved.id, saved);
    this.saveToDisk();
    return saved;
  }

  async listQuestions(filter?: ListQuestionsFilter): Promise<CompetitiveQuestion[]> {
    let items = Array.from(this.questions.values());
    if (filter?.examId) {
      items = items.filter((q) => q.examId === filter.examId);
    }
    if (filter?.paperCode) {
      items = items.filter((q) => q.paperCode === filter.paperCode);
    }
    if (filter?.paperId) {
      items = items.filter((q) => q.paperId === filter.paperId);
    }
    if (filter?.subjectId) {
      items = items.filter((q) => q.subjectId === filter.subjectId);
    }
    if (filter?.chapterId) {
      items = items.filter((q) => q.chapterId === filter.chapterId);
    }
    if (filter?.difficulty) {
      items = items.filter((q) => q.difficulty === filter.difficulty);
    }
    if (filter?.status) {
      items = items.filter((q) => q.status === filter.status);
    }
    if (filter?.search) {
      const needle = filter.search.trim().toLowerCase();
      if (needle.length > 0) {
        items = items.filter(
          (q) =>
            q.content.en.stem.toLowerCase().includes(needle) ||
            q.topic.toLowerCase().includes(needle) ||
            q.subjectId.toLowerCase().includes(needle),
        );
      }
    }

    items.sort(
      (a, b) =>
        (a.questionNumber ?? Number.MAX_SAFE_INTEGER) -
          (b.questionNumber ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id),
    );

    const offset = filter?.offset ?? 0;
    const sliced = offset > 0 ? items.slice(offset) : items;
    return filter?.limit !== undefined ? sliced.slice(0, filter.limit) : sliced;
  }

  async getQuestionsByIds(ids: string[]): Promise<CompetitiveQuestion[]> {
    const result: CompetitiveQuestion[] = [];
    for (const id of ids) {
      const q = this.questions.get(id);
      if (q) {
        result.push(q);
      }
    }
    return result;
  }

  async upsertQuestions(questions: CompetitiveQuestion[]): Promise<UpsertQuestionsResult> {
    let inserted = 0;
    let updated = 0;
    const now = new Date().toISOString();

    for (const q of questions) {
      const existing = this.questions.get(q.id);
      if (existing) {
        updated += 1;
      } else {
        inserted += 1;
      }
      this.questions.set(q.id, {
        ...q,
        createdAt: existing?.createdAt ?? q.createdAt ?? now,
        updatedAt: now,
      });
    }

    this.saveToDisk();
    return { inserted, updated, total: questions.length };
  }

  async createAttempt(input: CreateAttemptInput): Promise<AttemptBundle> {
    const parsed = CreateAttemptPayloadSchema.safeParse(input);
    if (!parsed.success) {
      throw new AttemptError(
        'INVALID_PAYLOAD',
        parsed.error.issues.map((i) => i.message).join('; '),
      );
    }
    const payload = parsed.data;

    let mistakeQuestionIds: string[] | undefined;
    if (payload.mode === 'MISTAKE_RETRY') {
      mistakeQuestionIds = await this.collectMistakeQuestionIds(
        input.userId,
        payload.examId,
        payload.mistakeTags,
      );
    }

    const selectedQuestions = selectQuestionsForAttempt(
      Array.from(this.questions.values()),
      {
        examId: payload.examId,
        mode: payload.mode,
        paperCode: payload.paperCode,
        paperId: payload.paperId,
        stream: payload.stream,
        subjectIds: payload.subjectIds,
        chapterIds: payload.chapterIds,
        difficulty: payload.difficulty,
        mistakeTags: payload.mistakeTags,
        questionCount: payload.questionCount,
        mistakeQuestionIds,
      },
    );

    const paper = payload.paperId ? this.papers.get(payload.paperId) : undefined;
    const durationMinutes =
      payload.durationMinutes ??
      paper?.durationMinutes ??
      (payload.mode === 'CBT_FULL'
        ? CTET_EXAM_CONFIG.durationMinutes
        : Math.max(10, selectedQuestions.length));

    const attemptId = randomUUID();
    const now = new Date().toISOString();
    const maxScore = selectedQuestions.reduce((sum, q) => sum + q.marks, 0);

    const attempt: CompetitiveAttempt = {
      id: attemptId,
      userId: input.userId,
      examId: payload.examId,
      mode: payload.mode,
      paperId: payload.paperId ?? null,
      paperCode: payload.paperCode,
      title: payload.title ?? defaultAttemptTitle(payload.paperCode, payload.mode, paper),
      config: {
        stream: payload.stream,
        subjectIds: payload.subjectIds,
        chapterIds: payload.chapterIds,
        difficulty: payload.difficulty,
        mistakeTags: payload.mistakeTags,
        durationMinutes,
      },
      status: 'IN_PROGRESS',
      startedAt: now,
      submittedAt: null,
      totalTimeMs: 0,
      score: null,
      maxScore,
      correctCount: 0,
      incorrectCount: 0,
      unattemptedCount: selectedQuestions.length,
      orgId: input.orgId ?? null,
    };

    const responses: CompetitiveAttemptResponse[] = selectedQuestions.map((q, idx) => ({
      id: randomUUID(),
      attemptId,
      questionId: q.id,
      position: idx + 1,
      selectedOption: null,
      isCorrect: null,
      paletteState: 'NOT_VISITED',
      timeSpentMs: 0,
      visitCount: 0,
      mistakeTag: null,
      userNote: null,
      reviewedAt: null,
    }));

    this.attempts.set(attemptId, attempt);
    this.responsesByAttempt.set(attemptId, responses);
    this.saveToDisk();

    return {
      attempt: { ...attempt },
      responses: responses.map((r) => ({ ...r })),
      questions: selectedQuestions,
    };
  }

  async getAttemptById(attemptId: string, userId?: string): Promise<AttemptBundle | null> {
    const attempt = this.attempts.get(attemptId);
    if (!attempt) {
      return null;
    }
    if (userId && attempt.userId !== userId) {
      throw new AttemptError('FORBIDDEN', 'You do not have access to this attempt.');
    }
    const responses = this.responsesByAttempt.get(attemptId) ?? [];
    const questions = await this.getQuestionsByIds(responses.map((r) => r.questionId));
    return {
      attempt: { ...attempt },
      responses: responses.map((r) => ({ ...r })),
      questions,
    };
  }

  async listAttemptsByUser(
    userId: string,
    examId?: CompetitiveExamId,
  ): Promise<CompetitiveAttempt[]> {
    let items = Array.from(this.attempts.values()).filter((a) => a.userId === userId);
    if (examId) {
      items = items.filter((a) => a.examId === examId);
    }
    return items
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .map((a) => ({ ...a }));
  }

  async updateAttemptResponse(
    attemptId: string,
    userId: string,
    patch: UpdateResponseInput,
  ): Promise<CompetitiveAttemptResponse> {
    const parsed = UpdateResponsePayloadSchema.safeParse(patch);
    if (!parsed.success) {
      throw new AttemptError(
        'INVALID_PAYLOAD',
        parsed.error.issues.map((i) => i.message).join('; '),
      );
    }

    const attempt = this.attempts.get(attemptId);
    if (!attempt) {
      throw new AttemptError('NOT_FOUND', `Attempt ${attemptId} not found.`);
    }
    if (attempt.userId !== userId) {
      throw new AttemptError('FORBIDDEN', 'You do not have access to this attempt.');
    }
    if (attempt.status === 'SUBMITTED') {
      throw new AttemptError(
        'ATTEMPT_ALREADY_SUBMITTED',
        `Attempt ${attemptId} has already been submitted and cannot be modified.`,
      );
    }

    const responses = this.responsesByAttempt.get(attemptId) ?? [];
    const idx = responses.findIndex((r) => r.questionId === parsed.data.questionId);
    if (idx === -1) {
      throw new AttemptError(
        'NOT_FOUND',
        `Question ${parsed.data.questionId} is not part of attempt ${attemptId}.`,
      );
    }

    const current = responses[idx];
    const nextTimeSpentMs =
      parsed.data.timeSpentMs !== undefined
        ? parsed.data.timeSpentMs
        : current.timeSpentMs + (parsed.data.timeSpentMsDelta ?? 0);
    const nextVisitCount =
      parsed.data.visitCount !== undefined
        ? parsed.data.visitCount
        : current.visitCount + (parsed.data.visitCountDelta ?? 0);

    const updated: CompetitiveAttemptResponse = {
      ...current,
      selectedOption:
        parsed.data.selectedOption !== undefined
          ? parsed.data.selectedOption
          : current.selectedOption,
      paletteState: parsed.data.paletteState ?? current.paletteState,
      timeSpentMs: nextTimeSpentMs,
      visitCount: nextVisitCount,
    };

    responses[idx] = updated;
    this.saveToDisk();
    return { ...updated };
  }

  async tagAttemptResponseMistake(
    attemptId: string,
    userId: string,
    input: TagMistakeInput,
  ): Promise<CompetitiveAttemptResponse> {
    const parsed = TagMistakePayloadSchema.safeParse(input);
    if (!parsed.success) {
      throw new AttemptError(
        'INVALID_PAYLOAD',
        parsed.error.issues.map((i) => i.message).join('; '),
      );
    }

    const attempt = this.attempts.get(attemptId);
    if (!attempt) {
      throw new AttemptError('NOT_FOUND', `Attempt ${attemptId} not found.`);
    }
    if (attempt.userId !== userId) {
      throw new AttemptError('FORBIDDEN', 'You do not have access to this attempt.');
    }

    const responses = this.responsesByAttempt.get(attemptId) ?? [];
    const idx = responses.findIndex((r) => r.questionId === parsed.data.questionId);
    if (idx === -1) {
      throw new AttemptError(
        'NOT_FOUND',
        `Question ${parsed.data.questionId} is not part of attempt ${attemptId}.`,
      );
    }

    const current = responses[idx];
    const nextMistakeTag =
      parsed.data.mistakeTag !== undefined ? parsed.data.mistakeTag : current.mistakeTag;
    const nextUserNote =
      parsed.data.userNote !== undefined ? parsed.data.userNote : current.userNote;
    const hasReview =
      nextMistakeTag !== null ||
      (nextUserNote !== null && nextUserNote.trim().length > 0);
    const updated: CompetitiveAttemptResponse = {
      ...current,
      mistakeTag: nextMistakeTag,
      userNote: nextUserNote,
      reviewedAt: hasReview ? new Date().toISOString() : null,
    };

    responses[idx] = updated;
    this.saveToDisk();
    return { ...updated };
  }

  async submitAttempt(attemptId: string, userId: string): Promise<SubmitAttemptResult> {
    const attempt = this.attempts.get(attemptId);
    if (!attempt) {
      throw new AttemptError('NOT_FOUND', `Attempt ${attemptId} not found.`);
    }
    if (attempt.userId !== userId) {
      throw new AttemptError('FORBIDDEN', 'You do not have access to this attempt.');
    }
    if (attempt.status === 'SUBMITTED') {
      throw new AttemptError(
        'ATTEMPT_ALREADY_SUBMITTED',
        `Attempt ${attemptId} has already been submitted.`,
      );
    }

    const responses = this.responsesByAttempt.get(attemptId) ?? [];
    const scored = scoreAttempt(attempt, responses, this.questions);

    const finalizedAttempt: CompetitiveAttempt = {
      ...attempt,
      status: 'SUBMITTED',
      submittedAt: new Date().toISOString(),
      score: scored.score,
      maxScore: scored.maxScore,
      correctCount: scored.correctCount,
      incorrectCount: scored.incorrectCount,
      unattemptedCount: scored.unattemptedCount,
      totalTimeMs: scored.totalTimeMs,
    };

    this.attempts.set(attemptId, finalizedAttempt);
    this.responsesByAttempt.set(attemptId, scored.scoredResponses);
    this.saveToDisk();

    const questions = await this.getQuestionsByIds(
      scored.scoredResponses.map((r) => r.questionId),
    );
    const analysis = buildAttemptAnalysis(
      finalizedAttempt,
      scored.scoredResponses,
      questions,
    );

    return {
      attempt: { ...finalizedAttempt },
      responses: scored.scoredResponses.map((r) => ({ ...r })),
      analysis,
    };
  }

  async getCandidateProgress(
    userId: string,
    opts?: {
      examId?: CompetitiveExamId;
      paperCode?: CtetPaperCode;
      includeTopicalInTrend?: boolean;
    },
  ): Promise<CandidateProgressSummary> {
    let userAttempts = await this.listAttemptsByUser(userId, opts?.examId);
    if (opts?.paperCode) {
      userAttempts = userAttempts.filter((a) => a.paperCode === opts.paperCode);
    }
    const subsetResponses = new Map<string, CompetitiveAttemptResponse[]>();
    for (const attempt of userAttempts) {
      subsetResponses.set(attempt.id, this.responsesByAttempt.get(attempt.id) ?? []);
    }
    return buildCandidateProgress(
      userAttempts,
      subsetResponses,
      Array.from(this.questions.values()),
      {
        includeTopicalInTrend: opts?.includeTopicalInTrend,
        paperCode: opts?.paperCode,
      },
    );
  }

  async getOverviewStats(examId?: CompetitiveExamId): Promise<CompetitiveOverviewStats> {
    const papers = await this.listPapers(examId ? { examId } : undefined);
    const questions = await this.listQuestions(examId ? { examId } : undefined);
    const attempts = Array.from(this.attempts.values()).filter(
      (a) => !examId || a.examId === examId,
    );

    const questionsByPaper: Record<CtetPaperCode, number> = {
      PAPER_1: 0,
      PAPER_2: 0,
    };
    const questionsBySubject: Record<string, number> = {};

    let publishedQuestions = 0;
    let flaggedQuestions = 0;

    for (const q of questions) {
      questionsByPaper[q.paperCode] = (questionsByPaper[q.paperCode] ?? 0) + 1;
      questionsBySubject[q.subjectId] = (questionsBySubject[q.subjectId] ?? 0) + 1;
      if (q.status === 'PUBLISHED') {
        publishedQuestions += 1;
      } else if (q.status === 'FLAGGED') {
        flaggedQuestions += 1;
      }
    }

    return {
      totalPapers: papers.length,
      publishedPapers: papers.filter((p) => p.status === 'PUBLISHED').length,
      totalQuestions: questions.length,
      publishedQuestions,
      flaggedQuestions,
      totalAttempts: attempts.length,
      submittedAttempts: attempts.filter((a) => a.status === 'SUBMITTED').length,
      questionsByPaper,
      questionsBySubject,
    };
  }

  private async collectMistakeQuestionIds(
    userId: string,
    examId: CompetitiveExamId,
    mistakeTags?: MistakeTag[],
  ): Promise<string[]> {
    if (mistakeTags && mistakeTags.length > 0) {
      const tagSet = new Set(mistakeTags);
      const userAttempts = (await this.listAttemptsByUser(userId, examId)).filter(
        (a) => a.status === 'SUBMITTED',
      );
      const matchedIds: string[] = [];
      const seen = new Set<string>();
      for (const attempt of userAttempts) {
        const responses = this.responsesByAttempt.get(attempt.id) ?? [];
        for (const r of responses) {
          if (r.mistakeTag && tagSet.has(r.mistakeTag) && !seen.has(r.questionId)) {
            seen.add(r.questionId);
            matchedIds.push(r.questionId);
          }
        }
      }
      return matchedIds;
    }

    const progress = await this.getCandidateProgress(userId, { examId });
    return progress.mistakeQuestionIds;
  }
}

let singletonStore: LocalCompetitiveStore | null = null;

export function getLocalCompetitiveStore(): LocalCompetitiveStore {
  if (!singletonStore) {
    const isTest = process.env.NODE_ENV === 'test';
    const filePath = isTest
      ? null
      : resolve(process.cwd(), '.paperforge-competitive-dev.json');
    singletonStore = new LocalCompetitiveStore({ filePath });
  }
  return singletonStore;
}
