'use client';

import React, { useState, useRef } from 'react';
import {
  FileArchive,
  CheckCircle2,
  RefreshCw,
  Upload,
  X,
  FileText,
  Trash2,
  AlertCircle,
  FileCheck,
  Check,
} from 'lucide-react';
import { SourceDocument, SINGAPORE_SCHOOLS } from '@paperforge/shared';

export interface SourcesConsoleProps {
  sources: SourceDocument[];
}

interface IngestionLog {
  step: string;
  status: 'pending' | 'active' | 'done';
}

export const SourcesConsole: React.FC<SourcesConsoleProps> = ({ sources: initialSources }) => {
  const [sources, setSources] = useState<SourceDocument[]>(initialSources);
  const [reprocessingId, setReprocessingId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isIngesting, setIsIngesting] = useState<boolean>(false);

  // Dual files: Question Paper + Answer Key
  const [selectedQpFile, setSelectedQpFile] = useState<File | null>(null);
  const [selectedSolFile, setSelectedSolFile] = useState<File | null>(null);
  const [customTitle, setCustomTitle] = useState<string>('');

  const [isDraggingQp, setIsDraggingQp] = useState<boolean>(false);
  const [isDraggingSol, setIsDraggingSol] = useState<boolean>(false);

  const qpInputRef = useRef<HTMLInputElement>(null);
  const solInputRef = useRef<HTMLInputElement>(null);

  const [ingestionLogs, setIngestionLogs] = useState<IngestionLog[]>([]);
  const [ingestionMessage, setIngestionMessage] = useState<string | null>(null);
  const [ingestionError, setIngestionError] = useState<string | null>(null);

  const fetchSources = async () => {
    try {
      const res = await fetch('/api/sources');
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setSources(data.data);
      }
    } catch {
      // ignore fetch errors
    }
  };

  React.useEffect(() => {
    fetchSources();
  }, []);

  const handleReprocess = async (id: string) => {
    setReprocessingId(id);
    setIngestionError(null);
    setIngestionMessage(null);
    try {
      const res = await fetch('/api/sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync', id }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setIngestionError(data.error || data.message || 'Failed to reprocess source document.');
      } else {
        setIngestionMessage(data.message || 'Source synchronized.');
        await fetchSources();
      }
    } catch {
      setIngestionError('Network error while reprocessing source document.');
    } finally {
      setReprocessingId(null);
    }
  };

  const handleReset = async () => {
    if (!window.confirm('Reset PaperForge to clean production state (0 sources, 0 questions)?')) {
      return;
    }
    try {
      const res = await fetch('/api/sources', { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setSources([]);
        setIngestionMessage('All sources and questions cleared.');
      }
    } catch {
      setIngestionError('Failed to reset store.');
    }
  };

  const handleDeleteSource = async (id: string, filename: string) => {
    if (!window.confirm(`Delete ${filename} and all its extracted questions?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/sources?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setIngestionMessage(`Source ${filename} deleted.`);
        await fetchSources();
      }
    } catch {
      setIngestionError('Failed to delete source document.');
    }
  };

  const handleQpChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedQpFile(file);
      setIngestionError(null);
    }
  };

  const handleSolChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedSolFile(file);
      setIngestionError(null);
    }
  };

  const handleQpDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingQp(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
        setSelectedQpFile(file);
        setIngestionError(null);
      } else {
        setIngestionError('Question Paper must be a valid PDF file.');
      }
    }
  };

  const handleSolDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingSol(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
        setSelectedSolFile(file);
        setIngestionError(null);
      } else {
        setIngestionError('Answer Key must be a valid PDF file.');
      }
    }
  };

  const handleUpload = async (e?: React.FormEvent, forceOverwrite = false) => {
    if (e) e.preventDefault();
    if (!selectedQpFile) {
      setIngestionError('Please select a Question Paper PDF to upload.');
      return;
    }

    setIsIngesting(true);
    setIngestionError(null);
    setIngestionMessage(null);

    setIngestionLogs([
      { step: 'Uploading Question Paper & Solutions PDF...', status: 'active' },
      { step: 'Auto-detecting Junior Colleges, syllabus, and examination metadata...', status: 'pending' },
      { step: 'Computing cryptographic SHA-256 source hash for idempotency...', status: 'pending' },
      { step: 'Extracting question stems, marks, and vector diagram boundaries...', status: 'pending' },
      { step: 'Extracting and synchronizing 1:1 step-by-step marking scheme answers...', status: 'pending' },
      { step: 'Committing to persistent Question Bank and Review Queue...', status: 'pending' },
    ]);

    try {
      setTimeout(() => {
        setIngestionLogs((prev) =>
          prev.map((log, idx) =>
            idx === 0 ? { ...log, status: 'done' } : idx === 1 ? { ...log, status: 'active' } : log
          )
        );
      }, 400);

      setTimeout(() => {
        setIngestionLogs((prev) =>
          prev.map((log, idx) =>
            idx <= 1 ? { ...log, status: 'done' } : idx === 2 ? { ...log, status: 'active' } : log
          )
        );
      }, 800);

      const formData = new FormData();
      formData.append('file', selectedQpFile);
      if (selectedSolFile) {
        formData.append('solutionsFile', selectedSolFile);
      }
      if (customTitle.trim()) {
        formData.append('title', customTitle.trim());
      }
      if (forceOverwrite) {
        formData.append('overwrite', 'true');
      }

      const res = await fetch('/api/sources', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setIngestionLogs((prev) => prev.map((log) => ({ ...log, status: 'done' })));
        setIngestionError(data.message || data.error || 'Ingestion failed.');
        setIsIngesting(false);
        return;
      }

      setIngestionLogs((prev) => prev.map((log) => ({ ...log, status: 'done' })));
      setIngestionMessage(
        `${data.message} (${data.questionsIngested} questions, ${data.telemetry?.totalMarks} marks in ${data.telemetry?.processingTimeMs}ms)`
      );
      setSelectedQpFile(null);
      setSelectedSolFile(null);
      setCustomTitle('');
      setIsModalOpen(false);
      await fetchSources();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Network error during upload.';
      setIngestionError(msg);
    } finally {
      setIsIngesting(false);
    }
  };

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border-subdued pb-5">
        <div>
          <h1 className="text-xl font-semibold text-[#f1f5f9] tracking-tight">
            Singapore Junior College Source Documents
          </h1>
          <p className="text-xs text-[#94a3b8] mt-1">
            Dual Question Paper and Answer Key PDF ingestion with SHA-256 deduplication.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {sources.length > 0 && (
            <button
              onClick={handleReset}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-2 hover:bg-red-500/20 border border-border-subdued hover:border-red-500/40 text-xs text-[#94a3b8] hover:text-red-400 font-medium transition-colors"
              title="Reset to 0 papers"
            >
              <Trash2 size={13} />
              <span>Reset State</span>
            </button>
          )}

          <button
            onClick={() => fetchSources()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-2 hover:bg-surface-3 border border-border-subdued text-xs text-[#cbd5e1] hover:text-[#f1f5f9] font-medium transition-colors"
            title="Refresh Ingested Sources"
          >
            <RefreshCw size={13} />
            <span>Refresh</span>
          </button>

          <button
            onClick={() => {
              setIngestionError(null);
              setIsModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded bg-primary-cyan hover:bg-primary-hover text-[#090e18] font-semibold text-xs transition-colors"
          >
            <Upload size={14} />
            <span>Upload Papers</span>
          </button>
        </div>
      </div>

      {ingestionMessage && (
        <div className="p-3 rounded bg-status-approved/15 border border-status-approved/30 text-xs text-status-approved flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} />
            <span>{ingestionMessage}</span>
          </div>
          <button onClick={() => setIngestionMessage(null)} className="text-status-approved/70 hover:text-status-approved">
            <X size={14} />
          </button>
        </div>
      )}

      {ingestionError && !isModalOpen && (
        <div className="p-3 rounded bg-status-rejected/15 border border-status-rejected/30 text-xs text-status-rejected flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} />
            <span>{ingestionError}</span>
          </div>
          <button onClick={() => setIngestionError(null)} className="text-status-rejected/70 hover:text-status-rejected">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="rounded-lg bg-surface-1 border border-border-subdued overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-surface-2/60 border-b border-border-subdued text-[#94a3b8]">
            <tr>
              <th className="py-3 px-4 font-medium">JC Source</th>
              <th className="py-3 px-4 font-medium">Filename</th>
              <th className="py-3 px-4 font-medium">Subject</th>
              <th className="py-3 px-4 font-medium">SHA-256</th>
              <th className="py-3 px-4 font-medium text-right">Pages</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subdued">
            {sources.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-xs text-[#94a3b8]">
                  <FileArchive size={28} className="mx-auto text-[#64748b] mb-3" />
                  <div className="font-semibold text-sm text-[#f1f5f9]">No Examination Papers Ingested</div>
                  <p className="mt-1 text-xs text-[#64748b] max-w-md mx-auto">
                    Upload a Question Paper PDF and optional Answer Key PDF to start extracting questions.
                  </p>
                  <button
                    onClick={() => {
                      setIngestionError(null);
                      setIsModalOpen(true);
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-surface-2 hover:bg-surface-3 border border-border-active hover:border-primary-cyan text-xs text-primary-cyan font-medium transition-colors"
                  >
                    <Upload size={13} />
                    <span>Upload Papers</span>
                  </button>
                </td>
              </tr>
            ) : (
              sources.map((s) => {
                const isReprocessing = reprocessingId === s.id;
                return (
                  <tr key={s.id} className="hover:bg-surface-2/40 transition-colors">
                    <td className="py-3 px-4 font-medium text-[#f1f5f9] whitespace-nowrap">
                      <span className="font-mono">{s.school}</span>{' '}
                      {SINGAPORE_SCHOOLS[s.school] ? (
                        <span className="text-[#94a3b8] font-normal">({SINGAPORE_SCHOOLS[s.school].name})</span>
                      ) : null}
                    </td>
                    <td className="py-3 px-4 text-[#dee2f1]">
                      {s.filename}
                    </td>
                    <td className="py-3 px-4 font-mono uppercase text-primary-cyan whitespace-nowrap">
                      {s.subject} P{s.paperNumber}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#64748b] whitespace-nowrap">
                      {s.sourceHash.slice(0, 12)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#dee2f1] whitespace-nowrap">
                      {s.pageCount}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[10px] bg-status-approved/15 text-status-approved border border-status-approved/30">
                        {s.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleReprocess(s.id)}
                          disabled={isReprocessing}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-surface-2 hover:bg-surface-3 border border-border-subdued text-[11px] text-[#cbd5e1] transition-colors disabled:opacity-50"
                        >
                          <RefreshCw size={11} className={isReprocessing ? 'animate-spin' : ''} />
                          <span>Reprocess</span>
                        </button>
                        <button
                          onClick={() => handleDeleteSource(s.id, s.filename)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-surface-2 hover:bg-red-500/20 border border-border-subdued hover:border-red-500/40 text-[11px] text-[#94a3b8] hover:text-red-400 transition-colors"
                          title="Delete source paper"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Upload & Ingestion Modal: Dual Question Paper + Answer Key */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-surface-1 border border-border-active rounded-lg max-w-2xl w-full p-6 space-y-5 text-[#f1f5f9]">
            <div className="flex items-center justify-between border-b border-border-subdued pb-4">
              <div>
                <h2 className="text-base font-semibold text-[#f1f5f9]">Upload Question Paper &amp; Solutions</h2>
                <p className="text-xs text-[#94a3b8] mt-0.5">
                  Attach a Question Paper PDF and its matching Answer Key PDF for extraction.
                </p>
              </div>
              <button
                onClick={() => {
                  if (!isIngesting) {
                    setIngestionError(null);
                    setIsModalOpen(false);
                  }
                }}
                aria-label="Close upload dialog"
                className="p-1 rounded hover:bg-surface-2 text-[#94a3b8] hover:text-[#f1f5f9]"
              >
                <X size={18} />
              </button>
            </div>

            {/* Direct Dual Dropzones Form */}
            <form onSubmit={(e) => handleUpload(e, false)} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Dropzone 1: Question Paper */}
                <div>
                  <label className="flex items-center justify-between text-xs text-[#94a3b8] mb-1.5">
                    <span className="font-medium text-primary-cyan">1. Question Paper PDF *</span>
                    <span className="text-[11px] text-[#64748b]">Required</span>
                  </label>
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingQp(true);
                    }}
                    onDragLeave={() => setIsDraggingQp(false)}
                    onDrop={handleQpDrop}
                    onClick={() => qpInputRef.current?.click()}
                    className={`p-4 border border-dashed rounded-lg text-center cursor-pointer transition-colors min-h-[120px] flex flex-col items-center justify-center ${
                      isDraggingQp
                        ? 'border-primary-cyan bg-primary-cyan/10'
                        : selectedQpFile
                        ? 'border-status-approved/50 bg-status-approved/5'
                        : 'border-border-active bg-surface-2 hover:border-primary-cyan/50 hover:bg-surface-3'
                    }`}
                  >
                    <input
                      ref={qpInputRef}
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={handleQpChange}
                      className="hidden"
                    />

                    {selectedQpFile ? (
                      <div className="space-y-1 text-center">
                        <div className="w-8 h-8 rounded-full bg-status-approved/20 text-status-approved flex items-center justify-center mx-auto">
                          <FileCheck size={16} />
                        </div>
                        <div className="font-medium text-xs text-[#f1f5f9] max-w-[200px] truncate mx-auto">
                          {selectedQpFile.name}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#94a3b8]">
                          {(selectedQpFile.size / 1024).toFixed(1)} KB
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <FileText size={20} className="mx-auto text-primary-cyan/70" />
                        <div className="text-xs font-medium text-[#f1f5f9]">Select Question Paper</div>
                        <div className="text-[11px] text-[#64748b]">e.g. Promo Practice Paper 3.pdf</div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Dropzone 2: Answer Key / Solutions */}
                <div>
                  <label className="flex items-center justify-between text-xs text-[#94a3b8] mb-1.5">
                    <span className="font-medium text-[#f1f5f9]">2. Answer Key / Solutions PDF</span>
                    <span className="text-[11px] text-[#64748b]">Recommended</span>
                  </label>
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingSol(true);
                    }}
                    onDragLeave={() => setIsDraggingSol(false)}
                    onDrop={handleSolDrop}
                    onClick={() => solInputRef.current?.click()}
                    className={`p-4 border border-dashed rounded-lg text-center cursor-pointer transition-colors min-h-[120px] flex flex-col items-center justify-center ${
                      isDraggingSol
                        ? 'border-primary-cyan bg-primary-cyan/10'
                        : selectedSolFile
                        ? 'border-status-approved/50 bg-status-approved/5'
                        : 'border-border-active bg-surface-2 hover:border-primary-cyan/50 hover:bg-surface-3'
                    }`}
                  >
                    <input
                      ref={solInputRef}
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={handleSolChange}
                      className="hidden"
                    />

                    {selectedSolFile ? (
                      <div className="space-y-1 text-center">
                        <div className="w-8 h-8 rounded-full bg-status-approved/20 text-status-approved flex items-center justify-center mx-auto">
                          <Check size={16} />
                        </div>
                        <div className="font-medium text-xs text-[#f1f5f9] max-w-[200px] truncate mx-auto">
                          {selectedSolFile.name}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#94a3b8]">
                          {(selectedSolFile.size / 1024).toFixed(1)} KB
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <FileText size={20} className="mx-auto text-[#94a3b8]" />
                        <div className="text-xs font-medium text-[#f1f5f9]">Select Solutions Paper</div>
                        <div className="text-[11px] text-[#64748b]">e.g. Solutions.pdf (optional)</div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Optional Custom Paper Title */}
              <div>
                <label className="block text-xs text-[#94a3b8] mb-1">
                  Custom Paper Title <span className="text-[#64748b]">(Optional — auto-detected if left empty)</span>
                </label>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="e.g. Promo Practice Paper 3 [JPJC 2022]"
                  className="w-full bg-surface-2 border border-border-subdued rounded px-3 py-2 text-xs text-[#f1f5f9] focus:border-primary-cyan focus:outline-none"
                />
              </div>

              {/* In-Modal Error & Duplicate Handling */}
              {ingestionError && (
                <div className="p-3.5 rounded-lg bg-status-rejected/15 border border-status-rejected/30 text-xs text-status-rejected space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle size={16} className="shrink-0 mt-0.5 text-status-rejected" />
                      <span className="font-medium leading-relaxed">{ingestionError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIngestionError(null)}
                      className="text-status-rejected/70 hover:text-status-rejected shrink-0"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  {ingestionError.includes('collision') && (
                    <div className="flex items-center gap-2 pt-2 border-t border-status-rejected/25 text-xs">
                      <button
                        type="button"
                        onClick={() => handleUpload(undefined, true)}
                        className="px-3 py-1.5 rounded bg-primary-cyan hover:bg-primary-hover text-[#090e18] font-semibold transition-colors"
                      >
                        Overwrite &amp; Re-Ingest
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await handleReset();
                          setIngestionError(null);
                        }}
                        className="px-3 py-1.5 rounded bg-surface-2 hover:bg-surface-3 text-[#cbd5e1] border border-border-subdued transition-colors"
                      >
                        Reset All (0 Papers)
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Ingestion Progress */}
              {isIngesting && (
                <div className="p-4 rounded-lg bg-chassis border border-border-active space-y-2.5">
                  <div className="flex items-center gap-2 text-xs text-primary-cyan font-medium">
                    <RefreshCw size={13} className="animate-spin" />
                    <span>Ingesting paper...</span>
                  </div>
                  <div className="space-y-1.5 font-mono text-[11px]">
                    {ingestionLogs.map((log, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        {log.status === 'done' ? (
                          <CheckCircle2 size={12} className="text-status-approved shrink-0" />
                        ) : log.status === 'active' ? (
                          <RefreshCw size={12} className="text-primary-cyan animate-spin shrink-0" />
                        ) : (
                          <div className="w-3 h-3 rounded-full border border-border-subdued shrink-0" />
                        )}
                        <span
                          className={
                            log.status === 'done'
                              ? 'text-[#94a3b8]'
                              : log.status === 'active'
                              ? 'text-[#f1f5f9] font-semibold'
                              : 'text-[#64748b]'
                          }
                        >
                          {log.step}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-border-subdued">
                <button
                  type="button"
                  onClick={() => {
                    setIngestionError(null);
                    setIsModalOpen(false);
                  }}
                  disabled={isIngesting}
                  className="px-4 py-2 rounded bg-surface-2 hover:bg-surface-3 text-xs text-[#cbd5e1] font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!selectedQpFile || isIngesting}
                  className="flex items-center gap-1.5 px-4 py-2 rounded bg-primary-cyan hover:bg-primary-hover text-[#090e18] font-semibold text-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Upload size={14} />
                  <span>Upload &amp; Ingest</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
