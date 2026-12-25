import crypto from 'node:crypto';

const DIFFICULTY_MAP = new Map([
  ['基础', '基础'], ['容易', '基础'], ['简单', '基础'], ['easy', '基础'],
  ['中档', '中档'], ['中等', '中档'], ['适中', '中档'], ['medium', '中档'],
  ['提高', '提高'], ['困难', '提高'], ['难', '提高'], ['hard', '提高']
]);

const TYPE_MAP = new Map([
  ['single', 'single'], ['single_choice', 'single'], ['choice', 'single'], ['单选题', 'single'], ['选择题', 'single'],
  ['multiple', 'multiple'], ['multiple_choice', 'multiple'], ['多选题', 'multiple'], ['不定项选择题', 'multiple'],
  ['truefalse', 'truefalse'], ['true_false', 'truefalse'], ['判断', 'truefalse'], ['判断题', 'truefalse'],
  ['fill', 'fill'], ['blank', 'fill'], ['fill_blank', 'fill'], ['填空题', 'fill'],
  ['solution', 'solution'], ['essay', 'solution'], ['subjective', 'solution'], ['解答题', 'solution'], ['计算题', 'solution'], ['证明题', 'solution'], ['简答题', 'solution']
]);

export function text(value) {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join('\n');
  if (typeof value === 'object') return '';
  return String(value).replace(/\r\n/g, '\n').trim();
}

export function stringList(value) {
  if (Array.isArray(value)) return value.map(text).filter(Boolean);
  const s = text(value);
  if (!s) return [];
  return s.split(/\n|[|｜]/).map((x) => x.trim()).filter(Boolean);
}

function keywordList(value) {
  let list = [];
  if (Array.isArray(value)) list = value.map((x) => text(x)).filter(Boolean);
  else if (typeof value === 'string') list = value.split(/[,，、;；|｜\n]/).map((x) => x.trim()).filter(Boolean);
  return [...new Set(list)].filter((k) => k.length >= 1).slice(0, 16);
}

function normalizeType(rawType, hasOptions, answer) {
  const key = text(rawType).toLowerCase();
  let type = TYPE_MAP.get(text(rawType)) || TYPE_MAP.get(key);
  if (!type) {
    if (hasOptions) type = /^[A-H]{2,}$/.test(answer.replace(/\s/g, '')) ? 'multiple' : 'single';
    else type = answer.length >= 34 || /[(（]\s*1\s*[)）]/.test(answer) ? 'solution' : 'fill';
  }
  if (!hasOptions && ['single', 'multiple'].includes(type)) type = 'fill';
  return type;
}

function normalizeOptions(rawOptions) {
  if (!Array.isArray(rawOptions)) return [];
  return rawOptions.map((opt, index) => {
    if (typeof opt === 'string') {
      const match = opt.match(/^\s*([A-H])\s*[.、．:：)）]\s*(.*)$/s);
      if (match) return { label: match[1], text: match[2].trim() };
      return { label: String.fromCharCode(65 + index), text: opt.trim() };
    }
    const label = text(opt.label || opt.key || opt.value || String.fromCharCode(65 + index)).toUpperCase().slice(0, 2);
    const body = text(opt.text ?? opt.content ?? opt.labelText ?? '');
    return { label, text: body };
  }).filter((opt) => opt.text);
}

function normalizeKnowledgePoints(raw, questionText) {
  let list = Array.isArray(raw) ? raw : [];
  if (typeof raw === 'string') list = raw.split('\n').map((x) => x.trim()).filter(Boolean);
  const points = list.map((kp) => {
    if (typeof kp === 'string') {
      const [name, summary] = kp.split(/[：:]/).map((x) => x.trim());
      return { name: name || '核心知识', summary: summary || name || '', keywords: [] };
    }
    const name = text(kp?.name ?? kp?.title ?? kp?.point) || '核心知识';
    const summary = text(kp?.summary ?? kp?.description ?? kp?.detail) || '结合题目解析，用自己的话概括这个知识点的条件、结论与用法。';
    const keywords = Array.isArray(kp?.keywords) ? keywordList(kp.keywords) : keywordList(kp?.keywords);
    return { name, summary, keywords: keywords.length ? keywords : [name] };
  }).filter((kp) => kp.name);
  if (points.length) return points;
  const short = questionText.replace(/\s+/g, '').slice(0, 16);
  return [{
    name: short ? `${short}… 的核心知识` : '本题核心知识',
    summary: '结合解析，用自己的话概括本题用到的概念、条件与结论。',
    keywords: []
  }];
}

function normalizeApproach(raw, explanation) {
  let list = Array.isArray(raw) ? raw : [];
  let steps = list.map((step, index) => {
    if (typeof step === 'string') {
      const parts = step.split(/[：:]/, 2);
      return { title: parts.length > 1 ? parts[0].trim() : `思路 ${index + 1}`, detail: parts.length > 1 ? parts.slice(1).join('：').trim() : step, keywords: [] };
    }
    const title = text(step?.title ?? step?.name ?? step?.step) || `思路 ${index + 1}`;
    const detail = text(step?.detail ?? step?.description ?? step?.content ?? step?.text) || title;
    return { title, detail, keywords: keywordList(step?.keywords) };
  }).filter((step) => step.detail);

  if (!steps.length) {
    const sentences = explanation.split(/(?<=[。；！？])|\n+/).map((s) => s.trim()).filter((s) => s.length >= 8);
    steps = sentences.slice(0, 5).map((detail, index) => ({ title: `解析要点 ${index + 1}`, detail, keywords: [] }));
  }
  if (!steps.length) {
    steps = [
      { title: '读题定向', detail: '圈出已知条件与所求目标，确认题目在问什么。', keywords: [] },
      { title: '选择方法', detail: '回忆与题目条件相关的定义、公式或常用方法。', keywords: [] },
      { title: '回头检验', detail: '对照答案后，换一个角度检查结果是否合理。', keywords: [] }
    ];
  }
  return steps.slice(0, 8);
}

