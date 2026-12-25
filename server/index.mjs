import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import {
  DATA_DIR, ROOT, deleteExam, ensureData, getExam, listExams, newId, publicSettings,
  readSettings, readWorkbook, saveExam, toSummary, workbookPathFor, writeSettings, writeWorkbook
} from './store.mjs';
import { extractFileText, parseExamByRules } from './extract.mjs';
import {
  AIError, aiConfigured, evaluateQuestionWithAI, evaluateReportWithAI, extractExamWithAI,
  extractImageText, testAIConnection
} from './ai.mjs';
import { examWarnings, normalizeDraft, text } from './normalize.mjs';
import { buildWorkbook } from './workbook/build.mjs';

const PORT = Number(process.env.PORT || 4318);
const HOST = process.env.HOST || '127.0.0.1';
const app = express();
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: '16mb' }));

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const bad = (status, message) => new HttpError(status, message);
const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

function originFor(req) {
  if (process.env.WENJING_PLATFORM_URL) return process.env.WENJING_PLATFORM_URL.replace(/\/+$/, '');
  const host = req?.get?.('host');
  if (host) return `${req.protocol || 'http'}://${host}`;
  return `http://127.0.0.1:${PORT}`;
}

function ensureWorkbookFor(exam, req) {
  const html = buildWorkbook(exam, { platformUrl: originFor(req) });
  writeWorkbook(exam.id, html);
  return html;
}

function examPayload(exam) {
  const summary = toSummary(exam);
  return { ...exam, ...summary, workbook: { ready: summary.hasWorkbook, bytes: summary.workbookBytes, url: `/api/exams/${exam.id}/workbook`, downloadUrl: `/api/exams/${exam.id}/workbook?download=1` } };
}

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    name: '问径',
    version: '1.0.0',
    aiConfigured: aiConfigured(),
    time: new Date().toISOString()
  });
});

/* ── Settings ───────────────────────────────────────────── */
app.get('/api/settings', (req, res) => {
  res.json(publicSettings());
});

app.put('/api/settings', (req, res, next) => {
  try {
    const body = req.body || {};
    const current = readSettings();
    const nextSettings = { ...current };
    if ('provider' in body) {
      const provider = String(body.provider || '');
      if (!['', 'deepseek', 'openai', 'custom'].includes(provider)) throw bad(400, '未知的 AI 服务商。');
      nextSettings.provider = provider;
    }
    if ('baseUrl' in body) {
      let baseUrl = String(body.baseUrl || '').trim().replace(/\/+$/, '');
      if (baseUrl && !/^https?:\/\//i.test(baseUrl)) throw bad(400, 'API 地址需要以 http:// 或 https:// 开头。');
      nextSettings.baseUrl = baseUrl.slice(0, 500);
    }
    if ('model' in body) nextSettings.model = String(body.model || '').trim().slice(0, 200);
    if ('visionModel' in body) nextSettings.visionModel = String(body.visionModel || '').trim().slice(0, 200);
    if (body.clearKey) nextSettings.apiKey = '';
    else if (typeof body.apiKey === 'string' && body.apiKey.trim()) nextSettings.apiKey = body.apiKey.trim();
    if (nextSettings.apiKey && nextSettings.apiKey.length > 1000) throw bad(400, 'API Key 过长，请检查是否粘贴了其他内容。');
    writeSettings(nextSettings);
    res.json(publicSettings(nextSettings));
  } catch (error) { next(error); }
});

app.post('/api/settings/test', asyncRoute(async (req, res) => {
  const settings = readSettings();
  const result = await testAIConnection(settings);
  res.json(result);
}));

/* ── Import: document text & AI/rule extraction ─────────── */
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024, files: 1 } });

app.post('/api/import/file', upload.single('file'), asyncRoute(async (req, res) => {
  if (!req.file) throw bad(400, '请先选择一个文件。');
  const extracted = await extractFileText(req.file);
  if (extracted.needsVision) {
    const settings = readSettings();
    if (!aiConfigured(settings)) {
      throw bad(422, '图片试卷需要先配置支持视觉输入的 AI 模型；也可以直接粘贴文字，或上传 PDF / DOCX / TXT。');
    }
    const visionText = await extractImageText({
      buffer: req.file.buffer,
      mime: req.file.mimetype || 'image/png',
      fileName: extracted.fileName,
      settings
    });
    return res.json({
      kind: 'image',
      fileName: extracted.fileName,
      text: visionText,
      chars: visionText.length,
      warning: '图片文字由视觉模型转录，请在上一步核对题号、公式和答案标记。'
    });
  }
  res.json(extracted);
}));

