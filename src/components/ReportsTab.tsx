import {
  Check,
  Copy,
  Database,
  Download,
  FileText,
  Loader2,
  Printer,
  Share2,
  Trash2,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {COLOR_TOKENS} from '../data/defaults';
import {generateDepartmentReportApi, pushToExternalDb} from '../services/api';
import {
  Department,
  DepartmentReport,
  ExternalDbConfig,
  InvestigationSession,
  ReportMetrics,
} from '../types/brainstrom';

interface ReportsTabProps {
  departments: Department[];
  sessions: InvestigationSession[];
  reports: DepartmentReport[];
  dbConfig: ExternalDbConfig;
  onSaveReport: (report: DepartmentReport) => void;
  onDeleteReport: (reportId: string) => void;
}

function computeMetrics(matching: InvestigationSession[]): ReportMetrics {
  const totalSessions = matching.length;
  const completed = matching.filter((s) => s.status === 'completed');
  const completedSessions = completed.length;
  const draftSessions = totalSessions - completedSessions;

  const totalQuestionsOnCompleted = completed.reduce(
    (sum, s) => sum + s.qaChain.filter((q) => q.answer?.trim()).length,
    0,
  );
  const avgQuestionsToWow =
    completedSessions > 0
      ? Number((totalQuestionsOnCompleted / completedSessions).toFixed(1))
      : 0;

  let totalActionItems = 0;
  let completedActionItems = 0;
  for (const s of completed) {
    const items = s.summary?.actionItems || [];
    totalActionItems += items.length;
    completedActionItems += items.filter((a) => a.completed).length;
  }

  const actionCompletionRate =
    totalActionItems > 0 ? Math.round((completedActionItems / totalActionItems) * 100) : 0;

  return {
    totalSessions,
    completedSessions,
    draftSessions,
    avgQuestionsToWow,
    totalActionItems,
    completedActionItems,
    actionCompletionRate,
  };
}

function reportToMarkdown(report: DepartmentReport): string {
  const lines = [
    `# ${report.title}`,
    `Generated: ${new Date(report.createdAt).toLocaleString()}`,
    `Departments: ${report.departmentNames.join(', ')}`,
    `Date Range: ${report.dateFrom || 'All time'} to ${report.dateTo || 'Present'}`,
    '',
    '## Key Metrics',
    `- Total Sessions: ${report.metrics.totalSessions} (${report.metrics.completedSessions} completed, ${report.metrics.draftSessions} drafts)`,
    `- Avg Questions to WoW Factor: ${report.metrics.avgQuestionsToWow}`,
    `- Action Item Completion Rate: ${report.metrics.actionCompletionRate}% (${report.metrics.completedActionItems}/${report.metrics.totalActionItems})`,
    '',
    '## Executive Summary',
    report.executiveSummary,
  ];

  if (report.recurringRootCauses.length > 0) {
    lines.push(
      '',
      '## Recurring Root Causes',
      ...report.recurringRootCauses.map((c) => `- ${c}`),
    );
  }
  if (report.proposedArchitectures.length > 0) {
    lines.push(
      '',
      '## Proposed Technical Architectures & Patterns',
      ...report.proposedArchitectures.map((a) => `- ${a}`),
    );
  }
  if (report.breakthroughHighlights.length > 0) {
    lines.push(
      '',
      '## Breakthrough Highlights',
      ...report.breakthroughHighlights.map((h) => `- ${h}`),
    );
  }
  if (report.strategicRecommendations.length > 0) {
    lines.push(
      '',
      '## Strategic Recommendations',
      ...report.strategicRecommendations.map((r) => `- ${r}`),
    );
  }

  return lines.join('\n');
}

export default function ReportsTab({
  departments,
  sessions,
  reports,
  dbConfig,
  onSaveReport,
  onDeleteReport,
}: ReportsTabProps) {
  const [selectedDeptIds, setSelectedDeptIds] = useState<string[]>(() =>
    departments.map((d) => d.id),
  );
  const [hasCustomDeptSelection, setHasCustomDeptSelection] = useState(false);

  useEffect(() => {
    if (!hasCustomDeptSelection && departments.length > 0) {
      setSelectedDeptIds(departments.map((d) => d.id));
    }
  }, [departments, hasCustomDeptSelection]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [activeReport, setActiveReport] = useState<DepartmentReport | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingDb, setIsSavingDb] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);

  const toggleDept = (id: string) => {
    setHasCustomDeptSelection(true);
    setSelectedDeptIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const applyPresetRange = (days: number | null) => {
    if (days === null) {
      setDateFrom('');
      setDateTo('');
      return;
    }
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    setDateFrom(start.toISOString().slice(0, 10));
    setDateTo(end.toISOString().slice(0, 10));
  };

  const matchingSessions = useMemo(() => {
    return sessions.filter((s) => {
      if (selectedDeptIds.length > 0 && !selectedDeptIds.includes(s.departmentId)) {
        return false;
      }
      const sessionDate = s.createdAt.slice(0, 10);
      if (dateFrom && sessionDate < dateFrom) return false;
      if (dateTo && sessionDate > dateTo) return false;
      return true;
    });
  }, [sessions, selectedDeptIds, dateFrom, dateTo]);

  const previewMetrics = useMemo(() => computeMetrics(matchingSessions), [matchingSessions]);

  const handleGenerate = async () => {
    if (selectedDeptIds.length === 0) {
      setErrorMsg('Select at least one department to generate a report.');
      return;
    }
    if (matchingSessions.length === 0) {
      setErrorMsg('No sessions found matching the selected departments and date range.');
      return;
    }

    setErrorMsg(null);
    setSaveFeedback(null);
    setIsGenerating(true);

    try {
      const selectedDepts = departments.filter((d) => selectedDeptIds.includes(d.id));
      const deptNames = selectedDepts.map((d) => d.name);

      const compiled = await generateDepartmentReportApi({
        departmentNames: deptNames,
        dateFrom,
        dateTo,
        sessions: matchingSessions,
        metrics: previewMetrics,
      });

      const generated: DepartmentReport = {
        id: `rep-${Date.now()}`,
        title: compiled.title || `${deptNames[0]} Intelligence Report`,
        departmentIds: selectedDeptIds,
        departmentNames: deptNames,
        dateFrom,
        dateTo,
        metrics: previewMetrics,
        recurringRootCauses: compiled.recurringRootCauses || [],
        proposedArchitectures: compiled.proposedArchitectures || [],
        breakthroughHighlights: compiled.breakthroughHighlights || [],
        executiveSummary: compiled.executiveSummary || '',
        strategicRecommendations: compiled.strategicRecommendations || [],
        createdAt: new Date().toISOString(),
      };

      setActiveReport(generated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate report.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveToDatabase = async () => {
    if (!activeReport) return;
    setIsSavingDb(true);
    setSaveFeedback(null);
    setErrorMsg(null);

    try {
      let updatedReport = activeReport;
      if (dbConfig.provider !== 'none' && dbConfig.url.trim()) {
        const pushRes = await pushToExternalDb({
          config: dbConfig,
          sessions: [],
          reports: [activeReport],
        });
        updatedReport = {...activeReport, syncedAt: pushRes.pushedAt};
        setSaveFeedback(
          `Saved to local archive and pushed to ${dbConfig.provider.toUpperCase()} database.`,
        );
      } else {
        setSaveFeedback(
          'Saved to local archive. Connect an external database in Archive > Database Sync to push remotely.',
        );
      }

      setActiveReport(updatedReport);
      onSaveReport(updatedReport);
    } catch (err) {
      onSaveReport(activeReport);
      setErrorMsg(
        err instanceof Error
          ? `Saved locally, but remote push failed: ${err.message}`
          : 'Saved locally, remote push failed.',
      );
    } finally {
      setIsSavingDb(false);
    }
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], {type: mime});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setShowExportMenu(false);
  };

  const handleCopyReport = async () => {
    if (!activeReport) return;
    try {
      await navigator.clipboard.writeText(reportToMarkdown(activeReport));
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 1800);
      setShowExportMenu(false);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="no-print border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Department Intelligence Reports
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Synthesize recurring root causes, solution architectures, WoW velocity, and action completion rates across tracks.
        </p>
      </div>

      {/* Report Builder Controls */}
      <section className="no-print rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              1. Select Departments
            </span>
            <button
              type="button"
              onClick={() => {
                setHasCustomDeptSelection(true);
                setSelectedDeptIds(
                  selectedDeptIds.length === departments.length
                    ? []
                    : departments.map((d) => d.id),
                );
              }}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              {selectedDeptIds.length === departments.length ? 'Clear All' : 'Select All'}
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {departments.map((dept) => {
              const selected = selectedDeptIds.includes(dept.id);
              const token = COLOR_TOKENS[dept.color] || COLOR_TOKENS.cobalt;
              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => toggleDept(dept.id)}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className={`h-2.5 w-2.5 rounded-sm ${token.dot}`} />
                  <span>{dept.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-3">
            <label htmlFor="rep-from" className="block text-xs font-semibold text-slate-500">
              From Date
            </label>
            <input
              id="rep-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="rep-to" className="block text-xs font-semibold text-slate-500">
              To Date
            </label>
            <input
              id="rep-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 sm:col-span-6 sm:justify-end">
            <button
              type="button"
              onClick={() => applyPresetRange(7)}
              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Last 7d
            </button>
            <button
              type="button"
              onClick={() => applyPresetRange(30)}
              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Last 30d
            </button>
            <button
              type="button"
              onClick={() => applyPresetRange(null)}
              className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              All Time
            </button>
          </div>
        </div>

        {/* Live scope bar + Generate CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {matchingSessions.length} matching sessions
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {previewMetrics.avgQuestionsToWow} avg Qs to WoW
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {previewMetrics.actionCompletionRate}% actions done
            </span>
          </div>

          <button
            type="button"
            disabled={isGenerating || matchingSessions.length === 0 || selectedDeptIds.length === 0}
            onClick={handleGenerate}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 sm:w-auto whitespace-nowrap shrink-0"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Compiling Report...</span>
              </>
            ) : (
              <>
                <FileText className="h-4 w-4" />
                <span>Generate Department Report</span>
              </>
            )}
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Compiled Report View */}
      {activeReport && (
        <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{activeReport.departmentNames.join(' · ')}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {activeReport.dateFrom || 'All time'} – {activeReport.dateTo || 'Present'}
                </span>
              </div>
              <h2 className="mt-1.5 text-xl font-bold text-slate-900 sm:text-2xl">
                {activeReport.title}
              </h2>
            </div>

            <div className="no-print relative flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSavingDb}
                onClick={handleSaveToDatabase}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Database className="h-3.5 w-3.5" />
                <span>{isSavingDb ? 'Saving...' : 'Save Report to Database'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowExportMenu((prev) => !prev)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Export / Share Report</span>
              </button>

              {showExportMenu && (
                <div className="absolute top-12 right-0 z-20 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        `${activeReport.id}.md`,
                        reportToMarkdown(activeReport),
                        'text/markdown',
                      )
                    }
                    className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download Markdown (.md)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        `${activeReport.id}.json`,
                        JSON.stringify(activeReport, null, 2),
                        'application/json',
                      )
                    }
                    className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyReport}
                    className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedReport ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedReport ? 'Copied Summary' : 'Copy Summary'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      window.print();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Print / Save PDF</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {saveFeedback && (
            <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
              {saveFeedback}
            </div>
          )}

          {/* 4-Column Tabular Metrics */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-xs text-slate-500">Total Sessions</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {activeReport.metrics.totalSessions}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
                {activeReport.metrics.completedSessions} completed · {activeReport.metrics.draftSessions} drafts
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-xs text-slate-500">Avg Qs to WoW</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {activeReport.metrics.avgQuestionsToWow}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Adaptive turn depth</p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-xs text-slate-500">Action Completion</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {activeReport.metrics.actionCompletionRate}%
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
                {activeReport.metrics.completedActionItems}/{activeReport.metrics.totalActionItems} items
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-xs text-slate-500">Tracks Covered</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {activeReport.departmentNames.length}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Selected departments</p>
            </div>
          </div>

          {/* Executive Summary */}
          <div>
            <h3 className="text-xs font-semibold text-slate-500">Executive Synthesis</h3>
            <p className="mt-1.5 text-[15px] leading-relaxed text-slate-800">
              {activeReport.executiveSummary}
            </p>
          </div>

          {activeReport.recurringRootCauses.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <h3 className="text-xs font-semibold text-slate-500">
                Recurring Root Causes &amp; Systemic Patterns
              </h3>
              <ul className="mt-2 space-y-2">
                {activeReport.recurringRootCauses.map((cause, idx) => (
                  <li key={idx} className="text-sm leading-relaxed text-slate-800">
                    <span className="font-mono text-xs text-red-600 mr-2">0{idx + 1}.</span>
                    {cause}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {activeReport.proposedArchitectures.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <h3 className="text-xs font-semibold text-slate-500">
                Proposed Technical Architectures &amp; Stack Trends
              </h3>
              <ul className="mt-2 space-y-2">
                {activeReport.proposedArchitectures.map((arch, idx) => (
                  <li key={idx} className="text-sm leading-relaxed text-slate-800">
                    <span className="font-mono text-xs text-blue-600 mr-2">0{idx + 1}.</span>
                    {arch}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {activeReport.breakthroughHighlights.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <h3 className="text-xs font-semibold text-slate-500">
                Breakthrough Highlights
              </h3>
              <ul className="mt-2 space-y-2">
                {activeReport.breakthroughHighlights.map((item, idx) => (
                  <li key={idx} className="text-sm leading-relaxed text-slate-700">
                    • {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {activeReport.strategicRecommendations.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <h3 className="text-xs font-semibold text-slate-500">
                Recommended Next Steps
              </h3>
              <ul className="mt-2 space-y-2">
                {activeReport.strategicRecommendations.map((rec, idx) => (
                  <li key={idx} className="text-sm leading-relaxed text-slate-800">
                    • {rec}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </article>
      )}

      {/* Saved Reports History */}
      {reports.length > 0 && (
        <section className="no-print space-y-3">
          <h2 className="text-xs font-semibold text-slate-500">
            Saved Reports ({reports.length})
          </h2>
          <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveReport(rep);
                    setSaveFeedback(null);
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-sm font-semibold text-slate-900 hover:text-blue-700">
                    {rep.title}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {rep.departmentNames.join(', ')} ·{' '}
                    <span className="font-mono tabular-nums">
                      {rep.metrics.totalSessions} sessions · {rep.metrics.actionCompletionRate}% actions
                    </span>
                    {rep.syncedAt && ' · Synced'}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteReport(rep.id);
                    if (activeReport?.id === rep.id) setActiveReport(null);
                  }}
                  aria-label={`Delete report ${rep.title}`}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
