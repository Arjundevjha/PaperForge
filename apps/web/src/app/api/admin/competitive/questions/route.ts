import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  IngestQuestionSchema,
  computeQuestionTextHash,
  type CompetitiveDifficulty,
  type CompetitiveQuestion,
  type CtetPaperCode,
} from '@paperforge/competitive';
import { getCompetitiveRepo } from '../../../../../lib/supabase/competitive-repo';
import { requireAdminSession } from '../_auth';

export async function GET(request: Request) {
  const auth = await requireAdminSession(request);
  if (auth.error) return auth.error;

  try {
    const { searchParams } = new URL(request.url);
    const paperCode = searchParams.get('paperCode') as CtetPaperCode | null;
    const subjectId = searchParams.get('subjectId') || undefined;
    const chapterId = searchParams.get('chapterId') || undefined;
    const difficulty = searchParams.get('difficulty') as CompetitiveDifficulty | null;
    const status = searchParams.get('status') as CompetitiveQuestion['status'] | null;
    const search = searchParams.get('search') || undefined;

    const repo = getCompetitiveRepo();
    const questions = await repo.listQuestions({
      examId: 'ctet',
      paperCode: paperCode === 'PAPER_1' || paperCode === 'PAPER_2' ? paperCode : undefined,
      subjectId,
      chapterId,
      difficulty:
        difficulty === 'EASY' || difficulty === 'MEDIUM' || difficulty === 'HARD'
          ? difficulty
          : undefined,
      status:
        status === 'PUBLISHED' || status === 'DRAFT' || status === 'FLAGGED'
          ? status
          : undefined,
      search,
    });

    return NextResponse.json({
      success: true,
      questions,
      total: questions.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to list CTET questions.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAdminSession(request);
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    const parsed = IngestQuestionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid question payload.',
          details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
        },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const now = new Date().toISOString();
    const textHash = data.textHash ?? computeQuestionTextHash(data.content.en.stem);
    const question: CompetitiveQuestion = {
      id: data.id ?? `ctet-q-${randomUUID().slice(0, 12)}`,
      examId: data.examId,
      paperId: data.paperId ?? null,
      paperCode: data.paperCode,
      subjectId: data.subjectId,
      chapterId: data.chapterId,
      topic: data.topic,
      questionNumber: data.questionNumber ?? null,
      questionType: data.questionType,
      difficulty: data.difficulty,
      marks: data.marks,
      negativeMarks: data.negativeMarks,
      content: data.content,
      correctOption: data.correctOption,
      diagramUrl: data.diagramUrl ?? null,
      sourceCitation: data.sourceCitation,
      textHash,
      status: data.status,
      orgId: null,
      createdAt: data.createdAt ?? now,
      updatedAt: now,
    };

    const repo = getCompetitiveRepo();
    const result = await repo.upsertQuestions([question]);

    return NextResponse.json(
      {
        success: true,
        question,
        result,
      },
      { status: 201 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create CTET question.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
