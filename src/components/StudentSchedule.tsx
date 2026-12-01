import React, { useState } from 'react';
import { Check, CalendarDays } from 'lucide-react';
import { useDiary } from '../context/DiaryContext';
import { DayOfWeek, Subject } from '../types/diary';
import { DAY_NAMES, getSchoolDayInfo } from '../utils/gradeMath';
import { WhatIfModal } from './WhatIfModal';

export const StudentSchedule: React.FC = () => {
  const { state, selectedQuarter, toggleHomework, setMode, setActiveTab } = useDiary();
  const [modalSubject, setModalSubject] = useState<Subject | null>(null);
  const todayInfo = getSchoolDayInfo(new Date());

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
          <p className="text-xs text-slate-400 mt-0.5">
            Понедельник – Суббота · активные домашние задания и кабинеты
          </p>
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

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {([1, 2, 3, 4, 5, 6] as DayOfWeek[]).map((day) => {
          const daySlots = state.schedule
            .filter((s) => s.dayOfWeek === day)
            .sort((a, b) => a.lessonNumber - b.lessonNumber);
          const isToday = !todayInfo.isSunday && todayInfo.dayOfWeek === day;

          return (
            <section
              key={day}
              className={`rounded-xl border bg-[#111827] overflow-hidden ${
                isToday ? 'border-indigo-500/50' : 'border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 bg-[#0E1420]">
                <h3 className="text-sm font-semibold text-slate-100">{DAY_NAMES[day]}</h3>
                <span className="text-xs font-mono tabular-nums text-slate-400">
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
                    const pendingHw = state.homework.filter(
                      (h) =>
                        h.subjectId === subj.id &&
                        h.quarter === selectedQuarter &&
                        !h.done
                    );

                    return (
                      <div key={slot.id} className="px-4 py-3 hover:bg-slate-800/25 transition-colors">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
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
                              className="text-sm font-medium text-slate-100 hover:text-indigo-300 truncate text-left"
                            >
                              {subj.name}
                            </button>
                          </div>
                          <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                            {slot.startTime} · к.{slot.room || subj.defaultRoom || '—'}
                          </span>
                        </div>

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
          onClose={() => setModalSubject(null)}
        />
      )}
    </div>
  );
};
