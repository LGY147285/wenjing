(() => {
  'use strict';

  const boot = JSON.parse(document.getElementById('examData').textContent);
  const exam = boot.exam;
  const runtime = boot.runtime || {};
  const questions = exam.questions || [];
  const STORAGE_KEY = 'wenjing.workbook.v1.' + exam.id;
  const TYPE_LABEL = { single: '单选题', multiple: '多选题', truefalse: '判断题', fill: '填空题', solution: '解答题' };
  const INTENT_LABEL = { concept: '概念追问', method: '思路推演', pitfall: '易错预警', check: '检验迁移', condition: '审题定向', answer: '答案确认', other: '自由提问' };
  const INTENT_ORDER = ['check', 'pitfall', 'concept', 'method', 'condition', 'answer', 'other'];
  const PROMPTS = [
    { label: '疑问起点', hint: '哪一步让我停住了？', placeholder: '例：看到这个式子，我不知道第一步为什么要这样做……' },
    { label: '条件与目标', hint: '已知了什么？究竟要求什么？', placeholder: '例：题目给了……，要求……，这两个条件怎么连起来？' },
    { label: '概念追问', hint: '考的是哪个定义、定理或公式？', placeholder: '例：这里用到的……到底是什么意思？为什么可以用？' },
    { label: '思路推演', hint: '第一步是什么？为什么这样走？', placeholder: '例：为什么先……？如果换成……，思路还成立吗？' },
    { label: '易错预警', hint: '哪里最容易漏、最容易写错？', placeholder: '例：这一步最容易漏掉什么？等号能不能取到？' },
    { label: '检验迁移', hint: '怎么检查答案？换个条件会怎样？', placeholder: '例：算出答案后，怎么验算它是否合理？能推广吗？' }
  ];
  const COVER_THRESHOLD = 1.25;

  const main = document.getElementById('main');
  const toastEl = document.getElementById('toast');
  const dialog = document.getElementById('settingsDialog');
  const importInput = document.getElementById('importRecordInput');

  let state = null;
  let transient = { aiBusyQ: null, aiErrorByQ: {}, aiBusyReport: false, aiErrorReport: '', dialogStatus: '' };
  let toastTimer = null;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const pad2 = (value) => String(value).padStart(2, '0');
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const round = (value) => Math.round(value);
  const escapeHtml = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const charCount = (value) => Array.from(String(value || '').replace(/\s/g, '')).length;
  const nowIso = () => new Date().toISOString();

  function formatDate(iso) {
    const date = new Date(iso || Date.now());
    return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}`;
  }
  function formatDateTime(iso) {
    const date = new Date(iso || Date.now());
    return `${formatDate(iso)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }
  function formatMinutes(total) {
    if (!Number.isFinite(total)) return '';
    const minutes = Math.max(1, Math.round(total));
    if (minutes < 60) return `${minutes} 分钟`;
    return `${Math.floor(minutes / 60)} 小时 ${minutes % 60 ? (minutes % 60) + ' 分钟' : ''}`.trim();
  }
  function greetingTime() {
    const hour = new Date().getHours();
    if (hour < 6) return '夜深了';
    if (hour < 11) return '早上好';
    if (hour < 14) return '中午好';
    if (hour < 18) return '下午好';
    return '晚上好';
  }

  /* ───────────────────────── Local matching engine ───────────────────────── */

  function matchNormalize(value) {
    return String(value || '').normalize('NFKC').toLowerCase()
      .replace(/[‘’′`´]/g, "'")
      .replace(/[−–—‐‑]/g, '-')
      .replace(/\s+/g, '');
  }
  function flatten(value) {
    return matchNormalize(value).replace(/[，。．、；：？！“”‘’"'（）()\[\]【】{}《》〈〉,.!?;:]/g, '');
  }
  function semanticText(value) {
    return matchNormalize(value).replace(/(为什么|为何|怎么|如何|什么|哪一步|哪一个|哪个|这个|那个|可以|需要|应该|是否|是不是|能不能|会不会|一下|请问|我不知道|我们|我|你|的|了|吗|呢|啊|呀|吧)/g, '');
  }
  function bigrams(value) {
    const source = semanticText(value).replace(/[^\u3400-\u9fffa-z0-9+\-*/=<>≤≥∈√π]/g, '');
    const set = new Set();
    for (let i = 0; i < source.length - 1; i += 1) set.add(source.slice(i, i + 2));
    return set;
  }
  function detectIntents(question) {
    const source = matchNormalize(question);
    const intents = new Set();
    if (/为什么|为何|定义|概念|公式|定理|性质|含义|区别|意味着|代表|依据|凭什么|是不是恒|一定吗/.test(source)) intents.add('concept');
    if (/怎么|如何|第一步|从哪|先|思路|想法|做法|推导|计算|化简|求导|想到|步骤|过程|证明|做法|求什么|怎么求/.test(source)) intents.add('method');
    if (/错|坑|注意|容易|漏|忘|误|陷阱|边界|端点|等号|取到|失分|选错|忽略/.test(source)) intents.add('pitfall');
    if (/检验|检查|验证|验算|合理|代回|代入|变式|推广|举一反三|类似|反例|如果|还能|应用|会怎样|是否还能/.test(source)) intents.add('check');
    if (/条件|已知|求什么|目标|范围|定义域|题意|要求|给定|要证|要解|问的|求的|为什么是/.test(source)) intents.add('condition');
    if (/答案|结果|等于多少|选什么|选哪|哪个选项|是多少|得多少/.test(source)) intents.add('answer');
    if (!intents.size) intents.add('other');
    return intents;
  }
  function intentMatchesKind(kind, intents) {
    if (kind === 'knowledge') return intents.has('concept');
    if (kind === 'approach') return intents.has('method') || intents.has('condition');
    if (kind === 'pitfall') return intents.has('pitfall');
    if (kind === 'check') return intents.has('check');
    if (kind === 'answer') return intents.has('answer');
    return false;
  }
  function primaryIntent(intents) {
    for (const key of INTENT_ORDER) if (intents.has(key)) return key;
    return 'other';
  }
  function expandedKeywords(...values) {
    const set = new Set();
    values.forEach((value) => {
      String(value || '').split(/[，。；：、？！?!\s]+/).forEach((part) => {
        if (part.trim().length >= 2) set.add(part.trim());
      });
      const source = flatten(value);
      for (let i = 0; i < source.length - 1; i += 1) {
        const pair = source.slice(i, i + 2);
        if (pair.length === 2) set.add(pair);
      }
    });
    return Array.from(set);
  }

  function buildUnits(question) {
    const units = [];
    (question.knowledgePoints || []).forEach((kp, index) => {
      units.push({ id: `kp${index}`, kind: 'knowledge', label: `知识点 · ${kp.name}`, text: kp.summary, keywords: kp.keywords || [] });
    });
    (question.approach || []).forEach((step, index) => {
      units.push({ id: `step${index}`, kind: 'approach', label: `思路 ${index + 1} · ${step.title}`, text: step.detail, keywords: step.keywords || [] });
    });
    (question.pitfalls || []).forEach((pitfall, index) => {
      const extra = String(pitfall.title || '').split(/[，。；：、？?！!]/).map((x) => x.trim()).filter((x) => x.length >= 2);
      const fragments = expandedKeywords(pitfall.title, pitfall.detail);
      units.push({ id: `pit${index}`, kind: 'pitfall', label: `易错点 · ${pitfall.title}`, text: pitfall.detail, keywords: [...new Set([pitfall.title, ...extra, ...fragments])].slice(0, 70) });
    });
    units.push({
      id: 'check', kind: 'check', label: '检验 · 回头看一眼', text: question.check,
      keywords: ['检验', '检查', '验算', '验证', '代回', '代入', '合理', '反例', '边界', '变式', '推广', '还成立吗']
    });
    units.push({
      id: 'answer', kind: 'answer', label: '标准答案', text: canonicalAnswerDisplay(question),
      keywords: ['答案', '结果是', '等于多少', '选什么', '选哪', '是多少', '得多少']
    });
    return units;
  }

  function scoreUnit(question, unit, intents) {
    const flatQ = flatten(question);
    const hits = [];
    const seen = new Set();
    (unit.keywords || []).forEach((keyword) => {
      const normalized = flatten(keyword);
      if (normalized.length < 2 || seen.has(normalized)) return;
      if (flatQ.includes(normalized)) {
        seen.add(normalized);
        hits.push(keyword);
      }
    });
    hits.sort((a, b) => flatten(b).length - flatten(a).length);
    const topHits = hits.slice(0, 8);
    let keywordScore = 0;
    topHits.forEach((hit) => { keywordScore += 1.05 + Math.min(1.35, flatten(hit).length / 8); });
    const qBigrams = bigrams(question);
    const unitBigrams = bigrams(`${unit.label} ${unit.text} ${(unit.keywords || []).join(' ')}`);
    let overlap = 0;
    qBigrams.forEach((item) => { if (unitBigrams.has(item)) overlap += 1; });
    const bigramScore = qBigrams.size ? 1.9 * (overlap / qBigrams.size) : 0;
    let intentBonus = 0;
    if (intentMatchesKind(unit.kind, intents)) intentBonus += 0.6;
    if (unit.kind === 'check' && intents.has('check')) intentBonus += 0.65;
    if (unit.kind === 'pitfall' && intents.has('pitfall')) intentBonus += 0.95;
    let score = keywordScore + bigramScore + intentBonus;
    if (unit.kind === 'answer' && !intents.has('answer')) score *= 0.35;
    return { score, hits: topHits, keywordScore, bigramScore, intentBonus };
  }

  function matchSixQuestions(question, six) {
    const units = buildUnits(question);
    const unitById = new Map(units.map((unit) => [unit.id, unit]));
    const questionCovered = new Map();
    const mapping = six.map((rawText, index) => {
      const value = String(rawText || '').trim();
      const intents = detectIntents(value);
      const scored = units.map((unit, unitIndex) => {
        const result = scoreUnit(value, unit, intents);
        return { unit, unitIndex, score: result.score, hits: result.hits };
      }).sort((a, b) => (b.score - a.score) || (a.unitIndex - b.unitIndex));

      scored.forEach((entry) => {
        // Intent alone (“where am I likely to go wrong?”) is not evidence that
        // the student actually reached a particular unit of the explanation.
        // Credit coverage only when a keyword or the wording itself connects.
        const hasEvidence = entry.hits.length > 0 || entry.bigramScore >= 0.65;
        if (entry.score >= COVER_THRESHOLD && hasEvidence) {
          const previous = questionCovered.get(entry.unit.id) || { score: 0, hits: [] };
          questionCovered.set(entry.unit.id, {
            score: Math.max(previous.score, entry.score),
            hits: Array.from(new Set([...previous.hits, ...entry.hits]))
          });
        }
      });

      let best = scored[0];
      let fallback = false;
      // Prefer the kind of explanation the question actually asks for: a
      // “why” question should land on a concept, a “where is the trap”
      // question on a pitfall, and a “how do I check” question on the check.
      const preferredKinds = new Set();
      if (intents.has('check')) preferredKinds.add('check');
      if (intents.has('pitfall')) preferredKinds.add('pitfall');
      if (intents.has('concept')) preferredKinds.add('knowledge');
      if (intents.has('method') || intents.has('condition')) preferredKinds.add('approach');
      if (intents.has('answer')) preferredKinds.add('answer');
      const intentCandidate = scored.find((entry) => preferredKinds.has(entry.unit.kind) && entry.score >= Math.max(0.9, best.score * 0.55));
      if (intentCandidate) best = intentCandidate;
      if (!best || best.score < 0.35) {
        const fallbackUnit = units.find((unit) => intentMatchesKind(unit.kind, intents)) || units[0];
        best = { unit: fallbackUnit, unitIndex: units.indexOf(fallbackUnit), score: scored.find((entry) => entry.unit.id === fallbackUnit.id)?.score || 0, hits: [] };
        fallback = true;
      }
      const strength = best.score >= 2.35 ? 'strong' : best.score >= 1.2 ? 'medium' : 'weak';
      const second = scored.find((entry) => entry.unit.id !== best.unit.id && entry.score >= Math.max(1.1, best.score * 0.78));
      const primary = primaryIntent(intents);
      return {
        index,
        text: value,
        intent: primary,
        intentLabel: INTENT_LABEL[primary] || '提问',
        intents: Array.from(intents),
        targetId: best.unit.id,
        targetKind: best.unit.kind,
        targetLabel: best.unit.label,
        targetText: best.unit.text,
        targetKeywords: best.unit.keywords || [],
        matchedKeywords: Array.from(new Set(best.hits)).slice(0, 5),
        related: second ? { targetId: second.unit.id, targetLabel: second.unit.label } : null,
        strength,
        score: Math.round(best.score * 100) / 100,
        fallback
      };
    });
    return { units, unitById, questionCovered, mapping };
  }

  function mergeHitSets(target, source) {
    Object.entries(source).forEach(([key, value]) => {
      const previous = target.get(key);
      if (!previous || previous.score < value.score) target.set(key, value);
    });
  }

  function scoreAnswerEvidence(question, answerText, note, units) {
    const combined = `${answerText || ''} ${note || ''}`.trim();
    const covered = new Map();
    if (!combined) return covered;
    const intents = detectIntents(combined);
    units.forEach((unit) => {
      if (unit.kind === 'check') return;
      const scored = scoreUnit(combined, unit, intents);
      if (scored.score >= COVER_THRESHOLD && (scored.hits.length > 0 || scored.bigramScore >= 0.65)) {
        covered.set(unit.id, { score: scored.score, hits: scored.hits });
      }
    });
    return covered;
  }

  function effectiveOptions(question) {
    if ((question.options || []).length) return question.options;
    if (question.type === 'truefalse') return [{ label: 'T', text: '正确' }, { label: 'F', text: '错误' }];
    return [];
  }
  function truthToken(value) {
    const source = matchNormalize(value).replace(/[。.,，\s]/g, '');
    if (/^(t|true|正确|对|√|是|1)$/.test(source)) return 'T';
    if (/^(f|false|错误|错|×|否|0)$/.test(source)) return 'F';
    return null;
  }
  function correctLabels(question) {
    if (question.type === 'truefalse') {
      if ((question.options || []).length) {
        const target = truthToken(question.answer) || String(question.answer || '').trim().toUpperCase();
        const option = question.options.find((item) => truthToken(item.text) === target || item.label.toUpperCase() === target);
        if (option) return [option.label];
      }
      const token = truthToken(question.answer);
      if (token) return [token];
    }
    const letters = String(question.answer || '').toUpperCase().match(/[A-H]/g);
    return letters ? Array.from(new Set(letters)) : [];
  }
  function isChoiceType(question) { return ['single', 'multiple', 'truefalse'].includes(question.type); }
  function canonicalAnswerDisplay(question) {
    if (isChoiceType(question)) {
      const labels = correctLabels(question);
      if (labels.length) return labels.map((label) => `${label}. ${choiceText(question, label)}`.trim()).join('；');
    }
    return question.answer;
  }
  function choiceText(question, label) {
    const option = effectiveOptions(question).find((item) => item.label === label);
    return option ? option.text : '';
  }
  function normalizeFill(value) {
    return matchNormalize(value).replace(/[\s，。．,.;；:：、]/g, '');
  }
  function evaluateAccuracy(question, choice, answerText, selfRating) {
    if (question.type === 'solution') {
      if (!selfRating) return { status: 'pending', label: '待自评', value: 0, mode: 'self' };
      if (selfRating === 'full') return { status: 'correct', label: '完全正确', value: 100, mode: 'self' };
      if (selfRating === 'partial') return { status: 'partial', label: '部分正确', value: 60, mode: 'self' };
      return { status: 'wrong', label: '还没做对', value: 0, mode: 'self' };
    }
    if (isChoiceType(question)) {
      const correct = correctLabels(question);
      const chosen = (choice || []).map((item) => String(item).toUpperCase());
      const correctSet = new Set(correct);
      const chosenSet = new Set(chosen);
      const exact = correct.length > 0 && chosen.length === correct.length && chosen.every((label) => correctSet.has(label));
      if (exact) return { status: 'correct', label: '正确', value: 100, mode: 'auto' };
      if (question.type === 'multiple') {
        const hit = chosen.filter((label) => correctSet.has(label)).length;
        if (hit > 0 && chosen.length < correct.length) return { status: 'partial', label: '漏选', value: 60, mode: 'auto' };
        if (hit > 0 && chosen.length > correct.length) return { status: 'partial', label: '有误选', value: 40, mode: 'auto' };
      }
      return { status: 'wrong', label: '未答对', value: 0, mode: 'auto' };
    }
    const submitted = normalizeFill(answerText);
    const accepted = Array.from(new Set([question.answer, ...(question.acceptableAnswers || [])].map(normalizeFill).filter(Boolean)));
    const exact = accepted.some((item) => submitted === item);
    const lenient = accepted.some((item) => item.length >= 2 && submitted.includes(item) && submitted.length <= item.length + 8);
    if (exact || lenient) return { status: 'correct', label: '正确', value: 100, mode: 'auto' };
    return { status: 'wrong', label: '未答对', value: 0, mode: 'auto' };
  }

  function evaluateSixQuality(six, mapping, question) {
    const texts = six.map((item) => String(item || '').trim());
    const avgLength = texts.reduce((sum, item) => sum + charCount(item), 0) / Math.max(1, texts.length);
    const lengthScore = clamp((avgLength - 4) / 20, 0, 1);
    const intents = new Set();
    mapping.forEach((item) => item.intents.forEach((intent) => intents.add(intent)));
    const focusLenses = ['concept', 'method', 'pitfall', 'check'];
    const coveredLenses = focusLenses.filter((lens) => intents.has(lens));
    const diversityScore = coveredLenses.length / focusLenses.length;
    const specificityScore = mapping.reduce((sum, item) => sum + clamp(item.score / 2.8, 0, 1), 0) / Math.max(1, mapping.length);
    const deepCount = texts.filter((item) => charCount(item) >= 10 && /为什么|为何|如何|怎么|如果|若|是否|能否|依据|凭什么|会怎样|一定|哪一步|怎样|为什么不能/.test(item)).length;
    const depthScore = clamp(deepCount / 2, 0, 1);
    const score = round(100 * (0.25 * lengthScore + 0.25 * diversityScore + 0.30 * specificityScore + 0.20 * depthScore));
    const missingLenses = focusLenses.filter((lens) => !intents.has(lens));
    return {
      score,
      avgLength: Math.round(avgLength * 10) / 10,
      diversityCount: coveredLenses.length,
      deepCount,
      dimensions: {
        length: round(lengthScore * 100),
        diversity: round(diversityScore * 100),
        specificity: round(specificityScore * 100),
        depth: round(depthScore * 100)
      },
      coveredLenses,
      missingLenses,
      missingLensLabels: missingLenses.map((lens) => ({ concept: '概念追问', method: '思路推演', pitfall: '易错预警', check: '检验迁移' }[lens]))
    };
  }

  function statusForUnit(unitId, questionCovered, answerCovered) {
    const byQuestion = questionCovered.has(unitId);
    const byAnswer = answerCovered.has(unitId);
    if (byQuestion && byAnswer) return { covered: true, byQuestion: true, byAnswer: true, label: '六问与作答都触及' };
    if (byQuestion) return { covered: true, byQuestion: true, byAnswer: false, label: '在六问中触及' };
    if (byAnswer) return { covered: true, byQuestion: false, byAnswer: true, label: '在作答中体现' };
    return { covered: false, byQuestion: false, byAnswer: false, label: '尚未触及' };
  }

  function masteryLabelFor(score) {
    if (score == null) return '待自评';
    if (score >= 85) return '已掌握';
    if (score >= 70) return '基本掌握';
    if (score >= 50) return '正在形成';
    return '待补强';
  }
  function reportMasteryLabel(score) {
    if (score >= 85) return '掌握扎实';
    if (score >= 70) return '基本掌握';
    if (score >= 50) return '正在形成';
    return '优先补强';
  }

  function buildAdvice(question, data) {
    const advice = [];
    const { accuracy, uncoveredKnowledge, uncoveredApproach, intents, sixQuality, coveredKnowledge, coveredApproach } = data;
    if (accuracy.status === 'wrong' || accuracy.status === 'partial') {
      const firstStep = uncoveredApproach[0] || coveredApproach[0];
      if (firstStep) advice.push(`对照解析，把「${firstStep.title}」重讲一遍：${firstStep.detail} 然后遮住解析，只写出这一步的开头。`);
      else advice.push('遮住解析重做这一题，先写出第一步的依据，再继续往下推。');
    }
    if (uncoveredKnowledge.length) {
      const kp = uncoveredKnowledge[0];
      advice.push(`回看「${kp.name}」：${kp.summary} 用一句话回答：它在这道题里管哪一步？`);
    }
    if (uncoveredApproach.length) {
      const step = uncoveredApproach[0];
      advice.push(`补上「${step.title}」这一步：${step.detail} 试着不看解析，把它复述出来。`);
    }
    if (!intents.has('check')) advice.push('在六问里加一道检验题：把答案代回去成立吗？如果改一个条件，结论会怎样？');
    if (!intents.has('pitfall')) advice.push('再留一个问题给易错点：等号能不能取到？定义域、端点或符号有没有变化？');
    if (!intents.has('concept') && question.knowledgePoints.length) advice.push('把题目里的符号和一个概念联系起来问：它考的是哪个定义、定理或公式？');
    if (sixQuality.score < 58) advice.push('把问题写得更具体：带上题目中的条件、符号或卡住的那一步，而不只是问「怎么做」。');
    if (sixQuality.deepCount === 0) advice.push('试着给一个问题加上「为什么」「如果……会怎样」或「我一定漏了什么」，让疑问往深处走一步。');
    if (!advice.length) advice.push('你的六问已经覆盖了概念、思路和检验。下一次可以试着猜一猜命题人改了哪个条件，再验证你的判断。');
    return Array.from(new Set(advice)).slice(0, 4);
  }

  function deepCopy(value) { return JSON.parse(JSON.stringify(value)); }

  function computeAssessment(question, payload) {
    const six = (payload.six || []).map((item) => String(item || '').trim());
    while (six.length < 6) six.push('');
    const choice = payload.choice || [];
    const answerText = String(payload.answer || '');
    const note = String(payload.note || '');
    const selfRating = payload.selfRating || null;
    const matched = matchSixQuestions(question, six);
    const answerCovered = scoreAnswerEvidence(question, answerText, note, matched.units);
    const questionCovered = matched.questionCovered;
    const knowledge = question.knowledgePoints.map((kp, index) => {
      const unitId = `kp${index}`;
      const status = statusForUnit(unitId, questionCovered, answerCovered);
      return { name: kp.name, summary: kp.summary, ...status, hits: questionCovered.get(unitId)?.hits || [] };
    });
    const approach = question.approach.map((step, index) => {
      const unitId = `step${index}`;
      const status = statusForUnit(unitId, questionCovered, answerCovered);
      return { title: step.title, detail: step.detail, ...status, hits: questionCovered.get(unitId)?.hits || [] };
    });
    const pitfalls = question.pitfalls.map((pitfall, index) => {
      const unitId = `pit${index}`;
      const status = statusForUnit(unitId, questionCovered, answerCovered);
      return { title: pitfall.title, ...status };
    });
    const checkStatus = statusForUnit('check', questionCovered, answerCovered);
    const checkHit = questionCovered.has('check') || answerCovered.has('check');
    const intents = new Set();
    matched.mapping.forEach((item) => item.intents.forEach((intent) => intents.add(intent)));

    const kpCovered = knowledge.filter((item) => item.covered).length;
    const stepCovered = approach.filter((item) => item.covered).length;
    const pitfallCovered = pitfalls.filter((item) => item.covered).length;
    const kpCoverage = kpCovered / Math.max(1, knowledge.length);
    const approachCoverage = stepCovered / Math.max(1, approach.length);
    const pitfallCoverage = pitfallCovered / Math.max(1, pitfalls.length);

    const sixQuality = evaluateSixQuality(six, matched.mapping, question);
    const accuracy = evaluateAccuracy(question, choice, answerText, selfRating);

    const conceptScore = round(100 * Math.min(1, kpCoverage * 0.85 + (intents.has('concept') ? 0.15 : 0)));
    const approachScore = round(100 * Math.min(1, approachCoverage * 0.85 + ((intents.has('method') || intents.has('condition')) ? 0.15 : 0)));
    // Asking “where could I go wrong?” or “how do I check?” is a useful
    // intention, but a short generic question should not earn a perfect
    // awareness signal. Scale these two by the specificity of the six questions.
    const awarenessFactor = 0.25 + 0.75 * (sixQuality.score / 100);
    const pitfallScore = round(100 * Math.min(1, pitfallCoverage * 0.70 + (intents.has('pitfall') ? 0.30 : 0)) * awarenessFactor);
    const checkScore = round(100 * Math.min(1, (checkHit ? 0.65 : 0) + (intents.has('check') ? 0.35 : 0)) * awarenessFactor);
    const accuracyScore = accuracy.value;
    const mastery = accuracy.status === 'pending' ? null
      : round(conceptScore * 0.30 + approachScore * 0.30 + accuracyScore * 0.25 + sixQuality.score * 0.15);
    const masteryLabel = masteryLabelFor(mastery);
    const uncoveredKnowledge = knowledge.filter((item) => !item.covered).map((item, index) => question.knowledgePoints[knowledge.indexOf(item)]);
    const uncoveredApproach = approach.filter((item) => !item.covered).map((item, index) => question.approach[approach.indexOf(item)]);
    const coveredKnowledge = knowledge.filter((item) => item.covered).map((item) => question.knowledgePoints[knowledge.indexOf(item)]);
    const coveredApproach = approach.filter((item) => item.covered).map((item) => question.approach[approach.indexOf(item)]);

    const advice = buildAdvice(question, {
      accuracy, uncoveredKnowledge, uncoveredApproach, intents, sixQuality, coveredKnowledge, coveredApproach
    });

    const mapping = matched.mapping.map((item) => ({
      ...item,
      targetLabel: item.targetLabel,
      targetText: item.targetText
    }));

    return {
      version: 1,
      mapping,
      knowledge,
      approach,
      pitfalls,
      check: checkStatus,
      coverage: {
        knowledge: Math.round(kpCoverage * 100),
        approach: Math.round(approachCoverage * 100),
        pitfalls: Math.round(pitfallCoverage * 100),
        kpCovered, kpTotal: knowledge.length,
        stepCovered, stepTotal: approach.length,
        pitfallCovered, pitfallTotal: pitfalls.length,
        checkHit
      },
      sixQuality,
      intents: Array.from(intents),
      accuracy,
      scores: {
        concept: conceptScore,
        approach: approachScore,
        pitfall: pitfallScore,
        check: checkScore,
        sixQuality: sixQuality.score,
        accuracy: accuracyScore,
        mastery
      },
      masteryLabel,
      advice,
      uncoveredKnowledge: uncoveredKnowledge.map((kp) => ({ name: kp.name, summary: kp.summary })),
      uncoveredApproach: uncoveredApproach.map((step) => ({ title: step.title, detail: step.detail })),
      computedAt: nowIso()
    };
  }

  /* ───────────────────────────── State & storage ───────────────────────────── */

  function freshState() {
    const state = {
      version: 1,
      examId: exam.id,
      screen: 'cover',
      currentIndex: 0,
      startedAt: null,
      completedAt: null,
      stages: {},
      drafts: {},
      attempts: {},
      ai: { feedback: {}, report: null },
      settings: { platformUrl: runtime.platformUrl || '' },
      updatedAt: null
    };
    questions.forEach((question) => {
      state.drafts[question.id] = { six: ['', '', '', '', '', ''], answer: '', note: '', choice: [] };
    });
    return state;
  }

  function ensureDraftShape(draft) {
    const base = draft && typeof draft === 'object' ? draft : {};
    const six = Array.isArray(base.six) ? base.six.slice(0, 6).map((item) => String(item || '')) : [];
    while (six.length < 6) six.push('');
    return {
      six,
      answer: typeof base.answer === 'string' ? base.answer : '',
      note: typeof base.note === 'string' ? base.note : '',
      choice: Array.isArray(base.choice) ? base.choice.map(String) : []
    };
  }

  function shapeState(raw) {
    if (!raw || raw.examId !== exam.id) return freshState();
    const base = freshState();
    const shaped = Object.assign(base, raw);
    shaped.settings = Object.assign({ platformUrl: runtime.platformUrl || '' }, raw.settings || {});
    shaped.ai = Object.assign({ feedback: {}, report: null }, raw.ai || {});
    shaped.ai.feedback = shaped.ai.feedback && typeof shaped.ai.feedback === 'object' ? shaped.ai.feedback : {};
    shaped.stages = shaped.stages && typeof shaped.stages === 'object' ? shaped.stages : {};
    shaped.drafts = shaped.drafts && typeof shaped.drafts === 'object' ? shaped.drafts : {};
    shaped.attempts = shaped.attempts && typeof shaped.attempts === 'object' ? shaped.attempts : {};
    shaped.currentIndex = clamp(Number(shaped.currentIndex) || 0, 0, Math.max(0, questions.length - 1));
    if (!['cover', 'practice', 'report'].includes(shaped.screen)) shaped.screen = 'cover';
    questions.forEach((question) => {
      shaped.drafts[question.id] = ensureDraftShape(shaped.drafts[question.id]);
      const attempt = shaped.attempts[question.id];
      if (attempt && !attempt.assessment) shaped.attempts[question.id] = null;
    });
    Object.keys(shaped.attempts).forEach((key) => { if (!shaped.attempts[key]) delete shaped.attempts[key]; });
    if (shaped.screen === 'report' && !allCompleteIn(shaped)) shaped.screen = 'practice';
    return shaped;
  }

  let storageAvailable = true;
  try {
    localStorage.setItem('__wenjing_probe__', '1');
    localStorage.removeItem('__wenjing_probe__');
  } catch {
    storageAvailable = false;
  }

  function loadState() {
    if (!storageAvailable) return freshState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return freshState();
      return shapeState(JSON.parse(raw));
    } catch {
      return freshState();
    }
  }

  function allCompleteIn(source) {
    return questions.every((question) => {
      const attempt = source.attempts[question.id];
      if (!attempt) return false;
      return question.type === 'solution' ? Boolean(attempt.selfRating) : true;
    });
  }
  function allComplete() { return allCompleteIn(state); }
  function allSubmitted() { return questions.every((question) => Boolean(state.attempts[question.id])); }
  function isAttemptComplete(question, attempt = state.attempts[question.id]) {
    if (!attempt) return false;
    return question.type === 'solution' ? Boolean(attempt.selfRating) : true;
  }
  function completedCount() { return questions.filter((question) => isAttemptComplete(question)).length; }
  function firstIncompleteIndex() { return questions.findIndex((question) => !isAttemptComplete(question)); }
  function stageFor(question) {
    if (state.attempts[question.id]) return 'result';
    return state.stages[question.id] === 'answer' ? 'answer' : 'write';
  }

  function persist(options = {}) {
    state.updatedAt = nowIso();
    if (storageAvailable) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        storageAvailable = false;
        const warning = document.getElementById('storageWarning');
        if (warning) warning.hidden = false;
      }
    }
    updateSaveStatus();
    if (!storageAvailable && !options.silent) {
      const warning = document.getElementById('storageWarning');
      if (warning) warning.hidden = false;
    }
  }
  function updateSaveStatus() {
    const el = document.getElementById('saveStatus');
    if (!el) return;
    if (!storageAvailable) {
      el.textContent = '未保存 · 请导出记录';
      el.classList.add('is-warn');
      return;
    }
    el.classList.remove('is-warn');
    if (state.updatedAt) el.textContent = `已自动保存 ${pad2(new Date(state.updatedAt).getHours())}:${pad2(new Date(state.updatedAt).getMinutes())}`;
    else el.textContent = '进度仅在本机';
  }

  function showToast(message, options = {}) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.classList.remove('is-visible'); toastTimer = null; }, options.duration || 3600);
  }

  /* ───────────────────────────── Rendering helpers ───────────────────────────── */

  function render(options = {}) {
    const previousScroll = window.scrollY;
    renderTopbar();
    document.title = state.screen === 'report'
      ? `整卷学习报告 · ${exam.title}`
      : state.screen === 'cover'
        ? `${exam.title} · 问径离线练习册`
        : `第 ${questions[state.currentIndex]?.number || 1} 题 · ${exam.title}`;

    if (state.screen === 'report') main.innerHTML = reportHTML();
    else if (state.screen === 'practice') main.innerHTML = practiceHTML();
    else main.innerHTML = coverHTML();

    bindMainEvents();
    autoGrowAll();
    if (typeof options.afterRender === 'function') options.afterRender();
    const shouldKeep = Boolean(options.keepScroll);
    window.requestAnimationFrame(() => {
      if (shouldKeep) window.scrollTo(0, previousScroll);
      else if (options.scrollTop !== false) window.scrollTo(0, 0);
    });
  }

  function renderTopbar() {
    const mid = document.getElementById('topbarMid');
    const reportButton = document.getElementById('reportNavButton');
    if (state.screen === 'cover') mid.innerHTML = '<span class="wj-topbar-kicker">OFFLINE WORKBOOK</span>';
    else if (state.screen === 'report') mid.innerHTML = '<span class="wj-topbar-position">整卷学习报告</span>';
    else {
      const question = questions[state.currentIndex];
      mid.innerHTML = `<span class="wj-topbar-position">第 <strong>${question.number}</strong> <span>/ ${questions.length}</span> 题</span>`;
    }
    reportButton.classList.toggle('is-active', state.screen === 'report');
    reportButton.setAttribute('aria-disabled', String(!allComplete()));
    const warning = document.getElementById('storageWarning');
    if (warning) warning.hidden = storageAvailable;
    updateSaveStatus();
  }

  function methodStripHTML() {
    const steps = [
      ['01', '六问', '先写下六个真正卡住你的问题'],
      ['02', '作答', '收起问题，独立写出你能做到的'],
      ['03', '对照', '六条疑问逐一对应答案与解析'],
      ['04', '复盘', '把学习信号变成下一步行动']
    ];
    return `<ol class="wj-method-strip" aria-label="六问学习法四步">${steps.map((step) => `
      <li class="wj-method-step">
        <span class="wj-method-no">${step[0]}</span>
        <div><strong>${step[1]}</strong><p>${step[2]}</p></div>
      </li>`).join('')}</ol>`;
  }

  function coverHTML() {
    const n = questions.length;
    const done = completedCount();
    const allDone = allComplete();
    const started = Boolean(state.startedAt) || done > 0 || allSubmitted();
    const nextIndex = firstIncompleteIndex() < 0 ? 0 : firstIncompleteIndex();
    const nextQuestion = questions[nextIndex];
    const primaryLabel = allDone ? '查看整卷学习报告' : started ? `继续 · 第 ${nextQuestion.number} 题` : '翻开练习册，先写六问';
    const progressPercent = n ? Math.round(done / n * 100) : 0;
    const progressPanel = started && !allDone ? `
      <div class="wj-cover-resume">
        <div class="wj-cover-resume-copy"><span>上次的进度</span><strong>${done} <small>/ ${n}</small></strong></div>
        <div class="wj-cover-resume-track" aria-hidden="true"><i style="width:${progressPercent}%"></i></div>
        <span class="wj-cover-resume-note">从第 ${nextQuestion.number} 题继续，记录都还在。</span>
      </div>` : '';

    return `
      <section class="wj-cover">
        <div class="wj-cover-topline">
          <span class="wj-cover-kicker"><i></i> OFFLINE WORKBOOK</span>
          <span class="wj-cover-topline-meta">${escapeHtml(exam.subject)} · ${escapeHtml(exam.grade)}</span>
        </div>
        <div class="wj-cover-hero">
          <div class="wj-cover-copy">
            <p class="wj-cover-preface">${greetingTime()}。先别急着找答案。</p>
            <h1>${escapeHtml(exam.title)}</h1>
            <p class="wj-cover-desc">${escapeHtml(exam.description || '把一张试卷，变成一条看得见的学习路径。')}</p>
            <div class="wj-cover-meta" aria-label="试卷信息">
              <span><b>${n}</b> 道题</span>
              <span><b>${exam.durationMinutes}</b> 分钟</span>
              <span><b>${exam.totalPoints}</b> 分</span>
              <span><b>${exam.questions.reduce((sum, q) => sum + new Set(q.knowledgePoints.map((kp) => kp.name)).size, 0)}</b> 个知识锚点</span>
            </div>
            <div class="wj-cover-actions">
              <button class="wj-btn wj-btn-primary wj-btn-large" id="coverPrimaryButton" type="button">${primaryLabel} <span aria-hidden="true">→</span></button>
              <span class="wj-cover-save-note">无需登录 · 无需网络 · 进度只留在这台设备</span>
            </div>
            ${progressPanel}
          </div>
          <div class="wj-cover-stamp" aria-hidden="true">
            <span class="wj-stamp-top">先问 · 再解</span>
            <span class="wj-stamp-main">六问</span>
            <span class="wj-stamp-line"></span>
            <span class="wj-stamp-bottom">SIX QUESTIONS<br>ONE CLEARER STEP</span>
          </div>
        </div>
        ${methodStripHTML()}
        <div class="wj-cover-bottom">
          <blockquote class="wj-cover-quote">
            <span class="wj-quote-mark" aria-hidden="true">“</span>
            <p>把“我不确定”的地方，写成六个问题。<br>它们会留下来，</p>
            <p class="wj-cover-quote-strong">答案与解析，会逐条回应它们。</p>
          </blockquote>
          <div class="wj-cover-notes">
            <span class="wj-overline">WHAT YOU'LL LEAVE WITH</span>
            <ul>
              <li><i>01</i><span>一张由你的疑问长出来的解析地图</span></li>
              <li><i>02</i><span>单题知识 · 思路评估与下一步建议</span></li>
              <li><i>03</i><span>整卷学习诊断与复习安排</span></li>
            </ul>
            <p class="wj-cover-fineprint">这是一份离线练习册。题目、答案、解析与评估规则都在这个 HTML 文件里；你的六问与作答也只保存在当前浏览器。</p>
          </div>
        </div>
        <footer class="wj-cover-foot">
          <span>问径 WENJING</span>
          <span>先问，再解。一次只做一道题。</span>
          <span>离线练习册 · 01</span>
        </footer>
      </section>`;
  }

  function progressHTML() {
    const current = state.currentIndex;
    const next = firstIncompleteIndex();
    const done = completedCount();
    const items = questions.map((question, index) => {
      const attempt = state.attempts[question.id];
      const complete = isAttemptComplete(question, attempt);
      const isCurrent = index === current;
      const canGo = complete || index === next || index === current;
      const classes = ['wj-dot'];
      if (complete) classes.push('is-complete');
      if (isCurrent) classes.push('is-current');
      if (attempt && !complete) classes.push('is-progress');
      if (index === next && !isCurrent) classes.push('is-next');
      const label = `第 ${question.number} 题，${complete ? '已完成' : isCurrent ? '当前题' : '未完成'}`;
      const content = complete ? '<span aria-hidden="true">✓</span>' : `<span aria-hidden="true">${pad2(question.number)}</span>`;
      return `<li><button class="${classes.join(' ')}" type="button" data-go-index="${index}" aria-label="${escapeHtml(label)}" aria-current="${isCurrent ? 'step' : 'false'}" ${canGo ? '' : 'disabled'}>${content}</button></li>`;
    }).join('');

    return `
      <nav class="wj-progress" aria-label="题目进度">
        <div class="wj-progress-copy">
          <span class="wj-overline">YOUR PROGRESS</span>
          <strong>${done}<small> / ${questions.length}</small></strong>
          <span class="wj-progress-label">题已完成</span>
        </div>
        <ol class="wj-progress-dots">${items}</ol>
        <span class="wj-progress-hint">${next < 0 ? '整卷已完成，可以查看学习报告' : '按顺序完成，也可以点回已答完的题'}</span>
      </nav>`;
  }

  function practiceHTML() {
    const question = questions[state.currentIndex];
    const stage = stageFor(question);
    let panel = '';
    if (stage === 'write') panel = sixPanelHTML(question);
    else if (stage === 'answer') panel = answerPanelHTML(question);
    else panel = resultHTML(question);
    return `
      <div class="wj-practice">
        ${progressHTML()}
        ${questionArticleHTML(question, stage)}
        <section class="wj-step-panel" id="stepPanel" aria-label="本题操作区">${panel}</section>
        <div class="wj-practice-foot">
          <button class="wj-textbtn wj-textbtn-muted" type="button" id="coverLinkButton">回到卷首</button>
          <span>先问，再解。你的每一个问题，都算数。</span>
        </div>
      </div>`;
  }

  function questionArticleHTML(question, stage) {
    const options = effectiveOptions(question);
    const draft = state.drafts[question.id] || ensureDraftShape();
    const attempt = state.attempts[question.id];
    const chosen = new Set(stage === 'result' && attempt ? (attempt.choice || []) : (draft.choice || []));
    const correct = new Set(stage === 'result' ? correctLabels(question) : []);
    const isChoice = isChoiceType(question);
    let optionsHTML = '';
    if (options.length) {
      optionsHTML = `<div class="wj-options" ${isChoice ? 'role="group" aria-label="题目选项"' : ''}>${options.map((option) => {
        const label = String(option.label || '').toUpperCase();
        const isChosen = chosen.has(label);
        const isCorrect = correct.has(label);
        if (stage === 'answer' && isChoice) {
          return `<button class="wj-option wj-option-button${isChosen ? ' is-draft-selected' : ''}" type="button" data-choice="${escapeHtml(label)}" aria-pressed="${isChosen}">
            <span class="wj-option-label">${escapeHtml(label)}</span>
            <span class="wj-option-text">${escapeHtml(option.text)}</span>
          </button>`;
        }
        const classes = ['wj-option'];
        if (stage === 'result') {
          if (isCorrect) classes.push('is-correct');
          if (isChosen) classes.push('is-selected');
          if (isChosen && !isCorrect) classes.push('is-wrong');
        } else if (isChosen) classes.push('is-draft-selected');
        let badges = '';
        if (stage === 'result') {
          if (isChosen) badges += '<span class="wj-option-badge">你的选择</span>';
          if (isCorrect) badges += '<span class="wj-option-badge is-answer-badge">正确答案</span>';
        }
        return `<div class="${classes.join(' ')}">
          <span class="wj-option-label">${escapeHtml(label)}</span>
          <span class="wj-option-text">${escapeHtml(option.text)}</span>
          ${badges ? `<span class="wj-option-badges">${badges}</span>` : ''}
        </div>`;
      }).join('')}</div>`;
    }
    return `
      <article class="wj-question-card" id="questionCard">
        <header class="wj-question-head">
          <div class="wj-question-head-left">
            <span class="wj-q-number">Q${pad2(question.number)}</span>
            <span class="wj-pill">${TYPE_LABEL[question.type] || '题目'}</span>
            <span class="wj-pill wj-pill-ghost">${escapeHtml(question.difficulty || '中档')}</span>
          </div>
          <span class="wj-question-points">${question.points} 分 <i></i> 建议 ${question.estimatedMinutes} 分钟</span>
        </header>
        <div class="wj-stem">${escapeHtml(question.stem)}</div>
        ${optionsHTML}
        ${stage === 'answer' && isChoice ? `<p class="wj-choice-hint">${question.type === 'multiple' ? '多选题：选出所有正确选项，再提交作答。' : '点选一个选项，再提交作答。'}</p>` : ''}
        ${stage === 'result' && options.length ? '<p class="wj-choice-hint">已标出你的选择与正确答案。</p>' : ''}
      </article>`;
  }

  function sixPanelHTML(question) {
    const draft = state.drafts[question.id];
    const values = draft.six;
    const valid = validateSix(values);
    const filledCount = values.filter((item) => charCount(item) >= 4).length;
    const cards = PROMPTS.map((prompt, index) => {
      const value = values[index] || '';
      return `<div class="wj-ask-card${charCount(value) >= 4 ? ' is-filled' : ''}" data-six-card="${index}">
        <div class="wj-ask-card-head">
          <span class="wj-ask-no">${pad2(index + 1)}</span>
          <div class="wj-ask-prompt"><strong>${prompt.label}</strong><span>${prompt.hint}</span></div>
          <span class="wj-ask-tick" aria-hidden="true">✓</span>
        </div>
        <textarea id="sixField${index}" data-six-index="${index}" rows="3" maxlength="500" spellcheck="false" placeholder="${escapeHtml(prompt.placeholder)}" aria-label="第 ${index + 1} 个问题，${prompt.label}：${prompt.hint}">${escapeHtml(value)}</textarea>
        <div class="wj-ask-card-foot"><span>写你真正不确定的</span><span data-six-count="${index}">${charCount(value)} 字</span></div>
      </div>`;
    }).join('');

    return `
      <div class="wj-panel-overline"><span>STEP 01</span><i></i><span>SIX QUESTIONS FIRST</span></div>
      <div class="wj-panel-title-row">
        <div>
          <h2 class="wj-panel-title">先别解。<br><em>写下你的六个问题。</em></h2>
          <p class="wj-panel-lead">不用猜答案。把卡住你的地方写具体——这六个问题会留下来，在你提交作答后，逐条对应到答案与解析。</p>
        </div>
        <div class="wj-six-counter" aria-hidden="true"><span>${filledCount}</span><small>/ 6</small></div>
      </div>
      <div class="wj-ask-grid">${cards}</div>
      <div class="wj-six-foot">
        <span class="wj-six-progress" id="sixProgressText">${filledCount === 6 ? '六个问题已写齐。' : `已写下 ${filledCount} / 6 个问题。`}</span>
        <span>每个至少 4 个字 · 六个问题不要重复</span>
      </div>
      <p class="wj-form-error" id="sixError" role="alert" hidden></p>
      <div class="wj-panel-actions">
        <button class="wj-btn wj-btn-primary${valid.ok ? ' is-ready' : ''}" id="sixContinueButton" type="button">收好六问，开始作答 <span aria-hidden="true">→</span></button>
      </div>
      <p class="wj-panel-tip">六个角度只是脚手架，不是规定。写得越贴近题目里的符号、条件和你的真实卡点，后面的对应就越有用。</p>`;
  }

  function validateSix(values) {
    const list = Array.from({ length: 6 }, (_, index) => String(values[index] || '').trim());
    const shortIndexes = list.map((value, index) => ({ value, index })).filter((item) => charCount(item.value) < 4 || !/[\u3400-\u9fffA-Za-z0-9]/.test(item.value)).map((item) => item.index);
    if (shortIndexes.length) {
      return { ok: false, message: `还有 ${shortIndexes.length} 个问题没有写完整：第 ${shortIndexes.map((index) => index + 1).join('、')} 个问题每个至少写 4 个字。`, focus: shortIndexes[0] };
    }
    const seen = new Map();
    for (let index = 0; index < list.length; index += 1) {
      const key = flatten(list[index]);
      if (seen.has(key)) {
        return { ok: false, message: `第 ${seen.get(key) + 1} 个和第 ${index + 1} 个问题重复了。请写下真正不同的疑问点。`, focus: index };
      }
      seen.set(key, index);
    }
    return { ok: true };
  }

  function answerPanelHTML(question) {
    const draft = state.drafts[question.id];
    const isChoice = isChoiceType(question);
    const answerField = isChoice
      ? `<p class="wj-answer-choice-note">${question.type === 'multiple' ? '多选题：在上方选出所有正确选项。' : '在上方点选一个选项。'}选好后，可以在这里留下思路草稿。</p>`
      : `<label class="wj-answer-label" for="answerInput">你的答案 <span>先独立作答，提交后才能看到答案</span></label>
         <textarea id="answerInput" class="wj-answer-input" rows="${question.type === 'solution' ? 10 : 2}" maxlength="4000" spellcheck="false" placeholder="${question.type === 'solution' ? '写下你的解答过程，哪怕只写到你能想到的那一步。' : '写下你的最终答案。'}" aria-label="你的答案">${escapeHtml(draft.answer || '')}</textarea>`;
    return `
      <div class="wj-panel-overline"><span>STEP 02</span><i></i><span>ANSWER ON YOUR OWN</span></div>
      <h2 class="wj-panel-title">收起六问，<br><em>现在独立作答。</em></h2>
      <p class="wj-panel-lead">六个问题已经收好。不要看解析，先写出你能做到的部分——哪怕只写出第一步。</p>
      <details class="wj-recap">
        <summary><span>查看我写下的六个问题</span><small>已保留 · 6 个</small></summary>
        <ol>${state.drafts[question.id].six.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ol>
      </details>
      <div class="wj-answer-block">
        ${answerField}
        <label class="wj-answer-label" for="answerNote">${isChoice ? '思路草稿 / 判断理由' : '补充说明 / 关键步骤'} <span>选填</span></label>
        <textarea id="answerNote" class="wj-answer-note" rows="3" maxlength="2000" spellcheck="false" placeholder="写下你排除其他选项、或走到这一步的理由。">${escapeHtml(draft.note || '')}</textarea>
      </div>
      <p class="wj-form-error" id="answerError" role="alert" hidden></p>
      <div class="wj-panel-actions wj-panel-actions-split">
        <button class="wj-btn wj-btn-quiet" id="backToSixButton" type="button"><span aria-hidden="true">←</span> 返回修改六问</button>
        <button class="wj-btn wj-btn-primary" id="submitAnswerButton" type="button">提交作答，打开解析 <span aria-hidden="true">→</span></button>
      </div>
      <p class="wj-panel-tip">提交后，你的六问会和答案、解析一一对应；未对应上的地方也会明确标出来。</p>`;
  }

  /* ─────────────────────────────── Result view ─────────────────────────────── */

  function ringHTML(score, label, sublabel = '', size = '') {
    const value = typeof score === 'number' && Number.isFinite(score) ? clamp(round(score), 0, 100) : null;
    const radius = 54;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference * (1 - (value == null ? 0 : value / 100));
    const accessible = value == null ? `${label}：待完成` : `${label}：${value}，${sublabel || ''}`;
    return `<div class="wj-ring ${size ? 'wj-ring-' + size : ''}${value == null ? ' is-empty' : ''}" role="img" aria-label="${escapeHtml(accessible)}">
      <svg viewBox="0 0 128 128" aria-hidden="true">
        <circle class="wj-ring-track" cx="64" cy="64" r="${radius}"></circle>
        <circle class="wj-ring-value" cx="64" cy="64" r="${radius}" stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" transform="rotate(-90 64 64)"></circle>
      </svg>
      <div class="wj-ring-center"><strong>${value == null ? '—' : value}</strong><span>${escapeHtml(label)}</span>${sublabel ? `<small>${escapeHtml(sublabel)}</small>` : ''}</div>
    </div>`;
  }

  function strengthLabel(strength) {
    if (strength === 'strong') return '直接对应';
    if (strength === 'medium') return '相关线索';
    return '弱相关';
  }

  function userAnswerSummary(question, attempt) {
    if (isChoiceType(question)) {
      const labels = attempt.choice || [];
      const text = labels.map((label) => `${label} · ${choiceText(question, label)}`).join('　');
      return { main: text || '未选择', note: attempt.note || '' };
    }
    return { main: attempt.answer || '未作答', note: attempt.note || '' };
  }

  function mappingCardsHTML(question, assessment) {
    return assessment.mapping.map((item, index) => {
      const targetClasses = `wj-map-target wj-target-${item.targetKind}`;
      const strengthClass = `is-${item.strength}`;
      const hits = item.matchedKeywords && item.matchedKeywords.length
        ? `<div class="wj-map-hits"><span>命中</span>${item.matchedKeywords.map((keyword) => `<em>${escapeHtml(keyword)}</em>`).join('')}</div>` : '';
      const related = item.related
        ? `<div class="wj-map-related">还关联：${escapeHtml(item.related.targetLabel)}</div>` : '';
      return `<li class="wj-map-card ${strengthClass}">
        <div class="wj-map-question">
          <span class="wj-map-index">${pad2(index + 1)}</span>
          <div class="wj-map-question-body">
            <span class="wj-map-intent">${escapeHtml(item.intentLabel)}</span>
            <p>${escapeHtml(item.text)}</p>
          </div>
        </div>
        <div class="wj-map-connector" aria-hidden="true"><span></span><i>↓</i><span></span></div>
        <div class="${targetClasses}">
          <div class="wj-map-target-head">
            <span class="wj-target-type">${item.targetKind === 'knowledge' ? '知识点' : item.targetKind === 'approach' ? '解析思路' : item.targetKind === 'pitfall' ? '易错提醒' : item.targetKind === 'check' ? '检验' : '标准答案'}</span>
            <strong>${escapeHtml(item.targetLabel.replace(/^(知识点|思路 \d+|易错点|检验|标准答案) ·? ?/, ''))}</strong>
            <span class="wj-map-strength">${strengthLabel(item.strength)}</span>
          </div>
          ${item.fallback ? '<p class="wj-map-weak-note">没有找到强对应的解析段落，下面按你的提问方向推荐最接近的一段。</p>' : ''}
          <p class="wj-map-target-text">${escapeHtml(item.targetText)}</p>
          ${hits}${related}
        </div>
      </li>`;
    }).join('');
  }

  function coverageListHTML(title, items, kind) {
    const covered = items.filter((item) => item.covered).length;
    return `<div class="wj-coverage-col">
      <div class="wj-coverage-head"><h4>${title}</h4><span>${covered} / ${items.length}</span></div>
      <ul class="wj-coverage-list">
        ${items.map((item) => `<li class="${item.covered ? 'is-covered' : ''}">
          <span class="wj-coverage-dot" aria-hidden="true"></span>
          <div><strong>${escapeHtml(kind === 'knowledge' ? item.name : item.title)}</strong><small>${escapeHtml(item.label || (item.covered ? item.byQuestion ? '六问中触及' : '作答中体现' : '尚未触及'))}</small></div>
        </li>`).join('')}
      </ul>
    </div>`;
  }

  function resultHTML(question) {
    const attempt = state.attempts[question.id];
    const assessment = attempt.assessment;
    const accuracy = assessment.accuracy;
    const mastery = assessment.scores.mastery;
    const userAnswer = userAnswerSummary(question, attempt);
    const nextInfo = nextActionFor(question);
    const pending = accuracy.status === 'pending';
    const accuracyClass = accuracy.status === 'correct' ? 'is-correct' : accuracy.status === 'partial' ? 'is-partial' : accuracy.status === 'pending' ? 'is-pending' : 'is-wrong';
    const isSelf = question.type === 'solution';

    return `
      <div class="wj-result" id="resultTop">
        <section class="wj-result-top">
          <div class="wj-result-intro">
            <div class="wj-panel-overline"><span>STEP 03</span><i></i><span>READ THE RESPONSE</span></div>
            <h2 class="wj-result-title">先问后解，<em>完成。</em></h2>
            <p class="wj-result-lead">你写下的六个问题没有消失。它们已经和这份答案、解析逐一对应。</p>
            <p class="wj-submit-meta">提交于 ${formatDateTime(attempt.submittedAt)}</p>
          </div>
          <div class="wj-result-score">
            ${ringHTML(mastery, '掌握度', mastery == null ? '待自评' : assessment.masteryLabel)}
            <div class="wj-result-verdict ${accuracyClass}">
              <span class="wj-verdict-dot"></span><strong>${escapeHtml(accuracy.label)}</strong>
              <small>${accuracy.mode === 'self' ? '对照答案后自评' : accuracy.mode === 'auto' ? '自动对照标准答案' : '完成下方自评后计算'}</small>
            </div>
          </div>
        </section>

        <section class="wj-answer-reveal" aria-labelledby="answerHeading">
          <div class="wj-section-heading">
            <div><span class="wj-overline">ANSWER &amp; EXPLANATION</span><h3 id="answerHeading">答案与解析</h3></div>
          </div>
          <div class="wj-answer-grid">
            <div class="wj-answer-box wj-answer-box-standard">
              <span class="wj-answer-caption">标准答案</span>
              <div class="wj-answer-text">${escapeHtml(canonicalAnswerDisplay(question))}</div>
            </div>
            <div class="wj-answer-box wj-answer-box-your ${accuracyClass}">
              <span class="wj-answer-caption">你的作答</span>
              <div class="wj-answer-text">${escapeHtml(userAnswer.main)}</div>
              ${userAnswer.note ? `<p class="wj-answer-note-text"><span>思路草稿</span>${escapeHtml(userAnswer.note)}</p>` : ''}
            </div>
          </div>
          <div class="wj-full-explanation">
            <span class="wj-explanation-label">完整解析</span>
            <p>${escapeHtml(question.explanation)}</p>
          </div>

          <div class="wj-analysis-grid">
            <div class="wj-analysis-card wj-steps-card">
              <div class="wj-small-heading"><span>思路骨架</span><small>照着步骤，复述一遍</small></div>
              <ol class="wj-steps">
                ${question.approach.map((step, index) => `<li><span class="wj-step-no">${pad2(index + 1)}</span><div><strong>${escapeHtml(step.title)}</strong><p>${escapeHtml(step.detail)}</p></div></li>`).join('')}
              </ol>
            </div>
            <div class="wj-analysis-side">
              <div class="wj-analysis-card">
                <div class="wj-small-heading"><span>知识锚点</span><small>${question.knowledgePoints.length} 个</small></div>
                <dl class="wj-kp-anchors">
                  ${question.knowledgePoints.map((kp) => `<div><dt>${escapeHtml(kp.name)}</dt><dd>${escapeHtml(kp.summary)}</dd></div>`).join('')}
                </dl>
              </div>
              <div class="wj-analysis-card wj-pitfall-card">
                <div class="wj-small-heading"><span>易错提醒</span><small>${question.pitfalls.length} 个</small></div>
                <ul class="wj-pitfalls">
                  ${question.pitfalls.map((pitfall) => `<li><strong>${escapeHtml(pitfall.title)}</strong><p>${escapeHtml(pitfall.detail)}</p></li>`).join('')}
                </ul>
              </div>
              <div class="wj-analysis-card wj-check-card">
                <div class="wj-small-heading"><span>回头检验</span><small>CHECK</small></div>
                <p>${escapeHtml(question.check)}</p>
              </div>
            </div>
          </div>
        </section>

        <section class="wj-mapping-section" aria-labelledby="mappingHeading">
          <div class="wj-section-heading">
            <div><span class="wj-overline">YOUR QUESTIONS, ANSWERED</span><h3 id="mappingHeading">你的六个问题，解析逐条回应</h3></div>
            <p class="wj-section-note">对应由本地关键词与词面重合度给出；弱相关的条目会被明确标出。它们是回看线索，不是教师批改。</p>
          </div>
          <ol class="wj-map-list">${mappingCardsHTML(question, assessment)}</ol>
        </section>

        <section class="wj-assessment" aria-labelledby="assessmentHeading">
          <div class="wj-section-heading">
            <div><span class="wj-overline">LEARNING SIGNALS</span><h3 id="assessmentHeading">这道题，你走到了哪里</h3></div>
            <p class="wj-section-note">评估来自你的六问与作答，不代表正式考试分数。</p>
          </div>
          <div class="wj-metric-grid">
            ${metricBarHTML('知识覆盖', assessment.coverage.knowledge, `${assessment.coverage.kpCovered} / ${assessment.coverage.kpTotal} 个知识点被触及`)}
            ${metricBarHTML('思路覆盖', assessment.coverage.approach, `${assessment.coverage.stepCovered} / ${assessment.coverage.stepTotal} 个思路步骤被触及`)}
            ${metricBarHTML('六问质量', assessment.sixQuality.score, `具体度、角度广度与深度`)}
            ${metricBarHTML('作答准确', pending ? null : accuracy.value, pending ? '完成自评后计算' : accuracy.label, accuracyClass)}
          </div>
          <div class="wj-coverage-grid">
            ${coverageListHTML('知识点', assessment.knowledge, 'knowledge')}
            ${coverageListHTML('思路步骤', assessment.approach, 'approach')}
          </div>
          <div class="wj-advice-box">
            <div class="wj-advice-head"><span class="wj-overline">NEXT STEP</span><h4>给你的下一步建议</h4></div>
            <ol>${assessment.advice.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ol>
          </div>
          ${isSelf ? selfRatingHTML(question, attempt) : ''}
          ${aiFeedbackHTML(question, attempt)}
        </section>

        <div class="wj-result-actions">
          <button class="wj-btn wj-btn-quiet" id="prevQuestionButton" type="button" ${state.currentIndex === 0 ? 'disabled' : ''}><span aria-hidden="true">←</span> 上一题</button>
          <button class="wj-btn wj-btn-primary" id="nextQuestionButton" type="button" ${nextInfo.disabled ? 'disabled' : ''}>${escapeHtml(nextInfo.label)} <span aria-hidden="true">→</span></button>
        </div>
      </div>`;
  }

  function metricBarHTML(label, value, note, cls = '') {
    const numeric = typeof value === 'number' && Number.isFinite(value);
    const width = numeric ? clamp(value, 0, 100) : 0;
    return `<div class="wj-metric ${cls}${numeric ? '' : ' is-empty'}">
      <div class="wj-metric-head"><span>${escapeHtml(label)}</span><strong>${numeric ? Math.round(width) + '<small>%</small>' : '—'}</strong></div>
      <div class="wj-metric-track" role="img" aria-label="${escapeHtml(label)}：${numeric ? Math.round(width) + '%' : '暂无'}"><i style="width:${width}%"></i></div>
      <p>${escapeHtml(note)}</p>
    </div>`;
  }

  function selfRatingHTML(question, attempt) {
    const current = attempt.selfRating;
    const options = [
      ['full', '完全正确', '关键步骤和结论都正确'],
      ['partial', '部分正确', '思路对了一部分，或步骤不完整'],
      ['wrong', '还没做对', '关键步骤或结论有误']
    ];
    return `<div class="wj-selfrate${current ? '' : ' is-pending'}" id="selfRateBox">
      <div class="wj-selfrate-copy">
        <span class="wj-overline">SELF CHECK</span>
        <h4>${current ? '你的自评' : '对照过后，给这次作答定个档'}</h4>
        <p>解答题由你对照标准答案自评。选好后，掌握度与整卷报告会同步更新；之后也可以回来调整。</p>
      </div>
      <div class="wj-rate-options" role="group" aria-label="作答自评">
        ${options.map(([value, label, description]) => `<button type="button" class="wj-rate-option${current === value ? ' is-selected' : ''}" data-self-rating="${value}" aria-pressed="${current === value}"><strong>${label}</strong><span>${description}</span></button>`).join('')}
      </div>
    </div>`;
  }

  function aiFeedbackHTML(question, attempt) {
    const busy = transient.aiBusyQ === question.id;
    const error = transient.aiErrorByQ[question.id] || '';
    const feedback = attempt.aiFeedback;
    return `<div class="wj-ai-box" id="aiBox">
      <div class="wj-ai-head">
        <div>
          <span class="wj-ai-label">AI 深化评估 <i>可选</i></span>
          <h4>让 AI 教练再读一遍你的六问</h4>
          <p>本地评估始终可用。这一步需要「问径」平台在线并已配置 API；平台不可用时，前面的评估不受影响。</p>
        </div>
        <button class="wj-btn wj-btn-secondary wj-btn-small" id="aiFeedbackButton" type="button" ${busy ? 'disabled' : ''}>${busy ? 'AI 正在读你的六问…' : feedback ? '重新生成 AI 精评' : '请 AI 精评这一题'} <span aria-hidden="true">→</span></button>
      </div>
      ${error ? `<p class="wj-ai-error" role="alert">${escapeHtml(error)}</p>` : ''}
      ${feedback ? `<div class="wj-ai-feedback">
        <p class="wj-ai-summary">${escapeHtml(feedback.summary)}</p>
        ${feedback.thinkingAssessment ? `<div class="wj-ai-block"><h5>解题思路</h5><p>${escapeHtml(feedback.thinkingAssessment)}</p></div>` : ''}
        ${(feedback.knowledgeAssessment || []).length ? `<div class="wj-ai-block"><h5>知识点情况</h5><ul class="wj-ai-kps">${feedback.knowledgeAssessment.map((item) => `<li><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.level)}</span><p>${escapeHtml(item.evidence)}</p></li>`).join('')}</ul></div>` : ''}
        <div class="wj-ai-columns">
          <div class="wj-ai-block"><h5>你做到的地方</h5><ul>${(feedback.strengths || []).map((item) => `<li>${escapeHtml(item)}</li>`).join('') || '<li>继续积累证据。</li>'}</ul></div>
          <div class="wj-ai-block"><h5>还可以补的地方</h5><ul>${(feedback.gaps || []).map((item) => `<li>${escapeHtml(item)}</li>`).join('') || '<li>回看上面的本地建议。</li>'}</ul></div>
        </div>
        ${(feedback.suggestions || []).length ? `<div class="wj-ai-block"><h5>下一次这样做</h5><ol>${feedback.suggestions.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ol></div>` : ''}
        ${feedback.encouragement ? `<p class="wj-ai-encouragement">${escapeHtml(feedback.encouragement)}</p>` : ''}
      </div>` : ''}
    </div>`;
  }

  function nextActionFor(question) {
    const attempt = state.attempts[question.id];
    if (!isAttemptComplete(question, attempt)) return { disabled: true, label: '先完成自评', action: 'none' };
    if (allComplete()) return { disabled: false, label: '查看整卷学习报告', action: 'report' };
    const next = firstIncompleteIndex();
    if (next >= 0) return { disabled: false, label: `继续 · 第 ${questions[next].number} 题`, action: 'next' };
    return { disabled: false, label: '查看整卷学习报告', action: 'report' };
  }

  /* ─────────────────────────────── Whole report ─────────────────────────────── */

  function average(values) {
    if (!values.length) return 0;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }

  function buildReport() {
    const rows = questions.map((question, index) => {
      const attempt = state.attempts[question.id];
      const assessment = attempt.assessment;
      return { index, question, attempt, assessment, accuracy: assessment.accuracy };
    });
    const totalWeight = questions.reduce((sum, question) => sum + (Number(question.points) || 1), 0) || 1;
    const overallMastery = round(rows.reduce((sum, row) => sum + (row.assessment.scores.mastery || 0) * (Number(row.question.points) || 1), 0) / totalWeight);
    const referenceScore = round(rows.reduce((sum, row) => sum + row.assessment.scores.accuracy * (Number(row.question.points) || 1), 0) / totalWeight);
    const sixQuality = round(average(rows.map((row) => row.assessment.sixQuality.score)));
    const avgLength = average(rows.map((row) => row.assessment.sixQuality.avgLength));
    const dims = [
      { key: 'concept', label: '概念知识', value: round(average(rows.map((row) => row.assessment.scores.concept))) },
      { key: 'approach', label: '思路规划', value: round(average(rows.map((row) => row.assessment.scores.approach))) },
      { key: 'accuracy', label: '作答准确', value: round(average(rows.map((row) => row.assessment.scores.accuracy))) },
      { key: 'pitfall', label: '易错意识', value: round(average(rows.map((row) => row.assessment.scores.pitfall))) },
      { key: 'check', label: '检验迁移', value: round(average(rows.map((row) => row.assessment.scores.check))) }
    ];
    const sortedDims = [...dims].sort((a, b) => b.value - a.value);
    const strongest = sortedDims[0];
    const weakest = sortedDims[sortedDims.length - 1];
    const dimSpread = strongest.value - weakest.value;
    const balanced = (dimSpread < 8 && weakest.value >= 70) || (weakest.value >= 80 && dimSpread < 15);
    const avgLengthLabel = Math.round(avgLength * 10) / 10;

    const kpMap = new Map();
    rows.forEach((row) => {
      row.question.knowledgePoints.forEach((kp, index) => {
        const key = kp.name;
        let entry = kpMap.get(key);
        if (!entry) {
          entry = { name: kp.name, summary: kp.summary, coveredCount: 0, total: 0, questionNumbers: new Set(), covered: false };
          kpMap.set(key, entry);
        }
        entry.total += 1;
        entry.questionNumbers.add(row.question.number);
        if (row.assessment.knowledge[index]?.covered) entry.coveredCount += 1;
      });
    });
    const knowledge = Array.from(kpMap.values()).map((entry) => ({
      ...entry,
      questionNumbers: Array.from(entry.questionNumbers).sort((a, b) => a - b),
      coverage: round(100 * entry.coveredCount / Math.max(1, entry.total)),
      covered: entry.coveredCount === entry.total
    })).sort((a, b) => (a.covered - b.covered) || (a.coverage - b.coverage) || a.name.localeCompare(b.name, 'zh-Hans-CN'));

    const kpTotal = rows.reduce((sum, row) => sum + row.assessment.coverage.kpTotal, 0);
    const kpCovered = rows.reduce((sum, row) => sum + row.assessment.coverage.kpCovered, 0);
    const stepTotal = rows.reduce((sum, row) => sum + row.assessment.coverage.stepTotal, 0);
    const stepCovered = rows.reduce((sum, row) => sum + row.assessment.coverage.stepCovered, 0);
    const sixCorrect = rows.filter((row) => row.accuracy.status === 'correct').length;
    const sixPartial = rows.filter((row) => row.accuracy.status === 'partial').length;
    const sixWrong = rows.filter((row) => row.accuracy.status === 'wrong').length;
    const wrongNumbers = rows.filter((row) => row.accuracy.status !== 'correct').map((row) => row.question.number);

    const intentCounts = { concept: 0, method: 0, pitfall: 0, check: 0, condition: 0, answer: 0 };
    rows.forEach((row) => {
      row.assessment.mapping.forEach((item) => item.intents.forEach((intent) => { if (intent in intentCounts) intentCounts[intent] += 1; }));
    });
    const checkCoveredCount = rows.filter((row) => row.assessment.check.covered).length;
    const pitfallCovered = rows.reduce((sum, row) => sum + row.assessment.coverage.pitfallCovered, 0);
    const pitfallTotal = rows.reduce((sum, row) => sum + row.assessment.coverage.pitfallTotal, 0);

    function dimensionEvidence(key) {
      if (key === 'concept') return `你在六问里留下了 ${intentCounts.concept} 次概念追问，六问与作答合计触及 ${kpCovered} / ${kpTotal} 个知识锚点。`;
      if (key === 'approach') return `你的六问写到了 ${intentCounts.method + intentCounts.condition} 次思路推演或审题定向，${stepCovered} / ${stepTotal} 个思路步骤被触及。`;
      if (key === 'accuracy') return `按各题分值加权，参考得分 ${referenceScore} 分；${sixCorrect} 题完全正确${sixPartial ? `，${sixPartial} 题部分正确` : ''}。`;
      if (key === 'pitfall') return `你有 ${intentCounts.pitfall} 个问题写到易错点，${pitfallCovered} / ${pitfallTotal} 个易错提醒被提前看见。`;
      return `你有 ${intentCounts.check} 个问题写到检验或迁移，${checkCoveredCount} / ${questions.length} 道题的检验提醒被触及。`;
    }

    const lowSignal = overallMastery < 50 || sixQuality < 40;
    const strengths = [];
    if (lowSignal) {
      strengths.push('你把整卷做完了，也把“不会”写了下来——这是复习真正的起点。');
      const awareness = dims.find((item) => item.key === 'check');
      if (awareness && awareness.value >= 40) strengths.push(`你已经会问“怎么检查”（${awareness.value} 分）。下一步把它写成具体动作：代哪个值、验算哪一步、怎样举反例。`);
      else strengths.push('下一步不用做很多：挑最没把握的一题，先遮住解析重写一遍。');
    } else if (balanced) {
      strengths.push(`五个学习信号比较均衡（${weakest.value}–${strongest.value} 分），没有明显短板。${dimensionEvidence(strongest.key)}`);
      if (sixQuality >= 65) strengths.push(`你的六问质量 ${sixQuality} 分：平均每个问题 ${avgLengthLabel} 字，已经能把疑问落到具体的概念、步骤或检验上。`);
      strengths.push('下一步的重点不是继续刷同类题，而是把六问迁移到一道没见过的题上。');
    } else {
      strengths.push(`「${strongest.label}」是这张卷子里相对最稳的一环（${strongest.value} 分）。${dimensionEvidence(strongest.key)}`);
      if (sixQuality >= 65) strengths.push(`你的六问质量 ${sixQuality} 分：平均每个问题 ${avgLengthLabel} 字，能把疑问落到具体的概念、步骤或检验上。六问不是仪式，它已经变成了你的线索。`);
      if (strongest.key !== 'accuracy' && dims.find((item) => item.key === 'accuracy').value >= 75) strengths.push(`作答也稳：参考得分 ${referenceScore} 分，${sixCorrect} / ${questions.length} 题完全正确。`);
      if (strongest.key !== 'check' && dims.find((item) => item.key === 'check').value >= 70) strengths.push(`你开始把「检验」当作解题的一部分：${intentCounts.check} 个问题涉及验证、代回或变式。`);
      if (strengths.length < 2) {
        const second = sortedDims[1];
        strengths.push(`「${second.label}」是你下一步可以借力的环节（${second.value} 分）。${dimensionEvidence(second.key)}`);
      }
    }

    const patterns = [];
    if (balanced) patterns.push('五个学习信号之间没有明显短板。这是一张“可以往前一步”的卷子，下一步不是补缺，而是迁移。');
    else patterns.push(`「${weakest.label}」是当前最值得先补的一环（${weakest.value} 分）。${dimensionEvidence(weakest.key)}`);
    if (sixQuality < 65) patterns.push(`六问质量 ${sixQuality} 分：平均每个问题 ${avgLengthLabel} 字，涉及 ${round(average(rows.map((row) => row.assessment.sixQuality.diversityCount)) * 10) / 10} / 4 类关键追问。把问题写得更具体、再多换一个提问角度，比多写一句更有用。`);
    if (intentCounts.check <= 1) patterns.push(`全卷只有 ${intentCounts.check} 个问题问到「检验 / 验证 / 变式」。做完题不等于学会检查，下一次先固定留一问给检验。`);
    if (wrongNumbers.length) patterns.push(`没有完全答对的题是第 ${wrongNumbers.join('、')} 题。先别急着看新题，按下面的计划把它们重做一遍。`);
    else if (sixQuality >= 75) patterns.push('这张卷子的作答正确率不错。下一步不是多刷题，而是把「六问」的问法迁移到一道没见过的题上。');

    const priorities = [];
    function addPriority(title, why, action) {
      if (priorities.length >= 3) return;
      if (priorities.some((item) => item.title === title)) return;
      priorities.push({ title, why, action });
    }

    if (!balanced) {
    if (weakest.key === 'accuracy') {
      const weakRow = rows.find((row) => row.accuracy.status === 'wrong') || rows.find((row) => row.accuracy.status === 'partial') || rows[rows.length - 1];
      const missingStep = weakRow.assessment.uncoveredApproach[0];
      addPriority(`重做第 ${weakRow.question.number} 题`,
        `这道题的作答是「${weakRow.accuracy.label}」，说明思路还没有走完整。`,
        missingStep ? `遮住解析，从头重写；写完只对照「思路骨架」里缺失的「${missingStep.title}」那一步。` : '遮住解析重写一次，写完后用「回头检验」检查结果。');
    } else if (weakest.key === 'approach') {
      const missing = rows.flatMap((row) => row.assessment.uncoveredApproach.map((step) => ({ ...step, number: row.question.number })))[0];
      addPriority(missing ? `补齐「${missing.title}」` : '先写思路标题再动笔',
        missing ? `第 ${missing.number} 题的这一步，没有出现在你的六问或作答里。` : `「思路规划」是你相对最弱的一环（${weakest.value} 分）。`,
        missing ? `把「${missing.detail}」改写成一句动作指令；遮住解析，只凭这句话重做第 ${missing.number} 题。` : '下一道题先不计算，用三行写下：求什么、第一步、检验方式，再开始动笔。');
    } else if (weakest.key === 'check') {
      addPriority('把「检验」写进六问',
        `全卷只有 ${intentCounts.check} 个问题涉及检验、验证或变式；${checkCoveredCount} / ${questions.length} 道题的检验提醒被触及。`,
        '每道题收尾固定问：把答案代回去成立吗？如果把一个条件改弱，结论还成立吗？把答案写进第 6 问。');
    } else if (weakest.key === 'pitfall') {
      addPriority('给六问补上“易错”一栏',
        `你有 ${intentCounts.pitfall} 个问题写到易错点，${pitfallCovered} / ${pitfallTotal} 个易错提醒被提前看见。`,
        '每道题至少问一句：等号能取到吗？定义域、端点或符号会不会变？先猜一个最可能的坑，再开始算。');
    } else if (weakest.key === 'concept') {
      const weak = knowledge.find((item) => !item.covered) || knowledge[0];
      if (weak) addPriority(`补上「${weak.name}」`,
        `${weak.name} 出现在第 ${weak.questionNumbers.join('、')} 题，但你的六问和作答还没有主动碰到它。`,
        `先读「${weak.summary}」，再用自己的话回答：它在这道题里管哪一步？然后回到第 ${weak.questionNumbers[0]} 题指出对应位置。`);
    } else if (weakest.key === 'accuracy') {
      addPriority('重做错题', '作答准确是当前相对最弱的环节。', '遮住解析重做错题，只对照思路骨架检查。');
    }
    }

    const weakKnowledge = knowledge.filter((item) => !item.covered).sort((a, b) => a.coverage - b.coverage);
    weakKnowledge.slice(0, 2).forEach((kp) => {
      addPriority(`回看「${kp.name}」`,
        `这个知识点出现在第 ${kp.questionNumbers.join('、')} 题，你在其中 ${kp.coveredCount} / ${kp.total} 次主动触及。`,
        `先读「${kp.summary}」，再用一句话回答：它在这道题里管哪一步？把答案写在这里，再回看第 ${kp.questionNumbers[0]} 题的解析。`);
    });

    if (sixQuality < 58) addPriority('把六问写得再具体一点',
      `你的六问质量 ${sixQuality} 分，提问偏笼统，容易找不到对应的解析。`,
      '把「这题怎么做」改写成「看到……条件，我为什么先想到……？如果……会怎样？」带上题目里的符号或数字。');

    if (!priorities.length) addPriority('做一次迁移',
      `这张卷子的五项信号都在 70 分以上，下一步是把方法带出这张卷子。`,
      '找一道同类型的新题，先写下六个问题再作答；重点看这次能否不靠提示自己走完思路。');

    const plan = [
      { when: '今天', minutes: 15, task: `${priorities[0].title}：${priorities[0].action}` },
      { when: '明天', minutes: 20, task: `遮住解析，重做${wrongNumbers.length ? '第 ' + wrongNumbers.join('、') + ' 题' : '最不熟悉的 1 道题'}。每一步只写一个标题，卡住再回看。` },
      { when: '3 天后', minutes: 15, task: balanced ? '挑本卷最没把握的一道题，遮住解析，复述四步思路骨架；再用六问法重问一遍。' : `从本卷挑 1 道题，用六问法重问一遍，重点补「${weakest.label}」；写出新问题后，再对照解析。` },
      { when: '7 天后', minutes: 20, task: balanced ? '换一道同类新题，先只写六问、口述思路，再作答；重点检查能否自己提出「检验迁移」的问题。' : `把本卷的错题再做一次；如果仍卡住，就回到第 1 天的「${knowledge.find((item) => !item.covered)?.name || weakest.label}」锚点，用一句话讲清它。` }
    ];

    const overallLabel = reportMasteryLabel(overallMastery);
    const overallText = balanced
      ? `这张卷子共 ${questions.length} 题，参考得分 ${referenceScore} 分，整卷掌握指数 ${overallMastery}（${overallLabel}）。五个学习信号比较均衡（${weakest.value}–${strongest.value} 分），没有明显短板。${sixQuality >= 65 ? '你的六问已经留下了清楚的复习线索；下一步不必补缺，把方法迁移到一道新题上。' : '先把六问写得再具体一些，然后用六问法独立做一道新题。'}`
      : lowSignal
        ? `这张卷子共 ${questions.length} 题，参考得分 ${referenceScore} 分，整卷掌握指数 ${overallMastery}（${overallLabel}）。当前最需要先补的是「${weakest.label}」（${weakest.value} 分），六问质量 ${sixQuality} 分。别急着刷新题，先把下面三件事做起来。`
        : `这张卷子共 ${questions.length} 题，参考得分 ${referenceScore} 分，整卷掌握指数 ${overallMastery}（${overallLabel}）。你在「${strongest.label}」上的信号最强（${strongest.value}），「${weakest.label}」是下一步最值得补的一环（${weakest.value}）。${sixQuality >= 65 ? '你的六问已经留下了清楚的复习线索，按下面的优先级走即可。' : '先把六问写得具体一些，下面的建议才会真正帮到你。'}`;

    const start = state.startedAt ? new Date(state.startedAt).getTime() : null;
    const end = state.completedAt ? new Date(state.completedAt).getTime() : null;
    const elapsedMinutes = start && end ? Math.max(1, round((end - start) / 60000)) : null;

    return {
      rows, overallMastery, overallLabel, referenceScore, sixQuality, avgLength,
      correctCount: sixCorrect, partialCount: sixPartial, wrongCount: sixWrong,
      wrongNumbers, dims, strongest, weakest, balanced, knowledge, weakKnowledge,
      kpCovered, kpTotal, stepCovered, stepTotal, checkCoveredCount,
      pitfallCovered, pitfallTotal, intentCounts,
      strengths: strengths.slice(0, 3), patterns: patterns.slice(0, 3),
      priorities: priorities.slice(0, 3), plan, overallText, elapsedMinutes
    };
  }

  function radarSVG(dims) {
    const cx = 200, cy = 158, radius = 97;
    const count = dims.length;
    const angle = (index) => -Math.PI / 2 + index * 2 * Math.PI / count;
    const point = (index, distance) => [cx + Math.cos(angle(index)) * distance, cy + Math.sin(angle(index)) * distance];
    const polygon = (getRadius) => dims.map((_, index) => point(index, getRadius(index)).map((value) => value.toFixed(1)).join(',')).join(' ');
    const levels = [25, 50, 75, 100].map((level) => `<polygon points="${polygon(() => radius * level / 100)}" class="wj-radar-grid"></polygon>`).join('');
    const axes = dims.map((_, index) => {
      const [x, y] = point(index, radius);
      return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="wj-radar-axis"></line>`;
    }).join('');
    const dataPoints = dims.map((dim, index) => point(index, radius * clamp(dim.value, 0, 100) / 100));
    const area = dataPoints.map((coordinate) => coordinate.map((value) => value.toFixed(1)).join(',')).join(' ');
    const nodes = dataPoints.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2" class="wj-radar-node"></circle>`).join('');
    const labels = dims.map((dim, index) => {
      const [x, y] = point(index, radius + 30);
      const cos = Math.cos(angle(index));
      const anchor = cos > 0.22 ? 'start' : cos < -0.22 ? 'end' : 'middle';
      return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${anchor}" class="wj-radar-label">${escapeHtml(dim.label)}</text>`;
    }).join('');
    const aria = `五维学习信号雷达图：${dims.map((dim) => `${dim.label} ${dim.value} 分`).join('，')}`;
    return `<svg class="wj-radar" viewBox="0 0 400 330" role="img" aria-label="${escapeHtml(aria)}">
      <g>${levels}${axes}${labels}</g>
      <polygon points="${area}" class="wj-radar-area"></polygon>
      <g>${nodes}</g>
    </svg>`;
  }

  function reportQuestionRowHTML(row) {
    const stem = String(row.question.stem || '').replace(/\s+/g, ' ').trim();
    const shortStem = stem.length > 46 ? stem.slice(0, 46) + '…' : stem;
    const accuracyClass = row.accuracy.status === 'correct' ? 'is-correct' : row.accuracy.status === 'partial' ? 'is-partial' : 'is-wrong';
    return `<button class="wj-report-question ${accuracyClass}" type="button" data-review-index="${row.index}" aria-label="回看第 ${row.question.number} 题的答案与评估">
      <span class="wj-report-q-no">Q${pad2(row.question.number)}</span>
      <span class="wj-report-q-main"><strong>${escapeHtml(shortStem)}</strong><small>${TYPE_LABEL[row.question.type] || '题目'} · ${escapeHtml(row.accuracy.label)} · 六问质量 ${row.assessment.sixQuality.score}</small></span>
      <span class="wj-report-q-score"><b>${row.assessment.scores.mastery}</b><small>掌握度</small></span>
      <span class="wj-report-q-arrow" aria-hidden="true">→</span>
    </button>`;
  }

  function reportKnowledgeCardsHTML(report) {
    if (!report.knowledge.length) return '<p class="wj-empty-note">这份卷子还没有可统计的知识点。</p>';
    return report.knowledge.map((item) => `<article class="wj-kp-map-card${item.covered ? ' is-covered' : ' is-weak'}">
      <div class="wj-kp-map-head"><h4>${escapeHtml(item.name)}</h4><span>${item.covered ? '已触及' : '待补强'}</span></div>
      <div class="wj-kp-map-track" aria-hidden="true"><i style="width:${item.coverage}%"></i></div>
      <p>${item.coveredCount} / ${item.total} 次被主动触及 <i>·</i> 第 ${item.questionNumbers.join('、')} 题</p>
      <details><summary>它是什么</summary><p>${escapeHtml(item.summary)}</p></details>
    </article>`).join('');
  }

  function aiReportCardHTML(aiReport) {
    if (!aiReport) return '';
    return `<div class="wj-ai-report-card">
      <div class="wj-ai-report-card-head"><span class="wj-ai-label">AI COACH · 整卷复盘</span><span class="wj-ai-time">${escapeHtml(formatDateTime(aiReport.generatedAt))}</span></div>
      <h3>${escapeHtml(aiReport.headline || '把六问留下的线索，变成下一步行动。')}</h3>
      ${aiReport.overall ? `<p class="wj-ai-report-overall">${escapeHtml(aiReport.overall)}</p>` : ''}
      <div class="wj-ai-report-columns">
        <div><h5>你做到的地方</h5><ul>${(aiReport.strengths || []).map((item) => `<li>${escapeHtml(item)}</li>`).join('') || '<li>继续从具体题目里积累证据。</li>'}</ul></div>
        <div><h5>跨题的学习模式</h5><ul>${(aiReport.patterns || []).map((item) => `<li>${escapeHtml(item)}</li>`).join('') || '<li>回看上面的本地诊断。</li>'}</ul></div>
      </div>
      ${(aiReport.priorities || []).length ? `<div class="wj-ai-report-priorities"><h5>优先做的事</h5>${aiReport.priorities.map((item) => `<div><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.why)}</p><span>${escapeHtml(item.action)}</span></div>`).join('')}</div>` : ''}
      ${(aiReport.reviewPlan || []).length ? `<div class="wj-ai-report-plan"><h5>AI 建议的复习节奏</h5><ol>${aiReport.reviewPlan.map((item) => `<li><b>${escapeHtml(item.when)}</b><span>${escapeHtml(item.task)}</span><small>${item.minutes} 分钟</small></li>`).join('')}</ol></div>` : ''}
      ${aiReport.closing ? `<p class="wj-ai-report-closing">${escapeHtml(aiReport.closing)}</p>` : ''}
    </div>`;
  }

  function reportHTML() {
    if (!allComplete()) {
      return `<section class="wj-report-locked"><span class="wj-overline">REPORT LOCKED</span><h1>完成整卷，<br>再看这张学习地图。</h1><p>先按顺序完成每一道题的六问、作答与对照。整卷报告会和你的学习记录一起留在这个文件里。</p><button class="wj-btn wj-btn-primary" id="resumeFromReportButton" type="button">回到练习 <span aria-hidden="true">→</span></button></section>`;
    }
    const report = buildReport();
    const aiReport = state.ai.report;
    const uniqueCovered = report.knowledge.filter((item) => item.covered).length;

    return `<div class="wj-report" id="reportTop">
      <header class="wj-report-hero">
        <div class="wj-report-kicker"><span>LEARNING REPORT · 整卷学习报告</span><span>完成于 ${formatDateTime(state.completedAt)}</span></div>
        <div class="wj-report-hero-main">
          <div class="wj-report-hero-copy">
            <span class="wj-overline">${escapeHtml(exam.subject)} · ${escapeHtml(exam.grade)}</span>
            <h1>${escapeHtml(exam.title)}</h1>
            <p class="wj-report-lede">${escapeHtml(report.overallText)}</p>
            <div class="wj-report-hero-meta"><span>${questions.length} 道题</span><span>${exam.totalPoints} 分</span>${report.elapsedMinutes ? `<span>学习窗口约 ${formatMinutes(report.elapsedMinutes)}</span>` : ''}<span>已完成全部作答</span></div>
          </div>
          <div class="wj-report-hero-ring">${ringHTML(report.overallMastery, '整卷掌握度', report.overallLabel, 'large')}</div>
        </div>
        <div class="wj-report-stats">
          <div><span>参考得分</span><strong>${report.referenceScore}<small> / 100</small></strong><p>按各题分值加权</p></div>
          <div><span>完全答对</span><strong>${report.correctCount}<small> / ${questions.length}</small></strong><p>${report.partialCount ? `另有 ${report.partialCount} 题部分正确` : report.wrongCount ? `${report.wrongCount} 题仍需回看` : '全部答对'}</p></div>
          <div><span>六问质量</span><strong>${report.sixQuality}<small> 分</small></strong><p>具体度 · 角度 · 深度</p></div>
          <div><span>知识覆盖</span><strong>${uniqueCovered}<small> / ${report.knowledge.length}</small></strong><p>被六问或作答触及</p></div>
        </div>
      </header>

      <div class="wj-report-body">
        <section class="wj-report-section" aria-labelledby="diagnosisHeading">
          <div class="wj-section-heading"><div><span class="wj-overline">THE BIG PICTURE</span><h2 id="diagnosisHeading">整卷诊断</h2></div><p class="wj-section-note">先看两件事：你已有的支点，和值得留意的那一个模式。</p></div>
          <div class="wj-insight-grid">
            <div class="wj-insight-card wj-insight-strength">
              <span class="wj-insight-label">你的支点</span>
              <ul>${report.strengths.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
            </div>
            <div class="wj-insight-card wj-insight-pattern">
              <span class="wj-insight-label">值得留意的模式</span>
              <ul>${report.patterns.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
            </div>
          </div>
        </section>

        <section class="wj-report-section wj-signal-section" aria-labelledby="signalsHeading">
          <div class="wj-section-heading"><div><span class="wj-overline">FIVE LEARNING SIGNALS</span><h2 id="signalsHeading">你的五个学习信号</h2></div><p class="wj-section-note">不是分数，是五条可以继续追问的线索。</p></div>
          <div class="wj-signal-layout">
            <div class="wj-radar-wrap">${radarSVG(report.dims)}</div>
            <div class="wj-signal-legend">
              ${report.dims.map((dim) => `<div class="wj-signal-row"><div><span>${dim.label}</span><strong>${dim.value}</strong></div><div class="wj-signal-track" aria-hidden="true"><i style="width:${dim.value}%"></i></div></div>`).join('')}
              <div class="wj-signal-note">五维信号由六问内容与作答自动汇总，仅作复习线索，不是正式考试分数。</div>
            </div>
          </div>
        </section>

        <section class="wj-report-section" aria-labelledby="pathHeading">
          <div class="wj-section-heading"><div><span class="wj-overline">YOUR PATH, QUESTION BY QUESTION</span><h2 id="pathHeading">逐题回看</h2></div><p class="wj-section-note">点回任意一题，重新看你的六问怎样对应解析。</p></div>
          <div class="wj-report-questions">${report.rows.map(reportQuestionRowHTML).join('')}</div>
        </section>

        <section class="wj-report-section" aria-labelledby="knowledgeHeading">
          <div class="wj-section-heading"><div><span class="wj-overline">KNOWLEDGE MAP</span><h2 id="knowledgeHeading">知识掌握地图</h2></div><p class="wj-section-note">按「被你的六问或作答主动触及」统计，不是考试掌握度。</p></div>
          <div class="wj-kp-map-grid">${reportKnowledgeCardsHTML(report)}</div>
        </section>

        <section class="wj-report-section" aria-labelledby="priorityHeading">
          <div class="wj-section-heading"><div><span class="wj-overline">DO THIS NEXT</span><h2 id="priorityHeading">下一步，不必全做</h2></div><p class="wj-section-note">从最重要的三件事开始；做完，比看更多建议有用。</p></div>
          <div class="wj-priority-list">
            ${report.priorities.map((item, index) => `<article class="wj-priority-card"><span class="wj-priority-no">${pad2(index + 1)}</span><div class="wj-priority-main"><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.why)}</p><div class="wj-priority-action"><span>现在就可以</span><p>${escapeHtml(item.action)}</p></div></div></article>`).join('')}
          </div>
        </section>

        <section class="wj-report-section" aria-labelledby="planHeading">
          <div class="wj-section-heading"><div><span class="wj-overline">A SMALL REVIEW PLAN</span><h2 id="planHeading">用四次短复习，把它留下来</h2></div><p class="wj-section-note">间隔复习比一次看很久更有效。每次只做一小步。</p></div>
          <ol class="wj-review-plan">
            ${report.plan.map((item) => `<li><div class="wj-plan-when"><strong>${escapeHtml(item.when)}</strong><span>${item.minutes} 分钟</span></div><p>${escapeHtml(item.task)}</p></li>`).join('')}
          </ol>
        </section>

        <section class="wj-report-section wj-ai-report-section" aria-labelledby="aiReportHeading">
          <div class="wj-ai-report-head">
            <div><span class="wj-ai-label">AI 深化 · 可选</span><h2 id="aiReportHeading">让 AI 教练看整张卷子</h2><p>本地报告已经完整可用。AI 整卷复盘是额外一层视角，需要平台在线并已配置 API。</p></div>
            <button class="wj-btn wj-btn-secondary wj-btn-small" id="aiReportButton" type="button" ${transient.aiBusyReport ? 'disabled' : ''}>${transient.aiBusyReport ? 'AI 正在读整卷记录…' : aiReport ? '重新生成 AI 复盘' : '请 AI 教练复盘'} <span aria-hidden="true">→</span></button>
          </div>
          ${transient.aiErrorReport ? `<p class="wj-ai-error" role="alert">${escapeHtml(transient.aiErrorReport)}</p>` : ''}
          ${aiReportCardHTML(aiReport)}
        </section>

        <div class="wj-report-actions">
          <button class="wj-btn wj-btn-quiet" id="backToPracticeButton" type="button"><span aria-hidden="true">←</span> 回看逐题</button>
          <span class="wj-report-actions-gap"></span>
          <button class="wj-btn wj-btn-secondary" id="exportReportRecordButton" type="button">导出学习记录</button>
          <button class="wj-btn wj-btn-primary" id="printReportButton" type="button">打印 / 存为 PDF <span aria-hidden="true">↗</span></button>
        </div>
        <p class="wj-report-foot">这份报告由你的六问、作答与本地评估引擎生成 · 问径 WENJING · ${formatDate(state.completedAt)}</p>
      </div>
    </div>`;
  }

  /* ─────────────────────────────── Interactions ─────────────────────────────── */

  function clearTransientAIError(questionId) { if (questionId) delete transient.aiErrorByQ[questionId]; }

  function showFormError(id, message, focusElement) {
    const el = document.getElementById(id);
    if (el) { el.hidden = false; el.textContent = message; }
    if (focusElement) {
      try { focusElement.focus({ preventScroll: false }); } catch { focusElement.focus(); }
    }
  }
  function hideFormError(id) { const el = document.getElementById(id); if (el) el.hidden = true; }

  function autoGrow(textarea) {
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight + 2, 560)}px`;
  }
  function autoGrowAll() {
    $$('.wj-step-panel textarea').forEach(autoGrow);
  }

  function updateSixFormUI(question) {
    const draft = state.drafts[question.id];
    const filled = draft.six.filter((item) => charCount(item) >= 4).length;
    const counter = $('.wj-six-counter span');
    if (counter) counter.textContent = String(filled);
    const progress = $('#sixProgressText');
    if (progress) progress.textContent = filled === 6 ? '六个问题已写齐。' : `已写下 ${filled} / 6 个问题。`;
    const valid = validateSix(draft.six);
    const button = $('#sixContinueButton');
    if (button) button.classList.toggle('is-ready', valid.ok);
  }

  function updateChoiceButtons(question) {
    const draft = state.drafts[question.id];
    const chosen = new Set(draft.choice || []);
    $$('.wj-option-button').forEach((button) => {
      const selected = chosen.has(button.dataset.choice);
      button.classList.toggle('is-draft-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  }

  function sortedChoiceLabels(question, labels) {
    const wanted = new Set(labels);
    return effectiveOptions(question).map((option) => option.label).filter((label) => wanted.has(label));
  }

  function startFromCover() {
    if (allComplete()) { state.screen = 'report'; persist(); render(); return; }
    const index = firstIncompleteIndex();
    state.currentIndex = index < 0 ? 0 : index;
    state.screen = 'practice';
    if (!state.startedAt) state.startedAt = nowIso();
    persist();
    render();
  }

  function scrollToStepPanel() {
    window.requestAnimationFrame(() => {
      const panel = document.getElementById('stepPanel');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else window.scrollTo(0, 0);
    });
  }
  function scrollToResult() {
    window.requestAnimationFrame(() => {
      const target = document.getElementById('resultTop');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else window.scrollTo(0, 0);
    });
  }

  function goNextFromResult() {
    const question = questions[state.currentIndex];
    if (!isAttemptComplete(question)) { showToast('先完成本题的自评，再继续。'); return; }
    if (allComplete()) { state.screen = 'report'; persist(); render(); return; }
    const next = firstIncompleteIndex();
    if (next >= 0) {
      state.currentIndex = next;
      state.screen = 'practice';
      persist();
      render();
    } else {
      state.screen = 'report';
      persist();
      render();
    }
  }

  function requestAIFeedback(question) {
    if (transient.aiBusyQ) return;
    const attempt = state.attempts[question.id];
    if (!attempt) return;
    transient.aiBusyQ = question.id;
    delete transient.aiErrorByQ[question.id];
    render({ keepScroll: true });
    (async () => {
      try {
        const payload = {
          examId: exam.id,
          questionId: question.id,
          sixQuestions: attempt.six,
          userAnswer: userAnswerForAI(question, attempt),
          localSummary: localSummaryForAI(attempt.assessment)
        };
        const data = await postPlatform('/api/ai/evaluate', payload);
        if (!data.evaluation) throw new Error('平台没有返回评估结果，请重试。');
        state.attempts[question.id].aiFeedback = data.evaluation;
        persist();
        showToast('AI 精评已收到，并保存到本卷记录。');
      } catch (error) {
        transient.aiErrorByQ[question.id] = error.message || 'AI 精评失败，请稍后再试。';
      } finally {
        transient.aiBusyQ = null;
        render({ keepScroll: true });
      }
    })();
  }

  function requestAIReport() {
    if (transient.aiBusyReport) return;
    transient.aiBusyReport = true;
    transient.aiErrorReport = '';
    render({ keepScroll: true });
    (async () => {
      try {
        const report = buildReport();
        const data = await postPlatform('/api/ai/report', { examId: exam.id, summary: buildAIReportSummary(report) });
        if (!data.report) throw new Error('平台没有返回整卷复盘，请重试。');
        state.ai.report = { ...data.report, generatedAt: nowIso() };
        persist();
        showToast('AI 整卷复盘已收到，并保存到本卷记录。');
      } catch (error) {
        transient.aiErrorReport = error.message || 'AI 整卷复盘失败，请稍后再试。';
      } finally {
        transient.aiBusyReport = false;
        render({ keepScroll: true });
      }
    })();
  }

  function userAnswerForAI(question, attempt) {
    let answer = attempt.answer || '';
    if (isChoiceType(question)) {
      answer = (attempt.choice || []).map((label) => `${label}. ${choiceText(question, label)}`).join('；') || '未选择';
    }
    return `${answer}${attempt.note ? `\n【思路草稿】${attempt.note}` : ''}`;
  }

  function localSummaryForAI(assessment) {
    return [
      `知识覆盖 ${assessment.coverage.knowledge}%（${assessment.coverage.kpCovered}/${assessment.coverage.kpTotal}）`,
      `思路覆盖 ${assessment.coverage.approach}%（${assessment.coverage.stepCovered}/${assessment.coverage.stepTotal}）`,
      `六问质量 ${assessment.sixQuality.score} 分（平均 ${assessment.sixQuality.avgLength} 字，覆盖 ${assessment.sixQuality.diversityCount}/4 类关键追问）`,
      `作答：${assessment.accuracy.label}（${assessment.accuracy.mode === 'self' ? '学生自评' : '自动对照'}）`,
      `已触及知识点：${assessment.knowledge.filter((item) => item.covered).map((item) => item.name).join('、') || '无'}`,
      `未触及知识点：${assessment.uncoveredKnowledge.map((item) => item.name).join('、') || '无'}`,
      `本地匹配：${assessment.mapping.map((item, index) => `问题${index + 1}→${item.targetLabel}（${strengthLabel(item.strength)}）`).join('；')}`
    ].join('\n');
  }

  function buildAIReportSummary(report) {
    return {
      exam: { title: exam.title, subject: exam.subject, grade: exam.grade, questionCount: questions.length, totalPoints: exam.totalPoints, description: exam.description },
      overall: {
        mastery: report.overallMastery, label: report.overallLabel, referenceScore: report.referenceScore,
        correctCount: report.correctCount, partialCount: report.partialCount, wrongCount: report.wrongCount,
        sixQuality: report.sixQuality, balanced: report.balanced, knowledgeCovered: report.knowledge.filter((item) => item.covered).length,
        knowledgeTotal: report.knowledge.length, approachCovered: report.stepCovered, approachTotal: report.stepTotal
      },
      dimensions: report.dims,
      localDiagnosis: { strengths: report.strengths, patterns: report.patterns },
      questionSummaries: report.rows.map((row) => ({
        number: row.question.number, type: row.question.type, stem: row.question.stem.slice(0, 260),
        mastery: row.assessment.scores.mastery, accuracy: row.accuracy.label, sixQuality: row.assessment.sixQuality.score,
        sixQuestions: row.attempt.six, userAnswer: userAnswerForAI(row.question, row.attempt).slice(0, 1200),
        coveredKnowledge: row.assessment.knowledge.filter((item) => item.covered).map((item) => item.name),
        missingKnowledge: row.assessment.uncoveredKnowledge.map((item) => item.name),
        missingApproach: row.assessment.uncoveredApproach.map((item) => item.title),
        advice: row.assessment.advice
      })),
      knowledgePoints: report.knowledge.map((item) => ({
        name: item.name, coveredCount: item.coveredCount, total: item.total, questionNumbers: item.questionNumbers,
        summary: item.summary, covered: item.covered
      }))
    };
  }

  function postPlatform(path, payload) {
    const base = platformBase();
    if (!base) return Promise.reject(new Error('还没有填写「问径平台服务地址」。请打开设置填入平台地址，或让平台保持运行。'));
    return fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).catch(() => { throw new Error('连不上问径平台。请确认平台正在运行，并在设置里检查服务地址。'); })
      .then(async (response) => {
        let data = null;
        try { data = await response.json(); } catch {}
        if (!response.ok) throw new Error(data?.error || `平台返回了 ${response.status}。请稍后再试。`);
        return data;
      });
  }

  function platformBase() {
    let base = String(state.settings.platformUrl || runtime.platformUrl || '').trim().replace(/\/+$/, '');
    if (!base && /^https?:$/i.test(location.protocol.replace(':', ''))) base = location.origin;
    return base;
  }

  /* ────────────────────────── Practice view event binding ────────────────────────── */

  function bindSixEvents(question) {
    const qid = question.id;
    $$('[data-six-index]').forEach((textarea) => {
      textarea.addEventListener('input', () => {
        const index = Number(textarea.dataset.sixIndex);
        state.drafts[qid].six[index] = textarea.value;
        const count = textarea.closest('.wj-ask-card')?.querySelector('[data-six-count]');
        if (count) count.textContent = `${charCount(textarea.value)} 字`;
        const card = textarea.closest('.wj-ask-card');
        if (card) { card.classList.toggle('is-filled', charCount(textarea.value) >= 4); card.classList.remove('is-invalid'); }
        const error = $('#sixError'); if (error) error.hidden = true;
        autoGrow(textarea);
        updateSixFormUI(question);
        persist();
      });
    });
    const button = $('#sixContinueButton');
    if (button) button.addEventListener('click', () => {
      const validation = validateSix(state.drafts[qid].six);
      if (!validation.ok) {
        $$('.wj-ask-card').forEach((card, index) => {
          const value = state.drafts[qid].six[index];
          card.classList.toggle('is-invalid', charCount(value) < 4 || !value.trim());
        });
        showFormError('sixError', validation.message, $(`#sixField${validation.focus}`) || undefined);
        return;
      }
      state.stages[qid] = 'answer';
      persist();
      render();
      scrollToStepPanel();
    });
  }

  function bindAnswerEvents(question) {
    const qid = question.id;
    const answerInput = $('#answerInput');
    if (answerInput) answerInput.addEventListener('input', () => {
      state.drafts[qid].answer = answerInput.value;
      hideFormError('answerError');
      autoGrow(answerInput);
      persist();
    });
    const answerNote = $('#answerNote');
    if (answerNote) answerNote.addEventListener('input', () => {
      state.drafts[qid].note = answerNote.value;
      autoGrow(answerNote);
      persist();
    });
    $$('.wj-option-button').forEach((button) => {
      button.addEventListener('click', () => {
        const label = button.dataset.choice;
        const set = new Set(state.drafts[qid].choice || []);
        if (question.type === 'multiple') {
          if (set.has(label)) set.delete(label); else set.add(label);
        } else {
          set.clear(); set.add(label);
        }
        state.drafts[qid].choice = sortedChoiceLabels(question, Array.from(set));
        updateChoiceButtons(question);
        hideFormError('answerError');
        persist();
      });
    });
    const backButton = $('#backToSixButton');
    if (backButton) backButton.addEventListener('click', () => {
      state.stages[qid] = 'write';
      persist();
      render();
      scrollToStepPanel();
    });
    const submitButton = $('#submitAnswerButton');
    if (submitButton) submitButton.addEventListener('click', () => {
      const draft = state.drafts[qid];
      let answerText = draft.answer.trim();
      if (isChoiceType(question)) {
        if (!draft.choice.length) {
          showFormError('answerError', question.type === 'multiple' ? '请先在上方选择至少一个选项。' : '请先在上方选择一个选项。');
          return;
        }
        answerText = sortedChoiceLabels(question, draft.choice).join('');
      } else if (!answerText) {
        showFormError('answerError', '先写下你的答案，再打开解析。哪怕只写你知道的第一步。', answerInput || undefined);
        return;
      }
      const sixValidation = validateSix(draft.six);
      if (!sixValidation.ok) {
        state.stages[qid] = 'write'; persist(); render(); scrollToStepPanel();
        return;
      }
      const now = nowIso();
      const attempt = {
        six: draft.six.map((item) => item.trim()),
        choice: isChoiceType(question) ? [...draft.choice] : [],
        answer: answerText,
        note: draft.note.trim(),
        submittedAt: now,
        selfRating: null,
        aiFeedback: null,
        assessment: null
      };
      attempt.assessment = computeAssessment(question, {
        six: attempt.six, choice: attempt.choice, answer: attempt.answer, note: attempt.note, selfRating: null
      });
      state.attempts[qid] = attempt;
      state.stages[qid] = 'result';
      if (allComplete() && !state.completedAt) state.completedAt = now;
      persist();
      render();
      scrollToResult();
      showToast('已提交。往下看，你的六问已经和答案、解析对上。', { duration: 4300 });
    });
  }

  function bindResultEvents(question) {
    const qid = question.id;
    $$('[data-self-rating]').forEach((button) => {
      button.addEventListener('click', () => {
        const attempt = state.attempts[qid];
        if (!attempt) return;
        const wasComplete = allComplete();
        attempt.selfRating = button.dataset.selfRating;
        attempt.selfRatedAt = nowIso();
        attempt.assessment = computeAssessment(question, {
          six: attempt.six, choice: attempt.choice, answer: attempt.answer, note: attempt.note, selfRating: attempt.selfRating
        });
        if (allComplete()) {
          if (!state.completedAt) state.completedAt = nowIso();
        } else {
          state.completedAt = null;
        }
        persist();
        render({ keepScroll: true });
        showToast(allComplete() && !wasComplete ? '自评已记下。整卷完成，学习报告已解锁。' : '自评已更新，掌握度与报告已同步。');
      });
    });
    const aiButton = $('#aiFeedbackButton');
    if (aiButton) aiButton.addEventListener('click', () => requestAIFeedback(question));
    const prev = $('#prevQuestionButton');
    if (prev) prev.addEventListener('click', () => {
      if (state.currentIndex > 0) {
        state.currentIndex -= 1;
        persist();
        render();
      }
    });
    const next = $('#nextQuestionButton');
    if (next) next.addEventListener('click', goNextFromResult);
  }

  function bindPracticeEvents() {
    const question = questions[state.currentIndex];
    if (!question) return;
    const stage = stageFor(question);
    const coverLink = $('#coverLinkButton');
    if (coverLink) coverLink.addEventListener('click', () => { state.screen = 'cover'; persist(); render(); });
    $$('[data-go-index]').forEach((button) => {
      button.addEventListener('click', () => {
        if (button.disabled) return;
        state.currentIndex = Number(button.dataset.goIndex);
        state.screen = 'practice';
        persist();
        render();
      });
    });
    if (stage === 'write') bindSixEvents(question);
    else if (stage === 'answer') bindAnswerEvents(question);
    else bindResultEvents(question);
  }

  function bindReportEvents() {
    if (!allComplete()) {
      const resume = $('#resumeFromReportButton');
      if (resume) resume.addEventListener('click', () => {
        state.screen = 'practice';
        const index = firstIncompleteIndex();
        state.currentIndex = index < 0 ? 0 : index;
        persist(); render();
      });
      return;
    }
    $$('[data-review-index]').forEach((button) => {
      button.addEventListener('click', () => {
        state.currentIndex = Number(button.dataset.reviewIndex);
        state.screen = 'practice';
        persist();
        render();
      });
    });
    const back = $('#backToPracticeButton');
    if (back) back.addEventListener('click', () => { state.currentIndex = 0; state.screen = 'practice'; persist(); render(); });
    const exportButton = $('#exportReportRecordButton');
    if (exportButton) exportButton.addEventListener('click', exportRecord);
    const printButton = $('#printReportButton');
    if (printButton) printButton.addEventListener('click', () => { persist(); window.print(); });
    const aiReportButton = $('#aiReportButton');
    if (aiReportButton) aiReportButton.addEventListener('click', requestAIReport);
  }

  function bindMainEvents() {
    if (state.screen === 'cover') {
      const button = $('#coverPrimaryButton');
      if (button) button.addEventListener('click', startFromCover);
    } else if (state.screen === 'report') bindReportEvents();
    else bindPracticeEvents();
  }

  /* ────────────────────────────── Settings / record ────────────────────────────── */

  function setPlatformStatus(message, kind = '') {
    const el = $('#platformStatus');
    if (!el) return;
    el.textContent = message;
    el.dataset.kind = kind;
  }

  function openSettings() {
    const input = $('#platformUrlInput');
    if (input) input.value = state.settings.platformUrl || '';
    setPlatformStatus(transient.dialogStatus || '尚未检查。');
    if (dialog && typeof dialog.showModal === 'function' && !dialog.open) {
      dialog.showModal();
      window.setTimeout(() => input?.focus(), 30);
    }
  }

  function savePlatformUrl() {
    const input = $('#platformUrlInput');
    if (!input) return;
    let value = input.value.trim().replace(/\/+$/, '');
    if (value && !/^https?:\/\//i.test(value)) {
      setPlatformStatus('地址需要以 http:// 或 https:// 开头。', 'warn');
      return;
    }
    state.settings.platformUrl = value;
    transient.dialogStatus = value ? '平台地址已保存。' : '已清空平台地址。';
    persist();
    setPlatformStatus(transient.dialogStatus, 'ok');
    showToast('平台服务地址已保存。');
  }

  async function checkPlatform() {
    const base = platformBase();
    if (!base) { setPlatformStatus('还没有填写平台服务地址。', 'warn'); return; }
    setPlatformStatus('正在连接…');
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const response = await fetch(base + '/api/health', { signal: controller.signal });
      clearTimeout(timer);
      if (!response.ok) throw new Error('status');
      const data = await response.json();
      if (data.aiConfigured) setPlatformStatus('平台在线 · AI 已配置，可请求 AI 精评。', 'ok');
      else setPlatformStatus('平台在线 · 但平台尚未配置 AI。请到平台的「AI 设置」里填写。', 'warn');
    } catch {
      setPlatformStatus('连不上平台。离线评估仍可正常使用。', 'warn');
    }
  }

  function exportRecord() {
    const record = {
      app: 'wenjing', kind: 'workbook-record', version: 1, exportedAt: nowIso(),
      examId: exam.id, examTitle: exam.title, record: state
    };
    const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeTitle = String(exam.title).replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);
    link.href = url;
    link.download = `问径学习记录-${safeTitle}-${formatDate().replace(/\./g, '')}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
    showToast('学习记录已导出为 JSON 文件。');
  }

  function recomputeAllAssessments(targetState) {
    questions.forEach((question) => {
      const attempt = targetState.attempts[question.id];
      if (!attempt) return;
      if (!Array.isArray(attempt.six) || attempt.six.length !== 6) return;
      attempt.assessment = computeAssessment(question, {
        six: attempt.six,
        choice: Array.isArray(attempt.choice) ? attempt.choice : [],
        answer: attempt.answer || '',
        note: attempt.note || '',
        selfRating: attempt.selfRating || null
      });
    });
  }

  async function importRecordFile(file) {
    if (!file) return;
    let data;
    try { data = JSON.parse(await file.text()); } catch { showToast('这份文件不是有效的 JSON。'); return; }
    const imported = data?.record && typeof data.record === 'object' ? data.record : data;
    if (!imported || imported.examId !== exam.id) {
      showToast('这份学习记录属于另一张试卷，不能导入本卷。');
      return;
    }
    if (!window.confirm('导入会覆盖本卷当前的学习记录，确定继续吗？')) return;
    try {
      const next = shapeState(imported);
      recomputeAllAssessments(next);
      state = next;
      state.screen = allComplete() ? 'report' : 'cover';
      if (state.screen === 'cover') state.currentIndex = 0;
      persist();
      if (dialog?.open) dialog.close();
      render();
      showToast('学习记录已导入，六问、作答与报告都已恢复。');
    } catch (error) {
      showToast('导入失败：记录格式不完整。');
    }
  }

  function resetRecord() {
    if (!window.confirm('确定重置本卷吗？本卷的六问、作答、自评和整份学习报告都会清空，无法恢复。建议先导出记录。')) return;
    const platformUrl = state.settings.platformUrl;
    state = freshState();
    state.settings.platformUrl = platformUrl;
    persist();
    if (dialog?.open) dialog.close();
    render();
    showToast('本卷学习记录已重置。');
  }

  function bindGlobalEvents() {
    $('#brandButton')?.addEventListener('click', () => { state.screen = 'cover'; persist(); render(); });
    $('#reportNavButton')?.addEventListener('click', () => {
      if (allComplete()) {
        state.screen = 'report';
        persist();
        render();
      } else {
        const remaining = questions.length - completedCount();
        showToast(remaining > 0 ? `还有 ${remaining} 道题未完成。做完整卷，再看学习报告。` : '先完成当前题的自评，再看学习报告。');
      }
    });
    $('#settingsButton')?.addEventListener('click', openSettings);
    $('#closeSettingsButton')?.addEventListener('click', () => dialog?.close());
    dialog?.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    $('#savePlatformButton')?.addEventListener('click', savePlatformUrl);
    $('#checkPlatformButton')?.addEventListener('click', checkPlatform);
    $('#exportRecordButton')?.addEventListener('click', exportRecord);
    $('#importRecordButton')?.addEventListener('click', () => { importInput.value = ''; importInput.click(); });
    $('#resetRecordButton')?.addEventListener('click', resetRecord);
    importInput?.addEventListener('change', () => {
      const file = importInput.files?.[0];
      if (file) importRecordFile(file);
    });
  }

  /* ────────────────────────────────── Boot ────────────────────────────────── */

  function init() {
    state = loadState();
    if (state.screen === 'report' && !allComplete()) state.screen = 'practice';
    if (state.screen === 'practice' && !state.startedAt) state.startedAt = nowIso();
    if (state.screen === 'report' && allComplete() && !state.completedAt) state.completedAt = state.updatedAt || nowIso();
    bindGlobalEvents();
    render();
    if (!storageAvailable) {
      const warning = document.getElementById('storageWarning');
      if (warning) warning.hidden = false;
    }
  }

  init();
})();
