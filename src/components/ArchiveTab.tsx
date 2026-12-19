import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  ChevronRight,
  Copy,
  Database,
  Play,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import {pullFromExternalDb, pushToExternalDb, testExternalDbConnection} from '../services/api';
import {
  Department,
  DepartmentReport,
  ExternalDbConfig,
  ExternalDbProvider,
  InvestigationSession,
  WorkshopArtifact,
} from '../types/brainstrom';
import BreakthroughCard from './BreakthroughCard';
import WorkshopNextSteps from './WorkshopNextSteps';

interface ArchiveTabProps {
  sessions: InvestigationSession[];
  reports: DepartmentReport[];
  departments: Department[];
  dbConfig: ExternalDbConfig;
  onSaveDbConfig: (config: ExternalDbConfig) => void;
  onMergePulledData: (
    pulledSessions: InvestigationSession[],
    pulledReports: DepartmentReport[],
    syncedAt: string,
  ) => void;
  onMarkAllSynced: (syncedAt: string) => void;
  onResumeDraft: (session: InvestigationSession) => void;
  onDeleteSession: (sessionId: string) => void;
  onReassignDepartment: (sessionId: string, department: Department) => void;
  onToggleActionItem: (sessionId: string, actionId: string, isRootCauseSummary?: boolean) => void;
  onSaveWorkshopArtifact: (sessionId: string, artifact: WorkshopArtifact) => void;
  onDeleteWorkshopArtifact: (sessionId: string, artifactId: string) => void;
}

const SUPABASE_SQL_SCHEMA = `create table if not exists brainstrom_sessions (
  id text primary key,
  department_id text,
  status text,
  updated_at timestamptz,
  payload jsonb not null
);

create table if not exists brainstrom_reports (
  id text primary key,
  created_at timestamptz,
  payload jsonb not null
);`;

