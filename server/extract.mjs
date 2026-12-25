import path from 'node:path';
import mammoth from 'mammoth';
import { extractText as extractPdfText, getDocumentProxy } from 'unpdf';
import { normalizeDraft, normalizeQuestion, text } from './normalize.mjs';

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff']);
const TEXT_EXT = new Set(['.txt', '.md', '.markdown', '.csv', '.json', '.tex']);

export function normalizeFileName(name) {
  const raw = String(name || '试卷');
  try {
    // Multer receives multipart filenames as latin1. Re-decode only when that yields clean UTF-8.
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    if (!decoded.includes('\uFFFD') && /[^\x00-\x7F]/.test(decoded)) return decoded;
  } catch {}
  return raw;
}

export function detectKind(fileName) {
  const ext = path.extname(fileName || '').toLowerCase();
  if (ext === '.pdf') return 'pdf';
  if (ext === '.docx') return 'docx';
  if (ext === '.doc') return 'doc-legacy';
  if (IMAGE_EXT.has(ext)) return 'image';
  if (ext === '.html' || ext === '.htm') return 'html';
  if (TEXT_EXT.has(ext)) return 'text';
  return 'unknown';
}

function normalizeGlyphForms(value) {
  // PDF font maps sometimes yield Kangxi radical lookalikes (⼀元 instead of 一元).
  // Normalize those compatibility glyphs without turning maths superscripts like ² into plain digits.
  return String(value || '').replace(/[\u2E80-\u2EFF\u2F00-\u2FDF\uF900-\uFAFF]/g, (glyph) => glyph.normalize('NFKC'));
}

function decodeTextBuffer(buffer) {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(buffer.subarray(2));
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(buffer.subarray(2));
  }
  const utf8 = new TextDecoder('utf-8').decode(buffer);
  const bad = (utf8.match(/\uFFFD/g) || []).length;
  if (bad > 0) {
    try {
      const gb = new TextDecoder('gb18030').decode(buffer);
      if ((gb.match(/\uFFFD/g) || []).length < bad) return gb;
    } catch {}
  }
  return utf8;
}

function decodeEntities(input) {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, ' ')
  ).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
}

export async function extractFileText(file) {
  const fileName = normalizeFileName(file.originalname);
  const kind = detectKind(fileName);
  if (kind === 'image') {
    return { kind, fileName, text: '', needsVision: true };
  }
  if (kind === 'unknown') {
    throw Object.assign(new Error('暂不支持这种文件格式。请上传 PDF、DOCX、TXT、Markdown、HTML 或试卷图片。'), { status: 415 });
  }
  if (kind === 'doc-legacy') {
    throw Object.assign(new Error('暂不支持旧版 .doc。请在 Word 中另存为 .docx，或直接粘贴文字。'), { status: 415 });
  }
  if (kind === 'text' || kind === 'html') {
    let raw = normalizeGlyphForms(decodeTextBuffer(file.buffer));
    if (kind === 'html') raw = htmlToText(raw);
    else if (fileName.toLowerCase().endsWith('.json')) {
      try { raw = JSON.stringify(JSON.parse(raw), null, 2); } catch {}
    }
    const text = raw.replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!text) throw Object.assign(new Error('这个文件里没有可读取的文字。'), { status: 422 });
    return { kind, fileName, text, chars: text.length };
  }
  if (kind === 'docx') {
    let result;
    try {
      result = await mammoth.extractRawText({ buffer: file.buffer });
    } catch (error) {
      throw Object.assign(new Error(`DOCX 解析失败：${error.message}`), { status: 422 });
    }
    const text = normalizeGlyphForms(String(result.value || '')).replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!text) throw Object.assign(new Error('这个 DOCX 里没有可读取的文字。'), { status: 422 });
    return { kind, fileName, text, chars: text.length, warnings: result.messages?.slice(0, 2) };
  }
  if (kind === 'pdf') {
    let pdf;
    try {
      pdf = await getDocumentProxy(new Uint8Array(file.buffer));
      const result = await extractPdfText(pdf, { mergePages: true });
      const text = normalizeGlyphForms(String(Array.isArray(result.text) ? result.text.join('\n\n') : result.text || ''))
        .replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      if (!text || text.replace(/\s/g, '').length < 20) {
        throw Object.assign(new Error('这份 PDF 没有可提取的文字，可能是扫描件。请上传清晰图片并配置视觉模型，或直接粘贴文字。'), { status: 422 });
      }
      return { kind, fileName, text, chars: text.length, pages: result.totalPages };
    } catch (error) {
      if (error?.status) throw error;
      throw Object.assign(new Error(`PDF 读取失败：${error?.message || '文件可能已损坏或加密'}`), { status: 422 });
    } finally {
      try { await pdf?.loadingTask?.destroy(); } catch {}
    }
  }
  throw Object.assign(new Error('无法读取这个文件。'), { status: 415 });
}

