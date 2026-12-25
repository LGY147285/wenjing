import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Check, CircleAlert, CloudUpload, FileText, FileUp,
  Image as ImageIcon, Info, LoaderCircle, RefreshCw, ShieldCheck, Sparkles, WandSparkles
} from 'lucide-react';
import { ApiError, api } from '../api';
import { useToast } from '../components/Toast';
import ExamContentEditor from '../components/ExamContentEditor';
import type { AISettingsStatus, Exam } from '../types';

type Step = 'source' | 'confirm' | 'extracting' | 'review';
type SourceMode = 'file' | 'paste';

const ACCEPT = '.pdf,.docx,.txt,.md,.markdown,.html,.htm,.png,.jpg,.jpeg,.webp';
const SUBJECTS = ['数学', '语文', '英语', '物理', '化学', '生物', '历史', '地理', '政治'];
const GRADES = ['小学', '初一', '初二', '初三', '高一', '高二', '高三', '大学先修', '未指定'];
const PROVIDER_LABELS: Record<string, string> = { deepseek: 'DeepSeek', openai: 'OpenAI', custom: '自定义服务' };

const PROCESS_MESSAGES = [
  '正在逐题理解题意，不急着写答案……',
  '正在核对条件、选项与可能的标准答案……',
  '正在把解题思路拆成可以复问的步骤……',
  '正在为六个问题准备可对应的知识点锚点……',
  '最后检查一遍题目顺序与分值……',
];

function prettyFileName(name: string) {
  return name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
}

function StepIndicator({ step }: { step: Step }) {
  const current = step === 'source' ? 0 : step === 'confirm' ? 1 : step === 'review' ? 2 : 2;
  const items = [
    { label: '上传试卷', caption: '文件或文字' },
    { label: '核对原文', caption: '补全试卷信息' },
    { label: '拆题与生成', caption: '核对后生成 HTML' },
  ];
  return (
    <ol className="import-step-indicator" aria-label="导入步骤">
      {items.map((item, index) => (
        <li key={item.label} className={`${index === current ? 'is-current' : ''}${index < current ? ' is-done' : ''}${step === 'extracting' && index === current ? ' is-working' : ''}`} aria-current={index === current ? 'step' : undefined}>
          <span className="import-step-no">{index < current ? <Check size={14} /> : String(index + 1).padStart(2, '0')}</span>
          <span><strong>{item.label}</strong><small>{item.caption}</small></span>
        </li>
      ))}
    </ol>
  );
}

function StepHeading({ overline, title, description }: { overline: string; title: string; description: string }) {
  return (
    <div className="import-heading">
      <span className="eyebrow"><i /> {overline}</span>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  );
}

function AIStatusPanel({ settings }: { settings: AISettingsStatus | null }) {
  if (!settings) {
    return (
      <div className="ai-status-panel ai-status-loading">
        <LoaderCircle size={18} className="spin" /><div><strong>正在读取 AI 设置…</strong><p>不影响本地试卷库的使用。</p></div>
      </div>
    );
  }
  if (settings.configured) {
    return (
      <div className="ai-status-panel ai-status-ready">
        <Sparkles size={18} />
        <div>
          <strong>AI 拆题已就绪</strong>
          <p>{PROVIDER_LABELS[settings.provider] || 'OpenAI 兼容服务'} · <code>{settings.model}</code></p>
        </div>
        <Link to="/settings" className="text-link">查看设置 <ArrowUpRight size={13} /></Link>
      </div>
    );
  }
  return (
    <div className="ai-status-panel ai-status-off">
      <CircleAlert size={18} />
      <div>
        <strong>还没有配置 AI</strong>
        <p>可以先按规则拆分题干，再手动补齐答案；也可以先配置 API，得到完整的答案、解析和评估锚点。</p>
      </div>
      <Link to="/settings" className="text-link">去配置 <ArrowUpRight size={13} /></Link>
    </div>
  );
}

