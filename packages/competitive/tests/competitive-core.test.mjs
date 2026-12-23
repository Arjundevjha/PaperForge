import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CTET_EXAM_CONFIG,
  getCtetSubjectsForPaper,
  computeQuestionTextHash,
  buildCtetStarterSeed,
  IngestPaperPackSchema,
  CreateAttemptPayloadSchema,
} from '../src/index.ts';

test('CTET exam config defines +1 / 0 marking and 150-min duration', () => {
  assert.equal(CTET_EXAM_CONFIG.id, 'ctet');
  assert.equal(CTET_EXAM_CONFIG.region, 'IN');
  assert.equal(CTET_EXAM_CONFIG.defaultMarks, 1);
  assert.equal(CTET_EXAM_CONFIG.defaultNegativeMarks, 0);
  assert.equal(CTET_EXAM_CONFIG.durationMinutes, 150);
});

test('Paper 1 returns 5 subjects; Paper 2 filters by mandatory stream', () => {
  const p1 = getCtetSubjectsForPaper('PAPER_1');
  assert.deepEqual(p1.map((s) => s.id), ['cdp', 'lang1_en', 'lang2_en', 'math_p1', 'evs']);
  const p2MathSci = getCtetSubjectsForPaper('PAPER_2', 'math_sci_p2');
  assert.deepEqual(p2MathSci.map((s) => s.id), ['cdp', 'lang1_en', 'lang2_en', 'math_sci_p2']);
  const p2Social = getCtetSubjectsForPaper('PAPER_2', 'social_studies');
  assert.deepEqual(p2Social.map((s) => s.id), ['cdp', 'lang1_en', 'lang2_en', 'social_studies']);
});

test('Starter seed covers all Paper 1 and Paper 2 subjects and validates against IngestPaperPackSchema', () => {
  const seed = buildCtetStarterSeed();
  assert.ok(seed.papers.length >= 2);
  assert.ok(seed.questions.length >= 35);
  const subjectIds = new Set(seed.questions.map((q) => q.subjectId));
  for (const id of ['cdp', 'lang1_en', 'lang2_en', 'math_p1', 'evs', 'math_sci_p2', 'social_studies']) {
    assert.ok(subjectIds.has(id), `Missing starter questions for ${id}`);
  }
  for (const q of seed.questions) {
    assert.equal(q.content.en.options.length, 4);
    assert.ok(q.content.en.explanation.length > 10);
  }
  const parsed = IngestPaperPackSchema.safeParse({ examId: 'ctet', papers: seed.papers, questions: seed.questions });
  assert.equal(parsed.success, true);
});

test('computeQuestionTextHash normalizes whitespace and casing deterministically', () => {
  const a = computeQuestionTextHash('  According to Piaget,   conservation develops in? ');
  const b = computeQuestionTextHash('according to piaget, conservation develops in?');
  assert.equal(a, b);
  assert.equal(a.length, 64);
});

test('CreateAttemptPayloadSchema rejects Paper 2 CBT_FULL without stream', () => {
  const bad = CreateAttemptPayloadSchema.safeParse({
    examId: 'ctet',
    mode: 'CBT_FULL',
    paperCode: 'PAPER_2',
    paperId: 'ctet-sample-p2',
  });
  assert.equal(bad.success, false);
});
