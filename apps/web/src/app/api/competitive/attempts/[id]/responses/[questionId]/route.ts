import { NextResponse } from 'next/server';
import { getCompetitiveRepo } from '../../../../../../../lib/supabase/competitive-repo';
import { handleAttemptError, requireCompetitiveSession } from '../../../../_helpers';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; questionId: string }> },
) {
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

  const hasAnswerPatchFields =
    body.selectedOption !== undefined ||
    body.paletteState !== undefined ||
    body.timeSpentMs !== undefined ||
    body.timeSpentMsDelta !== undefined ||
    body.visitCount !== undefined ||
    body.visitCountDelta !== undefined;

  const hasMistakeTagFields =
    body.mistakeTag !== undefined || body.userNote !== undefined;

  if (!hasAnswerPatchFields && !hasMistakeTagFields) {
    return NextResponse.json(
      { error: 'At least one response field or mistakeTag/userNote must be provided.' },
      { status: 400 },
    );
  }

  try {
    const { id, questionId } = await params;
    const repo = getCompetitiveRepo();

    let updated;
    if (hasAnswerPatchFields) {
      updated = await repo.updateAttemptResponse(id, auth.session.userId, {
        questionId,
        selectedOption: body.selectedOption as Parameters<typeof repo.updateAttemptResponse>[2]['selectedOption'],
        paletteState: body.paletteState as Parameters<typeof repo.updateAttemptResponse>[2]['paletteState'],
        timeSpentMs: body.timeSpentMs as number | undefined,
        timeSpentMsDelta: body.timeSpentMsDelta as number | undefined,
        visitCount: body.visitCount as number | undefined,
        visitCountDelta: body.visitCountDelta as number | undefined,
      });
    }

    if (hasMistakeTagFields) {
      let resolvedMistakeTag = body.mistakeTag as
        | Parameters<typeof repo.tagAttemptResponseMistake>[2]['mistakeTag']
        | undefined;

      if (resolvedMistakeTag === undefined) {
        const bundle = await repo.getAttemptById(id, auth.session.userId);
        const existing = bundle?.responses.find((r) => r.questionId === questionId);
        resolvedMistakeTag = existing?.mistakeTag ?? null;
      }

      updated = await repo.tagAttemptResponseMistake(id, auth.session.userId, {
        questionId,
        mistakeTag: resolvedMistakeTag,
        userNote: body.userNote as string | null | undefined,
      });
    }

    return NextResponse.json({
      success: true,
      data: updated,
    });
  } catch (err) {
    return handleAttemptError(err);
  }
}
