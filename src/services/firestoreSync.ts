import {User} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {getStarterDepartmentsForUser, getStarterSessionsForUser} from '../data/defaults';
import {OperationType, db, handleFirestoreError} from '../lib/firebase';
import {Department, DepartmentReport, InvestigationSession} from '../types/brainstrom';

function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof (val as {toDate?: () => Date}).toDate === 'function') {
    return (val as {toDate: () => Date}).toDate().toISOString();
  }
  return new Date().toISOString();
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function stripUndefinedValue(val: unknown): unknown {
  if (val === undefined) return undefined;
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val.map((item) => stripUndefinedValue(item)).filter((item) => item !== undefined);
  }
  const proto = Object.getPrototypeOf(val);
  if (proto !== Object.prototype && proto !== null) {
    // Preserve Firestore FieldValue / Timestamp instances untouched
    return val;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    const cleaned = stripUndefinedValue(v);
    if (cleaned !== undefined) {
      out[k] = cleaned;
    }
  }
  return out;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  return stripUndefinedValue(obj) as Record<string, unknown>;
}

export async function ensureUserWorkspaceInitialized(user: User): Promise<void> {
  if (!user.emailVerified) return;

  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  try {
    const snap = await getDoc(userRef);
    if (snap.exists() && snap.data()?.initialized) {
      return;
    }

    const batch = writeBatch(db);
    batch.set(
      userRef,
      stripUndefined({
        userId: user.uid,
        email: (user.email || '').slice(0, 320),
        displayName: (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 120),
        initialized: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    const starterDepts = getStarterDepartmentsForUser(user.uid);
    for (const dept of starterDepts) {
      const deptId = sanitizeId(dept.id);
      batch.set(
        doc(db, 'departments', deptId),
        stripUndefined({
          id: deptId,
          userId: user.uid,
          name: dept.name.slice(0, 120),
          subtitle: dept.subtitle.slice(0, 240),
          modeType: dept.modeType,
          facilitationGoal: dept.facilitationGoal.slice(0, 2000),
          color: dept.color,
          isDefault: Boolean(dept.isDefault),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }

    const starterSessions = getStarterSessionsForUser(user.uid);
    for (const sess of starterSessions) {
      const sessId = sanitizeId(sess.id);
      batch.set(
        doc(db, 'sessions', sessId),
        stripUndefined({
          id: sessId,
          userId: user.uid,
          departmentId: sanitizeId(sess.departmentId),
          departmentName: sess.departmentName.slice(0, 120),
          modeType: sess.modeType,
          title: sess.title.slice(0, 200),
          initialStatement: sess.initialStatement.slice(0, 4000),
          qaChain: sess.qaChain,
          status: sess.status,
          wowReached: sess.wowReached,
          summary: sess.summary,
          completedAt: sess.completedAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export function subscribeUserDepartments(
  userId: string,
  onData: (items: Department[]) => void,
  onError: (err: Error) => void,
) {
  const path = 'departments';
  const q = query(collection(db, path), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: Department[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          userId: String(data.userId || userId),
          name: String(data.name || ''),
          subtitle: String(data.subtitle || ''),
          modeType: data.modeType === 'solution' ? 'solution' : 'problem',
          facilitationGoal: String(data.facilitationGoal || ''),
          color: data.color || 'cobalt',
          isDefault: Boolean(data.isDefault),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    },
  );
}

export function subscribeUserSessions(
  userId: string,
  onData: (items: InvestigationSession[]) => void,
  onError: (err: Error) => void,
) {
  const path = 'sessions';
  const q = query(collection(db, path), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: InvestigationSession[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          userId: String(data.userId || userId),
          departmentId: String(data.departmentId || ''),
          departmentName: String(data.departmentName || ''),
          modeType: data.modeType === 'solution' ? 'solution' : 'problem',
          title: String(data.title || ''),
          initialStatement: String(data.initialStatement || ''),
          qaChain: Array.isArray(data.qaChain) ? data.qaChain : [],
          status: data.status === 'completed' ? 'completed' : 'draft',
          wowReached: Boolean(data.wowReached),
          summary: data.summary || undefined,
          rootCauseSummary: data.rootCauseSummary || undefined,
          workshopArtifacts: Array.isArray(data.workshopArtifacts)
            ? data.workshopArtifacts
            : undefined,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
          completedAt: data.completedAt ? String(data.completedAt) : undefined,
          syncedAt: data.syncedAt ? String(data.syncedAt) : undefined,
        };
      });
      items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    },
  );
}

export function subscribeUserReports(
  userId: string,
  onData: (items: DepartmentReport[]) => void,
  onError: (err: Error) => void,
) {
  const path = 'reports';
  const q = query(collection(db, path), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: DepartmentReport[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          userId: String(data.userId || userId),
          title: String(data.title || ''),
          departmentIds: Array.isArray(data.departmentIds) ? data.departmentIds : [],
          departmentNames: Array.isArray(data.departmentNames) ? data.departmentNames : [],
          dateFrom: String(data.dateFrom || ''),
          dateTo: String(data.dateTo || ''),
          metrics: data.metrics,
          recurringRootCauses: Array.isArray(data.recurringRootCauses)
            ? data.recurringRootCauses
            : [],
          proposedArchitectures: Array.isArray(data.proposedArchitectures)
            ? data.proposedArchitectures
            : [],
          breakthroughHighlights: Array.isArray(data.breakthroughHighlights)
            ? data.breakthroughHighlights
            : [],
          executiveSummary: String(data.executiveSummary || ''),
          strategicRecommendations: Array.isArray(data.strategicRecommendations)
            ? data.strategicRecommendations
            : [],
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
          syncedAt: data.syncedAt ? String(data.syncedAt) : undefined,
        };
      });
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    },
  );
}

export async function saveDepartmentDoc(userId: string, dept: Department, isNew: boolean) {
  const safeId = sanitizeId(dept.id);
  const path = `departments/${safeId}`;
  const ref = doc(db, 'departments', safeId);
  try {
    if (isNew) {
      await setDoc(
        ref,
        stripUndefined({
          id: safeId,
          userId,
          name: dept.name.slice(0, 120),
          subtitle: dept.subtitle.slice(0, 240),
          modeType: dept.modeType,
          facilitationGoal: dept.facilitationGoal.slice(0, 2000),
          color: dept.color,
          isDefault: Boolean(dept.isDefault),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    } else {
      await updateDoc(
        ref,
        stripUndefined({
          name: dept.name.slice(0, 120),
          subtitle: dept.subtitle.slice(0, 240),
          modeType: dept.modeType,
          facilitationGoal: dept.facilitationGoal.slice(0, 2000),
          color: dept.color,
          updatedAt: serverTimestamp(),
        }),
      );
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function removeDepartmentDoc(deptId: string) {
  const safeId = sanitizeId(deptId);
  const path = `departments/${safeId}`;
  try {
    await deleteDoc(doc(db, 'departments', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSessionDoc(userId: string, session: InvestigationSession) {
  const safeId = sanitizeId(session.id);
  const path = `sessions/${safeId}`;
  const ref = doc(db, 'sessions', safeId);
  const safeDeptId = sanitizeId(session.departmentId || 'dept_general') || 'dept_general';
  const safeDeptName = (session.departmentName || '').trim().slice(0, 120) || 'General';
  const safeTitle = (session.title || '').trim().slice(0, 200) || 'Untitled Session';
  const safeInitial = (session.initialStatement || '').trim().slice(0, 4000) || 'Session';
  const safeCompletedAt = session.completedAt ? session.completedAt.slice(0, 64) : undefined;
  const safeSyncedAt = session.syncedAt ? session.syncedAt.slice(0, 64) : undefined;

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(
        ref,
        stripUndefined({
          id: safeId,
          userId,
          departmentId: safeDeptId,
          departmentName: safeDeptName,
          modeType: session.modeType,
          title: safeTitle,
          initialStatement: safeInitial,
          qaChain: session.qaChain.slice(0, 50),
          status: session.status,
          wowReached: session.wowReached,
          summary: session.summary,
          rootCauseSummary: session.rootCauseSummary,
          workshopArtifacts: session.workshopArtifacts?.slice(0, 10),
          completedAt: safeCompletedAt,
          syncedAt: safeSyncedAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    } else {
      const existingData = existingSnap.data();
      if (existingData?.status === 'completed' && session.status === 'completed') {
        await updateDoc(
          ref,
          stripUndefined({
            departmentId: safeDeptId,
            departmentName: safeDeptName,
            summary: session.summary,
            rootCauseSummary: session.rootCauseSummary,
            workshopArtifacts: session.workshopArtifacts?.slice(0, 10),
            syncedAt: safeSyncedAt,
            updatedAt: serverTimestamp(),
          }),
        );
      } else if (
        existingData?.status === 'completed' &&
        existingData?.modeType === 'problem' &&
        session.modeType === 'solution' &&
        session.status === 'draft'
      ) {
        await updateDoc(
          ref,
          stripUndefined({
            departmentId: safeDeptId,
            departmentName: safeDeptName,
            modeType: session.modeType,
            qaChain: session.qaChain.slice(0, 50),
            status: session.status,
            wowReached: session.wowReached,
            summary: session.summary,
            rootCauseSummary: session.rootCauseSummary,
            workshopArtifacts: session.workshopArtifacts?.slice(0, 10),
            updatedAt: serverTimestamp(),
          }),
        );
      } else {
        await updateDoc(
          ref,
          stripUndefined({
            departmentId: safeDeptId,
            departmentName: safeDeptName,
            modeType: session.modeType,
            title: safeTitle,
            qaChain: session.qaChain.slice(0, 50),
            status: session.status,
            wowReached: session.wowReached,
            summary: session.summary,
            rootCauseSummary: session.rootCauseSummary,
            workshopArtifacts: session.workshopArtifacts?.slice(0, 10),
            completedAt: safeCompletedAt,
            syncedAt: safeSyncedAt,
            updatedAt: serverTimestamp(),
          }),
        );
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeSessionDoc(sessionId: string) {
  const safeId = sanitizeId(sessionId);
  const path = `sessions/${safeId}`;
  try {
    await deleteDoc(doc(db, 'sessions', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveReportDoc(userId: string, report: DepartmentReport) {
  const safeId = sanitizeId(report.id);
  const path = `reports/${safeId}`;
  const ref = doc(db, 'reports', safeId);
  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(
        ref,
        stripUndefined({
          id: safeId,
          userId,
          title: report.title.slice(0, 200),
          departmentIds: report.departmentIds.slice(0, 50),
          departmentNames: report.departmentNames.slice(0, 50),
          dateFrom: report.dateFrom.slice(0, 32),
          dateTo: report.dateTo.slice(0, 32),
          metrics: report.metrics,
          recurringRootCauses: report.recurringRootCauses.slice(0, 30),
          proposedArchitectures: report.proposedArchitectures.slice(0, 30),
          breakthroughHighlights: report.breakthroughHighlights.slice(0, 30),
          executiveSummary: report.executiveSummary.slice(0, 8000),
          strategicRecommendations: report.strategicRecommendations.slice(0, 30),
          syncedAt: report.syncedAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    } else {
      await updateDoc(
        ref,
        stripUndefined({
          syncedAt: report.syncedAt,
          updatedAt: serverTimestamp(),
        }),
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeReportDoc(reportId: string) {
  const safeId = sanitizeId(reportId);
  const path = `reports/${safeId}`;
  try {
    await deleteDoc(doc(db, 'reports', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
