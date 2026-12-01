import React, { useState } from 'react';
import { X, Plus, RotateCcw, TrendingUp, AlertTriangle, CheckCircle2, ArrowRight } from 'lucide-react';
import { GradeValue, Quarter, Subject } from '../types/diary';
import { useDiary } from '../context/DiaryContext';
import { calculateSubjectStats, formatDateRu } from '../utils/gradeMath';
import { GradeTile, getGradeSurfaceClass, getGradeTextClass } from './GradeBadge';

interface WhatIfModalProps {
  subject: Subject;
  quarter: Quarter;
  onClose: () => void;
}

interface HypotheticalGrade {
  id: string;
  value: GradeValue;
  weight: number;
  workTypeLabel: string;
}

export const WhatIfModal: React.FC<WhatIfModalProps> = ({ subject, quarter, onClose }) => {
  const { state, setMode, setActiveTab } = useDiary();
  const [hypotheticals, setHypotheticals] = useState<HypotheticalGrade[]>([]);
  const [selectedWorkTypeId, setSelectedWorkTypeId] = useState<string>(
    state.settings.workTypes[0]?.id || 'control'
  );

  const realGrades = state.grades
    .filter((g) => g.subjectId === subject.id && g.quarter === quarter)
    .sort((a, b) => b.date.localeCompare(a.date));

  const baseStats = calculateSubjectStats(realGrades, state.settings);
  const simStats = calculateSubjectStats(realGrades, state.settings, hypotheticals);

  const selectedWorkType =
    state.settings.workTypes.find((w) => w.id === selectedWorkTypeId) ||
    state.settings.workTypes[0];

  const addHypothetical = (value: GradeValue) => {
    const wt = selectedWorkType || { id: 'custom', label: 'Работа', weight: 1 };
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

  const jumpToAdminGrade = () => {
    onClose();
    setMode('admin');
    setActiveTab('admin-grades');
  };

  const delta =
    baseStats.average !== null && simStats.average !== null
      ? simStats.average - baseStats.average
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-800 bg-[#111827] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-6 py-5">
          <div>
            <div className="flex items-center gap-2.5">
              <span
                className="h-3 w-3 rounded-xs shrink-0"
                style={{ backgroundColor: subject.color }}
              />
              <h2 className="text-xl font-semibold text-slate-100">{subject.name}</h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {state.settings.quarters[quarter].label}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {subject.teacher || 'Преподаватель не указан'}
              <span className="mx-1.5" aria-hidden="true">·</span>
              Каб. {subject.defaultRoom || '—'}
            </p>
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

        <div className="p-6 space-y-6">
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
              <div className="text-xs text-slate-400">Оценок и сумма весов</div>
              <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-2xl font-bold text-slate-100">{simStats.count}</span>
                <span className="text-xs text-slate-400">
                  вес Σ {simStats.totalWeight.toFixed(1)}
                </span>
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
                    selectedWorkTypeId === wt.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {wt.shortLabel} <span className="font-mono opacity-80">×{wt.weight}</span>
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
                      <span className="text-slate-300">
                        {opt.workTypeLabel}{' '}
                        <span className="font-mono text-slate-500">×{opt.weight}</span>
                      </span>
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
                onClick={jumpToAdminGrade}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-400 hover:text-indigo-300 transition-colors"
              >
                Выставить реальную оценку
                <ArrowRight className="h-3.5 w-3.5" />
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
                            {formatDateRu(g.date)} · вес ×{g.weight}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
