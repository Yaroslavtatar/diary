import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarPlus,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  Home,
  Maximize2,
  Minimize2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useDiary } from '../context/DiaryContext';
import { AttendanceMark, GradeEntry, GradeValue, Subject } from '../types/diary';
import {
  buildQuarterSchoolDates,
  calculateSubjectStats,
  formatShortDate,
  getTodayIsoDate,
  getWeekdayShort,
  isGradeInBalance,
  isSubjectExcludedFromBalance,
  resolveExcludeFromBalance,
} from '../utils/gradeMath';
import { BalanceSwitch } from './BalanceSwitch';
import { getGradeSurfaceClass, getGradeTextClass } from './GradeBadge';
import { WhatIfModal } from './WhatIfModal';

interface JournalGridProps {
  editable: boolean;
}

interface ActiveCell {
  subjectId: string;
  date: string;
}

function parseCellInput(raw: string): {
  gradeValues: GradeValue[];
  attendanceMark: AttendanceMark | null;
} {
  const normalized = raw.trim().toUpperCase();
  if (!normalized) {
    return { gradeValues: [], attendanceMark: null };
  }

  const gradeValues: GradeValue[] = [];
  let attendanceMark: AttendanceMark | null = null;

  // Support either space/comma/slash-separated tokens OR continuous digits like "54"
  const tokens = normalized.split(/[\s,;/]+/).filter(Boolean);
  for (const token of tokens) {
    if (token === 'Н' || token === 'N' || token === 'H') {
      attendanceMark = 'Н';
    } else if (token === 'У' || token === 'U') {
      attendanceMark = 'У';
    } else if (token === 'Б' || token === 'B') {
      attendanceMark = 'Б';
    } else if (/^[2-5]+$/.test(token)) {
      for (const ch of token) {
        gradeValues.push(Number(ch) as GradeValue);
      }
    }
  }

  return { gradeValues, attendanceMark };
}

