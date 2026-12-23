'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Layers,
  RotateCcw,
  Target,
  XCircle,
} from 'lucide-react';
import { PaperForgeMark } from '../brand/PaperForgeMark';

interface PublicCtetLandingProps {
  publishedQuestions: number;
  publishedPapers: number;
}

const SAMPLE_QUESTION = {
  subject: 'Child Development & Pedagogy · Paper 1 & 2',
  stem: 'According to Lev Vygotsky’s sociocultural theory, which instructional strategy best supports a learner working within their Zone of Proximal Development (ZPD)?',
  options: [
    { key: 'A', text: 'Waiting until the child reaches biological maturation before introducing the task' },
    { key: 'B', text: 'Providing temporary, graduated scaffolding that is withdrawn as competence grows' },
    { key: 'C', text: 'Replacing peer interaction with silent individual drill sheets' },
    { key: 'D', text: 'Rewarding only error-free final answers with external tokens' },
  ] as const,
  correctKey: 'B',
  explanation:
    'Vygotsky defined the ZPD as the gap between what a learner can do independently and what they can achieve with guided assistance. Scaffolding (Wood, Bruner & Ross) operationalizes this by offering calibrated hints and gradually fading support.',
  citation: 'NCERT Class XI Psychology · Ch. 4 & CTET CDP Core Syllabus',
};

const MISTAKE_TAGS = ['Concept Gap', 'Silly Mistake', 'Misread Question', 'Sure Shot'] as const;

const PAPER_STRUCTURE = [
  {
    paper: 'Paper 1 (Classes I–V)',
    stage: 'Primary Teacher',
    sections: [
      'Child Development & Pedagogy (30)',
      'Language I — English (30)',
      'Language II — English (30)',
      'Mathematics (30)',
      'Environmental Studies (30)',
    ],
    total: '150 MCQs · 150 Marks',
    duration: '150 min',
  },
  {
    paper: 'Paper 2 (Classes VI–VIII)',
    stage: 'Elementary Teacher',
    sections: [
      'Child Development & Pedagogy (30)',
      'Language I — English (30)',
      'Language II — English (30)',
      'Mathematics & Science (60) OR Social Studies (60)',
    ],
    total: '150 MCQs · 150 Marks',
    duration: '150 min',
  },
];

