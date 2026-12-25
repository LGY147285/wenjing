import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from 'lucide-react';
import type { ApproachStep, Exam, KnowledgePoint, Question, QuestionType } from '../types';

const TYPE_LABELS: Record<QuestionType, string> = {
  single: '单选题',
  multiple: '多选题',
  truefalse: '判断题',
  fill: '填空题',
  solution: '解答题',
};

const TYPE_OPTIONS: { value: QuestionType; label: string }[] = [
  { value: 'single', label: '单选题' },
  { value: 'multiple', label: '多选题' },
  { value: 'truefalse', label: '判断题' },
  { value: 'fill', label: '填空题' },
  { value: 'solution', label: '解答题' },
];

function newQuestion(): Question {
  return {
    id: `manual-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    number: 1,
    type: 'fill',
    stem: '',
    options: [],
    answer: '',
    acceptableAnswers: [],
    explanation: '',
    knowledgePoints: [],
    approach: [],
    pitfalls: [],
    check: '',
    difficulty: '中档',
    estimatedMinutes: 2,
    points: 10,
    answerPending: true,
  };
}

function optionsToLines(question: Question) {
  return question.options.map((option) => `${option.label}. ${option.text}`).join('\n');
}

function linesToOptions(value: string) {
  return value.split('\n').map((line) => line.trim()).filter(Boolean).map((line, index) => {
    const match = line.match(/^([A-Ha-h])\s*[.、．:：)）]\s*(.*)$/);
    return match
      ? { label: match[1].toUpperCase(), text: match[2].trim() }
      : { label: String.fromCharCode(65 + index), text: line };
  }).filter((option) => option.text);
}

function splitParts(line: string, count: number) {
  const parts = line.split(/[｜|]/).map((part) => part.trim());
  return Array.from({ length: count }, (_, index) => parts[index] || '');
}

function keywordsFromText(value: string) {
  return value.split(/[,，、;；]/).map((item) => item.trim()).filter(Boolean);
}

function knowledgeToLines(points: KnowledgePoint[]) {
  return points.map((point) => `${point.name}｜${point.summary}｜${point.keywords.join('，')}`).join('\n');
}
function linesToKnowledge(value: string): KnowledgePoint[] {
  return value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const [name, summary, keywords] = splitParts(line, 3);
    return { name: name || '核心知识', summary: summary || '', keywords: keywordsFromText(keywords) };
  });
}
function approachToLines(steps: ApproachStep[]) {
  return steps.map((step) => `${step.title}｜${step.detail}｜${step.keywords.join('，')}`).join('\n');
}
function linesToApproach(value: string): ApproachStep[] {
  return value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const [title, detail, keywords] = splitParts(line, 3);
    return { title: title || '思路要点', detail: detail || title || '', keywords: keywordsFromText(keywords) };
  });
}
function pitfallsToLines(question: Question) {
  return question.pitfalls.map((item) => `${item.title}｜${item.detail}`).join('\n');
}
function linesToPitfalls(value: string) {
  return value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const [title, detail] = splitParts(line, 2);
    return { title: title || '易错提醒', detail: detail || title || '' };
  });
}

function FieldLabel({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return <label className="field-label"><span>{children}</span>{hint && <small>{hint}</small>}</label>;
}

function QuestionEditor({
  question,
  index,
  onChange,
  onDelete,
}: {
  question: Question;
  index: number;
  onChange: (next: Question) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const isChoice = ['single', 'multiple', 'truefalse'].includes(question.type);
  const patch = (partial: Partial<Question>) => onChange({ ...question, ...partial });

  function changeType(type: QuestionType) {
    const next: Partial<Question> = { type };
    if (!['single', 'multiple', 'truefalse'].includes(type)) next.options = [];
    patch(next);
  }

  function changeAnswer(answer: string) {
    patch({
      answer,
      answerPending: !answer.trim() && question.type !== 'solution',
      acceptableAnswers: answer.trim() && !question.acceptableAnswers.includes(answer.trim())
        ? [...question.acceptableAnswers, answer.trim()] : question.acceptableAnswers,
    });
  }

  return (
    <article className={`editor-question${editing ? ' is-editing' : ''}`}>
      <header className="editor-question-head">
        <div className="editor-question-id">
          <span className="question-number-badge">{String(index + 1).padStart(2, '0')}</span>
          <div>
            <div className="editor-question-tags">
              <span className="mini-tag">{TYPE_LABELS[question.type]}</span>
              <span className="mini-tag mini-tag-ghost">{question.difficulty}</span>
              {(!question.answer || question.answerPending) && <span className="mini-tag mini-tag-warn">答案待补</span>}
            </div>
            <p className="editor-question-stem">{question.stem || '（还没有题干）'}</p>
          </div>
        </div>
        <div className="editor-question-actions">
          <span className="editor-points">{question.points} 分</span>
          <button type="button" className="small-icon-button" onClick={() => setEditing((value) => !value)} aria-label={editing ? `收起第 ${index + 1} 题的编辑` : `编辑第 ${index + 1} 题`} title={editing ? '完成编辑' : '编辑题目'}>
            {editing ? <Check size={16} /> : <Pencil size={15} />}
          </button>
          <button type="button" className="small-icon-button small-icon-button-danger" onClick={onDelete} aria-label={`删除第 ${index + 1} 题`} title="删除此题">
            <Trash2 size={15} />
          </button>
        </div>
      </header>

      {!editing && (
        <div className="editor-question-preview">
          {isChoice && question.options.length > 0 && (
            <ul className="editor-options-preview">
              {question.options.map((option) => (
                <li key={`${option.label}-${option.text}`}><b>{option.label}</b><span>{option.text}</span></li>
              ))}
            </ul>
          )}
          <div className="editor-answer-preview">
            <span>标准答案</span>
            <strong>{question.answer || '待补充'}</strong>
          </div>
          {question.knowledgePoints.length > 0 && (
            <div className="editor-kp-preview">
              {question.knowledgePoints.slice(0, 4).map((point) => <span key={point.name}>{point.name}</span>)}
              {question.knowledgePoints.length > 4 && <span>+{question.knowledgePoints.length - 4}</span>}
            </div>
          )}
          {question.explanation && (
            <details className="editor-explanation-preview">
              <summary>查看解析</summary>
              <p>{question.explanation}</p>
            </details>
          )}
        </div>
      )}

      {editing && (
        <div className="editor-question-form">
          <div className="editor-form-row editor-form-row-3">
            <div>
              <FieldLabel>题型</FieldLabel>
              <select className="input select-input" aria-label="题型" value={question.type} onChange={(event) => changeType(event.target.value as QuestionType)}>
                {TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </div>
            <div>
              <FieldLabel>难度</FieldLabel>
              <select className="input select-input" aria-label="难度" value={question.difficulty} onChange={(event) => patch({ difficulty: event.target.value as Question['difficulty'] })}>
                <option value="基础">基础</option><option value="中档">中档</option><option value="提高">提高</option>
              </select>
            </div>
            <div className="editor-number-fields">
              <div><FieldLabel>分值</FieldLabel><input className="input" aria-label="分值" type="number" min={1} max={100} value={question.points} onChange={(event) => patch({ points: Math.max(1, Number(event.target.value) || 1) })} /></div>
              <div><FieldLabel>建议分钟</FieldLabel><input className="input" aria-label="建议分钟" type="number" min={1} max={180} value={question.estimatedMinutes} onChange={(event) => patch({ estimatedMinutes: Math.max(1, Number(event.target.value) || 1) })} /></div>
            </div>
          </div>

          <div>
            <FieldLabel hint="保留小问、换行和原始条件">题干</FieldLabel>
            <textarea className="input textarea" aria-label="题干" rows={3} value={question.stem} onChange={(event) => patch({ stem: event.target.value })} placeholder="输入完整题干" />
          </div>

          {isChoice && (
            <div>
              <FieldLabel hint="每行一个选项，如「A. 选项内容」">选项</FieldLabel>
              <textarea className="input textarea" aria-label="选项" rows={4} value={optionsToLines(question)} onChange={(event) => patch({ options: linesToOptions(event.target.value) })} placeholder={'A. 第一个选项\nB. 第二个选项'} />
            </div>
          )}

          <div className="editor-form-row editor-form-row-answer">
            <div>
              <FieldLabel hint={isChoice ? '只写选项字母，如 B 或 AC' : '标准答案'}>{isChoice ? '正确答案' : '标准答案'}</FieldLabel>
              <textarea className="input textarea" aria-label={isChoice ? '正确答案' : '标准答案'} rows={isChoice ? 1 : 2} value={question.answer} onChange={(event) => changeAnswer(event.target.value)} placeholder={isChoice ? 'B' : '输入标准答案'} />
            </div>
            <div>
              <FieldLabel hint="每行一个，可选">其他可接受答案</FieldLabel>
              <textarea className="input textarea textarea-small" aria-label="其他可接受答案" rows={isChoice ? 1 : 2} value={question.acceptableAnswers.filter((item) => item !== question.answer).join('\n')} onChange={(event) => patch({ acceptableAnswers: Array.from(new Set([question.answer, ...event.target.value.split('\n').map((item) => item.trim()).filter(Boolean)])) })} placeholder="例如：y = x" />
            </div>
          </div>

          <div>
            <FieldLabel hint="讲清楚「为什么」，而不只是步骤">解析</FieldLabel>
            <textarea className="input textarea" aria-label="解析" rows={5} value={question.explanation} onChange={(event) => patch({ explanation: event.target.value })} placeholder="写出完整、可核对的解析" />
          </div>

          <button type="button" className="advanced-toggle" onClick={() => setAdvancedOpen((value) => !value)} aria-expanded={advancedOpen}>
            {advancedOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />} 进阶：知识点、思路与易错锚点
            <span>用于提问与解析的本地匹配</span>
          </button>
          {advancedOpen && (
            <div className="advanced-block">
              <div>
                <FieldLabel hint="每行一条：名称｜一句话说明｜关键词，用逗号分隔">知识点</FieldLabel>
                <textarea className="input textarea textarea-code" aria-label="知识点" rows={4} value={knowledgeToLines(question.knowledgePoints)} onChange={(event) => patch({ knowledgePoints: linesToKnowledge(event.target.value) })} placeholder="导数符号与单调性｜f′(x) 的符号决定增减｜导数, 单调性, 符号, f′(x)" />
              </div>
              <div>
                <FieldLabel hint="每行一步：标题｜具体做法｜关键词，用逗号分隔">思路步骤</FieldLabel>
                <textarea className="input textarea textarea-code" aria-label="思路步骤" rows={5} value={approachToLines(question.approach)} onChange={(event) => patch({ approach: linesToApproach(event.target.value) })} placeholder={'先定目标｜求单调区间只需判断 f′(x) 的符号｜单调区间, 目标, f′(x)\n求导｜f′(x)=3x²−3｜求导, 3x²−3'} />
              </div>
              <div>
                <FieldLabel hint="每行一条：标题｜说明">易错提醒</FieldLabel>
                <textarea className="input textarea textarea-code" aria-label="易错提醒" rows={3} value={pitfallsToLines(question)} onChange={(event) => patch({ pitfalls: linesToPitfalls(event.target.value) })} placeholder="忘记因式分解｜3x²−3<0 不能直接写成 x<1" />
              </div>
              <div>
                <FieldLabel hint="可选">检验建议</FieldLabel>
                <textarea className="input textarea" aria-label="检验建议" rows={2} value={question.check} onChange={(event) => patch({ check: event.target.value })} placeholder="如何代回、举反例或检查边界" />
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export default function ExamContentEditor({
  exam,
  onChange,
}: {
  exam: Exam;
  onChange: (exam: Exam) => void;
}) {
  const totalPoints = exam.questions.reduce((sum, question) => sum + (Number(question.points) || 0), 0);

  function patchMeta(partial: Partial<Exam>) {
    onChange({ ...exam, ...partial });
  }
  function patchQuestion(index: number, next: Question) {
    const questions = exam.questions.map((question, i) => (i === index ? next : question));
    onChange({ ...exam, questions, totalPoints: questions.reduce((sum, question) => sum + (Number(question.points) || 0), 0) });
  }
  function deleteQuestion(index: number) {
    if (exam.questions.length <= 1) return;
    if (!window.confirm(`确定删除第 ${index + 1} 题吗？删除后无法恢复。`)) return;
    const questions = exam.questions.filter((_, i) => i !== index).map((question, i) => ({ ...question, number: i + 1 }));
    onChange({ ...exam, questions, totalPoints: questions.reduce((sum, question) => sum + (Number(question.points) || 0), 0) });
  }
  function addQuestion() {
    const question = newQuestion();
    question.number = exam.questions.length + 1;
    onChange({ ...exam, questions: [...exam.questions, question] });
  }

  return (
    <div className="exam-content-editor">
      <section className="editor-meta" aria-label="试卷信息">
        <div className="editor-meta-grid">
          <div className="editor-meta-title">
            <FieldLabel>试卷标题</FieldLabel>
            <input className="input input-title" value={exam.title} onChange={(event) => patchMeta({ title: event.target.value })} placeholder="给这张试卷起一个名字" />
          </div>
          <div><FieldLabel>学科</FieldLabel><input className="input" value={exam.subject} onChange={(event) => patchMeta({ subject: event.target.value })} placeholder="如 数学" /></div>
          <div><FieldLabel>年级</FieldLabel><input className="input" value={exam.grade} onChange={(event) => patchMeta({ grade: event.target.value })} placeholder="如 高二" /></div>
          <div><FieldLabel>建议时长（分钟）</FieldLabel><input className="input" type="number" min={1} max={600} value={exam.durationMinutes} onChange={(event) => patchMeta({ durationMinutes: Math.max(1, Number(event.target.value) || 1) })} /></div>
        </div>
        <div>
          <FieldLabel hint="一两句话，告诉学生这张卷子主要检查什么">试卷导语</FieldLabel>
          <textarea className="input textarea textarea-small" rows={2} value={exam.description} onChange={(event) => patchMeta({ description: event.target.value })} placeholder="围绕哪条主线？希望学生带走什么？" />
        </div>
      </section>

      <div className="editor-question-list-heading">
        <div><span className="eyebrow"><i /> QUESTIONS</span><h2>题目与解析 <small>{exam.questions.length} 题 · {totalPoints} 分</small></h2></div>
        <p>逐题核对题干、答案和解析。点右侧铅笔可以编辑，展开「进阶」可调整用于六问匹配的知识点与思路锚点。</p>
      </div>

      <div className="editor-question-list">
        {exam.questions.map((question, index) => (
          <QuestionEditor
            key={question.id}
            question={question}
            index={index}
            onChange={(next) => patchQuestion(index, next)}
            onDelete={() => deleteQuestion(index)}
          />
        ))}
      </div>
      <button type="button" className="add-question-button" onClick={addQuestion}>
        <Plus size={16} aria-hidden="true" /> 添加一道题
      </button>
    </div>
  );
}