function normalizePitfalls(raw) {
  let list = Array.isArray(raw) ? raw : [];
  if (typeof raw === 'string') list = raw.split('\n').map((x) => x.trim()).filter(Boolean);
  const pitfalls = list.map((item) => {
    if (typeof item === 'string') {
      const [title, detail] = item.split(/[：:]/, 2);
      return { title: (detail ? title : '易错提醒').trim(), detail: (detail || item).trim() };
    }
    const title = text(item?.title ?? item?.name) || '易错提醒';
    const detail = text(item?.detail ?? item?.description ?? item?.content) || title;
    return { title, detail };
  }).filter((p) => p.detail);
  if (!pitfalls.length) {
    pitfalls.push({ title: '对照解析，标出易错点', detail: '回看自己的作答，把不确定的一步写成一句提醒，下次先检查这里。' });
  }
  return pitfalls.slice(0, 6);
}

export function normalizeQuestion(raw, index) {
  const options = normalizeOptions(raw?.options ?? raw?.choices);
  let answer = text(raw?.answer ?? raw?.correctAnswer ?? raw?.correctOption ?? raw?.standardAnswer);
  if (Array.isArray(raw?.answer)) answer = raw.answer.map(text).filter(Boolean).join('');
  if (options.length && /^[A-H][\s.、．:：)）]/.test(answer)) {
    const letter = answer.match(/^([A-H]+)/)?.[1];
    if (letter) answer = letter;
  }
  const type = normalizeType(raw?.type, options.length > 0, answer);
  const acceptable = stringList(raw?.acceptableAnswers ?? raw?.acceptedAnswers ?? raw?.alternatives);
  if (answer) acceptable.unshift(answer);
  if (['single', 'multiple', 'truefalse'].includes(type)) {
    for (const opt of options) {
      if (answer.toUpperCase().includes(opt.label)) acceptable.push(opt.text);
    }
  }
  const explanation = text(raw?.explanation ?? raw?.analysis ?? raw?.solution ?? raw?.answerExplanation);
  const explanationSafe = explanation || '这份试卷的原文没有给出解析。请对照标准答案，回看关键步骤，并在编辑页补充你的思路。';
  const kps = normalizeKnowledgePoints(raw?.knowledgePoints ?? raw?.knowledge_points ?? raw?.knowledge, text(raw?.stem ?? raw?.question ?? ''));
  const approach = normalizeApproach(raw?.approach ?? raw?.steps ?? raw?.solutionSteps, explanationSafe);
  return {
    id: text(raw?.id) || `q${index + 1}`,
    number: index + 1,
    type,
    stem: text(raw?.stem ?? raw?.question ?? raw?.content ?? raw?.text) || '（题干缺失，请编辑补充）',
    options,
    answer,
    acceptableAnswers: [...new Set(acceptable.map(text).filter(Boolean))],
    explanation: explanationSafe,
    knowledgePoints: kps,
    approach,
    pitfalls: normalizePitfalls(raw?.pitfalls ?? raw?.commonMistakes ?? raw?.mistakes),
    check: text(raw?.check ?? raw?.verification) || '对照答案后，用另一种方式检验结果，或举一个反例/正例检查边界。',
    difficulty: DIFFICULTY_MAP.get(text(raw?.difficulty)) || '中档',
    estimatedMinutes: Math.max(1, Math.round(Number(raw?.estimatedMinutes ?? raw?.minutes ?? 2)) || 2),
    points: Math.max(1, Math.round(Number(raw?.points ?? raw?.score ?? 10)) || 10),
    answerPending: !answer,
    ...(raw?.answerPending ? { answerPending: true } : {})
  };
}

export function normalizeDraft(raw, meta = {}) {
  const root = raw?.exam && typeof raw.exam === 'object' ? raw.exam : raw;
  const sourceQuestions = Array.isArray(root?.questions) ? root.questions : [];
  if (!sourceQuestions.length) throw new Error('没有识别到题目。请检查上传的文字，或换一份内容更清晰的试卷。');
  const questions = sourceQuestions.map((q, i) => normalizeQuestion(q, i));
  const durationMinutes = Math.max(1, Math.round(Number(meta.durationMinutes ?? root?.durationMinutes ?? 30)) || 30);
  const totalPoints = questions.reduce((sum, q) => sum + q.points, 0);
  const title = text(meta.title) || text(root?.title) || '未命名试卷';
  const subject = text(meta.subject) || text(root?.subject) || '综合';
  const grade = text(meta.grade) || text(root?.grade) || '未指定';
  return {
    id: meta.id || `exam-${crypto.randomUUID().slice(0, 8)}`,
    title,
    subject,
    grade,
    description: text(meta.description) || text(root?.description)
      || `共 ${questions.length} 道题，建议用时 ${durationMinutes} 分钟。先写下六个问题，再开始作答。`,
    durationMinutes,
    totalPoints,
    questions,
    source: meta.source || 'ai',
    createdAt: meta.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

export function examWarnings(exam) {
  const warnings = [];
  const pending = exam.questions.filter((q) => q.answerPending || !q.answer).length;
  if (pending) warnings.push(`有 ${pending} 道题还没有标准答案。请在保存前补全，否则无法准确评估作答。`);
  const kpMissing = exam.questions.filter((q) => !q.knowledgePoints?.length).length;
  if (kpMissing) warnings.push(`有 ${kpMissing} 道题缺少知识点，学习评估会不完整。`);
  return warnings;
}
