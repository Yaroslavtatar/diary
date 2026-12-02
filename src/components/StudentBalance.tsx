import React, { useMemo, useState } from 'react';
import { Award, Coins, Lock, TrendingUp, Wallet } from 'lucide-react';
import { useDiary } from '../context/DiaryContext';
import { GradeValue, Subject } from '../types/diary';
import {
  formatDateRu,
  isGradeExcludedFromBalance,
  isGradeInBalance,
  isSubjectExcludedFromBalance,
  pluralize,
  resolveExcludeFromBalance,
} from '../utils/gradeMath';
import { BalanceSwitch } from './BalanceSwitch';
import { GradeTile, getGradeSurfaceClass, getGradeTextClass } from './GradeBadge';
import { WhatIfModal } from './WhatIfModal';

type BalanceScope = 'quarter' | 'year';
type LedgerFilter = 'all' | 'in' | 'out';

function formatRubles(amount: number, withSign = false): string {
  const formatted = new Intl.NumberFormat('ru-RU', {
    maximumFractionDigits: 2,
  }).format(Math.abs(amount));
  if (amount < 0) return `−${formatted} ₽`;
  if (withSign && amount > 0) return `+${formatted} ₽`;
  return `${formatted} ₽`;
}

export const StudentBalance: React.FC = () => {
  const { state, selectedQuarter, updateGrade, setMode, setActiveTab } = useDiary();
  const [scope, setScope] = useState<BalanceScope>('quarter');
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>('all');
  const [modalSubject, setModalSubject] = useState<Subject | null>(null);

  const prices = state.settings.gradePrices || { 5: 40, 4: 20, 3: 0, 2: 0 };

  const subjectMap = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const subj of state.subjects) {
      map.set(subj.id, subj);
    }
    return map;
  }, [state.subjects]);

  const scopedGrades = useMemo(() => {
    const list =
      scope === 'quarter'
        ? state.grades.filter((g) => g.quarter === selectedQuarter)
        : state.grades;
    return [...list].sort((a, b) => b.date.localeCompare(a.date));
  }, [state.grades, scope, selectedQuarter]);

  const paidScopedGrades = useMemo(() => {
    return scopedGrades.filter(
      (g) => !isGradeExcludedFromBalance(g, subjectMap.get(g.subjectId))
    );
  }, [scopedGrades, subjectMap]);

  const yearTotal = useMemo(() => {
    return state.grades.reduce(
      (sum, g) =>
        sum +
        (isGradeExcludedFromBalance(g, subjectMap.get(g.subjectId))
          ? 0
          : (prices[g.value] ?? 0)),
      0
    );
  }, [state.grades, prices, subjectMap]);

  const quarterTotal = useMemo(() => {
    return state.grades
      .filter(
        (g) =>
          g.quarter === selectedQuarter &&
          !isGradeExcludedFromBalance(g, subjectMap.get(g.subjectId))
      )
      .reduce((sum, g) => sum + (prices[g.value] ?? 0), 0);
  }, [state.grades, selectedQuarter, prices, subjectMap]);

  const breakdown = useMemo(() => {
    const values: GradeValue[] = [5, 4, 3, 2];
    return values.map((val) => {
      const totalCount = scopedGrades.filter((g) => g.value === val).length;
      const paidCount = paidScopedGrades.filter((g) => g.value === val).length;
      const rate = prices[val] ?? 0;
      const subtotal = paidCount * rate;
      return { value: val, totalCount, paidCount, rate, subtotal };
    });
  }, [scopedGrades, paidScopedGrades, prices]);

  const scopedTotal = useMemo(() => {
    return breakdown.reduce((sum, row) => sum + row.subtotal, 0);
  }, [breakdown]);

  const subjectRows = useMemo(() => {
    return state.subjects.map((subject) => {
      const subGrades = scopedGrades.filter((g) => g.subjectId === subject.id);
      const subjectDefaultExcluded = isSubjectExcludedFromBalance(subject);
      const counts: Record<GradeValue, number> = { 5: 0, 4: 0, 3: 0, 2: 0 };
      let earned = 0;
      let paidCount = 0;
      let excludedCount = 0;
      for (const g of subGrades) {
        counts[g.value] = (counts[g.value] || 0) + 1;
        if (isGradeExcludedFromBalance(g, subject)) {
          excludedCount++;
        } else {
          paidCount++;
          earned += prices[g.value] ?? 0;
        }
      }
      return {
        subject,
        subjectDefaultExcluded,
        counts,
        totalCount: subGrades.length,
        paidCount,
        excludedCount,
        earned,
      };
    });
  }, [state.subjects, scopedGrades, prices]);

  const scopeLabel =
    scope === 'quarter' ? state.settings.quarters[selectedQuarter].label : 'весь учебный год';

  return (
    <div className="space-y-6">
      {/* Header & Period Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Баланс за оценки · {scopeLabel}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Можно включать или исключать отдельные оценки справа в списке начислений
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#111827] p-1">
            <button
              type="button"
              onClick={() => setScope('quarter')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                scope === 'quarter'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {selectedQuarter} четверть
            </button>
            <button
              type="button"
              onClick={() => setScope('year')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                scope === 'year'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Весь год
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setMode('admin');
              setActiveTab('admin-settings');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#111827] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-indigo-500/60 hover:text-white transition-colors whitespace-nowrap"
          >
            <Lock className="h-3.5 w-3.5 text-slate-400" />
            Настроить цены
          </button>
        </div>
      </div>

      {/* Top Balance KPI Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-emerald-500/30 bg-[#111827] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Заработано ({scope === 'quarter' ? `${selectedQuarter} четв.` : 'год'})</span>
            <Wallet className="h-4 w-4 text-emerald-400" />
          </div>
          <div
            className={`mt-2 font-mono tabular-nums text-3xl font-bold tracking-tight ${
              scopedTotal > 0
                ? 'text-emerald-400'
                : scopedTotal < 0
                  ? 'text-rose-400'
                  : 'text-slate-200'
            }`}
          >
            {formatRubles(scopedTotal)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
            {scope === 'quarter'
              ? `Всего за год: ${formatRubles(yearTotal)}`
              : `В ${selectedQuarter} четверти: ${formatRubles(quarterTotal)}`}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Оплачиваемых оценок</span>
            <Award className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-2 font-mono tabular-nums text-3xl font-bold text-slate-100">
            {paidScopedGrades.length}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {paidScopedGrades.length > 0
              ? `В среднем ${formatRubles(Math.round(scopedTotal / paidScopedGrades.length))} за оценку`
              : 'Оплачиваемых оценок пока нет'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Действующие тарифы</span>
            <Coins className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2.5 grid grid-cols-4 gap-2">
            {([5, 4, 3, 2] as GradeValue[]).map((val) => (
              <div
                key={val}
                className="rounded-lg border border-slate-800 bg-[#0B0F17] px-2 py-1.5 text-center"
              >
                <div className={`font-mono text-xs font-bold ${getGradeTextClass(val)}`}>
                  {val}
                </div>
                <div className="font-mono tabular-nums text-[11px] text-slate-200 mt-0.5">
                  {formatRubles(prices[val] ?? 0)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Grade Breakdown Cards (5 / 4 / 3 / 2) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {breakdown.map((item) => {
          const excludedCount = item.totalCount - item.paidCount;
          return (
            <div
              key={item.value}
              className="rounded-xl border border-slate-800 bg-[#111827] p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-md border font-mono text-base font-bold ${getGradeSurfaceClass(
                      item.value
                    )}`}
                  >
                    {item.value}
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-slate-100">
                      {item.paidCount}{' '}
                      {pluralize(item.paidCount, 'оценка', 'оценки', 'оценок')}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                      по {formatRubles(item.rate)}
                      {excludedCount > 0 ? ` · +${excludedCount} без опл.` : ''}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800/80 flex items-baseline justify-between">
                <span className="text-xs text-slate-400">Итого:</span>
                <span
                  className={`font-mono tabular-nums text-lg font-bold ${
                    item.subtotal > 0
                      ? 'text-emerald-400'
                      : item.subtotal < 0
                        ? 'text-rose-400'
                        : 'text-slate-400'
                  }`}
                >
                  {formatRubles(item.subtotal, true)}
                </span>
              </div>
            </div>
          );
        })}
      </section>

      {/* Subject Breakdown & Recent Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Earnings by Subject */}
        <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
            <h3 className="text-base font-semibold text-slate-100">Доход по предметам</h3>
            <TrendingUp className="h-4 w-4 text-slate-500" />
          </div>

          {subjectRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Предметов пока нет
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0E1420] text-[11px] font-medium text-slate-400">
                    <th className="py-2.5 pl-5 pr-3">Предмет</th>
                    <th className="py-2.5 px-2 text-center font-mono text-emerald-400">5</th>
                    <th className="py-2.5 px-2 text-center font-mono text-sky-400">4</th>
                    <th className="py-2.5 px-2 text-center font-mono text-amber-400">3</th>
                    <th className="py-2.5 px-2 text-center font-mono text-rose-400">2</th>
                    <th className="py-2.5 pl-3 pr-5 text-right">Заработано</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-xs">
                  {subjectRows.map(
                    ({
                      subject,
                      subjectDefaultExcluded,
                      counts,
                      totalCount,
                      paidCount,
                      excludedCount,
                      earned,
                    }) => {
                      const allExcluded =
                        (totalCount > 0 && paidCount === 0) ||
                        (totalCount === 0 && subjectDefaultExcluded);
                      return (
                        <tr key={subject.id} className="hover:bg-slate-800/20">
                          <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setModalSubject(subject)}
                              title="Открыть все дни предмета"
                              className="flex items-center gap-2.5 text-left hover:text-indigo-300 transition-colors"
                            >
                              <span
                                className="h-2.5 w-2.5 rounded-xs shrink-0"
                                style={{ backgroundColor: subject.color }}
                              />
                              <span className="font-medium text-slate-100">{subject.name}</span>
                            </button>
                          </td>
                          {([5, 4, 3, 2] as GradeValue[]).map((val) => (
                            <td
                              key={val}
                              className="py-3 px-2 text-center font-mono tabular-nums text-slate-300"
                            >
                              {counts[val] > 0 ? (
                                counts[val]
                              ) : (
                                <span className="text-slate-600">—</span>
                              )}
                            </td>
                          ))}
                          <td
                            className={`py-3 pl-3 pr-5 text-right font-mono tabular-nums whitespace-nowrap ${
                              allExcluded
                                ? 'text-slate-500 font-normal'
                                : earned > 0
                                  ? 'font-bold text-emerald-400'
                                  : earned < 0
                                    ? 'font-bold text-rose-400'
                                    : 'font-bold text-slate-500'
                            }`}
                          >
                            {allExcluded ? (
                              'без опл.'
                            ) : (
                              <>
                                {formatRubles(earned, true)}
                                {excludedCount > 0 && (
                                  <span className="ml-1.5 text-[10px] font-normal text-slate-500">
                                    (−{excludedCount})
                                  </span>
                                )}
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    }
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Earnings Ledger */}
        <section className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
          <div className="border-b border-slate-800 px-5 py-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-100">
                Оценки и баланс ({scopedGrades.length})
              </h3>
              <div className="flex items-center gap-0.5 rounded-md border border-slate-800 bg-[#0B0F17] p-0.5">
                {(
                  [
                    { id: 'all', label: `Все (${scopedGrades.length})` },
                    { id: 'in', label: `В баланс (${paidScopedGrades.length})` },
                    {
                      id: 'out',
                      label: `Не учитывать (${scopedGrades.length - paidScopedGrades.length})`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLedgerFilter(tab.id)}
                    className={`rounded-xs px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      ledgerFilter === tab.id
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Переключай для каждой оценки отдельно — «В баланс» или «Не учитывать»
            </p>
          </div>

          {scopedGrades.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              За выбранный период оценок пока нет
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80 max-h-[440px] overflow-y-auto">
              {scopedGrades
                .filter((g) => {
                  const inBal = isGradeInBalance(g, subjectMap.get(g.subjectId));
                  if (ledgerFilter === 'in') return inBal;
                  if (ledgerFilter === 'out') return !inBal;
                  return true;
                })
                .map((g) => {
                  const subj = subjectMap.get(g.subjectId);
                  const inBalance = isGradeInBalance(g, subj);
                  const amount = inBalance ? (prices[g.value] ?? 0) : 0;
                  return (
                    <div
                      key={g.id}
                      className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 px-4 py-3 hover:bg-slate-800/20"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <GradeTile value={g.value} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-100 truncate">
                            {subj?.name || 'Предмет'}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                            {formatDateRu(g.date)}
                            {g.comment ? ` · ${g.comment}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 ml-auto">
                        <BalanceSwitch
                          size="xs"
                          inBalance={inBalance}
                          onChange={(nextInBalance) =>
                            updateGrade(g.id, {
                              excludeFromBalance: resolveExcludeFromBalance(nextInBalance, subj),
                            })
                          }
                        />

                        <span
                          className={`w-14 text-right font-mono tabular-nums text-xs ${
                            !inBalance
                              ? 'text-slate-500 font-normal'
                              : amount > 0
                                ? 'font-bold text-emerald-400'
                                : amount < 0
                                  ? 'font-bold text-rose-400'
                                  : 'font-bold text-slate-500'
                          }`}
                        >
                          {!inBalance ? '0 ₽' : formatRubles(amount, true)}
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </section>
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