function numberBlocks(input) {
  const lines = String(input || '').replace(/\r/g, '').split('\n');
  const startRe = /^\s*(?:第\s*)?(\d{1,3})\s*(?:题)?\s*[.、．)）]\s*(.*)$/;
  const starts = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(startRe);
    if (match) starts.push({ index: i, no: Number(match[1]), head: match[2] });
  }
  if (!starts.length) return [];
  return starts.map((start, i) => {
    const end = i + 1 < starts.length ? starts[i + 1].index : lines.length;
    const first = start.head;
    const rest = lines.slice(start.index + 1, end);
    return { no: start.no, raw: [first, ...rest].join('\n').trim() };
  });
}

function compactAnswerMap(answerText) {
  const map = new Map();
  const source = String(answerText || '');
  // 1—5 BCDAB ; 6-10 ... (common answer key shorthand)
  let cursor = 1;
  const compactLines = source.split('\n').filter((line) => /^\s*\d{1,3}\s*[-—~～至]\s*\d{1,3}\s*[:：.、．]?\s*[A-Ha-h]{2,20}\s*$/.test(line));
  if (compactLines.length) {
    for (const line of compactLines) {
      const match = line.match(/^\s*(\d{1,3})\s*[-—~～至]\s*(\d{1,3})\s*[:：.、．]?\s*([A-Ha-h]{2,20})\s*$/);
      if (!match) continue;
      const start = Number(match[1]);
      const letters = match[3].toUpperCase().split('');
      letters.forEach((letter, i) => map.set(start + i, { answer: letter, explanation: '' }));
    }
    return map;
  }
  const blocks = numberBlocks(source);
  for (const block of blocks) map.set(block.no, parseAnswerBlock(block.raw));
  return map;
}

function stripAnswerPrefix(value) {
  return String(value || '').replace(/^\s*(?:【\s*(?:答案|参考答案)\s*】|(?:答案|参考答案)\s*[:：])\s*/, '').trim();
}

function parseAnswerBlock(raw) {
  const markers = /(?:【\s*(答案|参考答案|解析|分析|详解|解答|点拨)\s*】|(?:^|\n)\s*(答案|参考答案|解析|分析|详解|解答|点拨)\s*[:：]\s*)/g;
  let first = null;
  let match;
  while ((match = markers.exec(raw))) {
    first = match;
    break;
  }
  if (!first) return { answer: stripAnswerPrefix(raw), explanation: '' };
  const name = (first[1] || first[2] || '').trim();
  const answer = /答案/.test(name) ? raw.slice(first.index + first[0].length).trim() : '';
  const explanationMatch = raw.match(/(?:【\s*(解析|分析|详解|解答|点拨)\s*】|(?:^|\n)\s*(解析|分析|详解|解答|点拨)\s*[:：])\s*/);
  const explanation = explanationMatch
    ? raw.slice(explanationMatch.index + explanationMatch[0].length).trim()
    : '';
  return { answer, explanation };
}

function splitAnswerAndAnalysis(block) {
  const markerRe = /(?:【\s*(答案|参考答案|解析|分析|详解|解答|点拨)\s*】|(?:^|\n)\s*(答案|参考答案|解析|分析|详解|解答|点拨)\s*[:：]\s*)/g;
  const marker = markerRe.exec(block);
  if (!marker) return { body: block, answer: '', explanation: '' };
  const body = block.slice(0, marker.index).trim();
  const tail = block.slice(marker.index);
  const heads = [];
  const re = /(?:【\s*(答案|参考答案|解析|分析|详解|解答|点拨)\s*】|(?:^|\n)\s*(答案|参考答案|解析|分析|详解|解答|点拨)\s*[:：]\s*)/g;
  let m;
  while ((m = re.exec(tail))) {
    heads.push({ name: (m[1] || m[2] || '').trim(), start: m.index, contentStart: m.index + m[0].length });
  }
  let answer = '';
  let explanation = '';
  heads.forEach((h, i) => {
    const content = tail.slice(h.contentStart, i + 1 < heads.length ? heads[i + 1].start : undefined).trim();
    if (/答案/.test(h.name)) answer = content;
    else explanation = explanation ? `${explanation}\n${content}` : content;
  });
  return { body, answer, explanation };
}

