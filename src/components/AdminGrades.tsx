import React, { useMemo, useState } from 'react';
import { Trash2, Plus, CheckCircle2, BookPlus, Table2, ListPlus } from 'lucide-react';
import { useDiary } from '../context/DiaryContext';
import { GradeValue, Quarter } from '../types/diary';
import { formatDateRu, getTodayIsoDate } from '../utils/gradeMath';
import { GradeTile, getGradeSurfaceClass } from './GradeBadge';
import { JournalGrid } from './JournalGrid';

export const AdminGrades: React.FC = () => {
  const [viewMode, setViewMode] = useState<'journal' | 'form'>('journal');
  const {
    state,
    selectedQuarter,
    addGrade,
    deleteGrade,
    addHomework,
    deleteHomework,
    toggleHomework,
    setActiveTab,
  } = useDiary();

  const [subjectId, setSubjectId] = useState<string>(state.subjects[0]?.id || '');
  const [gradeValue, setGradeValue] = useState<GradeValue>(5);
  const [workTypeId, setWorkTypeId] = useState<string>(
    state.settings.workTypes[0]?.id || 'control'
  );
  const [customWeight, setCustomWeight] = useState<string>(
    String(state.settings.workTypes[0]?.weight ?? 3)
  );
  const [quarter, setQuarter] = useState<Quarter>(selectedQuarter);
  const [date, setDate] = useState<string>(getTodayIsoDate());
  const [comment, setComment] = useState<string>('');

  // Homework form
  const [hwSubjectId, setHwSubjectId] = useState<string>(state.subjects[0]?.id || '');
  const [hwDueDate, setHwDueDate] = useState<string>(getTodayIsoDate());
  const [hwText, setHwText] = useState<string>('');

  const [historyFilterSubject, setHistoryFilterSubject] = useState<string>('all');

  const activeSubjectId =
    state.subjects.find((s) => s.id === subjectId)?.id || state.subjects[0]?.id || '';
  const activeHwSubjectId =
    state.subjects.find((s) => s.id === hwSubjectId)?.id || state.subjects[0]?.id || '';

  const handleSelectWorkType = (id: string) => {
    setWorkTypeId(id);
    const found = state.settings.workTypes.find((w) => w.id === id);
    if (found) setCustomWeight(String(found.weight));
  };

  const handleSubmitGrade = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubjectId) return;
    const parsedWeight = parseFloat(customWeight.replace(',', '.'));
    const weight = Number.isFinite(parsedWeight) && parsedWeight > 0 ? parsedWeight : 1;

    addGrade({
      subjectId: activeSubjectId,
      value: gradeValue,
      workTypeId,
      weight,
      quarter,
      date: date || getTodayIsoDate(),
      comment: comment.trim() || undefined,
    });
    setComment('');
  };

  const handleSubmitHomework = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeHwSubjectId || !hwText.trim()) return;
    addHomework({
      subjectId: activeHwSubjectId,
      text: hwText.trim(),
      dueDate: hwDueDate || getTodayIsoDate(),
      quarter,
      done: false,
    });
    setHwText('');
  };

  const filteredGrades = useMemo(() => {
    return state.grades
      .filter((g) => g.quarter === quarter)
      .filter((g) => historyFilterSubject === 'all' || g.subjectId === historyFilterSubject)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state.grades, quarter, historyFilterSubject]);

  const quarterHomework = useMemo(() => {
    return state.homework
      .filter((h) => h.quarter === quarter)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [state.homework, quarter]);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Админка: Выставление оценок и ДЗ
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Мгновенное добавление себе оценок с весами — без пароля, сразу пересчитывается у
            ученика
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              Табличный журнал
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
              Быстрая форма и ДЗ
            </button>
          </div>

          {viewMode === 'form' && (
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#111827] p-1">
              {([1, 2, 3, 4] as Quarter[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuarter(q)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    quarter === q
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {q} четв.
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {viewMode === 'journal' ? (
        <JournalGrid editable={true} />
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Fast Grade Entry + Homework Entry */}
        <div className="lg:col-span-6 space-y-6">
          <form
            onSubmit={handleSubmitGrade}
            className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-100">Выставить оценку</h3>

            {/* Subject Pills/Buttons */}
            <div>
              <label className="block text-xs text-slate-400 mb-2">Предмет</label>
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

            {/* Work Type & Weight */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-400 mb-1.5">Тип работы</label>
                <div className="flex flex-wrap gap-1.5">
                  {state.settings.workTypes.map((wt) => (
                    <button
                      key={wt.id}
                      type="button"
                      onClick={() => handleSelectWorkType(wt.id)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        workTypeId === wt.id
                          ? 'bg-indigo-600 text-white'
                          : 'bg-[#0B0F17] border border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {wt.shortLabel} <span className="font-mono opacity-80">×{wt.weight}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Вес (коэфф.)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="10"
                  value={customWeight}
                  onChange={(e) => setCustomWeight(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 font-mono text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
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

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 transition-colors"
            >
              <Plus className="h-4 w-4" />
              Выставить оценку {gradeValue} (×{customWeight || 1})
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
                  {state.settings.quarters[quarter].label}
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
                  return (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-800/25"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <GradeTile value={g.value} weight={g.weight} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-100 truncate">
                            {subj?.name || 'Предмет'}
                          </div>
                          <div className="text-xs text-slate-400 truncate">
                            {wt?.shortLabel || 'Работа'} ·{' '}
                            <span className="font-mono tabular-nums">
                              {formatDateRu(g.date)}
                            </span>
                            {g.comment ? ` · ${g.comment}` : ''}
                          </div>
                        </div>
                      </div>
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
    </div>
  );
};
