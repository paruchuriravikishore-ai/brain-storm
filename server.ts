import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {createServer as createViteServer} from 'vite';
import {GoogleGenAI, ThinkingLevel, Type} from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isQuotaExhaustedError(err: unknown): boolean {
  if (!err) return false;
  const record = err as {status?: number; code?: number; message?: string};
  if (record.status === 429 || record.code === 429) return true;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit')
  );
}

function formatAiError(err: unknown, fallbackMessage: string): {status: number; message: string} {
  if (isQuotaExhaustedError(err)) {
    return {
      status: 429,
      message:
        'Daily Gemini Free Tier quota limit reached across available models. Please try again later or select a billing-enabled API key in Settings > Secrets to increase your quota.',
    };
  }
  const raw = err instanceof Error ? err.message : fallbackMessage;
  return {status: 500, message: raw || fallbackMessage};
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: {
    primaryModel: string;
    contents: string;
    config: Record<string, unknown>;
  },
) {
  try {
    return await ai.models.generateContent({
      model: params.primaryModel,
      contents: params.contents,
      config: params.config,
    });
  } catch (err) {
    if (params.primaryModel !== 'gemini-3.1-flash-lite' && isQuotaExhaustedError(err)) {
      const {thinkingConfig: _omitThinking, ...fallbackConfig} = params.config;
      return await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: params.contents,
        config: fallbackConfig,
      });
    }
    throw err;
  }
}

