'use client';

import React, { useState, useEffect } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { ReviewItem } from '@paperforge/shared';
import { useAuth } from '../auth/AuthProvider';

export interface ReviewQueueProps {
  initialItems: ReviewItem[];
  onRefresh?: () => void;
}

export const ReviewQueue: React.FC<ReviewQueueProps> = ({ initialItems, onRefresh }) => {
  const { user } = useAuth();
  const reviewerName = user?.name || user?.email || 'Reviewer';

  const [items, setItems] = useState<ReviewItem[]>(initialItems);
  const [selectedId, setSelectedId] = useState<string>(initialItems[0]?.id || '');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setItems(initialItems);
    if (initialItems.length > 0 && (!selectedId || !initialItems.some((i) => i.id === selectedId))) {
      setSelectedId(initialItems[0].id);
    }
  }, [initialItems, selectedId]);

  const selectedItem = items.find((i) => i.id === selectedId) || items[0];

  const handleResolve = async (decision: 'APPROVE' | 'REJECT' | 'OVERRIDE') => {
    if (!selectedItem) return;

    setSubmitting(true);
    try {
      await fetch('/api/review', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedItem.id,
          decision,
          reviewerId: reviewerName,
          notes: resolutionNotes,
        }),
      });

      setItems((prev) =>
        prev.map((item) =>
          item.id === selectedItem.id
            ? {
                ...item,
                status: decision === 'REJECT' ? 'DISMISSED' : 'RESOLVED',
                reviewedBy: reviewerName,
                reviewedAt: new Date().toISOString(),
                details: { ...item.details, decision, resolutionNotes },
              }
            : item
        )
      );
      setResolutionNotes('');
      if (onRefresh) onRefresh();
    } catch {
      // ignore
    } finally {
      setSubmitting(false);
    }
  };

  const pendingCount = items.filter((i) => i.status === 'PENDING').length;

  return (
    <div className="flex flex-col lg:flex-row h-full w-full overflow-hidden">
      {/* Items List */}
      <div className="w-full lg:w-[42%] max-h-[45vh] lg:max-h-none lg:h-full flex flex-col border-b lg:border-b-0 lg:border-r border-border-subdued bg-chassis overflow-hidden">
        <div className="px-5 py-4 border-b border-border-subdued bg-surface-1 flex items-center justify-between gap-3">
          <h1 className="text-base font-semibold text-[#f1f5f9] tracking-tight">
            Review Queue
          </h1>
          <span
            className={`text-xs font-mono tabular-nums px-2 py-0.5 rounded border ${
              pendingCount > 0
                ? 'text-status-warning bg-status-warning/15 border-status-warning/40'
                : 'text-status-approved bg-status-approved/15 border-status-approved/40'
            }`}
          >
            {pendingCount} Pending
          </span>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-border-subdued">
          {items.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#94a3b8] space-y-2">
              <div className="font-semibold text-sm text-[#f1f5f9]">Review Queue is Empty</div>
              <p className="text-xs text-[#64748b] max-w-xs mx-auto">
                No flagged items or tutor error reports require attention right now.
              </p>
            </div>
          ) : (
            items.map((item) => {
              const isSelected = item.id === selectedItem?.id;
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  aria-selected={isSelected}
                  onClick={() => setSelectedId(item.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(item.id);
                    }
                  }}
                  className={`px-5 py-3.5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-surface-2 border-l-2 border-primary-cyan'
                      : 'bg-surface-1/40 hover:bg-surface-2/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-mono font-semibold text-primary-cyan truncate">
                      {item.issueType}
                    </span>
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded flex-shrink-0 ${
                        item.status === 'PENDING'
                          ? 'bg-status-warning/15 text-status-warning border border-status-warning/40'
                          : 'bg-status-approved/15 text-status-approved border border-status-approved/40'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>

                  <div className="text-xs text-[#dee2f1] truncate">
                    <span className="font-mono">{item.entityId}</span>{' '}
                    <span className="text-[#94a3b8]">({item.entityType})</span>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#94a3b8] font-mono tabular-nums">
                    <span>Confidence: {(item.confidence * 100).toFixed(0)}%</span>
                    <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Detail & Decision Pane */}
      <div className="flex-1 h-full flex flex-col bg-surface-1 p-6 overflow-y-auto space-y-6">
        {selectedItem ? (
          <>
            <div className="border-b border-border-subdued pb-4">
              <div className="text-xs font-mono text-[#94a3b8] tabular-nums">
                Item #{selectedItem.id} · Confidence {(selectedItem.confidence * 100).toFixed(0)}%
              </div>
              <h2 className="text-lg font-semibold text-[#f1f5f9] mt-1">
                {selectedItem.issueType}
              </h2>
              <p className="text-xs text-[#94a3b8] mt-1">
                Inspect extraction details below and record a reviewer decision.
              </p>
            </div>

            {/* Diagnostic Details */}
            <div className="rounded-lg bg-surface-2/60 border border-border-subdued overflow-hidden">
              <div className="px-4 py-2.5 border-b border-border-subdued text-xs font-medium text-[#94a3b8]">
                Diagnostic Details
              </div>
              <pre className="text-xs font-mono text-[#cbd5e1] p-4 overflow-x-auto">
                {JSON.stringify(selectedItem.details, null, 2)}
              </pre>
            </div>

            {/* Action Box */}
            {selectedItem.status === 'PENDING' ? (
              <div className="p-5 rounded-lg bg-surface-2/60 border border-border-active space-y-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#f1f5f9]">Submit Reviewer Decision</span>
                  <span className="text-[#94a3b8]">Reviewer: {reviewerName}</span>
                </div>

                <textarea
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  aria-label="Reviewer decision resolution notes"
                  placeholder="Add notes for audit log (e.g. verified against official 9758 syllabus guidelines)..."
                  className="w-full h-24 p-2.5 rounded bg-surface-1 border border-border-subdued text-xs text-[#dee2f1] focus:outline-none focus:border-primary-cyan"
                />

                <div className="flex items-center gap-3 flex-wrap">
                  <button
                    onClick={() => handleResolve('APPROVE')}
                    disabled={submitting}
                    className="flex items-center gap-1.5 px-4 py-2 rounded bg-status-approved hover:bg-emerald-500 text-[#090e18] text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    <CheckCircle2 size={15} />
                    <span>Approve Classification</span>
                  </button>

                  <button
                    onClick={() => handleResolve('REJECT')}
                    disabled={submitting}
                    className="flex items-center gap-1.5 px-4 py-2 rounded bg-surface-1 hover:bg-surface-3 border border-border-subdued hover:border-status-error text-status-error text-xs font-medium transition-colors disabled:opacity-50"
                  >
                    <XCircle size={15} />
                    <span>Dismiss / Reject</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-lg bg-status-approved/10 border border-status-approved/30 text-xs text-status-approved flex items-center gap-2">
                <CheckCircle2 size={16} className="flex-shrink-0" />
                <span>
                  Resolved by {selectedItem.reviewedBy || 'Reviewer'} at{' '}
                  <span className="font-mono tabular-nums">
                    {selectedItem.reviewedAt ? new Date(selectedItem.reviewedAt).toLocaleString() : '—'}
                  </span>
                </span>
              </div>
            )}
          </>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-2 max-w-md mx-auto">
            <h2 className="text-base font-semibold text-[#f1f5f9]">No Item Selected</h2>
            <p className="text-xs text-[#94a3b8] leading-relaxed">
              When questions are flagged for review or reported by tutors, they will appear in the queue on the left for verification.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
