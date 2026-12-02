import React, { useMemo, useState } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { useDiary } from '../context/DiaryContext';
import { AttendanceMark, DayOfWeek, GradeValue, Subject } from '../types/diary';
import {
  addDaysToIso,
  DAY_NAMES,
  findQuarterForDate,
  formatDateRu,
  formatShortDate,
  getNextGradeExcludeFlag,
  getSchoolDayInfo,
  getTodayIsoDate,
  getWeekDaysList,
  getWeekStartMondayIso,
  isGradeExcludedFromBalance,
  isSubjectExcludedFromBalance,
} from '../utils/gradeMath';
import { GradeTile, getGradeSurfaceClass } from './GradeBadge';
import { WhatIfModal } from './WhatIfModal';

export const StudentSchedule: React.FC = () => {
  const {
    state,
    selectedQuarter,
    toggleHomework,
    addGrade,
    updateGrade,
    deleteGrade,
    setAttendance,
    setMode,
    setActiveTab,
  } = useDiary();

  const todayIso = getTodayIsoDate();
  const currentWeekMonday = useMemo(() => getWeekStartMondayIso(todayIso), [todayIso]);
  const [weekMondayIso, setWeekMondayIso] = useState<string>(currentWeekMonday);
  const [quickEditSlotKey, setQuickEditSlotKey] = useState<string | null>(null);
  const [quickBalanceMode, setQuickBalanceMode] = useState<'auto' | 'include' | 'exclude'>('auto');
  const [quickWorkTypeId, setQuickWorkTypeId] = useState<string>(
    state.settings.workTypes[state.settings.workTypes.length - 1]?.id ||
      state.settings.workTypes[0]?.id ||
      'homework'
  );
  const [modalSubject, setModalSubject] = useState<Subject | null>(null);

  const todayInfo = getSchoolDayInfo(new Date());
  const weekDays = useMemo(() => getWeekDaysList(weekMondayIso), [weekMondayIso]);
  const weekStartLabel = formatDateRu(weekDays[0].isoDate);
  const weekEndLabel = formatDateRu(weekDays[weekDays.length - 1].isoDate);

  const getSubjectById = (id: string) => state.subjects.find((s) => s.id === id);

  if (state.schedule.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-10 text-center max-w-lg mx-auto mt-6">
        <CalendarDays className="h-9 w-9 text-indigo-400 mx-auto mb-3" />
        <h2 className="text-lg font-semibold text-slate-100">Расписание ещё не настроено</h2>
        <p className="mt-2 text-sm text-slate-400">
          Перейди в конструктор расписания в Админке, чтобы расставить уроки с понедельника
          по субботу.
        </p>
        <button
          type="button"
          onClick={() => {
            setMode('admin');
            setActiveTab('admin-schedule');
          }}
          className="mt-5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 transition-colors"
        >
          Открыть конструктор расписания
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Расписание уроков на неделю</h2>
          <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
            {weekStartLabel} — {weekEndLabel} · оценки за день, ДЗ и клик по предмету для всех дат
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#111827] p-1">
            <button
              type="button"
              onClick={() => setWeekMondayIso((prev) => addDaysToIso(prev, -7))}
              className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
              title="Предыдущая неделя"
              aria-label="Предыдущая неделя"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setWeekMondayIso(currentWeekMonday)}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                weekMondayIso === currentWeekMonday
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Эта неделя
            </button>
            <button
              type="button"
              onClick={() => setWeekMondayIso((prev) => addDaysToIso(prev, 7))}
              className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
              title="Следующая неделя"
              aria-label="Следующая неделя"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setMode('admin');
              setActiveTab('admin-schedule');
            }}
            className="rounded-lg border border-slate-700 bg-[#111827] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            Редактировать в Админке
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {weekDays.map(({ dayOfWeek: day, isoDate: dayIso }) => {
          const daySlots = state.schedule
            .filter((s) => s.dayOfWeek === (day as DayOfWeek))
            .sort((a, b) => a.lessonNumber - b.lessonNumber);
          const isToday = dayIso === todayIso;
          const isCurrentWeekday = !todayInfo.isSunday && todayInfo.dayOfWeek === day && isToday;
          const dayQuarter = findQuarterForDate(
            dayIso,
            state.settings.quarters,
            selectedQuarter
          );

          return (
            <section
              key={day}
              className={`rounded-xl border bg-[#111827] overflow-hidden ${
                isCurrentWeekday || isToday ? 'border-indigo-500/50' : 'border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 bg-[#0E1420]">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-sm font-semibold text-slate-100">{DAY_NAMES[day]}</h3>
                  <span
                    className={`font-mono tabular-nums text-xs ${
                      isToday ? 'text-indigo-300 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {formatShortDate(dayIso)}
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                  {isToday ? 'Сегодня · ' : ''}
                  {daySlots.length} ур.
                </span>
              </div>

              {daySlots.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-500">Нет уроков</div>
              ) : (
                <div className="divide-y divide-slate-800/70">
                  {daySlots.map((slot) => {
                    const subj = getSubjectById(slot.subjectId);
                    if (!subj) return null;

                    const dayGrades = state.grades.filter(
                      (g) => g.subjectId === subj.id && g.date === dayIso
                    );
                    const dayAtt = state.attendance.find(
                      (a) => a.subjectId === subj.id && a.date === dayIso
                    );
                    const pendingHw = state.homework.filter(
                      (h) =>
                        h.subjectId === subj.id &&
                        h.quarter === dayQuarter &&
                        !h.done
                    );

                    const slotKey = `${slot.id}-${dayIso}`;
                    const isQuickOpen = quickEditSlotKey === slotKey;

                    return (
                      <div key={slot.id} className="px-4 py-3 hover:bg-slate-800/20 transition-colors">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono tabular-nums text-xs text-slate-500 w-4 shrink-0">
                              {slot.lessonNumber}.
                            </span>
                            <span
                              className="h-2 w-2 rounded-xs shrink-0"
                              style={{ backgroundColor: subj.color }}
                            />
                            <button
                              type="button"
                              onClick={() => setModalSubject(subj)}
                              title="Открыть все дни предмета"
                              className="text-sm font-medium text-slate-100 hover:text-indigo-300 truncate text-left transition-colors"
                            >
                              {subj.name}
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {dayGrades.map((g) => (
                              <GradeTile
                                key={g.id}
                                value={g.value}
                                size="sm"
                                title={`${
                                  state.settings.workTypes.find((w) => w.id === g.workTypeId)
                                    ?.label || 'Оценка'
                                } · ${formatShortDate(dayIso)}${
                                  g.comment ? ` (${g.comment})` : ''
                                }`}
                                onClick={() => setQuickEditSlotKey(isQuickOpen ? null : slotKey)}
                              />
                            ))}

                            {dayAtt && (
                              <span
                                className={`inline-flex h-6 min-w-6 px-1 items-center justify-center rounded border border-amber-500/40 bg-amber-500/15 font-mono text-[11px] font-semibold ${
                                  dayAtt.mark === 'Н'
                                    ? 'text-slate-300'
                                    : dayAtt.mark === 'Б'
                                      ? 'text-amber-300'
                                      : 'text-sky-300'
                                }`}
                              >
                                {dayAtt.mark}
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setQuickBalanceMode('auto');
                                setQuickEditSlotKey(isQuickOpen ? null : slotKey);
                              }}
                              title={`Поставить оценку за ${formatShortDate(dayIso)}`}
                              className={`inline-flex h-6 w-6 items-center justify-center rounded border text-xs transition-colors ${
                                isQuickOpen
                                  ? 'border-indigo-500 bg-indigo-600 text-white'
                                  : 'border-slate-800 bg-[#0B0F17] text-slate-400 hover:border-indigo-500/60 hover:text-indigo-300'
                              }`}
                            >
                              {isQuickOpen ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                            </button>
                          </div>
                        </div>

                        <div className="mt-1 pl-6 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500">
                          <span>
                            {slot.startTime}–{slot.endTime} · к.{slot.room || subj.defaultRoom || '—'}
                          </span>
                        </div>

                        {isQuickOpen && (
                          <div className="mt-2.5 ml-6 rounded-lg border border-indigo-500/35 bg-[#0B0F17] p-2.5 space-y-2">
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
                                      quarter: dayQuarter,
                                      date: dayIso,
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
                                        dayIso,
                                        dayQuarter,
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
                            </div>

                            {(dayGrades.length > 0 || dayAtt) && (
                              <div className="pt-1.5 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] text-slate-500">За день:</span>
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
                                {dayAtt && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAttendance(subj.id, dayIso, dayQuarter, null)
                                    }
                                    title="Снять отметку"
                                    className="inline-flex items-center gap-0.5 rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[11px] text-amber-300"
                                  >
                                    {dayAtt.mark}
                                    <X className="h-2.5 w-2.5 opacity-75" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {pendingHw.length > 0 && (
                          <div className="mt-2 pl-6 space-y-1">
                            {pendingHw.slice(0, 2).map((hw) => (
                              <button
                                key={hw.id}
                                type="button"
                                onClick={() => toggleHomework(hw.id)}
                                className="flex items-start gap-2 text-left text-xs text-slate-400 hover:text-slate-200 group"
                              >
                                <span className="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border border-slate-600 group-hover:border-indigo-400">
                                  {hw.done && <Check className="h-2.5 w-2.5" />}
                                </span>
                                <span className="line-clamp-2">{hw.text}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>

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
