import { NextResponse } from 'next/server';
import { CompetitiveExamIdSchema, CreateAttemptPayloadSchema } from '@paperforge/competitive';
import { getCompetitiveRepo } from '../../../../lib/supabase/competitive-repo';
import {
  handleAttemptError,
  requireCompetitiveSession,
  sanitizeQuestionsForAttempt,
} from '../_helpers';

export async function GET(request: Request) {
  const auth = await requireCompetitiveSession(request);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const rawExamId = searchParams.get('examId');
  const parsedExamId = rawExamId ? CompetitiveExamIdSchema.safeParse(rawExamId) : null;
  if (rawExamId && !parsedExamId?.success) {
    return NextResponse.json({ error: 'Invalid examId parameter.' }, { status: 400 });
  }

  try {
    const repo = getCompetitiveRepo();
    const attempts = await repo.listAttemptsByUser(auth.session.userId, parsedExamId?.data);

    return NextResponse.json({
      success: true,
      count: attempts.length,
      data: attempts,
    });
  } catch (err) {
    return handleAttemptError(err);
  }
}

export async function POST(request: Request) {
  const auth = await requireCompetitiveSession(request);
  if (auth.error) return auth.error;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Request body must be a JSON object.' }, { status: 400 });
  }

  const parsed = CreateAttemptPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues.map((i) => i.message).join('; '),
        code: 'INVALID_PAYLOAD',
      },
      { status: 400 },
    );
  }

  try {
    const repo = getCompetitiveRepo();
    const bundle = await repo.createAttempt({
      ...parsed.data,
      userId: auth.session.userId,
      orgId: null,
    });

    const sanitizedQuestions = sanitizeQuestionsForAttempt(
      bundle.attempt,
      bundle.questions,
      bundle.responses,
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          attempt: bundle.attempt,
          responses: bundle.responses,
          questions: sanitizedQuestions,
        },
      },
      { status: 201 },
    );
  } catch (err) {
    return handleAttemptError(err);
  }
}
