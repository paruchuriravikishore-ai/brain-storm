import {
  Department,
  DepartmentReport,
  ExternalDbConfig,
  FramingAssistantResponse,
  InvestigationSession,
  NextTurnResponse,
  QAMessage,
  ReportMetrics,
  WorkshopArtifact,
  WorkshopNextStepType,
} from '../types/brainstrom';

async function postJson<T>(
  endpoint: string,
  payload: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function suggestProblemFraming(params: {
  draftText: string;
  departmentName?: string;
  signal?: AbortSignal;
}): Promise<FramingAssistantResponse> {
  return postJson<FramingAssistantResponse>(
    '/api/investigate/suggest-framing',
    {
      draftText: params.draftText,
      departmentName: params.departmentName,
    },
    params.signal,
  );
}

export async function evaluateNextTurn(params: {
  department: Department;
  initialStatement: string;
  qaChain: QAMessage[];
  forceConclude?: boolean;
  autoDetect?: boolean;
  rootCauseContext?: string;
  justTransitioned?: boolean;
}): Promise<NextTurnResponse> {
  return postJson<NextTurnResponse>('/api/investigate/next', {
    departmentName: params.department.name,
    modeType: params.department.modeType,
    facilitationGoal: params.department.facilitationGoal,
    initialStatement: params.initialStatement,
    qaChain: params.qaChain.map((q) => ({
      questionNumber: q.questionNumber,
      question: q.question,
      answer: q.answer,
    })),
    forceConclude: params.forceConclude,
    autoDetect: params.autoDetect,
    rootCauseContext: params.rootCauseContext,
    justTransitioned: params.justTransitioned,
  });
}

export async function generateWorkshopArtifact(params: {
  stepType: WorkshopNextStepType;
  customPrompt?: string;
  session: InvestigationSession;
}): Promise<WorkshopArtifact> {
  if (!params.session.summary) {
    throw new Error('Complete the Workshop Aid summary before generating deliverables.');
  }
  return postJson<WorkshopArtifact>('/api/workshop/next-step', {
    stepType: params.stepType,
    customPrompt: params.customPrompt,
    sessionTitle: params.session.title,
    initialStatement: params.session.initialStatement,
    summary: params.session.summary,
    rootCauseSummary: params.session.rootCauseSummary,
    qaChain: params.session.qaChain.map((q) => ({
      questionNumber: q.questionNumber,
      question: q.question,
      answer: q.answer,
    })),
  });
}

export async function generateDepartmentReportApi(params: {
  departmentNames: string[];
  dateFrom: string;
  dateTo: string;
  sessions: InvestigationSession[];
  metrics: ReportMetrics;
}): Promise<{
  title: string;
  executiveSummary: string;
  recurringRootCauses: string[];
  proposedArchitectures: string[];
  breakthroughHighlights: string[];
  strategicRecommendations: string[];
}> {
  return postJson('/api/reports/generate', {
    departmentNames: params.departmentNames,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
    metrics: params.metrics,
    sessions: params.sessions.map((s) => ({
      title: s.title,
      departmentName: s.departmentName,
      modeType: s.modeType,
      status: s.status,
      questionCount: s.qaChain.filter((q) => q.answer?.trim()).length,
      initialStatement: s.initialStatement,
      coreStatement: s.summary?.coreStatement,
      wowInsight: s.summary?.wowInsight,
      recommendedArchitecture: s.summary?.recommendedArchitecture,
      techStack: s.summary?.techStack,
    })),
  });
}

export async function testExternalDbConnection(
  config: ExternalDbConfig,
): Promise<{ok: boolean; message: string}> {
  if (config.provider === 'none') {
    throw new Error('Select a database provider first.');
  }
  return postJson('/api/sync/test', config);
}

export async function pullFromExternalDb(config: ExternalDbConfig): Promise<{
  sessions: InvestigationSession[];
  reports: DepartmentReport[];
  pulledAt: string;
}> {
  if (config.provider === 'none') {
    throw new Error('Select a database provider first.');
  }
  return postJson('/api/sync/pull', config);
}

export async function pushToExternalDb(params: {
  config: ExternalDbConfig;
  sessions: InvestigationSession[];
  reports: DepartmentReport[];
}): Promise<{
  ok: boolean;
  pushedSessions: number;
  pushedReports: number;
  pushedAt: string;
}> {
  if (params.config.provider === 'none') {
    throw new Error('Select a database provider first.');
  }
  return postJson('/api/sync/push', {
    ...params.config,
    sessions: params.sessions,
    reports: params.reports,
  });
}
