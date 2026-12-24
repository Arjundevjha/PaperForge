#!/usr/bin/env python3
"""
Local Interactive Visual Demo Generator for Parsed CBSE CTET Papers & 2x DPI Crops.

Features:
  - Round-based practice (5 / 10 / 15 / 20 Qs per round — never all 150 at once)
  - Clean [1] [2] [3] [4] OMR answer keypad only (no redundant OCR option text)
  - End-of-round marking against Official CBSE Final Answer Key
  - Detailed AI explanations via local `/api/explain` (Groq) rendered cleanly with KaTeX
  - Crop QA Grid tab for full-paper visual inspection

Usage:
  python3 scripts/build_ctet_demo.py --packs ctet-2026-feb-07-p1,ctet-2026-feb-07-p2,...
  python3 scripts/serve_ctet_demo.py --port 8765
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
CTET_DIR = ROOT_DIR / "papers" / "ctet"
PACKS_DIR = CTET_DIR / "packs"
CROPS_DIR = CTET_DIR / "crops"
DEFAULT_OUT = CTET_DIR / "demo.html"

SUBJECT_LABELS = {
    "cdp": "Child Dev & Pedagogy",
    "math_p1": "Mathematics (P1)",
    "evs": "Environmental Studies",
    "math_sci_p2": "Math & Science (P2)",
    "social_studies": "Social Studies (P2)",
    "lang1_en": "Language I (English)",
    "lang2_en": "Language II (English)",
}


def load_packs(pack_ids: list[str] | None) -> list[dict[str, Any]]:
    if pack_ids:
        files = [PACKS_DIR / f"{pid}.json" for pid in pack_ids]
    else:
        files = sorted(PACKS_DIR.glob("*.json"))

    packs: list[dict[str, Any]] = []
    for f in files:
        if not f.exists():
            print(f"[WARN] Pack not found, skipping: {f}", file=sys.stderr)
            continue
        data = json.loads(f.read_text(encoding="utf-8"))
        paper_meta = data["papers"][0]
        pid = paper_meta["id"]
        questions = []
        for q in data["questions"]:
            qid = q["id"]
            local_crop = f"crops/{pid}/{qid}.png"
            has_crop = (CROPS_DIR / pid / f"{qid}.png").exists()
            questions.append(
                {
                    "id": qid,
                    "qno": q["questionNumber"],
                    "subjectId": q["subjectId"],
                    "subjectLabel": SUBJECT_LABELS.get(q["subjectId"], q["subjectId"]),
                    "topic": q["topic"],
                    "stem": q["content"]["en"]["stem"],
                    "options": q["content"]["en"]["options"],
                    "correctOption": q["correctOption"],
                    "explanation": q["content"]["en"]["explanation"],
                    "sourceCitation": q["sourceCitation"],
                    "localCrop": local_crop if has_crop else None,
                }
            )
        packs.append(
            {
                "id": pid,
                "title": paper_meta["title"],
                "cycle": paper_meta["cycle"],
                "year": paper_meta["year"],
                "paperCode": paper_meta["paperCode"],
                "setCode": paper_meta.get("setCode", ""),
                "totalQuestions": len(questions),
                "questions": questions,
            }
        )
    return packs


HTML_TEMPLATE = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>PaperForge India — Local CTET Practice Demo</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" crossorigin="anonymous" />
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js" crossorigin="anonymous"></script>
  <style>
    :root {
      --canvas: #F7F6F2;
      --surface: #FFFFFF;
      --surface-subtle: #F1EFE9;
      --border: #E5E2DA;
      --ink: #18181B;
      --ink-muted: #52525B;
      --primary: #0F766E;
      --primary-hover: #115E59;
      --primary-tint: #F0FDFA;
      --correct: #15803D;
      --correct-bg: #F0FDF4;
      --correct-border: #86EFAC;
      --wrong: #DC2626;
      --wrong-bg: #FEF2F2;
      --wrong-border: #FCA5A5;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
      background: var(--canvas);
      color: var(--ink);
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 30;
      background: rgba(255, 255, 255, 0.95);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--border);
    }
    .header-inner {
      max-width: 1040px;
      margin: 0 auto;
      padding: 12px 16px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 700;
      font-size: 16px;
      letter-spacing: -0.02em;
    }
    .badge-local {
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--primary-tint);
      color: var(--primary);
      border: 1px solid #99F6E4;
    }
    .seg {
      display: inline-flex;
      background: var(--surface-subtle);
      padding: 3px;
      border-radius: 10px;
      border: 1px solid var(--border);
    }
    .seg button {
      border: none;
      background: transparent;
      padding: 6px 12px;
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      color: var(--ink-muted);
      cursor: pointer;
      border-radius: 7px;
    }
    .seg button.active {
      background: var(--surface);
      color: var(--primary);
      box-shadow: 0 1px 2px rgba(0,0,0,0.06);
    }
    main {
      max-width: 1040px;
      margin: 0 auto;
      padding: 20px 16px 48px;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 20px;
    }
    h1 {
      margin: 0 0 6px;
      font-size: 22px;
      letter-spacing: -0.02em;
    }
    .subtitle {
      margin: 0 0 20px;
      font-size: 14px;
      color: var(--ink-muted);
    }
    .form-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 16px;
      margin-bottom: 20px;
    }
    .field label {
      display: block;
      font-size: 12px;
      font-weight: 600;
      color: var(--ink-muted);
      margin-bottom: 6px;
    }
    select {
      width: 100%;
      padding: 10px 12px;
      font: inherit;
      font-size: 14px;
      font-weight: 500;
      border: 1px solid var(--border);
      border-radius: 9px;
      background: var(--surface);
      color: var(--ink);
    }
    .size-row {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
    }
    .size-btn {
      padding: 10px 8px;
      border: 1.5px solid var(--border);
      border-radius: 9px;
      background: var(--surface);
      color: var(--ink);
      font: inherit;
      font-size: 14px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
    }
    .size-btn.active {
      border-color: var(--primary);
      background: var(--primary-tint);
      color: var(--primary);
    }
    .btn-primary {
      background: var(--primary);
      color: #fff;
      border: none;
      padding: 11px 20px;
      border-radius: 9px;
      font: inherit;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      min-height: 44px;
    }
    .btn-primary:hover:not(:disabled) { background: var(--primary-hover); }
    .btn-primary:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-secondary {
      background: var(--surface);
      color: var(--ink);
      border: 1px solid var(--border);
      padding: 10px 15px;
      border-radius: 9px;
      font: inherit;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      min-height: 44px;
    }
    .btn-secondary:hover:not(:disabled) { background: var(--surface-subtle); }
    .btn-secondary:disabled { opacity: 0.45; cursor: not-allowed; }

    /* Active Round */
    .round-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
    }
    .progress-track {
      height: 6px;
      background: var(--surface-subtle);
      border-radius: 999px;
      overflow: hidden;
      margin-bottom: 16px;
    }
    .progress-fill {
      height: 100%;
      background: var(--primary);
      transition: width 0.2s ease;
    }
    .q-meta {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-bottom: 14px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--border);
      font-size: 13px;
      color: var(--ink-muted);
    }
    .q-num {
      font-weight: 700;
      color: var(--ink);
      font-size: 15px;
      font-variant-numeric: tabular-nums;
    }
    .crop-wrap {
      border: 1px solid var(--border);
      border-radius: 10px;
      background: #fff;
      padding: 12px;
      margin-bottom: 18px;
      text-align: center;
      cursor: zoom-in;
    }
    .crop-wrap img {
      max-width: 100%;
      height: auto;
      display: block;
      margin: 0 auto;
    }
    .crop-hint {
      font-size: 11px;
      color: var(--ink-muted);
      margin-top: 6px;
    }
    /* Clean 1-2-3-4 OMR Keypad */
    .keypad-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--ink-muted);
      margin-bottom: 8px;
    }
    .keypad {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-bottom: 18px;
    }
    .key-btn {
      min-height: 56px;
      border: 2px solid var(--border);
      border-radius: 12px;
      background: var(--surface);
      color: var(--ink);
      font: inherit;
      font-size: 18px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      transition: border-color 0.12s, background 0.12s, color 0.12s;
    }
    .key-btn:hover {
      border-color: var(--primary);
      background: var(--primary-tint);
    }
    .key-btn.selected {
      border-color: var(--primary);
      background: var(--primary);
      color: #fff;
    }
    .round-nav {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-top: 12px;
      border-top: 1px solid var(--border);
    }
    .round-dots {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 16px;
    }
    .dot-btn {
      width: 36px;
      height: 36px;
      border-radius: 8px;
      border: 1.5px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
    }
    .dot-btn.answered {
      background: var(--primary-tint);
      border-color: var(--primary);
      color: var(--primary);
    }
    .dot-btn.current {
      outline: 2px solid var(--primary);
      outline-offset: 1px;
    }

    /* Results & AI Explanations */
    .score-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: 12px;
      margin: 16px 0 20px;
    }
    .stat-box {
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px 14px;
      background: var(--canvas);
    }
    .stat-label { font-size: 12px; color: var(--ink-muted); }
    .stat-val { font-size: 22px; font-weight: 700; font-variant-numeric: tabular-nums; }
    .review-list { display: grid; gap: 16px; margin-top: 18px; }
    .review-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 18px;
    }
    .review-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 10px;
      margin-bottom: 12px;
      border-bottom: 1px solid var(--border);
    }
    .verdict {
      font-size: 12px;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 999px;
    }
    .verdict.ok { background: var(--correct-bg); color: var(--correct); border: 1px solid var(--correct-border); }
    .verdict.bad { background: var(--wrong-bg); color: var(--wrong); border: 1px solid var(--wrong-border); }
    .verdict.skip { background: var(--surface-subtle); color: var(--ink-muted); border: 1px solid var(--border); }
    .answer-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      font-size: 13px;
      margin-bottom: 12px;
      padding: 10px 12px;
      border-radius: 9px;
      background: var(--canvas);
      border: 1px solid var(--border);
    }
    .ai-box {
      border-radius: 10px;
      border: 1px solid #CCFBF1;
      background: #F8FFFE;
      padding: 14px 16px;
      font-size: 14px;
      line-height: 1.65;
    }
    .ai-title {
      font-size: 12px;
      font-weight: 700;
      color: var(--primary);
      letter-spacing: 0.02em;
      text-transform: uppercase;
      margin-bottom: 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .ai-summary { margin: 0 0 10px; color: var(--ink); font-weight: 500; }
    .ai-list { margin: 6px 0 10px 18px; padding: 0; }
    .ai-list li { margin-bottom: 5px; }
    .ai-subhead {
      font-size: 12px;
      font-weight: 700;
      color: var(--ink-muted);
      margin: 10px 0 4px;
    }
    .ai-takeaway {
      margin-top: 10px;
      padding: 8px 12px;
      border-left: 3px solid var(--primary);
      background: var(--primary-tint);
      border-radius: 0 8px 8px 0;
      font-size: 13px;
    }
    /* QA Grid */
    .qa-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
      gap: 14px;
      margin-top: 14px;
    }
    .qa-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
    }
    .qa-head {
      padding: 8px 12px;
      background: var(--surface-subtle);
      border-bottom: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      font-weight: 600;
    }
    .qa-key {
      padding: 1px 7px;
      border-radius: 6px;
      background: var(--correct-bg);
      color: var(--correct);
      border: 1px solid var(--correct-border);
    }
    .qa-img-box { padding: 10px; background: #fff; cursor: zoom-in; }
    .qa-img-box img { width: 100%; height: auto; display: block; }
    /* Lightbox */
    .lightbox {
      position: fixed;
      inset: 0;
      background: rgba(24, 24, 27, 0.86);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 20px;
      z-index: 60;
      cursor: zoom-out;
    }
    .lightbox.open { display: flex; }
    .lightbox img {
      max-width: 96vw;
      max-height: 92vh;
      background: #fff;
      border-radius: 10px;
      padding: 12px;
    }
  </style>
</head>
<body>
  <header>
    <div class="header-inner">
      <div class="brand">
        <svg width="28" height="28" viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <rect x="2" y="2" width="32" height="32" rx="8" fill="#0F766E"/>
          <path d="M11 10H21.5C24.2614 10 26.5 12.2386 26.5 15C26.5 17.7614 24.2614 20 21.5 20H15.5V26H11V10Z" fill="#FFFFFF"/>
          <path d="M15.5 14V16H21C21.8284 16 22.5 15.3284 22.5 14.5C22.5 13.6716 21.8284 13 21 13H15.5V14Z" fill="#0F766E"/>
          <path d="M19.5 22H26V26H19.5V22Z" fill="#99F6E4"/>
        </svg>
        <span>PaperForge India</span>
        <span class="badge-local">LOCAL PREVIEW · NOT IN BUCKET</span>
      </div>
      <div class="seg" role="tablist">
        <button id="tabPractice" class="active" type="button">Practice Rounds</button>
        <button id="tabGrid" type="button">Crop QA Grid</button>
      </div>
    </div>
  </header>

  <main id="appRoot"></main>

  <div class="lightbox" id="lightbox" title="Click to close">
    <img id="lightboxImg" alt="Zoomed CBSE question screenshot" />
  </div>

  <script>
    const PACKS = __PACKS_JSON__;
    const KEY_TO_NUM = { A: '1', B: '2', C: '3', D: '4' };
    const NUM_TO_KEY = { '1': 'A', '2': 'B', '3': 'C', '4': 'D' };

    const state = {
      tab: 'practice', // 'practice' | 'grid'
      stage: 'setup',  // 'setup' | 'active' | 'results'
      paperCode: 'PAPER_1', // 'PAPER_1' | 'PAPER_2'
      subject: 'ALL',
      roundSize: 10,
      roundOffset: 0,
      roundQuestions: [],
      qIdx: 0,
      selections: {},  // qid -> 'A'|'B'|'C'|'D'
      startedAt: 0,
      finishedAt: 0,
      aiExplanations: {}, // qid -> { status: 'loading'|'ready'|'error', data?, error? }
    };

    // Pool all questions across cycles by Paper 1 vs Paper 2
    const POOLED_BY_PAPER = { PAPER_1: [], PAPER_2: [] };
    PACKS.forEach(p => {
      const target = p.paperCode === 'PAPER_2' ? POOLED_BY_PAPER.PAPER_2 : POOLED_BY_PAPER.PAPER_1;
      p.questions.forEach(q => target.push({ ...q, paperTitle: p.title, cycle: p.cycle }));
    });

    const appRoot = document.getElementById('appRoot');
    const lightbox = document.getElementById('lightbox');
    const lightboxImg = document.getElementById('lightboxImg');
    lightbox.addEventListener('click', () => lightbox.classList.remove('open'));
    function openZoom(src) {
      lightboxImg.src = src;
      lightbox.classList.add('open');
    }

    document.getElementById('tabPractice').onclick = () => {
      state.tab = 'practice';
      document.getElementById('tabPractice').classList.add('active');
      document.getElementById('tabGrid').classList.remove('active');
      render();
    };
    document.getElementById('tabGrid').onclick = () => {
      state.tab = 'grid';
      document.getElementById('tabGrid').classList.add('active');
      document.getElementById('tabPractice').classList.remove('active');
      render();
    };

    function escapeHtml(str) {
      return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    }

    // Clean math + text rendering (KaTeX for $...$ and $$...$$, normalized spacing)
    function renderRichMath(rawText) {
      const text = String(rawText || '').replace(/\\r\\n/g, '\\n').replace(/[ \\t]+([,.;:?!])/g, '$1').trim();
      if (!text) return '';
      const regex = /(\\$\$[\\s\\S]+?\\$\$|\\\\\\[[\\s\\S]+?\\\\\\]|\\$(?!\\$)[^\\$\\n]+?\\$|\\\\\\([\\s\\S]+?\\\\\\))/g;
      let out = '';
      let last = 0;
      let m;
      while ((m = regex.exec(text)) !== null) {
        if (m.index > last) {
          out += escapeHtml(text.slice(last, m.index));
        }
        const tok = m[0];
        const isDisplay = tok.startsWith('$$') || tok.startsWith('\\\\[');
        const expr = (isDisplay ? tok.slice(2, -2) : (tok.startsWith('\\\\(') ? tok.slice(2, -2) : tok.slice(1, -1))).trim();
        if (window.katex) {
          try {
            out += window.katex.renderToString(expr, { displayMode: isDisplay, throwOnError: false });
          } catch {
            out += escapeHtml(expr);
          }
        } else {
          out += `<code>${escapeHtml(expr)}</code>`;
        }
        last = m.index + tok.length;
      }
      if (last < text.length) {
        out += escapeHtml(text.slice(last));
      }
      return out;
    }

    function getPool() {
      const allForPaper = POOLED_BY_PAPER[state.paperCode] || [];
      if (state.subject === 'ALL') return allForPaper;
      return allForPaper.filter(q => q.subjectId === state.subject);
    }

    function startRound(offsetOverride = null) {
      const pool = getPool();
      if (pool.length === 0) return;
      const offset = offsetOverride !== null ? offsetOverride : state.roundOffset;
      const slice = pool.slice(offset, offset + state.roundSize);
      if (slice.length === 0) return;
      state.roundOffset = offset;
      state.roundQuestions = slice;
      state.qIdx = 0;
      state.selections = {};
      state.startedAt = Date.now();
      state.finishedAt = 0;
      state.stage = 'active';
      render();
    }

    function finishRound() {
      state.finishedAt = Date.now();
      state.stage = 'results';
      render();
      // Trigger AI explanations for every question in the round
      state.roundQuestions.forEach(q => fetchAiExplanation(q));
    }

    async function fetchAiExplanation(q) {
      if (state.aiExplanations[q.id]?.status === 'ready') return;
      state.aiExplanations[q.id] = { status: 'loading' };
      updateAiBox(q.id);
      try {
        const res = await fetch('/api/explain', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: q.id,
            stem: q.stem,
            options: q.options,
            correctOption: q.correctOption,
            chosenOption: state.selections[q.id] || null,
            subjectLabel: q.subjectLabel,
            topic: q.topic,
            sourceCitation: q.sourceCitation,
            fallbackExplanation: q.explanation,
          }),
        });
        if (!res.ok) throw new Error('Run python3 scripts/serve_ctet_demo.py to enable live AI explanations.');
        const data = await res.json();
        if (!data.ok || !data.explanation) throw new Error(data.error || 'Failed to generate explanation.');
        state.aiExplanations[q.id] = { status: 'ready', data: data.explanation };
      } catch (err) {
        state.aiExplanations[q.id] = {
          status: 'error',
          error: err.message || 'AI explanation server not running.',
        };
      }
      updateAiBox(q.id);
    }

    function renderAiInnerHtml(q) {
      const entry = state.aiExplanations[q.id];
      if (!entry || entry.status === 'loading') {
        return `<div class="ai-title"><span>AI Detailed Explanation</span><span>Generating...</span></div><p class="ai-summary" style="color:var(--ink-muted);">Analyzing official CBSE answer key...</p>`;
      }
      if (entry.status === 'error') {
        return `
          <div class="ai-title"><span>Official Key Note</span></div>
          <p class="ai-summary">${escapeHtml(q.explanation)}</p>
          <p style="margin:6px 0 0;font-size:12px;color:var(--ink-muted);">${escapeHtml(entry.error)}</p>
        `;
      }
      const d = entry.data;
      const stepsHtml = (d.steps && d.steps.length)
        ? `<div class="ai-subhead">Step-by-Step Breakdown</div><ul class="ai-list">${d.steps.map(s => `<li>${renderRichMath(s)}</li>`).join('')}</ul>`
        : '';
      const wrongHtml = (d.whyOthersWrong && d.whyOthersWrong.length)
        ? `<div class="ai-subhead">Why Other Options Are Incorrect</div><ul class="ai-list">${d.whyOthersWrong.map(w => `<li>${renderRichMath(w)}</li>`).join('')}</ul>`
        : '';
      const takeawayHtml = d.takeaway
        ? `<div class="ai-takeaway"><strong>Exam Takeaway:</strong> ${renderRichMath(d.takeaway)}</div>`
        : '';
      return `
        <div class="ai-title"><span>AI Detailed Explanation</span><span>${d.cached ? 'Cached' : 'Groq AI'}</span></div>
        <p class="ai-summary">${renderRichMath(d.summary)}</p>
        ${stepsHtml}
        ${wrongHtml}
        ${takeawayHtml}
      `;
    }

    function updateAiBox(qid) {
      const el = document.getElementById(`ai-${qid}`);
      if (!el) return;
      const q = state.roundQuestions.find(item => item.id === qid);
      if (!q) return;
      el.innerHTML = renderAiInnerHtml(q);
    }

    function render() {
      if (state.tab === 'grid') {
        renderGrid();
        return;
      }
      if (state.stage === 'setup') renderSetup();
      else if (state.stage === 'active') renderActiveRound();
      else renderResults();
    }

    function renderSetup() {
      const allForPaper = POOLED_BY_PAPER[state.paperCode] || [];
      const counts = {};
      allForPaper.forEach(q => { counts[q.subjectId] = (counts[q.subjectId] || 0) + 1; });
      const pool = getPool();
      const totalRounds = Math.max(1, Math.ceil(pool.length / state.roundSize));
      const currentRoundNum = Math.min(totalRounds, Math.floor(state.roundOffset / state.roundSize) + 1);

      const subjOpts = `<option value="ALL" ${state.subject === 'ALL' ? 'selected' : ''}>All Subjects (${allForPaper.length} Qs)</option>` +
        Object.entries(counts).map(([sid, cnt]) => {
          const sample = allForPaper.find(q => q.subjectId === sid);
          return `<option value="${sid}" ${state.subject === sid ? 'selected' : ''}>${escapeHtml(sample.subjectLabel)} (${cnt} Qs)</option>`;
        }).join('');

      const roundOpts = Array.from({ length: totalRounds }, (_, i) => {
        const start = i * state.roundSize;
        const end = Math.min(pool.length, start + state.roundSize);
        return `<option value="${start}" ${start === state.roundOffset ? 'selected' : ''}>Round ${i + 1} (Questions ${start + 1}–${end})</option>`;
      }).join('');

      appRoot.innerHTML = `
        <div class="card">
          <h1>Start a Practice Round</h1>
          <p class="subtitle">Choose Paper 1 or Paper 2, pick a subject and round size, answer with the 1–4 keypad, and get marked with detailed AI explanations at the end of the round.</p>
          <div class="form-grid">
            <div class="field">
              <label>Paper</label>
              <div class="size-row" style="grid-template-columns: repeat(2, 1fr);">
                <button type="button" class="size-btn ${state.paperCode === 'PAPER_1' ? 'active' : ''}" data-paper="PAPER_1">Paper 1 (${POOLED_BY_PAPER.PAPER_1.length} Qs)</button>
                <button type="button" class="size-btn ${state.paperCode === 'PAPER_2' ? 'active' : ''}" data-paper="PAPER_2">Paper 2 (${POOLED_BY_PAPER.PAPER_2.length} Qs)</button>
              </div>
            </div>
            <div class="field">
              <label for="setupSubject">Subject Filter</label>
              <select id="setupSubject">${subjOpts}</select>
            </div>
            <div class="field">
              <label>Questions per Round</label>
              <div class="size-row">
                ${[5, 10, 15, 20].map(sz => `<button type="button" class="size-btn ${state.roundSize === sz ? 'active' : ''}" data-sz="${sz}">${sz}</button>`).join('')}
              </div>
            </div>
            <div class="field">
              <label for="setupRound">Select Round</label>
              <select id="setupRound">${roundOpts}</select>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
            <span style="font-size:13px;color:var(--ink-muted);">Round ${currentRoundNum} of ${totalRounds} · ${Math.min(state.roundSize, pool.length - state.roundOffset)} questions ready</span>
            <button type="button" class="btn-primary" id="startRoundBtn">Start Practice Round →</button>
          </div>
        </div>
      `;

      appRoot.querySelectorAll('[data-paper]').forEach(btn => {
        btn.onclick = () => {
          state.paperCode = btn.dataset.paper;
          state.subject = 'ALL';
          state.roundOffset = 0;
          render();
        };
      });
      document.getElementById('setupSubject').onchange = (e) => {
        state.subject = e.target.value;
        state.roundOffset = 0;
        render();
      };
      document.getElementById('setupRound').onchange = (e) => {
        state.roundOffset = Number(e.target.value);
        render();
      };
      appRoot.querySelectorAll('.size-btn[data-sz]').forEach(btn => {
        btn.onclick = () => {
          state.roundSize = Number(btn.dataset.sz);
          state.roundOffset = 0;
          render();
        };
      });
      document.getElementById('startRoundBtn').onclick = () => startRound();
    }

    function renderActiveRound() {
      const qs = state.roundQuestions;
      const q = qs[state.qIdx];
      const chosen = state.selections[q.id] || null;
      const answeredCount = qs.filter(item => state.selections[item.id]).length;
      const pct = Math.round((answeredCount / qs.length) * 100);

      const dotsHtml = qs.map((item, idx) => {
        let cls = 'dot-btn';
        if (state.selections[item.id]) cls += ' answered';
        if (idx === state.qIdx) cls += ' current';
        return `<button type="button" class="${cls}" data-dot="${idx}">${idx + 1}</button>`;
      }).join('');

      appRoot.innerHTML = `
        <div class="round-top">
          <div>
            <strong style="font-size:16px;">Question ${state.qIdx + 1} of ${qs.length}</strong>
            <span style="font-size:13px;color:var(--ink-muted);margin-left:8px;">${answeredCount}/${qs.length} answered</span>
          </div>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn-secondary" id="exitRoundBtn">Change Round</button>
            <button type="button" class="btn-primary" id="finishRoundTopBtn">Finish & Mark Round</button>
          </div>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>

        <div class="card">
          <div class="q-meta">
            <span class="q-num">CBSE Q.${q.qno}</span>
            <span>${escapeHtml(q.subjectLabel)} · ${escapeHtml(q.topic)}</span>
          </div>
          ${q.localCrop ? `
            <div class="crop-wrap" id="cropBox">
              <img src="${q.localCrop}" alt="Official CBSE Question ${q.qno}" />
              <div class="crop-hint">Official CBSE 2× DPI screenshot · Click image to zoom</div>
            </div>
          ` : `<p>${escapeHtml(q.stem)}</p>`}

          <div class="keypad-label">Select your answer (matches options 1–4 in the paper above):</div>
          <div class="keypad" role="radiogroup" aria-label="Select option 1 to 4">
            ${['1', '2', '3', '4'].map(num => {
              const key = NUM_TO_KEY[num];
              const active = chosen === key;
              return `<button type="button" class="key-btn ${active ? 'selected' : ''}" data-key="${key}" aria-pressed="${active}">${num}</button>`;
            }).join('')}
          </div>

          <div class="round-nav">
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn-secondary" id="prevBtn" ${state.qIdx === 0 ? 'disabled' : ''}>← Prev</button>
              <button type="button" class="btn-secondary" id="clearBtn" ${!chosen ? 'disabled' : ''}>Clear</button>
            </div>
            ${state.qIdx < qs.length - 1
              ? `<button type="button" class="btn-primary" id="nextBtn">Next Question →</button>`
              : `<button type="button" class="btn-primary" id="finishRoundBottomBtn">Finish & Mark Round →</button>`
            }
          </div>

          <div class="round-dots">${dotsHtml}</div>
        </div>
      `;

      const cropBox = document.getElementById('cropBox');
      if (cropBox) cropBox.onclick = () => openZoom(q.localCrop);

      appRoot.querySelectorAll('.key-btn').forEach(btn => {
        btn.onclick = () => {
          state.selections[q.id] = btn.dataset.key;
          render();
        };
      });
      document.getElementById('clearBtn').onclick = () => {
        delete state.selections[q.id];
        render();
      };
      document.getElementById('prevBtn').onclick = () => {
        state.qIdx = Math.max(0, state.qIdx - 1);
        render();
      };
      const nextBtn = document.getElementById('nextBtn');
      if (nextBtn) nextBtn.onclick = () => { state.qIdx = Math.min(qs.length - 1, state.qIdx + 1); render(); };
      document.getElementById('finishRoundTopBtn').onclick = finishRound;
      const finishBottom = document.getElementById('finishRoundBottomBtn');
      if (finishBottom) finishBottom.onclick = finishRound;
      document.getElementById('exitRoundBtn').onclick = () => { state.stage = 'setup'; render(); };
      appRoot.querySelectorAll('.dot-btn').forEach(btn => {
        btn.onclick = () => { state.qIdx = Number(btn.dataset.dot); render(); };
      });
    }

    function renderResults() {
      const qs = state.roundQuestions;
      let correct = 0, wrong = 0, skipped = 0;
      qs.forEach(q => {
        const chosen = state.selections[q.id];
        if (!chosen) skipped++;
        else if (chosen === q.correctOption) correct++;
        else wrong++;
      });
      const acc = qs.length > 0 ? Math.round((correct / qs.length) * 100) : 0;
      const secs = Math.max(1, Math.round((state.finishedAt - state.startedAt) / 1000));
      const timeLabel = secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`;
      const pool = getPool();
      const hasNextRound = state.roundOffset + state.roundSize < pool.length;

      const reviewHtml = qs.map((q, idx) => {
        const chosen = state.selections[q.id] || null;
        const isCorrect = chosen === q.correctOption;
        const verdictCls = !chosen ? 'skip' : (isCorrect ? 'ok' : 'bad');
        const verdictText = !chosen ? 'Unattempted' : (isCorrect ? 'Correct (+1)' : 'Incorrect (0)');
        const chosenLabel = chosen ? `Option (${KEY_TO_NUM[chosen]})` : 'Not answered';
        const correctLabel = `Option (${KEY_TO_NUM[q.correctOption]})`;

        return `
          <div class="review-card">
            <div class="review-head">
              <div>
                <strong>#${idx + 1} · CBSE Q.${q.qno}</strong>
                <span style="font-size:13px;color:var(--ink-muted);margin-left:8px;">${escapeHtml(q.subjectLabel)}</span>
              </div>
              <span class="verdict ${verdictCls}">${verdictText}</span>
            </div>
            ${q.localCrop ? `
              <div class="crop-wrap" data-zoom="${q.localCrop}">
                <img src="${q.localCrop}" alt="CBSE Q.${q.qno}" />
              </div>
            ` : ''}
            <div class="answer-strip">
              <span>Your Answer: <strong>${chosenLabel}</strong></span>
              <span>Official CBSE Key: <strong style="color:var(--correct);">${correctLabel}</strong></span>
            </div>
            <div class="ai-box" id="ai-${q.id}">${renderAiInnerHtml(q)}</div>
          </div>
        `;
      }).join('');

      appRoot.innerHTML = `
        <div class="card">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
            <div>
              <h1 style="margin-bottom:4px;">Round Marked — Detailed Review</h1>
              <p class="subtitle" style="margin-bottom:0;">Official CBSE Final Answer Key marking + AI explanations for every question in this round.</p>
            </div>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn-secondary" id="backSetupBtn">Round Setup</button>
              ${hasNextRound ? `<button type="button" class="btn-primary" id="nextRoundBtn">Start Next Round →</button>` : ''}
            </div>
          </div>

          <div class="score-grid">
            <div class="stat-box"><div class="stat-label">Score</div><div class="stat-val">${correct} / ${qs.length}</div></div>
            <div class="stat-box"><div class="stat-label">Accuracy</div><div class="stat-val">${acc}%</div></div>
            <div class="stat-box"><div class="stat-label">Correct / Wrong / Skipped</div><div class="stat-val" style="font-size:17px;">${correct} / ${wrong} / ${skipped}</div></div>
            <div class="stat-box"><div class="stat-label">Time Taken</div><div class="stat-val">${timeLabel}</div></div>
          </div>
        </div>

        <div class="review-list">${reviewHtml}</div>
      `;

      document.getElementById('backSetupBtn').onclick = () => { state.stage = 'setup'; render(); };
      const nextRoundBtn = document.getElementById('nextRoundBtn');
      if (nextRoundBtn) {
        nextRoundBtn.onclick = () => startRound(state.roundOffset + state.roundSize);
      }
      appRoot.querySelectorAll('.crop-wrap[data-zoom]').forEach(box => {
        box.onclick = () => openZoom(box.dataset.zoom);
      });
    }

    function renderGrid() {
      const qs = getPool();
      const cards = qs.map(q => `
        <div class="qa-card">
          <div class="qa-head">
            <span>${escapeHtml(q.cycle)} · Q.${q.qno} · ${escapeHtml(q.subjectLabel)}</span>
            <span class="qa-key">Key: (${KEY_TO_NUM[q.correctOption] || q.correctOption})</span>
          </div>
          <div class="qa-img-box" data-zoom="${q.localCrop || ''}">
            ${q.localCrop ? `<img loading="lazy" src="${q.localCrop}" alt="Q.${q.qno}" />` : ''}
          </div>
        </div>
      `).join('');

      appRoot.innerHTML = `
        <div class="card" style="margin-bottom:14px;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
            <strong>Crop Quality Inspection Grid (${qs.length} Qs)</strong>
            <div class="seg">
              <button type="button" class="${state.paperCode === 'PAPER_1' ? 'active' : ''}" data-grid-paper="PAPER_1">Paper 1 (${POOLED_BY_PAPER.PAPER_1.length})</button>
              <button type="button" class="${state.paperCode === 'PAPER_2' ? 'active' : ''}" data-grid-paper="PAPER_2">Paper 2 (${POOLED_BY_PAPER.PAPER_2.length})</button>
            </div>
          </div>
        </div>
        <div class="qa-grid">${cards}</div>
      `;
      appRoot.querySelectorAll('[data-grid-paper]').forEach(btn => {
        btn.onclick = () => {
          state.paperCode = btn.dataset.gridPaper;
          state.subject = 'ALL';
          render();
        };
      });
      appRoot.querySelectorAll('.qa-img-box').forEach(box => {
        if (box.dataset.zoom) box.onclick = () => openZoom(box.dataset.zoom);
      });
    }

    render();
  </script>
</body>
</html>
"""


def main() -> int:
    parser = argparse.ArgumentParser(description="Build local interactive HTML demo for parsed CTET packs.")
    parser.add_argument("--packs", type=str, default="", help="Comma-separated pack IDs to include")
    parser.add_argument("--all", action="store_true", help="Include all JSON packs in papers/ctet/packs/")
    parser.add_argument("--out", type=str, default=str(DEFAULT_OUT), help="Output HTML path")
    args = parser.parse_args()

    pack_ids = [p.strip() for p in args.packs.split(",") if p.strip()] or None
    if args.all:
        pack_ids = None

    packs = load_packs(pack_ids)
    if not packs:
        print("No valid packs loaded.", file=sys.stderr)
        return 1

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    html_out = HTML_TEMPLATE.replace("__PACKS_JSON__", json.dumps(packs, ensure_ascii=False))
    out_path.write_text(html_out, encoding="utf-8")

    total_q = sum(p["totalQuestions"] for p in packs)
    print(f"Built local CTET preview -> {out_path} ({len(packs)} papers, {total_q} questions)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
