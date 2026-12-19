import {ArrowUpRight, Pencil, Plus, Trash2, X} from 'lucide-react';
import {useState} from 'react';
import {COLOR_TOKENS} from '../data/defaults';
import {
  Department,
  DepartmentColor,
  DepartmentMode,
  InvestigationSession,
} from '../types/brainstrom';

interface DepartmentsTabProps {
  departments: Department[];
  sessions: InvestigationSession[];
  onCreateDepartment: (dept: Omit<Department, 'id' | 'createdAt'>) => void;
  onUpdateDepartment: (dept: Department) => void;
  onDeleteDepartment: (id: string) => void;
  onQuickLaunch: (deptId: string) => void;
}

const COLOR_OPTIONS: DepartmentColor[] = [
  'crimson',
  'cobalt',
  'amber',
  'emerald',
  'slate',
  'teal',
];

export default function DepartmentsTab({
  departments,
  sessions,
  onCreateDepartment,
  onUpdateDepartment,
  onDeleteDepartment,
  onQuickLaunch,
}: DepartmentsTabProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [confirmDeleteDept, setConfirmDeleteDept] = useState<Department | null>(null);

  const [name, setName] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [modeType, setModeType] = useState<DepartmentMode>('problem');
  const [facilitationGoal, setFacilitationGoal] = useState('');
  const [color, setColor] = useState<DepartmentColor>('cobalt');

  const openCreateModal = () => {
    setEditingDept(null);
    setName('');
    setSubtitle('');
    setModeType('problem');
    setFacilitationGoal('');
    setColor('cobalt');
    setIsModalOpen(true);
  };

  const openEditModal = (dept: Department) => {
    setEditingDept(dept);
    setName(dept.name);
    setSubtitle(dept.subtitle);
    setModeType(dept.modeType);
    setFacilitationGoal(dept.facilitationGoal);
    setColor(dept.color);
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !facilitationGoal.trim()) return;

    if (editingDept) {
      onUpdateDepartment({
        ...editingDept,
        name: name.trim(),
        subtitle: subtitle.trim(),
        modeType,
        facilitationGoal: facilitationGoal.trim(),
        color,
      });
    } else {
      onCreateDepartment({
        name: name.trim(),
        subtitle: subtitle.trim(),
        modeType,
        facilitationGoal: facilitationGoal.trim(),
        color,
      });
    }
    setIsModalOpen(false);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Departments &amp; Facilitation Tracks
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure custom tracks, AI questioning rules, and mode types for your organization.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>New Department</span>
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {departments.map((dept) => {
          const token = COLOR_TOKENS[dept.color] || COLOR_TOKENS.cobalt;
          const deptSessionCount = sessions.filter((s) => s.departmentId === dept.id).length;

          return (
            <article
              key={dept.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className={`h-3 w-3 shrink-0 rounded-sm ${token.dot}`}
                      />
                      <h2 className="truncate text-base font-semibold text-slate-900">
                        {dept.name}
                      </h2>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className={`font-medium ${token.text}`}>
                        {dept.modeType === 'problem'
                          ? 'Problem Investigation'
                          : 'Solution Workshop'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {deptSessionCount} {deptSessionCount === 1 ? 'session' : 'sessions'}
                      </span>
                      {dept.isDefault && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Default Track</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {dept.subtitle && (
                  <p className="mt-3 text-sm font-medium text-slate-700">{dept.subtitle}</p>
                )}
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {dept.facilitationGoal}
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                <button
                  type="button"
                  onClick={() => onQuickLaunch(dept.id)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <span>Start Session</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditModal(dept)}
                    aria-label={`Edit ${dept.name}`}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5 sm:mr-1.5" />
                    <span className="hidden sm:inline">Edit</span>
                  </button>
                  <button
                    type="button"
                    disabled={departments.length <= 1}
                    onClick={() => setConfirmDeleteDept(dept)}
                    aria-label={`Delete ${dept.name}`}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-red-600 transition-colors hover:border-red-200 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5 sm:mr-1.5" />
                    <span className="hidden sm:inline">Delete</span>
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dept-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 sm:max-w-lg sm:rounded-2xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <h2 id="dept-modal-title" className="text-lg font-bold text-slate-900">
                {editingDept ? 'Edit Department' : 'Create Department / Track'}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Close modal"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label htmlFor="dept-name" className="block text-xs font-semibold text-slate-600">
                  Department Name
                </label>
                <input
                  id="dept-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Supply Chain Logistics or FinOps Architecture"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="dept-sub" className="block text-xs font-semibold text-slate-600">
                  Short Description
                </label>
                <input
                  id="dept-sub"
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="One-line focus summary"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-600">Mode Type</span>
                <div className="mt-1.5 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setModeType('problem')}
                    className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                      modeType === 'problem'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Problem Investigation
                  </button>
                  <button
                    type="button"
                    onClick={() => setModeType('solution')}
                    className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                      modeType === 'solution'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Solution Workshop
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="dept-goal" className="block text-xs font-semibold text-slate-600">
                  Facilitation Goal &amp; Prompt Rules
                </label>
                <textarea
                  id="dept-goal"
                  rows={3}
                  required
                  value={facilitationGoal}
                  onChange={(e) => setFacilitationGoal(e.target.value)}
                  placeholder="Describe what the AI facilitator should probe for and what constitutes a WoW breakthrough in this domain..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-600">Color Badge</span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {COLOR_OPTIONS.map((c) => {
                    const token = COLOR_TOKENS[c];
                    const selected = color === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setColor(c)}
                        className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                          selected
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className={`h-2.5 w-2.5 rounded-sm ${token.dot}`} />
                        <span>{token.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  {editingDept ? 'Save Changes' : 'Create Department'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {confirmDeleteDept && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dept-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6">
            <h2 id="delete-dept-title" className="text-lg font-bold text-slate-900">
              Delete Department?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Are you sure you want to delete <strong>{confirmDeleteDept.name}</strong>? Existing archived sessions under this track will remain in your Archive.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteDept(null)}
                className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteDepartment(confirmDeleteDept.id);
                  setConfirmDeleteDept(null);
                }}
                className="min-h-[44px] rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
              >
                Delete Track
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
