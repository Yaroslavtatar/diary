import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarPlus,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  Home,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useDiary } from '../context/DiaryContext';
import { AttendanceMark, GradeEntry, GradeValue, Quarter, Subject } from '../types/diary';
import { calculateSubjectStats, getTodayIsoDate } from '../utils/gradeMath';
import { getGradeSurfaceClass, getGradeTextClass } from './GradeBadge';
import { WhatIfModal } from './WhatIfModal';

interface JournalGridProps {
  editable: boolean;
}

interface ActiveCell {
  subjectId: string;
  date: string;
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}.${parts[1]}`;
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
    setSelectedQuarter,
    addGrade,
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
  const [extraDates, setExtraDates] = useState<string[]>([getTodayIsoDate()]);
  const [newDateInput, setNewDateInput] = useState<string>(getTodayIsoDate());
  const [showAddDate, setShowAddDate] = useState(false);
  const [activeCell, setActiveCell] = useState<ActiveCell | null>(null);
  const [editingCell, setEditingCell] = useState<ActiveCell | null>(null);
  const [cellDraft, setCellDraft] = useState<string>('');
  const [modalSubject, setModalSubject] = useState<Subject | null>(null);

  // Active work type for keyboard typing and cell inspector
  const [cellWorkTypeId, setCellWorkTypeId] = useState<string>(
    state.settings.workTypes[state.settings.workTypes.length - 1]?.id ||
      state.settings.workTypes[0]?.id ||
      'homework'
  );
  const [cellWeight, setCellWeight] = useState<string>(() => {
    const wt =
      state.settings.workTypes[state.settings.workTypes.length - 1] ||
      state.settings.workTypes[0];
    return String(wt?.weight ?? 1);
  });
  const [cellComment, setCellComment] = useState<string>('');
  const [cellHomework, setCellHomework] = useState<string>('');

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);

  // Build sorted list of all dates in the selected quarter
  const dateColumns = useMemo(() => {
    const set = new Set<string>();
    for (const g of state.grades) {
      if (g.quarter === selectedQuarter) set.add(g.date);
    }
    for (const a of state.attendance) {
      if (a.quarter === selectedQuarter) set.add(a.date);
    }
    for (const h of state.homework) {
      if (h.quarter === selectedQuarter) set.add(h.dueDate);
    }
    const qCfg = state.settings.quarters[selectedQuarter];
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
  }, [state.grades, state.attendance, state.homework, state.settings, selectedQuarter, extraDates]);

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

  const startEditingCell = (subjectId: string, date: string) => {
    setActiveCell({ subjectId, date });
    if (!editable) return;
    setEditingCell({ subjectId, date });
    setCellDraft(getCellDisplayText(subjectId, date));
  };

  const saveEditingCell = (cell: ActiveCell, draft: string) => {
    const { gradeValues, attendanceMark } = parseCellInput(draft);
    const parsedW = parseFloat(cellWeight.replace(',', '.'));
    const weight = Number.isFinite(parsedW) && parsedW > 0 ? parsedW : 1;

    commitCellInput({
      subjectId: cell.subjectId,
      date: cell.date,
      quarter: selectedQuarter,
      gradeValues,
      attendanceMark,
      defaultWorkTypeId: cellWorkTypeId,
      defaultWeight: weight,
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

    const nextSubjectId = state.subjects[nextRow].id;
    const nextDate = dateColumns[nextCol];
    setActiveCell({ subjectId: nextSubjectId, date: nextDate });
    setEditingCell({ subjectId: nextSubjectId, date: nextDate });
    setCellDraft(getCellDisplayText(nextSubjectId, nextDate));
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

  const scrollGrid = (dir: 'left' | 'right') => {
    if (!scrollContainerRef.current) return;
    scrollContainerRef.current.scrollBy({
      left: dir === 'left' ? -240 : 240,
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
    const found = state.settings.workTypes.find((w) => w.id === id);
    if (found) setCellWeight(String(found.weight));
  };

  const handleQuickAddGrade = (val: GradeValue) => {
    if (!activeCell) return;
    const w = parseFloat(cellWeight.replace(',', '.'));
    addGrade({
      subjectId: activeCell.subjectId,
      value: val,
      workTypeId: cellWorkTypeId,
      weight: Number.isFinite(w) && w > 0 ? w : 1,
      quarter: selectedQuarter,
      date: activeCell.date,
      comment: cellComment.trim() || undefined,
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
    <div className="space-y-4">
      {/* Top Journal Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#111827] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold text-indigo-300">Мой Журнал</h2>

          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0B0F17] p-1">
            {([1, 2, 3, 4] as Quarter[]).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setSelectedQuarter(q)}
                className={`rounded-md px-2.5 py-1 text-xs font-mono font-medium transition-colors whitespace-nowrap ${
                  selectedQuarter === q
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {q}ч
              </button>
            ))}
          </div>

          {editable && !onlySummary && (
            <>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowAddDate((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-indigo-500 transition-colors whitespace-nowrap"
                >
                  <CalendarPlus className="h-3.5 w-3.5 text-indigo-400" />
                  Добавить дату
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
                <span className="text-slate-400 hidden sm:inline">Вес при вводе:</span>
                <select
                  value={cellWorkTypeId}
                  onChange={(e) => handleSelectCellWorkType(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                >
                  {state.settings.workTypes.map((wt) => (
                    <option key={wt.id} value={wt.id}>
                      {wt.shortLabel} (×{wt.weight})
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-slate-400" />
            Аудит оценок (CSV)
          </button>

          <button
            type="button"
            onClick={() => setOnlySummary((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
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
            Отобразить только итоги
          </button>
        </div>
      </div>

      {/* Keyboard Entry Hint for Admin */}
      {editable && !onlySummary && (
        <div className="text-xs text-slate-400 px-1">
          Кликни по любой ячейке и вводи оценки с клавиатуры: <span className="font-mono text-slate-200">5</span>,{' '}
          <span className="font-mono text-slate-200">4</span>, <span className="font-mono text-slate-200">3</span>,{' '}
          <span className="font-mono text-slate-200">2</span>,{' '}
          <span className="font-mono text-slate-200">н / у / б</span> (через пробел, если несколько за урок). Переход:{' '}
          <span className="font-mono text-slate-300">Enter / Tab / Стрелки</span>, очистить —{' '}
          <span className="font-mono text-slate-300">Backspace</span>.
        </div>
      )}

      {/* Interactive Matrix Journal Grid */}
      <div className="relative rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
        {!onlySummary && (
          <>
            <button
              type="button"
              onClick={() => scrollGrid('left')}
              className="hidden sm:flex absolute left-[184px] top-1/2 -translate-y-1/2 z-20 h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-[#0B0F17]/90 text-slate-300 hover:text-white hover:border-indigo-500 shadow-lg"
              aria-label="Прокрутить даты влево"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollGrid('right')}
              className="hidden sm:flex absolute right-[236px] top-1/2 -translate-y-1/2 z-20 h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-[#0B0F17]/90 text-slate-300 hover:text-white hover:border-indigo-500 shadow-lg"
              aria-label="Прокрутить даты вправо"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}

        <div ref={scrollContainerRef} className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              {/* Row 1: Date Headers & Quarter Summary Group Header */}
              <tr className="border-b border-slate-800 bg-[#0E1420] text-xs font-medium text-slate-300">
                <th
                  rowSpan={2}
                  className="sticky left-0 z-20 min-w-[175px] border-r border-slate-800 bg-[#0E1420] px-4 py-2.5 align-middle"
                >
                  <div className="text-xs font-semibold text-slate-200">Предмет</div>
                  <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                    {editable ? 'Ввод с клавиатуры или кликом' : 'Клик по предмету = прогноз'}
                  </div>
                </th>

                {!onlySummary &&
                  dateColumns.map((dateStr) => {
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
                        : 'РУ';

                    return (
                      <th
                        key={dateStr}
                        className={`min-w-[60px] border-r border-slate-800/80 px-1.5 py-2 text-center font-normal ${
                          isToday ? 'bg-indigo-500/10' : ''
                        }`}
                      >
                        <div
                          className={`font-mono tabular-nums text-xs font-semibold ${
                            isToday ? 'text-indigo-300' : 'text-slate-200'
                          }`}
                        >
                          {formatShortDate(dateStr)}
                        </div>
                        <div className="mt-1 flex items-center justify-center gap-1 text-slate-500">
                          <BookOpen className="h-3 w-3" />
                          <Home
                            className={`h-3 w-3 ${hasHw ? 'text-indigo-400' : 'opacity-45'}`}
                          />
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-400 truncate max-w-[56px] mx-auto">
                          {topWorkType}
                        </div>
                      </th>
                    );
                  })}

                {/* Quarter Summary Group Header */}
                <th
                  colSpan={5}
                  className="sticky right-0 z-20 border-l border-slate-700 bg-[#131C2E] px-2 py-1.5 text-center"
                >
                  <div className="flex items-center justify-center gap-2">
                    <span className="font-mono text-xs font-bold text-amber-300">
                      {selectedQuarter}ч
                    </span>
                    {editable && (
                      <button
                        type="button"
                        onClick={() => autoFillQuarterFinalGrades(selectedQuarter)}
                        title="Заполнить оценки за период на основе средневзвешенной"
                        className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap"
                      >
                        <CheckSquare className="h-3 w-3" />
                        Заполнить по Ср
                      </button>
                    )}
                  </div>
                </th>
              </tr>

              {/* Row 2: Subheaders for Summary Block */}
              <tr className="border-b border-slate-800 bg-[#0E1420] text-[11px] font-mono text-slate-400">
                {!onlySummary &&
                  dateColumns.map((d) => (
                    <th
                      key={`sub-${d}`}
                      className="border-r border-slate-800/80 py-1 text-center font-normal text-[10px] text-slate-600"
                    >
                      {d === getTodayIsoDate() ? 'сег.' : ''}
                    </th>
                  ))}
                <th className="sticky right-[180px] z-20 w-9 border-l border-slate-700 bg-[#131C2E] py-1 text-center font-semibold">
                  У
                </th>
                <th className="sticky right-[144px] z-20 w-9 border-l border-slate-800 bg-[#131C2E] py-1 text-center font-semibold">
                  Н
                </th>
                <th className="sticky right-[108px] z-20 w-9 border-l border-slate-800 bg-[#131C2E] py-1 text-center font-semibold">
                  Б
                </th>
                <th className="sticky right-[54px] z-20 w-[54px] border-l border-slate-800 bg-[#131C2E] py-1 text-center font-semibold text-slate-200">
                  Ср
                </th>
                <th className="sticky right-0 z-20 w-[54px] border-l border-slate-800 bg-[#131C2E] py-1 text-center font-semibold text-emerald-300">
                  О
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

                return (
                  <tr key={subj.id} className="group hover:bg-slate-800/20">
                    {/* Sticky Subject Name */}
                    <td className="sticky left-0 z-10 border-r border-slate-800 bg-[#111827] group-hover:bg-[#151E2E] px-4 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setModalSubject(subj)}
                        className="flex items-center gap-2 text-left hover:text-indigo-300 transition-colors"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: subj.color }}
                        />
                        <span className="font-medium text-slate-100">{subj.name}</span>
                      </button>
                    </td>

                    {/* Date Cells */}
                    {!onlySummary &&
                      dateColumns.map((dateStr) => {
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
                            className={`border-r border-slate-800/80 p-0 text-center align-middle cursor-pointer transition-colors ${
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
                                className="w-full h-9 bg-transparent px-1 text-center font-mono tabular-nums text-sm font-bold text-white focus:outline-none placeholder:text-slate-600"
                              />
                            ) : (
                              <div className="flex flex-wrap items-center justify-center gap-1 min-h-[36px] px-1">
                                {cellGrades.map((g) => (
                                  <span
                                    key={g.id}
                                    className={`font-mono tabular-nums text-sm font-bold leading-none ${getGradeTextClass(
                                      g.value
                                    )}`}
                                    title={`Вес ×${g.weight}${g.comment ? ` · ${g.comment}` : ''}`}
                                  >
                                    {g.value}
                                  </span>
                                ))}
                                {cellAtt && (
                                  <span
                                    className={`font-mono text-xs font-semibold ${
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

                    {/* Sticky Summary Cells: У | Н | Б | Ср | О */}
                    <td className="sticky right-[180px] z-10 w-9 border-l border-slate-700 bg-[#101725] py-2 text-center font-mono tabular-nums text-slate-400">
                      {uCount}
                    </td>
                    <td className="sticky right-[144px] z-10 w-9 border-l border-slate-800 bg-[#101725] py-2 text-center font-mono tabular-nums text-slate-400">
                      {nCount}
                    </td>
                    <td className="sticky right-[108px] z-10 w-9 border-l border-slate-800 bg-[#101725] py-2 text-center font-mono tabular-nums text-slate-400">
                      {bCount}
                    </td>
                    <td
                      onClick={() => setModalSubject(subj)}
                      title="Открыть калькулятор «Что если?»"
                      className={`sticky right-[54px] z-10 w-[54px] border-l border-slate-800 bg-[#101725] py-2 text-center font-mono tabular-nums font-bold cursor-pointer hover:underline ${getGradeTextClass(
                        stats.average
                      )}`}
                    >
                      {stats.average !== null ? stats.average.toFixed(2) : '0'}
                    </td>
                    <td className="sticky right-0 z-10 w-[54px] border-l border-slate-800 bg-[#101725] py-1.5 text-center font-mono tabular-nums">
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
                          className={`w-10 rounded border bg-[#0B0F17] py-0.5 text-center text-xs font-bold focus:outline-none ${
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
                          className={`inline-flex h-6 w-6 items-center justify-center rounded border text-xs font-bold ${getGradeSurfaceClass(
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
                  ? 'Детали ячейки: уточни вес работы, комментарий или домашнее задание'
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
                    return (
                      <div
                        key={g.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2"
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
                              {wt?.label || 'Работа'} (вес {g.weight})
                            </div>
                            {g.comment && (
                              <div className="text-[11px] text-slate-400 truncate">
                                {g.comment}
                              </div>
                            )}
                          </div>
                        </div>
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
                      {wt.shortLabel} ({wt.weight})
                    </button>
                  ))}
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="10"
                    value={cellWeight}
                    onChange={(e) => setCellWeight(e.target.value)}
                    className="w-16 rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-100 text-center"
                    title="Вес оценки"
                  />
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
                    onClick={() => setModalSubject(activeCellSubject)}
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
          onClose={() => setModalSubject(null)}
        />
      )}
    </div>
  );
};
