import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  Download,
  FolderArchive,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { useDiary } from '../context/DiaryContext';
import { GradePrices, GradeValue, Quarter } from '../types/diary';
import { isSubjectExcludedFromBalance } from '../utils/gradeMath';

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
    addWorkType,
    deleteWorkType,
    isPriceUnlocked,
    unlockPriceSettings,
    lockPriceSettings,
    saveGradePrices,
    fetchSystemStatus,
    uploadSystemUpdateZip,
    triggerGithubUpdate,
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

  // Confirm reset/clear inline state
  const [confirmAction, setConfirmAction] = useState<'demo' | 'clear' | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Password-protected grade prices
  const [pricePassword, setPricePassword] = useState('');
  const [priceAuthError, setPriceAuthError] = useState<string | null>(null);
  const [priceBusy, setPriceBusy] = useState(false);
  const [priceDrafts, setPriceDrafts] = useState<Record<GradeValue, string>>(() => ({
    5: String(state.settings.gradePrices?.[5] ?? 40),
    4: String(state.settings.gradePrices?.[4] ?? 20),
    3: String(state.settings.gradePrices?.[3] ?? 0),
    2: String(state.settings.gradePrices?.[2] ?? 0),
  }));

  useEffect(() => {
    setPriceDrafts({
      5: String(state.settings.gradePrices?.[5] ?? 40),
      4: String(state.settings.gradePrices?.[4] ?? 20),
      3: String(state.settings.gradePrices?.[3] ?? 0),
      2: String(state.settings.gradePrices?.[2] ?? 0),
    });
  }, [state.settings.gradePrices, isPriceUnlocked]);

  // Server update state
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const [sysStatus, setSysStatus] = useState<{
    isProd?: boolean;
    buildId?: string;
    bundle?: string | null;
    distBuiltAt?: string | null;
    startedAt?: string;
  } | null>(null);
  const [updateBusy, setUpdateBusy] = useState<'zip' | 'github' | 'restarting' | null>(null);
  const [updateMessage, setUpdateMessage] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const refreshSystemStatus = useCallback(async () => {
    const info = await fetchSystemStatus();
    if (info.ok) {
      setSysStatus(info);
    }
  }, [fetchSystemStatus]);

  useEffect(() => {
    void refreshSystemStatus();
  }, [refreshSystemStatus]);

  const waitAndReloadAfterRestart = async (previousStartedAt?: string) => {
    setUpdateBusy('restarting');
    setUpdateMessage({
      tone: 'info',
      text: 'Сборка завершена. Ожидание перезапуска сервера и обновление страницы...',
    });

    for (let i = 0; i < 20; i++) {
      await new Promise((r) => window.setTimeout(r, 1200));
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as { startedAt?: string };
          if (!previousStartedAt || data.startedAt !== previousStartedAt || i >= 4) {
            window.location.reload();
            return;
          }
        }
      } catch {
        // Server is restarting, keep polling
      }
    }
    window.location.reload();
  };

  const handleZipUpdateChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUpdateBusy('zip');
    setUpdateMessage({
      tone: 'info',
      text: `Загрузка «${file.name}», резервная копия базы и пересборка сайта...`,
    });

    const prevStartedAt = sysStatus?.startedAt;
    const res = await uploadSystemUpdateZip(file);
    if (!res.ok) {
      setUpdateBusy(null);
      setUpdateMessage({
        tone: 'error',
        text: res.error || 'Не удалось обновить сайт из архива',
      });
      return;
    }

    if (res.restarted) {
      await waitAndReloadAfterRestart(prevStartedAt);
    } else {
      setUpdateBusy(null);
      await refreshSystemStatus();
      setUpdateMessage({
        tone: 'success',
        text: `Обновление применено и собрано (бэкап: ${res.backupFile || 'создан'}). Перезапусти dev-режим или обнови страницу.`,
      });
    }
  };

  const handleGithubUpdate = async () => {
    setUpdateBusy('github');
    setUpdateMessage({
      tone: 'info',
      text: 'Скачивание свежего кода с GitHub, бэкап SQLite и пересборка...',
    });

    const prevStartedAt = sysStatus?.startedAt;
    const res = await triggerGithubUpdate();
    if (!res.ok) {
      setUpdateBusy(null);
      setUpdateMessage({
        tone: 'error',
        text: res.error || 'Не удалось обновиться с GitHub',
      });
      return;
    }

    if (res.restarted) {
      await waitAndReloadAfterRestart(prevStartedAt);
    } else {
      setUpdateBusy(null);
      await refreshSystemStatus();
      setUpdateMessage({
        tone: 'success',
        text: `Код с GitHub установлен и собран (бэкап: ${res.backupFile || 'создан'}).`,
      });
    }
  };

  const handleUnlockPrices = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pricePassword) return;
    setPriceBusy(true);
    setPriceAuthError(null);
    const res = await unlockPriceSettings(pricePassword);
    setPriceBusy(false);
    if (res.ok) {
      setPricePassword('');
    } else {
      setPriceAuthError(res.error || 'Неверный пароль');
    }
  };

  const handleSavePrices = async (e: React.FormEvent) => {
    e.preventDefault();
    const parseVal = (raw: string, fallback: number) => {
      const n = parseFloat(raw.replace(',', '.'));
      return Number.isFinite(n) ? n : fallback;
    };
    const nextPrices: GradePrices = {
      5: parseVal(priceDrafts[5], 40),
      4: parseVal(priceDrafts[4], 20),
      3: parseVal(priceDrafts[3], 0),
      2: parseVal(priceDrafts[2], 0),
    };
    setPriceBusy(true);
    setPriceAuthError(null);
    const res = await saveGradePrices(nextPrices);
    setPriceBusy(false);
    if (!res.ok) {
      setPriceAuthError(res.error || 'Ошибка сохранения');
    }
  };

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
    addWorkType({
      label: wtLabel.trim(),
      shortLabel: wtShort.trim() || wtLabel.trim().slice(0, 8),
      weight: 2,
    });
    setWtLabel('');
    setWtShort('');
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
          Админка: Предметы и настройки
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Управляй списком дисциплин, типами работ, порогами округления и резервными копиями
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
              {state.subjects.map((subj) => {
                const excludedFromBalance = isSubjectExcludedFromBalance(subj);
                return (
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
                      <button
                        type="button"
                        onClick={() =>
                          updateSubject(subj.id, {
                            excludeFromBalance: !excludedFromBalance,
                          })
                        }
                        title={
                          excludedFromBalance
                            ? 'Деньги за оценки не начисляются (нажмите, чтобы включить)'
                            : 'Деньги за оценки начисляются (нажмите, чтобы отключить)'
                        }
                        className={`rounded border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          excludedFromBalance
                            ? 'border-slate-700 bg-[#0B0F17] text-slate-400 hover:text-slate-200'
                            : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                        }`}
                      >
                        {excludedFromBalance ? 'Без опл.' : 'Оплата ₽'}
                      </button>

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
                );
              })}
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
        {/* Work Types */}
        <section className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Типы работ
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Категории оценок для журнала и дневника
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
                {state.settings.workTypes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => deleteWorkType(wt.id)}
                    className="rounded p-1 text-slate-500 hover:text-rose-400 shrink-0"
                    title="Удалить тип работы"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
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
              className="sm:col-span-4 rounded-lg border border-slate-800 bg-[#0B0F17] px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-600"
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

            <div className="pt-2 border-t border-slate-800 space-y-2">
              <div className="text-xs text-slate-400">
                Границы четвертей (учебные дни в журнале)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {([1, 2, 3, 4] as Quarter[]).map((q) => {
                  const cfg = state.settings.quarters[q];
                  return (
                    <div
                      key={q}
                      className="rounded-lg border border-slate-800 bg-[#0B0F17] px-2.5 py-2 space-y-1.5"
                    >
                      <div className="text-[11px] font-medium text-slate-300">
                        {cfg.label}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="date"
                          value={cfg.startDate}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (!val) return;
                            updateSettings({
                              quarters: {
                                ...state.settings.quarters,
                                [q]: { ...cfg, startDate: val },
                              },
                            });
                          }}
                          className="min-w-0 flex-1 rounded border border-slate-700 bg-[#111827] px-1.5 py-1 font-mono text-[11px] text-slate-100"
                        />
                        <span className="text-slate-600 text-xs">—</span>
                        <input
                          type="date"
                          value={cfg.endDate}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (!val) return;
                            updateSettings({
                              quarters: {
                                ...state.settings.quarters,
                                [q]: { ...cfg, endDate: val },
                              },
                            });
                          }}
                          className="min-w-0 flex-1 rounded border border-slate-700 bg-[#111827] px-1.5 py-1 font-mono text-[11px] text-slate-100"
                        />
                      </div>
                    </div>
                  );
                })}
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

      {/* Password-Protected Grade Prices */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            {isPriceUnlocked ? (
              <Unlock className="h-5 w-5 text-emerald-400 shrink-0" />
            ) : (
              <Lock className="h-5 w-5 text-amber-400 shrink-0" />
            )}
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Стоимость оценок (Баланс ученика)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {isPriceUnlocked
                  ? 'Укажи сумму в рублях за каждую оценку (можно 0 или минус за штраф)'
                  : 'Редактирование тарифов защищено паролем'}
              </p>
            </div>
          </div>

          {isPriceUnlocked && (
            <button
              type="button"
              onClick={lockPriceSettings}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
            >
              <Lock className="h-3.5 w-3.5" />
              Заблокировать
            </button>
          )}
        </div>

        {!isPriceUnlocked ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            <div className="lg:col-span-6 grid grid-cols-4 gap-2.5">
              {([5, 4, 3, 2] as GradeValue[]).map((val) => (
                <div
                  key={val}
                  className="rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2.5 text-center"
                >
                  <div className="text-[11px] text-slate-500">Оценка {val}</div>
                  <div className="mt-1 font-mono tabular-nums text-sm font-bold text-slate-200">
                    {state.settings.gradePrices?.[val] ?? 0} ₽
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleUnlockPrices}
              className="lg:col-span-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
            >
              <input
                type="password"
                value={pricePassword}
                onChange={(e) => {
                  setPricePassword(e.target.value);
                  if (priceAuthError) setPriceAuthError(null);
                }}
                placeholder="Введи пароль для изменения цен..."
                className="flex-1 rounded-lg border border-slate-700 bg-[#0B0F17] px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={priceBusy || !pricePassword}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Unlock className="h-3.5 w-3.5" />
                Разблокировать
              </button>
            </form>
            {priceAuthError && (
              <div className="lg:col-span-12 text-xs text-rose-400">{priceAuthError}</div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSavePrices} className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(
                [
                  { val: 5 as GradeValue, label: 'За пятёрку (5)', color: 'text-emerald-400' },
                  { val: 4 as GradeValue, label: 'За четвёрку (4)', color: 'text-sky-400' },
                  { val: 3 as GradeValue, label: 'За тройку (3)', color: 'text-amber-400' },
                  { val: 2 as GradeValue, label: 'За двойку (2)', color: 'text-rose-400' },
                ]
              ).map((item) => (
                <div
                  key={item.val}
                  className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3"
                >
                  <label className={`block text-xs font-medium mb-1.5 ${item.color}`}>
                    {item.label}
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="1"
                      min="-100000"
                      max="100000"
                      value={priceDrafts[item.val]}
                      onChange={(e) =>
                        setPriceDrafts((prev) => ({ ...prev, [item.val]: e.target.value }))
                      }
                      className="w-full rounded-md border border-slate-700 bg-[#111827] pl-3 pr-7 py-2 font-mono text-sm font-semibold text-slate-100 focus:border-indigo-500 focus:outline-none"
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-500">
                      ₽
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {priceAuthError && (
              <div className="text-xs text-rose-400">{priceAuthError}</div>
            )}

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <Coins className="h-3.5 w-3.5 text-amber-400" />
                Баланс ученика пересчитается автоматически
              </div>
              <button
                type="submit"
                disabled={priceBusy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50 transition-colors"
              >
                <Save className="h-3.5 w-3.5" />
                Сохранить цены
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Server Update System */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Обновление сайта на сервере
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Загрузи ZIP-архив проекта или подтяни код с GitHub — база SQLite и .env сохранятся автоматически
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
            <span className="rounded-md border border-slate-800 bg-[#0B0F17] px-2.5 py-1 text-slate-300">
              Сборка: {sysStatus?.buildId || '—'}
            </span>
            {sysStatus?.distBuiltAt && (
              <span className="hidden sm:inline-block rounded-md border border-slate-800 bg-[#0B0F17] px-2.5 py-1 text-slate-400">
                {new Date(sysStatus.distBuiltAt).toLocaleString('ru-RU')}
              </span>
            )}
          </div>
        </div>

        {!isPriceUnlocked ? (
          <form
            onSubmit={handleUnlockPrices}
            className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0B0F17] px-4 py-3"
          >
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Lock className="h-4 w-4 text-amber-400 shrink-0" />
              <span>Для запуска обновления введи пароль администратора</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="password"
                value={pricePassword}
                onChange={(e) => {
                  setPricePassword(e.target.value);
                  if (priceAuthError) setPriceAuthError(null);
                }}
                placeholder="Пароль..."
                className="w-48 rounded-lg border border-slate-700 bg-[#111827] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={priceBusy || !pricePassword}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <Unlock className="h-3.5 w-3.5" />
                Открыть
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={zipInputRef}
                type="file"
                accept=".zip,application/zip,application/x-zip-compressed"
                onChange={handleZipUpdateChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={updateBusy !== null}
                onClick={() => zipInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors"
              >
                <FolderArchive className="h-4 w-4" />
                {updateBusy === 'zip' ? 'Установка из ZIP...' : 'Установить из ZIP-архива'}
              </button>

              <button
                type="button"
                disabled={updateBusy !== null}
                onClick={handleGithubUpdate}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0B0F17] px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                <RefreshCw className={`h-4 w-4 text-emerald-400 ${updateBusy === 'github' ? 'animate-spin' : ''}`} />
                {updateBusy === 'github' ? 'Обновление с GitHub...' : 'Обновить с GitHub'}
              </button>
            </div>

            {updateMessage && (
              <div
                className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                  updateMessage.tone === 'error'
                    ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                    : updateMessage.tone === 'success'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-indigo-500/30 bg-indigo-500/10 text-indigo-200'
                }`}
              >
                {updateMessage.tone === 'error' ? (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                ) : updateMessage.tone === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
                )}
                <span>{updateMessage.text}</span>
              </div>
            )}

            <div className="rounded-lg border border-slate-800 bg-[#0B0F17] px-3.5 py-2.5 text-[11px] text-slate-400">
              По SSH на сервере также работают команды:{' '}
              <code className="font-mono text-slate-200">./install.sh update</code>{' '}
              или{' '}
              <code className="font-mono text-slate-200">./install.sh update архив.zip</code>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
