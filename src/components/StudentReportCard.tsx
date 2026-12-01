import React, { useMemo, useState } from 'react';
import { Award } from 'lucide-react';
import { useDiary } from '../context/DiaryContext';
import { Quarter, Subject } from '../types/diary';
import {
  calculateQuarterSummary,
  calculateYearSubjectSummary,
} from '../utils/gradeMath';
import { getGradeSurfaceClass, getGradeTextClass } from './GradeBadge';
import { WhatIfModal } from './WhatIfModal';

export const StudentReportCard: React.FC = () => {
  const { state } = useDiary();
  const [modalTarget, setModalTarget] = useState<{
    subject: Subject;
    quarter: Quarter;
  } | null>(null);

  const quarterGPAs = useMemo(() => {
    return ([1, 2, 3, 4] as Quarter[]).map((q) => ({
      quarter: q,
      summary: calculateQuarterSummary(
        state.subjects,
        state.grades,
        q,
        state.settings
      ),
    }));
  }, [state.subjects, state.grades, state.settings]);

  const subjectYearRows = useMemo(() => {
    return state.subjects.map((subject) => ({
      subject,
      year: calculateYearSubjectSummary(subject.id, state.grades, state.settings),
    }));
  }, [state.subjects, state.grades, state.settings]);

  const annualGPA = useMemo(() => {
    const valid = subjectYearRows
      .map((r) => r.year.annualAverage)
      .filter((v): v is number => v !== null);
    if (valid.length === 0) return null;
    return valid.reduce((a, b) => a + b, 0) / valid.length;
  }, [subjectYearRows]);

  const countAnnualFives = subjectYearRows.filter((r) => r.year.annualGrade === 5).length;
  const countAnnualFours = subjectYearRows.filter((r) => r.year.annualGrade === 4).length;

  // SVG chart coordinates for 4 quarters GPA trend
  const chartPoints = useMemo(() => {
    const width = 440;
    const height = 110;
    const padX = 48;
    const padY = 18;
    const minVal = 2.0;
    const maxVal = 5.0;

    return quarterGPAs
      .map((item, idx) => {
        if (item.summary.overallGPA === null) return null;
        const x = padX + (idx / 3) * (width - padX * 2);
        const norm = (item.summary.overallGPA - minVal) / (maxVal - minVal);
        const y = height - padY - Math.max(0, Math.min(1, norm)) * (height - padY * 2);
        return { x, y, val: item.summary.overallGPA, quarter: item.quarter };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);
  }, [quarterGPAs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Годовой табель успеваемости
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Сводка итогов по 4 четвертям и автоматический прогноз годовых оценок
          </p>
        </div>
      </div>

      {/* Top Summary Row + SVG GPA Sparkline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 grid grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
            <div className="text-xs text-slate-400">Годовой средний балл</div>
            <div
              className={`mt-2 font-mono tabular-nums text-3xl font-bold ${getGradeTextClass(
                annualGPA
              )}`}
            >
              {annualGPA !== null ? annualGPA.toFixed(2) : '—'}
            </div>
            <div className="mt-2 text-xs text-slate-500">по итоговым четвертей</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
            <div className="text-xs text-slate-400">Годовой прогноз</div>
            <div className="mt-2 flex items-center gap-2">
              <Award className="h-6 w-6 text-emerald-400 shrink-0" />
              <span className="font-mono tabular-nums text-2xl font-bold text-slate-100">
                {countAnnualFives} / {subjectYearRows.length}
              </span>
            </div>
            <div className="mt-2 text-xs text-slate-400 font-mono tabular-nums">
              {countAnnualFives} пятёрок · {countAnnualFours} четвёрок
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111827] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-300">
              Динамика среднего балла по четвертям
            </span>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
              {quarterGPAs.map((q) => (
                <span key={q.quarter} className="text-slate-400">
                  Ч{q.quarter}:{' '}
                  <strong className={getGradeTextClass(q.summary.overallGPA)}>
                    {q.summary.overallGPA !== null ? q.summary.overallGPA.toFixed(2) : '—'}
                  </strong>
                </span>
              ))}
            </div>
          </div>

          <svg viewBox="0 0 440 110" className="w-full h-24 overflow-visible">
            {/* Reference lines 5.0, 4.0, 3.0 */}
            {[5, 4, 3].map((val) => {
              const y = 110 - 18 - ((val - 2) / 3) * (110 - 36);
              return (
                <g key={val}>
                  <line
                    x1="36"
                    y1={y}
                    x2="412"
                    y2={y}
                    stroke="#1E293B"
                    strokeDasharray="3 3"
                  />
                  <text
                    x="10"
                    y={y + 3}
                    fill="#64748B"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {val}.0
                  </text>
                </g>
              );
            })}

            {chartPoints.length > 1 && (
              <polyline
                fill="none"
                stroke="#6366F1"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={chartPoints.map((p) => `${p.x},${p.y}`).join(' ')}
              />
            )}

            {chartPoints.map((p) => (
              <g key={p.quarter}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r="4.5"
                  fill="#0B0F17"
                  stroke="#6366F1"
                  strokeWidth="2.5"
                />
                <text
                  x={p.x}
                  y={p.y - 9}
                  textAnchor="middle"
                  fill="#E2E8F0"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {p.val.toFixed(2)}
                </text>
              </g>
            ))}
          </svg>
        </div>
      </div>

      {/* Report Matrix Table */}
      <div className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0E1420] text-[11px] font-medium text-slate-400">
                <th className="py-3.5 pl-5 pr-3">Предмет</th>
                <th className="py-3.5 px-3 text-center">1 четверть</th>
                <th className="py-3.5 px-3 text-center">2 четверть</th>
                <th className="py-3.5 px-3 text-center">3 четверть</th>
                <th className="py-3.5 px-3 text-center">4 четверть</th>
                <th className="py-3.5 pl-3 pr-5 text-right">Годовая (прогноз)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-sm">
              {subjectYearRows.map(({ subject, year }) => (
                <tr key={subject.id} className="hover:bg-slate-800/25 transition-colors">
                  <td className="py-3.5 pl-5 pr-3 whitespace-nowrap">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: subject.color }}
                      />
                      <span className="font-medium text-slate-100">{subject.name}</span>
                    </div>
                  </td>

                  {([1, 2, 3, 4] as Quarter[]).map((q) => {
                    const qStats = year.quarters[q];
                    const confirmed = state.finalGrades[`${subject.id}-${q}`];
                    const displayGrade = confirmed ?? qStats.projectedGrade;
                    return (
                      <td key={q} className="py-3.5 px-3 text-center whitespace-nowrap">
                        {displayGrade !== null ? (
                          <button
                            type="button"
                            onClick={() => setModalTarget({ subject, quarter: q })}
                            className="inline-flex flex-col items-center gap-0.5 group"
                            title={
                              confirmed
                                ? 'Выставленная итоговая оценка за четверть'
                                : 'Прогноз по средневзвешенной'
                            }
                          >
                            <span
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-md border font-mono tabular-nums text-sm font-bold transition-transform group-hover:scale-105 ${getGradeSurfaceClass(
                                displayGrade
                              )}`}
                            >
                              {displayGrade}
                            </span>
                            <span className="font-mono tabular-nums text-[10px] text-slate-500">
                              {qStats.average !== null ? qStats.average.toFixed(2) : 'итог'}
                            </span>
                          </button>
                        ) : (
                          <span className="font-mono text-xs text-slate-600">—</span>
                        )}
                      </td>
                    );
                  })}

                  <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                    {year.annualGrade !== null ? (
                      <div className="inline-flex items-center gap-2.5">
                        <span className="font-mono tabular-nums text-xs text-slate-400">
                          {year.annualAverage?.toFixed(2)}
                        </span>
                        <span
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-md border font-mono tabular-nums text-sm font-bold ${getGradeSurfaceClass(
                            year.annualGrade
                          )}`}
                        >
                          {year.annualGrade}
                        </span>
                      </div>
                    ) : (
                      <span className="text-slate-600 font-mono text-xs">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalTarget && (
        <WhatIfModal
          subject={modalTarget.subject}
          quarter={modalTarget.quarter}
          onClose={() => setModalTarget(null)}
        />
      )}
    </div>
  );
};
