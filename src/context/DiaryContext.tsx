import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import {
  ActiveTab,
  AppMode,
  AttendanceMark,
  BellSlot,
  DiarySettings,
  DiaryState,
  GradeEntry,
  GradePrices,
  GradeValue,
  HomeworkItem,
  Quarter,
  ScheduleSlot,
  Subject,
  WorkType,
} from '../types/diary';
import { calculateSubjectStats } from '../utils/gradeMath';
import { DEFAULT_DIARY_STATE, EMPTY_DIARY_STATE } from '../data/defaultData';

const STORAGE_KEY = 'academik_school_diary_v1';
const WEIGHT_MIGRATION_KEY = 'academik_weight2_migrated_v1';

interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'info' | 'warning';
}

interface DiaryContextValue {
  state: DiaryState;
  mode: AppMode;
  activeTab: ActiveTab;
  selectedQuarter: Quarter;
  isFullscreen: boolean;
  toasts: ToastMessage[];
  setMode: (mode: AppMode) => void;
  setActiveTab: (tab: ActiveTab) => void;
  setSelectedQuarter: (q: Quarter) => void;
  setFullscreen: (value: boolean) => void;
  toggleFullscreen: () => void;
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;

  // Grade actions
  addGrade: (entry: Omit<GradeEntry, 'id'>) => void;
  updateGrade: (id: string, patch: Partial<Omit<GradeEntry, 'id'>>) => void;
  deleteGrade: (id: string) => void;

  // Attendance & Final Quarter Grade actions
  setAttendance: (subjectId: string, date: string, quarter: Quarter, mark: AttendanceMark | null) => void;
  commitCellInput: (params: {
    subjectId: string;
    date: string;
    quarter: Quarter;
    gradeValues: GradeValue[];
    attendanceMark: AttendanceMark | null;
    defaultWorkTypeId: string;
    defaultWeight: number;
    defaultExcludeFromBalance?: boolean;
  }) => void;
  setFinalGrade: (subjectId: string, quarter: Quarter, value: GradeValue | null) => void;
  autoFillQuarterFinalGrades: (quarter: Quarter) => void;

  // Homework actions
  addHomework: (item: Omit<HomeworkItem, 'id'>) => void;
  toggleHomework: (id: string) => void;
  deleteHomework: (id: string) => void;

  // Schedule actions
  addScheduleSlot: (slot: Omit<ScheduleSlot, 'id'>) => void;
  updateScheduleSlot: (id: string, patch: Partial<Omit<ScheduleSlot, 'id'>>) => void;
  deleteScheduleSlot: (id: string) => void;
  moveScheduleSlot: (id: string, direction: 'up' | 'down') => void;

  // Subject actions
  addSubject: (subject: Omit<Subject, 'id'>) => void;
  updateSubject: (id: string, patch: Partial<Omit<Subject, 'id'>>) => void;
  deleteSubject: (id: string) => void;

  // Settings actions
  updateSettings: (patch: Partial<DiarySettings>) => void;
  updateWorkType: (id: string, patch: Partial<Omit<WorkType, 'id'>>) => void;
  addWorkType: (wt: Omit<WorkType, 'id'>) => void;
  deleteWorkType: (id: string) => void;
  updateBell: (lessonNumber: number, patch: Partial<BellSlot>) => void;

  // Password-protected grade prices & server updates
  isPriceUnlocked: boolean;
  unlockPriceSettings: (password: string) => Promise<{ ok: boolean; error?: string }>;
  lockPriceSettings: () => void;
  saveGradePrices: (prices: GradePrices) => Promise<{ ok: boolean; error?: string }>;
  fetchSystemStatus: () => Promise<{
    ok: boolean;
    isProd?: boolean;
    buildId?: string;
    bundle?: string | null;
    distBuiltAt?: string | null;
    startedAt?: string;
    hasGit?: boolean;
  }>;
  uploadSystemUpdateZip: (file: File) => Promise<{
    ok: boolean;
    restarted?: boolean;
    backupFile?: string;
    error?: string;
  }>;
  triggerGithubUpdate: () => Promise<{
    ok: boolean;
    restarted?: boolean;
    backupFile?: string;
    error?: string;
  }>;

  // Data management
  loadDemoData: () => void;
  clearAllData: () => void;
  importStateJson: (raw: string) => boolean;
  exportStateJson: () => string;
}

