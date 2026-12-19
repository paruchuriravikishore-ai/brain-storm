import {
  Department,
  DepartmentColor,
  ExternalDbConfig,
  InvestigationSession,
} from '../types/brainstrom';

export const COLOR_TOKENS: Record<
  DepartmentColor,
  {label: string; dot: string; text: string; bgSoft: string; border: string}
> = {
  crimson: {
    label: 'Crimson',
    dot: 'bg-red-600',
    text: 'text-red-700',
    bgSoft: 'bg-red-50',
    border: 'border-red-200',
  },
  cobalt: {
    label: 'Cobalt',
    dot: 'bg-blue-600',
    text: 'text-blue-700',
    bgSoft: 'bg-blue-50',
    border: 'border-blue-200',
  },
  amber: {
    label: 'Amber',
    dot: 'bg-amber-600',
    text: 'text-amber-800',
    bgSoft: 'bg-amber-50',
    border: 'border-amber-200',
  },
  emerald: {
    label: 'Emerald',
    dot: 'bg-emerald-600',
    text: 'text-emerald-700',
    bgSoft: 'bg-emerald-50',
    border: 'border-emerald-200',
  },
  slate: {
    label: 'Slate',
    dot: 'bg-slate-700',
    text: 'text-slate-700',
    bgSoft: 'bg-slate-100',
    border: 'border-slate-300',
  },
  teal: {
    label: 'Teal',
    dot: 'bg-teal-600',
    text: 'text-teal-700',
    bgSoft: 'bg-teal-50',
    border: 'border-teal-200',
  },
};

export function getUserStorageKeys(userId: string) {
  const safeUid = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return {
    departments: `brainstrom_departments_v2_${safeUid}`,
    sessions: `brainstrom_sessions_v2_${safeUid}`,
    reports: `brainstrom_reports_v2_${safeUid}`,
    dbConfig: `brainstrom_db_config_v2_${safeUid}`,
  };
}

