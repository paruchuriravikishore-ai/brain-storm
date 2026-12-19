import {Check, Copy, Cpu, Lightbulb, ShieldAlert} from 'lucide-react';
import {useState} from 'react';
import {BreakthroughSummary} from '../types/brainstrom';

interface BreakthroughCardProps {
  summary: BreakthroughSummary;
  questionCount: number;
  departmentName: string;
  onToggleActionItem: (actionId: string) => void;
}

export default function BreakthroughCard({
  summary,
  questionCount,
  departmentName,
  onToggleActionItem,
}: BreakthroughCardProps) {
  const [copied, setCopied] = useState(false);

  const completedCount = summary.actionItems.filter((a) => a.completed).length;
  const totalCount = summary.actionItems.length;
  const isProblem = summary.modeType === 'problem';

  const handleCopySummary = async () => {
    const lines = [
      `# ${summary.title}`,
      `Department: ${departmentName} · ${isProblem ? 'Root Cause Analysis' : 'Solution Workshop'} · ${questionCount} questions to WoW Factor`,
      '',
      `## ${isProblem ? 'Core Root Cause' : 'Core Business Requirement'}`,
      summary.coreStatement,
      '',
      `## WoW Insight`,
      summary.wowInsight,
    ];

    if (!isProblem && summary.recommendedArchitecture) {
      lines.push('', '## Recommended Technical Architecture', summary.recommendedArchitecture);
    }
    if (!isProblem && summary.techStack?.length) {
      lines.push('', '## Recommended Tech Stack', ...summary.techStack.map((t) => `- ${t}`));
    }
    lines.push(
      '',
      `## ${isProblem ? 'Corrective & Preventive Actions (CAPA)' : 'Phased Implementation Next Steps'}`,
      ...summary.actionItems.map(
        (a) => `- [${a.completed ? 'x' : ' '}] (${a.phaseOrType || 'Action'}) ${a.text}`,
      ),
    );

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  return (
    <section
      aria-label="Breakthrough Summary"
      className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-emerald-700">WoW Factor Reached</span>
            <span aria-hidden="true">·</span>
            <span>{departmentName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{questionCount} questions</span>
          </div>
          <h3 className="mt-1.5 text-lg font-semibold leading-snug text-slate-900 sm:text-xl">
            {summary.title}
          </h3>
        </div>
        <button
          type="button"
          onClick={handleCopySummary}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
          <span>{copied ? 'Copied' : 'Copy Brief'}</span>
        </button>
      </div>

      <div className="mt-5 space-y-5">
        {/* Core Root Cause or Core Business Requirement */}
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            {isProblem ? (
              <ShieldAlert className="h-4 w-4 text-red-600" />
            ) : (
              <Cpu className="h-4 w-4 text-blue-600" />
            )}
            <span>{isProblem ? 'Core Root Cause' : 'Core Business Requirement'}</span>
          </div>
          <p className="mt-1.5 text-[15px] leading-relaxed text-slate-900">
            {summary.coreStatement}
          </p>
        </div>

        {/* WoW Insight */}
        <div className="border-t border-slate-100 pt-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Lightbulb className="h-4 w-4 text-amber-600" />
            <span>The WoW Insight</span>
          </div>
          <p className="mt-1.5 text-[15px] leading-relaxed text-slate-700">
            {summary.wowInsight}
          </p>
        </div>

        {/* Technical Solution Architecture & Stack (Solution Workshop mode) */}
        {!isProblem && summary.recommendedArchitecture && (
          <div className="border-t border-slate-100 pt-4">
            <h4 className="text-xs font-semibold text-slate-500">
              Recommended Technical Solution Architecture
            </h4>
            <p className="mt-1.5 text-[15px] leading-relaxed text-slate-800">
              {summary.recommendedArchitecture}
            </p>
            {summary.techStack && summary.techStack.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-medium text-slate-500">
                  Key Components &amp; Recommended Stack
                </p>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                  {summary.techStack.map((item, idx) => (
                    <li
                      key={`${item}-${idx}`}
                      className="rounded-xl bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200/70"
                    >
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Action Items with Checkboxes */}
        <div className="border-t border-slate-100 pt-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-slate-500">
              {isProblem
                ? 'Corrective & Preventive Actions (CAPA)'
                : 'Phased Implementation Next Steps'}
            </h4>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {completedCount}/{totalCount} complete
            </span>
          </div>
          <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/60">
            {summary.actionItems.map((item) => (
              <label
                key={item.id}
                className="flex min-h-[48px] cursor-pointer items-start gap-3 px-3.5 py-3 transition-colors hover:bg-white"
              >
                <input
                  type="checkbox"
                  checked={item.completed}
                  onChange={() => onToggleActionItem(item.id)}
                  className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <div className="min-w-0 flex-1">
                  {item.phaseOrType && (
                    <span className="block text-[11px] font-medium text-slate-500">
                      {item.phaseOrType}
                    </span>
                  )}
                  <span
                    className={`mt-0.5 block text-sm leading-snug ${
                      item.completed ? 'text-slate-400 line-through' : 'text-slate-800'
                    }`}
                  >
                    {item.text}
                  </span>
                </div>
              </label>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
