export type Quarter = 1 | 2 | 3 | 4;

export type GradeValue = 2 | 3 | 4 | 5;

export type DayOfWeek = 1 | 2 | 3 | 4 | 5 | 6;

export type AppMode = 'student' | 'admin';

export type ActiveTab =
  | 'overview'
  | 'journal'
  | 'schedule'
  | 'grades'
  | 'balance'
  | 'report'
  | 'admin-grades'
  | 'admin-schedule'
  | 'admin-settings';

export type AttendanceMark = 'Н' | 'У' | 'Б';

export interface AttendanceEntry {
  id: string;
  subjectId: string;
  mark: AttendanceMark;
  quarter: Quarter;
  date: string;
  comment?: string;
}

export interface WorkType {
  id: string;
  label: string;
  shortLabel: string;
  weight: number;
}

export interface BellSlot {
  lessonNumber: number;
  startTime: string;
  endTime: string;
}

export interface QuarterConfig {
  label: string;
  startDate: string;
  endDate: string;
}

export type GradePrices = Record<GradeValue, number>;

export interface DiarySettings {
  studentName: string;
  schoolClass: string;
  activeQuarter: Quarter;
  fiveThreshold: number;
  fourThreshold: number;
  threeThreshold: number;
  gradePrices: GradePrices;
  quarters: Record<Quarter, QuarterConfig>;
  workTypes: WorkType[];
  bells: BellSlot[];
}

export interface Subject {
  id: string;
  name: string;
  teacher: string;
  defaultRoom: string;
  color: string;
  targetGrade: 4 | 5;
  excludeFromBalance?: boolean;
}

export interface ScheduleSlot {
  id: string;
  dayOfWeek: DayOfWeek;
  lessonNumber: number;
  startTime: string;
  endTime: string;
  subjectId: string;
  room: string;
}

export interface GradeEntry {
  id: string;
  subjectId: string;
  value: GradeValue;
  workTypeId: string;
  weight: number;
  quarter: Quarter;
  date: string;
  comment?: string;
  excludeFromBalance?: boolean;
}

export interface HomeworkItem {
  id: string;
  subjectId: string;
  text: string;
  dueDate: string;
  quarter: Quarter;
  done: boolean;
}

export interface DiaryState {
  settings: DiarySettings;
  subjects: Subject[];
  schedule: ScheduleSlot[];
  grades: GradeEntry[];
  homework: HomeworkItem[];
  attendance: AttendanceEntry[];
  finalGrades: Record<string, GradeValue>;
}
