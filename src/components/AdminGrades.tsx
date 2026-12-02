import React, { useEffect, useMemo, useState } from 'react';
import {
  BookPlus,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ListPlus,
  Plus,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { useDiary } from '../context/DiaryContext';
import { AttendanceMark, GradeValue, Subject } from '../types/diary';
import {
  addDaysToIso,
  DAY_NAMES,
  findQuarterForDate,
  formatDateRu,
  formatShortDate,
  getDayOfWeekFromIso,
  getNextGradeExcludeFlag,
  getTodayIsoDate,
  isGradeExcludedFromBalance,
  isSubjectExcludedFromBalance,
} from '../utils/gradeMath';
import { GradeTile, getGradeSurfaceClass } from './GradeBadge';
import { JournalGrid } from './JournalGrid';
import { WhatIfModal } from './WhatIfModal';

export const AdminGrades: React.FC = () => {
  const [viewMode, setViewMode] = useState<'journal' | 'day' | 'form'>('journal');
  const {
    state,
    selectedQuarter,
    addGrade,
    updateGrade,
    deleteGrade,
    setAttendance,
    addHomework,
    deleteHomework,
    toggleHomework,
    setActiveTab,
  } = useDiary();

  // Form mode state
  const [subjectId, setSubjectId] = useState<string>(state.subjects[0]?.id || '');
  const [gradeValue, setGradeValue] = useState<GradeValue>(5);
  const [workTypeId, setWorkTypeId] = useState<string>(
    state.settings.workTypes[state.settings.workTypes.length - 1]?.id ||
      state.settings.workTypes[0]?.id ||
      'control'
  );
  const [date, setDate] = useState<string>(getTodayIsoDate());
  const [comment, setComment] = useState<string>('');

  // Day mode state
  const [dayDate, setDayDate] = useState<string>(getTodayIsoDate());
  const [dayWorkTypeId, setDayWorkTypeId] = useState<string>(
    state.settings.workTypes[state.settings.workTypes.length - 1]?.id ||
      state.settings.workTypes[0]?.id ||
      'homework'
  );
  const [dayComment, setDayComment] = useState<string>('');
  const [dayBalanceMode, setDayBalanceMode] = useState<'auto' | 'include' | 'exclude'>('auto');
  const [modalSubject, setModalSubject] = useState<Subject | null>(null);

  // Homework form
  const [hwSubjectId, setHwSubjectId] = useState<string>(state.subjects[0]?.id || '');
  const [hwDueDate, setHwDueDate] = useState<string>(getTodayIsoDate());
  const [hwText, setHwText] = useState<string>('');

  const [historyFilterSubject, setHistoryFilterSubject] = useState<string>('all');

  const activeSubject =
    state.subjects.find((s) => s.id === subjectId) || state.subjects[0];
  const activeSubjectId = activeSubject?.id || '';
  const activeHwSubjectId =
    state.subjects.find((s) => s.id === hwSubjectId)?.id || state.subjects[0]?.id || '';

  const [formCountInBalance, setFormCountInBalance] = useState<boolean>(
    () => !isSubjectExcludedFromBalance(activeSubject)
  );

  useEffect(() => {
    setFormCountInBalance(!isSubjectExcludedFromBalance(activeSubject));
  }, [activeSubject?.id, activeSubject?.excludeFromBalance, activeSubject?.name]);

  const handleSubmitGrade = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubjectId) return;
    const targetDate = date || getTodayIsoDate();
    const targetQuarter = findQuarterForDate(
      targetDate,
      state.settings.quarters,
      selectedQuarter
    );
    const subjectDefaultCount = !isSubjectExcludedFromBalance(activeSubject);

    addGrade({
      subjectId: activeSubjectId,
      value: gradeValue,
      workTypeId,
      weight: 2,
      quarter: targetQuarter,
      date: targetDate,
      comment: comment.trim() || undefined,
      excludeFromBalance:
        formCountInBalance === subjectDefaultCount ? undefined : !formCountInBalance,
    });
    setComment('');
  };

  const handleSubmitHomework = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeHwSubjectId || !hwText.trim()) return;
    const due = hwDueDate || getTodayIsoDate();
    const q = findQuarterForDate(due, state.settings.quarters, selectedQuarter);
    addHomework({
      subjectId: activeHwSubjectId,
      text: hwText.trim(),
      dueDate: due,
      quarter: q,
      done: false,
    });
    setHwText('');
  };

  const filteredGrades = useMemo(() => {
    return state.grades
      .filter((g) => g.quarter === selectedQuarter)
      .filter((g) => historyFilterSubject === 'all' || g.subjectId === historyFilterSubject)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state.grades, selectedQuarter, historyFilterSubject]);

  const quarterHomework = useMemo(() => {
    return state.homework
      .filter((h) => h.quarter === selectedQuarter)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [state.homework, selectedQuarter]);

  // Day mode computations
  const dayOfWeek = getDayOfWeekFromIso(dayDate);
  const dayQuarter = findQuarterForDate(dayDate, state.settings.quarters, selectedQuarter);
  const daySlots = useMemo(() => {
    if (dayOfWeek === 0) return [];
    return state.schedule
      .filter((s) => s.dayOfWeek === dayOfWeek)
      .sort((a, b) => a.lessonNumber - b.lessonNumber);
  }, [state.schedule, dayOfWeek]);

  const scheduledSubjectIdsForDay = useMemo(
    () => new Set(daySlots.map((s) => s.subjectId)),
    [daySlots]
  );

  const otherSubjectsForDay = useMemo(
    () => state.subjects.filter((s) => !scheduledSubjectIdsForDay.has(s.id)),
    [state.subjects, scheduledSubjectIdsForDay]
  );

  const getSubjectById = (id: string) => state.subjects.find((s) => s.id === id);

  if (state.subjects.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-8 text-center max-w-lg mx-auto mt-6">
        <BookPlus className="h-9 w-9 text-indigo-400 mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-slate-100">Сначала добавь предметы</h2>
        <p className="mt-2 text-sm text-slate-400">
          Чтобы выставлять оценки и задания, создай список школьных предметов во вкладке
          настроек.
        </p>
        <button
          type="button"
          onClick={() => setActiveTab('admin-settings')}
          className="mt-5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 transition-colors"
        >
          Перейти к предметам
        </button>
      </div>
    );
  }

  const renderDaySubjectRow = (
    subj: Subject,
    lessonMeta?: { lessonNumber: number; startTime: string; room: string }
  ) => {
    const dayGrades = state.grades.filter(
      (g) => g.subjectId === subj.id && g.date === dayDate
    );
    const dayAtt = state.attendance.find(
      (a) => a.subjectId === subj.id && a.date === dayDate
    );

    return (
      <div
        key={lessonMeta ? `${subj.id}-${lessonMeta.lessonNumber}` : subj.id}
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-800/20 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          {lessonMeta && (
            <span className="font-mono tabular-nums text-xs text-slate-500 w-5 shrink-0">
              {lessonMeta.lessonNumber}.
            </span>
          )}
          <span
            className="h-2.5 w-2.5 rounded-xs shrink-0"
            style={{ backgroundColor: subj.color }}
          />
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => setModalSubject(subj)}
              title="Открыть все дни этого предмета"
              className="text-sm font-medium text-slate-100 hover:text-indigo-300 transition-colors truncate text-left block"
            >
              {subj.name}
            </button>
            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
              {lessonMeta
                ? `${lessonMeta.startTime} · каб. ${lessonMeta.room || subj.defaultRoom || '—'}`
                : subj.teacher || 'Вне расписания на этот день'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5 min-h-[28px]">
            {dayGrades.map((g) => {
              const excluded = isGradeExcludedFromBalance(g, subj);
              return (
                <div
                  key={g.id}
                  className={`inline-flex items-center rounded border font-mono text-xs font-bold overflow-hidden ${getGradeSurfaceClass(
                    g.value
                  )}`}
                >
                  <span className="px-1.5 py-0.5">{g.value}</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateGrade(g.id, {
                        excludeFromBalance: getNextGradeExcludeFlag(g, subj),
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
                    className="border-l border-current/20 px-1 py-0.5 opacity-70 hover:opacity-100 hover:bg-rose-500/20"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
            {dayAtt && (
              <button
                type="button"
                onClick={() => setAttendance(subj.id, dayDate, dayQuarter, null)}
                title="Снять отметку"
                className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-300"
              >
                {dayAtt.mark}
                <X className="h-2.5 w-2.5 opacity-70" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            {([5, 4, 3, 2] as GradeValue[]).map((val) => (
              <button
                key={val}
                type="button"
                onClick={() =>
                  addGrade({
                    subjectId: subj.id,
                    value: val,
                    workTypeId: dayWorkTypeId,
                    weight: 2,
                    quarter: dayQuarter,
                    date: dayDate,
                    comment: dayComment.trim() || undefined,
                    excludeFromBalance:
                      dayBalanceMode === 'auto'
                        ? undefined
                        : dayBalanceMode === 'exclude',
                  })
                }
                className={`h-8 w-8 rounded border font-mono text-xs font-bold transition-all hover:brightness-125 ${getGradeSurfaceClass(
                  val
                )}`}
              >
                {val}
              </button>
            ))}

            <span className="mx-0.5 text-slate-700">|</span>

            {(['Н', 'У', 'Б'] as AttendanceMark[]).map((mark) => {
              const active = dayAtt?.mark === mark;
              return (
                <button
                  key={mark}
                  type="button"
                  onClick={() =>
                    setAttendance(subj.id, dayDate, dayQuarter, active ? null : mark)
                  }
                  className={`h-8 w-7 rounded border font-mono text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                      : 'border-slate-700 bg-[#0B0F17] text-slate-400 hover:text-slate-200'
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
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Админка: Выставление оценок и ДЗ
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Выставляй оценки в таблице, за конкретный день или по каждому предмету отдельно
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#111827] p-1">
          <button
            type="button"
            onClick={() => setViewMode('journal')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === 'journal'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
            Таблица
          </button>
          <button
            type="button"
            onClick={() => setViewMode('day')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === 'day'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            За день
          </button>
          <button
            type="button"
            onClick={() => setViewMode('form')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === 'form'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ListPlus className="h-3.5 w-3.5" />
            Форма и ДЗ
          </button>
        </div>
      </div>

      {viewMode === 'journal' ? (
        <JournalGrid editable={true} />
      ) : viewMode === 'day' ? (
        <div className="space-y-5">
          {/* Day Picker & Defaults Bar */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0B0F17] p-0.5">
                  <button
                    type="button"
                    onClick={() => setDayDate((d) => addDaysToIso(d, -1))}
                    className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                    title="Предыдущий день"
                    aria-label="Предыдущий день"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="date"
                    value={dayDate}
                    onChange={(e) => e.target.value && setDayDate(e.target.value)}
                    className="bg-transparent px-2 py-1 font-mono text-xs text-slate-100 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setDayDate((d) => addDaysToIso(d, 1))}
                    className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                    title="Следующий день"
                    aria-label="Следующий день"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setDayDate(getTodayIsoDate())}
                  className="rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-slate-800 transition-colors"
                >
                  Сегодня
                </button>

                <span className="text-xs text-slate-400">
                  {dayOfWeek === 0 ? 'Воскресенье' : DAY_NAMES[dayOfWeek]}
                  <span className="mx-1.5 text-slate-600">·</span>
                  {state.settings.quarters[dayQuarter].label}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-400 mr-1">Тип:</span>
                {state.settings.workTypes.map((wt) => (
                  <button
                    key={wt.id}
                    type="button"
                    onClick={() => setDayWorkTypeId(wt.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      dayWorkTypeId === wt.id
                        ? 'bg-indigo-600 text-white'
                        : 'border border-slate-800 bg-[#0B0F17] text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {wt.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={dayComment}
                onChange={(e) => setDayComment(e.target.value)}
                placeholder="Комментарий к оценкам за этот день (необязательно)"
                className="flex-1 rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
              />
              <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0B0F17] p-1 shrink-0">
                {(
                  [
                    { id: 'auto', label: '₽ По предмету' },
                    { id: 'include', label: '+ В баланс' },
                    { id: 'exclude', label: '− Без опл.' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDayBalanceMode(opt.id)}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      dayBalanceMode === opt.id
                        ? opt.id === 'exclude'
                          ? 'bg-slate-700 text-slate-100'
                          : 'bg-emerald-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Scheduled Lessons for Selected Day */}
          <section className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
            <div className="border-b border-slate-800 px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-100">
                Уроки по расписанию · {formatShortDate(dayDate)}
              </h3>
              <span className="text-xs text-slate-500">
                Клик по названию предмета откроет все его дни
              </span>
            </div>

            {daySlots.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                На {dayOfWeek === 0 ? 'воскресенье' : DAY_NAMES[dayOfWeek].toLowerCase()} уроков в
                расписании нет
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {daySlots.map((slot) => {
                  const subj = getSubjectById(slot.subjectId);
                  if (!subj) return null;
                  return renderDaySubjectRow(subj, {
                    lessonNumber: slot.lessonNumber,
                    startTime: slot.startTime,
                    room: slot.room,
                  });
                })}
              </div>
            )}
          </section>

          {/* Remaining Subjects Not in This Day's Schedule */}
          {otherSubjectsForDay.length > 0 && (
            <section className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
              <div className="border-b border-slate-800 px-5 py-3.5">
                <h3 className="text-sm font-semibold text-slate-300">
                  Остальные предметы за {formatShortDate(dayDate)}
                </h3>
              </div>
              <div className="divide-y divide-slate-800/80">
                {otherSubjectsForDay.map((subj) => renderDaySubjectRow(subj))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Fast Grade Entry + Homework Entry */}
          <div className="lg:col-span-6 space-y-6">
            <form
              onSubmit={handleSubmitGrade}
              className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4"
            >
              <h3 className="text-base font-semibold text-slate-100">Выставить оценку</h3>

              {/* Subject Buttons */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs text-slate-400">Предмет</label>
                  {activeSubjectId && (
                    <button
                      type="button"
                      onClick={() => {
                        const subj = getSubjectById(activeSubjectId);
                        if (subj) setModalSubject(subj);
                      }}
                      className="text-xs text-indigo-400 hover:text-indigo-300"
                    >
                      Все дни предмета
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {state.subjects.map((subj) => (
                    <button
                      key={subj.id}
                      type="button"
                      onClick={() => setSubjectId(subj.id)}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors truncate ${
                        activeSubjectId === subj.id
                          ? 'border-indigo-500 bg-indigo-500/15 text-white'
                          : 'border-slate-800 bg-[#0B0F17] text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-xs shrink-0"
                        style={{ backgroundColor: subj.color }}
                      />
                      <span className="truncate">{subj.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Grade Value Buttons */}
              <div>
                <label className="block text-xs text-slate-400 mb-2">Оценка</label>
                <div className="grid grid-cols-4 gap-2.5">
                  {([5, 4, 3, 2] as GradeValue[]).map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setGradeValue(val)}
                      className={`h-12 rounded-lg border font-mono text-xl font-bold transition-all ${
                        gradeValue === val
                          ? `${getGradeSurfaceClass(val)} ring-2 ring-indigo-500/70`
                          : 'border-slate-800 bg-[#0B0F17] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              {/* Work Type */}
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Тип работы</label>
                <div className="flex flex-wrap gap-1.5">
                  {state.settings.workTypes.map((wt) => (
                    <button
                      key={wt.id}
                      type="button"
                      onClick={() => setWorkTypeId(wt.id)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        workTypeId === wt.id
                          ? 'bg-indigo-600 text-white'
                          : 'bg-[#0B0F17] border border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {wt.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              {/* Date & Comment */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Дата</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">
                    Комментарий (тема работы)
                  </label>
                  <input
                    type="text"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Напр.: Контрольная №3"
                    className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2.5 cursor-pointer hover:border-slate-700 transition-colors">
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    Учитывать эту оценку в балансе (₽)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {isSubjectExcludedFromBalance(activeSubject)
                      ? 'По умолчанию предмет без оплаты, но можно включить конкретную оценку'
                      : 'По умолчанию предмет оплачивается, при желании оценку можно исключить'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={formCountInBalance}
                  onChange={(e) => setFormCountInBalance(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-700 bg-[#111827] text-emerald-500 focus:ring-emerald-500"
                />
              </label>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 transition-colors"
              >
                <Plus className="h-4 w-4" />
                Выставить оценку {gradeValue}
              </button>
            </form>

            {/* Add Homework Form */}
            <form
              onSubmit={handleSubmitHomework}
              className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4"
            >
              <h3 className="text-base font-semibold text-slate-100">
                Добавить домашнее задание
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Предмет</label>
                  <select
                    value={activeHwSubjectId}
                    onChange={(e) => setHwSubjectId(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                  >
                    {state.subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Сдать до</label>
                  <input
                    type="date"
                    value={hwDueDate}
                    onChange={(e) => setHwDueDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Задание</label>
                <textarea
                  rows={2}
                  value={hwText}
                  onChange={(e) => setHwText(e.target.value)}
                  placeholder="Параграф, номера задач или страница учебника..."
                  className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!hwText.trim()}
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40 transition-colors"
              >
                Сохранить домашнее задание
              </button>
            </form>
          </div>

          {/* Right: Manage Existing Grades & Homework */}
          <div className="lg:col-span-6 space-y-6">
            <section className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-100">
                    Журнал оценок ({filteredGrades.length})
                  </h3>
                  <p className="text-xs text-slate-400">
                    {state.settings.quarters[selectedQuarter].label}
                  </p>
                </div>
                <select
                  value={historyFilterSubject}
                  onChange={(e) => setHistoryFilterSubject(e.target.value)}
                  className="rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="all">Все предметы</option>
                  {state.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              {filteredGrades.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  В этой четверти пока нет оценок по выбранному фильтру
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80 max-h-[420px] overflow-y-auto">
                  {filteredGrades.map((g) => {
                    const subj = getSubjectById(g.subjectId);
                    const wt = state.settings.workTypes.find((w) => w.id === g.workTypeId);
                    const excluded = isGradeExcludedFromBalance(g, subj);
                    return (
                      <div
                        key={g.id}
                        className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-800/25"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <GradeTile value={g.value} weight={g.weight} size="sm" />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => subj && setModalSubject(subj)}
                              className="text-sm font-medium text-slate-100 hover:text-indigo-300 truncate text-left block"
                            >
                              {subj?.name || 'Предмет'}
                            </button>
                            <div className="text-xs text-slate-400 truncate">
                              {wt?.shortLabel || 'Работа'} ·{' '}
                              <span className="font-mono tabular-nums">
                                {formatDateRu(g.date)}
                              </span>
                              {g.comment ? ` · ${g.comment}` : ''}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              updateGrade(g.id, {
                                excludeFromBalance: getNextGradeExcludeFlag(g, subj),
                              })
                            }
                            title={
                              excluded
                                ? 'Нажми, чтобы учитывать эту оценку в балансе'
                                : 'Нажми, чтобы не учитывать эту оценку в балансе'
                            }
                            className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                              excluded
                                ? 'border-slate-700 bg-[#0B0F17] text-slate-400 hover:border-emerald-500/50 hover:text-emerald-300'
                                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                            }`}
                          >
                            {excluded ? 'Не учит.' : 'В балансе'}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteGrade(g.id)}
                            className="rounded-md p-2 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400 transition-colors shrink-0"
                            title="Удалить оценку"
                            aria-label="Удалить оценку"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Homework Manager */}
            <section className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
              <div className="border-b border-slate-800 px-5 py-4">
                <h3 className="text-base font-semibold text-slate-100">
                  Список заданий ({quarterHomework.length})
                </h3>
              </div>
              {quarterHomework.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Нет домашних заданий
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80 max-h-[280px] overflow-y-auto">
                  {quarterHomework.map((hw) => {
                    const subj = getSubjectById(hw.subjectId);
                    return (
                      <div
                        key={hw.id}
                        className="flex items-start justify-between gap-3 px-5 py-3 hover:bg-slate-800/25"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => toggleHomework(hw.id)}
                              className={`inline-flex items-center gap-1 font-medium ${
                                hw.done ? 'text-emerald-400' : 'text-slate-300'
                              }`}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {subj?.name || 'Предмет'}
                            </button>
                            <span className="text-slate-600">·</span>
                            <span className="font-mono text-slate-400">
                              {formatDateRu(hw.dueDate)}
                            </span>
                          </div>
                          <p
                            className={`mt-1 text-xs ${
                              hw.done ? 'line-through text-slate-500' : 'text-slate-300'
                            }`}
                          >
                            {hw.text}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteHomework(hw.id)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400 transition-colors shrink-0"
                          title="Удалить задание"
                          aria-label="Удалить задание"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {modalSubject && (
        <WhatIfModal
          subject={modalSubject}
          quarter={selectedQuarter}
          initialTab="days"
          onClose={() => setModalSubject(null)}
        />
      )}
    </div>
  );
};
