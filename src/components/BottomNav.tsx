import {Archive, BarChart3, Compass, Layers} from 'lucide-react';
import {ActiveTab} from '../types/brainstrom';

interface BottomNavProps {
  activeTab: ActiveTab;
  onChangeTab: (tab: ActiveTab) => void;
  draftCount: number;
  archiveCount: number;
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: typeof Compass;
}> = [
  {id: 'investigate', label: 'Investigate', icon: Compass},
  {id: 'archive', label: 'Archive', icon: Archive},
  {id: 'departments', label: 'Departments', icon: Layers},
  {id: 'reports', label: 'Reports', icon: BarChart3},
];

export default function BottomNav({
  activeTab,
  onChangeTab,
  draftCount,
  archiveCount,
}: BottomNavProps) {
  return (
    <>
      {/* Desktop Left Navigation Rail */}
      <aside className="no-print hidden md:flex md:w-60 md:shrink-0 md:flex-col md:border-r md:border-slate-200 md:bg-white">
        <div className="px-5 pt-6 pb-4">
          <p className="text-xs font-medium text-slate-400">Workspace</p>
        </div>
        <nav aria-label="Primary navigation" className="flex-1 space-y-1 px-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      isActive ? 'text-blue-600' : 'text-slate-400'
                    }`}
                    strokeWidth={isActive ? 2.25 : 1.75}
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === 'archive' && archiveCount > 0 && (
                  <span className="font-mono text-xs tabular-nums text-slate-400">
                    {archiveCount}
                  </span>
                )}
                {item.id === 'investigate' && draftCount > 0 && (
                  <span className="font-mono text-xs tabular-nums text-amber-700">
                    {draftCount} draft
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="border-t border-slate-100 p-4 text-xs text-slate-500">
          Adaptive WoW Factor Engine
        </div>
      </aside>

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav
        aria-label="Bottom navigation"
        className="no-print fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe md:hidden"
      >
        <div className="grid h-[60px] grid-cols-4 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-1 px-1 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-600 ${
                  isActive ? 'text-blue-600' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon
                  className="h-[20px] w-[20px] shrink-0"
                  strokeWidth={isActive ? 2.25 : 1.75}
                />
                <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
