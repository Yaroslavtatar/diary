import React from 'react';
import {
  LayoutDashboard,
  CalendarDays,
  BarChart3,
  Award,
  PenSquare,
  Sliders,
  BookOpenCheck,
  GraduationCap,
  ShieldCheck,
  Table2,
  Wallet,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react';
import { DiaryProvider, useDiary } from './context/DiaryContext';
import { ActiveTab, Quarter } from './types/diary';
import { StudentOverview } from './components/StudentOverview';
import { JournalGrid } from './components/JournalGrid';
import { StudentSchedule } from './components/StudentSchedule';
import { StudentGrades } from './components/StudentGrades';
import { StudentBalance } from './components/StudentBalance';
import { StudentReportCard } from './components/StudentReportCard';
import { AdminGrades } from './components/AdminGrades';
import { AdminSchedule } from './components/AdminSchedule';
import { AdminSettings } from './components/AdminSettings';

const STUDENT_NAV: { id: ActiveTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Сегодня и обзор', shortLabel: 'Обзор', icon: LayoutDashboard },
  { id: 'journal', label: 'Журнал (таблица)', shortLabel: 'Журнал', icon: Table2 },
  { id: 'schedule', label: 'Расписание недели', shortLabel: 'Расписание', icon: CalendarDays },
  { id: 'grades', label: 'Оценки и прогноз', shortLabel: 'Оценки', icon: BarChart3 },
  { id: 'balance', label: 'Баланс', shortLabel: 'Баланс', icon: Wallet },
  { id: 'report', label: 'Годовой табель', shortLabel: 'Табель', icon: Award },
];

const ADMIN_NAV: { id: ActiveTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'admin-grades', label: 'Оценки и ДЗ', shortLabel: 'Оценки и ДЗ', icon: PenSquare },
  { id: 'admin-schedule', label: 'Конструктор уроков', shortLabel: 'Уроки', icon: BookOpenCheck },
  { id: 'admin-settings', label: 'Предметы и настройки', shortLabel: 'Настройки', icon: Sliders },
];

