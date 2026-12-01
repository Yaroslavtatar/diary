import React, { useMemo, useState } from 'react';
import { Search, SlidersHorizontal, TrendingUp, TrendingDown, AlertTriangle } from 'lucide-react';
import { useDiary } from '../context/DiaryContext';
import { Subject } from '../types/diary';
import { calculateSubjectStats, formatDateRu } from '../utils/gradeMath';
import { GradeTile, getGradeSurfaceClass, getGradeTextClass } from './GradeBadge';
import { WhatIfModal } from './WhatIfModal';

type GradeFilter = 'all' | 'upgrade' | 'excellent' | 'risk';

export const StudentGrades: React.FC = () => {
  const { state, selectedQuarter, setMode, setActiveTab } = useDiary();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<GradeFilter>('all');
  const [modalSubject, setModalSubject] = useState<Subject | null>(null);
  const [modalInitialTab, setModalInitialTab] = useState<'days' | 'whatif'>('days');

  const openSubjectModal = (subj: Subject, tab: 'days' | 'whatif') => {
    setModalInitialTab(tab);
    setModalSubject(subj);
  };

  const rows = useMemo(() => {
    return state.subjects.map((subject) => {
      const subGrades = state.grades
        .filter((g) => g.subjectId === subject.id && g.quarter === selectedQuarter)
        .sort((a, b) => a.date.localeCompare(b.date));
      const stats = calculateSubjectStats(subGrades, state.settings);
      return { subject, subGrades, stats };
    });
  }, [state.subjects, state.grades, selectedQuarter, state.settings]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(({ subject, stats }) => {
      if (q && !subject.name.toLowerCase().includes(q)) return false;
      if (filter === 'excellent') return stats.projectedGrade === 5;
      if (filter === 'upgrade') {
        return (
          stats.projectedGrade !== null &&
          stats.projectedGrade < 5 &&
          stats.upgradeOptions.length > 0
        );
      }
      if (filter === 'risk') {
        return stats.dropWarning !== null || (stats.projectedGrade !== null && stats.projectedGrade <= 3);
      }
      return true;
    });
  }, [rows, search, filter]);

  return (
    <div className="space-y-5">
      {/* Header & Work Type Weight Legend */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Успеваемость и прогноз · {state.settings.quarters[selectedQuarter].label}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Порог «5» от{' '}
            <span className="font-mono text-slate-300">
              {state.settings.fiveThreshold.toFixed(2)}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setMode('admin');
            setActiveTab('admin-grades');
          }}
          className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500 transition-colors whitespace-nowrap shrink-0"
        >
          + Выставить оценку
        </button>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-[#111827] p-1">
          {(
            [
              { id: 'all', label: 'Все предметы' },
              { id: 'upgrade', label: 'Можно подтянуть' },
              { id: 'excellent', label: 'Выходит 5' },
              { id: 'risk', label: 'Зона риска' },
            ] as { id: GradeFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск предмета..."
            className="w-full rounded-lg border border-slate-800 bg-[#111827] py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Main Grades Table */}
      {filteredRows.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-8 text-center text-sm text-slate-400">
          {state.subjects.length === 0
            ? 'Список предметов пуст. Добавь предметы в Админке.'
            : 'Нет предметов, подходящих под выбранный фильтр.'}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0E1420] text-[11px] font-medium text-slate-400">
                  <th className="py-3 pl-5 pr-3">Предмет</th>
                  <th className="py-3 px-3">Оценки</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Средневзв.</th>
                  <th className="py-3 px-3 text-center whitespace-nowrap">Выходит</th>
                  <th className="py-3 px-3">Автоподсказка</th>
                  <th className="py-3 pl-3 pr-5 text-right">Симулятор</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-sm">
                {filteredRows.map(({ subject, subGrades, stats }) => {
                  const bestUpgrade = stats.upgradeOptions[0];
                  return (
                    <tr
                      key={subject.id}
                      className="hover:bg-slate-800/25 transition-colors align-middle"
                    >
                      <td className="py-3.5 pl-5 pr-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openSubjectModal(subject, 'days')}
                          title="Открыть все дни предмета"
                          className="flex items-center gap-2.5 text-left group"
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: subject.color }}
                          />
                          <div>
                            <div className="font-medium text-slate-100 group-hover:text-indigo-300 transition-colors">
                              {subject.name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Цель: {subject.targetGrade} · {stats.count} оц.
                            </div>
                          </div>
                        </button>
                      </td>

                      <td className="py-3.5 px-3 min-w-[220px]">
                        {subGrades.length === 0 ? (
                          <span className="text-xs text-slate-500">Нет оценок</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {subGrades.map((g) => {
                              const wt = state.settings.workTypes.find(
                                (w) => w.id === g.workTypeId
                              );
                              return (
                                <GradeTile
                                  key={g.id}
                                  value={g.value}
                                  weight={g.weight}
                                  size="sm"
                                  title={`${wt?.label || 'Работа'} · ${formatDateRu(
                                    g.date
                                  )}${g.comment ? ` (${g.comment})` : ''}`}
                                  onClick={() => openSubjectModal(subject, 'days')}
                                />
                              );
                            })}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {stats.trend === 'up' && (
                            <TrendingUp
                              className="h-3.5 w-3.5 text-emerald-400"
                              aria-label="Тренд вверх"
                            />
                          )}
                          {stats.trend === 'down' && (
                            <TrendingDown
                              className="h-3.5 w-3.5 text-rose-400"
                              aria-label="Тренд вниз"
                            />
                          )}
                          <span
                            className={`font-mono tabular-nums text-base font-bold ${getGradeTextClass(
                              stats.average
                            )}`}
                          >
                            {stats.average !== null ? stats.average.toFixed(2) : '—'}
                          </span>
                        </div>
                        {stats.simpleAverage !== null &&
                          Math.abs(stats.simpleAverage - (stats.average || 0)) >= 0.03 && (
                            <div className="text-[11px] font-mono tabular-nums text-slate-500">
                              обычн. {stats.simpleAverage.toFixed(2)}
                            </div>
                          )}
                      </td>

                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        {stats.projectedGrade !== null ? (
                          <span
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-md border font-mono tabular-nums text-sm font-bold ${getGradeSurfaceClass(
                              stats.projectedGrade
                            )}`}
                          >
                            {stats.projectedGrade}
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-3 min-w-[230px] text-xs">
                        {stats.average === null ? (
                          <span className="text-slate-500">Добавь первую оценку</span>
                        ) : (
                          <div className="space-y-1">
                            {bestUpgrade && stats.nextTargetGrade !== null && (
                              <div className="text-slate-200">
                                До <strong className="font-mono">{stats.nextTargetGrade}</strong>:{' '}
                                <span className="font-mono text-indigo-300 font-medium">
                                  {bestUpgrade.neededFives}× «5»
                                </span>{' '}
                                <span className="text-slate-400">
                                  ({bestUpgrade.workTypeLabel.toLowerCase()})
                                </span>
                              </div>
                            )}
                            {stats.dropWarning ? (
                              <div className="flex items-center gap-1 text-amber-400">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                <span>{stats.dropWarning}</span>
                              </div>
                            ) : (
                              stats.safetySummary && (
                                <div className="text-emerald-400/90">{stats.safetySummary}</div>
                              )
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openSubjectModal(subject, 'whatif')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#0B0F17] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-indigo-500/60 hover:text-indigo-300 transition-colors"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          Что если?
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
