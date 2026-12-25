import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { demoExam } from './sample/demo-exam.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const DATA_DIR = process.env.WENJING_DATA_DIR
  ? path.resolve(process.env.WENJING_DATA_DIR)
  : path.join(ROOT, '.data');
export const EXAMS_FILE = path.join(DATA_DIR, 'exams.json');
export const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
export const WORKBOOK_DIR = path.join(DATA_DIR, 'workbooks');

const DEFAULT_SETTINGS = {
  provider: '',
  baseUrl: '',
  apiKey: '',
  model: '',
  visionModel: ''
};

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeJsonAtomic(file, value) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

export function ensureData() {
  ensureDir(DATA_DIR);
  ensureDir(WORKBOOK_DIR);
  if (!fs.existsSync(EXAMS_FILE)) {
    const now = new Date().toISOString();
    const seed = {
      ...demoExam,
      createdAt: now,
      updatedAt: now
    };
    writeJsonAtomic(EXAMS_FILE, [seed]);
  }
  if (!fs.existsSync(SETTINGS_FILE)) {
    writeJsonAtomic(SETTINGS_FILE, DEFAULT_SETTINGS);
    try {
      fs.chmodSync(SETTINGS_FILE, 0o600);
    } catch {}
  }
}

function readExams() {
  ensureData();
  try {
    const parsed = JSON.parse(fs.readFileSync(EXAMS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error('[store] 无法读取试卷库:', error.message);
    return [];
  }
}

function writeExams(exams) {
  writeJsonAtomic(EXAMS_FILE, exams);
}

export function listExams() {
  return readExams()
    .map((exam) => toSummary(exam))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export function toSummary(exam) {
  const workbookPath = workbookPathFor(exam.id);
  let workbookBytes = 0;
  let hasWorkbook = false;
  try {
    const stat = fs.statSync(workbookPath);
    workbookBytes = stat.size;
    hasWorkbook = stat.size > 0;
  } catch {}
  return {
    id: exam.id,
    title: exam.title,
    subject: exam.subject,
    grade: exam.grade,
    description: exam.description,
    durationMinutes: exam.durationMinutes,
    totalPoints: exam.totalPoints,
    questionCount: exam.questions.length,
    knowledgePointCount: new Set(
      exam.questions.flatMap((q) => q.knowledgePoints.map((kp) => kp.name))
    ).size,
    source: exam.source,
    createdAt: exam.createdAt,
    updatedAt: exam.updatedAt,
    hasWorkbook,
    workbookBytes
  };
}

export function getExam(id) {
  return readExams().find((exam) => exam.id === id) || null;
}

export function saveExam(exam) {
  const exams = readExams();
  const now = new Date().toISOString();
  const index = exams.findIndex((item) => item.id === exam.id);
  const saved = {
    ...exam,
    createdAt: index >= 0 ? exams[index].createdAt : exam.createdAt || now,
    updatedAt: now
  };
  if (index >= 0) exams[index] = saved;
  else exams.unshift(saved);
  writeExams(exams);
  return saved;
}

export function deleteExam(id) {
  const exams = readExams();
  const next = exams.filter((exam) => exam.id !== id);
  if (next.length === exams.length) return false;
  writeExams(next);
  try {
    fs.rmSync(workbookPathFor(id), { force: true });
  } catch {}
  return true;
}

export function newId(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function workbookPathFor(id) {
  return path.join(WORKBOOK_DIR, `${id}.html`);
}

export function writeWorkbook(id, html) {
  ensureDir(WORKBOOK_DIR);
  const file = workbookPathFor(id);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, html, 'utf8');
  fs.renameSync(tmp, file);
  return file;
}

export function readWorkbook(id) {
  try {
    return fs.readFileSync(workbookPathFor(id), 'utf8');
  } catch {
    return null;
  }
}

export function readSettings() {
  ensureData();
  try {
    const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function writeSettings(settings) {
  ensureDir(DATA_DIR);
  writeJsonAtomic(SETTINGS_FILE, settings);
  try {
    fs.chmodSync(SETTINGS_FILE, 0o600);
  } catch {}
  return settings;
}

export function publicSettings(settings = readSettings()) {
  const key = String(settings.apiKey || '');
  return {
    provider: settings.provider || '',
    baseUrl: settings.baseUrl || '',
    model: settings.model || '',
    visionModel: settings.visionModel || '',
    configured: Boolean(settings.baseUrl && settings.model && key),
    hasKey: Boolean(key),
    keyHint: key ? `••••${key.slice(-4)}` : ''
  };
}
