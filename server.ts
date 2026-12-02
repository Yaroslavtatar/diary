import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import express from 'express';
import type { Request, Response } from 'express';
import Database from 'better-sqlite3';
import dotenv from 'dotenv';
import type {
  AttendanceEntry,
  DiarySettings,
  DiaryState,
  GradeEntry,
  GradePrices,
  GradeValue,
  HomeworkItem,
  Quarter,
  ScheduleSlot,
  Subject,
} from './src/types/diary.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SERVER_STARTED_AT = new Date().toISOString();
const GITHUB_TARBALL_URL =
  'https://github.com/Yaroslavtatar/diary/archive/refs/heads/main.tar.gz';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const RAW_DB_PATH = process.env.SQLITE_DB_PATH
  ? path.resolve(process.cwd(), process.env.SQLITE_DB_PATH)
  : path.join(DATA_DIR, 'diary.db');

// Ensure parent directory exists
fs.mkdirSync(path.dirname(RAW_DB_PATH), { recursive: true });

const db = new Database(RAW_DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Initialize normalized SQLite schema
db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    student_name TEXT NOT NULL,
    school_class TEXT NOT NULL,
    active_quarter INTEGER NOT NULL,
    five_threshold REAL NOT NULL,
    four_threshold REAL NOT NULL,
    three_threshold REAL NOT NULL,
    grade_prices_json TEXT,
    quarters_json TEXT NOT NULL,
    work_types_json TEXT NOT NULL,
    bells_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS subjects (
    id TEXT PRIMARY KEY,
    sort_order INTEGER NOT NULL,
    name TEXT NOT NULL,
    teacher TEXT NOT NULL,
    default_room TEXT NOT NULL,
    color TEXT NOT NULL,
    target_grade INTEGER NOT NULL,
    exclude_from_balance INTEGER
  );

  CREATE TABLE IF NOT EXISTS schedule_slots (
    id TEXT PRIMARY KEY,
    day_of_week INTEGER NOT NULL,
    lesson_number INTEGER NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    room TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS grades (
    id TEXT PRIMARY KEY,
    sort_order INTEGER NOT NULL,
    subject_id TEXT NOT NULL,
    value INTEGER NOT NULL,
    work_type_id TEXT NOT NULL,
    weight REAL NOT NULL,
    quarter INTEGER NOT NULL,
    date TEXT NOT NULL,
    comment TEXT,
    exclude_from_balance INTEGER
  );

  CREATE TABLE IF NOT EXISTS homework (
    id TEXT PRIMARY KEY,
    sort_order INTEGER NOT NULL,
    subject_id TEXT NOT NULL,
    text TEXT NOT NULL,
    due_date TEXT NOT NULL,
    quarter INTEGER NOT NULL,
    done INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS attendance (
    id TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL,
    mark TEXT NOT NULL,
    quarter INTEGER NOT NULL,
    date TEXT NOT NULL,
    comment TEXT
  );

  CREATE TABLE IF NOT EXISTS final_grades (
    key TEXT PRIMARY KEY,
    subject_id TEXT NOT NULL,
    quarter INTEGER NOT NULL,
    value INTEGER NOT NULL
  );
`);

const DEFAULT_GRADE_PRICES: GradePrices = { 5: 40, 4: 20, 3: 0, 2: 0 };

const settingsCols = db
  .prepare('PRAGMA table_info(settings)')
  .all() as Array<{ name: string }>;
if (!settingsCols.some((c) => c.name === 'grade_prices_json')) {
  db.exec('ALTER TABLE settings ADD COLUMN grade_prices_json TEXT');
}

const subjectCols = db
  .prepare('PRAGMA table_info(subjects)')
  .all() as Array<{ name: string }>;
if (!subjectCols.some((c) => c.name === 'exclude_from_balance')) {
  db.exec('ALTER TABLE subjects ADD COLUMN exclude_from_balance INTEGER');
}

const gradeCols = db
  .prepare('PRAGMA table_info(grades)')
  .all() as Array<{ name: string }>;
if (!gradeCols.some((c) => c.name === 'exclude_from_balance')) {
  db.exec('ALTER TABLE grades ADD COLUMN exclude_from_balance INTEGER');
}

const DEFAULT_PRICE_PASS_SALT = 'a245597f382739897feb79a2b46db6cd';
const DEFAULT_PRICE_PASS_HASH =
  'a8403ba7136d516f61fb9d4a0106f4fbd360bf86000aa9b9d6ae19238c4f785858460efbd2f4249222f261535f351e2536c9ff6da117e84e7cae060b1d35add7';
const PRICE_SESSION_TTL_MS = 4 * 60 * 60 * 1000;
const activePriceSessions = new Map<string, number>();

function verifyPricePassword(inputPassword: string): boolean {
  if (typeof inputPassword !== 'string' || inputPassword.length === 0 || inputPassword.length > 128) {
    return false;
  }
  const envPass = process.env.PRICE_SETTINGS_PASSWORD?.trim();
  if (envPass) {
    const a = Buffer.from(inputPassword, 'utf8');
    const b = Buffer.from(envPass, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const derived = crypto.scryptSync(inputPassword, DEFAULT_PRICE_PASS_SALT, 64);
  const expected = Buffer.from(DEFAULT_PRICE_PASS_HASH, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

function issuePriceToken(): string {
  const now = Date.now();
  for (const [k, exp] of activePriceSessions.entries()) {
    if (exp <= now) activePriceSessions.delete(k);
  }
  const token = crypto.randomBytes(32).toString('hex');
  activePriceSessions.set(token, now + PRICE_SESSION_TTL_MS);
  return token;
}

function getBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length > 0 ? token : null;
}

function isValidPriceToken(req: Request): boolean {
  const token = getBearerToken(req);
  if (!token) return false;
  const exp = activePriceSessions.get(token);
  if (!exp) return false;
  if (exp <= Date.now()) {
    activePriceSessions.delete(token);
    return false;
  }
  return true;
}

function sanitizeGradePrices(raw: unknown): GradePrices | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const grades: GradeValue[] = [5, 4, 3, 2];
  const result: Partial<GradePrices> = {};
  for (const g of grades) {
    const val = Number(obj[String(g)]);
    if (!Number.isFinite(val) || val < -100000 || val > 100000) {
      return null;
    }
    result[g] = Math.round(val * 100) / 100;
  }
  return result as GradePrices;
}

function parseStoredGradePrices(rawJson: unknown): GradePrices {
  if (typeof rawJson === 'string' && rawJson.trim()) {
    try {
      const parsed = sanitizeGradePrices(JSON.parse(rawJson));
      if (parsed) return parsed;
    } catch {
      // ignore invalid json
    }
  }
  return { ...DEFAULT_GRADE_PRICES };
}

const INITIAL_SEED_STATE: DiaryState = {
  settings: {
    studentName: 'Мой дневник',
    schoolClass: '10А класс',
    activeQuarter: 2,
    fiveThreshold: 4.5,
    fourThreshold: 3.5,
    threeThreshold: 2.5,
    gradePrices: { ...DEFAULT_GRADE_PRICES },
    quarters: {
      1: { label: '1 четверть', startDate: '2026-09-01', endDate: '2026-10-25' },
      2: { label: '2 четверть', startDate: '2026-11-05', endDate: '2026-12-30' },
      3: { label: '3 четверть', startDate: '2027-01-11', endDate: '2027-03-21' },
      4: { label: '4 четверть', startDate: '2027-04-01', endDate: '2027-05-25' },
    },
    workTypes: [
      { id: 'control', label: 'Контрольная работа', shortLabel: 'Контр.', weight: 2 },
      { id: 'test', label: 'Самостоятельная / Тест', shortLabel: 'Тест', weight: 2 },
      { id: 'answer', label: 'Ответ на уроке', shortLabel: 'Ответ', weight: 2 },
      { id: 'homework', label: 'Домашняя работа', shortLabel: 'ДЗ', weight: 2 },
    ],
    bells: [
      { lessonNumber: 1, startTime: '08:30', endTime: '09:15' },
      { lessonNumber: 2, startTime: '09:25', endTime: '10:10' },
      { lessonNumber: 3, startTime: '10:30', endTime: '11:15' },
      { lessonNumber: 4, startTime: '11:35', endTime: '12:20' },
      { lessonNumber: 5, startTime: '12:35', endTime: '13:20' },
      { lessonNumber: 6, startTime: '13:30', endTime: '14:15' },
      { lessonNumber: 7, startTime: '14:25', endTime: '15:10' },
    ],
  },
  subjects: [
    { id: 'alg', name: 'Алгебра', teacher: 'Соколова Е.В.', defaultRoom: '304', color: '#6366F1', targetGrade: 5 },
    { id: 'geom', name: 'Геометрия', teacher: 'Соколова Е.В.', defaultRoom: '304', color: '#8B5CF6', targetGrade: 5 },
    { id: 'rus', name: 'Русский язык', teacher: 'Морозова Т.А.', defaultRoom: '212', color: '#38BDF8', targetGrade: 5 },
    { id: 'lit', name: 'Литература', teacher: 'Морозова Т.А.', defaultRoom: '212', color: '#EC4899', targetGrade: 5 },
    { id: 'phys', name: 'Физика', teacher: 'Кузнецов И.П.', defaultRoom: '408', color: '#F59E0B', targetGrade: 4 },
    { id: 'inf', name: 'Информатика', teacher: 'Волков Д.С.', defaultRoom: '205', color: '#10B981', targetGrade: 5 },
    { id: 'hist', name: 'История', teacher: 'Белова О.Н.', defaultRoom: '118', color: '#F97316', targetGrade: 4 },
    { id: 'eng', name: 'Английский язык', teacher: 'Никитина А.М.', defaultRoom: '311', color: '#06B6D4', targetGrade: 5 },
  ],
  schedule: [
    { id: 's-1-1', dayOfWeek: 1, lessonNumber: 1, startTime: '08:30', endTime: '09:15', subjectId: 'alg', room: '304' },
    { id: 's-1-2', dayOfWeek: 1, lessonNumber: 2, startTime: '09:25', endTime: '10:10', subjectId: 'rus', room: '212' },
    { id: 's-1-3', dayOfWeek: 1, lessonNumber: 3, startTime: '10:30', endTime: '11:15', subjectId: 'phys', room: '408' },
    { id: 's-1-4', dayOfWeek: 1, lessonNumber: 4, startTime: '11:35', endTime: '12:20', subjectId: 'eng', room: '311' },
    { id: 's-1-5', dayOfWeek: 1, lessonNumber: 5, startTime: '12:35', endTime: '13:20', subjectId: 'hist', room: '118' },
    { id: 's-2-1', dayOfWeek: 2, lessonNumber: 1, startTime: '08:30', endTime: '09:15', subjectId: 'geom', room: '304' },
    { id: 's-2-2', dayOfWeek: 2, lessonNumber: 2, startTime: '09:25', endTime: '10:10', subjectId: 'inf', room: '205' },
    { id: 's-2-3', dayOfWeek: 2, lessonNumber: 3, startTime: '10:30', endTime: '11:15', subjectId: 'lit', room: '212' },
    { id: 's-2-4', dayOfWeek: 2, lessonNumber: 4, startTime: '11:35', endTime: '12:20', subjectId: 'alg', room: '304' },
    { id: 's-2-5', dayOfWeek: 2, lessonNumber: 5, startTime: '12:35', endTime: '13:20', subjectId: 'phys', room: '408' },
    { id: 's-3-1', dayOfWeek: 3, lessonNumber: 1, startTime: '08:30', endTime: '09:15', subjectId: 'rus', room: '212' },
    { id: 's-3-2', dayOfWeek: 3, lessonNumber: 2, startTime: '09:25', endTime: '10:10', subjectId: 'alg', room: '304' },
    { id: 's-3-3', dayOfWeek: 3, lessonNumber: 3, startTime: '10:30', endTime: '11:15', subjectId: 'eng', room: '311' },
    { id: 's-3-4', dayOfWeek: 3, lessonNumber: 4, startTime: '11:35', endTime: '12:20', subjectId: 'hist', room: '118' },
    { id: 's-3-5', dayOfWeek: 3, lessonNumber: 5, startTime: '12:35', endTime: '13:20', subjectId: 'inf', room: '205' },
    { id: 's-4-1', dayOfWeek: 4, lessonNumber: 1, startTime: '08:30', endTime: '09:15', subjectId: 'phys', room: '408' },
    { id: 's-4-2', dayOfWeek: 4, lessonNumber: 2, startTime: '09:25', endTime: '10:10', subjectId: 'geom', room: '304' },
    { id: 's-4-3', dayOfWeek: 4, lessonNumber: 3, startTime: '10:30', endTime: '11:15', subjectId: 'lit', room: '212' },
    { id: 's-4-4', dayOfWeek: 4, lessonNumber: 4, startTime: '11:35', endTime: '12:20', subjectId: 'rus', room: '212' },
    { id: 's-4-5', dayOfWeek: 4, lessonNumber: 5, startTime: '12:35', endTime: '13:20', subjectId: 'eng', room: '311' },
    { id: 's-5-1', dayOfWeek: 5, lessonNumber: 1, startTime: '08:30', endTime: '09:15', subjectId: 'alg', room: '304' },
    { id: 's-5-2', dayOfWeek: 5, lessonNumber: 2, startTime: '09:25', endTime: '10:10', subjectId: 'inf', room: '205' },
    { id: 's-5-3', dayOfWeek: 5, lessonNumber: 3, startTime: '10:30', endTime: '11:15', subjectId: 'hist', room: '118' },
    { id: 's-5-4', dayOfWeek: 5, lessonNumber: 4, startTime: '11:35', endTime: '12:20', subjectId: 'lit', room: '212' },
    { id: 's-6-1', dayOfWeek: 6, lessonNumber: 1, startTime: '09:25', endTime: '10:10', subjectId: 'geom', room: '304' },
    { id: 's-6-2', dayOfWeek: 6, lessonNumber: 2, startTime: '10:30', endTime: '11:15', subjectId: 'eng', room: '311' },
    { id: 's-6-3', dayOfWeek: 6, lessonNumber: 3, startTime: '11:35', endTime: '12:20', subjectId: 'phys', room: '408' },
  ],
  grades: [
    { id: 'g-q1-1', subjectId: 'alg', value: 5, workTypeId: 'control', weight: 2, quarter: 1, date: '2026-10-18', comment: 'Тригонометрия' },
    { id: 'g-q1-2', subjectId: 'alg', value: 4, workTypeId: 'test', weight: 2, quarter: 1, date: '2026-10-02' },
    { id: 'g-q1-3', subjectId: 'alg', value: 5, workTypeId: 'homework', weight: 2, quarter: 1, date: '2026-09-20' },
    { id: 'g-q1-4', subjectId: 'geom', value: 4, workTypeId: 'control', weight: 2, quarter: 1, date: '2026-10-15' },
    { id: 'g-q1-5', subjectId: 'geom', value: 5, workTypeId: 'answer', weight: 2, quarter: 1, date: '2026-09-25' },
    { id: 'g-q1-6', subjectId: 'rus', value: 5, workTypeId: 'control', weight: 2, quarter: 1, date: '2026-10-20', comment: 'Диктант' },
    { id: 'g-q1-7', subjectId: 'rus', value: 4, workTypeId: 'homework', weight: 2, quarter: 1, date: '2026-09-18' },
    { id: 'g-q1-8', subjectId: 'lit', value: 5, workTypeId: 'answer', weight: 2, quarter: 1, date: '2026-10-10' },
    { id: 'g-q1-9', subjectId: 'phys', value: 4, workTypeId: 'control', weight: 2, quarter: 1, date: '2026-10-17' },
    { id: 'g-q1-10', subjectId: 'phys', value: 4, workTypeId: 'test', weight: 2, quarter: 1, date: '2026-09-29' },
    { id: 'g-q1-11', subjectId: 'inf', value: 5, workTypeId: 'control', weight: 2, quarter: 1, date: '2026-10-21' },
    { id: 'g-q1-12', subjectId: 'hist', value: 4, workTypeId: 'test', weight: 2, quarter: 1, date: '2026-10-12' },
    { id: 'g-q1-13', subjectId: 'eng', value: 5, workTypeId: 'control', weight: 2, quarter: 1, date: '2026-10-19' },
    { id: 'g-q2-1', subjectId: 'alg', value: 4, workTypeId: 'control', weight: 2, quarter: 2, date: '2026-11-12', comment: 'Логарифмы' },
    { id: 'g-q2-2', subjectId: 'alg', value: 5, workTypeId: 'test', weight: 2, quarter: 2, date: '2026-11-21' },
    { id: 'g-q2-3', subjectId: 'alg', value: 5, workTypeId: 'homework', weight: 2, quarter: 2, date: '2026-11-28' },
    { id: 'g-q2-4', subjectId: 'geom', value: 5, workTypeId: 'answer', weight: 2, quarter: 2, date: '2026-11-10' },
    { id: 'g-q2-5', subjectId: 'geom', value: 4, workTypeId: 'test', weight: 2, quarter: 2, date: '2026-11-24', comment: 'Векторы в пространстве' },
    { id: 'g-q2-6', subjectId: 'rus', value: 5, workTypeId: 'test', weight: 2, quarter: 2, date: '2026-11-14' },
    { id: 'g-q2-7', subjectId: 'rus', value: 5, workTypeId: 'answer', weight: 2, quarter: 2, date: '2026-11-25' },
    { id: 'g-q2-8', subjectId: 'rus', value: 4, workTypeId: 'homework', weight: 2, quarter: 2, date: '2026-11-30' },
    { id: 'g-q2-9', subjectId: 'lit', value: 5, workTypeId: 'control', weight: 2, quarter: 2, date: '2026-11-19', comment: 'Сочинение' },
    { id: 'g-q2-10', subjectId: 'lit', value: 5, workTypeId: 'homework', weight: 2, quarter: 2, date: '2026-11-26' },
    { id: 'g-q2-11', subjectId: 'phys', value: 3, workTypeId: 'test', weight: 2, quarter: 2, date: '2026-11-15', comment: 'Электростатика' },
    { id: 'g-q2-12', subjectId: 'phys', value: 4, workTypeId: 'answer', weight: 2, quarter: 2, date: '2026-11-23' },
    { id: 'g-q2-13', subjectId: 'phys', value: 4, workTypeId: 'homework', weight: 2, quarter: 2, date: '2026-11-29' },
    { id: 'g-q2-14', subjectId: 'inf', value: 5, workTypeId: 'control', weight: 2, quarter: 2, date: '2026-11-18', comment: 'Алгоритмы и графы' },
    { id: 'g-q2-15', subjectId: 'inf', value: 5, workTypeId: 'homework', weight: 2, quarter: 2, date: '2026-11-27' },
    { id: 'g-q2-16', subjectId: 'hist', value: 4, workTypeId: 'answer', weight: 2, quarter: 2, date: '2026-11-16' },
    { id: 'g-q2-17', subjectId: 'hist', value: 3, workTypeId: 'homework', weight: 2, quarter: 2, date: '2026-11-27' },
    { id: 'g-q2-18', subjectId: 'eng', value: 5, workTypeId: 'test', weight: 2, quarter: 2, date: '2026-11-13' },
    { id: 'g-q2-19', subjectId: 'eng', value: 4, workTypeId: 'answer', weight: 2, quarter: 2, date: '2026-11-22' },
    { id: 'g-q2-20', subjectId: 'eng', value: 5, workTypeId: 'homework', weight: 2, quarter: 2, date: '2026-11-30' },
  ],
  homework: [
    { id: 'hw-1', subjectId: 'geom', text: '№ 364, 368 (а, б) — повторить теорему о трёх перпендикулярах', dueDate: '2026-12-01', quarter: 2, done: true },
    { id: 'hw-2', subjectId: 'inf', text: 'Написать алгоритм поиска в ширину (BFS) и протестировать на 3 графах', dueDate: '2026-12-01', quarter: 2, done: false },
    { id: 'hw-3', subjectId: 'alg', text: 'Подготовиться к зачёту: § 14, решить варианты 4–6 из сборника', dueDate: '2026-12-01', quarter: 2, done: false },
    { id: 'hw-4', subjectId: 'phys', text: 'Задачник Рымкевича: № 712–716, повторить закон Кулона', dueDate: '2026-12-01', quarter: 2, done: false },
    { id: 'hw-5', subjectId: 'rus', text: 'Упр. 184 (выписать причастные обороты и расставить знаки)', dueDate: '2026-12-02', quarter: 2, done: false },
    { id: 'hw-6', subjectId: 'eng', text: 'Student Book p. 54 ex. 3–5, выучить 15 фразовых глаголов', dueDate: '2026-12-02', quarter: 2, done: false },
  ],
  attendance: [
    { id: 'att-1', subjectId: 'phys', mark: 'Н', quarter: 2, date: '2026-11-18' },
    { id: 'att-2', subjectId: 'hist', mark: 'Б', quarter: 2, date: '2026-11-20' },
    { id: 'att-3', subjectId: 'alg', mark: 'У', quarter: 2, date: '2026-11-26' },
  ],
  finalGrades: {
    'alg-1': 5,
    'geom-1': 4,
    'rus-1': 5,
    'lit-1': 5,
    'phys-1': 4,
    'inf-1': 5,
    'hist-1': 4,
    'eng-1': 5,
  },
};

function isSafeString(val: unknown, maxLen: number): val is string {
  return typeof val === 'string' && val.length <= maxLen;
}

function isSafeId(val: unknown): val is string {
  return typeof val === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(val);
}

function isValidQuarter(val: unknown): val is Quarter {
  return val === 1 || val === 2 || val === 3 || val === 4;
}

function isValidGrade(val: unknown): val is GradeValue {
  return val === 2 || val === 3 || val === 4 || val === 5;
}

function validateDiaryState(input: unknown): DiaryState | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;

  const s = raw.settings as Record<string, unknown> | undefined;
  if (!s || typeof s !== 'object') return null;
  if (!isSafeString(s.studentName, 120) || !isSafeString(s.schoolClass, 60)) return null;
  if (!isValidQuarter(s.activeQuarter)) return null;

  const fiveT = Number(s.fiveThreshold);
  const fourT = Number(s.fourThreshold);
  const threeT = Number(s.threeThreshold);
  if (
    !Number.isFinite(fiveT) ||
    !Number.isFinite(fourT) ||
    !Number.isFinite(threeT) ||
    fiveT < 3 ||
    fiveT > 5 ||
    fourT < 2 ||
    fourT > 5 ||
    threeT < 1 ||
    threeT > 5
  ) {
    return null;
  }

  if (!Array.isArray(s.workTypes) || s.workTypes.length > 30) return null;
  if (!Array.isArray(s.bells) || s.bells.length > 20) return null;
  if (!s.quarters || typeof s.quarters !== 'object') return null;

  if (!Array.isArray(raw.subjects) || raw.subjects.length > 60) return null;
  if (!Array.isArray(raw.schedule) || raw.schedule.length > 300) return null;
  if (!Array.isArray(raw.grades) || raw.grades.length > 10000) return null;
  if (!Array.isArray(raw.homework) || raw.homework.length > 5000) return null;
  if (!Array.isArray(raw.attendance) || raw.attendance.length > 5000) return null;

  const subjects: Subject[] = [];
  for (const item of raw.subjects) {
    if (!item || typeof item !== 'object') return null;
    const obj = item as Record<string, unknown>;
    if (!isSafeId(obj.id) || !isSafeString(obj.name, 100)) return null;
    subjects.push({
      id: obj.id,
      name: obj.name,
      teacher: isSafeString(obj.teacher, 100) ? obj.teacher : '',
      defaultRoom: isSafeString(obj.defaultRoom, 30) ? obj.defaultRoom : '',
      color: isSafeString(obj.color, 24) ? obj.color : '#6366F1',
      targetGrade: obj.targetGrade === 4 ? 4 : 5,
      ...(typeof obj.excludeFromBalance === 'boolean'
        ? { excludeFromBalance: obj.excludeFromBalance }
        : {}),
    });
  }

  const schedule: ScheduleSlot[] = [];
  for (const item of raw.schedule) {
    if (!item || typeof item !== 'object') return null;
    const obj = item as Record<string, unknown>;
    const day = Number(obj.dayOfWeek);
    const num = Number(obj.lessonNumber);
    if (
      !isSafeId(obj.id) ||
      !isSafeId(obj.subjectId) ||
      day < 1 ||
      day > 6 ||
      num < 1 ||
      num > 15 ||
      !isSafeString(obj.startTime, 10) ||
      !isSafeString(obj.endTime, 10)
    ) {
      return null;
    }
    schedule.push({
      id: obj.id,
      dayOfWeek: day as ScheduleSlot['dayOfWeek'],
      lessonNumber: num,
      startTime: obj.startTime,
      endTime: obj.endTime,
      subjectId: obj.subjectId,
      room: isSafeString(obj.room, 30) ? obj.room : '',
    });
  }

  const grades: GradeEntry[] = [];
  for (const item of raw.grades) {
    if (!item || typeof item !== 'object') return null;
    const obj = item as Record<string, unknown>;
    const weight = Number(obj.weight);
    if (
      !isSafeId(obj.id) ||
      !isSafeId(obj.subjectId) ||
      !isValidGrade(obj.value) ||
      !isValidQuarter(obj.quarter) ||
      !Number.isFinite(weight) ||
      weight <= 0 ||
      weight > 20 ||
      !isSafeString(obj.workTypeId, 80) ||
      !isSafeString(obj.date, 20)
    ) {
      return null;
    }
    grades.push({
      id: obj.id,
      subjectId: obj.subjectId,
      value: obj.value,
      workTypeId: obj.workTypeId,
      weight,
      quarter: obj.quarter,
      date: obj.date,
      comment: isSafeString(obj.comment, 300) && obj.comment ? obj.comment : undefined,
      ...(typeof obj.excludeFromBalance === 'boolean'
        ? { excludeFromBalance: obj.excludeFromBalance }
        : {}),
    });
  }

  const homework: HomeworkItem[] = [];
  for (const item of raw.homework) {
    if (!item || typeof item !== 'object') return null;
    const obj = item as Record<string, unknown>;
    if (
      !isSafeId(obj.id) ||
      !isSafeId(obj.subjectId) ||
      !isSafeString(obj.text, 1000) ||
      !isSafeString(obj.dueDate, 20) ||
      !isValidQuarter(obj.quarter)
    ) {
      return null;
    }
    homework.push({
      id: obj.id,
      subjectId: obj.subjectId,
      text: obj.text,
      dueDate: obj.dueDate,
      quarter: obj.quarter,
      done: Boolean(obj.done),
    });
  }

  const attendance: AttendanceEntry[] = [];
  for (const item of raw.attendance) {
    if (!item || typeof item !== 'object') return null;
    const obj = item as Record<string, unknown>;
    if (
      !isSafeId(obj.id) ||
      !isSafeId(obj.subjectId) ||
      (obj.mark !== 'Н' && obj.mark !== 'У' && obj.mark !== 'Б') ||
      !isValidQuarter(obj.quarter) ||
      !isSafeString(obj.date, 20)
    ) {
      return null;
    }
    attendance.push({
      id: obj.id,
      subjectId: obj.subjectId,
      mark: obj.mark,
      quarter: obj.quarter,
      date: obj.date,
      comment: isSafeString(obj.comment, 300) && obj.comment ? obj.comment : undefined,
    });
  }

  const finalGrades: Record<string, GradeValue> = {};
  if (raw.finalGrades && typeof raw.finalGrades === 'object') {
    for (const [k, v] of Object.entries(raw.finalGrades as Record<string, unknown>)) {
      if (isSafeString(k, 100) && isValidGrade(v)) {
        finalGrades[k] = v;
      }
    }
  }

  const settings: DiarySettings = {
    studentName: s.studentName,
    schoolClass: s.schoolClass,
    activeQuarter: s.activeQuarter,
    fiveThreshold: fiveT,
    fourThreshold: fourT,
    threeThreshold: threeT,
    gradePrices: sanitizeGradePrices(s.gradePrices) ?? { ...DEFAULT_GRADE_PRICES },
    quarters: s.quarters as DiarySettings['quarters'],
    workTypes: s.workTypes as DiarySettings['workTypes'],
    bells: s.bells as DiarySettings['bells'],
  };

  return {
    settings,
    subjects,
    schedule,
    grades,
    homework,
    attendance,
    finalGrades,
  };
}

const writeFullState = db.transaction((diary: DiaryState) => {
  db.prepare('DELETE FROM settings').run();
  db.prepare(
    `INSERT INTO settings (
      id, student_name, school_class, active_quarter,
      five_threshold, four_threshold, three_threshold,
      grade_prices_json, quarters_json, work_types_json, bells_json, updated_at
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    diary.settings.studentName,
    diary.settings.schoolClass,
    diary.settings.activeQuarter,
    diary.settings.fiveThreshold,
    diary.settings.fourThreshold,
    diary.settings.threeThreshold,
    JSON.stringify(diary.settings.gradePrices),
    JSON.stringify(diary.settings.quarters),
    JSON.stringify(diary.settings.workTypes),
    JSON.stringify(diary.settings.bells),
    new Date().toISOString()
  );

  db.prepare('DELETE FROM subjects').run();
  const insertSubject = db.prepare(
    `INSERT INTO subjects (id, sort_order, name, teacher, default_room, color, target_grade, exclude_from_balance)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  diary.subjects.forEach((subj, idx) => {
    insertSubject.run(
      subj.id,
      idx,
      subj.name,
      subj.teacher,
      subj.defaultRoom,
      subj.color,
      subj.targetGrade,
      subj.excludeFromBalance === true ? 1 : subj.excludeFromBalance === false ? 0 : null
    );
  });

  db.prepare('DELETE FROM schedule_slots').run();
  const insertSlot = db.prepare(
    `INSERT INTO schedule_slots (id, day_of_week, lesson_number, start_time, end_time, subject_id, room)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  for (const slot of diary.schedule) {
    insertSlot.run(
      slot.id,
      slot.dayOfWeek,
      slot.lessonNumber,
      slot.startTime,
      slot.endTime,
      slot.subjectId,
      slot.room
    );
  }

  db.prepare('DELETE FROM grades').run();
  const insertGrade = db.prepare(
    `INSERT INTO grades (id, sort_order, subject_id, value, work_type_id, weight, quarter, date, comment, exclude_from_balance)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  diary.grades.forEach((g, idx) => {
    insertGrade.run(
      g.id,
      idx,
      g.subjectId,
      g.value,
      g.workTypeId,
      g.weight,
      g.quarter,
      g.date,
      g.comment ?? null,
      g.excludeFromBalance === true ? 1 : g.excludeFromBalance === false ? 0 : null
    );
  });

  db.prepare('DELETE FROM homework').run();
  const insertHw = db.prepare(
    `INSERT INTO homework (id, sort_order, subject_id, text, due_date, quarter, done)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  diary.homework.forEach((hw, idx) => {
    insertHw.run(
      hw.id,
      idx,
      hw.subjectId,
      hw.text,
      hw.dueDate,
      hw.quarter,
      hw.done ? 1 : 0
    );
  });

  db.prepare('DELETE FROM attendance').run();
  const insertAtt = db.prepare(
    `INSERT INTO attendance (id, subject_id, mark, quarter, date, comment)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const att of diary.attendance) {
    insertAtt.run(
      att.id,
      att.subjectId,
      att.mark,
      att.quarter,
      att.date,
      att.comment ?? null
    );
  }

  db.prepare('DELETE FROM final_grades').run();
  const insertFinal = db.prepare(
    `INSERT INTO final_grades (key, subject_id, quarter, value)
     VALUES (?, ?, ?, ?)`
  );
  for (const [key, value] of Object.entries(diary.finalGrades)) {
    const lastDash = key.lastIndexOf('-');
    const subjectId = lastDash > 0 ? key.slice(0, lastDash) : key;
    const quarter = lastDash > 0 ? Number(key.slice(lastDash + 1)) : 1;
    insertFinal.run(key, subjectId, quarter, value);
  }
});

function readFullState(): DiaryState {
  const settingsRow = db
    .prepare('SELECT * FROM settings WHERE id = 1')
    .get() as Record<string, unknown> | undefined;

  if (!settingsRow) {
    writeFullState(INITIAL_SEED_STATE);
    return INITIAL_SEED_STATE;
  }

  const subjectsRows = db
    .prepare('SELECT * FROM subjects ORDER BY sort_order ASC')
    .all() as Record<string, unknown>[];

  const scheduleRows = db
    .prepare('SELECT * FROM schedule_slots ORDER BY day_of_week ASC, lesson_number ASC')
    .all() as Record<string, unknown>[];

  const gradeRows = db
    .prepare('SELECT * FROM grades ORDER BY sort_order ASC')
    .all() as Record<string, unknown>[];

  const hwRows = db
    .prepare('SELECT * FROM homework ORDER BY sort_order ASC')
    .all() as Record<string, unknown>[];

  const attRows = db
    .prepare('SELECT * FROM attendance')
    .all() as Record<string, unknown>[];

  const finalRows = db
    .prepare('SELECT * FROM final_grades')
    .all() as Record<string, unknown>[];

  const finalGrades: Record<string, GradeValue> = {};
  for (const row of finalRows) {
    finalGrades[String(row.key)] = Number(row.value) as GradeValue;
  }

  return {
    settings: {
      studentName: String(settingsRow.student_name),
      schoolClass: String(settingsRow.school_class),
      activeQuarter: Number(settingsRow.active_quarter) as Quarter,
      fiveThreshold: Number(settingsRow.five_threshold),
      fourThreshold: Number(settingsRow.four_threshold),
      threeThreshold: Number(settingsRow.three_threshold),
      gradePrices: parseStoredGradePrices(settingsRow.grade_prices_json),
      quarters: JSON.parse(String(settingsRow.quarters_json)),
      workTypes: JSON.parse(String(settingsRow.work_types_json)),
      bells: JSON.parse(String(settingsRow.bells_json)),
    },
    subjects: subjectsRows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      teacher: String(r.teacher),
      defaultRoom: String(r.default_room),
      color: String(r.color),
      targetGrade: Number(r.target_grade) === 4 ? 4 : 5,
      ...(r.exclude_from_balance !== null && r.exclude_from_balance !== undefined
        ? { excludeFromBalance: Number(r.exclude_from_balance) === 1 }
        : {}),
    })),
    schedule: scheduleRows.map((r) => ({
      id: String(r.id),
      dayOfWeek: Number(r.day_of_week) as ScheduleSlot['dayOfWeek'],
      lessonNumber: Number(r.lesson_number),
      startTime: String(r.start_time),
      endTime: String(r.end_time),
      subjectId: String(r.subject_id),
      room: String(r.room),
    })),
    grades: gradeRows.map((r) => ({
      id: String(r.id),
      subjectId: String(r.subject_id),
      value: Number(r.value) as GradeValue,
      workTypeId: String(r.work_type_id),
      weight: Number(r.weight),
      quarter: Number(r.quarter) as Quarter,
      date: String(r.date),
      comment: r.comment ? String(r.comment) : undefined,
      ...(r.exclude_from_balance !== null && r.exclude_from_balance !== undefined
        ? { excludeFromBalance: Number(r.exclude_from_balance) === 1 }
        : {}),
    })),
    homework: hwRows.map((r) => ({
      id: String(r.id),
      subjectId: String(r.subject_id),
      text: String(r.text),
      dueDate: String(r.due_date),
      quarter: Number(r.quarter) as Quarter,
      done: Number(r.done) === 1,
    })),
    attendance: attRows.map((r) => ({
      id: String(r.id),
      subjectId: String(r.subject_id),
      mark: String(r.mark) as AttendanceEntry['mark'],
      quarter: Number(r.quarter) as Quarter,
      date: String(r.date),
      comment: r.comment ? String(r.comment) : undefined,
    })),
    finalGrades,
  };
}

// Seed initial SQLite database if empty
readFullState();

// One-time migration: set all grade & work-type weights to 2 for existing databases
const schemaVersion = Number(db.pragma('user_version', { simple: true }) || 0);
if (schemaVersion < 2) {
  db.transaction(() => {
    db.prepare('UPDATE grades SET weight = 2').run();
    const row = db
      .prepare('SELECT work_types_json FROM settings WHERE id = 1')
      .get() as { work_types_json?: string } | undefined;
    if (row?.work_types_json) {
      try {
        const workTypes = JSON.parse(row.work_types_json) as Array<Record<string, unknown>>;
        const updated = workTypes.map((wt) => ({ ...wt, weight: 2 }));
        db.prepare('UPDATE settings SET work_types_json = ? WHERE id = 1').run(
          JSON.stringify(updated)
        );
      } catch {
        // ignore invalid json
      }
    }
    db.pragma('user_version = 2');
  })();
}

// One-time migration v3: extend default Q2 endDate from 2026-12-28 to 2026-12-30
if (Number(db.pragma('user_version', { simple: true }) || 0) < 3) {
  db.transaction(() => {
    const row = db
      .prepare('SELECT quarters_json FROM settings WHERE id = 1')
      .get() as { quarters_json?: string } | undefined;
    if (row?.quarters_json) {
      try {
        const quarters = JSON.parse(row.quarters_json) as Record<
          string,
          { label?: string; startDate?: string; endDate?: string }
        >;
        if (quarters['2'] && quarters['2'].endDate === '2026-12-28') {
          quarters['2'].endDate = '2026-12-30';
          db.prepare('UPDATE settings SET quarters_json = ? WHERE id = 1').run(
            JSON.stringify(quarters)
          );
        }
      } catch {
        // ignore invalid json
      }
    }
    db.pragma('user_version = 3');
  })();
}

const PYTHON_SAFE_EXTRACT_SCRIPT = `
import os, sys, tarfile, zipfile, shutil

archive_path, dest_root, kind = sys.argv[1], os.path.realpath(sys.argv[2]), sys.argv[3]
skip_top = {'data', '.env', '.git', 'node_modules', 'dist', '.DS_Store'}

def is_safe_rel(parts):
    if not parts:
        return False
    for p in parts:
        if p in ('', '.', '..'):
            return False
    return True

entries = []

if kind == 'zip':
    with zipfile.ZipFile(archive_path, 'r') as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            # Reject symlinks in zip external_attr
            if (info.external_attr >> 16) & 0o170000 == 0o120000:
                raise SystemExit(f'Refusing symlink in zip: {info.filename}')
            norm = info.filename.replace('\\\\', '/').lstrip('/')
            parts = [p for p in norm.split('/') if p]
            if not is_safe_rel(parts):
                raise SystemExit(f'Unsafe zip path: {info.filename}')
            entries.append((parts, info))

        if not entries:
            raise SystemExit('Empty archive')

        roots = {p[0] for p, _ in entries}
        strip_prefix = len(roots) == 1 and all(len(p) > 1 for p, _ in entries)

        for parts, info in entries:
            rel_parts = parts[1:] if strip_prefix else parts
            if not rel_parts or rel_parts[0] in skip_top:
                continue
            target = os.path.realpath(os.path.join(dest_root, *rel_parts))
            if not target.startswith(dest_root + os.sep):
                raise SystemExit(f'Path traversal detected: {info.filename}')
            os.makedirs(os.path.dirname(target), exist_ok=True)
            with zf.open(info, 'r') as src, open(target, 'wb') as dst:
                shutil.copyfileobj(src, dst)
else:
    with tarfile.open(archive_path, 'r:gz') as tf:
        for member in tf.getmembers():
            if member.isdir():
                continue
            if not member.isreg():
                continue
            norm = member.name.replace('\\\\', '/').lstrip('./')
            parts = [p for p in norm.split('/') if p]
            if not is_safe_rel(parts):
                raise SystemExit(f'Unsafe tar path: {member.name}')
            entries.append((parts, member))

        if not entries:
            raise SystemExit('Empty archive')

        roots = {p[0] for p, _ in entries}
        strip_prefix = len(roots) == 1 and all(len(p) > 1 for p, _ in entries)

        for parts, member in entries:
            rel_parts = parts[1:] if strip_prefix else parts
            if not rel_parts or rel_parts[0] in skip_top:
                continue
            target = os.path.realpath(os.path.join(dest_root, *rel_parts))
            if not target.startswith(dest_root + os.sep):
                raise SystemExit(f'Path traversal detected: {member.name}')
            os.makedirs(os.path.dirname(target), exist_ok=True)
            src = tf.extractfile(member)
            if src is None:
                continue
            with src, open(target, 'wb') as dst:
                shutil.copyfileobj(src, dst)
`;

function getFileSha256(filePath: string): string | null {
  if (!fs.existsSync(filePath)) return null;
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function buildEnvWithoutNodeEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.NODE_ENV;
  return env;
}

function getBuildInfo() {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');
  const indexHtmlPath = path.join(distDir, 'index.html');
  const assetsDir = path.join(distDir, 'assets');

  let distBuiltAt: string | null = null;
  let bundle: string | null = null;

  if (fs.existsSync(indexHtmlPath)) {
    const stat = fs.statSync(indexHtmlPath);
    distBuiltAt = stat.mtime.toISOString();
  }

  if (fs.existsSync(assetsDir)) {
    const files = fs.readdirSync(assetsDir);
    const mainJs = files.find((f) => /^index-.*\.js$/.test(f)) || files.find((f) => f.endsWith('.js'));
    if (mainJs) bundle = mainJs;
  }

  const buildId = bundle
    ? bundle.replace(/^index-/, '').replace(/\.js$/, '')
    : distBuiltAt
      ? distBuiltAt.slice(0, 19).replace(/[-:T]/g, '')
      : 'dev';

  return {
    isProd,
    buildId,
    bundle,
    distBuiltAt,
    startedAt: SERVER_STARTED_AT,
    hasGit: fs.existsSync(path.resolve(process.cwd(), '.git')),
  };
}

async function createSqliteBackup(): Promise<string> {
  const backupDir = path.join(DATA_DIR, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backupName = `diary-${stamp}.db`;
  const backupPath = path.join(backupDir, backupName);
  await db.backup(backupPath);

  try {
    const files = fs
      .readdirSync(backupDir)
      .filter((f) => f.startsWith('diary-') && f.endsWith('.db'))
      .sort()
      .reverse();
    for (const stale of files.slice(15)) {
      fs.unlinkSync(path.join(backupDir, stale));
    }
  } catch {
    // ignore cleanup errors
  }

  return backupName;
}

function applyExtractedUpdateAndBuild(archivePath: string, kind: 'zip' | 'targz') {
  const rootDir = process.cwd();
  const pkgPath = path.join(rootDir, 'package.json');
  const pkgBefore = getFileSha256(pkgPath);

  execFileSync('python3', ['-c', PYTHON_SAFE_EXTRACT_SCRIPT, archivePath, rootDir, kind], {
    cwd: rootDir,
    timeout: 60_000,
    stdio: 'pipe',
  });

  for (const shName of ['install-ubuntu.sh', 'update-ubuntu.sh']) {
    const shPath = path.join(rootDir, shName);
    if (fs.existsSync(shPath)) {
      try {
        fs.chmodSync(shPath, 0o755);
      } catch {
        // ignore chmod failure
      }
    }
  }

  const pkgAfter = getFileSha256(pkgPath);
  const cleanEnv = buildEnvWithoutNodeEnv();

  if (pkgBefore !== pkgAfter || !fs.existsSync(path.join(rootDir, 'node_modules'))) {
    execFileSync('npm', ['install', '--no-audit', '--no-fund', '--prefer-offline'], {
      cwd: rootDir,
      env: cleanEnv,
      timeout: 180_000,
      stdio: 'pipe',
    });
  }

  const distDir = path.join(rootDir, 'dist');
  fs.rmSync(distDir, { recursive: true, force: true });
  execFileSync('npm', ['run', 'build'], {
    cwd: rootDir,
    env: cleanEnv,
    timeout: 180_000,
    stdio: 'pipe',
  });
}

let isSystemUpdating = false;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, storage: 'sqlite', ...getBuildInfo() });
  });

  app.get('/api/system/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, updating: isSystemUpdating, ...getBuildInfo() });
  });

  app.get('/api/diary', (_req: Request, res: Response) => {
    try {
      const data = readFullState();
      res.json(data);
    } catch (err) {
      console.error('SQLite read failed:', err);
      res.status(500).json({ error: 'Failed to read diary database' });
    }
  });

  app.put('/api/diary', (req: Request, res: Response) => {
    const validated = validateDiaryState(req.body);
    if (!validated) {
      res.status(400).json({ error: 'Invalid diary payload' });
      return;
    }

    try {
      // Grade prices can only be changed via authenticated /api/price-settings
      const existingRow = db
        .prepare('SELECT grade_prices_json FROM settings WHERE id = 1')
        .get() as { grade_prices_json?: string } | undefined;
      if (existingRow) {
        validated.settings.gradePrices = parseStoredGradePrices(existingRow.grade_prices_json);
      }
      writeFullState(validated);
      res.json({ ok: true });
    } catch (err) {
      console.error('SQLite write failed:', err);
      res.status(500).json({ error: 'Failed to save diary database' });
    }
  });

  app.post('/api/price-auth', (req: Request, res: Response) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!verifyPricePassword(password)) {
      res.status(401).json({ error: 'Неверный пароль' });
      return;
    }
    const token = issuePriceToken();
    res.json({ ok: true, token });
  });

  app.post('/api/price-logout', (req: Request, res: Response) => {
    const token = getBearerToken(req);
    if (token) activePriceSessions.delete(token);
    res.json({ ok: true });
  });

  app.put('/api/price-settings', (req: Request, res: Response) => {
    if (!isValidPriceToken(req)) {
      res.status(401).json({ error: 'Требуется пароль для изменения цен' });
      return;
    }
    const sanitized = sanitizeGradePrices(req.body?.gradePrices);
    if (!sanitized) {
      res.status(400).json({ error: 'Некорректные значения цен' });
      return;
    }
    try {
      db.prepare('UPDATE settings SET grade_prices_json = ?, updated_at = ? WHERE id = 1').run(
        JSON.stringify(sanitized),
        new Date().toISOString()
      );
      res.json({ ok: true, gradePrices: sanitized });
    } catch (err) {
      console.error('SQLite price settings update failed:', err);
      res.status(500).json({ error: 'Failed to update grade prices' });
    }
  });

  app.post(
    '/api/system/update-zip',
    express.raw({
      type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
      limit: '50mb',
    }),
    async (req: Request, res: Response) => {
      if (!isValidPriceToken(req)) {
        res.status(401).json({ error: 'Сначала разблокируй доступ паролем' });
        return;
      }
      if (isSystemUpdating) {
        res.status(409).json({ error: 'Обновление уже выполняется' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length < 22 || req.body[0] !== 0x50 || req.body[1] !== 0x4b) {
        res.status(400).json({ error: 'Загруженный файл не является корректным ZIP-архивом' });
        return;
      }

      isSystemUpdating = true;
      const tmpZipPath = path.join(os.tmpdir(), `academik-update-${Date.now()}.zip`);
      try {
        const backupFile = await createSqliteBackup();
        fs.writeFileSync(tmpZipPath, req.body);
        applyExtractedUpdateAndBuild(tmpZipPath, 'zip');
        const buildInfo = getBuildInfo();
        const willRestart = process.env.NODE_ENV === 'production';

        res.json({
          ok: true,
          restarted: willRestart,
          backupFile,
          buildInfo,
        });

        if (willRestart) {
          setTimeout(() => {
            process.exit(0);
          }, 400);
        }
      } catch (err) {
        console.error('ZIP update failed:', err);
        res.status(500).json({
          error: 'Ошибка обновления из ZIP-архива. База SQLite сохранена в резервную копию.',
        });
      } finally {
        isSystemUpdating = false;
        try {
          if (fs.existsSync(tmpZipPath)) fs.unlinkSync(tmpZipPath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
  );

  app.post('/api/system/update-github', async (req: Request, res: Response) => {
    if (!isValidPriceToken(req)) {
      res.status(401).json({ error: 'Сначала разблокируй доступ паролем' });
      return;
    }
    if (isSystemUpdating) {
      res.status(409).json({ error: 'Обновление уже выполняется' });
      return;
    }

    isSystemUpdating = true;
    const tmpTarPath = path.join(os.tmpdir(), `academik-github-${Date.now()}.tar.gz`);
    try {
      const backupFile = await createSqliteBackup();
      const response = await fetch(GITHUB_TARBALL_URL, {
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        throw new Error(`GitHub download failed with HTTP ${response.status}`);
      }
      const arrBuf = await response.arrayBuffer();
      fs.writeFileSync(tmpTarPath, Buffer.from(arrBuf));

      applyExtractedUpdateAndBuild(tmpTarPath, 'targz');
      const buildInfo = getBuildInfo();
      const willRestart = process.env.NODE_ENV === 'production';

      res.json({
        ok: true,
        restarted: willRestart,
        backupFile,
        buildInfo,
      });

      if (willRestart) {
        setTimeout(() => {
          process.exit(0);
        }, 400);
      }
    } catch (err) {
      console.error('GitHub update failed:', err);
      res.status(500).json({
        error: 'Не удалось обновиться с GitHub. Проверь доступ к github.com или используй ZIP-архив.',
      });
    } finally {
      isSystemUpdating = false;
      try {
        if (fs.existsSync(tmpTarPath)) fs.unlinkSync(tmpTarPath);
      } catch {
        // ignore cleanup failure
      }
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('/{*splat}', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Academik Diary server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
