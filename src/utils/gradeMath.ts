import {
  DayOfWeek,
  DiarySettings,
  GradeEntry,
  GradeValue,
  Quarter,
  ScheduleSlot,
  Subject,
} from '../types/diary';

export const DAY_NAMES: Record<DayOfWeek, string> = {
  1: 'Понедельник',
  2: 'Вторник',
  3: 'Среда',
  4: 'Четверг',
  5: 'Пятница',
  6: 'Суббота',
};

export const DAY_SHORT: Record<DayOfWeek, string> = {
  1: 'Пн',
  2: 'Вт',
  3: 'Ср',
  4: 'Чт',
  5: 'Пт',
  6: 'Сб',
};

export interface UpgradeOption {
  workTypeId: string;
  workTypeLabel: string;
  weight: number;
  neededFives: number;
  resultingAverage: number;
}

export interface SubjectStats {
  count: number;
  weightedSum: number;
  totalWeight: number;
  average: number | null;
  simpleAverage: number | null;
  projectedGrade: GradeValue | null;
  trend: 'up' | 'down' | 'stable';
  nextTargetGrade: GradeValue | null;
  nextThreshold: number | null;
  upgradeOptions: UpgradeOption[];
  toFiveOptions: UpgradeOption[];
  dropWarning: string | null;
  safetySummary: string | null;
}

export function getProjectedGrade(
  average: number | null,
  settings: DiarySettings
): GradeValue | null {
  if (average === null) return null;
  const eps = 1e-6;
  if (average + eps >= settings.fiveThreshold) return 5;
  if (average + eps >= settings.fourThreshold) return 4;
  if (average + eps >= settings.threeThreshold) return 3;
  return 2;
}

function computeNeededFives(
  weightedSum: number,
  totalWeight: number,
  threshold: number,
  settings: DiarySettings
): UpgradeOption[] {
  const options: UpgradeOption[] = [];
  const sortedTypes = [...settings.workTypes].sort((a, b) => b.weight - a.weight);

  for (const wt of sortedTypes) {
    if (wt.weight <= 0 || 5 <= threshold) continue;
    const numerator = threshold * totalWeight - weightedSum;
    const denom = wt.weight * (5 - threshold);
    const n = Math.max(1, Math.ceil((numerator - 1e-9) / denom));
    if (n <= 15) {
      const resultingAverage =
        (weightedSum + n * wt.weight * 5) / (totalWeight + n * wt.weight);
      options.push({
        workTypeId: wt.id,
        workTypeLabel: wt.label,
        weight: wt.weight,
        neededFives: n,
        resultingAverage,
      });
    }
  }
  return options;
}

