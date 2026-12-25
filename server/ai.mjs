import { readSettings } from './store.mjs';
import { normalizeDraft, stringList, text } from './normalize.mjs';

export class AIError extends Error {
  constructor(message, { status = 502, detail = '' } = {}) {
    super(message);
    this.name = 'AIError';
    this.status = status;
    this.detail = detail;
  }
}

function endpointFor(baseUrl) {
  const base = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!base) throw new AIError('还没有配置 API 地址。请先到「AI 设置」完成配置。', { status: 400 });
  if (/\/chat\/completions$/i.test(base)) return base;
  return `${base}/chat/completions`;
}

function contentOf(message) {
  const content = message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  }
  return '';
}

function friendlyHttpMessage(status, providerMessage) {
  const raw = String(providerMessage || '').slice(0, 500);
  if (status === 401 || status === 403) return 'API Key 无效，或当前 Key 没有访问该模型的权限。';
  if (status === 404) return '接口地址或模型名不正确，请检查「API 地址」与「模型」。';
  if (status === 429) return 'API 请求过于频繁或额度不足，请稍后再试。';
  if (status >= 500) return 'AI 服务暂时不可用，请稍后再试。';
  return raw ? `AI 服务返回错误：${raw}` : 'AI 服务返回了错误。';
}

async function chatCompletion(messages, options = {}) {
  const settings = options.settings || readSettings();
  if (!settings.apiKey) throw new AIError('还没有配置 API Key。请先到「AI 设置」完成配置。', { status: 400 });
  if (!settings.baseUrl || !settings.model) throw new AIError('请先填写 API 地址和模型名。', { status: 400 });
  const url = endpointFor(settings.baseUrl);
  const body = {
    model: options.model || settings.model,
    messages,
    temperature: options.temperature ?? 0.2,
    max_tokens: options.maxTokens ?? 6000
  };
  if (options.json !== false) body.response_format = { type: 'json_object' };

  async function post(payload) {
    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.apiKey}`
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(options.timeoutMs ?? 180000)
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw new AIError('AI 响应超时。试卷较长时可以稍后重试，或使用更快的模型。', { status: 504 });
      }
      throw new AIError(`无法连接 AI 服务：${error?.message || '网络错误'}`, { status: 502 });
    }
    const raw = await response.text();
    let data = null;
    try { data = JSON.parse(raw); } catch {}
    if (!response.ok) {
      const providerMessage = data?.error?.message || data?.message || raw;
      const error = new AIError(friendlyHttpMessage(response.status, providerMessage), {
        status: 502,
        detail: `${response.status} ${String(providerMessage || '').slice(0, 300)}`
      });
      error.upstreamStatus = response.status;
      error.providerMessage = providerMessage;
      throw error;
    }
    const message = data?.choices?.[0]?.message;
    if (!message) throw new AIError('AI 返回了意外的响应格式。请检查 API 是否为 OpenAI 兼容接口。', { status: 502 });
    return { content: contentOf(message), finishReason: data.choices?.[0]?.finish_reason, raw: data };
  }

  try {
    return await post(body);
  } catch (error) {
    // Some OpenAI-compatible providers do not implement response_format. Retry once without it.
    if (error instanceof AIError && error.upstreamStatus === 400 && body.response_format && /response_format|json.?object/i.test(error.providerMessage || '')) {
      const retryBody = { ...body };
      delete retryBody.response_format;
      return await post(retryBody);
    }
    throw error;
  }
}

function parseJsonLoose(raw) {
  let content = String(raw || '').trim();
  content = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try { return JSON.parse(content); } catch {}
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const slice = content.slice(start, end + 1);
    try { return JSON.parse(slice); } catch {}
    // Remove trailing commas in objects / arrays, a common model slip.
    try { return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')); } catch {}
  }
  return null;
}

async function requestJson(messages, options = {}) {
  let result = await chatCompletion(messages, options);
  let parsed = parseJsonLoose(result.content);
  if (parsed) return parsed;
  if (result.finishReason === 'length') {
    throw new AIError('AI 输出被长度限制截断。请把试卷拆成几份，或换用输出上限更高的模型。', { status: 502 });
  }
  const repairMessages = [
    ...messages,
    { role: 'assistant', content: result.content || '' },
    { role: 'user', content: '你上一次的输出不是合法的 JSON。请不要解释、不要使用 Markdown 代码块，只输出一个符合前述字段要求的 JSON 对象。' }
  ];
  const retried = await chatCompletion(repairMessages, { ...options, maxTokens: Math.max(options.maxTokens ?? 6000, 6000) });
  parsed = parseJsonLoose(retried.content);
  if (!parsed) throw new AIError('AI 返回的内容无法解析为 JSON。请重试，或换用更稳定的模型。', { status: 502 });
  return parsed;
}

export function aiConfigured(settings = readSettings()) {
  return Boolean(settings.apiKey && settings.baseUrl && settings.model);
}

export async function testAIConnection(settings) {
  if (!aiConfigured(settings)) throw new AIError('请填写 API 地址、模型和 API Key 后再测试。', { status: 400 });
  const started = Date.now();
  const result = await chatCompletion(
    [{ role: 'user', content: '请只回复：连接成功' }],
    { settings, json: false, maxTokens: 16, temperature: 0, timeoutMs: 30000 }
  );
  return { ok: true, latencyMs: Date.now() - started, reply: text(result.content).slice(0, 40) };
}

const EXTRACTION_SYSTEM = `你是一位严谨的中国中学学科教研员和命题解析专家。你的任务是把用户上传的试卷原文整理成一份结构良好的 JSON，用来生成离线学习练习册。你只输出 JSON，不输出 Markdown 或额外解释。

JSON 结构必须是：
{
  "title": "试卷标题",
  "subject": "学科",
  "grade": "年级",
  "description": "两三句话说明这张卷子主要检查什么",
  "durationMinutes": 30,
  "questions": [
    {
      "number": 1,
      "type": "single | multiple | truefalse | fill | solution",
      "stem": "完整题干，保留小问与必要换行",
      "options": [{"label": "A", "text": "选项文字"}],
      "answer": "标准答案",
      "acceptableAnswers": ["可接受的等价答案"],
      "explanation": "完整、可核对的解析，写清为什么",
      "knowledgePoints": [{"name": "知识点名称", "summary": "一句话说明它是什么、何时用", "keywords": ["学生可能说出的关键词"]}],
      "approach": [{"title": "步骤的短标题", "detail": "这一步具体怎么做、为什么", "keywords": ["这一步的核心词"]}],
      "pitfalls": [{"title": "易错点短标题", "detail": "错在哪里、怎样避免"}],
      "check": "如何检验答案或边界",
      "difficulty": "基础 | 中档 | 提高",
      "estimatedMinutes": 3,
      "points": 10
    }
  ]
}

必须遵守：
1. 忠实保留原题的条件、选项、小问和顺序，不要擅自改题。原文如果同时给出了答案或解析，必须优先采用；如果提供了独立答案文本，按题号对应采用。
2. 原文没有答案时，请独立、严谨地求解后补上。易错的结论要复算；解析必须让一个学生能看懂“为什么这样做”。
3. 选择题的 answer 只写选项字母（如 "B" 或 "AC"），acceptableAnswers 同时放入等价写法；填空题与解答题写完整标准答案。answer 绝不能留空。
4. 每道题给 1—4 个知识点、3—6 个有顺序的思路步骤、1—3 个易错点、1 条检验建议。
5. keywords 用于把学生的自然提问对应到解析：写 3—10 个学生真的可能说出的短语、公式或符号，带同义表达（如“求导”“导数”“f′(x)”）。不要放“这”“的”“题目”这类过泛的词。
6. 对解答题，points 与 estimatedMinutes 按小问难度合理分配；所有题的 points 总和为 100 左右即可，不必凑整。durationMinutes 要现实。
7. explanation 可以用少量 Unicode 数学符号（²、³、√、′、∈、≥、≤），不要写 LaTeX 命令，不要写 HTML，不要使用 Markdown 表格。
8. 若原文包含多个学科或结构明显不完整，也尽最大努力保留题目；不要杜撰不存在的原文条件。`;

export async function extractExamWithAI({ rawText, answerText = '', meta = {}, settings }) {
  const textInput = String(rawText || '').trim();
  if (!textInput) throw new AIError('试卷文字为空，无法拆题。', { status: 400 });
  if (textInput.length > 90000) {
    throw new AIError('试卷文字超过 9 万字。请拆成两份分别导入，或只保留本张试卷的题目。', { status: 413 });
  }
  const userMessage = [
    '请把下面的试卷整理为 JSON。',
    `用户填写的标题：${meta.title || '（未填，请你拟一个简洁标题）'}`,
    `学科：${meta.subject || '（请判断）'}；年级：${meta.grade || '（请判断）'}；建议时长（分钟）：${meta.durationMinutes || '（请估计）'}`,
    '',
    '【试卷原文】',
    textInput,
    '',
    answerText?.trim()
      ? `【独立答案 / 解析文件】\n${String(answerText).trim().slice(0, 45000)}`
      : '【独立答案 / 解析】未提供。请按规则独立求解并给出答案与完整解析。'
  ].join('\n');

  const raw = await requestJson(
    [
      { role: 'system', content: EXTRACTION_SYSTEM },
      { role: 'user', content: userMessage }
    ],
    { settings, temperature: 0.15, maxTokens: 14000, timeoutMs: 240000 }
  );
  const exam = normalizeDraft(raw, { ...meta, source: 'ai' });
  const warnings = [];
  if (!answerText?.trim()) warnings.push('这份试卷没有提供独立答案，标准答案与解析由 AI 求解生成，请在做题前快速核对。');
  const pending = exam.questions.filter((q) => q.answerPending || !q.answer).length;
  if (pending) warnings.push(`AI 没有为 ${pending} 道题给出答案，请在保存前手动补全。`);
  return { exam, mode: 'ai', warnings };
}

export async function extractImageText({ buffer, mime, fileName, settings }) {
  const model = settings.visionModel || settings.model;
  if (!aiConfigured(settings)) {
    throw new AIError('图片识别需要先配置支持视觉输入的 AI 模型。也可以直接粘贴试卷文字。', { status: 422 });
  }
  if (!model) throw new AIError('请在 AI 设置中填写视觉模型名称。', { status: 400 });
  const dataUrl = `data:${mime || 'image/png'};base64,${buffer.toString('base64')}`;
  const result = await chatCompletion(
    [
      {
        role: 'system',
        content: '你是严谨的试卷文字转录员。只输出从图片中读到的文字，不解释。'
      },
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: `请逐字转录这张试卷图片（文件名：${fileName || '试卷'}）中的全部文字。保持原有的题号、选项、公式、换行和答案标记；数学符号用可读的 Unicode 写法（如 x²、f′(x)）。若图片上有手写批注，另起一段标注“【手写批注】”。不要替我做题，不要输出 Markdown 代码块。`
          },
          { type: 'image_url', image_url: { url: dataUrl } }
        ]
      }
    ],
    { settings, model, json: false, maxTokens: 5000, temperature: 0.05, timeoutMs: 180000 }
  );
  const extractedText = text(result.content);
  if (!extractedText) throw new AIError('视觉模型没有返回可读文字，请换一张更清晰或更完整的图片。', { status: 422 });
  return extractedText;
}

export async function evaluateQuestionWithAI({ exam, question, sixQuestions, userAnswer, localSummary = '', settings }) {
  const prompt = [
    '请基于学生的“先写六问、再作答”的完整学习痕迹，给出一份有针对性的单题反馈。',
    '',
    `试卷：${exam.title}（${exam.subject}）`,
    `第 ${question.number} 题：${question.stem}`,
    question.options?.length ? `选项：${question.options.map((o) => `${o.label}. ${o.text}`).join('；')}` : '',
    `标准答案：${question.answer}`,
    `解析：${question.explanation}`,
    `知识点：${question.knowledgePoints.map((k) => `${k.name}（${k.summary}）`).join('；')}`,
    `思路步骤：${question.approach.map((s, i) => `${i + 1}. ${s.title}：${s.detail}`).join(' ')}`,
    `易错点：${question.pitfalls.map((p) => `${p.title}：${p.detail}`).join('；')}`,
    '',
    '【学生的六个问题】',
    ...sixQuestions.map((q, i) => `${i + 1}. ${q}`),
    '',
    `【学生的作答】\n${userAnswer || '（未填写作答文本）'}`,
    '',
    `【本地规则评估摘要（供参考，不要盲从）】\n${localSummary || '无'}`,
    '',
    '请只输出如下 JSON：',
    '{',
    '  "summary": "2—3 句话的整体反馈，具体、克制，不夸大",',
    '  "knowledgeAssessment": [{"name": "知识点名称", "level": "已建立 | 正在形成 | 待补强", "evidence": "引用学生六问或作答中的证据，说明为什么"}],',
    '  "thinkingAssessment": "对学生解题思路是否完整、是否有起点的评估，2—3 句话",',
    '  "strengths": ["具体优势，1—3 条"],',
    '  "gaps": ["具体缺口，1—3 条"],',
    '  "suggestions": ["下一步可执行建议，2—4 条；每条都说明做什么以及为什么"],',
    '  "encouragement": "一句简短、不过度表扬的鼓励"',
    '}',
    '要求：无法从学生的六问或作答中证明的内容，不要判定为“已建立”；可写“尚未观察到”。把学生的疑问和解析中的对应部分明确联系起来。不要重新出题，不要编造学生没说过的内容。'
  ].filter(Boolean).join('\n');

  const raw = await requestJson(
    [
      { role: 'system', content: '你是一位擅长诊断学习过程的学科教练。你只输出 JSON，不说空话套话。' },
      { role: 'user', content: prompt }
    ],
    { settings, temperature: 0.3, maxTokens: 2500, timeoutMs: 120000 }
  );

  const levels = ['已建立', '正在形成', '待补强'];
  const knowledge = Array.isArray(raw?.knowledgeAssessment) ? raw.knowledgeAssessment.map((item) => ({
    name: text(item?.name) || '知识点',
    level: levels.includes(text(item?.level)) ? text(item.level) : '正在形成',
    evidence: text(item?.evidence) || '请结合解析回看这个知识点。'
  })) : [];
  return {
    summary: text(raw?.summary) || '请结合下方解析回看自己的六问与作答。',
    knowledgeAssessment: knowledge,
    thinkingAssessment: text(raw?.thinkingAssessment) || '',
    strengths: stringList(raw?.strengths).slice(0, 4),
    gaps: stringList(raw?.gaps).slice(0, 4),
    suggestions: stringList(raw?.suggestions).slice(0, 5),
    encouragement: text(raw?.encouragement)
  };
}

export async function evaluateReportWithAI({ exam, summary, settings }) {
  const prompt = [
    '请根据整卷练习记录，给出一份简洁、具体、可执行的整卷学习报告。',
    '',
    `试卷：${exam.title}（${exam.subject}，${exam.grade}）`,
    `试卷说明：${exam.description}`,
    `本地统计摘要：\n${JSON.stringify(summary, null, 2).slice(0, 30000)}`,
    '',
    '请只输出 JSON：',
    '{',
    '  "headline": "一句点出整卷最值得记住的发现，12—24 字",',
    '  "overall": "3—4 句话的整体评估，引用具体题号或数据，说明强项与最优先的缺口",',
    '  "strengths": ["有证据支撑的优势，2—3 条"],',
    '  "patterns": ["跨题的学习模式/待改习惯，2—3 条；不要逐题复述"],',
    '  "priorities": [{"title": "优先补强的知识点或习惯", "why": "为什么排前面", "action": "今天就能做的具体动作"}],',
    '  "reviewPlan": [{"when": "今天 / 明天 / 3 天后", "task": "具体复习任务", "minutes": 15}],',
    '  "closing": "一句简短收束，不要空泛鸡汤"',
    '}',
    '要求：尽量使用给出的统计与题号作证据；不要虚构学生没做过的事；如果本地统计信息不足，要直说。优先级最多 3 条，复习计划 3—5 条。'
  ].join('\n');
  const raw = await requestJson(
    [
      { role: 'system', content: '你是一位务实的学科学习教练。你只输出 JSON。' },
      { role: 'user', content: prompt }
    ],
    { settings, temperature: 0.3, maxTokens: 3000, timeoutMs: 120000 }
  );
  return {
    headline: text(raw?.headline) || '把六问留下的线索，变成下一步行动。',
    overall: text(raw?.overall) || '',
    strengths: stringList(raw?.strengths).slice(0, 4),
    patterns: stringList(raw?.patterns).slice(0, 4),
    priorities: (Array.isArray(raw?.priorities) ? raw.priorities : []).slice(0, 3).map((p) => ({
      title: text(p?.title) || '优先补强',
      why: text(p?.why) || '',
      action: text(p?.action) || ''
    })),
    reviewPlan: (Array.isArray(raw?.reviewPlan) ? raw.reviewPlan : []).slice(0, 6).map((p) => ({
      when: text(p?.when) || '下一步',
      task: text(p?.task) || '回看本题解析，重写自己的思路。',
      minutes: Math.max(1, Math.round(Number(p?.minutes) || 10))
    })),
    closing: text(raw?.closing) || ''
  };
}