app.post('/api/import/extract', asyncRoute(async (req, res) => {
  const body = req.body || {};
  const rawText = typeof body.text === 'string' ? body.text : '';
  const answerText = typeof body.answerText === 'string' ? body.answerText : '';
  if (!rawText.trim()) throw bad(400, '试卷文字为空。请先上传文件或粘贴文字。');
  const metaInput = body.meta && typeof body.meta === 'object' ? body.meta : {};
  const meta = {
    title: text(metaInput.title),
    subject: text(metaInput.subject),
    grade: text(metaInput.grade),
    durationMinutes: Number(metaInput.durationMinutes) || undefined
  };
  const settings = readSettings();
  if (aiConfigured(settings)) {
    const result = await extractExamWithAI({ rawText, answerText, meta, settings });
    return res.json({ ...result, aiConfigured: true });
  }
  const result = parseExamByRules({ rawText, answerText, meta });
  res.json({ ...result, aiConfigured: false, warnings: [...result.warnings, '未配置 AI：当前不会自动求解。配置后可重新拆题，获得更完整的答案、解析和评估锚点。'] });
}));

/* ── Exam library ───────────────────────────────────────── */
app.get('/api/exams', (req, res) => {
  res.json({ exams: listExams() });
});

app.get('/api/exams/:id', (req, res, next) => {
  try {
    const exam = getExam(req.params.id);
    if (!exam) throw bad(404, '没有找到这份试卷，可能已被删除。');
    if (!readWorkbook(exam.id)) ensureWorkbookFor(exam, req);
    res.json({ exam: examPayload(exam) });
  } catch (error) { next(error); }
});

app.post('/api/exams', (req, res, next) => {
  try {
    const raw = req.body?.exam && typeof req.body.exam === 'object' ? req.body.exam : req.body;
    if (!raw || typeof raw !== 'object') throw bad(400, '缺少试卷内容。');
    const draftSource = raw.source === 'rule' ? 'rule' : raw.source === 'sample' ? 'sample' : 'ai';
    const draft = normalizeDraft(raw, {
      id: newId(raw.source === 'rule' ? 'rule' : 'exam'),
      title: raw.title, subject: raw.subject, grade: raw.grade, description: raw.description,
      durationMinutes: raw.durationMinutes, source: draftSource,
      createdAt: new Date().toISOString()
    });
    if (!draft.title || !draft.questions.length) throw bad(400, '试卷需要标题和至少一道题。');
    saveExam(draft);
    ensureWorkbookFor(draft, req);
    res.status(201).json({ exam: examPayload(draft), warnings: examWarnings(draft) });
  } catch (error) { next(error); }
});

app.put('/api/exams/:id', (req, res, next) => {
  try {
    const existing = getExam(req.params.id);
    if (!existing) throw bad(404, '没有找到这份试卷。');
    const raw = req.body?.exam && typeof req.body.exam === 'object' ? req.body.exam : req.body;
    if (!raw || typeof raw !== 'object') throw bad(400, '缺少试卷内容。');
    const draft = normalizeDraft(raw, {
      id: existing.id, title: raw.title ?? existing.title, subject: raw.subject ?? existing.subject, grade: raw.grade ?? existing.grade,
      description: raw.description ?? existing.description, durationMinutes: raw.durationMinutes ?? existing.durationMinutes,
      source: raw.source || existing.source, createdAt: existing.createdAt
    });
    draft.id = existing.id;
    draft.createdAt = existing.createdAt;
    draft.source = existing.source === 'sample' ? 'sample' : (raw.source === 'rule' ? 'rule' : 'ai');
    saveExam(draft);
    ensureWorkbookFor(draft, req);
    res.json({ exam: examPayload(draft), warnings: examWarnings(draft) });
  } catch (error) { next(error); }
});

app.delete('/api/exams/:id', (req, res, next) => {
  try {
    const existing = getExam(req.params.id);
    if (!existing) throw bad(404, '没有找到这份试卷。');
    deleteExam(existing.id);
    res.json({ ok: true });
  } catch (error) { next(error); }
});

app.post('/api/exams/:id/generate', (req, res, next) => {
  try {
    const exam = getExam(req.params.id);
    if (!exam) throw bad(404, '没有找到这份试卷。');
    const html = ensureWorkbookFor(exam, req);
    res.json({ ok: true, bytes: Buffer.byteLength(html), url: `/api/exams/${exam.id}/workbook`, downloadUrl: `/api/exams/${exam.id}/workbook?download=1` });
  } catch (error) { next(error); }
});

app.get('/api/exams/:id/workbook', (req, res, next) => {
  try {
    const exam = getExam(req.params.id);
    if (!exam) throw bad(404, '没有找到这份试卷。');
    const html = ensureWorkbookFor(exam, req);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    if (req.query.download === '1') {
      const title = String(exam.title || '问径练习册').replace(/[\r\n]/g, ' ').slice(0, 80);
      res.setHeader('Content-Disposition', `attachment; filename="wenjing-workbook-${exam.id}.html"; filename*=UTF-8''${encodeURIComponent(`问径-${title}-离线练习册.html`)}`);
    }
    res.send(html);
  } catch (error) { next(error); }
});

