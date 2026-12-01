import React, { useRef, useState } from 'react';
import { Download, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useDiary } from '../context/DiaryContext';
import { Quarter } from '../types/diary';

const COLOR_SWATCHES = [
  '#6366F1',
  '#8B5CF6',
  '#38BDF8',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#F97316',
  '#06B6D4',
];

export const AdminSettings: React.FC = () => {
  const {
    state,
    addSubject,
    updateSubject,
    deleteSubject,
    updateSettings,
    updateWorkType,
    addWorkType,
    deleteWorkType,
    loadDemoData,
    clearAllData,
    exportStateJson,
    importStateJson,
  } = useDiary();

  // New subject form
  const [subjName, setSubjName] = useState('');
  const [subjTeacher, setSubjTeacher] = useState('');
  const [subjRoom, setSubjRoom] = useState('');
  const [subjColor, setSubjColor] = useState(COLOR_SWATCHES[0]);
  const [subjTarget, setSubjTarget] = useState<4 | 5>(5);

  // New work type form
  const [wtLabel, setWtLabel] = useState('');
  const [wtShort, setWtShort] = useState('');
  const [wtWeight, setWtWeight] = useState('2.0');

  // Confirm reset/clear inline state
  const [confirmAction, setConfirmAction] = useState<'demo' | 'clear' | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjName.trim()) return;
    addSubject({
      name: subjName.trim(),
      teacher: subjTeacher.trim(),
      defaultRoom: subjRoom.trim(),
      color: subjColor,
      targetGrade: subjTarget,
    });
    setSubjName('');
    setSubjTeacher('');
    setSubjRoom('');
  };

  const handleAddWorkType = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wtLabel.trim()) return;
    const w = parseFloat(wtWeight.replace(',', '.'));
    addWorkType({
      label: wtLabel.trim(),
      shortLabel: wtShort.trim() || wtLabel.trim().slice(0, 8),
      weight: Number.isFinite(w) && w > 0 ? w : 1,
    });
    setWtLabel('');
    setWtShort('');
    setWtWeight('2.0');
  };

  const handleDownloadJson = () => {
    const json = exportStateJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `school-diary-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        importStateJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-100">
          Админка: Предметы, веса и четверти
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Управляй списком дисциплин, весами оценок, порогами округления и резервными копиями
        </p>
      </div>

      {/* Subjects Manager */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
          <div className="border-b border-slate-800 px-5 py-4 flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-100">
              Предметы ({state.subjects.length})
            </h3>
          </div>

          {state.subjects.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Список предметов пуст — добавь первый предмет справа
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {state.subjects.map((subj) => (
                <div
                  key={subj.id}
                  className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-5 py-3 hover:bg-slate-800/20"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span
                      className="h-3 w-3 rounded-xs shrink-0"
                      style={{ backgroundColor: subj.color }}
                    />
                    <div className="min-w-0 flex-1">
                      <input
                        type="text"
                        value={subj.name}
                        onChange={(e) =>
                          updateSubject(subj.id, { name: e.target.value })
                        }
                        className="w-full bg-transparent text-sm font-medium text-slate-100 focus:outline-none focus:underline"
                      />
                      <div className="text-xs text-slate-500">
                        {subj.teacher || 'Учитель не указан'} · Каб.{' '}
                        {subj.defaultRoom || '—'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <label className="flex items-center gap-1.5 text-xs text-slate-400">
                      Цель:
                      <select
                        value={subj.targetGrade}
                        onChange={(e) =>
                          updateSubject(subj.id, {
                            targetGrade: Number(e.target.value) as 4 | 5,
                          })
                        }
                        className="rounded border border-slate-800 bg-[#0B0F17] px-2 py-1 font-mono text-xs text-slate-200"
                      >
                        <option value={5}>5</option>
                        <option value={4}>4</option>
                      </select>
                    </label>
                    <button
                      type="button"
                      onClick={() => deleteSubject(subj.id)}
                      className="rounded p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400 transition-colors"
                      title="Удалить предмет"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <form
          onSubmit={handleAddSubject}
          className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4"
        >
          <h3 className="text-base font-semibold text-slate-100">Добавить предмет</h3>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Название предмета</label>
            <input
              type="text"
              required
              value={subjName}
              onChange={(e) => setSubjName(e.target.value)}
              placeholder="Напр.: Биология"
              className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Преподаватель</label>
              <input
                type="text"
                value={subjTeacher}
                onChange={(e) => setSubjTeacher(e.target.value)}
                placeholder="Иванова О.С."
                className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Кабинет</label>
              <input
                type="text"
                value={subjRoom}
                onChange={(e) => setSubjRoom(e.target.value)}
                placeholder="214"
                className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Цвет метки</label>
              <div className="flex items-center gap-1.5">
                {COLOR_SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSubjColor(c)}
                    className={`h-5 w-5 rounded transition-transform ${
                      subjColor === c ? 'ring-2 ring-white scale-110' : 'opacity-70 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Выбрать цвет ${c}`}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Целевая оценка</label>
              <select
                value={subjTarget}
                onChange={(e) => setSubjTarget(Number(e.target.value) as 4 | 5)}
                className="rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-1.5 font-mono text-xs text-slate-100"
              >
                <option value={5}>5</option>
                <option value={4}>4</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Добавить предмет
          </button>
        </form>
      </div>

      {/* Weights & Thresholds */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Work Types & Weights */}
        <section className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Веса типов работ
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Определяют вклад каждой оценки в средневзвешенный балл
            </p>
          </div>

          <div className="space-y-2">
            {state.settings.workTypes.map((wt) => (
              <div
                key={wt.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0B0F17] px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-100 truncate">
                    {wt.label}
                  </div>
                  <div className="text-xs text-slate-500">Коротко: {wt.shortLabel}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-slate-500">×</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="10"
                    value={wt.weight}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (Number.isFinite(val) && val > 0) {
                        updateWorkType(wt.id, { weight: val });
                      }
                    }}
                    className="w-16 rounded border border-slate-700 bg-[#111827] px-2 py-1 font-mono text-xs text-slate-100 text-center"
                  />
                  {state.settings.workTypes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => deleteWorkType(wt.id)}
                      className="rounded p-1 text-slate-500 hover:text-rose-400"
                      title="Удалить тип работы"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddWorkType} className="pt-2 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              value={wtLabel}
              onChange={(e) => setWtLabel(e.target.value)}
              placeholder="Новый тип (напр. Лабораторная)"
              className="sm:col-span-6 rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600"
            />
            <input
              type="text"
              value={wtShort}
              onChange={(e) => setWtShort(e.target.value)}
              placeholder="Кратко"
              className="sm:col-span-3 rounded-lg border border-slate-800 bg-[#0B0F17] px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-600"
            />
            <input
              type="number"
              step="0.5"
              min="0.5"
              max="10"
              value={wtWeight}
              onChange={(e) => setWtWeight(e.target.value)}
              className="sm:col-span-1 rounded-lg border border-slate-800 bg-[#0B0F17] px-2 py-2 font-mono text-xs text-slate-100 text-center"
            />
            <button
              type="submit"
              disabled={!wtLabel.trim()}
              className="sm:col-span-2 rounded-lg bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40"
            >
              + Тип
            </button>
          </form>
        </section>

        {/* Thresholds, Quarters & Data Backup */}
        <section className="lg:col-span-6 space-y-6">
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
            <h3 className="text-base font-semibold text-slate-100">
              Профиль, четверть и пороги округления
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Имя / название</label>
                <input
                  type="text"
                  value={state.settings.studentName}
                  onChange={(e) => updateSettings({ studentName: e.target.value })}
                  className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Класс</label>
                <input
                  type="text"
                  value={state.settings.schoolClass}
                  onChange={(e) => updateSettings({ schoolClass: e.target.value })}
                  className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                Текущая четверть по умолчанию
              </label>
              <div className="grid grid-cols-4 gap-2">
                {([1, 2, 3, 4] as Quarter[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => updateSettings({ activeQuarter: q })}
                    className={`rounded-lg py-2 text-xs font-medium transition-colors ${
                      state.settings.activeQuarter === q
                        ? 'bg-indigo-600 text-white'
                        : 'border border-slate-800 bg-[#0B0F17] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {q} четв.
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-xs text-emerald-400 mb-1">Порог «5» (от)</label>
                <input
                  type="number"
                  step="0.05"
                  min="4.0"
                  max="4.95"
                  value={state.settings.fiveThreshold}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) updateSettings({ fiveThreshold: v });
                  }}
                  className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-sky-400 mb-1">Порог «4» (от)</label>
                <input
                  type="number"
                  step="0.05"
                  min="3.0"
                  max="4.4"
                  value={state.settings.fourThreshold}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) updateSettings({ fourThreshold: v });
                  }}
                  className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-amber-400 mb-1">Порог «3» (от)</label>
                <input
                  type="number"
                  step="0.05"
                  min="2.0"
                  max="3.4"
                  value={state.settings.threeThreshold}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v)) updateSettings({ threeThreshold: v });
                  }}
                  className="w-full rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100"
                />
              </div>
            </div>
          </div>

          {/* Export / Import & Reset */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Перенос между устройствами и сброс
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Все изменения автоматически сохраняются в базе данных SQLite на сервере.
                Экспортируй JSON-файл для резервного копирования или переноса.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F17] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
              >
                <Download className="h-3.5 w-3.5 text-indigo-400" />
                Скачать копию (JSON)
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F17] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
              >
                <Upload className="h-3.5 w-3.5 text-emerald-400" />
                Загрузить из файла
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={handleFileChange}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => setConfirmAction('demo')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F17] px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Демо-данные
              </button>

              <button
                type="button"
                onClick={() => setConfirmAction('clear')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Очистить всё
              </button>
            </div>

            {confirmAction && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                <span>
                  {confirmAction === 'demo'
                    ? 'Заменить текущие данные демонстрационным шаблоном?'
                    : 'Точно удалить все предметы, оценки и расписание?'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (confirmAction === 'demo') loadDemoData();
                      else clearAllData();
                      setConfirmAction(null);
                    }}
                    className="rounded-md bg-amber-500 px-3 py-1 font-medium text-slate-950 hover:bg-amber-400"
                  >
                    Подтвердить
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    className="rounded-md border border-slate-700 px-3 py-1 text-slate-200 hover:bg-slate-800"
                  >
                    Отмена
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