function splitOptions(body) {
  const lines = body.split('\n');
  const optionLine = /^\s*([A-H])\s*[.、．:：)）]\s*(.*)$/;
  const firstOptionIndex = lines.findIndex((line) => optionLine.test(line));
  if (firstOptionIndex >= 0) {
    const options = [];
    for (const line of lines.slice(firstOptionIndex)) {
      const match = line.match(optionLine);
      if (match) options.push({ label: match[1], text: match[2].trim() });
      else if (options.length) options[options.length - 1].text += `\n${line.trim()}`;
    }
    if (options.length >= 2) {
      return { stem: lines.slice(0, firstOptionIndex).join('\n').trim(), options };
    }
  }
  const flat = body.replace(/\n+/g, ' ');
  const re = /(?:^|[\s　])([A-H])\s*[.、．)）]\s*/g;
  const matches = [];
  let m;
  while ((m = re.exec(flat))) matches.push({ label: m[1], start: m.index, contentStart: m.index + m[0].length });
  if (matches.length >= 2) {
    const stem = flat.slice(0, matches[0].start).trim();
    const options = matches.map((item, i) => ({
      label: item.label,
      text: flat.slice(item.contentStart, i + 1 < matches.length ? matches[i + 1].start : undefined).trim()
    }));
    return { stem, options };
  }
  return { stem: body.trim(), options: [] };
}

export function parseExamByRules({ rawText, answerText = '', meta = {} }) {
  const source = String(rawText || '').replace(/\r/g, '').trim();
  if (!source) throw Object.assign(new Error('试卷文字为空。'), { status: 400 });
  let blocks = numberBlocks(source);
  if (!blocks.length) {
    // Some plain text files only have blank-line separated questions. Only use this fallback when it looks structured.
    const parts = source.split(/\n\s*\n+/).map((x) => x.trim()).filter((x) => x.length > 12);
    if (parts.length >= 2 && parts.every((p) => /[？?]|（\s*）|____|已知|求|证明|选择/.test(p))) blocks = parts.map((raw, i) => ({ no: i + 1, raw }));
  }
  if (!blocks.length) {
    throw Object.assign(new Error('没有找到题号。请让每道题以「1. 」「2、」这样的形式单独起行，或配置 AI 进行智能拆题。'), { status: 422 });
  }
  const answerMap = compactAnswerMap(answerText);
  const warnings = ['当前使用规则拆分：题目已识别，但不会自动求解。标准答案、解析、知识点与思路需要你核对或在 AI 设置中启用智能拆题。'];
  const questions = [];
  let pending = 0;

  for (const block of blocks) {
    const parsed = splitAnswerAndAnalysis(block.raw);
    const { stem, options } = splitOptions(parsed.body);
    const fromSheet = answerMap.get(block.no) || {};
    let answer = parsed.answer || fromSheet.answer || '';
    let explanation = parsed.explanation || fromSheet.explanation || '';
    if (!explanation && parsed.answer && parsed.answer.length > 80) {
      // Some answer sheets include the explanation in one block. Keep the answer short and move the rest.
      answer = parsed.answer.split(/\n|(?=【解析】)|(?=解析[:：])/)[0].trim();
      explanation = parsed.answer.slice(answer.length).replace(/^【解析】|^解析[:：]/, '').trim();
    }
    if (!explanation) explanation = '';
    let type = options.length >= 2 ? 'single' : undefined;
    const normalized = normalizeQuestion({
      type,
      stem,
      options,
      answer,
      acceptableAnswers: answer ? [answer] : [],
      explanation,
      knowledgePoints: [],
      approach: [],
      pitfalls: [],
      check: '',
      estimatedMinutes: options.length ? 2 : 4,
      points: 10
    }, questions.length);
    if (normalized.answerPending) pending += 1;
    questions.push(normalized);
  }

  let title = text(meta.title);
  if (!title) {
    const first = source.split('\n').map((x) => x.trim()).find((x) => x && x.length < 44 && !/^\s*\d+\s*[.、．]/.test(x));
    title = first || '未命名试卷';
  }
  const subject = text(meta.subject) || (/(数学|函数|方程|几何)/.test(source.slice(0, 1200)) ? '数学' : '综合');
  const rawDraft = {
    title,
    subject,
    grade: text(meta.grade) || '未指定',
    description: '',
    durationMinutes: meta.durationMinutes || Math.max(10, questions.length * 3),
    questions
  };
  const exam = normalizeDraft(rawDraft, { ...meta, title, subject, source: 'rule' });
  if (pending) warnings.push(`还有 ${pending} 道题没有答案。请补全后再用于练习。`);
  return { exam, mode: 'rule', warnings };
}
