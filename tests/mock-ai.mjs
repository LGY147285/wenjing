import http from 'node:http';
import { demoExam } from '../server/sample/demo-exam.mjs';

const PORT = Number(process.env.MOCK_AI_PORT || 5999);
const calls = [];

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) });
  res.end(payload);
}

function reply(content, finishReason = 'stop') {
  return {
    id: 'mock-completion',
    object: 'chat.completion',
    model: 'mock-model',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finishReason }],
    usage: { prompt_tokens: 100, completion_tokens: 100, total_tokens: 200 }
  };
}

function canExtractFromImage(messages) {
  return messages.some((message) => Array.isArray(message.content) && message.content.some((part) => part?.type === 'image_url'));
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/calls') return json(res, 200, { calls });
  if (req.method === 'GET' && req.url === '/health') return json(res, 200, { ok: true, calls: calls.length });
  if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
    return json(res, 404, { error: { message: 'mock route not found' } });
  }
  let raw = '';
  for await (const chunk of req) raw += chunk;
  let body;
  try { body = JSON.parse(raw); } catch { return json(res, 400, { error: { message: 'invalid json' } }); }
  const messages = body.messages || [];
  const allText = messages.map((m) => typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).join('\n');
  const system = typeof messages[0]?.content === 'string' ? messages[0].content : '';
  let kind = 'ping';
  if (canExtractFromImage(messages)) kind = 'vision';
  else if (system.includes('中学学科教研员')) kind = 'extract';
  else if (system.includes('诊断学习过程')) kind = 'evaluate';
  else if (system.includes('整卷学习报告') || system.includes('学科学习教练')) kind = 'report';
  calls.push({ kind, at: new Date().toISOString(), chars: allText.length });

  if (kind === 'vision') {
    return json(res, 200, reply('1. 函数 f(x)=x³−3x 的单调递减区间是（ ）\nA. (−∞,−1) B. (−1,1) C. (1,+∞) D. (−∞,1)\n2. 若函数 f(x)=ln x+ax 在 (0,+∞) 上单调递增，则 a 的取值范围是？'));
  }
  if (kind === 'extract') {
    return json(res, 200, reply(JSON.stringify(demoExam)));
  }
  if (kind === 'evaluate') {
    return json(res, 200, reply(JSON.stringify({
      summary: '你的六问抓住了“导数符号”和“端点”两条关键线索。作答正确，但还可以把“为什么区间是开的”说得更具体。',
      knowledgeAssessment: [
        { name: '导数符号与单调性', level: '已建立', evidence: '你在第 2 个问题里主动追问了 f′(x)<0 与递减的关系。' },
        { name: '二次不等式求解', level: '正在形成', evidence: '第 3 个问题写了因式分解，但还没有提到两个根与数轴。' }
      ],
      thinkingAssessment: '你的思路有起点：先问“为什么求导”，再问“端点怎么处理”。如果能再补一句“先求导、因式分解、解不等式”，步骤会更完整。',
      strengths: ['能主动追问为什么，而不是只问答案', '注意到端点是否取到的问题'],
      gaps: ['检验环节只停留在口头上，没有写出代哪个数'],
      suggestions: ['重做时用 x=0 代入 f′(x) 验证符号', '把第 3 个问题补成“因式分解的三个步骤是什么？”'],
      encouragement: '你已经把“不会”问到了点子上，接下来只差把步骤说完整。'
    })));
  }
  if (kind === 'report') {
    return json(res, 200, reply(JSON.stringify({
      headline: '你已经会提问，下一步是把方法带出这张卷子。',
      overall: '五个学习信号比较均衡，整卷参考得分 100 分。你的六问能主动提到概念、思路、易错点和检验，说明你不仅在求答案，也在追踪自己的理解。下一步建议把这种问法迁移到一道没做过的题。',
      strengths: ['六问能同时照顾概念、思路与检验', '回答正确，且能用解析回应自己的疑问'],
      patterns: ['你经常用“为什么”追问，可以再试“如果条件变弱，结论还成立吗”', '提问已经比较具体，下一步是提高独立迁移的能力'],
      priorities: [
        { title: '把六问迁移到新题', why: '本卷五维信号较均衡，不适合只在同类题上反复练习。', action: '找一道同类型的新题，先写六问、再作答，最后对照解析。' }
      ],
      reviewPlan: [
        { when: '今天', task: '找一道同类新题，用六问法独立走一遍', minutes: 20 },
        { when: '明天', task: '回看本卷的检验题，把第 6 问改写成可操作的验证步骤', minutes: 15 },
        { when: '3 天后', task: '把本卷最有代表性的一题讲给同伴听，重点解释每一步为什么', minutes: 15 }
      ],
      closing: '先问得明白，再解得完整。下一次，从第六问开始。'
    })));
  }
  if (kind === 'ping') {
    return json(res, 200, reply('连接成功'));
  }
  return json(res, 200, reply('连接成功'));
});

server.listen(PORT, '127.0.0.1', () => console.log(`Mock AI listening on http://127.0.0.1:${PORT}/v1`));
