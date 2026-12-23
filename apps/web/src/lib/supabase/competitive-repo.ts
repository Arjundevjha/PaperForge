import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  AttemptError,
  CTET_EXAM_CONFIG,
  CreateAttemptPayloadSchema,
  TagMistakePayloadSchema,
  UpdateResponsePayloadSchema,
  buildAttemptAnalysis,
  buildCandidateProgress,
  getLocalCompetitiveStore,
  scoreAttempt,
  selectQuestionsForAttempt,
  type AttemptBundle,
  type CandidateProgressSummary,
  type CompetitiveAttempt,
  type CompetitiveAttemptConfig,
  type CompetitiveAttemptResponse,
  type CompetitiveExamId,
  type CompetitiveOverviewStats,
  type CompetitivePaper,
  type CompetitiveQuestion,
  type CompetitiveRepository,
  type CreateAttemptInput,
  type CtetPaperCode,
  type ListPapersFilter,
  type ListQuestionsFilter,
  type LocalizedQuestionContent,
  type MistakeTag,
  type SubmitAttemptResult,
  type TagMistakeInput,
  type UpdateResponseInput,
  type UpsertQuestionsResult,
} from '@paperforge/competitive';
import { getSupabaseAdmin } from './admin';

interface PaperRow {
  id: string;
  exam_id: string;
  paper_code: string;
  title: string;
  cycle: string;
  year: number;
  shift: string | null;
  set_code: string | null;
  total_questions: number;
  duration_minutes: number;
  is_official_pyq: boolean;
  status: string;
  org_id: string | null;
  created_at: string;
  updated_at: string;
}

interface QuestionRow {
  id: string;
  exam_id: string;
  paper_id: string | null;
  paper_code: string;
  subject_id: string;
  chapter_id: string;
  topic: string;
  question_number: number | null;
  question_type: string;
  difficulty: string;
  marks: number;
  negative_marks: number;
  content: LocalizedQuestionContent;
  correct_option: string;
  diagram_url: string | null;
  source_citation: string;
  text_hash: string;
  status: string;
  org_id: string | null;
  created_at: string;
  updated_at: string;
}

interface AttemptRow {
  id: string;
  user_id: string;
  exam_id: string;
  mode: string;
  paper_id: string | null;
  paper_code: string;
  title: string;
  config: CompetitiveAttemptConfig;
  status: string;
  started_at: string;
  submitted_at: string | null;
  total_time_ms: number;
  score: number | null;
  max_score: number;
  correct_count: number;
  incorrect_count: number;
  unattempted_count: number;
  org_id: string | null;
}

interface ResponseRow {
  id: string;
  attempt_id: string;
  question_id: string;
  position: number;
  selected_option: string | null;
  is_correct: boolean | null;
  palette_state: string;
  time_spent_ms: number;
  visit_count: number;
  mistake_tag: string | null;
  user_note: string | null;
  reviewed_at: string | null;
}