const DiaryContext = createContext<DiaryContextValue | null>(null);

function loadInitialState(): DiaryState {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return DEFAULT_DIARY_STATE;
    const parsed = JSON.parse(saved) as Partial<DiaryState>;
    if (!parsed || !parsed.settings || !Array.isArray(parsed.subjects)) {
      return DEFAULT_DIARY_STATE;
    }
    const needsWeightMigration = !localStorage.getItem(WEIGHT_MIGRATION_KEY);
    const rawWorkTypes =
      parsed.settings.workTypes && parsed.settings.workTypes.length > 0
        ? parsed.settings.workTypes
        : DEFAULT_DIARY_STATE.settings.workTypes;
    const rawGrades = Array.isArray(parsed.grades) ? parsed.grades : [];

    if (needsWeightMigration) {
      localStorage.setItem(WEIGHT_MIGRATION_KEY, '1');
    }

    return {
      settings: {
        ...DEFAULT_DIARY_STATE.settings,
        ...parsed.settings,
        gradePrices: {
          ...DEFAULT_DIARY_STATE.settings.gradePrices,
          ...(parsed.settings.gradePrices || {}),
        },
        quarters: {
          ...DEFAULT_DIARY_STATE.settings.quarters,
          ...(parsed.settings.quarters || {}),
        },
        workTypes: needsWeightMigration
          ? rawWorkTypes.map((wt) => ({ ...wt, weight: 2 }))
          : rawWorkTypes,
        bells:
          parsed.settings.bells && parsed.settings.bells.length > 0
            ? parsed.settings.bells
            : DEFAULT_DIARY_STATE.settings.bells,
      },
      subjects: parsed.subjects,
      schedule: Array.isArray(parsed.schedule) ? parsed.schedule : [],
      grades: needsWeightMigration
        ? rawGrades.map((g) => ({ ...g, weight: 2 }))
        : rawGrades,
      homework: Array.isArray(parsed.homework) ? parsed.homework : [],
      attendance: Array.isArray(parsed.attendance) ? parsed.attendance : [],
      finalGrades:
        parsed.finalGrades && typeof parsed.finalGrades === 'object'
          ? parsed.finalGrades
          : {},
    };
  } catch {
    return DEFAULT_DIARY_STATE;
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export const DiaryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<DiaryState>(loadInitialState);
  const [mode, setModeState] = useState<AppMode>('student');
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [selectedQuarter, setSelectedQuarter] = useState<Quarter>(
    () => loadInitialState().settings.activeQuarter
  );
  const [isFullscreen, setFullscreen] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toggleFullscreen = useCallback(() => {
    setFullscreen((prev) => !prev);
  }, []);
  const [priceAuthToken, setPriceAuthToken] = useState<string | null>(null);
  const hasLoadedFromServerRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  // Load persisted diary state from SQLite backend on mount
  useEffect(() => {
    let cancelled = false;
    fetch('/api/diary')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<DiaryState>;
      })
      .then((serverState) => {
        if (cancelled) return;
        if (serverState && serverState.settings && Array.isArray(serverState.subjects)) {
          setState(serverState);
          setSelectedQuarter(serverState.settings.activeQuarter || 1);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(serverState));
          } catch {
            // ignore quota errors
          }
        }
        hasLoadedFromServerRef.current = true;
      })
      .catch((err) => {
        console.error('Failed to load diary from SQLite API, using cached state:', err);
        hasLoadedFromServerRef.current = true;
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Persist changes to SQLite backend (debounced) + localStorage fallback
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error('Failed to persist diary cache', err);
    }

    if (!hasLoadedFromServerRef.current) return;

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = window.setTimeout(() => {
      fetch('/api/diary', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state),
      }).catch((err) => {
        console.error('Failed to save diary to SQLite:', err);
      });
    }, 200);

    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [state]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'success') => {
      const id = makeId('toast');
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 2800);
    },
    [dismissToast]
  );

  const setMode = useCallback(
    (nextMode: AppMode) => {
      setModeState(nextMode);
      if (nextMode === 'admin') {
        if (!activeTab.startsWith('admin-')) {
          setActiveTab('admin-grades');
        }
      } else {
        if (activeTab.startsWith('admin-')) {
          setActiveTab('overview');
        }
      }
    },
    [activeTab]
  );

  // Grades
  const addGrade = useCallback(
    (entry: Omit<GradeEntry, 'id'>) => {
      const id = makeId('g');
      setState((prev) => ({
        ...prev,
        grades: [{ ...entry, weight: 2, id }, ...prev.grades],
      }));
      notify(`Оценка ${entry.value} добавлена`);
    },
    [notify]
  );

  const updateGrade = useCallback(
    (id: string, patch: Partial<Omit<GradeEntry, 'id'>>) => {
      setState((prev) => ({
        ...prev,
        grades: prev.grades.map((g) => (g.id === id ? { ...g, ...patch } : g)),
      }));
      if ('excludeFromBalance' in patch && Object.keys(patch).length === 1) {
        notify(
          patch.excludeFromBalance === true
            ? 'Оценка убрана из баланса'
            : patch.excludeFromBalance === false
              ? 'Оценка учтена в балансе'
              : 'Учёт оценки в балансе обновлён',
          'info'
        );
      } else {
        notify('Оценка обновлена');
      }
    },
    [notify]
  );

  const deleteGrade = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        grades: prev.grades.filter((g) => g.id !== id),
      }));
      notify('Оценка удалена', 'info');
    },
    [notify]
  );

  // Attendance & Final Grades
  const setAttendance = useCallback(
    (subjectId: string, date: string, quarter: Quarter, mark: AttendanceMark | null) => {
      setState((prev) => {
        const filtered = prev.attendance.filter(
          (a) => !(a.subjectId === subjectId && a.date === date && a.quarter === quarter)
        );
        if (mark === null) {
          return { ...prev, attendance: filtered };
        }
        return {
          ...prev,
          attendance: [
            ...filtered,
            {
              id: makeId('att'),
              subjectId,
              mark,
              quarter,
              date,
            },
          ],
        };
      });
      notify(mark ? `Отметка «${mark}» поставлена` : 'Отметка снята', mark ? 'success' : 'info');
    },
    [notify]
  );

  const commitCellInput = useCallback(
    ({
      subjectId,
      date,
      quarter,
      gradeValues,
      attendanceMark,
      defaultWorkTypeId,
      defaultExcludeFromBalance,
    }: {
      subjectId: string;
      date: string;
      quarter: Quarter;
      gradeValues: GradeValue[];
      attendanceMark: AttendanceMark | null;
      defaultWorkTypeId: string;
      defaultWeight: number;
      defaultExcludeFromBalance?: boolean;
    }) => {
      setState((prev) => {
        const existingCellGrades = prev.grades.filter(
          (g) => g.subjectId === subjectId && g.date === date && g.quarter === quarter
        );
        const existingCellAtt = prev.attendance.find(
          (a) => a.subjectId === subjectId && a.date === date && a.quarter === quarter
        );

        const sameGrades =
          existingCellGrades.length === gradeValues.length &&
          existingCellGrades.every((g, idx) => g.value === gradeValues[idx]);
        const sameAtt = (existingCellAtt?.mark ?? null) === attendanceMark;

        if (sameGrades && sameAtt) {
          return prev;
        }

        const otherGrades = prev.grades.filter(
          (g) => !(g.subjectId === subjectId && g.date === date && g.quarter === quarter)
        );
        const nextCellGrades: GradeEntry[] = gradeValues.map((val, idx) => {
          const prevEntry = existingCellGrades[idx];
          if (prevEntry && prevEntry.value === val) {
            return prevEntry;
          }
          return {
            id: makeId('g'),
            subjectId,
            value: val,
            workTypeId: defaultWorkTypeId,
            weight: 2,
            quarter,
            date,
            ...(typeof defaultExcludeFromBalance === 'boolean'
              ? { excludeFromBalance: defaultExcludeFromBalance }
              : {}),
          };
        });

        const otherAtt = prev.attendance.filter(
          (a) => !(a.subjectId === subjectId && a.date === date && a.quarter === quarter)
        );
        const nextAtt = attendanceMark
          ? [
              ...otherAtt,
              {
                id: existingCellAtt?.id || makeId('att'),
                subjectId,
                mark: attendanceMark,
                quarter,
                date,
              },
            ]
          : otherAtt;

        return {
          ...prev,
          grades: [...nextCellGrades, ...otherGrades],
          attendance: nextAtt,
        };
      });
    },
    []
  );

  const setFinalGrade = useCallback(
    (subjectId: string, quarter: Quarter, value: GradeValue | null) => {
      const key = `${subjectId}-${quarter}`;
      setState((prev) => {
        const next = { ...prev.finalGrades };
        if (value === null) {
          delete next[key];
        } else {
          next[key] = value;
        }
        return { ...prev, finalGrades: next };
      });
      notify(value ? `Итог ${value} выставлен` : 'Итоговая оценка очищена');
    },
    [notify]
  );

  const autoFillQuarterFinalGrades = useCallback(
    (quarter: Quarter) => {
      let updatedCount = 0;
      setState((prev) => {
        const nextFinals = { ...prev.finalGrades };
        for (const subj of prev.subjects) {
          const subGrades = prev.grades.filter(
            (g) => g.subjectId === subj.id && g.quarter === quarter
          );
          const stats = calculateSubjectStats(subGrades, prev.settings);
          if (stats.projectedGrade !== null) {
            nextFinals[`${subj.id}-${quarter}`] = stats.projectedGrade;
            updatedCount++;
          }
        }
        return { ...prev, finalGrades: nextFinals };
      });
      notify(`Итоги за ${quarter} четверть заполнены по средневзвешенной (${updatedCount} предм.)`);
    },
    [notify]
  );

  // Homework
  const addHomework = useCallback(
    (item: Omit<HomeworkItem, 'id'>) => {
      const id = makeId('hw');
      setState((prev) => ({
        ...prev,
        homework: [{ ...item, id }, ...prev.homework],
      }));
      notify('Домашнее задание добавлено');
    },
    [notify]
  );

  const toggleHomework = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      homework: prev.homework.map((h) => (h.id === id ? { ...h, done: !h.done } : h)),
    }));
  }, []);

  const deleteHomework = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        homework: prev.homework.filter((h) => h.id !== id),
      }));
      notify('Задание удалено', 'info');
    },
    [notify]
  );

  // Schedule
  const addScheduleSlot = useCallback(
    (slot: Omit<ScheduleSlot, 'id'>) => {
      const id = makeId('slot');
      setState((prev) => ({
        ...prev,
        schedule: [...prev.schedule, { ...slot, id }],
      }));
      notify('Урок добавлен в расписание');
    },
    [notify]
  );

  const updateScheduleSlot = useCallback(
    (id: string, patch: Partial<Omit<ScheduleSlot, 'id'>>) => {
      setState((prev) => ({
        ...prev,
        schedule: prev.schedule.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }));
    },
    []
  );

  const deleteScheduleSlot = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        schedule: prev.schedule.filter((s) => s.id !== id),
      }));
      notify('Урок удалён из расписания', 'info');
    },
    [notify]
  );

  const moveScheduleSlot = useCallback((id: string, direction: 'up' | 'down') => {
    setState((prev) => {
      const target = prev.schedule.find((s) => s.id === id);
      if (!target) return prev;
      const daySlots = prev.schedule
        .filter((s) => s.dayOfWeek === target.dayOfWeek)
        .sort((a, b) => a.lessonNumber - b.lessonNumber);
      const idx = daySlots.findIndex((s) => s.id === id);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= daySlots.length) return prev;

      const current = daySlots[idx];
      const neighbor = daySlots[swapIdx];

      return {
        ...prev,
        schedule: prev.schedule.map((s) => {
          if (s.id === current.id) {
            return {
              ...s,
              lessonNumber: neighbor.lessonNumber,
              startTime: neighbor.startTime,
              endTime: neighbor.endTime,
            };
          }
          if (s.id === neighbor.id) {
            return {
              ...s,
              lessonNumber: current.lessonNumber,
              startTime: current.startTime,
              endTime: current.endTime,
            };
          }
          return s;
        }),
      };
    });
  }, []);

  // Subjects
  const addSubject = useCallback(
    (subject: Omit<Subject, 'id'>) => {
      const id = makeId('subj');
      setState((prev) => ({
        ...prev,
        subjects: [...prev.subjects, { ...subject, id }],
      }));
      notify(`Предмет «${subject.name}» добавлен`);
    },
    [notify]
  );

  const updateSubject = useCallback(
    (id: string, patch: Partial<Omit<Subject, 'id'>>) => {
      setState((prev) => ({
        ...prev,
        subjects: prev.subjects.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }));
      notify('Предмет обновлён');
    },
    [notify]
  );

  const deleteSubject = useCallback(
    (id: string) => {
    setState((prev) => ({
        ...prev,
        subjects: prev.subjects.filter((s) => s.id !== id),
        schedule: prev.schedule.filter((sl) => sl.subjectId !== id),
        grades: prev.grades.filter((g) => g.subjectId !== id),
        homework: prev.homework.filter((h) => h.subjectId !== id),
        attendance: prev.attendance.filter((a) => a.subjectId !== id),
      }));
      notify('Предмет и связанные записи удалены', 'info');
    },
    [notify]
  );

  // Settings
  const updateSettings = useCallback(
    (patch: Partial<DiarySettings>) => {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
      if (patch.activeQuarter) {
        setSelectedQuarter(patch.activeQuarter);
      }
      notify('Настройки сохранены');
    },
    [notify]
  );

  const updateWorkType = useCallback((id: string, patch: Partial<Omit<WorkType, 'id'>>) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        workTypes: prev.settings.workTypes.map((wt) =>
          wt.id === id ? { ...wt, ...patch } : wt
        ),
      },
    }));
  }, []);

  const addWorkType = useCallback(
    (wt: Omit<WorkType, 'id'>) => {
      const id = makeId('wt');
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          workTypes: [...prev.settings.workTypes, { ...wt, id }],
        },
      }));
      notify(`Тип работы «${wt.label}» добавлен`);
    },
    [notify]
  );

  const deleteWorkType = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          workTypes: prev.settings.workTypes.filter((wt) => wt.id !== id),
        },
      }));
      notify('Тип работы удалён', 'info');
    },
    [notify]
  );

  const updateBell = useCallback((lessonNumber: number, patch: Partial<BellSlot>) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        bells: prev.settings.bells.map((b) =>
          b.lessonNumber === lessonNumber ? { ...b, ...patch } : b
        ),
      },
    }));
  }, []);

  const unlockPriceSettings = useCallback(
    async (password: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/price-auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          token?: string;
          error?: string;
        };
        if (!res.ok || !data.token) {
          return { ok: false, error: data.error || 'Неверный пароль' };
        }
        setPriceAuthToken(data.token);
        notify('Настройка цен разблокирована');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Ошибка соединения с сервером' };
      }
    },
    [notify]
  );

  const lockPriceSettings = useCallback(() => {
    const token = priceAuthToken;
    setPriceAuthToken(null);
    if (token) {
      fetch('/api/price-logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    notify('Настройка цен заблокирована', 'info');
  }, [priceAuthToken, notify]);

  const saveGradePrices = useCallback(
    async (prices: GradePrices): Promise<{ ok: boolean; error?: string }> => {
      if (!priceAuthToken) {
        return { ok: false, error: 'Сначала введи пароль' };
      }
      try {
        const res = await fetch('/api/price-settings', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${priceAuthToken}`,
          },
          body: JSON.stringify({ gradePrices: prices }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          gradePrices?: GradePrices;
          error?: string;
        };
        if (res.status === 401) {
          setPriceAuthToken(null);
          return { ok: false, error: data.error || 'Сессия истекла, введи пароль снова' };
        }
        if (!res.ok || !data.gradePrices) {
          return { ok: false, error: data.error || 'Не удалось сохранить цены' };
        }
        setState((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            gradePrices: data.gradePrices!,
          },
        }));
        notify('Цены оценок сохранены');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Ошибка соединения с сервером' };
      }
    },
    [priceAuthToken, notify]
  );

  const fetchSystemStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/system/status', { cache: 'no-store' });
      if (!res.ok) return { ok: false };
      return (await res.json()) as {
        ok: boolean;
        isProd?: boolean;
        buildId?: string;
        bundle?: string | null;
        distBuiltAt?: string | null;
        startedAt?: string;
        hasGit?: boolean;
      };
    } catch {
      return { ok: false };
    }
  }, []);

  const uploadSystemUpdateZip = useCallback(
    async (file: File) => {
      if (!priceAuthToken) {
        return { ok: false, error: 'Сначала введи пароль для разблокировки' };
      }
      try {
        const buffer = await file.arrayBuffer();
        const res = await fetch('/api/system/update-zip', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/zip',
            Authorization: `Bearer ${priceAuthToken}`,
          },
          body: buffer,
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          restarted?: boolean;
          backupFile?: string;
          error?: string;
        };
        if (res.status === 401) {
          setPriceAuthToken(null);
          return { ok: false, error: data.error || 'Сессия истекла, введи пароль снова' };
        }
        if (!res.ok || !data.ok) {
          return { ok: false, error: data.error || 'Ошибка обновления из ZIP-архива' };
        }
        notify('Обновление установлено, сервер перезапускается...');
        return {
          ok: true,
          restarted: data.restarted,
          backupFile: data.backupFile,
        };
      } catch {
        return { ok: false, error: 'Ошибка соединения с сервером при загрузке архива' };
      }
    },
    [priceAuthToken, notify]
  );

  const triggerGithubUpdate = useCallback(async () => {
    if (!priceAuthToken) {
      return { ok: false, error: 'Сначала введи пароль для разблокировки' };
    }
    try {
      const res = await fetch('/api/system/update-github', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${priceAuthToken}`,
        },
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        restarted?: boolean;
        backupFile?: string;
        error?: string;
      };
      if (res.status === 401) {
        setPriceAuthToken(null);
        return { ok: false, error: data.error || 'Сессия истекла, введи пароль снова' };
      }
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Не удалось обновиться с GitHub' };
      }
      notify('Код с GitHub скачан и собран, сервер перезапускается...');
      return {
        ok: true,
        restarted: data.restarted,
        backupFile: data.backupFile,
      };
    } catch {
      return { ok: false, error: 'Ошибка соединения с сервером' };
    }
  }, [priceAuthToken, notify]);

  // Data management
  const loadDemoData = useCallback(() => {
    setState((prev) => ({
      ...DEFAULT_DIARY_STATE,
      settings: {
        ...DEFAULT_DIARY_STATE.settings,
        gradePrices: prev.settings.gradePrices,
      },
    }));
    setSelectedQuarter(DEFAULT_DIARY_STATE.settings.activeQuarter);
    notify('Загружен демонстрационный учебный год');
  }, [notify]);

  const clearAllData = useCallback(() => {
    setState((prev) => ({
      ...EMPTY_DIARY_STATE,
      settings: {
        ...EMPTY_DIARY_STATE.settings,
        gradePrices: prev.settings.gradePrices,
      },
    }));
    notify('Все предметы, оценки и расписание очищены', 'warning');
  }, [notify]);

  const exportStateJson = useCallback(() => {
    return JSON.stringify(state, null, 2);
  }, [state]);

  const importStateJson = useCallback(
    (raw: string) => {
      try {
        const parsed = JSON.parse(raw) as DiaryState;
        if (!parsed.settings || !Array.isArray(parsed.subjects)) {
          notify('Неверный формат файла резервной копии', 'warning');
          return false;
        }
        setState((prev) => ({
          ...parsed,
          settings: {
            ...parsed.settings,
            gradePrices: prev.settings.gradePrices,
          },
        }));
        setSelectedQuarter(parsed.settings.activeQuarter || 1);
        notify('Дневник успешно восстановлен из файла');
        return true;
      } catch {
        notify('Ошибка чтения JSON-файла', 'warning');
        return false;
      }
    },
    [notify]
  );

  return (
    <DiaryContext.Provider
      value={{
        state,
        mode,
        activeTab,
        selectedQuarter,
        isFullscreen,
        toasts,
        setMode,
        setActiveTab,
        setSelectedQuarter,
        setFullscreen,
        toggleFullscreen,
        notify,
        dismissToast,
        addGrade,
        updateGrade,
        deleteGrade,
        setAttendance,
        commitCellInput,
        setFinalGrade,
        autoFillQuarterFinalGrades,
        addHomework,
        toggleHomework,
        deleteHomework,
        addScheduleSlot,
        updateScheduleSlot,
        deleteScheduleSlot,
        moveScheduleSlot,
        addSubject,
        updateSubject,
        deleteSubject,
        updateSettings,
        updateWorkType,
        addWorkType,
        deleteWorkType,
        updateBell,
        isPriceUnlocked: Boolean(priceAuthToken),
        unlockPriceSettings,
        lockPriceSettings,
        saveGradePrices,
        fetchSystemStatus,
        uploadSystemUpdateZip,
        triggerGithubUpdate,
        loadDemoData,
        clearAllData,
        importStateJson,
        exportStateJson,
      }}
    >
      {children}
    </DiaryContext.Provider>
  );
};

export function useDiary() {
  const ctx = useContext(DiaryContext);
  if (!ctx) throw new Error('useDiary must be used inside DiaryProvider');
  return ctx;
}
