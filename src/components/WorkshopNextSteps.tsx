import {
  ArrowRight,
  Check,
  ClipboardList,
  Copy,
  FileCode2,
  ListChecks,
  Loader2,
  ShieldCheck,
  Trash2,
  Wand2,
} from 'lucide-react';
import {useState} from 'react';
import {generateWorkshopArtifact} from '../services/api';
import {
  InvestigationSession,
  WorkshopArtifact,
  WorkshopNextStepType,
} from '../types/brainstrom';

interface WorkshopNextStepsProps {
  session: InvestigationSession;
  onSaveArtifact: (sessionId: string, artifact: WorkshopArtifact) => void;
  onDeleteArtifact: (sessionId: string, artifactId: string) => void;
}

const STEP_OPTIONS: Array<{
  type: Exclude<WorkshopNextStepType, 'custom'>;
  title: string;
  description: string;
  icon: typeof ClipboardList;
}> = [
  {
    type: 'requirements',
    title: 'Create Requirements (PRD)',
    description: 'Functional specs, non-functional targets, user stories & acceptance criteria.',
    icon: ClipboardList,
  },
  {
    type: 'architecture_blueprint',
    title: 'Data Model & API Blueprint',
    description: 'Core entities, API endpoints, integration flow & failure guardrails.',
    icon: FileCode2,
  },
  {
    type: 'sprint_backlog',
    title: 'Sprint Backlog & Roadmap',
    description: 'Prioritized MVP Sprint 1–3 tickets, effort sizing & launch checklist.',
    icon: ListChecks,
  },
  {
    type: 'risk_rollout',
    title: 'Risk, Security & Rollout Plan',
    description: 'Failure modes, privacy controls, pilot rollout strategy & KPIs.',
    icon: ShieldCheck,
  },
];

const TYPE_LABELS: Record<WorkshopNextStepType, string> = {
  requirements: 'Requirements (PRD)',
  architecture_blueprint: 'Data & API Blueprint',
  sprint_backlog: 'Sprint Backlog',
  risk_rollout: 'Risk & Rollout Plan',
  custom: 'Custom Deliverable',
};

function artifactToMarkdown(artifact: WorkshopArtifact): string {
  const lines = [
    `# ${artifact.title}`,
    `Type: ${TYPE_LABELS[artifact.type] || 'Deliverable'} · Generated ${new Date(artifact.createdAt).toLocaleDateString()}`,
    '',
    artifact.summary,
  ];
  for (const section of artifact.sections) {
    lines.push('', `## ${section.heading}`, ...section.bullets.map((b) => `- ${b}`));
  }
  return lines.join('\n');
}

