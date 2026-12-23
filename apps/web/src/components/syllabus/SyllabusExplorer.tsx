'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { SubjectId, SINGAPORE_A_LEVEL_SYLLABI, SUBJECT_METADATA } from '@paperforge/shared';

export interface SyllabusExplorerProps {
  activeSubject: SubjectId;
}

export const SyllabusExplorer: React.FC<SyllabusExplorerProps> = ({ activeSubject }) => {
  const syllabus = SINGAPORE_A_LEVEL_SYLLABI[activeSubject];
  const meta = SUBJECT_METADATA[activeSubject];
  const [expandedChapterIds, setExpandedChapterIds] = useState<Set<string>>(
    () => new Set(syllabus.chapters[0] ? [syllabus.chapters[0].id] : [])
  );

  useEffect(() => {
    const firstId = SINGAPORE_A_LEVEL_SYLLABI[activeSubject].chapters[0]?.id;
    setExpandedChapterIds(new Set(firstId ? [firstId] : []));
  }, [activeSubject]);

  const toggleChapter = (id: string) => {
    setExpandedChapterIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-border-subdued pb-5">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-semibold text-[#f1f5f9] tracking-tight">
              Singapore-Cambridge Curriculum Taxonomy
            </h1>
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-surface-2 text-primary-cyan border border-primary-cyan/30">
              {syllabus.effectiveVersion}
            </span>
          </div>
          <p className="text-xs text-[#94a3b8] mt-1">
            SEAB Syllabus <span className="font-mono text-[#cbd5e1]">{meta.syllabusCode}</span> · {meta.name}
          </p>
        </div>

        <Link
          href="/sg/analytics"
          className="text-xs text-primary-cyan hover:underline underline-offset-4 self-start sm:self-auto"
        >
          View Syllabus Coverage →
        </Link>
      </div>

      <div className="rounded-lg bg-surface-1 border border-border-subdued divide-y divide-border-subdued overflow-hidden">
        {syllabus.chapters.map((ch) => {
          const isExpanded = expandedChapterIds.has(ch.id);
          return (
            <div key={ch.id}>
              <div
                role="button"
                tabIndex={0}
                aria-expanded={isExpanded}
                onClick={() => toggleChapter(ch.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleChapter(ch.id);
                  }
                }}
                className="px-4 py-3.5 flex items-center justify-between gap-4 cursor-pointer hover:bg-surface-2/60 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="mt-0.5 flex-shrink-0">
                    {isExpanded ? (
                      <ChevronDown size={15} className="text-primary-cyan" />
                    ) : (
                      <ChevronRight size={15} className="text-[#94a3b8]" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="font-mono text-xs font-semibold tabular-nums text-primary-cyan">
                        Ch. {ch.chapterNumber}
                      </span>
                      <span className="text-sm font-medium text-[#f1f5f9]">
                        {ch.name}
                      </span>
                    </div>
                    <p className="text-xs text-[#94a3b8] mt-0.5 max-w-[65ch]">{ch.description}</p>
                  </div>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#94a3b8] flex-shrink-0">
                  {ch.subtopics.length} {ch.subtopics.length === 1 ? 'subtopic' : 'subtopics'}
                </span>
              </div>

              {isExpanded && (
                <div className="bg-surface-2/30 border-t border-border-subdued divide-y divide-border-subdued/60">
                  {ch.subtopics.map((sub) => (
                    <div key={sub.id} className="px-4 pl-11 py-3 space-y-2">
                      <div className="text-xs font-medium text-[#dee2f1]">
                        {sub.name}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {sub.keywords.map((kw) => (
                          <span
                            key={kw}
                            className="px-2 py-0.5 rounded bg-surface-1 border border-border-subdued text-[11px] text-[#cbd5e1]"
                          >
                            {kw}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
