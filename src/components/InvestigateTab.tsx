import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Cpu,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {evaluateNextTurn, suggestProblemFraming} from '../services/api';
import {
  Department,
  DepartmentMode,
  FramingAssistantResponse,
  FramingSuggestion,
  InvestigationSession,
  QAMessage,
  WorkshopArtifact,
} from '../types/brainstrom';
import BreakthroughCard from './BreakthroughCard';
import WorkshopNextSteps from './WorkshopNextSteps';

const STARTER_SUGGESTIONS: FramingSuggestion[] = [
  {
    angle: 'Operational Delay',
    modeHint: 'problem',
    statement:
      'Customer requests are frequently stalled during handoffs between intake and fulfillment, even when staff follow the standard checklist.',
  },
  {
    angle: 'System & Data Gap',
    modeHint: 'problem',
    statement:
      'Orders or status updates intermittently fail to sync between our storefront and internal operations tool, causing manual rework.',
  },
  {
    angle: 'New Solution Concept',
    modeHint: 'solution',
    statement:
      'We want to build a lightweight field intake and real-time approval workflow so frontline teams can submit issues even with spotty connectivity.',
  },
];

interface InvestigateTabProps {
  departments: Department[];
  drafts: InvestigationSession[];
  activeSession: InvestigationSession | null;
  preselectedDepartmentId?: string;
  onChangeSession: (session: InvestigationSession | null) => void;
  onSaveDraft: (session: InvestigationSession) => void;
  onCompleteSession: (session: InvestigationSession) => void;
  onToggleActionItem: (sessionId: string, actionId: string, isRootCauseSummary?: boolean) => void;
  onSaveWorkshopArtifact: (sessionId: string, artifact: WorkshopArtifact) => void;
  onDeleteWorkshopArtifact: (sessionId: string, artifactId: string) => void;
}