export default function ImportPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const answerInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>('source');
  const [sourceMode, setSourceMode] = useState<SourceMode>('file');
  const [text, setText] = useState('');
  const [answerText, setAnswerText] = useState('');
  const [showAnswer, setShowAnswer] = useState(false);
  const [examFiles, setExamFiles] = useState<File[]>([]);
  const [answerName, setAnswerName] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [sourceError, setSourceError] = useState('');
  const [settings, setSettings] = useState<AISettingsStatus | null>(null);
  const [meta, setMeta] = useState({ title: '', subject: '', grade: '', durationMinutes: 30 });
  const [draft, setDraft] = useState<Exam | null>(null);
  const [extractMode, setExtractMode] = useState<'ai' | 'rule' | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [extractError, setExtractError] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [saving, setSaving] = useState(false);
  const [processIndex, setProcessIndex] = useState(0);

  useEffect(() => {
    document.title = '导入试卷 · 问径';
    api.getSettings().then(setSettings).catch(() => setSettings({ configured: false, provider: '', baseUrl: '', model: '', keyHint: '', hasKey: false, visionModel: '' }));
  }, []);

  useEffect(() => {
    if (step !== 'extracting') { setProcessIndex(0); return; }
    const timer = window.setInterval(() => setProcessIndex((value) => (value + 1) % PROCESS_MESSAGES.length), 4200);
    return () => window.clearInterval(timer);
  }, [step]);

  const textLength = useMemo(() => text.replace(/\s/g, '').length, [text]);
  const fileSummary = examFiles.length > 0 ? (examFiles.length === 1 ? examFiles[0].name : `${examFiles.length} 个文件`) : '';

  async function readExamFiles(files: File[]) {
    if (!files.length) return;
    if (files.length > 8) { setUploadError('一次最多上传 8 个文件。多页试卷可以按页上传。'); return; }
    setUploading(true);
    setUploadError('');
    setSourceError('');
    const collected: string[] = [];
    const names: string[] = [];
    try {
      for (const file of files) {
        const result = await api.uploadFile(file);
        collected.push(result.text);
        names.push(result.fileName);
        if (result.warning) toast(result.warning, 'default');
      }
      const merged = collected.join('\n\n');
      setExamFiles(files);
      setText(merged);
      setSourceMode('file');
      if (!meta.title && names[0]) setMeta((current) => ({ ...current, title: prettyFileName(names[0]) }));
      toast(`已读取 ${files.length} 个文件，共 ${merged.replace(/\s/g, '').length.toLocaleString()} 字。`, 'success');
    } catch (reason) {
      const message = reason instanceof ApiError ? reason.message : '文件读取失败，请换一个文件。';
      setUploadError(message);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  function onFileInput(files: FileList | null) {
    if (!files) return;
    void readExamFiles(Array.from(files));
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    if (event.dataTransfer.files.length) void readExamFiles(Array.from(event.dataTransfer.files));
  }

  function onDropKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      fileInput.current?.click();
    }
  }

  async function readAnswerFile(file: File | undefined) {
    if (!file) return;
    try {
      const result = await api.uploadFile(file);
      setAnswerText(result.text);
      setAnswerName(result.fileName);
      setShowAnswer(true);
      toast(`已读取答案文件，共 ${result.text.replace(/\s/g, '').length.toLocaleString()} 字。`, 'success');
    } catch (reason) {
      setUploadError(reason instanceof Error ? reason.message : '答案文件读取失败。');
    } finally {
      if (answerInput.current) answerInput.current.value = '';
    }
  }

  function continueToConfirm() {
    if (!text.trim()) { setSourceError('先把试卷的文字放进来，我们才能开始拆题。'); return; }
    if (textLength < 12) { setSourceError('这份文字太短了，至少需要包含一道题的内容。'); return; }
    setSourceError('');
    setStep('confirm');
    window.requestAnimationFrame(() => window.scrollTo(0, 0));
  }

  async function startExtraction() {
    if (!text.trim()) { setExtractError('试卷文字为空。'); return; }
    if (!meta.title.trim()) { setExtractError('请先给这张试卷起一个标题。'); return; }
    setExtractError('');
    setStep('extracting');
    window.scrollTo(0, 0);
    try {
      const result = await api.extractExam({ text, answerText, meta });
      setDraft(result.exam);
      setExtractMode(result.mode);
      setWarnings(result.warnings || []);
      setStep('review');
      window.scrollTo(0, 0);
    } catch (reason) {
      const message = reason instanceof ApiError ? reason.message : '拆题遇到问题，请稍后重试。';
      setExtractError(message);
      setStep('confirm');
      window.scrollTo(0, 0);
    }
  }

  function validateForSave(exam: Exam | null): string[] {
    if (!exam) return ['还没有可以保存的试卷。'];
    const issues: string[] = [];
    if (!exam.title.trim()) issues.push('缺少试卷标题');
    if (!exam.questions.length) issues.push('试卷里还没有题目');
    exam.questions.forEach((question, index) => {
      const no = index + 1;
      if (!question.stem.trim()) issues.push(`第 ${no} 题缺题干`);
      if (!question.answer.trim()) issues.push(`第 ${no} 题缺标准答案`);
      if (['single', 'multiple'].includes(question.type) && question.options.length === 0) issues.push(`第 ${no} 题缺选项`);
    });
    return issues;
  }

  async function saveExam() {
    if (!draft || saving) return;
    const issues = validateForSave(draft);
    if (issues.length) {
      setReviewError(`还不能生成：${issues.slice(0, 4).join('；')}${issues.length > 4 ? ' 等' : ''}。请补全后再试。`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setReviewError('');
    setSaving(true);
    try {
      const cleaned = { ...draft, totalPoints: draft.questions.reduce((sum, question) => sum + Number(question.points || 0), 0) };
      const result = await api.createExam(cleaned);
      toast('离线练习册已生成，可以开始练习了。', 'success');
      navigate(`/exam/${result.exam.id}`, { state: { justCreated: true } });
    } catch (reason) {
      setReviewError(reason instanceof Error ? reason.message : '保存失败，请稍后再试。');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  }

  function resetToSource() {
    setStep('source');
    setExtractError('');
    setReviewError('');
  }

  return (
    <div className="page import-page">
      <div className="page-topline">
        <Link to="/" className="back-link"><ArrowLeft size={14} /> 学习台</Link>
        <span className="page-kicker"><span className="kicker-dot" /> 新建试卷 <i>/</i> IMPORT</span>
      </div>

      <StepIndicator step={step} />

      {step === 'source' && (
        <>
          <StepHeading overline="START WITH A PAPER" title="把你的试卷，交给问径。" description="可以是一份 PDF、一份 Word、一张试卷照片，或者直接粘贴文字。只需要上传一次，之后整份练习册都可以离线使用。" />
          {uploadError && <div className="notice notice-error" role="alert"><CircleAlert size={17} /><p>{uploadError}</p></div>}
          <div className="import-source-layout">
            <section className="import-card">
              <div className="mode-tabs" role="tablist" aria-label="输入方式">
                <button type="button" role="tab" aria-selected={sourceMode === 'file'} className={sourceMode === 'file' ? 'is-active' : ''} onClick={() => { setSourceMode('file'); setSourceError(''); }}>
                  <CloudUpload size={17} aria-hidden="true" /> 上传文件
                </button>
                <button type="button" role="tab" aria-selected={sourceMode === 'paste'} className={sourceMode === 'paste' ? 'is-active' : ''} onClick={() => { setSourceMode('paste'); setSourceError(''); }}>
                  <FileText size={17} aria-hidden="true" /> 粘贴文字
                </button>
              </div>

              {sourceMode === 'file' ? (
                <div className="source-pane">
                  <input ref={fileInput} className="sr-only" type="file" accept={ACCEPT} multiple onChange={(event) => onFileInput(event.target.files)} aria-label="选择试卷文件" />
                  <div
                    className={`upload-zone${dragActive ? ' is-dragging' : ''}${uploading ? ' is-uploading' : ''}${examFiles.length ? ' has-files' : ''}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => { if (!uploading) fileInput.current?.click(); }}
                    onKeyDown={onDropKey}
                    onDragOver={(event) => { event.preventDefault(); if (!uploading) setDragActive(true); }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={onDrop}
                    aria-label="点击选择文件，或将试卷拖到这里"
                    aria-busy={uploading}
                  >
                    <span className="upload-icon">{uploading ? <LoaderCircle className="spin" size={26} /> : examFiles.length ? <Check size={26} /> : <FileUp size={26} />}</span>
                    {uploading ? (
                      <><strong>正在读取试卷文字…</strong><p>{examFiles.length ? '继续读取中。' : '文字较长的 PDF 可能需要几秒钟。'}</p></>
                    ) : examFiles.length ? (
                      <>
                        <strong>{fileSummary}</strong>
                        <p>已读取约 {textLength.toLocaleString()} 字。点击这里可以重新选择文件。</p>
                        <div className="file-chips">{examFiles.slice(0, 4).map((file) => <span key={`${file.name}-${file.size}`}>{file.name}</span>)}{examFiles.length > 4 && <span>+{examFiles.length - 4}</span>}</div>
                      </>
                    ) : (
                      <>
                        <strong>把试卷拖到这里，或点击选择</strong>
                        <p>支持 PDF、DOCX、TXT、Markdown、HTML，以及 JPG / PNG / WebP 试卷照片。</p>
                        <span className="upload-limit">单个文件不超过 30 MB · 多页照片可一次选择</span>
                      </>
                    )}
                  </div>

                  <button type="button" className="answer-toggle" onClick={() => setShowAnswer((value) => !value)} aria-expanded={showAnswer}>
                    <span>{showAnswer ? '−' : '+'}</span> 有独立的答案或解析文件？<small>可选</small>
                  </button>
                  {showAnswer && (
                    <div className="answer-file-box">
                      <input ref={answerInput} className="sr-only" type="file" accept={ACCEPT} onChange={(event) => void readAnswerFile(event.target.files?.[0])} aria-label="选择答案文件" />
                      <div className="answer-file-row">
                        <div><strong>{answerName || '还没有选择答案文件'}</strong><p>按题号对应到试卷。也可以直接在下面粘贴或修改。</p></div>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => answerInput.current?.click()}>选择答案文件</button>
                      </div>
                      <textarea className="input textarea textarea-small" rows={4} value={answerText} onChange={(event) => setAnswerText(event.target.value)} placeholder="【答案 / 解析】按题号粘贴在这里，例如：\n1. B  2. A  3. y=x …" />
                    </div>
                  )}
                </div>
              ) : (
                <div className="source-pane">
                  <label htmlFor="pastedExam" className="field-label"><span>试卷文字</span><small>{textLength.toLocaleString()} 字</small></label>
                  <textarea id="pastedExam" className="input textarea paste-area" rows={16} value={text} onChange={(event) => { setText(event.target.value); setSourceError(''); }} placeholder={'把试卷题目按顺序粘贴在这里，例如：\n\n1. 函数 f(x)=x³−3x 的单调递减区间是（　　）\nA. (−∞,−1)　B. (−1,1)　C. (1,+∞)　D. (−∞,1)\n\n2. 若函数 f(x)=ln x+ax 在 (0,+∞) 上单调递增，则…'} />
                  <button type="button" className="answer-toggle" onClick={() => setShowAnswer((value) => !value)} aria-expanded={showAnswer}>
                    <span>{showAnswer ? '−' : '+'}</span> 同时粘贴答案或解析<small>可选</small>
                  </button>
                  {showAnswer && (
                    <textarea className="input textarea textarea-small" rows={5} value={answerText} onChange={(event) => setAnswerText(event.target.value)} placeholder="按题号粘贴答案与解析，帮助拆题时更准确地对应。" aria-label="答案或解析文字" />
                  )}
                </div>
              )}

              {sourceError && <p className="inline-error" role="alert"><CircleAlert size={15} /> {sourceError}</p>}
              <div className="import-card-actions">
                <span className="import-helper">{text.trim() ? `已准备好 ${textLength.toLocaleString()} 字` : '上传或粘贴后，下一步会先让你核对原文'}</span>
                <button type="button" className="btn btn-primary" onClick={continueToConfirm} disabled={uploading || !text.trim()}>
                  下一步：核对原文 <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </section>

            <aside className="import-aside">
              <AIStatusPanel settings={settings} />
              <div className="aside-card">
                <span className="eyebrow"><i /> BEFORE YOU START</span>
                <h3>接下来会发生什么</h3>
                <ol className="aside-steps">
                  <li><b>01</b><div><strong>先核对文字</strong><p>可以改标题、学科和建议用时，也可以直接修正识别出的题干。</p></div></li>
                  <li><b>02</b><div><strong>逐题拆出答案与思路</strong><p>AI 会补上答案、解析、知识点、思路步骤和易错点；你可以在生成前逐题编辑。</p></div></li>
                  <li><b>03</b><div><strong>得到一份离线 HTML</strong><p>拿去任何浏览器都能用。每次六问和作答都留在本地，不会上传到服务器。</p></div></li>
                </ol>
              </div>
              <div className="aside-card aside-privacy">
                <ShieldCheck size={18} />
                <div><h3>你的试卷内容去哪里？</h3><p>文件只在本机的问径服务中处理。只有配置了 AI 并选择拆题时，文字才会发送给你填写的 AI 服务商。API Key 只保存在本机。</p></div>
              </div>
              <Link to="/" className="aside-demo-link">没有现成的卷子？先打开示例卷看看 <ArrowUpRight size={14} /></Link>
            </aside>
          </div>
        </>
      )}

      {step === 'confirm' && (
        <>
          <StepHeading overline="CHECK THE TEXT" title="先对一遍原文。" description="拆题之前，确认文字没有漏页、错行。标题、学科和建议用时会影响练习册封面和报告。" />
          {extractError && <div className="notice notice-error" role="alert"><CircleAlert size={17} /><p>{extractError}</p></div>}
          <div className="confirm-layout">
            <section className="import-card confirm-text-card">
              <div className="card-header-row">
                <label htmlFor="confirmText" className="field-label"><span>试卷原文</span><small>{textLength.toLocaleString()} 字 · 可继续编辑</small></label>
                {examFiles.length > 0 && <span className="file-badge"><FileText size={13} /> {fileSummary}</span>}
              </div>
              <textarea id="confirmText" className="input textarea confirm-textarea" value={text} onChange={(event) => setText(event.target.value)} aria-describedby="confirmTextHint" />
              <p className="input-hint" id="confirmTextHint">拆题会以这里的文字为准。如果识别结果有错行，先在这里修正，再开始。</p>
              {answerText.trim() && (
                <details className="confirm-answer" open>
                  <summary>独立答案 / 解析 <small>{answerText.replace(/\s/g, '').length.toLocaleString()} 字</small></summary>
                  <textarea className="input textarea textarea-small" rows={5} value={answerText} onChange={(event) => setAnswerText(event.target.value)} aria-label="答案或解析文字" />
                </details>
              )}
            </section>

            <aside className="confirm-aside">
              <section className="import-card confirm-meta-card">
                <div className="card-header-row"><span className="eyebrow"><i /> PAPER DETAILS</span><span className="optional-note">之后也能修改</span></div>
                <label className="field-label" htmlFor="examTitle"><span>试卷标题</span></label>
                <input id="examTitle" className="input" value={meta.title} onChange={(event) => setMeta({ ...meta, title: event.target.value })} placeholder="例：导数与单调性 · 阶段诊断卷" />
                <div className="form-grid-2">
                  <div><label className="field-label" htmlFor="examSubject"><span>学科</span></label><input id="examSubject" className="input" list="subject-list" value={meta.subject} onChange={(event) => setMeta({ ...meta, subject: event.target.value })} placeholder="如 数学" /><datalist id="subject-list">{SUBJECTS.map((item) => <option key={item} value={item} />)}</datalist></div>
                  <div><label className="field-label" htmlFor="examGrade"><span>年级</span></label><input id="examGrade" className="input" list="grade-list" value={meta.grade} onChange={(event) => setMeta({ ...meta, grade: event.target.value })} placeholder="如 高二" /><datalist id="grade-list">{GRADES.map((item) => <option key={item} value={item} />)}</datalist></div>
                </div>
                <label className="field-label" htmlFor="examDuration"><span>建议时长（分钟）</span></label>
                <input id="examDuration" className="input" type="number" min={1} max={600} value={meta.durationMinutes} onChange={(event) => setMeta({ ...meta, durationMinutes: Math.max(1, Number(event.target.value) || 1) })} />
                <div className="confirm-ai-note"><AIStatusPanel settings={settings} /></div>
                {!settings?.configured && (
                  <p className="rule-mode-note"><Info size={14} /> 未配置 AI 时会用规则拆分：只会识别题号和选项，不会自动求解或生成评估锚点。拆分后仍可手动编辑。</p>
                )}
              </section>
              <div className="confirm-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setStep('source')}><ArrowLeft size={15} /> 返回上传</button>
                <button type="button" className="btn btn-primary" onClick={startExtraction} disabled={!text.trim() || !meta.title.trim()}>
                  {settings?.configured ? <>用 AI 拆题 <WandSparkles size={16} /></> : <>按规则拆题 <ArrowRight size={16} /></>}
                </button>
              </div>
              <p className="confirm-footnote">拆题完成后，你会看到每一道题并可以逐题修改；确认无误才会真正保存。</p>
            </aside>
          </div>
        </>
      )}

      {step === 'extracting' && (
        <section className="extracting-view" aria-live="polite">
          <div className="extracting-orbit" aria-hidden="true"><span /><span /><span /><Sparkles size={24} /></div>
          <span className="eyebrow"><i /> BUILDING YOUR WORKBOOK</span>
          <h1>正在把这张卷子，<br />整理成一份练习册。</h1>
          <p className="extracting-message">{PROCESS_MESSAGES[processIndex]}</p>
          <div className="extracting-progress"><i /></div>
          <p className="extracting-note">{settings?.configured ? `AI（${settings.model}）正在逐题生成答案、解析与六问锚点，可能需要几十秒。请不要关闭页面。` : '正在用规则识别题号、题干与选项……'}</p>
          <div className="extracting-steps">
            <span><Check size={14} /> 已读取原文</span><span>核对信息</span><span>逐题整理</span><span>生成练习册</span>
          </div>
        </section>
      )}

      {step === 'review' && draft && (
        <>
          <div className="review-heading-row">
            <StepHeading overline="ONE LAST CHECK" title="拆题完成，核对一下。" description="这是生成练习册前的最后一步。题干、答案、解析和评估锚点都可以编辑；确认无误后点击「生成离线练习册」。" />
            <div className="review-mode-badge"><span className={extractMode === 'ai' ? 'is-ai' : 'is-rule'}>{extractMode === 'ai' ? <><Sparkles size={14} /> AI 拆题</> : <><FileText size={14} /> 规则拆分</>}</span><small>{draft.questions.length} 题 · {draft.questions.reduce((sum, question) => sum + Number(question.points || 0), 0)} 分</small></div>
          </div>

          {warnings.length > 0 && (
            <div className="notice notice-warning" role="status">
              <CircleAlert size={18} />
              <div><strong>拆题时留下了这些提醒</strong><ul>{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></div>
            </div>
          )}
          {reviewError && <div className="notice notice-error" role="alert"><CircleAlert size={17} /><p>{reviewError}</p></div>}

          <ExamContentEditor exam={draft} onChange={setDraft} />

          <div className="review-actions-bar">
            <div>
              <button type="button" className="btn btn-text" onClick={() => setStep('confirm')}><ArrowLeft size={15} /> 返回原文</button>
              <button type="button" className="btn btn-text" onClick={resetToSource}><RefreshCw size={14} /> 换一张试卷</button>
            </div>
            <div className="review-actions-main">
              <span>确认后，将生成可下载的离线 HTML。</span>
              <button type="button" className="btn btn-primary btn-lg" onClick={saveExam} disabled={saving}>
                {saving ? <><LoaderCircle size={17} className="spin" /> 正在生成…</> : <>生成离线练习册 <ArrowRight size={17} /></>}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
