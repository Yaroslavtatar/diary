import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  TrendingUp,
  X,
} from 'lucide-react';
import { AttendanceMark, GradeValue, Quarter, Subject } from '../types/diary';
import { useDiary } from '../context/DiaryContext';
import {
  buildQuarterSchoolDates,
  calculateSubjectStats,
  formatDateRu,
  formatShortDate,
  getDayOfWeekFromIso,
  getNextGradeExcludeFlag,
  getTodayIsoDate,
  getWeekdayShort,
  isGradeExcludedFromBalance,
  isSubjectExcludedFromBalance,
} from '../utils/gradeMath';
import { GradeTile, getGradeSurfaceClass, getGradeTextClass } from './GradeBadge';

interface WhatIfModalProps {
  subject: Subject;
  quarter: Quarter;
  initialTab?: 'days' | 'whatif';
  onClose: () => void;
}

interface HypotheticalGrade {
  id: string;
  value: GradeValue;
  weight: number;
  workTypeLabel: string;
}

export const WhatIfModal: React.FC<WhatIfModalProps> = ({
  subject,
  quarter,
  initialTab = 'days',
  onClose,
}) => {
  const { state, addGrade, updateGrade, deleteGrade, setAttendance } = useDiary();
  const [activeTab, setActiveTab] = useState<'days' | 'whatif'>(initialTab);
  const [modalQuarter, setModalQuarter] = useState<Quarter>(quarter);

  // Days tab state
  const subjectSlots = useMemo(
    () => state.schedule.filter((s) => s.subjectId === subject.id),
    [state.schedule, subject.id]
  );
  const subjectWeekdays = useMemo(
    () => new Set(subjectSlots.map((s) => s.dayOfWeek)),
    [subjectSlots]
  );
  const [dayFilter, setDayFilter] = useState<'scheduled' | 'all'>(() =>
    subjectSlots.length > 0 ? 'scheduled' : 'all'
  );
  const [extraDates, setExtraDates] = useState<string[]>([]);
  const [customDate, setCustomDate] = useState<string>(getTodayIsoDate());
  const [showAddDate, setShowAddDate] = useState(false);
  const [dayComment, setDayComment] = useState('');
  const [countInBalance, setCountInBalance] = useState<boolean>(
    () => !isSubjectExcludedFromBalance(subject)
  );

  useEffect(() => {
    setCountInBalance(!isSubjectExcludedFromBalance(subject));
  }, [subject.id, subject.excludeFromBalance, subject.name]);

  // What-if tab state
  const [hypotheticals, setHypotheticals] = useState<HypotheticalGrade[]>([]);
  const [selectedWorkTypeId, setSelectedWorkTypeId] = useState<string>(
    state.settings.workTypes[state.settings.workTypes.length - 1]?.id ||
      state.settings.workTypes[0]?.id ||
      'homework'
  );

  const todayRowRef = useRef<HTMLDivElement | null>(null);
  const todayIso = getTodayIsoDate();

  const realGrades = useMemo(
    () =>
      state.grades
        .filter((g) => g.subjectId === subject.id && g.quarter === modalQuarter)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [state.grades, subject.id, modalQuarter]
  );

  const subjectAttendance = useMemo(
    () =>
      state.attendance.filter(
        (a) => a.subjectId === subject.id && a.quarter === modalQuarter
      ),
    [state.attendance, subject.id, modalQuarter]
  );

  const subjectHomework = useMemo(
    () =>
      state.homework.filter(
        (h) => h.subjectId === subject.id && h.quarter === modalQuarter
      ),
    [state.homework, subject.id, modalQuarter]
  );

  const baseStats = calculateSubjectStats(realGrades, state.settings);
  const simStats = calculateSubjectStats(realGrades, state.settings, hypotheticals);

  const selectedWorkType =
    state.settings.workTypes.find((w) => w.id === selectedWorkTypeId) ||
    state.settings.workTypes[0];

  const { allQuarterDays, scheduledDays, visibleDays } = useMemo(() => {
    const qCfg = state.settings.quarters[modalQuarter];
    const baseDates = buildQuarterSchoolDates(modalQuarter, qCfg, state.schedule);
    const allSet = new Set<string>(baseDates);
    for (const g of realGrades) allSet.add(g.date);
    for (const a of subjectAttendance) allSet.add(a.date);
    for (const h of subjectHomework) allSet.add(h.dueDate);
    for (const d of extraDates) allSet.add(d);
    if (modalQuarter === state.settings.activeQuarter) {
      allSet.add(todayIso);
    }

    const sortedAll = Array.from(allSet).sort((a, b) => a.localeCompare(b));
    const gradeDates = new Set(realGrades.map((g) => g.date));
    const attDates = new Set(subjectAttendance.map((a) => a.date));
    const hwDates = new Set(subjectHomework.map((h) => h.dueDate));
    const extraSet = new Set(extraDates);

    const sortedScheduled = sortedAll.filter((d) => {
      const dow = getDayOfWeekFromIso(d);
      const inSchedule = dow !== 0 && subjectWeekdays.has(dow);
      return (
        inSchedule ||
        gradeDates.has(d) ||
        attDates.has(d) ||
        hwDates.has(d) ||
        extraSet.has(d)
      );
    });

    const visible =
      dayFilter === 'scheduled' && subjectWeekdays.size > 0
        ? sortedScheduled
        : sortedAll;

    return {
      allQuarterDays: sortedAll,
      scheduledDays: sortedScheduled,
      visibleDays: visible,
    };
  }, [
    state.settings.quarters,
    state.settings.activeQuarter,
    state.schedule,
    modalQuarter,
    realGrades,
    subjectAttendance,
    subjectHomework,
    extraDates,
    todayIso,
    dayFilter,
    subjectWeekdays,
  ]);

  useEffect(() => {
    if (activeTab !== 'days') return;
    const timer = window.setTimeout(() => {
      todayRowRef.current?.scrollIntoView({ block: 'center', behavior: 'auto' });
    }, 30);
    return () => window.clearTimeout(timer);
  }, [activeTab, modalQuarter, dayFilter]);

  const addHypothetical = (value: GradeValue) => {
    const wt = selectedWorkType || { id: 'custom', label: 'Работа', weight: 2 };
    setHypotheticals((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random()}`,
        value,
        weight: wt.weight,
        workTypeLabel: wt.label,
      },
    ]);
  };

  const removeHypothetical = (id: string) => {
    setHypotheticals((prev) => prev.filter((h) => h.id !== id));
  };

  const handleQuickAddGrade = (dateIso: string, val: GradeValue) => {
    const subjectDefaultCount = !isSubjectExcludedFromBalance(subject);
    addGrade({
      subjectId: subject.id,
      value: val,
      workTypeId: selectedWorkType?.id || 'homework',
      weight: 2,
      quarter: modalQuarter,
      date: dateIso,
      comment: dayComment.trim() || undefined,
      excludeFromBalance:
        countInBalance === subjectDefaultCount ? undefined : !countInBalance,
    });
  };

  const handleAddCustomDate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customDate) return;
    setExtraDates((prev) => (prev.includes(customDate) ? prev : [...prev, customDate]));
    setShowAddDate(false);
  };

  const delta =
    baseStats.average !== null && simStats.average !== null
      ? simStats.average - baseStats.average
      : null;

  const uCount = subjectAttendance.filter((a) => a.mark === 'У').length;
  const nCount = subjectAttendance.filter((a) => a.mark === 'Н').length;
  const bCount = subjectAttendance.filter((a) => a.mark === 'Б').length;

  // Closest anchor date for auto-scroll (today or first date >= today)
  const scrollTargetDate = useMemo(() => {
    if (visibleDays.includes(todayIso)) return todayIso;
    const upcoming = visibleDays.find((d) => d >= todayIso);
    return upcoming || visibleDays[visibleDays.length - 1] || null;
  }, [visibleDays, todayIso]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-xl border border-slate-800 bg-[#111827] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="border-b border-slate-800 px-5 sm:px-6 py-4 space-y-3 shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <span
                  className="h-3 w-3 rounded-xs shrink-0"
                  style={{ backgroundColor: subject.color }}
                />
                <h2 className="text-lg sm:text-xl font-semibold text-slate-100 truncate">
                  {subject.name}
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {state.settings.quarters[modalQuarter].label}
                <span className="mx-1.5" aria-hidden="true">·</span>
                {subject.teacher || 'Преподаватель не указан'}
                <span className="mx-1.5" aria-hidden="true">·</span>
                Каб. {subject.defaultRoom || '—'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden sm:flex items-center gap-0.5 rounded-lg border border-slate-800 bg-[#0B0F17] p-0.5">
                {([1, 2, 3, 4] as Quarter[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setModalQuarter(q)}
                    className={`rounded px-2 py-1 text-[11px] font-mono font-medium transition-colors ${
                      modalQuarter === q
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {q}ч
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors"
                aria-label="Закрыть окно"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Mode Tabs & Summary Line */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0B0F17] p-1">
              <button
                type="button"
                onClick={() => setActiveTab('days')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'days'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Все дни предмета
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('whatif')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'whatif'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Что если?
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-slate-400">
                Ср:{' '}
                <strong className={getGradeTextClass(baseStats.average)}>
                  {baseStats.average !== null ? baseStats.average.toFixed(2) : '—'}
                </strong>
              </span>
              {baseStats.projectedGrade !== null && (
                <span className="text-slate-400">
                  Итог:{' '}
                  <strong className={getGradeTextClass(baseStats.projectedGrade)}>
                    {baseStats.projectedGrade}
                  </strong>
                </span>
              )}
              <span className="text-slate-500">
                {realGrades.length} оц. · У:{uCount} Н:{nCount} Б:{bCount}
              </span>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {activeTab === 'days' ? (
            <div className="space-y-4">
              {/* Controls bar: Work type, Comment, Day Filter, Custom Date */}
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-slate-400 mr-1">Тип работы:</span>
                    {state.settings.workTypes.map((wt) => (
                      <button
                        key={wt.id}
                        type="button"
                        onClick={() => setSelectedWorkTypeId(wt.id)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          selectedWorkType?.id === wt.id
                            ? 'bg-indigo-600 text-white'
                            : 'border border-slate-800 bg-[#111827] text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        {wt.shortLabel}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {subjectWeekdays.size > 0 && (
                      <div className="flex items-center gap-0.5 rounded-md border border-slate-800 bg-[#111827] p-0.5">
                        <button
                          type="button"
                          onClick={() => setDayFilter('scheduled')}
                          className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                            dayFilter === 'scheduled'
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          По расписанию ({scheduledDays.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setDayFilter('all')}
                          className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                            dayFilter === 'all'
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Все дни ({allQuarterDays.length})
                        </button>
                      </div>
                    )}

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowAddDate((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#111827] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-indigo-500 transition-colors whitespace-nowrap"
                      >
                        <CalendarPlus className="h-3.5 w-3.5 text-indigo-400" />
                        Дата
                      </button>

                      {showAddDate && (
                        <form
                          onSubmit={handleAddCustomDate}
                          className="absolute right-0 top-full mt-2 z-20 flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#111827] p-2 shadow-xl"
                        >
                          <input
                            type="date"
                            value={customDate}
                            onChange={(e) => setCustomDate(e.target.value)}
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
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={dayComment}
                    onChange={(e) => setDayComment(e.target.value)}
                    placeholder="Комментарий к выставляемым оценкам (необязательно)"
                    className="flex-1 rounded-md border border-slate-800 bg-[#111827] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setCountInBalance((v) => !v)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      countInBalance
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                        : 'border-slate-700 bg-[#111827] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {countInBalance ? '₽ Учитывать в балансе' : '₽ Не учитывать в балансе'}
                  </button>
                </div>
              </div>

              {/* All Days List for This Subject */}
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] divide-y divide-slate-800/80">
                {visibleDays.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    Для этой четверти не найдены учебные дни
                  </div>
                ) : (
                  visibleDays.map((dateIso) => {
                    const dow = getDayOfWeekFromIso(dateIso);
                    const slotsForDay =
                      dow !== 0
                        ? subjectSlots
                            .filter((s) => s.dayOfWeek === dow)
                            .sort((a, b) => a.lessonNumber - b.lessonNumber)
                        : [];
                    const dayGrades = realGrades.filter((g) => g.date === dateIso);
                    const dayAtt = subjectAttendance.find((a) => a.date === dateIso);
                    const dayHw = subjectHomework.filter((h) => h.dueDate === dateIso);
                    const isToday = dateIso === todayIso;

                    return (
                      <div
                        key={dateIso}
                        ref={dateIso === scrollTargetDate ? todayRowRef : undefined}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-2.5 transition-colors ${
                          isToday ? 'bg-indigo-500/10' : 'hover:bg-slate-800/20'
                        }`}
                      >
                        {/* Date & Lesson Meta */}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`font-mono tabular-nums text-xs font-semibold ${
                                isToday ? 'text-indigo-300' : 'text-slate-200'
                              }`}
                            >
                              {formatShortDate(dateIso)}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              {getWeekdayShort(dateIso)}
                            </span>
                            {isToday && (
                              <span className="text-[11px] font-medium text-indigo-300">
                                · Сегодня
                              </span>
                            )}
                            {slotsForDay.length > 0 && (
                              <span className="font-mono text-[11px] text-slate-500">
                                ·{' '}
                                {slotsForDay
                                  .map((s) => `${s.lessonNumber} ур. (${s.startTime})`)
                                  .join(', ')}
                              </span>
                            )}
                          </div>
                          {dayHw.length > 0 && (
                            <div className="mt-0.5 text-[11px] text-slate-400 truncate">
                              ДЗ: {dayHw.map((h) => h.text).join('; ')}
                            </div>
                          )}
                        </div>

                        {/* Existing grades & attendance for this day */}
                        <div className="flex flex-wrap items-center gap-2 justify-between sm:justify-end">
                          <div className="flex flex-wrap items-center gap-1.5 min-h-[28px]">
                            {dayGrades.map((g) => {
                              const wt = state.settings.workTypes.find(
                                (w) => w.id === g.workTypeId
                              );
                              const excluded = isGradeExcludedFromBalance(g, subject);
                              return (
                                <div
                                  key={g.id}
                                  className={`inline-flex items-center rounded border font-mono text-xs font-bold overflow-hidden ${getGradeSurfaceClass(
                                    g.value
                                  )}`}
                                >
                                  <span
                                    className="px-1.5 py-0.5"
                                    title={`${wt?.label || 'Работа'}${
                                      g.comment ? ` (${g.comment})` : ''
                                    }`}
                                  >
                                    {g.value}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateGrade(g.id, {
                                        excludeFromBalance: getNextGradeExcludeFlag(g, subject),
                                      })
                                    }
                                    title={
                                      excluded
                                        ? 'Не учитывается в балансе (нажми, чтобы учитывать)'
                                        : 'Учитывается в балансе (нажми, чтобы исключить)'
                                    }
                                    className={`border-l border-current/20 px-1 py-0.5 text-[10px] transition-colors ${
                                      excluded
                                        ? 'opacity-45 line-through hover:opacity-80'
                                        : 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/35'
                                    }`}
                                  >
                                    ₽
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteGrade(g.id)}
                                    title="Удалить оценку"
                                    className="border-l border-current/20 px-1 py-0.5 opacity-65 hover:opacity-100 hover:bg-rose-500/20"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </div>
                              );
                            })}

                            {dayAtt && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAttendance(subject.id, dateIso, modalQuarter, null)
                                }
                                title="Нажми, чтобы снять отметку"
                                className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-300"
                              >
                                {dayAtt.mark}
                                <X className="h-2.5 w-2.5 opacity-70" />
                              </button>
                            )}
                          </div>

                          {/* Quick Grade & Attendance Buttons */}
                          <div className="flex items-center gap-1 shrink-0">
                            {([5, 4, 3, 2] as GradeValue[]).map((val) => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => handleQuickAddGrade(dateIso, val)}
                                title={`Поставить ${val} за ${formatShortDate(dateIso)}`}
                                className={`h-7 w-7 rounded border font-mono text-xs font-bold transition-all hover:brightness-125 ${getGradeSurfaceClass(
                                  val
                                )}`}
                              >
                                {val}
                              </button>
                            ))}

                            <span className="mx-0.5 text-slate-700">|</span>

                            {(['Н', 'У', 'Б'] as AttendanceMark[]).map((mark) => {
                              const isActive = dayAtt?.mark === mark;
                              return (
                                <button
                                  key={mark}
                                  type="button"
                                  onClick={() =>
                                    setAttendance(
                                      subject.id,
                                      dateIso,
                                      modalQuarter,
                                      isActive ? null : mark
                                    )
                                  }
                                  title={`Поставить «${mark}» за ${formatShortDate(dateIso)}`}
                                  className={`h-7 w-6 rounded border font-mono text-[11px] font-semibold transition-colors ${
                                    isActive
                                      ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                                      : 'border-slate-800 bg-[#111827] text-slate-400 hover:border-slate-600 hover:text-slate-200'
                                  }`}
                                >
                                  {mark}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Current vs Simulated comparison */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4">
                  <div className="text-xs text-slate-400">Текущий балл</div>
                  <div className="mt-1.5 flex items-baseline gap-2.5">
                    <span
                      className={`font-mono tabular-nums text-2xl font-bold ${getGradeTextClass(
                        baseStats.average
                      )}`}
                    >
                      {baseStats.average !== null ? baseStats.average.toFixed(2) : '—'}
                    </span>
                    {baseStats.projectedGrade !== null && (
                      <span className="text-xs text-slate-400">
                        итог <strong className="text-slate-200">{baseStats.projectedGrade}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/5 p-4">
                  <div className="flex items-center justify-between text-xs text-indigo-300">
                    <span>Прогноз «Что если?»</span>
                    {delta !== null && Math.abs(delta) >= 0.005 && (
                      <span
                        className={`font-mono tabular-nums font-medium ${
                          delta > 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {delta > 0 ? '+' : ''}
                        {delta.toFixed(2)}
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-2.5">
                    <span
                      className={`font-mono tabular-nums text-2xl font-bold ${getGradeTextClass(
                        simStats.average
                      )}`}
                    >
                      {simStats.average !== null ? simStats.average.toFixed(2) : '—'}
                    </span>
                    {simStats.projectedGrade !== null && (
                      <span
                        className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-xs font-semibold ${getGradeSurfaceClass(
                          simStats.projectedGrade
                        )}`}
                      >
                        Выходит {simStats.projectedGrade}
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4">
                  <div className="text-xs text-slate-400">Всего оценок</div>
                  <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
                    <span className="text-2xl font-bold text-slate-100">{simStats.count}</span>
                  </div>
                </div>
              </div>

              {/* Interactive Simulator */}
              <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      Симулятор будущих оценок
                    </h3>
                    <p className="text-xs text-slate-400">
                      Добавляй временные оценки, чтобы проверить, как изменится четвертной балл
                    </p>
                  </div>
                  {hypotheticals.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setHypotheticals([])}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Сбросить
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-400 mr-1">Тип работы:</span>
                  {state.settings.workTypes.map((wt) => (
                    <button
                      key={wt.id}
                      type="button"
                      onClick={() => setSelectedWorkTypeId(wt.id)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        selectedWorkType?.id === wt.id
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {wt.shortLabel}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-400 mr-1">Добавить в расчёт:</span>
                  {([5, 4, 3, 2] as GradeValue[]).map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => addHypothetical(val)}
                      className={`inline-flex items-center gap-1 rounded-md border px-3 py-1.5 font-mono text-sm font-semibold transition-all hover:brightness-125 whitespace-nowrap shrink-0 ${getGradeSurfaceClass(
                        val
                      )}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {val}
                    </button>
                  ))}
                </div>

                {hypotheticals.length > 0 && (
                  <div className="pt-2 border-t border-slate-800/80">
                    <div className="text-xs text-slate-400 mb-2">
                      Виртуальные оценки (кликни, чтобы убрать):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {hypotheticals.map((h) => (
                        <GradeTile
                          key={h.id}
                          value={h.value}
                          weight={h.weight}
                          title={`${h.workTypeLabel} (нажмите для удаления)`}
                          onClick={() => removeHypothetical(h.id)}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Automatic Advisor */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-200">Автоматический разбор</h3>

                {simStats.dropWarning && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                    <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>{simStats.dropWarning}</span>
                  </div>
                )}

                {simStats.safetySummary && !simStats.dropWarning && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{simStats.safetySummary}</span>
                  </div>
                )}

                {simStats.upgradeOptions.length > 0 && simStats.nextTargetGrade !== null && (
                  <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                      <TrendingUp className="h-4 w-4 text-indigo-400" />
                      <span>
                        Чтобы выйти на оценку{' '}
                        <strong className="font-mono text-white">{simStats.nextTargetGrade}</strong>{' '}
                        (порог {simStats.nextThreshold?.toFixed(2)}):
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {simStats.upgradeOptions.map((opt) => (
                        <div
                          key={opt.workTypeId}
                          className="flex items-center justify-between rounded-md border border-slate-800/80 bg-[#111827] px-3 py-2 text-xs"
                        >
                          <span className="text-slate-300">{opt.workTypeLabel}</span>
                          <span className="font-mono tabular-nums font-semibold text-emerald-400">
                            {opt.neededFives}× «5» → {opt.resultingAverage.toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Real Grades History */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-sm font-semibold text-slate-200">
                    Выставленные оценки ({realGrades.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('days')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-400 hover:text-indigo-300 transition-colors"
                  >
                    Поставить оценку по дням
                  </button>
                </div>

                {realGrades.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-800 py-6 text-center text-xs text-slate-500">
                    В этой четверти пока нет выставленных оценок по предмету
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-[#0B0F17]">
                    {realGrades.map((g) => {
                      const wt = state.settings.workTypes.find((w) => w.id === g.workTypeId);
                      const excluded = isGradeExcludedFromBalance(g, subject);
                      return (
                        <div
                          key={g.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <GradeTile value={g.value} weight={g.weight} size="sm" />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-200 truncate">
                                {wt?.label || 'Работа'}
                                {g.comment ? ` — ${g.comment}` : ''}
                              </div>
                              <div className="text-slate-500 font-mono tabular-nums">
                                {formatDateRu(g.date)}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              updateGrade(g.id, {
                                excludeFromBalance: getNextGradeExcludeFlag(g, subject),
                              })
                            }
                            className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors shrink-0 ${
                              excluded
                                ? 'border-slate-700 bg-[#111827] text-slate-400 hover:border-emerald-500/50 hover:text-emerald-300'
                                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                            }`}
                          >
                            {excluded ? 'Не учит.' : 'В балансе'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