export function calculateSubjectStats(
  grades: GradeEntry[],
  settings: DiarySettings,
  hypothetical: Array<{ value: GradeValue; weight: number }> = []
): SubjectStats {
  const allEntries = [
    ...grades.map((g) => ({ value: g.value, weight: g.weight, date: g.date })),
    ...hypothetical.map((h) => ({ value: h.value, weight: h.weight, date: '9999-99-99' })),
  ];

  if (allEntries.length === 0) {
    return {
      count: 0,
      weightedSum: 0,
      totalWeight: 0,
      average: null,
      simpleAverage: null,
      projectedGrade: null,
      trend: 'stable',
      nextTargetGrade: null,
      nextThreshold: null,
      upgradeOptions: [],
      toFiveOptions: [],
      dropWarning: null,
      safetySummary: null,
    };
  }

  let weightedSum = 0;
  let totalWeight = 0;
  let simpleSum = 0;

  for (const item of allEntries) {
    const w = item.weight > 0 ? item.weight : 2;
    weightedSum += item.value * w;
    totalWeight += w;
    simpleSum += item.value;
  }

  const average = totalWeight > 0 ? weightedSum / totalWeight : null;
  const simpleAverage = simpleSum / allEntries.length;
  const projectedGrade = getProjectedGrade(average, settings);

  // Calculate trend based on chronological grades
  let trend: 'up' | 'down' | 'stable' = 'stable';
  if (allEntries.length >= 4) {
    const sorted = [...allEntries].sort((a, b) => a.date.localeCompare(b.date));
    const splitIdx = Math.floor(sorted.length / 2);
    const firstHalf = sorted.slice(0, splitIdx);
    const secondHalf = sorted.slice(splitIdx);
    const avg1 =
      firstHalf.reduce((acc, g) => acc + g.value * g.weight, 0) /
      firstHalf.reduce((acc, g) => acc + g.weight, 0);
    const avg2 =
      secondHalf.reduce((acc, g) => acc + g.value * g.weight, 0) /
      secondHalf.reduce((acc, g) => acc + g.weight, 0);
    if (avg2 - avg1 >= 0.15) trend = 'up';
    else if (avg1 - avg2 >= 0.15) trend = 'down';
  }

  let nextTargetGrade: GradeValue | null = null;
  let nextThreshold: number | null = null;
  let upgradeOptions: UpgradeOption[] = [];
  let toFiveOptions: UpgradeOption[] = [];

  if (projectedGrade !== null && projectedGrade < 5) {
    nextTargetGrade = (projectedGrade + 1) as GradeValue;
    nextThreshold =
      nextTargetGrade === 5
        ? settings.fiveThreshold
        : nextTargetGrade === 4
          ? settings.fourThreshold
          : settings.threeThreshold;

    upgradeOptions = computeNeededFives(weightedSum, totalWeight, nextThreshold, settings);
    toFiveOptions =
      nextTargetGrade === 5
        ? upgradeOptions
        : computeNeededFives(weightedSum, totalWeight, settings.fiveThreshold, settings);
  }

  // Safety margin: check how sensitive the current projected grade is to a 3 (weight 1) or 4 (weight 1)
  let dropWarning: string | null = null;
  let safetySummary: string | null = null;

  if (average !== null && projectedGrade !== null && projectedGrade > 2) {
    const currentFloor =
      projectedGrade === 5
        ? settings.fiveThreshold
        : projectedGrade === 4
          ? settings.fourThreshold
          : settings.threeThreshold;

    const unitWeight = 2;
    const afterOneThree = (weightedSum + 3 * unitWeight) / (totalWeight + unitWeight);

    if (afterOneThree + 1e-6 < currentFloor) {
      dropWarning = `Пограничный балл: одна «3» снизит итог до ${projectedGrade - 1}`;
    } else if (currentFloor > 3) {
      const safeThrees = Math.floor(
        (weightedSum - currentFloor * totalWeight) / ((currentFloor - 3) * unitWeight) - 1e-9
      );
      if (safeThrees > 0) {
        safetySummary = `Запас прочности: выдержит до ${safeThrees} ${pluralize(safeThrees, 'тройки', 'троек', 'троек')}`;
      }
    }

    if (projectedGrade === 5 && !dropWarning) {
      const safeFours = Math.floor(
        (weightedSum - settings.fiveThreshold * totalWeight) /
          ((settings.fiveThreshold - 4) * unitWeight) -
          1e-9
      );
      if (safeFours === 0) {
        dropWarning = 'На грани «5»: даже одна «4» опустит балл ниже порога';
      } else if (safeFours > 0 && safeFours <= 3) {
        safetySummary = `Уверенная «5»: запас ${safeFours} ${pluralize(safeFours, 'четвёрка', 'четвёрки', 'четвёрок')}`;
      } else if (safeFours > 3) {
        safetySummary = 'Стабильная «5» с большим запасом';
      }
    }
  }

  return {
    count: allEntries.length,
    weightedSum,
    totalWeight,
    average,
    simpleAverage,
    projectedGrade,
    trend,
    nextTargetGrade,
    nextThreshold,
    upgradeOptions,
    toFiveOptions,
    dropWarning,
    safetySummary,
  };
}

export function pluralize(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
}

export function calculateQuarterSummary(
  subjects: Subject[],
  grades: GradeEntry[],
  quarter: Quarter,
  settings: DiarySettings
) {
  const quarterGrades = grades.filter((g) => g.quarter === quarter);
  let sumAverages = 0;
  let countWithAverages = 0;
  let sumProjected = 0;
  let countFives = 0;
  let countFours = 0;
  let countRisk = 0;

  for (const subject of subjects) {
    const subGrades = quarterGrades.filter((g) => g.subjectId === subject.id);
    const stats = calculateSubjectStats(subGrades, settings);
    if (stats.average !== null && stats.projectedGrade !== null) {
      sumAverages += stats.average;
      sumProjected += stats.projectedGrade;
      countWithAverages++;
      if (stats.projectedGrade === 5) countFives++;
      else if (stats.projectedGrade === 4) countFours++;
      else countRisk++;
    }
  }

  return {
    totalGrades: quarterGrades.length,
    overallGPA: countWithAverages > 0 ? sumAverages / countWithAverages : null,
    projectedGPA: countWithAverages > 0 ? sumProjected / countWithAverages : null,
    countFives,
    countFours,
    countRisk,
    subjectsCount: countWithAverages,
  };
}