function formatDateShort(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export default function ArchiveTab({
  sessions,
  reports,
  departments,
  dbConfig,
  onSaveDbConfig,
  onMergePulledData,
  onMarkAllSynced,
  onResumeDraft,
  onDeleteSession,
  onReassignDepartment,
  onToggleActionItem,
  onSaveWorkshopArtifact,
  onDeleteWorkshopArtifact,
}: ArchiveTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'draft'>('all');
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // External Sync Panel state
  const [isSyncOpen, setIsSyncOpen] = useState(false);
  const [draftConfig, setDraftConfig] = useState<ExternalDbConfig>(dbConfig);
  const [syncBusy, setSyncBusy] = useState<'test' | 'pull' | 'push' | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<{ok: boolean; text: string} | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) || null,
    [sessions, selectedSessionId],
  );

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessions
      .filter((s) => {
        if (deptFilter !== 'all' && s.departmentId !== deptFilter) return false;
        if (statusFilter !== 'all' && s.status !== statusFilter) return false;
        if (!q) return true;
        const haystack = [
          s.title,
          s.departmentName,
          s.initialStatement,
          s.summary?.coreStatement || '',
          s.summary?.wowInsight || '',
          s.summary?.recommendedArchitecture || '',
          ...s.qaChain.map((qa) => `${qa.question} ${qa.answer || ''}`),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [sessions, searchQuery, deptFilter, statusFilter]);

  const openSyncDrawer = () => {
    setDraftConfig(dbConfig);
    setSyncFeedback(null);
    setIsSyncOpen(true);
  };

  const handleSaveConfig = () => {
    onSaveDbConfig(draftConfig);
    setSyncFeedback({
      ok: true,
      text:
        draftConfig.provider === 'none'
          ? 'External sync disabled. Using local storage only.'
          : 'Database settings saved.',
    });
  };

  const handleTestConnection = async () => {
    setSyncBusy('test');
    setSyncFeedback(null);
    try {
      onSaveDbConfig(draftConfig);
      const res = await testExternalDbConnection(draftConfig);
      setSyncFeedback({ok: res.ok, text: res.message});
    } catch (err) {
      setSyncFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setSyncBusy(null);
    }
  };

  const handlePull = async () => {
    setSyncBusy('pull');
    setSyncFeedback(null);
    try {
      onSaveDbConfig(draftConfig);
      const result = await pullFromExternalDb(draftConfig);
      onMergePulledData(result.sessions, result.reports, result.pulledAt);
      setSyncFeedback({
        ok: true,
        text: `Pulled ${result.sessions.length} scenarios and ${result.reports.length} reports into Archive.`,
      });
    } catch (err) {
      setSyncFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Pull sync failed.',
      });
    } finally {
      setSyncBusy(null);
    }
  };

  const handlePush = async () => {
    setSyncBusy('push');
    setSyncFeedback(null);
    try {
      onSaveDbConfig(draftConfig);
      const result = await pushToExternalDb({
        config: draftConfig,
        sessions,
        reports,
      });
      onMarkAllSynced(result.pushedAt);
      setSyncFeedback({
        ok: true,
        text: `Pushed ${result.pushedSessions} sessions and ${result.pushedReports} reports to external database.`,
      });
    } catch (err) {
      setSyncFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Push sync failed.',
      });
    } finally {
      setSyncBusy(null);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SQL_SCHEMA);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Archive &amp; Sync
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Browse completed root-cause investigations, solution workshops, and saved drafts.
          </p>
        </div>

        <button
          type="button"
          onClick={openSyncDrawer}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <Database className="h-4 w-4 text-blue-600" />
          <span>
            {dbConfig.provider === 'none'
              ? 'Database Sync'
              : `Sync: ${dbConfig.provider.toUpperCase()}`}
          </span>
        </button>
      </div>

      {/* Search & Filters */}
      <div className="grid gap-3 md:grid-cols-12">
        <div className="relative md:col-span-5">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search scenarios, insights, tech stack..."
            aria-label="Search archive"
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="md:col-span-4">
          <select
            aria-label="Filter by Department"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 md:col-span-3">
          {(['all', 'completed', 'draft'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`min-h-[36px] rounded-lg px-2 text-xs font-semibold capitalize transition-colors ${
                statusFilter === status
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Sessions List */}
      {filteredSessions.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm font-medium text-slate-700">
            No archived scenarios match your current filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setDeptFilter('all');
              setStatusFilter('all');
            }}
            className="mt-3 min-h-[44px] rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {filteredSessions.map((session) => {
            const answeredCount = session.qaChain.filter((q) => q.answer?.trim()).length;
            const actions = session.summary?.actionItems || [];
            const doneActions = actions.filter((a) => a.completed).length;

            return (
              <button
                key={session.id}
                type="button"
                onClick={() => setSelectedSessionId(session.id)}
                className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left transition-colors hover:bg-slate-50 sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span
                      className={`font-semibold ${
                        session.status === 'completed' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {session.status === 'completed' ? 'Completed' : 'Draft'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{session.departmentName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{answeredCount} Qs</span>
                    {actions.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {doneActions}/{actions.length} actions
                        </span>
                      </>
                    )}
                    {(session.workshopArtifacts?.length || 0) > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {session.workshopArtifacts!.length}{' '}
                          {session.workshopArtifacts!.length === 1 ? 'doc' : 'docs'}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatDateShort(session.updatedAt)}
                    </span>
                  </div>

                  <h2 className="mt-1 truncate text-base font-semibold text-slate-900">
                    {session.title}
                  </h2>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                    {session.summary?.coreStatement || session.initialStatement}
                  </p>
                </div>

                <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" />
              </button>
            );
          })}
        </div>
      )}

      {/* Session Detail Modal */}
      {selectedSession && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="session-detail-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-slate-50 sm:max-w-3xl sm:rounded-2xl">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span
                    className={`font-semibold ${
                      selectedSession.status === 'completed'
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {selectedSession.status === 'completed' ? 'Completed' : 'Draft'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedSession.departmentName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatDateShort(selectedSession.updatedAt)}
                  </span>
                </div>
                <h2
                  id="session-detail-title"
                  className="mt-1 text-lg font-bold leading-snug text-slate-900"
                >
                  {selectedSession.title}
                </h2>
                {departments.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="archive-reassign-dept"
                      className="text-xs font-medium text-slate-500"
                    >
                      Department:
                    </label>
                    <select
                      id="archive-reassign-dept"
                      value={selectedSession.departmentId}
                      onChange={(e) => {
                        const chosen = departments.find((d) => d.id === e.target.value);
                        if (chosen) {
                          onReassignDepartment(selectedSession.id, chosen);
                        }
                      }}
                      className="min-h-[38px] max-w-[260px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
                    >
                      {!departments.some((d) => d.id === selectedSession.departmentId) && (
                        <option value={selectedSession.departmentId}>
                          {selectedSession.departmentName}
                        </option>
                      )}
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedSessionId(null);
                  setConfirmDeleteId(null);
                }}
                aria-label="Close session detail"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {selectedSession.rootCauseSummary && (
                <BreakthroughCard
                  summary={selectedSession.rootCauseSummary}
                  questionCount={
                    selectedSession.qaChain.filter((q) => q.answer?.trim()).length
                  }
                  departmentName="Root Cause Analysis"
                  onToggleActionItem={(actionId) =>
                    onToggleActionItem(selectedSession.id, actionId, true)
                  }
                />
              )}

              {selectedSession.summary && (
                <BreakthroughCard
                  summary={selectedSession.summary}
                  questionCount={
                    selectedSession.qaChain.filter((q) => q.answer?.trim()).length
                  }
                  departmentName={selectedSession.departmentName}
                  onToggleActionItem={(actionId) =>
                    onToggleActionItem(selectedSession.id, actionId, false)
                  }
                />
              )}

              {selectedSession.status === 'completed' &&
                selectedSession.modeType === 'solution' &&
                selectedSession.summary && (
                  <WorkshopNextSteps
                    session={selectedSession}
                    onSaveArtifact={onSaveWorkshopArtifact}
                    onDeleteArtifact={onDeleteWorkshopArtifact}
                  />
                )}

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h3 className="text-xs font-semibold text-slate-500">
                  Investigation Transcript
                </h3>
                <p className="mt-2 rounded-xl bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-800">
                  <span className="block text-[11px] font-semibold text-slate-500">
                    Initial Statement
                  </span>
                  {selectedSession.initialStatement}
                </p>

                <div className="mt-4 space-y-3">
                  {selectedSession.qaChain.map((qa) => (
                    <div key={qa.id} className="space-y-1.5 border-t border-slate-100 pt-3">
                      <p className="text-xs font-semibold text-blue-700">
                        Q{qa.questionNumber}: {qa.question}
                      </p>
                      <p className="text-sm leading-relaxed text-slate-700">
                        {qa.answer ? qa.answer : 'Awaiting user response...'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-5 py-3.5">
              {confirmDeleteId === selectedSession.id ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-red-700">Confirm delete?</span>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteSession(selectedSession.id);
                      setConfirmDeleteId(null);
                      setSelectedSessionId(null);
                    }}
                    className="min-h-[40px] rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    Yes, Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="min-h-[40px] rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(selectedSession.id)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete</span>
                </button>
              )}

              <div className="flex items-center gap-2">
                {selectedSession.status === 'draft' && (
                  <button
                    type="button"
                    onClick={() => {
                      onResumeDraft(selectedSession);
                      setSelectedSessionId(null);
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Resume Draft</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedSessionId(null)}
                  className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Database Settings / External Sync Panel */}
      {isSyncOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sync-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white sm:max-w-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 id="sync-modal-title" className="text-lg font-bold text-slate-900">
                  Database Settings &amp; External Sync
                </h2>
                <p className="text-xs text-slate-500">
                  Local storage fallback is active. Connect Supabase, Firebase, or a REST API to pull and push records.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSyncOpen(false)}
                aria-label="Close sync panel"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {/* Provider Selector */}
              <div>
                <span className="block text-xs font-semibold text-slate-600">
                  External Database Provider
                </span>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      {id: 'none', label: 'Local Only'},
                      {id: 'supabase', label: 'Supabase'},
                      {id: 'firebase', label: 'Firebase'},
                      {id: 'rest', label: 'REST / Webhook'},
                    ] as Array<{id: ExternalDbProvider; label: string}>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setDraftConfig((prev) => ({...prev, provider: opt.id}))
                      }
                      className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        draftConfig.provider === opt.id
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {draftConfig.provider !== 'none' && (
                <>
                  <div>
                    <label
                      htmlFor="sync-url"
                      className="block text-xs font-semibold text-slate-600"
                    >
                      {draftConfig.provider === 'supabase'
                        ? 'Supabase Project URL'
                        : draftConfig.provider === 'firebase'
                          ? 'Firebase RTDB URL or Firestore Endpoint'
                          : 'REST API / Webhook Endpoint URL'}
                    </label>
                    <input
                      id="sync-url"
                      type="url"
                      value={draftConfig.url}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({...prev, url: e.target.value}))
                      }
                      placeholder={
                        draftConfig.provider === 'supabase'
                          ? 'https://your-project.supabase.co'
                          : draftConfig.provider === 'firebase'
                            ? 'https://your-project-default-rtdb.firebaseio.com'
                            : 'https://api.yourdomain.com/brainstrom-sync'
                      }
                      className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="sync-key"
                      className="block text-xs font-semibold text-slate-600"
                    >
                      {draftConfig.provider === 'supabase'
                        ? 'Supabase Anon or Service Key'
                        : draftConfig.provider === 'firebase'
                          ? 'Firebase Database Secret / Bearer Token (optional for public rules)'
                          : 'API Key / Bearer Token'}
                    </label>
                    <input
                      id="sync-key"
                      type="password"
                      value={draftConfig.apiKey}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({...prev, apiKey: e.target.value}))
                      }
                      placeholder="Enter key or token..."
                      className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                  </div>

                  {(draftConfig.provider === 'supabase' ||
                    draftConfig.provider === 'firebase') && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="sync-sessions-table"
                          className="block text-xs font-semibold text-slate-600"
                        >
                          Sessions Table / Node
                        </label>
                        <input
                          id="sync-sessions-table"
                          type="text"
                          value={draftConfig.sessionsTable}
                          onChange={(e) =>
                            setDraftConfig((prev) => ({
                              ...prev,
                              sessionsTable: e.target.value,
                            }))
                          }
                          className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="sync-reports-table"
                          className="block text-xs font-semibold text-slate-600"
                        >
                          Reports Table / Node
                        </label>
                        <input
                          id="sync-reports-table"
                          type="text"
                          value={draftConfig.reportsTable}
                          onChange={(e) =>
                            setDraftConfig((prev) => ({
                              ...prev,
                              reportsTable: e.target.value,
                            }))
                          }
                          className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
                    <input
                      type="checkbox"
                      checked={draftConfig.autoSync}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({...prev, autoSync: e.target.checked}))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    <span className="text-xs font-medium text-slate-700">
                      Automatically push completed sessions and saved reports to this database
                    </span>
                  </label>

                  {draftConfig.provider === 'supabase' && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700">
                          Supabase Table Schema SQL
                        </span>
                        <button
                          type="button"
                          onClick={handleCopySql}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {copiedSql ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedSql ? 'Copied' : 'Copy SQL'}</span>
                        </button>
                      </div>
                      <pre className="mt-2 overflow-x-auto font-mono text-[11px] leading-relaxed text-slate-600">
                        {SUPABASE_SQL_SCHEMA}
                      </pre>
                    </div>
                  )}
                </>
              )}

              {syncFeedback && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                    syncFeedback.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-red-200 bg-red-50 text-red-700'
                  }`}
                >
                  {syncFeedback.text}
                </div>
              )}

              {dbConfig.lastSyncedAt && (
                <p className="text-xs text-slate-500">
                  Last synced: <span className="font-mono">{formatDateShort(dbConfig.lastSyncedAt)}</span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                {draftConfig.provider !== 'none' && (
                  <>
                    <button
                      type="button"
                      disabled={syncBusy !== null}
                      onClick={handleTestConnection}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${syncBusy === 'test' ? 'animate-spin' : ''}`}
                      />
                      <span>Test</span>
                    </button>
                    <button
                      type="button"
                      disabled={syncBusy !== null}
                      onClick={handlePull}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      <ArrowDownToLine className="h-3.5 w-3.5" />
                      <span>{syncBusy === 'pull' ? 'Pulling...' : 'Pull'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={syncBusy !== null}
                      onClick={handlePush}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <ArrowUpFromLine className="h-3.5 w-3.5" />
                      <span>{syncBusy === 'push' ? 'Pushing...' : 'Push All'}</span>
                    </button>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={handleSaveConfig}
                className="min-h-[44px] rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Save Settings
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
