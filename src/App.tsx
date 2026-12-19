import {User, onAuthStateChanged, sendEmailVerification, signOut} from 'firebase/auth';
import {
  CheckCircle2,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import ArchiveTab from './components/ArchiveTab';
import AuthScreen from './components/AuthScreen';
import BottomNav from './components/BottomNav';
import DepartmentsTab from './components/DepartmentsTab';
import InvestigateTab from './components/InvestigateTab';
import ReportsTab from './components/ReportsTab';
import {
  DEFAULT_DB_CONFIG,
  getStarterDepartmentsForUser,
  getStarterSessionsForUser,
  getUserStorageKeys,
} from './data/defaults';
import {auth} from './lib/firebase';
import {pushToExternalDb} from './services/api';
import {
  ensureUserWorkspaceInitialized,
  removeDepartmentDoc,
  removeReportDoc,
  removeSessionDoc,
  saveDepartmentDoc,
  saveReportDoc,
  saveSessionDoc,
  subscribeUserDepartments,
  subscribeUserReports,
  subscribeUserSessions,
} from './services/firestoreSync';
import {
  ActiveTab,
  Department,
  DepartmentReport,
  ExternalDbConfig,
  InvestigationSession,
  WorkshopArtifact,
} from './types/brainstrom';

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('investigate');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [sessions, setSessions] = useState<InvestigationSession[]>([]);
  const [reports, setReports] = useState<DepartmentReport[]>([]);
  const [dbConfig, setDbConfig] = useState<ExternalDbConfig>(DEFAULT_DB_CONFIG);

  const [activeSession, setActiveSession] = useState<InvestigationSession | null>(null);
  const [preselectedDeptId, setPreselectedDeptId] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<string | null>(null);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [verifyingBusy, setVerifyingBusy] = useState(false);

  const showToast = (message: string) => {
    setToast(message);
    setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
  };

  // Monitor Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
      if (!user) {
        setDepartments([]);
        setSessions([]);
        setReports([]);
        setActiveSession(null);
        setWorkspaceReady(false);
        setFirestoreError(null);
      }
    });
    return () => unsub();
  }, []);

  // Load user-scoped localStorage + attach Firestore listeners when authenticated
  useEffect(() => {
    if (!currentUser) return;

    const uid = currentUser.uid;
    const keys = getUserStorageKeys(uid);

    // Load strict user-scoped localStorage cache (initialize defaults if brand new locally)
    const initialDepts = loadFromStorage<Department[]>(
      keys.departments,
      getStarterDepartmentsForUser(uid),
    );
    const initialSessions = loadFromStorage<InvestigationSession[]>(
      keys.sessions,
      getStarterSessionsForUser(uid),
    );
    const initialReports = loadFromStorage<DepartmentReport[]>(keys.reports, []);
    const initialDbConfig = loadFromStorage<ExternalDbConfig>(
      keys.dbConfig,
      DEFAULT_DB_CONFIG,
    );

    setDepartments(initialDepts);
    setSessions(initialSessions);
    setReports(initialReports);
    setDbConfig(initialDbConfig);

    if (!currentUser.emailVerified) {
      setWorkspaceReady(true);
      return;
    }

    let unsubDepts: (() => void) | undefined;
    let unsubSessions: (() => void) | undefined;
    let unsubReports: (() => void) | undefined;
    let cancelled = false;

    const setupFirestore = async () => {
      try {
        await ensureUserWorkspaceInitialized(currentUser);
        if (cancelled) return;

        unsubDepts = subscribeUserDepartments(
          uid,
          (items) => {
            if (items.length > 0) setDepartments(items);
          },
          (err) => setFirestoreError(err.message),
        );

        unsubSessions = subscribeUserSessions(
          uid,
          (items) => {
            setSessions(items);
          },
          (err) => setFirestoreError(err.message),
        );

        unsubReports = subscribeUserReports(
          uid,
          (items) => {
            setReports(items);
          },
          (err) => setFirestoreError(err.message),
        );

        setWorkspaceReady(true);
      } catch (err) {
        setFirestoreError(
          err instanceof Error ? err.message : 'Unable to sync with Firestore.',
        );
        setWorkspaceReady(true);
      }
    };

    setupFirestore();

    return () => {
      cancelled = true;
      unsubDepts?.();
      unsubSessions?.();
      unsubReports?.();
    };
  }, [currentUser, currentUser?.emailVerified]);

  // Persist user-scoped localStorage whenever state updates
  useEffect(() => {
    if (!currentUser || !workspaceReady) return;
    const keys = getUserStorageKeys(currentUser.uid);
    try {
      localStorage.setItem(keys.departments, JSON.stringify(departments));
    } catch {
      // Ignore quota errors
    }
  }, [departments, currentUser, workspaceReady]);

  useEffect(() => {
    if (!currentUser || !workspaceReady) return;
    const keys = getUserStorageKeys(currentUser.uid);
    try {
      localStorage.setItem(keys.sessions, JSON.stringify(sessions));
    } catch {
      // Ignore quota errors
    }
  }, [sessions, currentUser, workspaceReady]);

  useEffect(() => {
    if (!currentUser || !workspaceReady) return;
    const keys = getUserStorageKeys(currentUser.uid);
    try {
      localStorage.setItem(keys.reports, JSON.stringify(reports));
    } catch {
      // Ignore quota errors
    }
  }, [reports, currentUser, workspaceReady]);

  useEffect(() => {
    if (!currentUser || !workspaceReady) return;
    const keys = getUserStorageKeys(currentUser.uid);
    try {
      localStorage.setItem(keys.dbConfig, JSON.stringify(dbConfig));
    } catch {
      // Ignore quota errors
    }
  }, [dbConfig, currentUser, workspaceReady]);

  const drafts = useMemo(
    () =>
      sessions
        .filter((s) => s.status === 'draft')
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [sessions],
  );

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
        <div className="flex items-center gap-3 text-sm font-medium">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          <span>Loading Brain Strom...</span>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <AuthScreen />;
  }

  const uid = currentUser.uid;
  const canUseCloudDb = currentUser.emailVerified;

  const upsertSessionLocal = (session: InvestigationSession) => {
    const owned: InvestigationSession = {...session, userId: uid};
    setSessions((prev) => {
      const idx = prev.findIndex((s) => s.id === owned.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = owned;
        return next;
      }
      return [owned, ...prev];
    });
    return owned;
  };

  const handleSaveDraft = async (draft: InvestigationSession) => {
    const owned = upsertSessionLocal(draft);
    setActiveSession(owned);
    if (canUseCloudDb) {
      try {
        await saveSessionDoc(uid, owned);
      } catch {
        // Fallback already persisted in user-scoped localStorage
      }
    }
    showToast('Draft saved to your private Archive.');
  };

  const handleCompleteSession = async (completed: InvestigationSession) => {
    let owned = upsertSessionLocal(completed);
    setActiveSession(owned);

    if (dbConfig.autoSync && dbConfig.provider !== 'none' && dbConfig.url.trim()) {
      try {
        const res = await pushToExternalDb({
          config: dbConfig,
          sessions: [owned],
          reports: [],
        });
        owned = upsertSessionLocal({...owned, syncedAt: res.pushedAt});
        setActiveSession(owned);
        setDbConfig((prev) => ({...prev, lastSyncedAt: res.pushedAt}));
      } catch {
        // Continue saving to Firestore/local even if external webhook fails
      }
    }

    if (canUseCloudDb) {
      try {
        await saveSessionDoc(uid, owned);
      } catch {
        // Local cache holds record
      }
    }
    showToast('Breakthrough reached and saved to your private Archive.');
  };

  const handleToggleActionItem = async (
    sessionId: string,
    actionId: string,
    isRootCauseSummary = false,
  ) => {
    let updatedTarget: InvestigationSession | null = null;
    const updateOne = (session: InvestigationSession): InvestigationSession => {
      if (session.id !== sessionId) return session;
      if (isRootCauseSummary) {
        if (!session.rootCauseSummary) return session;
        const next: InvestigationSession = {
          ...session,
          userId: uid,
          updatedAt: new Date().toISOString(),
          rootCauseSummary: {
            ...session.rootCauseSummary,
            actionItems: session.rootCauseSummary.actionItems.map((item) =>
              item.id === actionId ? {...item, completed: !item.completed} : item,
            ),
          },
        };
        updatedTarget = next;
        return next;
      }

      if (!session.summary) return session;
      const next: InvestigationSession = {
        ...session,
        userId: uid,
        updatedAt: new Date().toISOString(),
        summary: {
          ...session.summary,
          actionItems: session.summary.actionItems.map((item) =>
            item.id === actionId ? {...item, completed: !item.completed} : item,
          ),
        },
      };
      updatedTarget = next;
      return next;
    };

    setSessions((prev) => prev.map(updateOne));
    setActiveSession((prev) => (prev ? updateOne(prev) : null));

    if (updatedTarget && canUseCloudDb) {
      try {
        await saveSessionDoc(uid, updatedTarget);
      } catch {
        // Keep local toggle
      }
    }
  };

  const handleReassignSessionDepartment = async (sessionId: string, department: Department) => {
    let updatedTarget: InvestigationSession | null = null;
    const updateOne = (session: InvestigationSession): InvestigationSession => {
      if (session.id !== sessionId) return session;
      const next: InvestigationSession = {
        ...session,
        userId: uid,
        departmentId: department.id,
        departmentName: department.name,
        updatedAt: new Date().toISOString(),
      };
      updatedTarget = next;
      return next;
    };

    setSessions((prev) => prev.map(updateOne));
    setActiveSession((prev) => (prev ? updateOne(prev) : null));

    if (updatedTarget && canUseCloudDb) {
      try {
        await saveSessionDoc(uid, updatedTarget);
      } catch {
        // Local update applied
      }
    }
    showToast(`Assigned to "${department.name}".`);
  };

  const handleSaveWorkshopArtifact = async (sessionId: string, artifact: WorkshopArtifact) => {
    let updatedTarget: InvestigationSession | null = null;
    const updateOne = (session: InvestigationSession): InvestigationSession => {
      if (session.id !== sessionId) return session;
      const existing = session.workshopArtifacts || [];
      const nextArtifacts = [artifact, ...existing.filter((a) => a.id !== artifact.id)].slice(
        0,
        10,
      );
      const next: InvestigationSession = {
        ...session,
        userId: uid,
        workshopArtifacts: nextArtifacts,
        updatedAt: new Date().toISOString(),
      };
      updatedTarget = next;
      return next;
    };

    setSessions((prev) => prev.map(updateOne));
    setActiveSession((prev) => (prev ? updateOne(prev) : null));

    if (updatedTarget && canUseCloudDb) {
      try {
        await saveSessionDoc(uid, updatedTarget);
      } catch {
        // Local artifact saved
      }
    }
    showToast(`"${artifact.title}" saved to session.`);
  };

  const handleDeleteWorkshopArtifact = async (sessionId: string, artifactId: string) => {
    let updatedTarget: InvestigationSession | null = null;
    const updateOne = (session: InvestigationSession): InvestigationSession => {
      if (session.id !== sessionId) return session;
      const next: InvestigationSession = {
        ...session,
        userId: uid,
        workshopArtifacts: (session.workshopArtifacts || []).filter((a) => a.id !== artifactId),
        updatedAt: new Date().toISOString(),
      };
      updatedTarget = next;
      return next;
    };

    setSessions((prev) => prev.map(updateOne));
    setActiveSession((prev) => (prev ? updateOne(prev) : null));

    if (updatedTarget && canUseCloudDb) {
      try {
        await saveSessionDoc(uid, updatedTarget);
      } catch {
        // Local deletion saved
      }
    }
    showToast('Deliverable removed.');
  };

  const handleResumeDraft = (draft: InvestigationSession) => {
    setActiveSession(draft);
    setActiveTab('investigate');
  };

  const handleDeleteSession = async (sessionId: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    if (activeSession?.id === sessionId) {
      setActiveSession(null);
    }
    if (canUseCloudDb) {
      try {
        await removeSessionDoc(sessionId);
      } catch {
        // Local delete completed
      }
    }
    showToast('Session deleted.');
  };

  const handleCreateDepartment = async (input: Omit<Department, 'id' | 'createdAt'>) => {
    const now = new Date().toISOString();
    const created: Department = {
      ...input,
      id: `dept_${Date.now()}`,
      userId: uid,
      createdAt: now,
      updatedAt: now,
    };
    setDepartments((prev) => [...prev, created]);
    if (canUseCloudDb) {
      try {
        await saveDepartmentDoc(uid, created, true);
      } catch {
        // Local created
      }
    }
    showToast(`Department "${created.name}" created.`);
  };

  const handleUpdateDepartment = async (updated: Department) => {
    const owned: Department = {...updated, userId: uid, updatedAt: new Date().toISOString()};
    setDepartments((prev) => prev.map((d) => (d.id === owned.id ? owned : d)));
    if (canUseCloudDb) {
      try {
        await saveDepartmentDoc(uid, owned, false);
      } catch {
        // Local updated
      }
    }
    showToast(`Department "${owned.name}" updated.`);
  };

  const handleDeleteDepartment = async (id: string) => {
    setDepartments((prev) => prev.filter((d) => d.id !== id));
    if (canUseCloudDb) {
      try {
        await removeDepartmentDoc(id);
      } catch {
        // Local deleted
      }
    }
    showToast('Department deleted.');
  };

  const handleQuickLaunchDept = (deptId: string) => {
    setPreselectedDeptId(deptId);
    setActiveSession(null);
    setActiveTab('investigate');
  };

  const handleMergePulledData = async (
    pulledSessions: InvestigationSession[],
    pulledReports: DepartmentReport[],
    syncedAt: string,
  ) => {
    if (pulledSessions.length > 0) {
      const ownedSessions = pulledSessions
        .filter((item) => item && item.id)
        .map((item) => ({...item, userId: uid, syncedAt}));

      setSessions((prev) => {
        const map = new Map(prev.map((s) => [s.id, s]));
        for (const item of ownedSessions) {
          map.set(item.id, item);
        }
        return Array.from(map.values());
      });

      if (canUseCloudDb) {
        for (const item of ownedSessions) {
          await saveSessionDoc(uid, item).catch(() => {});
        }
      }
    }
    if (pulledReports.length > 0) {
      const ownedReports = pulledReports
        .filter((rep) => rep && rep.id)
        .map((rep) => ({...rep, userId: uid, syncedAt}));

      setReports((prev) => {
        const map = new Map(prev.map((r) => [r.id, r]));
        for (const rep of ownedReports) {
          map.set(rep.id, rep);
        }
        return Array.from(map.values());
      });

      if (canUseCloudDb) {
        for (const rep of ownedReports) {
          await saveReportDoc(uid, rep).catch(() => {});
        }
      }
    }
    setDbConfig((prev) => ({...prev, lastSyncedAt: syncedAt}));
  };

  const handleMarkAllSynced = (syncedAt: string) => {
    setSessions((prev) => prev.map((s) => ({...s, syncedAt})));
    setReports((prev) => prev.map((r) => ({...r, syncedAt})));
    setDbConfig((prev) => ({...prev, lastSyncedAt: syncedAt}));
  };

  const handleSaveReport = async (report: DepartmentReport) => {
    const owned: DepartmentReport = {
      ...report,
      userId: uid,
      updatedAt: new Date().toISOString(),
    };
    setReports((prev) => {
      const idx = prev.findIndex((r) => r.id === owned.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = owned;
        return next;
      }
      return [owned, ...prev];
    });
    if (owned.syncedAt) {
      setDbConfig((prev) => ({...prev, lastSyncedAt: owned.syncedAt}));
    }
    if (canUseCloudDb) {
      try {
        await saveReportDoc(uid, owned);
      } catch {
        // Persisted locally
      }
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    setReports((prev) => prev.filter((r) => r.id !== reportId));
    if (canUseCloudDb) {
      try {
        await removeReportDoc(reportId);
      } catch {
        // Local deleted
      }
    }
    showToast('Report removed.');
  };

  const handleResendVerification = async () => {
    setVerifyingBusy(true);
    try {
      await sendEmailVerification(currentUser);
      showToast('Verification email sent. Check your inbox.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send verification email.');
    } finally {
      setVerifyingBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    setVerifyingBusy(true);
    try {
      await currentUser.reload();
      if (auth.currentUser?.emailVerified) {
        setCurrentUser({...auth.currentUser} as User);
        showToast('Email verified! Cloud workspace sync enabled.');
      } else {
        showToast('Email not verified yet. Please click the link in your inbox.');
      }
    } catch {
      showToast('Could not refresh verification state.');
    } finally {
      setVerifyingBusy(false);
    }
  };

  const handleSignOut = async () => {
    setIsProfileOpen(false);
    await signOut(auth);
  };

  const userDisplayLabel =
    currentUser.displayName || currentUser.email?.split('@')[0] || 'Account';

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      {/* Compact Sticky Top Bar (52px) */}
      <header className="no-print sticky top-0 z-30 flex h-[52px] items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-md sm:px-6">
        <button
          type="button"
          onClick={() => setActiveTab('investigate')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          Brain Strom
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveSession(null);
              setActiveTab('investigate');
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">New Session</span>
            <span className="sm:hidden">New</span>
          </button>

          <button
            type="button"
            onClick={() => setIsProfileOpen(true)}
            aria-label="User Profile and Workspace Settings"
            className="inline-flex min-h-[38px] max-w-[160px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <UserIcon className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="truncate">{userDisplayLabel}</span>
          </button>
        </div>
      </header>

      {/* Email Verification Notice (for Email/Password users before verifying) */}
      {!currentUser.emailVerified && (
        <div className="no-print border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 sm:px-6">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
            <span>
              Verify <strong>{currentUser.email}</strong> to enable cloud Firestore sync across devices. Your private local workspace is active now.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={verifyingBusy}
                onClick={handleResendVerification}
                className="min-h-[32px] rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100"
              >
                Resend Email
              </button>
              <button
                type="button"
                disabled={verifyingBusy}
                onClick={handleRefreshVerification}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-amber-900 px-2.5 py-1 font-semibold text-white hover:bg-amber-800"
              >
                <RefreshCw className={`h-3 w-3 ${verifyingBusy ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {firestoreError && (
        <div className="no-print border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700 sm:px-6">
          Cloud sync notice: {firestoreError}
        </div>
      )}

      {/* Main Responsive Workspace */}
      <div className="flex flex-1">
        <BottomNav
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          draftCount={drafts.length}
          archiveCount={sessions.length}
        />

        <main className="flex-1 px-4 pt-5 pb-24 sm:px-6 md:px-8 md:py-7">
          {activeTab === 'investigate' && (
            <InvestigateTab
              departments={departments}
              drafts={drafts}
              activeSession={activeSession}
              preselectedDepartmentId={preselectedDeptId}
              onChangeSession={setActiveSession}
              onSaveDraft={handleSaveDraft}
              onCompleteSession={handleCompleteSession}
              onToggleActionItem={handleToggleActionItem}
              onSaveWorkshopArtifact={handleSaveWorkshopArtifact}
              onDeleteWorkshopArtifact={handleDeleteWorkshopArtifact}
            />
          )}

          {activeTab === 'archive' && (
            <ArchiveTab
              sessions={sessions}
              reports={reports}
              departments={departments}
              dbConfig={dbConfig}
              onSaveDbConfig={setDbConfig}
              onMergePulledData={handleMergePulledData}
              onMarkAllSynced={handleMarkAllSynced}
              onResumeDraft={handleResumeDraft}
              onDeleteSession={handleDeleteSession}
              onReassignDepartment={handleReassignSessionDepartment}
              onToggleActionItem={handleToggleActionItem}
              onSaveWorkshopArtifact={handleSaveWorkshopArtifact}
              onDeleteWorkshopArtifact={handleDeleteWorkshopArtifact}
            />
          )}

          {activeTab === 'departments' && (
            <DepartmentsTab
              departments={departments}
              sessions={sessions}
              onCreateDepartment={handleCreateDepartment}
              onUpdateDepartment={handleUpdateDepartment}
              onDeleteDepartment={handleDeleteDepartment}
              onQuickLaunch={handleQuickLaunchDept}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsTab
              departments={departments}
              sessions={sessions}
              reports={reports}
              dbConfig={dbConfig}
              onSaveReport={handleSaveReport}
              onDeleteReport={handleDeleteReport}
            />
          )}
        </main>
      </div>

      {/* User Profile & Workspace Modal */}
      {isProfileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="w-full rounded-t-3xl bg-white p-5 sm:max-w-md sm:rounded-2xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <h2 id="profile-modal-title" className="text-lg font-bold text-slate-900">
                Private Profile &amp; Workspace
              </h2>
              <button
                type="button"
                onClick={() => setIsProfileOpen(false)}
                aria-label="Close profile dialog"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5">
                <p className="text-sm font-semibold text-slate-900">
                  {currentUser.displayName || 'Brain Strom User'}
                </p>
                <p className="text-xs text-slate-600">{currentUser.email}</p>
                <p className="pt-1 font-mono text-[11px] text-slate-500 break-all">
                  User ID: {currentUser.uid}
                </p>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-3">
                  <span className="font-medium text-slate-700">AI Facilitation Engine</span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Gemini Server Connected</span>
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-3">
                  <span className="font-medium text-slate-700">Data Isolation</span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-blue-700">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>
                      {canUseCloudDb ? 'Firestore Private (RLS)' : 'User-Scoped Local'}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
              <button
                type="button"
                onClick={() => setIsProfileOpen(false)}
                className="min-h-[44px] rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Non-intrusive Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed right-4 bottom-20 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg md:bottom-6"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