export function calculateYearSubjectSummary(
  subjectId: string,
  grades: GradeEntry[],
  settings: DiarySettings
) {
  const quarters: Record<Quarter, SubjectStats> = {
    1: calculateSubjectStats(
      grades.filter((g) => g.subjectId === subjectId && g.quarter === 1),
      settings
    ),
    2: calculateSubjectStats(
      grades.filter((g) => g.subjectId === subjectId && g.quarter === 2),
      settings
    ),
    3: calculateSubjectStats(
      grades.filter((g) => g.subjectId === subjectId && g.quarter === 3),
      settings
    ),
    4: calculateSubjectStats(
      grades.filter((g) => g.subjectId === subjectId && g.quarter === 4),
      settings
    ),
  };

  const projectedValues = ([1, 2, 3, 4] as Quarter[])
    .map((q) => quarters[q].projectedGrade)
    .filter((v): v is GradeValue => v !== null);

  const annualAverage =
    projectedValues.length > 0
      ? projectedValues.reduce((a, b) => a + b, 0) / projectedValues.length
      : null;

  const annualGrade =
    annualAverage !== null ? (Math.round(annualAverage) as GradeValue) : null;

  return { quarters, annualAverage, annualGrade };
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function getSchoolDayInfo(now: Date = new Date()): {
  dayOfWeek: DayOfWeek;
  isSunday: boolean;
} {
  const jsDay = now.getDay(); // 0=Sun, 1=Mon...6=Sat
  if (jsDay === 0) {
    return { dayOfWeek: 1, isSunday: true };
  }
  return { dayOfWeek: jsDay as DayOfWeek, isSunday: false };
}

export function getLessonStatus(
  schedule: ScheduleSlot[],
  dayOfWeek: DayOfWeek,
  now: Date = new Date()
) {
  const daySlots = schedule
    .filter((s) => s.dayOfWeek === dayOfWeek)
    .sort((a, b) => a.lessonNumber - b.lessonNumber);

  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  let activeSlot: ScheduleSlot | null = null;
  let nextSlot: ScheduleSlot | null = null;
  let minutesRemaining = 0;
  let minutesUntilNext = 0;

  for (const slot of daySlots) {
    const start = parseTimeToMinutes(slot.startTime);
    const end = parseTimeToMinutes(slot.endTime);

    if (currentMinutes >= start && currentMinutes < end) {
      activeSlot = slot;
      minutesRemaining = end - currentMinutes;
    } else if (currentMinutes < start && !nextSlot) {
      nextSlot = slot;
      minutesUntilNext = start - currentMinutes;
    }
  }

  return {
    daySlots,
    activeSlot,
    nextSlot,
    minutesRemaining,
    minutesUntilNext,
  };
}

export function formatDateRu(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const monthNames = [
    'янв',
    'фев',
    'мар',
    'апр',
    'май',
    'июн',
    'июл',
    'авг',
    'сен',
    'окт',
    'ноя',
    'дек',
  ];
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  return `${day} ${monthNames[monthIdx] || parts[1]}`;
}

export function getTodayIsoDate(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isSubjectExcludedFromBalance(
  subject?: { name: string; excludeFromBalance?: boolean } | null
): boolean {
  if (!subject) return false;
  if (typeof subject.excludeFromBalance === 'boolean') {
    return subject.excludeFromBalance;
  }
  const n = subject.name.trim().toLowerCase().replace(/ё/g, 'е');
  if (!n) return false;
  return (
    n === 'изо' ||
    n.startsWith('изо ') ||
    n.includes('изобразит') ||
    n.includes('музык') ||
    n.includes('физр') ||
    n.includes('физ-р') ||
    n.includes('физкул') ||
    n.includes('физическая культ') ||
    n.includes('физ. культ') ||
    n.includes('физ.культ') ||
    n.includes('физ культ') ||
    n === 'фк'
  );
}

export function isGradeExcludedFromBalance(
  grade: { excludeFromBalance?: boolean },
  subject?: { name: string; excludeFromBalance?: boolean } | null
): boolean {
  if (typeof grade.excludeFromBalance === 'boolean') {
    return grade.excludeFromBalance;
  }
  return isSubjectExcludedFromBalance(subject);
}

export function isGradeInBalance(
  grade: { excludeFromBalance?: boolean },
  subject?: { name: string; excludeFromBalance?: boolean } | null
): boolean {
  return !isGradeExcludedFromBalance(grade, subject);
}

export function resolveExcludeFromBalance(
  inBalance: boolean,
  subject?: { name: string; excludeFromBalance?: boolean } | null
): boolean | undefined {
  const subjectDefaultInBalance = !isSubjectExcludedFromBalance(subject);
  return inBalance === subjectDefaultInBalance ? undefined : !inBalance;
}

export function getNextGradeExcludeFlag(
  grade: { excludeFromBalance?: boolean },
  subject?: { name: string; excludeFromBalance?: boolean } | null
): boolean | undefined {
  return resolveExcludeFromBalance(!isGradeInBalance(grade, subject), subject);
}

export const DEFAULT_QUARTER_BOUNDS: Record<Quarter, { startDate: string; endDate: string }> = {
  1: { startDate: '2026-09-01', endDate: '2026-10-25' },
  2: { startDate: '2026-11-05', endDate: '2026-12-30' },
  3: { startDate: '2027-01-11', endDate: '2027-03-21' },
  4: { startDate: '2027-04-01', endDate: '2027-05-25' },
};

const WEEKDAY_SHORT_RU = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

export function parseUtcDate(isoDate: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function toIsoUtc(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToIso(isoDate: string, deltaDays: number): string {
  const dt = parseUtcDate(isoDate);
  if (!dt) return isoDate;
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return toIsoUtc(dt);
}

export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}.${parts[1]}`;
}

export function getWeekdayShort(isoDate: string): string {
  const dt = parseUtcDate(isoDate);
  if (!dt) return '';
  return WEEKDAY_SHORT_RU[dt.getUTCDay()] || '';
}

export function getDayOfWeekFromIso(isoDate: string): 0 | DayOfWeek {
  const dt = parseUtcDate(isoDate);
  if (!dt) return 1;
  return dt.getUTCDay() as 0 | DayOfWeek;
}

export function getWeekStartMondayIso(isoDate: string): string {
  const dt = parseUtcDate(isoDate);
  if (!dt) return isoDate;
  const dow = dt.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
  // On Sunday, jump to the upcoming Monday (matching getSchoolDayInfo)
  const offset = dow === 0 ? 1 : -(dow - 1);
  dt.setUTCDate(dt.getUTCDate() + offset);
  return toIsoUtc(dt);
}

export function getWeekDaysList(mondayIso: string): Array<{ dayOfWeek: DayOfWeek; isoDate: string }> {
  return ([1, 2, 3, 4, 5, 6] as DayOfWeek[]).map((dayOfWeek, idx) => ({
    dayOfWeek,
    isoDate: addDaysToIso(mondayIso, idx),
  }));
}

export function buildQuarterSchoolDates(
  quarter: Quarter,
  qCfg: { startDate: string; endDate: string } | undefined,
  schedule: ScheduleSlot[]
): string[] {
  const fallback = DEFAULT_QUARTER_BOUNDS[quarter];
  const startDt = parseUtcDate(qCfg?.startDate || '') || parseUtcDate(fallback.startDate);
  const endDt = parseUtcDate(qCfg?.endDate || '') || parseUtcDate(fallback.endDate);
  if (!startDt || !endDt || startDt > endDt) return [];

  const includeSaturday =
    schedule.length === 0 || schedule.some((s) => s.dayOfWeek === 6);

  const result: string[] = [];
  const cursor = new Date(startDt.getTime());
  let guard = 0;
  while (cursor <= endDt && guard < 150) {
    const dow = cursor.getUTCDay();
    if (dow !== 0 && (dow !== 6 || includeSaturday)) {
      result.push(toIsoUtc(cursor));
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard++;
  }
  return result;
}

export function findQuarterForDate(
  isoDate: string,
  quarters: DiarySettings['quarters'],
  fallbackQuarter: Quarter
): Quarter {
  for (const q of [1, 2, 3, 4] as Quarter[]) {
    const cfg = quarters[q] || DEFAULT_QUARTER_BOUNDS[q];
    if (isoDate >= cfg.startDate && isoDate <= cfg.endDate) {
      return q;
    }
  }
  return fallbackQuarter;
}