export function PublicCtetLanding({
  publishedQuestions,
  publishedPapers,
}: PublicCtetLandingProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  const isAnswered = selectedKey !== null;
  const isCorrect = selectedKey === SAMPLE_QUESTION.correctKey;

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#18181B] selection:bg-[#CCFBF1] selection:text-[#115E59] overflow-x-clip">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-[#FFFFFF]/95 backdrop-blur border-b border-[#E5E2DA]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-8 min-w-0">
            <a
              href="#top"
              className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-[#18181B] whitespace-nowrap"
            >
              <PaperForgeMark size={26} />
              <span>PaperForge</span>
              <span className="hidden sm:inline text-xs font-medium text-[#71717A] border-l border-[#E5E2DA] pl-2.5">
                CTET
              </span>
            </a>

            <nav aria-label="Landing navigation" className="hidden md:flex items-center gap-6 text-sm text-[#52525B]">
              <a href="#preview" className="hover:text-[#18181B] transition-colors">
                Interactive Demo
              </a>
              <a href="#features" className="hover:text-[#18181B] transition-colors">
                How It Works
              </a>
              <a href="#syllabus" className="hover:text-[#18181B] transition-colors">
                Paper 1 &amp; 2 Syllabus
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link
              href="/india/login"
              className="px-3 py-2 rounded-md text-xs sm:text-sm font-medium text-[#3F3F46] hover:text-[#18181B] hover:bg-[#F4F3EE] transition-colors whitespace-nowrap"
            >
              Sign In
            </Link>
            <Link
              href="/india/login"
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-md bg-[#0F766E] hover:bg-[#115E59] text-xs sm:text-sm font-medium text-white transition-colors whitespace-nowrap"
            >
              <span>Start Free</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="border-b border-[#e2e8f0] bg-gradient-to-b from-[#ffffff] to-[#f6f7f9]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            {/* Hero Copy */}
            <div className="lg:col-span-6 space-y-6 pt-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#eff6ff] border border-[#bfdbfe] text-xs font-medium text-[#1d4ed8]">
                <span>CBSE CTET Paper I &amp; Paper II · English Desk</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[#0f172a] leading-[1.12]">
                Clear CBSE CTET with real CBT mocks and 1-to-1 mistake analysis.
              </h1>

              <p className="text-base text-[#475569] leading-relaxed max-w-[54ch]">
                Practice full 150-minute NTA-style computer-based papers, drill weak NCERT chapters
                one-by-one, and tag every error so you never repeat the same mistake on exam day.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/india/login"
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-sm font-semibold text-white transition-colors shadow-xs"
                >
                  <span>Create Free Candidate Account</span>
                  <ArrowRight size={15} />
                </Link>
                <a
                  href="#syllabus"
                  className="inline-flex items-center justify-center px-5 py-3 rounded-md bg-[#ffffff] hover:bg-[#f8fafc] border border-[#cbd5e1] text-sm font-medium text-[#0f172a] transition-colors"
                >
                  Explore Syllabus
                </a>
              </div>

              {/* Grounded Platform Metrics */}
              <div className="pt-4 grid grid-cols-3 gap-4 border-t border-[#e2e8f0]">
                <div>
                  <p className="text-2xl font-bold text-[#0f172a] tabular-nums">
                    {publishedQuestions > 0 ? `${publishedQuestions}+` : '48+'}
                  </p>
                  <p className="text-xs text-[#64748b] mt-0.5">Verified CTET MCQs</p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-[#0f172a] tabular-nums">
                    {publishedPapers > 0 ? publishedPapers : 2}
                  </p>
                  <p className="text-xs text-[#64748b] mt-0.5">Full CBT Mock Papers</p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-[#059669] tabular-nums">90 / 150</p>
                  <p className="text-xs text-[#64748b] mt-0.5">Qualifying Target (60%)</p>
                </div>
              </div>
            </div>

            {/* Interactive Live CBT + 1-to-1 Analysis Preview */}
            <div id="preview" className="lg:col-span-6">
              <div className="rounded-xl border border-[#cbd5e1] bg-[#ffffff] shadow-sm overflow-hidden">
                {/* Mock Exam Top Bar */}
                <div className="bg-[#0f172a] text-white px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#94a3b8] truncate">
                      Live Sample · {SAMPLE_QUESTION.subject}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0 text-xs tabular-nums">
                    <span className="inline-flex items-center gap-1 text-[#fbbf24] font-medium">
                      <Clock size={13} />
                      <span>00:42</span>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#1e293b] text-[#e2e8f0]">
                      +1 / 0
                    </span>
                  </div>
                </div>

                {/* Mini NTA Palette Strip */}
                <div className="px-4 py-2.5 bg-[#f8fafc] border-b border-[#e2e8f0] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((num) => {
                      const active = num === 1;
                      const style =
                        active && isAnswered
                          ? isCorrect
                            ? 'bg-[#059669] text-white border-[#059669]'
                            : 'bg-[#be123c] text-white border-[#be123c]'
                          : active
                          ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]'
                          : num === 2
                          ? 'bg-[#059669]/15 text-[#047857] border-[#a7f3d0]'
                          : num === 3
                          ? 'bg-[#fef3c7] text-[#b45309] border-[#fde68a]'
                          : 'bg-white text-[#64748b] border-[#cbd5e1]';
                      return (
                        <span
                          key={num}
                          className={`inline-flex h-6 w-6 items-center justify-center rounded border text-xs font-semibold tabular-nums ${style}`}
                        >
                          {num}
                        </span>
                      );
                    })}
                  </div>
                  <span>Click an option below to test instant analysis</span>
                </div>

                {/* Question Body */}
                <div className="p-5 space-y-4">
                  <p className="text-sm font-medium text-[#0f172a] leading-relaxed">
                    <span className="font-semibold text-[#1d4ed8] mr-1.5">Q1.</span>
                    {SAMPLE_QUESTION.stem}
                  </p>

                  <div className="space-y-2">
                    {SAMPLE_QUESTION.options.map((opt) => {
                      const isSelected = selectedKey === opt.key;
                      const isRightOption = opt.key === SAMPLE_QUESTION.correctKey;

                      let rowClass =
                        'border-[#e2e8f0] bg-[#ffffff] hover:border-[#94a3b8] hover:bg-[#f8fafc] text-[#1e293b]';
                      if (isAnswered) {
                        if (isRightOption) {
                          rowClass = 'border-[#059669] bg-[#ecfdf5] text-[#064e3b]';
                        } else if (isSelected && !isRightOption) {
                          rowClass = 'border-[#be123c] bg-[#fff1f2] text-[#881337]';
                        } else {
                          rowClass = 'border-[#e2e8f0] bg-[#f8fafc] text-[#64748b]';
                        }
                      }

                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setSelectedKey(opt.key)}
                          className={`w-full text-left px-3.5 py-2.5 rounded-lg border text-xs sm:text-[13px] transition-colors flex items-start gap-2.5 ${rowClass}`}
                        >
                          <span className="inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border border-current text-[11px] font-semibold mt-0.5">
                            {opt.key}
                          </span>
                          <span className="leading-snug flex-1">{opt.text}</span>
                          {isAnswered && isRightOption && (
                            <CheckCircle2 size={16} className="text-[#059669] flex-shrink-0 mt-0.5" />
                          )}
                          {isAnswered && isSelected && !isRightOption && (
                            <XCircle size={16} className="text-[#be123c] flex-shrink-0 mt-0.5" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Instant 1-to-1 Analysis Drawer */}
                  {isAnswered ? (
                    <div className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs font-semibold ${
                            isCorrect ? 'text-[#047857]' : 'text-[#be123c]'
                          }`}
                        >
                          {isCorrect
                            ? 'Correct (+1 mark) · Solid conceptual grasp'
                            : 'Incorrect (0 marks · No negative marking)'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedKey(null);
                            setSelectedTag(null);
                          }}
                          className="text-xs font-medium text-[#475569] hover:text-[#0f172a] inline-flex items-center gap-1"
                        >
                          <RotateCcw size={12} />
                          Reset
                        </button>
                      </div>

                      <p className="text-xs text-[#334155] leading-relaxed">
                        {SAMPLE_QUESTION.explanation}
                      </p>
                      <p className="text-[11px] text-[#64748b] font-medium">
                        Reference: {SAMPLE_QUESTION.citation}
                      </p>

                      <div className="pt-2 border-t border-[#e2e8f0] space-y-1.5">
                        <p className="text-[11px] font-medium text-[#475569]">
                          1-to-1 Mistake / Outcome Tag:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {MISTAKE_TAGS.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => setSelectedTag(tag)}
                              className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                                selectedTag === tag
                                  ? 'bg-[#0f172a] text-white border-[#0f172a]'
                                  : 'bg-white text-[#475569] border-[#cbd5e1] hover:border-[#94a3b8]'
                              }`}
                            >
                              {tag}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between text-xs text-[#64748b] pt-1">
                      <span>Pick an option to inspect the NCERT explanation &amp; mistake tags.</span>
                      <Link
                        href="/india/login"
                        className="font-medium text-[#1d4ed8] hover:underline whitespace-nowrap ml-2"
                      >
                        Full CBT →
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Workflow Features */}
        <section id="features" className="max-w-6xl mx-auto px-4 sm:px-6 py-14 space-y-8">
          <div className="max-w-[60ch] space-y-2">
            <h2 className="text-2xl font-bold tracking-tight text-[#0f172a]">
              Built around how serious CTET candidates actually prepare
            </h2>
            <p className="text-sm text-[#475569] leading-relaxed">
              Every attempt is timed, scored to official CBSE rules, and broken down question by
              question so your study hours go straight to weak chapters.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <article className="rounded-xl border border-[#e2e8f0] bg-[#ffffff] p-6 space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#eff6ff] text-[#1d4ed8]">
                <Clock size={20} />
              </div>
              <h3 className="text-base font-semibold text-[#0f172a]">
                NTA-Style CBT Simulator
              </h3>
              <p className="text-sm text-[#475569] leading-relaxed">
                Practice under real 150-minute countdown conditions with the 5-state question
                palette, Mark for Review, section switching, and automatic cloud save.
              </p>
            </article>

            <article className="rounded-xl border border-[#e2e8f0] bg-[#ffffff] p-6 space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#fef3c7] text-[#b45309]">
                <Target size={20} />
              </div>
              <h3 className="text-base font-semibold text-[#0f172a]">
                1-to-1 Question Analysis
              </h3>
              <p className="text-sm text-[#475569] leading-relaxed">
                Review every submitted attempt question-by-question. Spot questions where you spent
                over 60 seconds, tag Concept Gaps vs Silly Mistakes, and save personal revision
                notes.
              </p>
            </article>

            <article className="rounded-xl border border-[#e2e8f0] bg-[#ffffff] p-6 space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#ecfdf5] text-[#059669]">
                <BarChart3 size={20} />
              </div>
              <h3 className="text-base font-semibold text-[#0f172a]">
                Chapter Mastery &amp; Mistake Retry
              </h3>
              <p className="text-sm text-[#475569] leading-relaxed">
                Chapters below 60% accuracy are flagged automatically. Launch a one-click Mistake
                Retry drill to re-attempt every question you previously got wrong or guessed.
              </p>
            </article>
          </div>
        </section>

        {/* Syllabus & Paper Breakdown */}
        <section id="syllabus" className="border-y border-[#e2e8f0] bg-[#ffffff]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-2 max-w-[60ch]">
                <h2 className="text-2xl font-bold tracking-tight text-[#0f172a]">
                  Complete CBSE CTET Paper 1 &amp; Paper 2 Coverage
                </h2>
                <p className="text-sm text-[#475569] leading-relaxed">
                  Switch seamlessly between Primary (Classes I–V) and Elementary (Classes VI–VIII)
                  tracks, including separate Math &amp; Science and Social Studies Paper 2 streams.
                </p>
              </div>
              <span className="text-xs font-medium text-[#475569] bg-[#f8fafc] border border-[#e2e8f0] px-3 py-1.5 rounded-md">
                +1 Mark per MCQ · Zero Negative Marking
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {PAPER_STRUCTURE.map((item) => (
                <div
                  key={item.paper}
                  className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-semibold text-[#0f172a]">{item.paper}</h3>
                        <p className="text-xs text-[#64748b] mt-0.5">{item.stage}</p>
                      </div>
                      <span className="text-xs font-semibold text-[#1d4ed8] bg-[#eff6ff] border border-[#bfdbfe] px-2.5 py-1 rounded-md whitespace-nowrap">
                        {item.duration}
                      </span>
                    </div>

                    <ul className="space-y-2">
                      {item.sections.map((sec) => (
                        <li
                          key={sec}
                          className="flex items-center gap-2 text-sm text-[#334155]"
                        >
                          <BookOpenCheck size={15} className="text-[#059669] flex-shrink-0" />
                          <span>{sec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-4 border-t border-[#e2e8f0] flex items-center justify-between">
                    <span className="text-xs font-medium text-[#475569] tabular-nums">
                      {item.total}
                    </span>
                    <Link
                      href="/india/login"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1d4ed8] hover:text-[#1e40af]"
                    >
                      <span>Start Practicing</span>
                      <ArrowRight size={13} />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14">
          <div className="rounded-2xl bg-[#0f172a] text-white p-8 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-[54ch]">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#93c5fd]">
                <Layers size={14} />
                <span>Personal Progress Account</span>
              </div>
              <h2 className="text-2xl font-bold tracking-tight">
                Ready to benchmark your CTET score?
              </h2>
              <p className="text-sm text-[#cbd5e1] leading-relaxed">
                Sign in or create a free candidate account to save CBT attempts, unlock 1-to-1
                mistake tagging, and track chapter accuracy over time.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 flex-shrink-0">
              <Link
                href="/india/login"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-md bg-[#2563eb] hover:bg-[#1d4ed8] text-sm font-semibold text-white transition-colors"
              >
                <span>Get Started Free</span>
                <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#e2e8f0] bg-[#ffffff]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#64748b]">
          <span>PaperForge India · CBSE CTET Paper I &amp; Paper II Practice Platform</span>
          <div className="flex items-center gap-5">
            <a href="#preview" className="hover:text-[#0f172a] transition-colors">
              Interactive Sample
            </a>
            <a href="#syllabus" className="hover:text-[#0f172a] transition-colors">
              Syllabus
            </a>
            <Link href="/india/login" className="font-medium text-[#1d4ed8] hover:underline">
              Candidate Sign In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