function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function performExternalRequest(
  url: string,
  options: RequestInit,
): Promise<{ok: boolean; status: number; data: unknown; rawText: string}> {
  const response = await fetch(url, options);
  const rawText = await response.text();
  let data: unknown = null;
  try {
    data = rawText ? JSON.parse(rawText) : null;
  } catch {
    data = rawText;
  }
  return {ok: response.ok, status: response.status, data, rawText};
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '4mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({status: 'ok'});
  });

  // 1. Adaptive 'WoW Factor' Investigation / Workshop Turn Endpoint
  app.post('/api/investigate/next', async (req, res) => {
    try {
      const {
        departmentName,
        modeType,
        facilitationGoal,
        initialStatement,
        qaChain,
        forceConclude,
        autoDetect,
        rootCauseContext,
      } = req.body as {
        departmentName: string;
        modeType: 'problem' | 'solution';
        facilitationGoal: string;
        initialStatement: string;
        qaChain: Array<{questionNumber: number; question: string; answer?: string}>;
        forceConclude?: boolean;
        autoDetect?: boolean;
        rootCauseContext?: string;
      };

      if (!initialStatement || !initialStatement.trim()) {
        return res.status(400).json({error: 'Initial statement is required.'});
      }

      const answeredTurns = (qaChain || []).filter(
        (item) => typeof item.answer === 'string' && item.answer.trim().length > 0,
      );
      const turnCount = answeredTurns.length;

      const ai = getAiClient();

      // If autoDetect is requested on turn 0, classify first or let Gemini decide cleanly
      let effectiveMode: 'problem' | 'solution' = modeType || 'problem';

      const autoDetectInstruction = autoDetect
        ? `INTENT AUTO-DETECTION REQUIRED:
First classify the user's initial statement into one of two modes:
- "problem": It describes an incident, failure, spike in errors, operational breakdown, bug, or recurring symptom needing root-cause investigation.
- "solution": It describes a business idea, product concept, workflow improvement goal, feature request, or technical build requirement needing architecture & requirements design.
Set "detectedMode" to "problem" or "solution", and immediately formulate Question 1 in that chosen mode.`
        : `FIXED MODE: "${effectiveMode}". Set "detectedMode" to "${effectiveMode}".`;

      const modeInstructions = autoDetect
        ? `If detectedMode is "problem" (Root Cause Analysis):
Probe past surface symptoms, vague blame, and superficial excuses (like "human error", "they forgot", "busy shift", "network glitch") to uncover the TRUE systemic core root cause.
If detectedMode is "solution" (Requirements & Technical Solutions):
Act as a pragmatic senior Solution Architect facilitator. Ask sharp clarifying questions about target users, scale, workflows, constraints, and data flows until requirement clarity is reached, then propose Business Requirements, Technical Solution Architecture, Tech Stack, and Phased Next Steps.`
        : effectiveMode === 'problem'
          ? `MODE: Problem Investigation (Root Cause Analysis).
Your job is to probe past surface symptoms, vague blame, and superficial excuses (like "human error", "they forgot", "busy shift", "network glitch") to uncover the TRUE systemic, architectural, incentive, or process core root cause.
When wowReached is true, generate a Breakthrough Summary containing:
- title: Crisp 5-10 word title summarizing the investigation.
- coreStatement: The verified systemic Core Root Cause (1-2 clear sentences).
- wowInsight: The pivotal "WoW" Insight—what was non-obvious or counterintuitive that reframes the problem.
- actionItems: EXACTLY 3 concrete, actionable Corrective & Preventive Actions (CAPA), each labeled with phaseOrType ("Corrective" or "Preventive").`
          : `MODE: Solution Workshop (Requirements & Technical Solutions).
Your job is to act as a pragmatic senior Solution Architect facilitator. Starting from a raw business idea, operational requirement, or uncovered root cause, ask sharp clarifying questions about target users, operational scale, key workflows, edge cases, constraints (offline, latency, compliance, integration), and core data models until complete requirement clarity is reached.
When wowReached is true, generate a Breakthrough Summary containing:
- title: Crisp 5-10 word title for the technical solution.
- coreStatement: The synthesized Core Business Requirement (1-2 clear sentences).
- wowInsight: The pivotal "WoW" Insight—the architectural realization that simplifies complexity or unlocks high leverage.
- recommendedArchitecture: Concrete Technical Solution Architecture explaining components, data flow, and key design choices (2-4 sentences).
- techStack: 4-6 specific recommended technologies, components, or tools.
- actionItems: 3-5 phased implementation next steps, each labeled with phaseOrType (e.g., "Phase 1 · Foundation", "Phase 2 · Core Build", "Phase 3 · Rollout").
- suggestedNextSteps: 3 tailored follow-up options the user can run next (choose types from "requirements", "architecture_blueprint", "sprint_backlog", "risk_rollout"), each with a crisp 3-6 word "label" (e.g., "Create Formal Product Requirements") and a 1-sentence "rationale" tied specifically to this project.`;

      const transitionPromptBlock = rootCauseContext
        ? `\nUNCOVERED ROOT CAUSE CONTEXT (User just transitioned from Root Cause Analysis into Requirements & Technical Solutions to fix and prevent this root cause):
${rootCauseContext}
Ask the first crisp Solution Architect question focusing on technical constraints, users, integrations, or workflow guardrails needed to build the fix.\n`
        : '';

      const stoppingRule = forceConclude
        ? `CRITICAL: The user explicitly requested to conclude and synthesize now. You MUST set wowReached = true and produce the full summary immediately based on the context gathered so far.`
        : turnCount === 0 || Boolean(rootCauseContext && answeredTurns.every((t) => t.questionNumber <= 100 && false))
          ? `CRITICAL: Zero solution/current-phase questions have been answered yet for this turn. You MUST set wowReached = false and ask the next incisive question tailored to the context.`
          : `DYNAMIC "WoW FACTOR" STOPPING RULE (NO RIGID QUESTION COUNT):
- Never target a fixed 5-question count. Evaluate the substance of the user's latest answer honestly.
- If the user has ALREADY uncovered a genuine breakthrough insight, verified systemic root cause, or complete technical requirement clarity (even after just 2 or 3 questions!), STOP asking questions immediately: set wowReached = true and generate the full summary.
- If surface-level excuses remain, critical architectural constraints are still ambiguous, or the systemic mechanism is not yet proven (even if turnCount is 5, 6, 7, or more), set wowReached = false and ask the next sharp, non-repetitive follow-up question.`;

      const isFreshTransition = Boolean(rootCauseContext && req.body.justTransitioned);

      const finalStoppingRule = isFreshTransition
        ? `CRITICAL: The user just transitioned from Root Cause Analysis into Requirements & Technical Solutions. You MUST set wowReached = false and ask the FIRST Solution Architect clarifying question to gather the requirements, scale, or integration constraints needed to fix and prevent the uncovered root cause.`
        : stoppingRule;

      const transcript =
        answeredTurns.length === 0
          ? 'No Q&A turns yet.'
          : answeredTurns
              .map(
                (t) =>
                  `Q${t.questionNumber}: ${t.question}\nA${t.questionNumber}: ${t.answer}`,
              )
              .join('\n\n');

      const systemInstruction = `You are Brain Strom's adaptive AI Facilitator.
Department Track: ${departmentName}
Department Facilitation Rules: ${facilitationGoal}

${autoDetectInstruction}

${modeInstructions}

${finalStoppingRule}

Rules for follow-up questions:
- Ask ONE focused, high-leverage question at a time (no multi-part laundry lists).
- Reference specifics from the user's prior answers so the conversation feels deeply attentive.
- Keep questions concise (1-2 sentences) and plain, direct professional language.
- Provide a brief 3-6 word "probeFocus" explaining what angle this question tests.
- Provide a brief 1-sentence "evaluationNote" explaining why the WoW Factor is or is not yet reached.`;

      const prompt = `Initial Statement / Business Idea:
"${initialStatement.trim()}"
${transitionPromptBlock}
Conversation History (${turnCount} answered turns):
${transcript}

Evaluate whether the "WoW Factor" has been reached and respond strictly in the requested JSON schema.`;

      const response = await generateWithFallback(ai, {
        primaryModel: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: {thinkingLevel: ThinkingLevel.MEDIUM},
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedMode: {
                type: Type.STRING,
                description: 'Either "problem" or "solution".',
              },
              wowReached: {
                type: Type.BOOLEAN,
                description:
                  'True if systemic root cause or complete solution requirement clarity (WoW Factor) is reached; false if another probing question is needed.',
              },
              evaluationNote: {
                type: Type.STRING,
                description:
                  'One concise sentence explaining why WoW Factor is reached or what gap still needs probing.',
              },
              nextQuestion: {
                type: Type.STRING,
                description:
                  'Required when wowReached is false: the next sharp, single-focus facilitating question.',
              },
              probeFocus: {
                type: Type.STRING,
                description:
                  'Required when wowReached is false: 3-6 word label for what this question is testing.',
              },
              summary: {
                type: Type.OBJECT,
                description: 'Required when wowReached is true: the Breakthrough Summary.',
                properties: {
                  title: {type: Type.STRING},
                  coreStatement: {type: Type.STRING},
                  wowInsight: {type: Type.STRING},
                  recommendedArchitecture: {type: Type.STRING},
                  techStack: {
                    type: Type.ARRAY,
                    items: {type: Type.STRING},
                  },
                  actionItems: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        phaseOrType: {type: Type.STRING},
                        text: {type: Type.STRING},
                      },
                      required: ['phaseOrType', 'text'],
                    },
                  },
                  suggestedNextSteps: {
                    type: Type.ARRAY,
                    description:
                      'For Solution Workshop mode: 3 tailored next-step suggestions (e.g. creating requirements, data/API blueprint, sprint backlog, or risk/rollout plan).',
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        type: {
                          type: Type.STRING,
                          description:
                            'One of: "requirements", "architecture_blueprint", "sprint_backlog", "risk_rollout".',
                        },
                        label: {type: Type.STRING},
                        rationale: {type: Type.STRING},
                      },
                      required: ['type', 'label', 'rationale'],
                    },
                  },
                },
                required: ['title', 'coreStatement', 'wowInsight', 'actionItems'],
              },
            },
            required: ['detectedMode', 'wowReached', 'evaluationNote'],
          },
        },
      });

      const rawText = (response.text || '{}').trim();
      const parsed = JSON.parse(rawText);

      if (autoDetect) {
        effectiveMode = parsed.detectedMode === 'solution' ? 'solution' : 'problem';
      }
      parsed.detectedMode = effectiveMode;

      // Guard against model accidentally setting wowReached=true on turn 0 or fresh transition unless forceConclude
      if ((turnCount === 0 || isFreshTransition) && !forceConclude && parsed.wowReached) {
        parsed.wowReached = false;
        parsed.nextQuestion =
          parsed.nextQuestion ||
          (effectiveMode === 'problem'
            ? 'What specific workflow step, tool check, or handoff failed right before this symptom became visible?'
            : 'Who are the primary daily users, and what scale or operational constraint matters most for this solution?');
        parsed.probeFocus = parsed.probeFocus || 'Clarify operational context';
      }

      if (parsed.wowReached && parsed.summary) {
        parsed.summary.modeType = effectiveMode;
        parsed.summary.actionItems = (parsed.summary.actionItems || []).map(
          (item: {phaseOrType?: string; text: string}, idx: number) => ({
            id: `act-${Date.now()}-${idx}`,
            phaseOrType:
              item.phaseOrType || (effectiveMode === 'problem' ? 'CAPA' : `Phase ${idx + 1}`),
            text: item.text,
            completed: false,
          }),
        );
      }

      res.json(parsed);
    } catch (err) {
      const formatted = formatAiError(err, 'Failed to evaluate next turn.');
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  // 1a. Live Problem / Idea Formulation Suggestions Endpoint
  app.post('/api/investigate/suggest-framing', async (req, res) => {
    try {
      const {draftText, departmentName} = req.body as {
        draftText?: string;
        departmentName?: string;
      };

      const trimmed = (draftText || '').trim();
      if (trimmed.length < 4) {
        return res.status(400).json({error: 'Enter at least a few words to get suggestions.'});
      }

      const ai = getAiClient();

      const prompt = `A user is writing an initial problem or idea description in Brain Strom${
        departmentName ? ` (tagged: ${departmentName})` : ''
      }:
"${trimmed}"

Help the user formulate their input more clearly before starting the session.
Generate:
1. Exactly 3 improved, ready-to-use statement variations ("suggestions") that stay faithful to the user's topic without inventing fake numbers:
   - One focused on uncovering an operational/systemic problem ("problem" modeHint)
   - One focused on clarifying workflow/handoff friction or specific failure conditions ("problem" modeHint)
   - One focused on defining requirements & building a technical solution ("solution" modeHint)
2. 2-3 short, actionable "clarifyingTips" (under 8 words each, e.g., "Specify which team or system is affected", "Note when or how often it happens") that help the user enrich their own text.`;

      const response = await generateWithFallback(ai, {
        primaryModel: 'gemini-3.1-flash-lite',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a concise, practical thinking partner helping users articulate rough thoughts into clear problem statements or solution briefs. Keep each suggested statement natural, 1-2 sentences, concrete, and free of buzzwords.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    angle: {
                      type: Type.STRING,
                      description: '2-4 word label for this framing angle.',
                    },
                    modeHint: {
                      type: Type.STRING,
                      description: 'Either "problem" or "solution".',
                    },
                    statement: {
                      type: Type.STRING,
                      description: 'Clear 1-2 sentence formulated statement the user can adopt.',
                    },
                  },
                  required: ['angle', 'modeHint', 'statement'],
                },
              },
              clarifyingTips: {
                type: Type.ARRAY,
                items: {type: Type.STRING},
              },
            },
            required: ['suggestions', 'clarifyingTips'],
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      const suggestions = Array.isArray(parsed.suggestions)
        ? parsed.suggestions.slice(0, 3).map((s: Record<string, unknown>) => ({
            angle: String(s.angle || 'Clear Framing'),
            modeHint: s.modeHint === 'solution' ? 'solution' : 'problem',
            statement: String(s.statement || '').trim(),
          }))
        : [];
      const clarifyingTips = Array.isArray(parsed.clarifyingTips)
        ? parsed.clarifyingTips.slice(0, 3).map((t: unknown) => String(t).trim()).filter(Boolean)
        : [];

      res.json({suggestions, clarifyingTips});
    } catch (err) {
      const formatted = formatAiError(err, 'Failed to generate suggestions.');
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  // 1b. Workshop Aid Extended Next-Step Deliverable Generator
  app.post('/api/workshop/next-step', async (req, res) => {
    try {
      const {
        stepType,
        customPrompt,
        sessionTitle,
        initialStatement,
        summary,
        rootCauseSummary,
        qaChain,
      } = req.body as {
        stepType:
          | 'requirements'
          | 'architecture_blueprint'
          | 'sprint_backlog'
          | 'risk_rollout'
          | 'custom';
        customPrompt?: string;
        sessionTitle: string;
        initialStatement: string;
        summary: {
          title: string;
          coreStatement: string;
          wowInsight: string;
          recommendedArchitecture?: string;
          techStack?: string[];
        };
        rootCauseSummary?: {
          coreStatement: string;
          wowInsight: string;
        };
        qaChain?: Array<{questionNumber: number; question: string; answer?: string}>;
      };

      if (!summary || !initialStatement) {
        return res.status(400).json({error: 'Session summary and initial statement are required.'});
      }
      if (stepType === 'custom' && (!customPrompt || !customPrompt.trim())) {
        return res.status(400).json({error: 'Please enter what deliverable or next step to draft.'});
      }

      const ai = getAiClient();

      const stepDirectives: Record<string, string> = {
        requirements: `Deliverable Type: Formal Product & Technical Requirements Document (PRD).
Generate 4 structured sections:
1. "Functional Requirements" (FR-1, FR-2, ... specific user & system capabilities)
2. "Non-Functional Requirements" (performance, availability, offline/sync, security, compliance targets)
3. "User Stories & Acceptance Criteria" (concrete Given/When/Then or testable criteria)
4. "Scope Boundaries & Assumptions" (explicit In-Scope vs Out-of-Scope decisions)`,
        architecture_blueprint: `Deliverable Type: System Data Model & API Blueprint.
Generate 4 structured sections:
1. "Core Data Entities & Fields" (key tables/collections, relationships, and critical fields)
2. "API Endpoints & Event Contracts" (concrete routes/events, payloads, and validation rules)
3. "Integration & Data Flow Sequence" (step-by-step flow between UI, backend, and external systems)
4. "Failure Modes & Idempotency Guardrails" (retries, offline queuing, concurrency handling)`,
        sprint_backlog: `Deliverable Type: MVP Sprint Backlog & Implementation Plan.
Generate 4 structured sections:
1. "Sprint 1 · Foundation & Core Data" (tickets with [S/M/L] effort tags)
2. "Sprint 2 · Primary Workflows & Integrations" (tickets with [S/M/L] effort tags)
3. "Sprint 3 · Guardrails, QA & Rollout" (tickets with [S/M/L] effort tags)
4. "Critical Dependencies & Definition of Done" (launch blockers and verification checks)`,
        risk_rollout: `Deliverable Type: Risk, Security & Rollout Playbook.
Generate 4 structured sections:
1. "Technical & Operational Risks" (risk + concrete mitigation)
2. "Security, Privacy & Access Controls" (auth, data isolation, audit checks)
3. "Phased Rollout & Pilot Strategy" (pilot cohort, feature flags, rollback trigger)
4. "Success Metrics & Monitoring KPIs" (measurable target metrics post-launch)`,
        custom: `Deliverable Type: Custom Workshop Aid Deliverable.
User Request: "${(customPrompt || '').trim()}"
Generate 3-4 crisp, directly actionable sections answering this specific request using the session's concrete architecture, stack, and constraints.`,
      };

      const directive = stepDirectives[stepType] || stepDirectives.requirements;

      const qaDigest = (qaChain || [])
        .filter((q) => q.answer?.trim())
        .map((q) => `Q${q.questionNumber}: ${q.question}\nA${q.questionNumber}: ${q.answer}`)
        .join('\n\n');

      const prompt = `Workshop Session: ${sessionTitle}
Initial Input: ${initialStatement}
${rootCauseSummary ? `\nPrior Root Cause Finding:\n- Core Cause: ${rootCauseSummary.coreStatement}\n- WoW Insight: ${rootCauseSummary.wowInsight}\n` : ''}
Core Business Requirement: ${summary.coreStatement}
WoW Insight: ${summary.wowInsight}
Recommended Architecture: ${summary.recommendedArchitecture || 'Not specified'}
Tech Stack: ${(summary.techStack || []).join(', ') || 'Not specified'}

Discovered Constraints & Context from Q&A:
${qaDigest || 'None'}

${directive}`;

      const response = await generateWithFallback(ai, {
        primaryModel: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are Brain Strom Workshop Aid, a pragmatic Principal Solution Architect & Product Lead. Produce concrete, domain-specific, implementation-ready engineering deliverables in clean JSON. Avoid generic filler.',
          thinkingConfig: {thinkingLevel: ThinkingLevel.MEDIUM},
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description: 'Crisp title for this generated deliverable.',
              },
              summary: {
                type: Type.STRING,
                description: '2-sentence executive summary of this deliverable.',
              },
              sections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    heading: {type: Type.STRING},
                    bullets: {
                      type: Type.ARRAY,
                      items: {type: Type.STRING},
                    },
                  },
                  required: ['heading', 'bullets'],
                },
              },
            },
            required: ['title', 'summary', 'sections'],
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      res.json({
        id: `wa-${Date.now()}`,
        type: stepType,
        title: parsed.title || 'Workshop Aid Deliverable',
        summary: parsed.summary || '',
        sections: Array.isArray(parsed.sections) ? parsed.sections : [],
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      const formatted = formatAiError(err, 'Failed to generate Workshop Aid deliverable.');
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  // 2. Department-Based Report Generation Endpoint
  app.post('/api/reports/generate', async (req, res) => {
    try {
      const {departmentNames, dateFrom, dateTo, sessions, metrics} = req.body as {
        departmentNames: string[];
        dateFrom: string;
        dateTo: string;
        sessions: Array<{
          title: string;
          departmentName: string;
          modeType: 'problem' | 'solution';
          status: string;
          questionCount: number;
          initialStatement: string;
          coreStatement?: string;
          wowInsight?: string;
          recommendedArchitecture?: string;
          techStack?: string[];
        }>;
        metrics: {
          totalSessions: number;
          completedSessions: number;
          draftSessions: number;
          avgQuestionsToWow: number;
          totalActionItems: number;
          completedActionItems: number;
          actionCompletionRate: number;
        };
      };

      if (!sessions || sessions.length === 0) {
        return res.status(400).json({
          error: 'No matching sessions found in the selected departments and date range.',
        });
      }

      const ai = getAiClient();

      const sessionDigest = sessions
        .map((s, idx) => {
          return `[${idx + 1}] ${s.title}
Department: ${s.departmentName} (${s.modeType === 'problem' ? 'Problem Investigation' : 'Solution Workshop'})
Status: ${s.status} | Questions: ${s.questionCount}
Initial Statement: ${s.initialStatement}
Core Finding / Requirement: ${s.coreStatement || 'In progress'}
WoW Insight: ${s.wowInsight || 'Pending'}
${s.recommendedArchitecture ? `Architecture: ${s.recommendedArchitecture}` : ''}
${s.techStack?.length ? `Tech Stack: ${s.techStack.join(', ')}` : ''}`;
        })
        .join('\n\n');

      const prompt = `Compile an executive Department Intelligence Report for Brain Strom.
Selected Departments: ${departmentNames.join(', ')}
Date Range: ${dateFrom || 'All time'} to ${dateTo || 'Present'}

Quantitative Summary:
- Total Sessions: ${metrics.totalSessions} (${metrics.completedSessions} completed, ${metrics.draftSessions} drafts)
- Average Questions to Reach WoW Factor: ${metrics.avgQuestionsToWow}
- Action Item Completion Rate: ${metrics.actionCompletionRate}% (${metrics.completedActionItems}/${metrics.totalActionItems})

Session Records:
${sessionDigest}

Generate a crisp, structured report synthesizing recurring root causes (for problem investigations), proposed technical architectures & stack patterns (for solution workshops), standout breakthrough insights, an executive summary, and actionable strategic recommendations.`;

      const response = await generateWithFallback(ai, {
        primaryModel: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are an analytical Operations & Architecture Director compiling structured executive reports. Be factual, specific to the supplied sessions, concise, and free of fluff.',
          thinkingConfig: {thinkingLevel: ThinkingLevel.LOW},
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {type: Type.STRING},
              executiveSummary: {type: Type.STRING},
              recurringRootCauses: {
                type: Type.ARRAY,
                items: {type: Type.STRING},
                description:
                  'Recurring systemic root causes or operational failure patterns found in Problem Investigation sessions (empty array if none).',
              },
              proposedArchitectures: {
                type: Type.ARRAY,
                items: {type: Type.STRING},
                description:
                  'Key proposed technical architectures, patterns, and stack themes from Solution Workshop sessions (empty array if none).',
              },
              breakthroughHighlights: {
                type: Type.ARRAY,
                items: {type: Type.STRING},
              },
              strategicRecommendations: {
                type: Type.ARRAY,
                items: {type: Type.STRING},
              },
            },
            required: [
              'title',
              'executiveSummary',
              'recurringRootCauses',
              'proposedArchitectures',
              'breakthroughHighlights',
              'strategicRecommendations',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      res.json(parsed);
    } catch (err) {
      const formatted = formatAiError(err, 'Failed to compile report.');
      res.status(formatted.status).json({error: formatted.message});
    }
  });

  // 3. External Database Sync Proxy Routes (Supabase, Firebase RTDB/Firestore, Custom REST/Webhook)
  app.post('/api/sync/test', async (req, res) => {
    try {
      const {provider, url, apiKey, sessionsTable} = req.body as {
        provider: 'supabase' | 'firebase' | 'rest';
        url: string;
        apiKey: string;
        sessionsTable?: string;
      };

      const base = normalizeUrl(url || '');
      if (!base) {
        return res.status(400).json({ok: false, message: 'Endpoint / Project URL is required.'});
      }

      if (provider === 'supabase') {
        const table = (sessionsTable || 'brainstrom_sessions').trim();
        const endpoint = `${base}/rest/v1/${encodeURIComponent(table)}?select=id&limit=1`;
        const result = await performExternalRequest(endpoint, {
          method: 'GET',
          headers: {
            apikey: apiKey,
            Authorization: `Bearer ${apiKey}`,
          },
        });
        if (!result.ok) {
          return res.status(400).json({
            ok: false,
            message: `Supabase returned HTTP ${result.status}: ${result.rawText.slice(0, 180)}`,
          });
        }
        return res.json({
          ok: true,
          message: `Connected to Supabase table "${table}" (HTTP ${result.status}).`,
        });
      }

      if (provider === 'firebase') {
        const table = (sessionsTable || 'brainstrom_sessions').trim();
        const isRtdb = base.includes('firebaseio.com') || base.includes('firebasedatabase.app');
        const endpoint = isRtdb
          ? `${base}/${encodeURIComponent(table)}.json${apiKey ? `?auth=${encodeURIComponent(apiKey)}&shallow=true` : '?shallow=true'}`
          : `${base}?pageSize=1`;
        const headers: Record<string, string> = {};
        if (!isRtdb && apiKey) {
          headers.Authorization = `Bearer ${apiKey}`;
        }
        const result = await performExternalRequest(endpoint, {method: 'GET', headers});
        if (!result.ok) {
          return res.status(400).json({
            ok: false,
            message: `Firebase returned HTTP ${result.status}: ${result.rawText.slice(0, 180)}`,
          });
        }
        return res.json({
          ok: true,
          message: `Connected to Firebase endpoint (HTTP ${result.status}).`,
        });
      }

      // Custom REST / Webhook
      const headers: Record<string, string> = {Accept: 'application/json'};
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
        headers['x-api-key'] = apiKey;
      }
      const result = await performExternalRequest(base, {method: 'GET', headers});
      if (!result.ok) {
        return res.status(400).json({
          ok: false,
          message: `REST endpoint returned HTTP ${result.status}: ${result.rawText.slice(0, 180)}`,
        });
      }
      return res.json({
        ok: true,
        message: `Connected to REST API (HTTP ${result.status}).`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Connection test failed.';
      res.status(500).json({ok: false, message});
    }
  });

  app.post('/api/sync/pull', async (req, res) => {
    try {
      const {provider, url, apiKey, sessionsTable, reportsTable} = req.body as {
        provider: 'supabase' | 'firebase' | 'rest';
        url: string;
        apiKey: string;
        sessionsTable?: string;
        reportsTable?: string;
      };

      const base = normalizeUrl(url || '');
      if (!base) {
        return res.status(400).json({error: 'Endpoint / Project URL is required.'});
      }

      let pulledSessions: unknown[] = [];
      let pulledReports: unknown[] = [];

      if (provider === 'supabase') {
        const sTable = (sessionsTable || 'brainstrom_sessions').trim();
        const rTable = (reportsTable || 'brainstrom_reports').trim();
        const headers = {
          apikey: apiKey,
          Authorization: `Bearer ${apiKey}`,
        };

        const sRes = await performExternalRequest(
          `${base}/rest/v1/${encodeURIComponent(sTable)}?select=*`,
          {method: 'GET', headers},
        );
        if (!sRes.ok) {
          return res.status(400).json({
            error: `Failed to pull Supabase sessions (HTTP ${sRes.status}): ${sRes.rawText.slice(0, 180)}`,
          });
        }
        const sArr = Array.isArray(sRes.data) ? sRes.data : [];
        pulledSessions = sArr.map((row: Record<string, unknown>) =>
          row.payload && typeof row.payload === 'object' ? row.payload : row,
        );

        const rRes = await performExternalRequest(
          `${base}/rest/v1/${encodeURIComponent(rTable)}?select=*`,
          {method: 'GET', headers},
        );
        if (rRes.ok && Array.isArray(rRes.data)) {
          pulledReports = rRes.data.map((row: Record<string, unknown>) =>
            row.payload && typeof row.payload === 'object' ? row.payload : row,
          );
        }
      } else if (provider === 'firebase') {
        const sTable = (sessionsTable || 'brainstrom_sessions').trim();
        const rTable = (reportsTable || 'brainstrom_reports').trim();
        const isRtdb = base.includes('firebaseio.com') || base.includes('firebasedatabase.app');

        if (isRtdb) {
          const authQuery = apiKey ? `?auth=${encodeURIComponent(apiKey)}` : '';
          const sRes = await performExternalRequest(
            `${base}/${encodeURIComponent(sTable)}.json${authQuery}`,
            {method: 'GET'},
          );
          if (!sRes.ok) {
            return res.status(400).json({
              error: `Failed to pull Firebase RTDB sessions (HTTP ${sRes.status}).`,
            });
          }
          if (sRes.data && typeof sRes.data === 'object') {
            pulledSessions = Object.values(sRes.data as Record<string, unknown>);
          }
          const rRes = await performExternalRequest(
            `${base}/${encodeURIComponent(rTable)}.json${authQuery}`,
            {method: 'GET'},
          );
          if (rRes.ok && rRes.data && typeof rRes.data === 'object') {
            pulledReports = Object.values(rRes.data as Record<string, unknown>);
          }
        } else {
          const headers: Record<string, string> = {};
          if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
          const sRes = await performExternalRequest(base, {method: 'GET', headers});
          if (!sRes.ok) {
            return res.status(400).json({
              error: `Failed to pull Firebase endpoint (HTTP ${sRes.status}).`,
            });
          }
          if (Array.isArray(sRes.data)) {
            pulledSessions = sRes.data;
          } else if (sRes.data && typeof sRes.data === 'object') {
            const obj = sRes.data as Record<string, unknown>;
            if (Array.isArray(obj.sessions)) pulledSessions = obj.sessions;
            if (Array.isArray(obj.reports)) pulledReports = obj.reports;
          }
        }
      } else {
        const headers: Record<string, string> = {Accept: 'application/json'};
        if (apiKey) {
          headers.Authorization = `Bearer ${apiKey}`;
          headers['x-api-key'] = apiKey;
        }
        const result = await performExternalRequest(base, {method: 'GET', headers});
        if (!result.ok) {
          return res.status(400).json({
            error: `REST API pull failed (HTTP ${result.status}): ${result.rawText.slice(0, 180)}`,
          });
        }
        if (Array.isArray(result.data)) {
          pulledSessions = result.data;
        } else if (result.data && typeof result.data === 'object') {
          const obj = result.data as Record<string, unknown>;
          if (Array.isArray(obj.sessions)) pulledSessions = obj.sessions;
          if (Array.isArray(obj.data)) pulledSessions = obj.data;
          if (Array.isArray(obj.reports)) pulledReports = obj.reports;
        }
      }

      res.json({
        sessions: pulledSessions,
        reports: pulledReports,
        pulledAt: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Pull sync failed.';
      res.status(500).json({error: message});
    }
  });

  app.post('/api/sync/push', async (req, res) => {
    try {
      const {provider, url, apiKey, sessionsTable, reportsTable, sessions, reports} = req.body as {
        provider: 'supabase' | 'firebase' | 'rest';
        url: string;
        apiKey: string;
        sessionsTable?: string;
        reportsTable?: string;
        sessions: Array<Record<string, unknown>>;
        reports: Array<Record<string, unknown>>;
      };

      const base = normalizeUrl(url || '');
      if (!base) {
        return res.status(400).json({error: 'Endpoint / Project URL is required.'});
      }

      const safeSessions = Array.isArray(sessions) ? sessions : [];
      const safeReports = Array.isArray(reports) ? reports : [];

      if (provider === 'supabase') {
        const sTable = (sessionsTable || 'brainstrom_sessions').trim();
        const rTable = (reportsTable || 'brainstrom_reports').trim();
        const headers = {
          apikey: apiKey,
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        };

        if (safeSessions.length > 0) {
          const rows = safeSessions.map((s) => ({
            id: s.id,
            department_id: s.departmentId,
            status: s.status,
            updated_at: s.updatedAt,
            payload: s,
          }));
          const sRes = await performExternalRequest(
            `${base}/rest/v1/${encodeURIComponent(sTable)}`,
            {method: 'POST', headers, body: JSON.stringify(rows)},
          );
          if (!sRes.ok) {
            return res.status(400).json({
              error: `Supabase session push failed (HTTP ${sRes.status}): ${sRes.rawText.slice(0, 180)}`,
            });
          }
        }

        if (safeReports.length > 0) {
          const rows = safeReports.map((r) => ({
            id: r.id,
            created_at: r.createdAt,
            payload: r,
          }));
          const rRes = await performExternalRequest(
            `${base}/rest/v1/${encodeURIComponent(rTable)}`,
            {method: 'POST', headers, body: JSON.stringify(rows)},
          );
          if (!rRes.ok) {
            return res.status(400).json({
              error: `Supabase report push failed (HTTP ${rRes.status}): ${rRes.rawText.slice(0, 180)}`,
            });
          }
        }
      } else if (provider === 'firebase') {
        const sTable = (sessionsTable || 'brainstrom_sessions').trim();
        const rTable = (reportsTable || 'brainstrom_reports').trim();
        const isRtdb = base.includes('firebaseio.com') || base.includes('firebasedatabase.app');

        if (isRtdb) {
          const authQuery = apiKey ? `?auth=${encodeURIComponent(apiKey)}` : '';
          if (safeSessions.length > 0) {
            const keyed: Record<string, unknown> = {};
            for (const s of safeSessions) {
              keyed[String(s.id)] = s;
            }
            const sRes = await performExternalRequest(
              `${base}/${encodeURIComponent(sTable)}.json${authQuery}`,
              {
                method: 'PATCH',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(keyed),
              },
            );
            if (!sRes.ok) {
              return res.status(400).json({
                error: `Firebase RTDB session push failed (HTTP ${sRes.status}).`,
              });
            }
          }
          if (safeReports.length > 0) {
            const keyed: Record<string, unknown> = {};
            for (const r of safeReports) {
              keyed[String(r.id)] = r;
            }
            const rRes = await performExternalRequest(
              `${base}/${encodeURIComponent(rTable)}.json${authQuery}`,
              {
                method: 'PATCH',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(keyed),
              },
            );
            if (!rRes.ok) {
              return res.status(400).json({
                error: `Firebase RTDB report push failed (HTTP ${rRes.status}).`,
              });
            }
          }
        } else {
          const headers: Record<string, string> = {'Content-Type': 'application/json'};
          if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
          const resPush = await performExternalRequest(base, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              source: 'brain-strom',
              pushedAt: new Date().toISOString(),
              sessions: safeSessions,
              reports: safeReports,
            }),
          });
          if (!resPush.ok) {
            return res.status(400).json({
              error: `Firebase push failed (HTTP ${resPush.status}): ${resPush.rawText.slice(0, 180)}`,
            });
          }
        }
      } else {
        const headers: Record<string, string> = {'Content-Type': 'application/json'};
        if (apiKey) {
          headers.Authorization = `Bearer ${apiKey}`;
          headers['x-api-key'] = apiKey;
        }
        const resPush = await performExternalRequest(base, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            source: 'brain-strom',
            pushedAt: new Date().toISOString(),
            sessions: safeSessions,
            reports: safeReports,
          }),
        });
        if (!resPush.ok) {
          return res.status(400).json({
            error: `REST/Webhook push failed (HTTP ${resPush.status}): ${resPush.rawText.slice(0, 180)}`,
          });
        }
      }

      res.json({
        ok: true,
        pushedSessions: safeSessions.length,
        pushedReports: safeReports.length,
        pushedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Push sync failed.';
      res.status(500).json({error: message});
    }
  });

  // Serve Vite in development or static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (isProd && fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Brain Strom server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