export default function InvestigateTab({
  departments,
  drafts,
  activeSession,
  preselectedDepartmentId,
  onChangeSession,
  onSaveDraft,
  onCompleteSession,
  onToggleActionItem,
  onSaveWorkshopArtifact,
  onDeleteWorkshopArtifact,
}: InvestigateTabProps) {
  const [initialInput, setInitialInput] = useState('');
  const [showSolutionOfferModal, setShowSolutionOfferModal] = useState(false);

  const [answerInput, setAnswerInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [evaluationNote, setEvaluationNote] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const [framingResult, setFramingResult] = useState<FramingAssistantResponse | null>(null);
  const [framingLoading, setFramingLoading] = useState(false);
  const [framingError, setFramingError] = useState<string | null>(null);
  const [showStarterTemplates, setShowStarterTemplates] = useState(false);
  const [undoDraft, setUndoDraft] = useState<string | null>(null);

  const bottomAnchorRef = useRef<HTMLDivElement>(null);
  const initialTextareaRef = useRef<HTMLTextAreaElement>(null);
  const lastAppliedSuggestionRef = useRef<string | null>(null);
  const framingAbortRef = useRef<AbortController | null>(null);
  const framingCacheRef = useRef<Map<string, FramingAssistantResponse>>(new Map());

  const preselectedDept = preselectedDepartmentId
    ? departments.find((d) => d.id === preselectedDepartmentId)
    : undefined;

  useEffect(() => {
    if (activeSession) {
      bottomAnchorRef.current?.scrollIntoView({behavior: 'smooth', block: 'end'});
    }
  }, [activeSession?.qaChain.length, activeSession?.wowReached, isLoading]);

  // Clear framing suggestions when input is cleared below threshold (no background auto-calls)
  useEffect(() => {
    if (activeSession) return;
    if (initialInput.trim().length < 4) {
      framingAbortRef.current?.abort();
      setFramingResult(null);
      setFramingError(null);
      setFramingLoading(false);
    }
  }, [initialInput, activeSession]);

  const fetchFramingSuggestions = async (draftText: string) => {
    const cacheKey = `${preselectedDept?.name || ''}::${draftText.trim()}`;
    const cached = framingCacheRef.current.get(cacheKey);
    if (cached) {
      setFramingError(null);
      setShowStarterTemplates(false);
      setFramingResult(cached);
      return;
    }

    framingAbortRef.current?.abort();
    const controller = new AbortController();
    framingAbortRef.current = controller;

    setFramingLoading(true);
    setFramingError(null);
    setShowStarterTemplates(false);

    try {
      const res = await suggestProblemFraming({
        draftText,
        departmentName: preselectedDept?.name,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        framingCacheRef.current.set(cacheKey, res);
        setFramingResult(res);
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      if (!controller.signal.aborted) {
        setFramingError(
          err instanceof Error ? err.message : 'Could not fetch AI suggestions.',
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setFramingLoading(false);
      }
    }
  };

  const handleApplySuggestion = (statement: string) => {
    const current = initialInput.trim();
    if (current && current !== statement) {
      setUndoDraft(initialInput);
    }
    lastAppliedSuggestionRef.current = statement;
    setInitialInput(statement);
    setShowStarterTemplates(false);
    initialTextareaRef.current?.focus();
  };

  const handleAppendTip = (tip: string) => {
    const trimmed = initialInput.trim();
    const suffix = `${tip}: `;
    const nextText = trimmed ? `${trimmed}\n${suffix}` : suffix;
    setInitialInput(nextText);
    initialTextareaRef.current?.focus();
  };

  const handleTriggerSuggestButton = () => {
    const trimmed = initialInput.trim();
    if (trimmed.length < 4) {
      setShowStarterTemplates((prev) => !prev);
      setFramingError(null);
      return;
    }
    void fetchFramingSuggestions(trimmed);
  };

  const resolveDepartmentForMode = (mode: DepartmentMode, preferredDeptId?: string): Department => {
    if (preferredDeptId) {
      const explicit = departments.find((d) => d.id === preferredDeptId);
      if (explicit) return explicit;
    }
    const matchingMode = departments.find((d) => d.modeType === mode && d.isDefault) ||
      departments.find((d) => d.modeType === mode);
    if (matchingMode) return matchingMode;

    return {
      id: mode === 'problem' ? 'dept_root_cause' : 'dept_req_solutions',
      name: mode === 'problem' ? 'Root Cause Analysis' : 'Requirements & Solutions',
      subtitle: '',
      modeType: mode,
      facilitationGoal:
        mode === 'problem'
          ? 'Probe past symptoms to uncover the true systemic root cause.'
          : 'Clarify users, workflows, and constraints to propose Business Requirements and Technical Solutions.',
      color: mode === 'problem' ? 'crimson' : 'cobalt',
      createdAt: new Date().toISOString(),
    };
  };

  const activeDept = activeSession
    ? departments.find((d) => d.id === activeSession.departmentId) ||
      resolveDepartmentForMode(activeSession.modeType)
    : null;

  const startBrainStromSession = async () => {
    if (!initialInput.trim() || isLoading) return;
    framingAbortRef.current?.abort();
    setFramingLoading(false);
    setErrorMsg(null);
    setEvaluationNote(null);
    setSavedBanner(null);
    setIsLoading(true);

    const isAuto = !preselectedDept;
    const initialMode: DepartmentMode = preselectedDept?.modeType || 'problem';
    const targetDept = preselectedDept || resolveDepartmentForMode(initialMode);

    const now = new Date().toISOString();
    const statement = initialInput.trim();
    const draftTitle =
      statement.length > 72 ? `${statement.slice(0, 69).trim()}...` : statement;

    try {
      const turn = await evaluateNextTurn({
        department: targetDept,
        initialStatement: statement,
        qaChain: [],
        autoDetect: isAuto,
      });

      const resolvedMode: DepartmentMode =
        isAuto && turn.detectedMode ? turn.detectedMode : initialMode;

      const finalDept = preselectedDept || resolveDepartmentForMode(resolvedMode);

      const firstQuestion: QAMessage = {
        id: `qa-${Date.now()}`,
        questionNumber: 1,
        question:
          turn.nextQuestion ||
          (resolvedMode === 'problem'
            ? 'What specific step or handoff failed immediately before this issue surfaced?'
            : 'Who are the primary users, and what core workflow or constraint matters most for this solution?'),
        probeFocus: turn.probeFocus,
        askedAt: new Date().toISOString(),
      };

      const started: InvestigationSession = {
        id: `sess_${Date.now()}`,
        departmentId: finalDept.id,
        departmentName: finalDept.name,
        modeType: resolvedMode,
        title: draftTitle,
        initialStatement: statement,
        qaChain: [firstQuestion],
        status: 'draft',
        wowReached: false,
        createdAt: now,
        updatedAt: new Date().toISOString(),
      };

      setEvaluationNote(turn.evaluationNote || null);
      onChangeSession(started);
      setInitialInput('');
      setFramingResult(null);
      setFramingError(null);
      setShowStarterTemplates(false);
      setUndoDraft(null);
      lastAppliedSuggestionRef.current = null;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start Brain Strom.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmitAnswer = async (forceConclude = false) => {
    if (!activeSession || !activeDept || isLoading) return;

    const currentQa = [...activeSession.qaChain];
    const lastIdx = currentQa.length - 1;
    const pendingQuestion = lastIdx >= 0 ? currentQa[lastIdx] : null;

    if (!forceConclude && (!pendingQuestion || !answerInput.trim())) return;

    setErrorMsg(null);
    setSavedBanner(null);
    setIsLoading(true);

    const now = new Date().toISOString();
    let updatedQa = currentQa;

    if (pendingQuestion && answerInput.trim()) {
      updatedQa[lastIdx] = {
        ...pendingQuestion,
        answer: answerInput.trim(),
        answeredAt: now,
      };
    } else if (forceConclude && pendingQuestion && !pendingQuestion.answer) {
      updatedQa = currentQa.slice(0, -1);
    }

    const updatedSession: InvestigationSession = {
      ...activeSession,
      qaChain: updatedQa,
      updatedAt: now,
    };
    onChangeSession(updatedSession);
    setAnswerInput('');

    try {
      const rootCauseContext = updatedSession.rootCauseSummary
        ? `Core Root Cause: ${updatedSession.rootCauseSummary.coreStatement}\nWoW Insight: ${updatedSession.rootCauseSummary.wowInsight}`
        : undefined;

      const turn = await evaluateNextTurn({
        department: {
          ...activeDept,
          modeType: updatedSession.modeType,
        },
        initialStatement: updatedSession.initialStatement,
        qaChain: updatedQa,
        forceConclude,
        rootCauseContext,
      });

      setEvaluationNote(turn.evaluationNote || null);

      if (turn.wowReached && turn.summary) {
        const completed: InvestigationSession = {
          ...updatedSession,
          title: turn.summary.title || updatedSession.title,
          status: 'completed',
          wowReached: true,
          summary: turn.summary,
          updatedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
        };
        onChangeSession(completed);
        onCompleteSession(completed);
        setSavedBanner('Breakthrough reached and saved to Archive.');

        // Mid-session proactive transition pop-up when Root Cause is uncovered!
        if (updatedSession.modeType === 'problem' && !updatedSession.rootCauseSummary) {
          setShowSolutionOfferModal(true);
        }
      } else {
        const nextQ: QAMessage = {
          id: `qa-${Date.now()}`,
          questionNumber: updatedQa.length + 1,
          question:
            turn.nextQuestion ||
            'Can you walk through the concrete constraint or system dependency behind that?',
          probeFocus: turn.probeFocus,
          askedAt: new Date().toISOString(),
        };
        onChangeSession({
          ...updatedSession,
          qaChain: [...updatedQa, nextQ],
          updatedAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Evaluation failed. Please retry.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleTransitionToSolutionMode = async () => {
    if (!activeSession || !activeSession.summary || isLoading) return;
    setShowSolutionOfferModal(false);
    setErrorMsg(null);
    setSavedBanner(null);
    setIsLoading(true);

    const rootCauseSummary = activeSession.summary;
    const solutionDept = resolveDepartmentForMode(
      'solution',
      activeDept?.isDefault ? undefined : activeSession.departmentId,
    );

    const rootCauseContext = `Core Root Cause: ${rootCauseSummary.coreStatement}\nWoW Insight: ${rootCauseSummary.wowInsight}`;

    try {
      const turn = await evaluateNextTurn({
        department: solutionDept,
        initialStatement: activeSession.initialStatement,
        qaChain: activeSession.qaChain,
        rootCauseContext,
        justTransitioned: true,
      });

      const firstSolutionQ: QAMessage = {
        id: `qa-${Date.now()}`,
        questionNumber: activeSession.qaChain.length + 1,
        question:
          turn.nextQuestion ||
          'To design the technical fix and prevent recurrence, who will use this workflow daily and what existing tools or systems must it integrate with?',
        probeFocus: turn.probeFocus || 'Solution requirements & constraints',
        askedAt: new Date().toISOString(),
      };

      const transitioned: InvestigationSession = {
        ...activeSession,
        departmentId: solutionDept.id,
        departmentName: solutionDept.name,
        modeType: 'solution',
        status: 'draft',
        wowReached: false,
        rootCauseSummary,
        summary: undefined,
        qaChain: [...activeSession.qaChain, firstSolutionQ],
        updatedAt: new Date().toISOString(),
      };

      setEvaluationNote(turn.evaluationNote || 'Transitioned into Requirements & Technical Solutions.');
      onChangeSession(transitioned);
      onSaveDraft(transitioned);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not switch to Solution Architect mode.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveDraftClick = () => {
    if (!activeSession) return;
    const saved: InvestigationSession = {
      ...activeSession,
      status: 'draft',
      updatedAt: new Date().toISOString(),
    };
    onSaveDraft(saved);
    setSavedBanner('Draft saved. You can resume anytime from Investigate or Archive.');
  };

  const handleReset = () => {
    setErrorMsg(null);
    setEvaluationNote(null);
    setSavedBanner(null);
    setShowSolutionOfferModal(false);
    setAnswerInput('');
    onChangeSession(null);
  };

  // 1. Single-Focus Immediate Input Screen (Zero-Click Entry)
  if (!activeSession) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 pt-2 sm:pt-6">
        <div className="text-center sm:text-left">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl text-balance">
            What is on your mind?
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            Write down an operational problem, incident, or business idea. Brain Strom guides you straight to the core cause or technical solution.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void startBrainStromSession();
          }}
          className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4"
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="initial-statement"
                className="text-xs font-medium text-slate-500"
              >
                Describe your problem or idea
              </label>
              <div className="flex items-center gap-2">
                {undoDraft !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setInitialInput(undoDraft);
                      setUndoDraft(null);
                      lastAppliedSuggestionRef.current = null;
                      initialTextareaRef.current?.focus();
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Undo rewrite</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleTriggerSuggestButton}
                  disabled={framingLoading}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100/70 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {framingLoading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Suggesting...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>
                        {initialInput.trim().length < 4
                          ? showStarterTemplates
                            ? 'Hide Starters'
                            : 'Starter Ideas'
                          : 'Suggest Framing'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <textarea
              ref={initialTextareaRef}
              id="initial-statement"
              rows={5}
              autoFocus
              value={initialInput}
              onChange={(e) => {
                setInitialInput(e.target.value);
                if (e.target.value.trim() !== lastAppliedSuggestionRef.current) {
                  lastAppliedSuggestionRef.current = null;
                }
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && initialInput.trim()) {
                  e.preventDefault();
                  void startBrainStromSession();
                }
              }}
              placeholder="Describe your problem, situation, or business idea..."
              className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3.5 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end border-t border-slate-100 pt-3.5">
            <button
              type="submit"
              disabled={!initialInput.trim() || isLoading}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 sm:w-auto whitespace-nowrap shrink-0"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Starting...</span>
                </>
              ) : (
                <>
                  <span>Start Brain Strom</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </form>

        {/* Live AI Formulation Assistant / Starter Templates */}
        {(framingLoading ||
          framingError ||
          showStarterTemplates ||
          (framingResult && framingResult.suggestions.length > 0)) && (
          <section
            aria-label="AI Formulation Suggestions"
            className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <Wand2 className="h-3.5 w-3.5 text-blue-600" />
                <span>
                  {showStarterTemplates
                    ? 'Starter Formulations'
                    : 'AI Formulation Suggestions'}
                </span>
              </div>
              {framingLoading && (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                  <span>Refining angles...</span>
                </span>
              )}
            </div>

            {framingError && (
              <p className="text-xs text-red-700">{framingError}</p>
            )}

            {(showStarterTemplates ? STARTER_SUGGESTIONS : framingResult?.suggestions || [])
              .length > 0 && (
              <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/40">
                {(showStarterTemplates
                  ? STARTER_SUGGESTIONS
                  : framingResult?.suggestions || []
                ).map((item, idx) => (
                  <div
                    key={`${item.angle}-${idx}`}
                    className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-800">{item.angle}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {item.modeHint === 'solution'
                            ? 'Solution Workshop'
                            : 'Root Cause'}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-700">
                        {item.statement}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleApplySuggestion(item.statement)}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-blue-700 transition-colors hover:border-blue-300 hover:bg-blue-50 whitespace-nowrap shrink-0"
                    >
                      Use This
                    </button>
                  </div>
                ))}
              </div>
            )}

            {!showStarterTemplates &&
              framingResult &&
              framingResult.clarifyingTips.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <p className="text-xs font-medium text-slate-500">
                    Add helpful details to sharpen your prompt:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {framingResult.clarifyingTips.map((tip, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleAppendTip(tip)}
                        className="inline-flex min-h-[36px] items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                      >
                        + {tip}
                      </button>
                    ))}
                  </div>
                </div>
              )}
          </section>
        )}

        {/* Saved Drafts (Quiet Resume List) */}
        {drafts.length > 0 && (
          <div className="space-y-2.5 pt-2">
            <h2 className="text-xs font-semibold text-slate-500">
              Continue Saved Draft ({drafts.length})
            </h2>
            <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {drafts.map((draft) => (
                <button
                  key={draft.id}
                  type="button"
                  onClick={() => onChangeSession(draft)}
                  className="flex min-h-[58px] w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-slate-50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{draft.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {draft.departmentName} ·{' '}
                      <span className="font-mono tabular-nums">
                        {draft.qaChain.filter((q) => q.answer).length} answers
                      </span>
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-blue-600 whitespace-nowrap shrink-0">
                    Resume
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

      </div>
    );
  }

  // 2. Active Q&A Session / Breakthrough View
  const answeredCount = activeSession.qaChain.filter((q) => q.answer?.trim()).length;
  const lastQuestion = activeSession.qaChain[activeSession.qaChain.length - 1];
  const needsRetryingFailedApi = Boolean(
    !activeSession.wowReached && lastQuestion && lastQuestion.answer && !isLoading,
  );

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Session Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700">{activeSession.departmentName}</span>
            <span aria-hidden="true">·</span>
            <span>
              {activeSession.modeType === 'problem'
                ? 'Root Cause Analysis'
                : 'Requirements & Solutions'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {answeredCount} {answeredCount === 1 ? 'turn' : 'turns'}
            </span>
          </div>
          <h1 className="mt-1 text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
            {activeSession.title}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!activeSession.wowReached && (
            <button
              type="button"
              onClick={handleSaveDraftClick}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span>Save Draft</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>New Session</span>
          </button>
        </div>
      </div>

      {savedBanner && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{savedBanner}</span>
        </div>
      )}

      {/* Initial Statement */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <p className="text-xs font-semibold text-slate-500">Initial Input</p>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
          {activeSession.initialStatement}
        </p>
      </div>

      {/* Preserved Root Cause Breakthrough Card (if transitioned to Solution mode) */}
      {activeSession.rootCauseSummary && (
        <BreakthroughCard
          summary={activeSession.rootCauseSummary}
          questionCount={answeredCount}
          departmentName="Root Cause Analysis"
          onToggleActionItem={(actionId) =>
            onToggleActionItem(activeSession.id, actionId, true)
          }
        />
      )}

      {/* Live Q&A Chain */}
      <div className="space-y-4">
        {activeSession.qaChain.map((item) => (
          <div key={item.id} className="space-y-2.5">
            <div className="rounded-2xl border border-slate-200 bg-slate-100/70 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-mono font-semibold text-blue-700 tabular-nums">
                  Question {item.questionNumber}
                </span>
                {item.probeFocus && <span>{item.probeFocus}</span>}
              </div>
              <p className="mt-1.5 text-[15px] font-medium leading-relaxed text-slate-900">
                {item.question}
              </p>
            </div>

            {item.answer && (
              <div className="ml-4 rounded-2xl border border-blue-200/80 bg-white p-4 sm:ml-8 sm:p-5">
                <p className="text-xs font-semibold text-slate-500">Your Response</p>
                <p className="mt-1 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                  {item.answer}
                </p>
              </div>
            )}
          </div>
        ))}

        {isLoading && (
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600 shrink-0" />
            <span>Evaluating answer against WoW Factor criteria...</span>
          </div>
        )}
      </div>

      {evaluationNote && !isLoading && (
        <p className="px-1 text-xs leading-relaxed text-slate-500">
          Facilitator note: {evaluationNote}
        </p>
      )}

      {errorMsg && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <span>{errorMsg}</span>
          {needsRetryingFailedApi && (
            <button
              type="button"
              onClick={() => handleSubmitAnswer(false)}
              className="min-h-[36px] rounded-lg bg-red-700 px-3 py-1.5 font-semibold text-white hover:bg-red-800 whitespace-nowrap"
            >
              Retry Evaluation
            </button>
          )}
        </div>
      )}

      {/* Active Input Box OR Breakthrough Summary Card */}
      {!activeSession.wowReached ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <label htmlFor="qa-answer-input" className="block text-xs font-semibold text-slate-500">
            Your Answer
          </label>
          <textarea
            id="qa-answer-input"
            rows={3}
            value={answerInput}
            onChange={(e) => setAnswerInput(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                handleSubmitAnswer(false);
              }
            }}
            disabled={isLoading || needsRetryingFailedApi}
            placeholder="Share concrete facts, workflow details, or constraints..."
            className="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none disabled:opacity-60"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {answeredCount >= 1 && (
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleSubmitAnswer(true)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                  <span>Synthesize Now</span>
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={!answerInput.trim() || isLoading || needsRetryingFailedApi}
              onClick={() => handleSubmitAnswer(false)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap shrink-0"
            >
              <span>Submit Answer</span>
              <Send className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : (
        activeSession.summary && (
          <div className="space-y-4">
            <BreakthroughCard
              summary={activeSession.summary}
              questionCount={answeredCount}
              departmentName={activeSession.departmentName}
              onToggleActionItem={(actionId) =>
                onToggleActionItem(activeSession.id, actionId, false)
              }
            />

            {activeSession.modeType === 'solution' && (
              <WorkshopNextSteps
                session={activeSession}
                onSaveArtifact={onSaveWorkshopArtifact}
                onDeleteArtifact={onDeleteWorkshopArtifact}
              />
            )}

            {activeSession.modeType === 'problem' && !activeSession.rootCauseSummary && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/60 p-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">
                    Ready to design the fix?
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Continue into Solution Architect mode to define requirements and a technical solution to prevent recurrence.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleTransitionToSolutionMode}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
                >
                  <Cpu className="h-4 w-4" />
                  <span>Yes, Build Requirements &amp; Solutions</span>
                </button>
              </div>
            )}
          </div>
        )
      )}

      {/* Mid-Session Proactive Transition Pop-Up */}
      {showSolutionOfferModal && activeSession.summary && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="transition-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="w-full rounded-t-3xl bg-white p-5 sm:max-w-lg sm:rounded-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-emerald-700">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <span className="text-xs font-semibold">WoW Factor Reached</span>
              </div>
              <button
                type="button"
                onClick={() => setShowSolutionOfferModal(false)}
                aria-label="Dismiss suggestion"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <h2 id="transition-modal-title" className="mt-2 text-lg font-bold text-slate-900">
              We found the core problem!
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Would you like me to bring up the requirements and technical solutions to fix and prevent this?
            </p>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs leading-relaxed text-slate-700">
              <span className="block font-semibold text-slate-900">Uncovered Core Cause:</span>
              <span className="mt-1 block">{activeSession.summary.coreStatement}</span>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setShowSolutionOfferModal(false)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Not Now, View Summary
              </button>
              <button
                type="button"
                onClick={handleTransitionToSolutionMode}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Cpu className="h-4 w-4" />
                <span>Yes, Build Requirements &amp; Solutions</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <div ref={bottomAnchorRef} />
    </div>
  );
}
