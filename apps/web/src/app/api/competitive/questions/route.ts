import { NextResponse } from 'next/server';
import {
  CompetitiveDifficultySchema,
  CompetitiveExamIdSchema,
  CtetPaperCodeSchema,
} from '@paperforge/competitive';
import { getCompetitiveRepo } from '../../../../lib/supabase/competitive-repo';
import { requireCompetitiveSession, stripAnswerFromQuestion } from '../_helpers';

export async function GET(request: Request) {
  const auth = await requireCompetitiveSession(request);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const rawExamId = searchParams.get('examId') ?? 'ctet';
  const rawPaperCode = searchParams.get('paperCode');
  const rawDifficulty = searchParams.get('difficulty');
  const subjectId = searchParams.get('subjectId') || undefined;
  const chapterId = searchParams.get('chapterId') || undefined;
  const paperId = searchParams.get('paperId') || undefined;
  const search = searchParams.get('search')?.slice(0, 120) || undefined;
  const rawLimit = searchParams.get('limit');
  const rawOffset = searchParams.get('offset');

  const parsedExamId = CompetitiveExamIdSchema.safeParse(rawExamId);
  if (!parsedExamId.success) {
    return NextResponse.json({ error: 'Invalid examId parameter.' }, { status: 400 });
  }

  const parsedPaperCode = rawPaperCode ? CtetPaperCodeSchema.safeParse(rawPaperCode) : null;
  if (rawPaperCode && !parsedPaperCode?.success) {
    return NextResponse.json({ error: 'Invalid paperCode parameter.' }, { status: 400 });
  }

  const parsedDifficulty = rawDifficulty
    ? CompetitiveDifficultySchema.safeParse(rawDifficulty)
    : null;
  if (rawDifficulty && !parsedDifficulty?.success) {
    return NextResponse.json({ error: 'Invalid difficulty parameter.' }, { status: 400 });
  }

  let limit: number | undefined;
  if (rawLimit !== null) {
    const n = Number.parseInt(rawLimit, 10);
    if (!Number.isFinite(n) || n < 1 || n > 300) {
      return NextResponse.json({ error: 'Invalid limit parameter (1-300).' }, { status: 400 });
    }
    limit = n;
  }

  let offset: number | undefined;
  if (rawOffset !== null) {
    const n = Number.parseInt(rawOffset, 10);
    if (!Number.isFinite(n) || n < 0) {
      return NextResponse.json({ error: 'Invalid offset parameter.' }, { status: 400 });
    }
    offset = n;
  }

  try {
    const repo = getCompetitiveRepo();
    const questions = await repo.listQuestions({
      examId: parsedExamId.data,
      paperCode: parsedPaperCode?.data,
      paperId,
      subjectId,
      chapterId,
      difficulty: parsedDifficulty?.data,
      search,
      status: 'PUBLISHED',
      limit,
      offset,
    });

    const data =
      auth.session.role === 'ADMIN'
        ? questions
        : questions.map(stripAnswerFromQuestion);

    return NextResponse.json({
      success: true,
      count: data.length,
      data,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to list competitive questions.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