export default function WorkshopNextSteps({
  session,
  onSaveArtifact,
  onDeleteArtifact,
}: WorkshopNextStepsProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [customInput, setCustomInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (session.modeType !== 'solution' || !session.summary) {
    return null;
  }

  const artifacts = session.workshopArtifacts || [];
  const suggestions = session.summary.suggestedNextSteps || [];

  const handleRunStep = async (
    stepType: WorkshopNextStepType,
    customPrompt?: string,
    trackingKey?: string,
  ) => {
    if (busyKey) return;
    setErrorMsg(null);
    setBusyKey(trackingKey || stepType);
    try {
      const artifact = await generateWorkshopArtifact({
        stepType,
        customPrompt,
        session,
      });
      onSaveArtifact(session.id, artifact);
      if (stepType === 'custom') {
        setCustomInput('');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to generate deliverable right now.',
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopyArtifact = async (artifact: WorkshopArtifact) => {
    try {
      await navigator.clipboard.writeText(artifactToMarkdown(artifact));
      setCopiedId(artifact.id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === artifact.id ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  return (
    <section
      aria-label="Workshop Aid Next Steps"
      className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5"
    >
      <div className="border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="font-semibold text-blue-700">Workshop Aid · Next Steps</span>
          <span aria-hidden="true">·</span>
          <span>Actionable Deliverables</span>
        </div>
        <h3 className="mt-1 text-lg font-semibold text-slate-900">
          What would you like to do next?
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-600">
          Turn this technical solution into formal requirements, a data and API blueprint, a sprint backlog, or a custom deliverable.
        </p>
      </div>

      {/* Tailored AI Suggestions (when provided by Workshop Aid) */}
      {suggestions.length > 0 && (
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-slate-500">
            Recommended for This Solution
          </p>
          <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/50">
            {suggestions.map((suggestion, idx) => {
              const key = `suggestion-${idx}`;
              const isBusy = busyKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    handleRunStep(
                      suggestion.type || 'requirements',
                      suggestion.label,
                      key,
                    )
                  }
                  className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-white disabled:opacity-60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <Wand2 className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                      <span className="text-sm font-semibold text-slate-900">
                        {suggestion.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      {suggestion.rationale}
                    </p>
                  </div>
                  <span className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0">
                    {isBusy ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Drafting...</span>
                      </>
                    ) : (
                      <>
                        <span>Generate</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Core Workshop Deliverable Options */}
      <div className="space-y-2.5">
        <p className="text-xs font-semibold text-slate-500">
          Workshop Aid Deliverables
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {STEP_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const isBusy = busyKey === opt.type;
            const alreadyCount = artifacts.filter((a) => a.type === opt.type).length;

            return (
              <button
                key={opt.type}
                type="button"
                disabled={busyKey !== null}
                onClick={() => handleRunStep(opt.type)}
                className="flex min-h-[76px] items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40 disabled:opacity-60"
              >
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {opt.title}
                    </span>
                    {isBusy ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-600" />
                    ) : alreadyCount > 0 ? (
                      <span className="font-mono text-[11px] font-medium text-emerald-700 tabular-nums shrink-0">
                        {alreadyCount} saved
                      </span>
                    ) : null}
                  </div>
                  <span className="mt-1 block text-xs leading-relaxed text-slate-600">
                    {opt.description}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Deliverable Request */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!customInput.trim()) return;
          handleRunStep('custom', customInput.trim(), 'custom');
        }}
        className="flex flex-col gap-2.5 border-t border-slate-100 pt-4 sm:flex-row sm:items-center"
      >
        <input
          type="text"
          value={customInput}
          onChange={(e) => setCustomInput(e.target.value)}
          disabled={busyKey !== null}
          placeholder="Ask Workshop Aid for another option (e.g. QA test plan, stakeholder pitch, SQL schema)..."
          aria-label="Custom Workshop Aid request"
          className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!customInput.trim() || busyKey !== null}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
        >
          {busyKey === 'custom' ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Drafting...</span>
            </>
          ) : (
            <>
              <span>Draft Option</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      </form>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Saved Generated Deliverables */}
      {artifacts.length > 0 && (
        <div className="space-y-4 border-t border-slate-200 pt-5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-slate-500">
              Generated Deliverables ({artifacts.length})
            </h4>
          </div>

          <div className="divide-y divide-slate-200">
            {artifacts.map((artifact) => (
              <article key={artifact.id} className="py-5 first:pt-1 last:pb-1 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-blue-700">
                        {TYPE_LABELS[artifact.type] || 'Deliverable'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(artifact.createdAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    <h5 className="mt-1 text-base font-semibold text-slate-900">
                      {artifact.title}
                    </h5>
                    {artifact.summary && (
                      <p className="mt-1 text-sm leading-relaxed text-slate-600">
                        {artifact.summary}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyArtifact(artifact)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      {copiedId === artifact.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedId === artifact.id ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteArtifact(session.id, artifact.id)}
                      aria-label={`Remove ${artifact.title}`}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {artifact.sections.map((section, sIdx) => (
                    <div key={`${artifact.id}-sec-${sIdx}`} className="space-y-2">
                      <h6 className="text-xs font-semibold text-slate-800">
                        {section.heading}
                      </h6>
                      <ul className="space-y-1.5 text-xs leading-relaxed text-slate-700">
                        {section.bullets.map((bullet, bIdx) => (
                          <li key={bIdx} className="flex items-start gap-2">
                            <span
                              aria-hidden="true"
                              className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-400"
                            />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