const DiaryShell: React.FC = () => {
  const {
    state,
    mode,
    activeTab,
    selectedQuarter,
    isFullscreen,
    toasts,
    setMode,
    setActiveTab,
    setSelectedQuarter,
    toggleFullscreen,
    dismissToast,
  } = useDiary();

  const navItems = mode === 'student' ? STUDENT_NAV : ADMIN_NAV;

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar (hidden when fullscreen mode is active) */}
      {!isFullscreen && (
        <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-800/80 bg-[#0E1420]">
          <div className="flex items-center px-6 h-16 border-b border-slate-800/80">
            <span className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap">
              Академик
            </span>
          </div>

          <div className="p-4 flex-1 flex flex-col justify-between gap-6 overflow-y-auto">
            <div className="space-y-6">
              {/* Role Mode Switcher (Passwordless) */}
              <div>
                <div className="px-2 mb-2 text-[11px] font-medium text-slate-500">
                  Режим работы
                </div>
                <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-[#0B0F17] p-1">
                  <button
                    type="button"
                    onClick={() => setMode('student')}
                    className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      mode === 'student'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <GraduationCap className="h-3.5 w-3.5" />
                    Ученик
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('admin')}
                    className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      mode === 'admin'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Админка
                  </button>
                </div>
              </div>

              {/* Section Navigation */}
              <nav className="space-y-1" aria-label="Разделы дневника">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-slate-800/90 text-white'
                          : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? 'text-indigo-400' : 'text-slate-500'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Student Profile Footer */}
            <div className="rounded-lg border border-slate-800/80 bg-[#0B0F17] p-3.5">
              <div className="text-sm font-medium text-slate-200 truncate">
                {state.settings.studentName || 'Мой дневник'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 truncate">
                {state.settings.schoolClass || 'Школа'} · {state.subjects.length} предм.
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 pb-16 lg:pb-0 ${
          isFullscreen ? 'lg:pl-0' : 'lg:pl-64'
        }`}
      >
        {/* Top Workspace Bar */}
        <header
          className={`sticky top-0 z-30 border-b border-slate-800/80 bg-[#0B0F17]/95 backdrop-blur-md flex items-center justify-between gap-3 ${
            isFullscreen ? 'h-13 px-3 sm:px-4' : 'h-16 px-4 sm:px-6 lg:px-8'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0 overflow-x-auto no-scrollbar">
            <span
              className={`${
                isFullscreen ? 'inline-block' : 'lg:hidden'
              } font-display text-base sm:text-lg font-bold text-white whitespace-nowrap shrink-0`}
            >
              Академик
            </span>

            {isFullscreen ? (
              <div className="hidden lg:flex items-center gap-2 min-w-0">
                <div className="flex items-center gap-0.5 rounded-lg border border-slate-800 bg-[#111827] p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMode('student')}
                    className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      mode === 'student'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Ученик
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('admin')}
                    className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      mode === 'admin'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Админка
                  </button>
                </div>

                <nav className="flex items-center gap-1" aria-label="Верхнее меню">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                        }`}
                      >
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isActive ? 'text-indigo-400' : 'text-slate-500'
                          }`}
                        />
                        {item.shortLabel}
                      </button>
                    );
                  })}
                </nav>
              </div>
            ) : (
              <span className="hidden lg:inline text-sm text-slate-400 truncate">
                {mode === 'student' ? 'Панель ученика' : 'Панель администратора'}
                <span className="mx-2 text-slate-600">/</span>
                <span className="font-medium text-slate-100">
                  {navItems.find((n) => n.id === activeTab)?.label}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Unified Quarter Selector */}
            {activeTab !== 'report' &&
              activeTab !== 'admin-schedule' &&
              activeTab !== 'admin-settings' && (
                <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#111827] p-1">
                  {([1, 2, 3, 4] as Quarter[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setSelectedQuarter(q)}
                      className={`rounded-md px-2 sm:px-2.5 py-1 text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 ${
                        selectedQuarter === q
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {q} ч
                    </button>
                  ))}
                </div>
              )}

            {/* Full-screen / Wide Workspace Toggle */}
            <button
              type="button"
              onClick={toggleFullscreen}
              title={
                isFullscreen
                  ? 'Вернуть боковую панель и стандартную ширину'
                  : 'Развернуть меню и таблицу на весь экран'
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                isFullscreen
                  ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25'
                  : 'border-slate-700 bg-[#111827] text-slate-200 hover:bg-slate-800'
              }`}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5 text-indigo-300" />
                  <span className="hidden sm:inline">Обычный вид</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5 text-indigo-400" />
                  <span className="hidden sm:inline">На весь экран</span>
                </>
              )}
            </button>

            {/* Mobile Quick Mode Toggle */}
            <button
              type="button"
              onClick={() => setMode(mode === 'student' ? 'admin' : 'student')}
              className="lg:hidden rounded-lg border border-slate-700 bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-slate-100 whitespace-nowrap shrink-0"
            >
              {mode === 'student' ? 'Админка' : 'Ученик'}
            </button>
          </div>
        </header>

        {/* Active Page Viewport */}
        <main
          className={`flex-1 w-full mx-auto ${
            isFullscreen ? 'max-w-none p-2 sm:p-3 lg:p-4' : 'max-w-[1280px] p-4 sm:p-6 lg:p-8'
          }`}
        >
          {activeTab === 'overview' && <StudentOverview />}
          {activeTab === 'journal' && <JournalGrid editable={false} />}
          {activeTab === 'schedule' && <StudentSchedule />}
          {activeTab === 'grades' && <StudentGrades />}
          {activeTab === 'balance' && <StudentBalance />}
          {activeTab === 'report' && <StudentReportCard />}
          {activeTab === 'admin-grades' && <AdminGrades />}
          {activeTab === 'admin-schedule' && <AdminSchedule />}
          {activeTab === 'admin-settings' && <AdminSettings />}
        </main>
      </div>

      {/* Mobile Bottom Navigation (Compact <= 15% height) */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-[#0E1420]/95 backdrop-blur-md flex items-center justify-around px-1 py-1.5"
        aria-label="Мобильная навигация"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center gap-0.5 rounded-lg px-1.5 py-1 text-[10px] font-medium transition-colors ${
                isActive ? 'text-indigo-400' : 'text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-[58px]">{item.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="fixed bottom-16 lg:bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-700 bg-[#111827] px-4 py-2.5 text-xs font-medium text-slate-100 shadow-lg"
            >
              <span>{t.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-slate-400 hover:text-white"
                aria-label="Закрыть уведомление"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <DiaryProvider>
      <DiaryShell />
    </DiaryProvider>
  );
}