/* ── Optional AI: per-question feedback & whole report ──── */
app.post('/api/ai/evaluate', asyncRoute(async (req, res) => {
  const body = req.body || {};
  const exam = getExam(String(body.examId || ''));
  if (!exam) throw bad(404, '没有找到这份试卷。');
  const question = exam.questions.find((item) => item.id === String(body.questionId || ''));
  if (!question) throw bad(404, '没有找到这道题。');
  if (!aiConfigured()) throw bad(409, '问径还没有配置 AI。请先到平台的「AI 设置」填写 API 地址、模型和 Key。');
  const sixQuestions = Array.isArray(body.sixQuestions) ? body.sixQuestions.map((item) => text(item).slice(0, 1200)).slice(0, 6) : [];
  if (sixQuestions.length !== 6 || sixQuestions.some((item) => !item)) throw bad(400, '需要六个完整的问题才能做 AI 精评。');
  let localSummary = typeof body.localSummary === 'string' ? body.localSummary.slice(0, 7000) : '';
  let userAnswer = typeof body.userAnswer === 'string' ? body.userAnswer.slice(0, 8000) : '';
  const settings = readSettings();
  const evaluation = await evaluateQuestionWithAI({ exam, question, sixQuestions, userAnswer, localSummary, settings });
  res.json({ evaluation });
}));

app.post('/api/ai/report', asyncRoute(async (req, res) => {
  const body = req.body || {};
  const exam = getExam(String(body.examId || ''));
  if (!exam) throw bad(404, '没有找到这份试卷。');
  if (!aiConfigured()) throw bad(409, '问径还没有配置 AI。请先到平台的「AI 设置」填写 API 地址、模型和 Key。');
  if (!body.summary || typeof body.summary !== 'object') throw bad(400, '缺少整卷学习记录的摘要。');
  const settings = readSettings();
  const report = await evaluateReportWithAI({ exam, summary: body.summary, settings });
  res.json({ report });
}));

app.use('/api', (req, res) => {
  res.status(404).json({ error: '接口不存在。' });
});

/* ── Frontend build (Vite dist) ─────────────────────────── */
const distDir = path.join(ROOT, 'dist');
const indexPath = path.join(distDir, 'index.html');
if (fs.existsSync(indexPath)) {
  app.use(express.static(distDir, { index: false, maxAge: 0 }));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api') && req.accepts('html')) {
      return res.sendFile(indexPath);
    }
    next();
  });
}
app.use((req, res) => {
  res.status(404).type('text/plain').send('问径 · 页面不存在。请回到首页。');
});

/* ── Error handler ──────────────────────────────────────── */
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error?.name === 'MulterError') {
    if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: '文件超过 30 MB。请压缩试卷或拆分后上传。' });
    return res.status(400).json({ error: '文件上传失败，请重新选择文件。' });
  }
  if (error?.type === 'entity.too.large') return res.status(413).json({ error: '提交的内容太大。请缩短文字或拆分试卷。' });
  if (error instanceof SyntaxError && error.status === 400) return res.status(400).json({ error: '请求内容不是有效的 JSON。' });
  if (error instanceof AIError) {
    console.error(`[AI] ${error.detail || error.message}`);
    return res.status(error.status || 502).json({ error: error.message });
  }
  const status = Number(error?.status) || 500;
  if (status >= 500) console.error('[server]', error);
  res.status(status).json({ error: status >= 500 ? '服务器遇到问题，请稍后再试。' : (error.message || '请求失败。') });
});

/* ── Boot ───────────────────────────────────────────────── */
ensureData();
// Seed or repair missing workbooks once the server starts.
try {
  const bootstrapOrigin = `http://127.0.0.1:${PORT}`;
  for (const summary of listExams()) {
    if (!readWorkbook(summary.id)) {
      const exam = getExam(summary.id);
      if (exam) writeWorkbook(exam.id, buildWorkbook(exam, { platformUrl: bootstrapOrigin }));
    }
  }
} catch (error) {
  console.error('[boot] 初始化离线练习册失败：', error.message);
}

const server = app.listen(PORT, HOST, () => {
  console.log(`\n问径 API 已启动：http://${HOST}:${PORT}`);
  console.log(`数据目录：${DATA_DIR}`);
  if (fs.existsSync(indexPath)) console.log(`网页入口：http://${HOST}:${PORT}`);
  else console.log('前端开发入口：http://127.0.0.1:5173（npm run dev）');
});
server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') console.error(`端口 ${PORT} 已被占用。请设置 PORT 后重新启动。`);
  else console.error(error);
  process.exitCode = 1;
});