export const JournalGrid: React.FC<JournalGridProps> = ({ editable }) => {
  const {
    state,
    selectedQuarter,
    isFullscreen,
    setFullscreen,
    toggleFullscreen,
    addGrade,
    updateGrade,
    deleteGrade,
    setAttendance,
    commitCellInput,
    setFinalGrade,
    autoFillQuarterFinalGrades,
    addHomework,
    setMode,
    setActiveTab,
  } = useDiary();

  const [onlySummary, setOnlySummary] = useState(false);
  const [fitToScreen, setFitToScreen] = useState(false);
  const [balanceOverride, setBalanceOverride] = useState<'auto' | 'include' | 'exclude'>('auto');
  const [extraDates, setExtraDates] = useState<string[]>([]);
  const [newDateInput, setNewDateInput] = useState<string>(getTodayIsoDate());
  const [showAddDate, setShowAddDate] = useState(false);
  const [activeCell, setActiveCell] = useState<ActiveCell | null>(null);
  const [editingCell, setEditingCell] = useState<ActiveCell | null>(null);
  const [cellDraft, setCellDraft] = useState<string>('');
  const [modalSubject, setModalSubject] = useState<Subject | null>(null);
  const [modalInitialTab, setModalInitialTab] = useState<'days' | 'whatif'>('days');

  const openSubjectModal = (subj: Subject, tab: 'days' | 'whatif' = 'days') => {
    setModalInitialTab(tab);
    setModalSubject(subj);
  };

  // Active work type for keyboard typing and cell inspector
  const [cellWorkTypeId, setCellWorkTypeId] = useState<string>(
    state.settings.workTypes[state.settings.workTypes.length - 1]?.id ||
      state.settings.workTypes[0]?.id ||
      'homework'
  );
  const [cellComment, setCellComment] = useState<string>('');
  const [cellHomework, setCellHomework] = useState<string>('');
  const [cellCountInBalance, setCellCountInBalance] = useState<boolean>(true);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const todayColRef = useRef<HTMLTableCellElement | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);

  // Automatically fill all school days for the selected quarter, plus any dates with entries
  const dateColumns = useMemo(() => {
    const qCfg = state.settings.quarters[selectedQuarter];
    const set = new Set<string>(
      buildQuarterSchoolDates(selectedQuarter, qCfg, state.schedule)
    );
    for (const g of state.grades) {
      if (g.quarter === selectedQuarter) set.add(g.date);
    }
    for (const a of state.attendance) {
      if (a.quarter === selectedQuarter) set.add(a.date);
    }
    for (const h of state.homework) {
      if (h.quarter === selectedQuarter) set.add(h.dueDate);
    }
    for (const d of extraDates) {
      if (
        !qCfg ||
        (d >= qCfg.startDate && d <= qCfg.endDate) ||
        selectedQuarter === state.settings.activeQuarter
      ) {
        set.add(d);
      }
    }
    if (selectedQuarter === state.settings.activeQuarter) {
      set.add(getTodayIsoDate());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [
    state.grades,
    state.attendance,
    state.homework,
    state.schedule,
    state.settings,
    selectedQuarter,
    extraDates,
  ]);

  // Reset active/editing cell and scroll to today (or start) when switching quarters
  useEffect(() => {
    setEditingCell(null);
    setActiveCell(null);
    const container = scrollContainerRef.current;
    if (!container) return;
    if (todayColRef.current) {
      const targetLeft = Math.max(
        0,
        todayColRef.current.offsetLeft -
          container.clientWidth / 2 +
          todayColRef.current.offsetWidth / 2
      );
      container.scrollTo({ left: targetLeft, behavior: 'auto' });
    } else {
      container.scrollTo({ left: 0, behavior: 'auto' });
    }
  }, [selectedQuarter]);

  useEffect(() => {
    if (editingCell && inlineInputRef.current) {
      inlineInputRef.current.focus();
      inlineInputRef.current.select();
    }
  }, [editingCell]);

  const getCellDisplayText = (subjectId: string, date: string) => {
    const grades = state.grades
      .filter(
        (g) => g.subjectId === subjectId && g.date === date && g.quarter === selectedQuarter
      )
      .map((g) => String(g.value));
    const att = state.attendance.find(
      (a) => a.subjectId === subjectId && a.date === date && a.quarter === selectedQuarter
    );
    return [...grades, ...(att ? [att.mark] : [])].join(' ');
  };

  const resolveCellBalanceDefault = (subj: Subject | undefined) => {
    if (balanceOverride === 'include') return true;
    if (balanceOverride === 'exclude') return false;
    return !isSubjectExcludedFromBalance(subj);
  };

  const handleChangeBalanceOverride = (next: 'auto' | 'include' | 'exclude') => {
    setBalanceOverride(next);
    if (activeCell) {
      const subj = state.subjects.find((s) => s.id === activeCell.subjectId);
      if (next === 'include') setCellCountInBalance(true);
      else if (next === 'exclude') setCellCountInBalance(false);
      else setCellCountInBalance(!isSubjectExcludedFromBalance(subj));
    }
  };

  const startEditingCell = (subjectId: string, date: string) => {
    setActiveCell({ subjectId, date });
    const subj = state.subjects.find((s) => s.id === subjectId);
    setCellCountInBalance(resolveCellBalanceDefault(subj));
    if (!editable) return;
    setEditingCell({ subjectId, date });
    setCellDraft(getCellDisplayText(subjectId, date));
  };

  const saveEditingCell = (cell: ActiveCell, draft: string) => {
    const { gradeValues, attendanceMark } = parseCellInput(draft);
    const subj = state.subjects.find((s) => s.id === cell.subjectId);
    const isSameCell =
      activeCell?.subjectId === cell.subjectId && activeCell?.date === cell.date;
    const desiredInBalance = isSameCell
      ? cellCountInBalance
      : resolveCellBalanceDefault(subj);
    const defaultExcludeFromBalance = resolveExcludeFromBalance(desiredInBalance, subj);

    commitCellInput({
      subjectId: cell.subjectId,
      date: cell.date,
      quarter: selectedQuarter,
      gradeValues,
      attendanceMark,
      defaultWorkTypeId: cellWorkTypeId,
      defaultWeight: 2,
      defaultExcludeFromBalance,
    });
  };

  const moveFocus = (rowDelta: number, colDelta: number) => {
    if (!editingCell) return;
    const rowIdx = state.subjects.findIndex((s) => s.id === editingCell.subjectId);
    const colIdx = dateColumns.indexOf(editingCell.date);
    if (rowIdx === -1 || colIdx === -1) return;

    const nextRow = Math.max(0, Math.min(state.subjects.length - 1, rowIdx + rowDelta));
    const nextCol = Math.max(0, Math.min(dateColumns.length - 1, colIdx + colDelta));

    if (nextRow === rowIdx && nextCol === colIdx) {
      setEditingCell(null);
      return;
    }

    const nextSubject = state.subjects[nextRow];
    const nextSubjectId = nextSubject.id;
    const nextDate = dateColumns[nextCol];
    setActiveCell({ subjectId: nextSubjectId, date: nextDate });
    setCellCountInBalance(resolveCellBalanceDefault(nextSubject));
    setEditingCell({ subjectId: nextSubjectId, date: nextDate });
    setCellDraft(getCellDisplayText(nextSubjectId, nextDate));

    const container = scrollContainerRef.current;
    const targetCol = container?.querySelector<HTMLElement>(`[data-date-col="${nextDate}"]`);
    if (container && targetCol && !fitToScreen) {
      const left = targetCol.offsetLeft;
      const right = left + targetCol.offsetWidth;
      if (left < container.scrollLeft) {
        container.scrollTo({ left, behavior: 'smooth' });
      } else if (right > container.scrollLeft + container.clientWidth) {
        container.scrollTo({ left: right - container.clientWidth, behavior: 'smooth' });
      }
    }
  };

  const handleCellKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!editingCell) return;

    if (e.key === 'Enter') {
      e.preventDefault();
      saveEditingCell(editingCell, cellDraft);
      moveFocus(1, 0);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      saveEditingCell(editingCell, cellDraft);
      moveFocus(0, e.shiftKey ? -1 : 1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      saveEditingCell(editingCell, cellDraft);
      moveFocus(1, 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      saveEditingCell(editingCell, cellDraft);
      moveFocus(-1, 0);
    } else if (
      e.key === 'ArrowLeft' &&
      e.currentTarget.selectionStart === 0 &&
      e.currentTarget.selectionEnd === 0
    ) {
      e.preventDefault();
      saveEditingCell(editingCell, cellDraft);
      moveFocus(0, -1);
    } else if (
      e.key === 'ArrowRight' &&
      e.currentTarget.selectionStart === cellDraft.length &&
      e.currentTarget.selectionEnd === cellDraft.length
    ) {
      e.preventDefault();
      saveEditingCell(editingCell, cellDraft);
      moveFocus(0, 1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditingCell(null);
    }
  };

  const scrollGrid = (dir: 'left' | 'right' | 'today') => {
    const container = scrollContainerRef.current;
    if (!container) return;
    if (dir === 'today' && todayColRef.current) {
      container.scrollTo({
        left: Math.max(
          0,
          todayColRef.current.offsetLeft -
            container.clientWidth / 2 +
            todayColRef.current.offsetWidth / 2
        ),
        behavior: 'smooth',
      });
      return;
    }
    container.scrollBy({
      left: dir === 'left' ? -300 : 300,
      behavior: 'smooth',
    });
  };

  const handleAddDateColumn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDateInput) return;
    setExtraDates((prev) => (prev.includes(newDateInput) ? prev : [...prev, newDateInput]));
    setShowAddDate(false);
  };

  const handleSelectCellWorkType = (id: string) => {
    setCellWorkTypeId(id);
  };

  const handleQuickAddGrade = (val: GradeValue) => {
    if (!activeCell) return;
    const subj = state.subjects.find((s) => s.id === activeCell.subjectId);
    const subjectDefaultCount = !isSubjectExcludedFromBalance(subj);
    addGrade({
      subjectId: activeCell.subjectId,
      value: val,
      workTypeId: cellWorkTypeId,
      weight: 2,
      quarter: selectedQuarter,
      date: activeCell.date,
      comment: cellComment.trim() || undefined,
      excludeFromBalance:
        cellCountInBalance === subjectDefaultCount ? undefined : !cellCountInBalance,
    });
    setCellComment('');
  };

  const handleQuickAddHomework = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCell || !cellHomework.trim()) return;
    addHomework({
      subjectId: activeCell.subjectId,
      text: cellHomework.trim(),
      dueDate: activeCell.date,
      quarter: selectedQuarter,
      done: false,
    });
    setCellHomework('');
  };

  const handleExportCsv = () => {
    const header = [
      'Предмет',
      ...dateColumns.map(formatShortDate),
      'У',
      'Н',
      'Б',
      'Средневзвешенная',
      'Итог',
    ];
    const rows = state.subjects.map((subj) => {
      const subGrades = state.grades.filter(
        (g) => g.subjectId === subj.id && g.quarter === selectedQuarter
      );
      const subAtt = state.attendance.filter(
        (a) => a.subjectId === subj.id && a.quarter === selectedQuarter
      );
      const stats = calculateSubjectStats(subGrades, state.settings);
      const uCount = subAtt.filter((a) => a.mark === 'У').length;
      const nCount = subAtt.filter((a) => a.mark === 'Н').length;
      const bCount = subAtt.filter((a) => a.mark === 'Б').length;
      const finalMark = state.finalGrades[`${subj.id}-${selectedQuarter}`];

      const cells = dateColumns.map((d) => {
        const gMarks = subGrades.filter((g) => g.date === d).map((g) => String(g.value));
        const aMarks = subAtt.filter((a) => a.date === d).map((a) => a.mark);
        return [...gMarks, ...aMarks].join('/');
      });

      return [
        subj.name,
        ...cells,
        String(uCount),
        String(nCount),
        String(bCount),
        stats.average !== null ? stats.average.toFixed(2) : '',
        finalMark !== undefined
          ? String(finalMark)
          : stats.projectedGrade
            ? `${stats.projectedGrade}*`
            : '',
      ];
    });

    const csv = [header, ...rows]
      .map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(';'))
      .join('\n');

    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `journal-q${selectedQuarter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeCellSubject = activeCell
    ? state.subjects.find((s) => s.id === activeCell.subjectId) || null
    : null;

  const activeCellGrades: GradeEntry[] = activeCell
    ? state.grades.filter(
        (g) =>
          g.subjectId === activeCell.subjectId &&
          g.date === activeCell.date &&
          g.quarter === selectedQuarter
      )
    : [];

  const activeCellAttendance = activeCell
    ? state.attendance.find(
        (a) =>
          a.subjectId === activeCell.subjectId &&
          a.date === activeCell.date &&
          a.quarter === selectedQuarter
      )
    : undefined;

  const activeCellHomework = activeCell
    ? state.homework.filter(
        (h) =>
          h.subjectId === activeCell.subjectId &&
          h.dueDate === activeCell.date &&
          h.quarter === selectedQuarter
      )
    : [];

  if (state.subjects.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-8 text-center max-w-lg mx-auto mt-6">
        <h2 className="text-lg font-semibold text-slate-100">В журнале пока нет предметов</h2>
        <p className="mt-2 text-sm text-slate-400">
          Добавь предметы во вкладке настроек, чтобы открыть табличный журнал.
        </p>
        <button
          type="button"
          onClick={() => {
            setMode('admin');
            setActiveTab('admin-settings');
          }}
          className="mt-5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 transition-colors"
        >
          Настроить предметы
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Top Journal Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-800 bg-[#111827] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm sm:text-base font-semibold text-indigo-300 whitespace-nowrap">
            Журнал · {state.settings.quarters[selectedQuarter].label}
          </h2>

          {!onlySummary && !fitToScreen && (
            <div className="flex items-center gap-1 rounded-lg border border-slate-700/80 bg-[#0B0F17] p-0.5">
              <button
                type="button"
                onClick={() => scrollGrid('left')}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
                title="Прокрутить даты влево"
                aria-label="Прокрутить даты влево"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              {dateColumns.includes(getTodayIsoDate()) && (
                <button
                  type="button"
                  onClick={() => scrollGrid('today')}
                  className="rounded px-2 py-0.5 text-[11px] font-medium text-indigo-300 hover:bg-indigo-500/15 transition-colors whitespace-nowrap"
                >
                  Сегодня
                </button>
              )}
              <button
                type="button"
                onClick={() => scrollGrid('right')}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
                title="Прокрутить даты вправо"
                aria-label="Прокрутить даты вправо"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {editable && !onlySummary && (
            <>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowAddDate((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-indigo-500 transition-colors whitespace-nowrap"
                >
                  <CalendarPlus className="h-3.5 w-3.5 text-indigo-400" />
                  Дата
                </button>

                {showAddDate && (
                  <form
                    onSubmit={handleAddDateColumn}
                    className="absolute left-0 top-full mt-2 z-40 flex items-center gap-2 rounded-lg border border-slate-700 bg-[#111827] p-2.5 shadow-xl"
                  >
                    <input
                      type="date"
                      value={newDateInput}
                      onChange={(e) => setNewDateInput(e.target.value)}
                      className="rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-100"
                    />
                    <button
                      type="submit"
                      className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500"
                    >
                      Ок
                    </button>
                  </form>
                )}
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-400 hidden sm:inline">Тип:</span>
                <select
                  value={cellWorkTypeId}
                  onChange={(e) => handleSelectCellWorkType(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-[#0B0F17] px-2 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                >
                  {state.settings.workTypes.map((wt) => (
                    <option key={wt.id} value={wt.id}>
                      {wt.shortLabel}
                    </option>
                  ))}
                </select>
              </div>

              {/* Persistent toolbar balance control (for keyboard & click entry) */}
              <div
                className="flex items-center gap-0.5 rounded-lg border border-slate-700 bg-[#0B0F17] p-0.5"
                title="Режим учёта в балансе при вводе оценок в таблицу"
              >
                {(
                  [
                    { id: 'auto', label: 'По предм.' },
                    { id: 'include', label: 'В баланс' },
                    { id: 'exclude', label: 'Не учитывать' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleChangeBalanceOverride(opt.id)}
                    className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      balanceOverride === opt.id
                        ? opt.id === 'exclude'
                          ? 'bg-amber-600/90 text-white'
                          : opt.id === 'include'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-700 text-slate-100'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!onlySummary && (
            <button
              type="button"
              onClick={() => {
                const nextFit = !fitToScreen;
                setFitToScreen(nextFit);
                if (nextFit && !isFullscreen) {
                  setFullscreen(true);
                }
              }}
              title="Уместить все дни четверти в одну ширину экрана без прокрутки"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                fitToScreen
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-700 bg-[#0B0F17] text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Columns3 className="h-3.5 w-3.5" />
              Вместить таблицу
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            title={
              isFullscreen
                ? 'Вернуть обычный вид с боковым меню'
                : 'Развернуть таблицу и меню на весь экран'
            }
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              isFullscreen
                ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-200'
                : 'border-slate-700 bg-[#0B0F17] text-slate-200 hover:bg-slate-800'
            }`}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            {isFullscreen ? 'Обычный вид' : 'Весь экран'}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-slate-400" />
            CSV
          </button>

          <button
            type="button"
            onClick={() => setOnlySummary((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              onlySummary
                ? 'border-indigo-500 bg-indigo-500/15 text-indigo-200'
                : 'border-slate-700 bg-[#0B0F17] text-slate-300 hover:bg-slate-800'
            }`}
          >
            <span
              className={`h-3.5 w-3.5 rounded-xs border flex items-center justify-center ${
                onlySummary
                  ? 'border-indigo-400 bg-indigo-500 text-white'
                  : 'border-slate-600'
              }`}
            >
              {onlySummary && '✓'}
            </span>
            Только итоги
          </button>
        </div>
      </div>

      {/* Keyboard Entry Hint for Admin */}
      {editable && !onlySummary && !fitToScreen && (
        <div className="text-xs text-slate-400 px-1">
          Кликни по любой ячейке и вводи оценки с клавиатуры: <span className="font-mono text-slate-200">5</span>,{' '}
          <span className="font-mono text-slate-200">4</span>, <span className="font-mono text-slate-200">3</span>,{' '}
          <span className="font-mono text-slate-200">2</span>,{' '}
          <span className="font-mono text-slate-200">н / у / б</span>. Переключатель{' '}
          <span className="text-amber-300">«Не учитывать»</span> сверху или в деталях ячейки убирает оценку из баланса.
        </div>
      )}

      {/* Interactive Matrix Journal Grid (3-pane layout so scrolled dates never overlap summary columns) */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden flex items-stretch">
        {/* LEFT PANE: Fixed Subjects Column */}
        <div
          className={`shrink-0 border-r border-slate-800 bg-[#111827] ${
            onlySummary
              ? 'flex-1 min-w-[160px]'
              : fitToScreen
                ? 'w-[100px] sm:w-[136px]'
                : 'w-[120px] sm:w-[180px]'
          }`}
        >
          <table className="w-full table-fixed border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0E1420] text-xs font-medium text-slate-300">
                <th className="p-0 align-middle">
                  <div
                    className={`${
                      fitToScreen ? 'h-[63px] px-2.5' : 'h-[71px] px-3 sm:px-4'
                    } flex flex-col justify-center`}
                  >
                    <div className="text-xs font-semibold text-slate-200 truncate">Предмет</div>
                    {!fitToScreen && (
                      <div className="text-[11px] font-normal text-slate-500 mt-0.5 truncate hidden sm:block">
                        {editable ? 'Ввод с клавиатуры' : 'Клик = прогноз'}
                      </div>
                    )}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-xs">
              {state.subjects.map((subj) => (
                <tr key={subj.id} className="hover:bg-slate-800/20">
                  <td className="p-0">
                    <div
                      className={`${
                        fitToScreen ? 'h-[34px] px-2' : 'h-[42px] px-3 sm:px-4'
                      } flex items-center`}
                    >
                      <button
                        type="button"
                        onClick={() => openSubjectModal(subj, 'days')}
                        className="flex items-center gap-1.5 min-w-0 text-left hover:text-indigo-300 transition-colors"
                        title={`${subj.name} — открыть все дни предмета`}
                      >
                        <span
                          className="h-2 w-2 rounded-xs shrink-0"
                          style={{ backgroundColor: subj.color }}
                        />
                        <span
                          className={`font-medium text-slate-100 truncate ${
                            fitToScreen ? 'text-[11px]' : 'text-xs'
                          }`}
                        >
                          {subj.name}
                        </span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* CENTER PANE: Date Columns (Scrollable or Fit-to-Screen) */}
        {!onlySummary && (
          <div
            ref={scrollContainerRef}
            className={`flex-1 min-w-0 bg-[#111827] ${
              fitToScreen ? 'overflow-x-hidden' : 'overflow-x-auto'
            }`}
          >
            <table
              className={`border-collapse text-left ${
                fitToScreen ? 'w-full table-fixed' : 'w-max'
              }`}
            >
              <thead>
                {/* Row 1: Date Headers */}
                <tr className="border-b border-slate-800 bg-[#0E1420] text-xs font-medium text-slate-300">
                  {dateColumns.map((dateStr) => {
                    const isToday = dateStr === getTodayIsoDate();
                    const hasHw = state.homework.some(
                      (h) => h.dueDate === dateStr && h.quarter === selectedQuarter
                    );
                    const dayGrades = state.grades.filter(
                      (g) => g.date === dateStr && g.quarter === selectedQuarter
                    );
                    const topWorkType =
                      dayGrades.length > 0
                        ? state.settings.workTypes.find(
                            (w) => w.id === dayGrades[0].workTypeId
                          )?.shortLabel || 'Оц.'
                        : '';
                    const dayPart = dateStr.slice(8, 10);
                    const monthPart = dateStr.slice(5, 7);

                    return (
                      <th
                        key={dateStr}
                        data-date-col={dateStr}
                        ref={isToday ? todayColRef : undefined}
                        title={formatShortDate(dateStr)}
                        className={`${
                          fitToScreen
                            ? 'min-w-0 p-0'
                            : 'w-[52px] min-w-[52px] max-w-[52px] p-0'
                        } border-r border-slate-800/80 text-center font-normal align-middle ${
                          isToday ? 'bg-indigo-500/12' : ''
                        }`}
                      >
                        {fitToScreen ? (
                          <div className="h-[42px] px-0.5 flex flex-col items-center justify-center leading-none">
                            <span
                              className={`font-mono tabular-nums text-[10px] font-semibold ${
                                isToday ? 'text-indigo-300' : 'text-slate-200'
                              }`}
                            >
                              {dayPart}
                            </span>
                            <span className="mt-0.5 font-mono tabular-nums text-[9px] text-slate-500">
                              {monthPart}
                            </span>
                            {hasHw && (
                              <span className="mt-0.5 h-1 w-1 rounded-full bg-indigo-400" />
                            )}
                          </div>
                        ) : (
                          <div className="h-[46px] px-1 flex flex-col items-center justify-center">
                            <div
                              className={`font-mono tabular-nums text-[11px] font-semibold leading-none ${
                                isToday ? 'text-indigo-300' : 'text-slate-200'
                              }`}
                            >
                              {formatShortDate(dateStr)}
                            </div>
                            <div className="mt-1 flex items-center justify-center gap-1 text-slate-500">
                              <BookOpen className="h-2.5 w-2.5" />
                              <Home
                                className={`h-2.5 w-2.5 ${hasHw ? 'text-indigo-400' : 'opacity-40'}`}
                              />
                            </div>
                            {topWorkType && (
                              <div className="mt-0.5 w-full text-[9px] leading-none text-slate-400 truncate">
                                {topWorkType}
                              </div>
                            )}
                          </div>
                        )}
                      </th>
                    );
                  })}
                </tr>

                {/* Row 2: Weekday Subheaders */}
                <tr className="border-b border-slate-800 bg-[#0E1420] text-[11px] font-mono text-slate-400">
                  {dateColumns.map((d) => {
                    const isToday = d === getTodayIsoDate();
                    return (
                      <th
                        key={`sub-${d}`}
                        className={`${
                          fitToScreen
                            ? 'min-w-0 p-0 text-[9px]'
                            : 'w-[52px] min-w-[52px] max-w-[52px] p-0 text-[10px]'
                        } border-r border-slate-800/80 text-center font-normal align-middle ${
                          isToday ? 'text-indigo-300 font-semibold bg-indigo-500/10' : 'text-slate-500'
                        }`}
                      >
                        <div
                          className={`${
                            fitToScreen ? 'h-[20px]' : 'h-[24px]'
                          } flex items-center justify-center truncate`}
                        >
                          {isToday
                            ? fitToScreen
                              ? 'сг'
                              : 'сег.'
                            : fitToScreen
                              ? getWeekdayShort(d).slice(0, 1)
                              : getWeekdayShort(d)}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-800/80 text-xs">
                {state.subjects.map((subj) => {
                  const subGrades = state.grades.filter(
                    (g) => g.subjectId === subj.id && g.quarter === selectedQuarter
                  );
                  const subAtt = state.attendance.filter(
                    (a) => a.subjectId === subj.id && a.quarter === selectedQuarter
                  );

                  return (
                    <tr key={subj.id}>
                      {dateColumns.map((dateStr) => {
                        const cellGrades = subGrades.filter((g) => g.date === dateStr);
                        const cellAtt = subAtt.find((a) => a.date === dateStr);
                        const isSelected =
                          activeCell?.subjectId === subj.id && activeCell?.date === dateStr;
                        const isEditing =
                          editable &&
                          editingCell?.subjectId === subj.id &&
                          editingCell?.date === dateStr;
                        const isToday = dateStr === getTodayIsoDate();

                        return (
                          <td
                            key={dateStr}
                            onClick={() => startEditingCell(subj.id, dateStr)}
                            className={`${
                              fitToScreen
                                ? 'min-w-0 p-0'
                                : 'w-[52px] min-w-[52px] max-w-[52px] p-0'
                            } border-r border-slate-800/80 text-center align-middle cursor-pointer transition-colors ${
                              isEditing
                                ? 'bg-indigo-500/25 ring-2 ring-inset ring-indigo-500'
                                : isSelected
                                  ? 'bg-indigo-500/15 ring-1 ring-inset ring-indigo-500/70'
                                  : isToday
                                    ? 'bg-indigo-500/5 hover:bg-indigo-500/15'
                                    : 'hover:bg-slate-800/40'
                            }`}
                          >
                            {isEditing ? (
                              <input
                                ref={inlineInputRef}
                                type="text"
                                value={cellDraft}
                                onChange={(e) => setCellDraft(e.target.value)}
                                onKeyDown={handleCellKeyDown}
                                onBlur={() => {
                                  saveEditingCell({ subjectId: subj.id, date: dateStr }, cellDraft);
                                  setEditingCell(null);
                                }}
                                placeholder="5"
                                className={`w-full ${
                                  fitToScreen ? 'h-[34px] text-xs px-0' : 'h-[42px] text-sm px-1'
                                } bg-transparent text-center font-mono tabular-nums font-bold text-white focus:outline-none placeholder:text-slate-600`}
                              />
                            ) : (
                              <div
                                className={`${
                                  fitToScreen ? 'h-[34px] px-0 gap-0' : 'h-[42px] px-0.5 gap-0.5'
                                } flex flex-wrap items-center justify-center overflow-hidden`}
                              >
                                {cellGrades.map((g) => {
                                  const inBalance = isGradeInBalance(g, subj);
                                  const hasManualOverride =
                                    typeof g.excludeFromBalance === 'boolean';
                                  return (
                                    <span
                                      key={g.id}
                                      className={`relative font-mono tabular-nums font-bold leading-none ${
                                        fitToScreen ? 'text-xs' : 'text-sm'
                                      } ${getGradeTextClass(g.value)}`}
                                      title={`${g.comment ? `${g.comment} · ` : ''}${
                                        inBalance ? 'В балансе' : 'Не учитывается в балансе'
                                      }`}
                                    >
                                      {g.value}
                                      {hasManualOverride && !fitToScreen && (
                                        <span
                                          className={`inline-block ml-0.5 align-top h-1.5 w-1.5 rounded-full ${
                                            inBalance ? 'bg-emerald-400' : 'bg-amber-400'
                                          }`}
                                        />
                                      )}
                                    </span>
                                  );
                                })}
                                {cellAtt && (
                                  <span
                                    className={`font-mono font-semibold leading-none ${
                                      fitToScreen ? 'text-[10px]' : 'text-xs'
                                    } ${
                                      cellAtt.mark === 'Н'
                                        ? 'text-slate-400'
                                        : cellAtt.mark === 'Б'
                                          ? 'text-amber-400'
                                          : 'text-sky-400'
                                    }`}
                                  >
                                    {cellAtt.mark}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* RIGHT PANE: Fixed Summary Columns (У | Н | Б | Ср | О) */}
        <div className="shrink-0 border-l border-slate-700 bg-[#101725]">
          <table
            className={`${
              fitToScreen ? 'w-[144px] sm:w-[168px]' : 'w-[178px] sm:w-[224px]'
            } table-fixed border-collapse text-left`}
          >
            <thead>
              {/* Row 1: Quarter Group Header */}
              <tr className="border-b border-slate-800 bg-[#131C2E] text-xs font-medium text-slate-300">
                <th colSpan={5} className="p-0 text-center align-middle">
                  <div
                    className={`${
                      fitToScreen ? 'h-[42px] px-1' : 'h-[46px] px-1.5'
                    } flex items-center justify-center gap-1`}
                  >
                    <span className="font-mono text-xs font-bold text-amber-300">
                      {selectedQuarter}ч
                    </span>
                    {editable && (
                      <button
                        type="button"
                        onClick={() => autoFillQuarterFinalGrades(selectedQuarter)}
                        title="Заполнить оценки за период на основе средневзвешенной"
                        className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] sm:text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap"
                      >
                        <CheckSquare className="h-3 w-3" />
                        По Ср
                      </button>
                    )}
                  </div>
                </th>
              </tr>

              {/* Row 2: Summary Subheaders */}
              <tr className="border-b border-slate-800 bg-[#131C2E] text-[11px] font-mono text-slate-400">
                <th
                  className={`${
                    fitToScreen ? 'w-[22px] sm:w-[26px]' : 'w-[28px] sm:w-[34px]'
                  } p-0 text-center font-semibold`}
                >
                  <div className={`${fitToScreen ? 'h-[20px]' : 'h-[24px]'} flex items-center justify-center`}>У</div>
                </th>
                <th
                  className={`${
                    fitToScreen ? 'w-[22px] sm:w-[26px]' : 'w-[28px] sm:w-[34px]'
                  } border-l border-slate-800 p-0 text-center font-semibold`}
                >
                  <div className={`${fitToScreen ? 'h-[20px]' : 'h-[24px]'} flex items-center justify-center`}>Н</div>
                </th>
                <th
                  className={`${
                    fitToScreen ? 'w-[22px] sm:w-[26px]' : 'w-[28px] sm:w-[34px]'
                  } border-l border-slate-800 p-0 text-center font-semibold`}
                >
                  <div className={`${fitToScreen ? 'h-[20px]' : 'h-[24px]'} flex items-center justify-center`}>Б</div>
                </th>
                <th
                  className={`${
                    fitToScreen ? 'w-[38px] sm:w-[44px]' : 'w-[46px] sm:w-[58px]'
                  } border-l border-slate-800 p-0 text-center font-semibold text-slate-200`}
                >
                  <div className={`${fitToScreen ? 'h-[20px]' : 'h-[24px]'} flex items-center justify-center`}>Ср</div>
                </th>
                <th
                  className={`${
                    fitToScreen ? 'w-[40px] sm:w-[46px]' : 'w-[48px] sm:w-[64px]'
                  } border-l border-slate-800 p-0 text-center font-semibold text-emerald-300`}
                >
                  <div className={`${fitToScreen ? 'h-[20px]' : 'h-[24px]'} flex items-center justify-center`}>О</div>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-800/80 text-xs">
              {state.subjects.map((subj) => {
                const subGrades = state.grades.filter(
                  (g) => g.subjectId === subj.id && g.quarter === selectedQuarter
                );
                const subAtt = state.attendance.filter(
                  (a) => a.subjectId === subj.id && a.quarter === selectedQuarter
                );
                const stats = calculateSubjectStats(subGrades, state.settings);

                const uCount = subAtt.filter((a) => a.mark === 'У').length;
                const nCount = subAtt.filter((a) => a.mark === 'Н').length;
                const bCount = subAtt.filter((a) => a.mark === 'Б').length;
                const manualFinal = state.finalGrades[`${subj.id}-${selectedQuarter}`];
                const rowH = fitToScreen ? 'h-[34px]' : 'h-[42px]';

                return (
                  <tr key={subj.id} className="hover:bg-slate-800/20">
                    <td className="p-0 text-center font-mono tabular-nums text-slate-400">
                      <div className={`${rowH} flex items-center justify-center`}>{uCount}</div>
                    </td>
                    <td className="border-l border-slate-800 p-0 text-center font-mono tabular-nums text-slate-400">
                      <div className={`${rowH} flex items-center justify-center`}>{nCount}</div>
                    </td>
                    <td className="border-l border-slate-800 p-0 text-center font-mono tabular-nums text-slate-400">
                      <div className={`${rowH} flex items-center justify-center`}>{bCount}</div>
                    </td>
                    <td
                      onClick={() => openSubjectModal(subj, 'whatif')}
                      title="Открыть калькулятор «Что если?»"
                      className={`border-l border-slate-800 p-0 text-center font-mono tabular-nums font-bold cursor-pointer hover:underline ${
                        fitToScreen ? 'text-[11px]' : 'text-xs'
                      } ${getGradeTextClass(stats.average)}`}
                    >
                      <div className={`${rowH} flex items-center justify-center`}>
                        {stats.average !== null ? stats.average.toFixed(2) : '0'}
                      </div>
                    </td>
                    <td className="border-l border-slate-800 p-0 text-center font-mono tabular-nums">
                      <div className={`${rowH} flex items-center justify-center`}>
                        {editable ? (
                          <select
                            value={manualFinal ?? ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFinalGrade(
                                subj.id,
                                selectedQuarter,
                                val ? (Number(val) as GradeValue) : null
                              );
                            }}
                            className={`${
                              fitToScreen ? 'w-8 text-[11px]' : 'w-9 sm:w-10 text-xs'
                            } rounded border bg-[#0B0F17] py-0.5 text-center font-bold focus:outline-none ${
                              manualFinal
                                ? getGradeSurfaceClass(manualFinal)
                                : 'border-slate-700 text-slate-500'
                            }`}
                          >
                            <option value="">—</option>
                            <option value="5">5</option>
                            <option value="4">4</option>
                            <option value="3">3</option>
                            <option value="2">2</option>
                          </select>
                        ) : manualFinal ? (
                          <span
                            className={`inline-flex ${
                              fitToScreen ? 'h-5 w-5 text-[11px]' : 'h-6 w-6 text-xs'
                            } items-center justify-center rounded border font-bold ${getGradeSurfaceClass(
                              manualFinal
                            )}`}
                          >
                            {manualFinal}
                          </span>
                        ) : stats.projectedGrade ? (
                          <span
                            className="text-xs text-slate-500"
                            title="Прогноз по средневзвешенной (итог ещё не выставлен)"
                          >
                            ({stats.projectedGrade})
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inline Cell Inspector / Secondary Panel */}
      {activeCell && activeCellSubject && (
        <div className="rounded-xl border border-indigo-500/40 bg-[#111827] p-5 space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-xs"
                  style={{ backgroundColor: activeCellSubject.color }}
                />
                <h3 className="text-sm font-semibold text-slate-100">
                  {activeCellSubject.name} ·{' '}
                  <span className="font-mono text-indigo-300">
                    {formatShortDate(activeCell.date)}
                  </span>
                </h3>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {editable
                  ? 'Детали ячейки: уточни тип работы, комментарий или домашнее задание'
                  : 'Детали оценок и заданий за этот день'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveCell(null)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Закрыть панель ячейки"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Existing entries in cell */}
            <div className="lg:col-span-5 space-y-3">
              <div className="text-xs font-medium text-slate-300">
                Записи в ячейке ({activeCellGrades.length + (activeCellAttendance ? 1 : 0)})
              </div>

              {activeCellGrades.length === 0 && !activeCellAttendance ? (
                <div className="rounded-lg border border-dashed border-slate-800 p-4 text-xs text-slate-500">
                  На эту дату оценок и отметок нет
                </div>
              ) : (
                <div className="space-y-2">
                  {activeCellGrades.map((g) => {
                    const wt = state.settings.workTypes.find((w) => w.id === g.workTypeId);
                    const inBalance = isGradeInBalance(g, activeCellSubject);
                    return (
                      <div
                        key={g.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`inline-flex h-7 w-7 items-center justify-center rounded border font-mono text-sm font-bold ${getGradeSurfaceClass(
                              g.value
                            )}`}
                          >
                            {g.value}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-200 truncate">
                              {wt?.label || 'Работа'}
                            </div>
                            {g.comment && (
                              <div className="text-[11px] text-slate-400 truncate">
                                {g.comment}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                          <BalanceSwitch
                            size="xs"
                            inBalance={inBalance}
                            onChange={(nextInBalance) =>
                              updateGrade(g.id, {
                                excludeFromBalance: resolveExcludeFromBalance(
                                  nextInBalance,
                                  activeCellSubject
                                ),
                              })
                            }
                          />
                          {editable && (
                            <button
                              type="button"
                              onClick={() => deleteGrade(g.id)}
                              className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                              title="Удалить оценку"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {activeCellAttendance && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs">
                      <span className="text-slate-200">
                        Посещаемость:{' '}
                        <strong className="font-mono text-amber-300">
                          {activeCellAttendance.mark}
                        </strong>
                      </span>
                      {editable && (
                        <button
                          type="button"
                          onClick={() =>
                            setAttendance(
                              activeCell.subjectId,
                              activeCell.date,
                              selectedQuarter,
                              null
                            )
                          }
                          className="text-rose-400 hover:underline"
                        >
                          Снять
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeCellHomework.length > 0 && (
                <div className="pt-2 space-y-1">
                  <div className="text-xs font-medium text-slate-400">Домашнее задание:</div>
                  {activeCellHomework.map((hw) => (
                    <div
                      key={hw.id}
                      className="rounded border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs text-slate-200"
                    >
                      {hw.text}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Edit Controls (Admin only) */}
            {editable ? (
              <div className="lg:col-span-7 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-400 mr-1">Тип:</span>
                    {state.settings.workTypes.map((wt) => (
                      <button
                        key={wt.id}
                        type="button"
                        onClick={() => handleSelectCellWorkType(wt.id)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                          cellWorkTypeId === wt.id
                            ? 'bg-indigo-600 text-white'
                            : 'border border-slate-800 bg-[#0B0F17] text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        {wt.shortLabel}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">Баланс:</span>
                    <BalanceSwitch
                      size="sm"
                      inBalance={cellCountInBalance}
                      onChange={setCellCountInBalance}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-400 mr-1">Быстрый клик:</span>
                  {([5, 4, 3, 2] as GradeValue[]).map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => handleQuickAddGrade(val)}
                      className={`h-10 w-12 rounded-lg border font-mono text-base font-bold transition-transform hover:scale-105 ${getGradeSurfaceClass(
                        val
                      )}`}
                    >
                      {val}
                    </button>
                  ))}

                  <span className="mx-1 text-slate-700">|</span>

                  {(['Н', 'У', 'Б'] as AttendanceMark[]).map((mark) => (
                    <button
                      key={mark}
                      type="button"
                      onClick={() =>
                        setAttendance(
                          activeCell.subjectId,
                          activeCell.date,
                          selectedQuarter,
                          activeCellAttendance?.mark === mark ? null : mark
                        )
                      }
                      className={`h-10 w-10 rounded-lg border font-mono text-sm font-semibold transition-colors ${
                        activeCellAttendance?.mark === mark
                          ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                          : 'border-slate-700 bg-[#0B0F17] text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {mark}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={cellComment}
                    onChange={(e) => setCellComment(e.target.value)}
                    placeholder="Комментарий к оценке (необязательно)"
                    className="rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600"
                  />

                  <form onSubmit={handleQuickAddHomework} className="flex gap-1.5">
                    <input
                      type="text"
                      value={cellHomework}
                      onChange={(e) => setCellHomework(e.target.value)}
                      placeholder="Добавить ДЗ на эту дату..."
                      className="flex-1 rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600"
                    />
                    <button
                      type="submit"
                      disabled={!cellHomework.trim()}
                      className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              <div className="lg:col-span-7 flex flex-col justify-center items-start gap-2 rounded-lg border border-slate-800 bg-[#0B0F17] p-4">
                <div className="text-xs text-slate-400">
                  Чтобы выставить или изменить оценки в этой ячейке, переключись в режим Админки
                  (без пароля).
                </div>
                <div className="flex flex-wrap gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() => openSubjectModal(activeCellSubject, 'whatif')}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                  >
                    Открыть «Что если?»
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('admin');
                      setActiveTab('admin-grades');
                    }}
                    className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    Открыть в Админке
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {modalSubject && (
        <WhatIfModal
          subject={modalSubject}
          quarter={selectedQuarter}
          initialTab={modalInitialTab}
          onClose={() => setModalSubject(null)}
        />
      )}
    </div>
  );
};
