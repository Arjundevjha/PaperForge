import { NextResponse } from 'next/server';
import {
  TagMistakePayloadSchema,
  UpdateResponsePayloadSchema,
} from '@paperforge/competitive';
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

    const answerPatch = hasAnswerPatchFields
      ? UpdateResponsePayloadSchema.safeParse({
          questionId,
          selectedOption: body.selectedOption,
          paletteState: body.paletteState,
          timeSpentMs: body.timeSpentMs,
          timeSpentMsDelta: body.timeSpentMsDelta,
          visitCount: body.visitCount,
          visitCountDelta: body.visitCountDelta,
        })
      : null;

    if (answerPatch && !answerPatch.success) {
      return NextResponse.json(
        {
          error: answerPatch.error.issues.map((i) => i.message).join('; '),
          code: 'INVALID_PAYLOAD',
        },
        { status: 400 },
      );
    }

    const mistakePatch = hasMistakeTagFields
      ? TagMistakePayloadSchema.safeParse({
          questionId,
          mistakeTag: body.mistakeTag,
          userNote: body.userNote,
        })
      : null;

    if (mistakePatch && !mistakePatch.success) {
      return NextResponse.json(
        {
          error: mistakePatch.error.issues.map((i) => i.message).join('; '),
          code: 'INVALID_PAYLOAD',
        },
        { status: 400 },
      );
    }

    const repo = getCompetitiveRepo();

    let updated;
    if (answerPatch?.success) {
      updated = await repo.updateAttemptResponse(id, auth.session.userId, answerPatch.data);
    }

    if (mistakePatch?.success) {
      updated = await repo.tagAttemptResponseMistake(id, auth.session.userId, mistakePatch.data);
    }

    return NextResponse.json({
      success: true,
      data: updated,
    });
  } catch (err) {
    return handleAttemptError(err);
  }
}