export function getStarterDepartmentsForUser(userId: string): Department[] {
  const prefix = userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'user';
  const now = new Date().toISOString();
  return [
    {
      id: `dept_${prefix}_normal_problem`,
      userId,
      name: 'Normal Problem — Root Cause Analysis',
      subtitle: 'Probes past surface excuses to expose systemic operational causes',
      modeType: 'problem',
      facilitationGoal:
        'Reject surface-level explanations such as "human error", "forgot", or "busy shift". Ask sharp causal questions about handoffs, tooling validation, incentives, and workflow gaps until the true systemic root cause emerges.',
      color: 'crimson',
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `dept_${prefix}_workshop_aid`,
      userId,
      name: 'Workshop Aid — Business Idea to Technical Solution',
      subtitle: 'Solution Architect framing users, scale, workflows, and stack',
      modeType: 'solution',
      facilitationGoal:
        'Act as a senior Solution Architect. Clarify target users, operational scale, offline/latency needs, compliance constraints, and core data flows until requirement clarity is reached, then propose a concrete Technical Solution Architecture, Tech Stack, and Phased Implementation Roadmap.',
      color: 'cobalt',
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `dept_${prefix}_it_ops`,
      userId,
      name: 'IT & Operations Incident',
      subtitle: 'Isolates blast radius, telemetry, and architectural safeguards',
      modeType: 'problem',
      facilitationGoal:
        'Investigate production incidents, API timeouts, and deployment regressions by probing change timing, resource contention, retry amplification, and missing circuit breakers until the systemic trigger is verified.',
      color: 'amber',
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `dept_${prefix}_product_innovation`,
      userId,
      name: 'Product & Process Innovation',
      subtitle: 'Turns workflow friction into scoped product & integration specs',
      modeType: 'solution',
      facilitationGoal:
        'Guide product leads from rough process pain points to crisp user workflows, integration boundaries, automated data pipelines, and pragmatic build-vs-buy technical architecture.',
      color: 'emerald',
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function getStarterSessionsForUser(userId: string): InvestigationSession[] {
  const prefix = userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'user';
  const now = new Date().toISOString();
  return [
    {
      id: `sess_${prefix}_starter_rca`,
      userId,
      departmentId: `dept_${prefix}_normal_problem`,
      departmentName: 'Normal Problem — Root Cause Analysis',
      modeType: 'problem',
      title: 'Night-Shift Warehouse Picking Error Spike (14% Mis-Picks)',
      initialStatement:
        'Over the past three weeks, night-shift order mis-picks jumped from 1.8% to 14%. Supervisors say temporary pickers are rushing and making human errors.',
      qaChain: [
        {
          id: 'qa-1-1',
          questionNumber: 1,
          probeFocus: 'Look past "rushing" to workflow triggers',
          question:
            'When mis-picks happen during the night shift, what are the pickers physically looking at on their handheld scanners versus what is printed on the shelf bin?',
          answer:
            'The scanner tells them to go to Aisle 4 Bin B, and they grab what is there, but afternoon replenishment frequently moves overflow stock to adjacent bins.',
          askedAt: now,
          answeredAt: now,
        },
        {
          id: 'qa-1-2',
          questionNumber: 2,
          probeFocus: 'Examine system synchronization & verification',
          question:
            'Does the scanner require scanning the product barcode at pick time, or only confirming the bin slot?',
          answer:
            'To save 4 seconds per pick, barcode verification was turned off last month for bulk zones, and the ERP only syncs bin transfers once every 2 hours in a batch job.',
          askedAt: now,
          answeredAt: now,
        },
        {
          id: 'qa-1-3',
          questionNumber: 3,
          probeFocus: 'Confirm why night shift bears the brunt',
          question:
            'Why did the spike appear exclusively on the night shift after those two changes?',
          answer:
            'Afternoon shift finishes bulk restocking right before shift change at 6 PM, so the 2-hour ERP batch has not run when night pickers start at 6:30 PM, and without barcode confirmation they blindly pick whatever replaced the bin.',
          askedAt: now,
          answeredAt: now,
        },
      ],
      status: 'completed',
      wowReached: true,
      summary: {
        modeType: 'problem',
        title: 'Night-Shift Warehouse Picking Error Spike (14% Mis-Picks)',
        coreStatement:
          'A 2-hour batch ERP sync delay combined with disabled SKU barcode verification caused night-shift pickers to pull stale relocated inventory immediately after afternoon replenishment.',
        wowInsight:
          'The issue had nothing to do with picker carelessness—disabling barcode validation to save 4 seconds per pick removed the only guardrail exposing a 120-minute ERP inventory blind spot.',
        actionItems: [
          {
            id: 'act-1-1',
            phaseOrType: 'Corrective',
            text: 'Re-enable mandatory SKU + bin barcode scan confirmation on handhelds across all bulk zones immediately.',
            completed: true,
          },
          {
            id: 'act-1-2',
            phaseOrType: 'Preventive',
            text: 'Replace the 2-hour ERP bin-transfer batch cron with event-driven webhook updates when afternoon restocking completes.',
            completed: false,
          },
          {
            id: 'act-1-3',
            phaseOrType: 'Preventive',
            text: 'Add a shift-handover inventory sync check that blocks wave release until pending bin-move queues equal zero.',
            completed: false,
          },
        ],
      },
      createdAt: now,
      updatedAt: now,
      completedAt: now,
    },
    {
      id: `sess_${prefix}_starter_sol`,
      userId,
      departmentId: `dept_${prefix}_workshop_aid`,
      departmentName: 'Workshop Aid — Business Idea to Technical Solution',
      modeType: 'solution',
      title: 'Field Technician Offline Inspection & Auto-Quote App',
      initialStatement:
        'We want to build a mobile app for our 45 HVAC field technicians so they can complete equipment inspections in basements with zero cell signal and generate instant customer quotes.',
      qaChain: [
        {
          id: 'qa-3-1',
          questionNumber: 1,
          probeFocus: 'Clarify offline payload & media requirements',
          question:
            'During an offline basement inspection, what data do technicians capture—just checklists and part IDs, or also photos and thermal readings that must appear in the quote?',
          answer:
            'They capture a 25-point checklist, 4 to 8 compressed equipment photos, and customer signature on-site to approve the quote immediately.',
          askedAt: now,
          answeredAt: now,
        },
        {
          id: 'qa-3-2',
          questionNumber: 2,
          probeFocus: 'Pricing rules & ERP synchronization',
          question:
            'Where do part prices and labor rates live today, and how often do they change so offline quotes stay accurate?',
          answer:
            'Prices live in our NetSuite ERP and update nightly. Discounts are tiered by maintenance contract status.',
          askedAt: now,
          answeredAt: now,
        },
        {
          id: 'qa-3-3',
          questionNumber: 3,
          probeFocus: 'Conflict resolution & signature compliance',
          question:
            'Can two technicians ever edit the same inspection job simultaneously, or is each work order strictly assigned to one technician at a time?',
          answer:
            'Each work order is assigned to a single technician for the day, though dispatch may reassign open jobs if someone calls in sick.',
          askedAt: now,
          answeredAt: now,
        },
      ],
      status: 'completed',
      wowReached: true,
      summary: {
        modeType: 'solution',
        title: 'Field Technician Offline Inspection & Auto-Quote App',
        coreStatement:
          'An offline-first mobile inspection & quoting platform that caches nightly NetSuite pricing catalogs locally, generates signed customer PDF quotes without connectivity, and syncs photos/orders reliably on reconnect.',
        wowInsight:
          'Because work orders have single-technician ownership and nightly pricing snapshots, deterministic local quote calculation eliminates 95% of distributed sync conflicts while enabling instant basement sign-off.',
        recommendedArchitecture:
          'Offline-first PWA / React Native client backed by local SQLite/IndexedDB storage and an idempotent background sync queue. Nightly serverless cron pulls delta NetSuite SKU & contract pricing into edge-cached JSON bundles; completed inspections upload binary photos directly via pre-signed S3 URLs and commit structured work orders to PostgreSQL + NetSuite webhook.',
        techStack: [
          'React + Vite PWA (or React Native Expo) with IndexedDB / SQLite local store',
          'Service Worker Background Sync Queue + Pre-signed Object Storage (S3/R2)',
          'Node.js / TypeScript Sync API + PostgreSQL',
          'Client-side PDF-lib quote & signature generator',
          'Nightly NetSuite RESTlet Pricing Cache Worker',
        ],
        actionItems: [
          {
            id: 'act-3-1',
            phaseOrType: 'Phase 1 · Foundation',
            text: 'Define versioned Pricing Catalog JSON schema and build nightly NetSuite delta export endpoint.',
            completed: true,
          },
          {
            id: 'act-3-2',
            phaseOrType: 'Phase 2 · Offline Core',
            text: 'Implement local IndexedDB inspection state, client-side photo compression, and deterministic quote calculator.',
            completed: false,
          },
          {
            id: 'act-3-3',
            phaseOrType: 'Phase 3 · Sync & Rollout',
            text: 'Build idempotent upload queue with pre-signed photo URLs and pilot with 5 senior technicians.',
            completed: false,
          },
        ],
      },
      createdAt: now,
      updatedAt: now,
      completedAt: now,
    },
  ];
}

export const DEFAULT_DB_CONFIG: ExternalDbConfig = {
  provider: 'none',
  url: '',
  apiKey: '',
  sessionsTable: 'brainstrom_sessions',
  reportsTable: 'brainstrom_reports',
  autoSync: false,
};
