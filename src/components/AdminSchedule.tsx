import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2, Clock } from 'lucide-react';
import { useDiary } from '../context/DiaryContext';
import { DayOfWeek } from '../types/diary';
import { DAY_NAMES, DAY_SHORT } from '../utils/gradeMath';

export const AdminSchedule: React.FC = () => {
  const {
    state,
    addScheduleSlot,
    updateScheduleSlot,
    deleteScheduleSlot,
    moveScheduleSlot,
    updateBell,
    setActiveTab,
  } = useDiary();

  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(1);
  const [newSubjectId, setNewSubjectId] = useState<string>(state.subjects[0]?.id || '');
  const [newRoom, setNewRoom] = useState<string>(state.subjects[0]?.defaultRoom || '');
  const [showBells, setShowBells] = useState<boolean>(false);

  const activeSubjectId =
    state.subjects.find((s) => s.id === newSubjectId)?.id || state.subjects[0]?.id || '';

  const daySlots = useMemo(() => {
    return state.schedule
      .filter((s) => s.dayOfWeek === selectedDay)
      .sort((a, b) => a.lessonNumber - b.lessonNumber);
  }, [state.schedule, selectedDay]);

  const nextLessonNumber =
    daySlots.length > 0 ? Math.max(...daySlots.map((s) => s.lessonNumber)) + 1 : 1;

  const defaultBell = state.settings.bells.find(
    (b) => b.lessonNumber === nextLessonNumber
  ) || {
    lessonNumber: nextLessonNumber,
    startTime: '14:25',
    endTime: '15:10',
  };

  const [startTime, setStartTime] = useState<string>(defaultBell.startTime);
  const [endTime, setEndTime] = useState<string>(defaultBell.endTime);

  const handleSelectSubjectForAdd = (id: string) => {
    setNewSubjectId(id);
    const subj = state.subjects.find((s) => s.id === id);
    if (subj) setNewRoom(subj.defaultRoom);
  };

  const handleDayChange = (day: DayOfWeek) => {
    setSelectedDay(day);
    const slots = state.schedule.filter((s) => s.dayOfWeek === day);
    const nextNum = slots.length > 0 ? Math.max(...slots.map((s) => s.lessonNumber)) + 1 : 1;
    const bell = state.settings.bells.find((b) => b.lessonNumber === nextNum);
    if (bell) {
      setStartTime(bell.startTime);
      setEndTime(bell.endTime);
    }
  };

  const handleAddLesson = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubjectId) return;
    const subj = state.subjects.find((s) => s.id === activeSubjectId);
    const bell = state.settings.bells.find((b) => b.lessonNumber === nextLessonNumber);

    addScheduleSlot({
      dayOfWeek: selectedDay,
      lessonNumber: nextLessonNumber,
      startTime: startTime || bell?.startTime || '08:30',
      endTime: endTime || bell?.endTime || '09:15',
      subjectId: activeSubjectId,
      room: newRoom.trim() || subj?.defaultRoom || '—',
    });

    const followingBell = state.settings.bells.find(
      (b) => b.lessonNumber === nextLessonNumber + 1
    );
    if (followingBell) {
      setStartTime(followingBell.startTime);
      setEndTime(followingBell.endTime);
    }
  };

  if (state.subjects.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-8 text-center max-w-lg mx-auto mt-6">
        <h2 className="text-lg font-semibold text-slate-100">Нет предметов</h2>
        <p className="mt-2 text-sm text-slate-400">
          Сначала добавь предметы во вкладке «Предметы, веса и четверти».
        </p>
        <button
          type="button"
          onClick={() => setActiveTab('admin-settings')}
          className="mt-5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 transition-colors"
        >
          Добавить предметы
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Админка: Конструктор расписания
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Настрой уроки по дням недели, время звонков и кабинеты
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowBells((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#111827] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
        >
          <Clock className="h-3.5 w-3.5 text-indigo-400" />
          {showBells ? 'Скрыть звонки' : 'Настроить звонки'}
        </button>
      </div>

      {/* Optional Bell Schedule Editor */}
      {showBells && (
        <section className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="text-sm font-semibold text-slate-100 mb-3">
            Расписание звонков (подставляется автоматически)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {state.settings.bells.map((bell) => (
              <div
                key={bell.lessonNumber}
                className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0B0F17] p-2.5"
              >
                <span className="font-mono text-xs text-slate-400 w-10 shrink-0">
                  {bell.lessonNumber} ур.
                </span>
                <input
                  type="time"
                  value={bell.startTime}
                  onChange={(e) =>
                    updateBell(bell.lessonNumber, { startTime: e.target.value })
                  }
                  className="rounded border border-slate-800 bg-[#111827] px-1.5 py-1 font-mono text-xs text-slate-100 w-full"
                />
                <span className="text-slate-600">–</span>
                <input
                  type="time"
                  value={bell.endTime}
                  onChange={(e) =>
                    updateBell(bell.lessonNumber, { endTime: e.target.value })
                  }
                  className="rounded border border-slate-800 bg-[#111827] px-1.5 py-1 font-mono text-xs text-slate-100 w-full"
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Day Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-[#111827] p-1.5">
        {([1, 2, 3, 4, 5, 6] as DayOfWeek[]).map((d) => {
          const count = state.schedule.filter((s) => s.dayOfWeek === d).length;
          return (
            <button
              key={d}
              type="button"
              onClick={() => handleDayChange(d)}
              className={`flex-1 min-w-[90px] rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedDay === d
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
              }`}
            >
              <span className="hidden sm:inline">{DAY_NAMES[d]}</span>
              <span className="sm:hidden">{DAY_SHORT[d]}</span>
              <span className="ml-1.5 font-mono opacity-75">({count})</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Lesson List for Selected Day */}
        <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
          <div className="border-b border-slate-800 px-5 py-4 flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-100">
              {DAY_NAMES[selectedDay]}
            </h3>
            <span className="text-xs font-mono text-slate-400">
              {daySlots.length} ур.
            </span>
          </div>

          {daySlots.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              На {DAY_NAMES[selectedDay].toLowerCase()} уроков пока нет — добавь их справа
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {daySlots.map((slot, index) => (
                <div
                  key={slot.id}
                  className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-5 py-3 hover:bg-slate-800/20"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="font-mono text-xs text-slate-500 w-5 shrink-0">
                      {slot.lessonNumber}.
                    </span>

                    <select
                      value={slot.subjectId}
                      onChange={(e) => {
                        const subj = state.subjects.find((s) => s.id === e.target.value);
                        updateScheduleSlot(slot.id, {
                          subjectId: e.target.value,
                          room: subj?.defaultRoom || slot.room,
                        });
                      }}
                      className="rounded-lg border border-slate-800 bg-[#0B0F17] px-2.5 py-1.5 text-sm font-medium text-slate-100 focus:border-indigo-500 focus:outline-none min-w-[140px]"
                    >
                      {state.subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center gap-1.5 font-mono text-xs">
                      <input
                        type="time"
                        value={slot.startTime}
                        onChange={(e) =>
                          updateScheduleSlot(slot.id, { startTime: e.target.value })
                        }
                        className="rounded border border-slate-800 bg-[#0B0F17] px-1.5 py-1 text-slate-200 w-24"
                      />
                      <span className="text-slate-600">–</span>
                      <input
                        type="time"
                        value={slot.endTime}
                        onChange={(e) =>
                          updateScheduleSlot(slot.id, { endTime: e.target.value })
                        }
                        className="rounded border border-slate-800 bg-[#0B0F17] px-1.5 py-1 text-slate-200 w-24"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="text"
                      value={slot.room}
                      onChange={(e) =>
                        updateScheduleSlot(slot.id, { room: e.target.value })
                      }
                      placeholder="Каб."
                      className="w-16 rounded border border-slate-800 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-200 text-center"
                    />
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => moveScheduleSlot(slot.id, 'up')}
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-30"
                      title="Переместить выше"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === daySlots.length - 1}
                      onClick={() => moveScheduleSlot(slot.id, 'down')}
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-30"
                      title="Переместить ниже"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteScheduleSlot(slot.id)}
                      className="rounded p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                      title="Удалить урок"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Add Lesson Form */}
        <form
          onSubmit={handleAddLesson}
          className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4"
        >
          <h3 className="text-base font-semibold text-slate-100">
            Добавить урок #{nextLessonNumber} в {DAY_NAMES[selectedDay].toLowerCase()}
          </h3>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Предмет</label>
            <select
              value={activeSubjectId}
              onChange={(e) => handleSelectSubjectForAdd(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
            >
              {state.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Начало</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-2.5 py-2 font-mono text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Конец</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-2.5 py-2 font-mono text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Кабинет</label>
              <input
                type="text"
                value={newRoom}
                onChange={(e) => setNewRoom(e.target.value)}
                placeholder="304"
                className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-2.5 py-2 font-mono text-xs text-slate-100"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Добавить урок
          </button>
        </form>
      </div>
    </div>
  );
};
