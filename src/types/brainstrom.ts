export type DepartmentMode = 'problem' | 'solution';

export type DepartmentColor = 'crimson' | 'cobalt' | 'amber' | 'emerald' | 'slate' | 'teal';

export type ActiveTab = 'investigate' | 'archive' | 'departments' | 'reports';

export interface Department {
  id: string;
  userId?: string;
  name: string;
  subtitle: string;
  modeType: DepartmentMode;
  facilitationGoal: string;
  color: DepartmentColor;
  isDefault?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface QAMessage {
  id: string;
  questionNumber: number;
  question: string;
  probeFocus?: string;
  answer?: string;
  askedAt: string;
  answeredAt?: string;
}

export interface ActionItem {
  id: string;
  text: string;
  phaseOrType?: string;
  completed: boolean;
}

export type WorkshopNextStepType =
  | 'requirements'
  | 'architecture_blueprint'
  | 'sprint_backlog'
  | 'risk_rollout'
  | 'custom';

export interface WorkshopSuggestion {
  type: WorkshopNextStepType;
  label: string;
  rationale: string;
}

export interface WorkshopArtifactSection {
  heading: string;
  bullets: string[];
}

export interface WorkshopArtifact {
  id: string;
  type: WorkshopNextStepType;
  title: string;
  summary: string;
  sections: WorkshopArtifactSection[];
  createdAt: string;
}

export interface BreakthroughSummary {
  modeType: DepartmentMode;
  title: string;
  coreStatement: string;
  wowInsight: string;
  recommendedArchitecture?: string;
  techStack?: string[];
  actionItems: ActionItem[];
  suggestedNextSteps?: WorkshopSuggestion[];
}

export interface InvestigationSession {
  id: string;
  userId?: string;
  departmentId: string;
  departmentName: string;
  modeType: DepartmentMode;
  initialStatement: string;
  title: string;
  qaChain: QAMessage[];
  status: 'draft' | 'completed';
  wowReached: boolean;
  summary?: BreakthroughSummary;
  rootCauseSummary?: BreakthroughSummary;
  workshopArtifacts?: WorkshopArtifact[];
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  syncedAt?: string;
}

export type ExternalDbProvider = 'none' | 'supabase' | 'firebase' | 'rest';

export interface ExternalDbConfig {
  provider: ExternalDbProvider;
  url: string;
  apiKey: string;
  sessionsTable: string;
  reportsTable: string;
  autoSync: boolean;
  lastSyncedAt?: string;
}

export interface ReportMetrics {
  totalSessions: number;
  completedSessions: number;
  draftSessions: number;
  avgQuestionsToWow: number;
  totalActionItems: number;
  completedActionItems: number;
  actionCompletionRate: number;
}

export interface DepartmentReport {
  id: string;
  userId?: string;
  title: string;
  departmentIds: string[];
  departmentNames: string[];
  dateFrom: string;
  dateTo: string;
  metrics: ReportMetrics;
  recurringRootCauses: string[];
  proposedArchitectures: string[];
  breakthroughHighlights: string[];
  executiveSummary: string;
  strategicRecommendations: string[];
  createdAt: string;
  updatedAt?: string;
  syncedAt?: string;
}

export interface NextTurnResponse {
  detectedMode?: DepartmentMode;
  wowReached: boolean;
  evaluationNote: string;
  nextQuestion?: string;
  probeFocus?: string;
  summary?: BreakthroughSummary;
}

export interface FramingSuggestion {
  angle: string;
  modeHint: DepartmentMode;
  statement: string;
}

export interface FramingAssistantResponse {
  suggestions: FramingSuggestion[];
  clarifyingTips: string[];
}