function mapPaperRow(row: PaperRow): CompetitivePaper {
  return {
    id: row.id,
    examId: row.exam_id as CompetitiveExamId,
    paperCode: row.paper_code as CtetPaperCode,
    title: row.title,
    cycle: row.cycle,
    year: row.year,
    shift: row.shift,
    setCode: row.set_code,
    totalQuestions: row.total_questions,
    durationMinutes: row.duration_minutes,
    isOfficialPyq: row.is_official_pyq,
    status: row.status as CompetitivePaper['status'],
    orgId: row.org_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toPaperRow(paper: CompetitivePaper): PaperRow {
  return {
    id: paper.id,
    exam_id: paper.examId,
    paper_code: paper.paperCode,
    title: paper.title,
    cycle: paper.cycle,
    year: paper.year,
    shift: paper.shift,
    set_code: paper.setCode,
    total_questions: paper.totalQuestions,
    duration_minutes: paper.durationMinutes,
    is_official_pyq: paper.isOfficialPyq,
    status: paper.status,
    org_id: paper.orgId,
    created_at: paper.createdAt,
    updated_at: paper.updatedAt,
  };
}

function mapQuestionRow(row: QuestionRow): CompetitiveQuestion {
  return {
    id: row.id,
    examId: row.exam_id as CompetitiveExamId,
    paperId: row.paper_id,
    paperCode: row.paper_code as CtetPaperCode,
    subjectId: row.subject_id,
    chapterId: row.chapter_id,
    topic: row.topic,
    questionNumber: row.question_number,
    questionType: row.question_type as CompetitiveQuestion['questionType'],
    difficulty: row.difficulty as CompetitiveQuestion['difficulty'],
    marks: Number(row.marks),
    negativeMarks: Number(row.negative_marks),
    content: row.content,
    correctOption: row.correct_option as CompetitiveQuestion['correctOption'],
    diagramUrl: row.diagram_url,
    sourceCitation: row.source_citation,
    textHash: row.text_hash,
    status: row.status as CompetitiveQuestion['status'],
    orgId: row.org_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toQuestionRow(q: CompetitiveQuestion): QuestionRow {
  return {
    id: q.id,
    exam_id: q.examId,
    paper_id: q.paperId,
    paper_code: q.paperCode,
    subject_id: q.subjectId,
    chapter_id: q.chapterId,
    topic: q.topic,
    question_number: q.questionNumber,
    question_type: q.questionType,
    difficulty: q.difficulty,
    marks: q.marks,
    negative_marks: q.negativeMarks,
    content: q.content,
    correct_option: q.correctOption,
    diagram_url: q.diagramUrl,
    source_citation: q.sourceCitation,
    text_hash: q.textHash,
    status: q.status,
    org_id: q.orgId,
    created_at: q.createdAt,
    updated_at: q.updatedAt,
  };
}

function mapAttemptRow(row: AttemptRow): CompetitiveAttempt {
  return {
    id: row.id,
    userId: row.user_id,
    examId: row.exam_id as CompetitiveExamId,
    mode: row.mode as CompetitiveAttempt['mode'],
    paperId: row.paper_id,
    paperCode: row.paper_code as CtetPaperCode,
    title: row.title,
    config: row.config,
    status: row.status as CompetitiveAttempt['status'],
    startedAt: row.started_at,
    submittedAt: row.submitted_at,
    totalTimeMs: row.total_time_ms,
    score: row.score !== null ? Number(row.score) : null,
    maxScore: Number(row.max_score),
    correctCount: row.correct_count,
    incorrectCount: row.incorrect_count,
    unattemptedCount: row.unattempted_count,
    orgId: row.org_id,
  };
}

function toAttemptRow(a: CompetitiveAttempt): AttemptRow {
  return {
    id: a.id,
    user_id: a.userId,
    exam_id: a.examId,
    mode: a.mode,
    paper_id: a.paperId,
    paper_code: a.paperCode,
    title: a.title,
    config: a.config,
    status: a.status,
    started_at: a.startedAt,
    submitted_at: a.submittedAt,
    total_time_ms: a.totalTimeMs,
    score: a.score,
    max_score: a.maxScore,
    correct_count: a.correctCount,
    incorrect_count: a.incorrectCount,
    unattempted_count: a.unattemptedCount,
    org_id: a.orgId,
  };
}

function mapResponseRow(row: ResponseRow): CompetitiveAttemptResponse {
  return {
    id: row.id,
    attemptId: row.attempt_id,
    questionId: row.question_id,
    position: row.position,
    selectedOption: row.selected_option as CompetitiveAttemptResponse['selectedOption'],
    isCorrect: row.is_correct,
    paletteState: row.palette_state as CompetitiveAttemptResponse['paletteState'],
    timeSpentMs: row.time_spent_ms,
    visitCount: row.visit_count,
    mistakeTag: row.mistake_tag as MistakeTag | null,
    userNote: row.user_note,
    reviewedAt: row.reviewed_at,
  };
}

function toResponseRow(r: CompetitiveAttemptResponse): ResponseRow {
  return {
    id: r.id,
    attempt_id: r.attemptId,
    question_id: r.questionId,
    position: r.position,
    selected_option: r.selectedOption,
    is_correct: r.isCorrect,
    palette_state: r.paletteState,
    time_spent_ms: r.timeSpentMs,
    visit_count: r.visitCount,
    mistake_tag: r.mistakeTag,
    user_note: r.userNote,
    reviewed_at: r.reviewedAt,
  };
}

function defaultAttemptTitle(
  paperCode: CtetPaperCode,
  mode: CompetitiveAttempt['mode'],
  paper?: CompetitivePaper | null,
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

const POSTGREST_PAGE_SIZE = 1000;

async function fetchAllPaginated<TRow>(
  buildQuery: () => any,
  errorContext: string,
): Promise<TRow[]> {
  const all: TRow[] = [];
  let from = 0;

  while (true) {
    let query = buildQuery();
    const hasRange = typeof query.range === 'function';
    if (hasRange) {
      query = query.range(from, from + POSTGREST_PAGE_SIZE - 1);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`${errorContext}: ${error.message}`);
    }

    const page = (data ?? []) as TRow[];
    all.push(...page);

    if (!hasRange || page.length < POSTGREST_PAGE_SIZE) {
      break;
    }
    from += POSTGREST_PAGE_SIZE;
  }

  return all;
}

export class SupabaseCompetitiveRepository implements CompetitiveRepository {
  constructor(private readonly client: SupabaseClient) {}

  async listPapers(filter?: ListPapersFilter): Promise<CompetitivePaper[]> {
    let query = this.client.from('competitive_papers').select('*');
    if (filter?.examId) query = query.eq('exam_id', filter.examId);
    if (filter?.paperCode) query = query.eq('paper_code', filter.paperCode);
    if (filter?.status) query = query.eq('status', filter.status);
    query = query.order('year', { ascending: false }).order('title', { ascending: true });

    const { data, error } = await query;
    if (error) throw new Error(`Failed to list competitive papers: ${error.message}`);
    return ((data ?? []) as PaperRow[]).map(mapPaperRow);
  }

  async getPaperById(paperId: string): Promise<CompetitivePaper | null> {
    const { data, error } = await this.client
      .from('competitive_papers')
      .select('*')
      .eq('id', paperId)
      .maybeSingle();
    if (error) throw new Error(`Failed to fetch competitive paper: ${error.message}`);
    return data ? mapPaperRow(data as PaperRow) : null;
  }

  async upsertPaper(paper: CompetitivePaper): Promise<CompetitivePaper> {
    const now = new Date().toISOString();
    const row = toPaperRow({
      ...paper,
      createdAt: paper.createdAt || now,
      updatedAt: now,
    });
    const { data, error } = await this.client
      .from('competitive_papers')
      .upsert(row, { onConflict: 'id' })
      .select('*')
      .single();
    if (error) throw new Error(`Failed to upsert competitive paper: ${error.message}`);
    return mapPaperRow(data as PaperRow);
  }

  async listQuestions(filter?: ListQuestionsFilter): Promise<CompetitiveQuestion[]> {
    const rows = await fetchAllPaginated<QuestionRow>(() => {
      let query = this.client.from('competitive_questions').select('*');
      if (filter?.examId) query = query.eq('exam_id', filter.examId);
      if (filter?.paperCode) query = query.eq('paper_code', filter.paperCode);
      if (filter?.paperId) query = query.eq('paper_id', filter.paperId);
      if (filter?.subjectId) query = query.eq('subject_id', filter.subjectId);
      if (filter?.chapterId) query = query.eq('chapter_id', filter.chapterId);
      if (filter?.difficulty) query = query.eq('difficulty', filter.difficulty);
      if (filter?.status) query = query.eq('status', filter.status);

      return query
        .order('question_number', { ascending: true, nullsFirst: false })
        .order('id', { ascending: true });
    }, 'Failed to list competitive questions');

    let items = rows.map(mapQuestionRow);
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

    const offset = filter?.offset ?? 0;
    const sliced = offset > 0 ? items.slice(offset) : items;
    return filter?.limit !== undefined ? sliced.slice(0, filter.limit) : sliced;
  }

  async getQuestionsByIds(ids: string[]): Promise<CompetitiveQuestion[]> {
    if (ids.length === 0) return [];
    const { data, error } = await this.client
      .from('competitive_questions')
      .select('*')
      .in('id', ids);
    if (error) throw new Error(`Failed to fetch competitive questions by IDs: ${error.message}`);

    const byId = new Map<string, CompetitiveQuestion>();
    for (const row of (data ?? []) as QuestionRow[]) {
      const q = mapQuestionRow(row);
      byId.set(q.id, q);
    }

    const ordered: CompetitiveQuestion[] = [];
    for (const id of ids) {
      const found = byId.get(id);
      if (found) ordered.push(found);
    }
    return ordered;
  }

  async upsertQuestions(questions: CompetitiveQuestion[]): Promise<UpsertQuestionsResult> {
    if (questions.length === 0) {
      return { inserted: 0, updated: 0, total: 0 };
    }

    const ids = questions.map((q) => q.id);
    const { data: existingData, error: existingErr } = await this.client
      .from('competitive_questions')
      .select('id')
      .in('id', ids);
    if (existingErr) {
      throw new Error(`Failed to check existing competitive questions: ${existingErr.message}`);
    }
    const existingIds = new Set((existingData ?? []).map((r: { id: string }) => r.id));

    const now = new Date().toISOString();
    const rows = questions.map((q) =>
      toQuestionRow({
        ...q,
        createdAt: q.createdAt || now,
        updatedAt: now,
      }),
    );

    const { error } = await this.client
      .from('competitive_questions')
      .upsert(rows, { onConflict: 'id' });
    if (error) throw new Error(`Failed to upsert competitive questions: ${error.message}`);

    let updated = 0;
    let inserted = 0;
    for (const q of questions) {
      if (existingIds.has(q.id)) updated += 1;
      else inserted += 1;
    }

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

    const pool = await this.listQuestions({
      examId: payload.examId,
      paperCode: payload.paperCode,
      status: 'PUBLISHED',
    });

    const selectedQuestions = selectQuestionsForAttempt(pool, {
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
    });

    const paper = payload.paperId ? await this.getPaperById(payload.paperId) : null;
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

    const { error: attemptErr } = await this.client
      .from('competitive_attempts')
      .insert(toAttemptRow(attempt));
    if (attemptErr) {
      throw new Error(`Failed to create competitive attempt: ${attemptErr.message}`);
    }

    const { error: respErr } = await this.client
      .from('competitive_attempt_responses')
      .insert(responses.map(toResponseRow));
    if (respErr) {
      await this.client
        .from('competitive_attempts')
        .delete()
        .eq('id', attemptId);
      throw new Error(`Failed to create competitive attempt responses: ${respErr.message}`);
    }

    return { attempt, responses, questions: selectedQuestions };
  }

  async getAttemptById(attemptId: string, userId?: string): Promise<AttemptBundle | null> {
    const { data: attemptData, error: attemptErr } = await this.client
      .from('competitive_attempts')
      .select('*')
      .eq('id', attemptId)
      .maybeSingle();
    if (attemptErr) {
      throw new Error(`Failed to fetch competitive attempt: ${attemptErr.message}`);
    }
    if (!attemptData) return null;

    const attempt = mapAttemptRow(attemptData as AttemptRow);
    if (userId && attempt.userId !== userId) {
      throw new AttemptError('FORBIDDEN', 'You do not have access to this attempt.');
    }

    const { data: respData, error: respErr } = await this.client
      .from('competitive_attempt_responses')
      .select('*')
      .eq('attempt_id', attemptId)
      .order('position', { ascending: true });
    if (respErr) {
      throw new Error(`Failed to fetch competitive attempt responses: ${respErr.message}`);
    }

    const responses = ((respData ?? []) as ResponseRow[]).map(mapResponseRow);
    const questions = await this.getQuestionsByIds(responses.map((r) => r.questionId));
    return { attempt, responses, questions };
  }

  async listAttemptsByUser(
    userId: string,
    examId?: CompetitiveExamId,
  ): Promise<CompetitiveAttempt[]> {
    let query = this.client
      .from('competitive_attempts')
      .select('*')
      .eq('user_id', userId);
    if (examId) query = query.eq('exam_id', examId);
    query = query.order('started_at', { ascending: false });

    const { data, error } = await query;
    if (error) throw new Error(`Failed to list competitive attempts: ${error.message}`);
    return ((data ?? []) as AttemptRow[]).map(mapAttemptRow);
  }

  private async loadOwnedAttemptAndResponse(
    attemptId: string,
    userId: string,
    questionId: string,
    opts?: { requireInProgress?: boolean },
  ): Promise<CompetitiveAttemptResponse> {
    const { data: attemptData, error: attemptErr } = await this.client
      .from('competitive_attempts')
      .select('id, user_id, status')
      .eq('id', attemptId)
      .maybeSingle();
    if (attemptErr) {
      throw new Error(`Failed to fetch competitive attempt: ${attemptErr.message}`);
    }
    if (!attemptData) {
      throw new AttemptError('NOT_FOUND', `Attempt ${attemptId} not found.`);
    }
    const attemptMeta = attemptData as { id: string; user_id: string; status: string };
    if (attemptMeta.user_id !== userId) {
      throw new AttemptError('FORBIDDEN', 'You do not have access to this attempt.');
    }
    if (opts?.requireInProgress && attemptMeta.status === 'SUBMITTED') {
      throw new AttemptError(
        'ATTEMPT_ALREADY_SUBMITTED',
        `Attempt ${attemptId} has already been submitted and cannot be modified.`,
      );
    }

    const { data: respData, error: respErr } = await this.client
      .from('competitive_attempt_responses')
      .select('*')
      .eq('attempt_id', attemptId)
      .eq('question_id', questionId)
      .maybeSingle();
    if (respErr) {
      throw new Error(`Failed to fetch attempt response: ${respErr.message}`);
    }
    if (!respData) {
      throw new AttemptError(
        'NOT_FOUND',
        `Question ${questionId} is not part of attempt ${attemptId}.`,
      );
    }
    return mapResponseRow(respData as ResponseRow);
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

    const current = await this.loadOwnedAttemptAndResponse(
      attemptId,
      userId,
      parsed.data.questionId,
      { requireInProgress: true },
    );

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

    const { data, error } = await this.client
      .from('competitive_attempt_responses')
      .update({
        selected_option: updated.selectedOption,
        palette_state: updated.paletteState,
        time_spent_ms: updated.timeSpentMs,
        visit_count: updated.visitCount,
      })
      .eq('id', current.id)
      .select('*')
      .single();
    if (error) {
      throw new Error(`Failed to update attempt response: ${error.message}`);
    }
    return mapResponseRow(data as ResponseRow);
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

    const current = await this.loadOwnedAttemptAndResponse(
      attemptId,
      userId,
      parsed.data.questionId,
    );

    const nextMistakeTag =
      parsed.data.mistakeTag !== undefined ? parsed.data.mistakeTag : current.mistakeTag;
    const nextUserNote =
      parsed.data.userNote !== undefined ? parsed.data.userNote : current.userNote;
    const hasReview =
      nextMistakeTag !== null ||
      (nextUserNote !== null && nextUserNote.trim().length > 0);
    const nextReviewedAt = hasReview ? new Date().toISOString() : null;

    const { data, error } = await this.client
      .from('competitive_attempt_responses')
      .update({
        mistake_tag: nextMistakeTag,
        user_note: nextUserNote,
        reviewed_at: nextReviewedAt,
      })
      .eq('id', current.id)
      .select('*')
      .single();
    if (error) {
      throw new Error(`Failed to tag attempt response mistake: ${error.message}`);
    }
    return mapResponseRow(data as ResponseRow);
  }

  async submitAttempt(attemptId: string, userId: string): Promise<SubmitAttemptResult> {
    const bundle = await this.getAttemptById(attemptId, userId);
    if (!bundle) {
      throw new AttemptError('NOT_FOUND', `Attempt ${attemptId} not found.`);
    }
    if (bundle.attempt.status === 'SUBMITTED') {
      throw new AttemptError(
        'ATTEMPT_ALREADY_SUBMITTED',
        `Attempt ${attemptId} has already been submitted.`,
      );
    }

    const questionsById = new Map(bundle.questions.map((q) => [q.id, q]));
    const scored = scoreAttempt(bundle.attempt, bundle.responses, questionsById);
    const submittedAt = new Date().toISOString();

    const finalizedAttempt: CompetitiveAttempt = {
      ...bundle.attempt,
      status: 'SUBMITTED',
      submittedAt,
      score: scored.score,
      maxScore: scored.maxScore,
      correctCount: scored.correctCount,
      incorrectCount: scored.incorrectCount,
      unattemptedCount: scored.unattemptedCount,
      totalTimeMs: scored.totalTimeMs,
    };

    const { error: respErr } = await this.client
      .from('competitive_attempt_responses')
      .upsert(scored.scoredResponses.map(toResponseRow), { onConflict: 'id' });
    if (respErr) {
      throw new Error(`Failed to save scored responses: ${respErr.message}`);
    }

    const { data: lockedAttempt, error: attemptErr } = await this.client
      .from('competitive_attempts')
      .update({
        status: finalizedAttempt.status,
        submitted_at: finalizedAttempt.submittedAt,
        score: finalizedAttempt.score,
        max_score: finalizedAttempt.maxScore,
        correct_count: finalizedAttempt.correctCount,
        incorrect_count: finalizedAttempt.incorrectCount,
        unattempted_count: finalizedAttempt.unattemptedCount,
        total_time_ms: finalizedAttempt.totalTimeMs,
      })
      .eq('id', attemptId)
      .eq('status', 'IN_PROGRESS')
      .select('id')
      .maybeSingle();
    if (attemptErr) {
      throw new Error(`Failed to finalize competitive attempt: ${attemptErr.message}`);
    }
    if (!lockedAttempt) {
      throw new AttemptError(
        'ATTEMPT_ALREADY_SUBMITTED',
        `Attempt ${attemptId} has already been submitted.`,
      );
    }

    const analysis = buildAttemptAnalysis(
      finalizedAttempt,
      scored.scoredResponses,
      bundle.questions,
    );

    return {
      attempt: finalizedAttempt,
      responses: scored.scoredResponses,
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
    const attemptIds = userAttempts.map((a) => a.id);

    const responsesByAttempt = new Map<string, CompetitiveAttemptResponse[]>();
    if (attemptIds.length > 0) {
      const responseRows = await fetchAllPaginated<ResponseRow>(
        () =>
          this.client
            .from('competitive_attempt_responses')
            .select('*')
            .in('attempt_id', attemptIds)
            .order('position', { ascending: true })
            .order('id', { ascending: true }),
        'Failed to load attempt responses for progress',
      );
      for (const row of responseRows) {
        const mapped = mapResponseRow(row);
        const list = responsesByAttempt.get(mapped.attemptId) ?? [];
        list.push(mapped);
        responsesByAttempt.set(mapped.attemptId, list);
      }
    }

    const questionFilter: ListQuestionsFilter = {};
    if (opts?.examId) questionFilter.examId = opts.examId;
    if (opts?.paperCode) questionFilter.paperCode = opts.paperCode;
    const questions = await this.listQuestions(
      Object.keys(questionFilter).length > 0 ? questionFilter : undefined,
    );

    return buildCandidateProgress(userAttempts, responsesByAttempt, questions, {
      includeTopicalInTrend: opts?.includeTopicalInTrend,
      paperCode: opts?.paperCode,
    });
  }

  async getOverviewStats(examId?: CompetitiveExamId): Promise<CompetitiveOverviewStats> {
    const [papers, questions] = await Promise.all([
      this.listPapers(examId ? { examId } : undefined),
      this.listQuestions(examId ? { examId } : undefined),
    ]);

    const attempts = await fetchAllPaginated<{ id: string; status: string }>(() => {
      let attemptQuery = this.client.from('competitive_attempts').select('id, status');
      if (examId) attemptQuery = attemptQuery.eq('exam_id', examId);
      return attemptQuery.order('id', { ascending: true });
    }, 'Failed to load competitive attempts overview');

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
      if (q.status === 'PUBLISHED') publishedQuestions += 1;
      else if (q.status === 'FLAGGED') flaggedQuestions += 1;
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
      const submittedAttempts = (await this.listAttemptsByUser(userId, examId)).filter(
        (a) => a.status === 'SUBMITTED',
      );
      if (submittedAttempts.length === 0) return [];
      const attemptIds = submittedAttempts.map((a) => a.id);
      const rows = await fetchAllPaginated<{ question_id: string }>(
        () =>
          this.client
            .from('competitive_attempt_responses')
            .select('question_id, mistake_tag')
            .in('attempt_id', attemptIds)
            .in('mistake_tag', mistakeTags)
            .order('id', { ascending: true }),
        'Failed to collect mistake question IDs',
      );
      const seen = new Set<string>();
      const matched: string[] = [];
      for (const row of rows) {
        if (!seen.has(row.question_id)) {
          seen.add(row.question_id);
          matched.push(row.question_id);
        }
      }
      return matched;
    }

    const progress = await this.getCandidateProgress(userId, { examId });
    return progress.mistakeQuestionIds;
  }
}

let cachedSupabaseRepo: SupabaseCompetitiveRepository | null = null;

export function getCompetitiveRepo(): CompetitiveRepository {
  const hasServiceRole = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
  if (hasServiceRole) {
    const client = getSupabaseAdmin();
    if (client) {
      if (!cachedSupabaseRepo) {
        cachedSupabaseRepo = new SupabaseCompetitiveRepository(client);
      }
      return cachedSupabaseRepo;
    }
  }
  return getLocalCompetitiveStore();
}
