import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  Clock,
  Plus,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useDiary } from '../context/DiaryContext';
import { AttendanceMark, DayOfWeek, GradeValue, Subject } from '../types/diary';
import {
  calculateQuarterSummary,
  calculateSubjectStats,
  DAY_NAMES,
  DAY_SHORT,
  findQuarterForDate,
  formatDateRu,
  formatShortDate,
  getLessonStatus,
  getNextGradeExcludeFlag,
  getSchoolDayInfo,
  getTodayIsoDate,
  getWeekDaysList,
  getWeekStartMondayIso,
  isGradeExcludedFromBalance,
  isSubjectExcludedFromBalance,
} from '../utils/gradeMath';
import { GradeTile, getGradeSurfaceClass, getGradeTextClass } from './GradeBadge';
import { WhatIfModal } from './WhatIfModal';

export const StudentOverview: React.FC = () => {
  const {
    state,
    selectedQuarter,
    setActiveTab,
    setMode,
    toggleHomework,
    addGrade,
    updateGrade,
    deleteGrade,
    setAttendance,
    loadDemoData,
  } = useDiary();

  const now = new Date();
  const todayInfo = getSchoolDayInfo(now);
  const [viewDay, setViewDay] = useState<DayOfWeek>(todayInfo.dayOfWeek);
  const [modalSubject, setModalSubject] = useState<Subject | null>(null);
  const [modalInitialTab, setModalInitialTab] = useState<'days' | 'whatif'>('days');
  const [quickSlotId, setQuickSlotId] = useState<string | null>(null);
  const [quickBalanceMode, setQuickBalanceMode] = useState<'auto' | 'include' | 'exclude'>('auto');
  const [quickWorkTypeId, setQuickWorkTypeId] = useState<string>(
    state.settings.workTypes[state.settings.workTypes.length - 1]?.id ||
      state.settings.workTypes[0]?.id ||
      'homework'
  );

  const openSubjectModal = (subj: Subject, tab: 'days' | 'whatif' = 'days') => {
    setModalInitialTab(tab);
    setModalSubject(subj);
  };

  const todayIso = getTodayIsoDate(now);
  const weekDays = useMemo(
    () => getWeekDaysList(getWeekStartMondayIso(todayIso)),
    [todayIso]
  );
  const viewDayIso =
    weekDays.find((d) => d.dayOfWeek === viewDay)?.isoDate || todayIso;
  const viewDayQuarter = findQuarterForDate(
    viewDayIso,
    state.settings.quarters,
    selectedQuarter
  );

  const quarterSummary = useMemo(
    () =>
      calculateQuarterSummary(
        state.subjects,
        state.grades,
        selectedQuarter,
        state.settings
      ),
    [state.subjects, state.grades, selectedQuarter, state.settings]
  );

  const lessonStatus = useMemo(
    () => getLessonStatus(state.schedule, viewDay, now),
    [state.schedule, viewDay]
  );

  const subjectStatsList = useMemo(() => {
    return state.subjects.map((subj) => {
      const subGrades = state.grades.filter(
        (g) => g.subjectId === subj.id && g.quarter === selectedQuarter
      );
      return {
        subject: subj,
        stats: calculateSubjectStats(subGrades, state.settings),
      };
    });
  }, [state.subjects, state.grades, selectedQuarter, state.settings]);

  // Subjects needing attention (borderline or below target or < 4)
  const attentionSubjects = useMemo(() => {
    return subjectStatsList
      .filter(
        ({ subject, stats }) =>
          stats.average !== null &&
          (stats.dropWarning !== null ||
            (stats.projectedGrade !== null && stats.projectedGrade < subject.targetGrade))
      )
      .slice(0, 4);
  }, [subjectStatsList]);

  const recentGrades = useMemo(() => {
    return state.grades
      .filter((g) => g.quarter === selectedQuarter)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6);
  }, [state.grades, selectedQuarter]);

  const activeHomework = useMemo(() => {
    return state.homework
      .filter((h) => h.quarter === selectedQuarter)
      .sort((a, b) => Number(a.done) - Number(b.done) || a.dueDate.localeCompare(b.dueDate));
  }, [state.homework, selectedQuarter]);

  const pendingHwCount = activeHomework.filter((h) => !h.done).length;

  const getSubjectById = (id: string) => state.subjects.find((s) => s.id === id);

  if (state.subjects.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-10 text-center max-w-xl mx-auto mt-8">
        <BookOpen className="h-10 w-10 text-indigo-400 mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-slate-100">Дневник пока пуст</h2>
        <p className="mt-2 text-sm text-slate-400">
          Добавь предметы и расписание в Админке или загрузи готовый учебный шаблон, чтобы
          сразу увидеть расчёт баллов и прогнозы.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              setMode('admin');
              setActiveTab('admin-settings');
            }}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 transition-colors whitespace-nowrap"
          >
            Настроить в Админке
          </button>
          <button
            type="button"
            onClick={loadDemoData}
            className="rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            Загрузить пример дневника
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 4-column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="text-xs text-slate-400">Средний балл (взвешенный)</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span
              className={`font-mono tabular-nums text-3xl font-bold ${getGradeTextClass(
                quarterSummary.overallGPA
              )}`}
            >
              {quarterSummary.overallGPA !== null
                ? quarterSummary.overallGPA.toFixed(2)
                : '—'}
            </span>
            <span className="text-xs text-slate-400 font-mono tabular-nums">
              {quarterSummary.totalGrades} оценок
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {state.settings.quarters[selectedQuarter].label} · по {quarterSummary.subjectsCount}{' '}
            предм.
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="text-xs text-slate-400">Выходит в четверти</div>
          <div className="mt-2 flex items-baseline gap-3 font-mono tabular-nums">
            <span className="text-3xl font-bold text-slate-100">
              {quarterSummary.projectedGPA !== null
                ? quarterSummary.projectedGPA.toFixed(2)
                : '—'}
            </span>
            <span className="text-xs text-slate-400">итоговый балл</span>
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs font-mono tabular-nums">
            <span className="text-emerald-400">{quarterSummary.countFives} пятёрок</span>
            <span className="text-slate-600">·</span>
            <span className="text-sky-400">{quarterSummary.countFours} четвёрок</span>
            {quarterSummary.countRisk > 0 && (
              <>
                <span className="text-slate-600">·</span>
                <span className="text-amber-400">{quarterSummary.countRisk} риск</span>
              </>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="text-xs text-slate-400">
            {viewDay === todayInfo.dayOfWeek && !todayInfo.isSunday
              ? lessonStatus.activeSlot
                ? 'Идёт урок сейчас'
                : lessonStatus.nextSlot
                  ? 'Следующий урок'
                  : 'Уроки на сегодня'
              : `Расписание (${DAY_SHORT[viewDay]})`}
          </div>
          {lessonStatus.activeSlot ? (
            <>
              <div className="mt-2 text-lg font-semibold text-slate-100 truncate">
                {getSubjectById(lessonStatus.activeSlot.subjectId)?.name || 'Урок'}
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs text-emerald-400 font-mono tabular-nums">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                <span>
                  До конца {lessonStatus.minutesRemaining} мин · каб.{' '}
                  {lessonStatus.activeSlot.room || '—'}
                </span>
              </div>
            </>
          ) : lessonStatus.nextSlot ? (
            <>
              <div className="mt-2 text-lg font-semibold text-slate-100 truncate">
                {getSubjectById(lessonStatus.nextSlot.subjectId)?.name || 'Урок'}
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs text-sky-400 font-mono tabular-nums">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                <span>
                  В {lessonStatus.nextSlot.startTime} · каб.{' '}
                  {lessonStatus.nextSlot.room || '—'}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="mt-2 text-lg font-semibold text-slate-200">
                {lessonStatus.daySlots.length > 0
                  ? `${lessonStatus.daySlots.length} уроков по плану`
                  : 'Выходной / нет уроков'}
              </div>
              <div className="mt-2 text-xs text-slate-500">
                {lessonStatus.daySlots.length > 0
                  ? `${lessonStatus.daySlots[0].startTime} – ${
                      lessonStatus.daySlots[lessonStatus.daySlots.length - 1].endTime
                    }`
                  : 'Можно отдохнуть или проверить оценки'}
              </div>
            </>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="text-xs text-slate-400">Домашние задания</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono tabular-nums text-3xl font-bold text-slate-100">
              {pendingHwCount}
            </span>
            <span className="text-xs text-slate-400 font-mono tabular-nums">
              из {activeHomework.length} активных
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {pendingHwCount === 0
              ? 'Все задания выполнены'
              : 'Осталось выполнить к урокам'}
          </div>
        </div>
      </div>

      {/* Main 2-column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Day Schedule & Homework */}
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Уроки: {DAY_NAMES[viewDay]}{' '}
                  <span className="font-mono text-sm font-normal text-indigo-300">
                    · {formatDateRu(viewDayIso)}
                  </span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {todayInfo.isSunday && viewDay === 1
                    ? 'Сегодня воскресенье · показано расписание на понедельник'
                    : 'Оценки за этот день, время и задания (нажми на предмет для всех дат)'}
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-lg bg-[#0B0F17] p-1 border border-slate-800/80">
                {([1, 2, 3, 4, 5, 6] as DayOfWeek[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setViewDay(d)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      viewDay === d
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {DAY_SHORT[d]}
                  </button>
                ))}
              </div>
            </div>

            {lessonStatus.daySlots.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                На этот день уроки не назначены.{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('admin');
                    setActiveTab('admin-schedule');
                  }}
                  className="text-indigo-400 hover:underline font-medium"
                >
                  Настроить в Админке
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {lessonStatus.daySlots.map((slot) => {
                  const subj = getSubjectById(slot.subjectId);
                  if (!subj) return null;
                  const subGrades = state.grades.filter(
                    (g) => g.subjectId === subj.id && g.quarter === selectedQuarter
                  );
                  const stats = calculateSubjectStats(subGrades, state.settings);
                  const isCurrent =
                    viewDay === todayInfo.dayOfWeek &&
                    !todayInfo.isSunday &&
                    lessonStatus.activeSlot?.id === slot.id;
                  const subjectHw = activeHomework.filter(
                    (h) => h.subjectId === subj.id && !h.done
                  );
                  const dayGrades = state.grades.filter(
                    (g) => g.subjectId === subj.id && g.date === viewDayIso
                  );
                  const dayAtt = state.attendance.find(
                    (a) => a.subjectId === subj.id && a.date === viewDayIso
                  );
                  const isQuickOpen = quickSlotId === slot.id;

                  return (
                    <div
                      key={slot.id}
                      className={`px-5 py-3.5 transition-colors hover:bg-slate-800/30 ${
                        isCurrent ? 'bg-indigo-500/8' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-start gap-3.5 min-w-0">
                          <div className="w-7 text-center font-mono tabular-nums text-xs text-slate-500 pt-0.5 shrink-0">
                            {slot.lessonNumber}
                          </div>
                          <div className="w-24 font-mono tabular-nums text-xs text-slate-400 pt-0.5 shrink-0">
                            {slot.startTime}–{slot.endTime}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2 w-2 rounded-xs shrink-0"
                                style={{ backgroundColor: subj.color }}
                              />
                              <button
                                type="button"
                                onClick={() => openSubjectModal(subj, 'days')}
                                title="Открыть все дни предмета"
                                className="font-medium text-sm text-slate-100 hover:text-indigo-300 transition-colors truncate text-left"
                              >
                                {subj.name}
                              </button>
                              {isCurrent && (
                                <span className="text-xs font-medium text-emerald-400 shrink-0">
                                  Сейчас
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 truncate">
                              Каб. {slot.room || subj.defaultRoom || '—'}
                              {subj.teacher ? ` · ${subj.teacher}` : ''}
                            </div>
                            {subjectHw.length > 0 && (
                              <div className="mt-1.5 text-xs text-slate-300 line-clamp-1">
                                ДЗ: {subjectHw[0].text}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <div className="flex items-center gap-1">
                            {dayGrades.map((g) => (
                              <GradeTile
                                key={g.id}
                                value={g.value}
                                size="sm"
                                title={`Оценка за ${formatShortDate(viewDayIso)}`}
                                onClick={() => setQuickSlotId(isQuickOpen ? null : slot.id)}
                              />
                            ))}
                            {dayAtt && (
                              <span className="inline-flex h-6 min-w-6 px-1 items-center justify-center rounded border border-amber-500/40 bg-amber-500/15 font-mono text-[11px] font-semibold text-amber-300">
                                {dayAtt.mark}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setQuickBalanceMode('auto');
                                setQuickSlotId(isQuickOpen ? null : slot.id);
                              }}
                              title={`Поставить оценку за ${formatShortDate(viewDayIso)}`}
                              className={`inline-flex h-6 w-6 items-center justify-center rounded border text-xs transition-colors ${
                                isQuickOpen
                                  ? 'border-indigo-500 bg-indigo-600 text-white'
                                  : 'border-slate-800 bg-[#0B0F17] text-slate-400 hover:border-indigo-500/60 hover:text-indigo-300'
                              }`}
                            >
                              {isQuickOpen ? (
                                <X className="h-3 w-3" />
                              ) : (
                                <Plus className="h-3 w-3" />
                              )}
                            </button>
                          </div>

                          {stats.average !== null && (
                            <button
                              type="button"
                              onClick={() => openSubjectModal(subj, 'whatif')}
                              className="text-right group pl-1 border-l border-slate-800"
                              title="Открыть прогноз «Что если?»"
                            >
                              <div
                                className={`font-mono tabular-nums text-sm font-semibold ${getGradeTextClass(
                                  stats.average
                                )} group-hover:underline`}
                              >
                                {stats.average.toFixed(2)}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                итог {stats.projectedGrade}
                              </div>
                            </button>
                          )}
                        </div>
                      </div>

                      {isQuickOpen && (
                        <div className="mt-3 ml-10 sm:ml-36 rounded-lg border border-indigo-500/35 bg-[#0B0F17] p-2.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1">
                              {state.settings.workTypes.map((wt) => (
                                <button
                                  key={wt.id}
                                  type="button"
                                  onClick={() => setQuickWorkTypeId(wt.id)}
                                  className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                    quickWorkTypeId === wt.id
                                      ? 'bg-indigo-600 text-white'
                                      : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {wt.shortLabel}
                                </button>
                              ))}
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setQuickBalanceMode((prev) => {
                                  const currentCount =
                                    prev === 'auto'
                                      ? !isSubjectExcludedFromBalance(subj)
                                      : prev === 'include';
                                  return currentCount ? 'exclude' : 'include';
                                })
                              }
                              className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                (
                                  quickBalanceMode === 'auto'
                                    ? !isSubjectExcludedFromBalance(subj)
                                    : quickBalanceMode === 'include'
                                )
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                                  : 'border-slate-700 bg-[#111827] text-slate-400'
                              }`}
                            >
                              {(
                                quickBalanceMode === 'auto'
                                  ? !isSubjectExcludedFromBalance(subj)
                                  : quickBalanceMode === 'include'
                              )
                                ? '₽ В баланс'
                                : '₽ Без опл.'}
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {([5, 4, 3, 2] as GradeValue[]).map((val) => (
                              <button
                                key={val}
                                type="button"
                                onClick={() =>
                                  addGrade({
                                    subjectId: subj.id,
                                    value: val,
                                    workTypeId: quickWorkTypeId,
                                    weight: 2,
                                    quarter: viewDayQuarter,
                                    date: viewDayIso,
                                    excludeFromBalance:
                                      quickBalanceMode === 'auto'
                                        ? undefined
                                        : quickBalanceMode === 'exclude',
                                  })
                                }
                                className={`h-7 w-8 rounded border font-mono text-xs font-bold transition-all hover:brightness-125 ${getGradeSurfaceClass(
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
                                    setAttendance(
                                      subj.id,
                                      viewDayIso,
                                      viewDayQuarter,
                                      active ? null : mark
                                    )
                                  }
                                  className={`h-7 w-7 rounded border font-mono text-[11px] font-semibold transition-colors ${
                                    active
                                      ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                                      : 'border-slate-700 bg-[#111827] text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {mark}
                                </button>
                              );
                            })}

                            {dayGrades.length > 0 && (
                              <div className="ml-auto flex flex-wrap items-center gap-1">
                                {dayGrades.map((g) => {
                                  const excluded = isGradeExcludedFromBalance(g, subj);
                                  return (
                                    <div
                                      key={g.id}
                                      className={`inline-flex items-center rounded border font-mono text-[11px] font-bold overflow-hidden ${getGradeSurfaceClass(
                                        g.value
                                      )}`}
                                    >
                                      <span className="px-1.5 py-0.5">{g.value}</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateGrade(g.id, {
                                            excludeFromBalance: getNextGradeExcludeFlag(
                                              g,
                                              subj
                                            ),
                                          })
                                        }
                                        title={
                                          excluded
                                            ? 'Не учитывается в балансе (нажми, чтобы учитывать)'
                                            : 'Учитывается в балансе (нажми, чтобы исключить)'
                                        }
                                        className={`border-l border-current/20 px-1 py-0.5 text-[10px] ${
                                          excluded
                                            ? 'opacity-45 line-through'
                                            : 'bg-emerald-500/20 text-emerald-200'
                                        }`}
                                      >
                                        ₽
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => deleteGrade(g.id)}
                                        title="Удалить оценку"
                                        className="border-l border-current/20 px-1 py-0.5 opacity-75 hover:opacity-100"
                                      >
                                        <X className="h-2.5 w-2.5" />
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
                  );
                })}
              </div>
            )}
          </section>

          {/* Homework Checklist */}
          <section className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Домашние задания
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Отмечай выполненные задания в один клик
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMode('admin');
                  setActiveTab('admin-grades');
                }}
                className="text-xs font-medium text-indigo-400 hover:text-indigo-300 transition-colors whitespace-nowrap"
              >
                + Добавить в Админке
              </button>
            </div>

            {activeHomework.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                В этой четверти пока нет добавленных домашних заданий
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {activeHomework.slice(0, 6).map((hw) => {
                  const subj = getSubjectById(hw.subjectId);
                  const isOverdue = !hw.done && hw.dueDate < todayIso;
                  return (
                    <label
                      key={hw.id}
                      className="flex items-start gap-3 px-5 py-3 cursor-pointer hover:bg-slate-800/25 transition-colors"
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={hw.done}
                        onClick={() => toggleHomework(hw.id)}
                        className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition-colors ${
                          hw.done
                            ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                            : 'border-slate-600 bg-[#0B0F17] hover:border-indigo-400'
                        }`}
                      >
                        {hw.done && <Check className="h-3 w-3 stroke-[3]" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-medium text-slate-200">
                            {subj?.name || 'Предмет'}
                          </span>
                          <span className="text-slate-600">·</span>
                          <span
                            className={`font-mono tabular-nums ${
                              isOverdue ? 'text-rose-400' : 'text-slate-400'
                            }`}
                          >
                            до {formatDateRu(hw.dueDate)}
                          </span>
                        </div>
                        <p
                          className={`mt-0.5 text-sm ${
                            hw.done ? 'line-through text-slate-500' : 'text-slate-200'
                          }`}
                        >
                          {hw.text}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right: Forecast / Risk Advisor & Recent Grades */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Автопрогноз и зоны роста
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Нажми на предмет для симулятора «Что если?»
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('grades')}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-400 hover:text-indigo-300 transition-colors whitespace-nowrap"
              >
                Все предметы
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {attentionSubjects.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                По всем предметам стабильные результаты без рисков снижения
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {attentionSubjects.map(({ subject, stats }) => {
                  const bestOption = stats.upgradeOptions[0];
                  return (
                    <button
                      key={subject.id}
                      type="button"
                      onClick={() => openSubjectModal(subject, 'whatif')}
                      className="w-full text-left px-5 py-3.5 hover:bg-slate-800/30 transition-colors block"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-2.5 w-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: subject.color }}
                          />
                          <span className="font-medium text-sm text-slate-100 truncate">
                            {subject.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-mono tabular-nums text-sm font-bold ${getGradeTextClass(
                              stats.average
                            )}`}
                          >
                            {stats.average?.toFixed(2)}
                          </span>
                          {stats.projectedGrade !== null && (
                            <span
                              className={`rounded border px-1.5 py-0.5 font-mono text-xs font-semibold ${getGradeSurfaceClass(
                                stats.projectedGrade
                              )}`}
                            >
                              {stats.projectedGrade}
                            </span>
                          )}
                        </div>
                      </div>

                      {stats.dropWarning && (
                        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-amber-400">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>{stats.dropWarning}</span>
                        </div>
                      )}

                      {bestOption && stats.nextTargetGrade !== null && (
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                          <TrendingUp className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                          <span>
                            До {stats.nextTargetGrade}: {bestOption.neededFives}× «5» (
                            {bestOption.workTypeLabel.toLowerCase()})
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Recent Grades */}
          <section className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-100">Последние оценки</h2>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {state.settings.quarters[selectedQuarter].label}
              </span>
            </div>

            {recentGrades.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                В этой четверти ещё нет оценок
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {recentGrades.map((g) => {
                  const subj = getSubjectById(g.subjectId);
                  const wt = state.settings.workTypes.find((w) => w.id === g.workTypeId);
                  return (
                    <div
                      key={g.id}
                      onClick={() => subj && openSubjectModal(subj, 'days')}
                      className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-800/25 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-100 truncate">
                          {subj?.name || 'Предмет'}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5 truncate">
                          {wt?.label || 'Оценка'}
                          <span className="mx-1.5 text-slate-600">·</span>
                          <span className="font-mono tabular-nums">
                            {formatDateRu(g.date)}
                          </span>
                          {g.comment ? ` · ${g.comment}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {g.value === 5 ? (
                          <TrendingUp className="h-3.5 w-3.5 text-emerald-500/70" />
                        ) : g.value <= 3 ? (
                          <TrendingDown className="h-3.5 w-3.5 text-amber-500/70" />
                        ) : null}
                        <GradeTile value={g.value} weight={g.weight} size="md" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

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
