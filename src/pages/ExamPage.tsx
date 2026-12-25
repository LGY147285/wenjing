import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, Clock, CloudOff, Download, FileCode2,
  FileText, Info, Layers, LoaderCircle, Pencil, Play, ShieldCheck, Sparkles, Target, Trash2
} from 'lucide-react';
import { api } from '../api';
import { useToast } from '../components/Toast';
import type { ExamDetail, Question } from '../types';

const TYPE_LABELS: Record<string, string> = {
  single: '单选题', multiple: '多选题', truefalse: '判断题', fill: '填空题', solution: '解答题',
};
const SOURCE_LABELS: Record<string, string> = {
  sample: '示例卷', ai: 'AI 拆题', rule: '规则拆分', upload: '已导入',
};

function formatBytes(bytes: number) {
  if (!bytes) return '—';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
}

function QuestionPreview({ question, index }: { question: Question; index: number }) {
  return (
    <article className="paper-question">
      <header className="paper-question-head">
        <span className="paper-question-number">Q{String(index + 1).padStart(2, '0')}</span>
        <div className="paper-question-tags">
          <span className="mini-tag">{TYPE_LABELS[question.type] || '题目'}</span>
          <span className="mini-tag mini-tag-ghost">{question.difficulty}</span>
          {question.answerPending && <span className="mini-tag mini-tag-warn">答案待补</span>}
        </div>
        <span className="paper-question-points">{question.points} 分 · {question.estimatedMinutes} 分钟</span>
      </header>
      <div className="paper-question-stem">{question.stem}</div>
      {question.options.length > 0 && (
        <div className="paper-question-options">
          {question.options.map((option) => (
            <div key={option.label}><span>{option.label}</span><p>{option.text}</p></div>
          ))}
        </div>
      )}
      {question.knowledgePoints.length > 0 && (
        <div className="paper-question-kps">
          {question.knowledgePoints.map((point) => <span key={point.name}>{point.name}</span>)}
        </div>
      )}
      <details className="paper-question-details">
        <summary>查看答案、解析与六问锚点</summary>
        <div className="paper-question-detail-body">
          <div className="paper-answer"><span>标准答案</span><p>{question.answer || '待补充'}</p></div>
          <div><span className="detail-label">解析</span><p>{question.explanation}</p></div>
          {question.approach.length > 0 && (
            <ol className="paper-approach">{question.approach.map((step, stepIndex) => <li key={`${step.title}-${stepIndex}`}><b>{step.title}</b><span>{step.detail}</span></li>)}</ol>
          )}
        </div>
      </details>
    </article>
  );
}

function ExamSkeleton() {
  return (
    <div className="exam-detail-skeleton" aria-label="正在读取试卷">
      <div className="skeleton skeleton-title" />
      <div className="skeleton skeleton-hero-wide" />
      <div className="skeleton skeleton-line" />
      <div className="skeleton skeleton-line short" />
    </div>
  );
}

export default function ExamPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [exam, setExam] = useState<ExamDetail | null>(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [showCreated, setShowCreated] = useState(Boolean((location.state as { justCreated?: boolean } | null)?.justCreated));
  const [reloading, setReloading] = useState(false);

  async function load() {
    if (!id) return;
    setReloading(true);
    try {
      const result = await api.getExam(id);
      setExam(result.exam);
      setError('');
      document.title = `${result.exam.title} · 问径`;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '读取试卷失败。');
    } finally {
      setReloading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const uniqueKnowledge = useMemo(() => new Set(exam?.questions.flatMap((question) => question.knowledgePoints.map((point) => point.name)) || []).size, [exam]);

  async function removeExam() {
    if (!exam || deleting) return;
    if (!window.confirm(`确定删除《${exam.title}》吗？\n\n试卷和生成的离线 HTML 都会被删除。已经下载到电脑里的 HTML 文件不受影响。`)) return;
    setDeleting(true);
    try {
      await api.deleteExam(exam.id);
      toast('试卷已删除。', 'success');
      navigate('/');
    } catch (reason) {
      toast(reason instanceof Error ? reason.message : '删除失败，请重试。', 'error');
    } finally {
      setDeleting(false);
    }
  }

  if (!exam && error) {
    return (
      <div className="page exam-page">
        <div className="page-topline"><Link to="/" className="back-link"><ArrowLeft size={14} /> 学习台</Link></div>
        <div className="state-panel state-error" role="alert">
          <h2>没有打开这份试卷</h2>
          <p>{error}</p>
          <Link to="/" className="btn btn-primary">回到我的试卷</Link>
        </div>
      </div>
    );
  }

  if (!exam) {
    return <div className="page exam-page"><ExamSkeleton /></div>;
  }

  return (
    <div className="page exam-page">
      <div className="page-topline">
        <Link to="/" className="back-link"><ArrowLeft size={14} /> 我的试卷</Link>
        <span className="page-kicker"><span className="kicker-dot" /> 试卷详情 <i>/</i> EXAM DETAIL</span>
      </div>

      {showCreated && (
        <div className="notice notice-success created-notice" role="status">
          <span className="notice-icon"><Check size={17} /></span>
          <div><strong>离线练习册已经生成。</strong><p>你可以直接打开练习，或下载 HTML 文件保存到电脑上离线使用。</p></div>
          <button type="button" className="notice-close" onClick={() => setShowCreated(false)} aria-label="关闭提示">关闭</button>
        </div>
      )}

      {error && <div className="notice notice-error" role="alert"><p>{error}</p></div>}

      <header className="exam-hero">
        <div className="exam-hero-copy">
          <span className="eyebrow"><i /> {exam.subject} · {exam.grade} <span className="eyebrow-divider">/</span> {SOURCE_LABELS[exam.source] || '试卷'}</span>
          <h1>{exam.title}</h1>
          <p className="exam-description">{exam.description}</p>
          <div className="exam-meta-chips">
            <span><FileText size={14} /> {exam.questionCount} 道题</span>
            <span><Clock size={14} /> 建议 {exam.durationMinutes} 分钟</span>
            <span><Target size={14} /> {exam.totalPoints} 分</span>
            <span><Layers size={14} /> {uniqueKnowledge} 个知识点</span>
          </div>
          <div className="exam-hero-actions">
            <a className="btn btn-primary btn-lg" href={exam.workbook.url} target="_blank" rel="noreferrer">
              <Play size={17} fill="currentColor" aria-hidden="true" /> 开始六问练习 <ArrowUpRight size={17} aria-hidden="true" />
            </a>
            <a className="btn btn-secondary" href={exam.workbook.downloadUrl} download>
              <Download size={16} aria-hidden="true" /> 下载离线 HTML
            </a>
            <Link to={`/exam/${exam.id}/edit`} className="btn btn-text">
              <Pencil size={15} aria-hidden="true" /> 编辑试卷
            </Link>
          </div>
          <p className="exam-hero-note"><CloudOff size={14} /> 打开后不需要网络。练习进度与六问记录保存在那个页面的浏览器本地存储里。</p>
        </div>

        <aside className="workbook-preview" aria-label="离线练习册信息">
          <div className="workbook-preview-top"><span>OFFLINE WORKBOOK</span><span className="live-dot"><i /> 已生成</span></div>
          <div className="workbook-file-icon"><FileCode2 size={33} strokeWidth={1.4} /></div>
          <p className="workbook-file-name">问径 · 离线练习册</p>
          <p className="workbook-file-sub">单文件 HTML · 无需登录 · 无需服务器</p>
          <div className="workbook-file-meta">
            <div><span>文件大小</span><strong>{formatBytes(exam.workbook.bytes)}</strong></div>
            <div><span>更新于</span><strong>{formatDate(exam.updatedAt)}</strong></div>
          </div>
          <div className="workbook-stamp">六问</div>
        </aside>
      </header>

      <div className="exam-layout">
        <section className="paper-preview" aria-labelledby="paper-title">
          <div className="section-heading section-heading-tight">
            <div>
              <span className="eyebrow"><i /> PAPER PREVIEW</span>
              <h2 id="paper-title">题目预览</h2>
            </div>
            <p>试卷里的每一道题，都会先经历六问，再看到答案与解析。点开可以查看当前题目内容。</p>
          </div>
          <div className="paper-question-list">
            {exam.questions.map((question, index) => <QuestionPreview key={question.id} question={question} index={index} />)}
          </div>
        </section>

        <aside className="exam-aside">
          <section className="exam-aside-card exam-aside-how">
            <span className="eyebrow"><i /> HOW IT WORKS</span>
            <h3>这一册，怎么练？</h3>
            <ol>
              <li><span>01</span><div><strong>先写下六个问题</strong><p>不猜答案。写下卡住你的概念、条件、思路、陷阱和检验。</p></div></li>
              <li><span>02</span><div><strong>再独立作答</strong><p>六问已存好。提交后，你的每个问题会对应到解析的某一段。</p></div></li>
              <li><span>03</span><div><strong>收下整卷报告</strong><p>完成所有题目，得到学习信号、下一步建议和复习安排。</p></div></li>
            </ol>
          </section>
          <section className="exam-aside-card exam-aside-status">
            <div className="aside-status-line"><ShieldCheck size={17} /><span>你的学习记录</span></div>
            <p>练习时写下的六问、作答、自评和报告都留在这份 HTML 所在的浏览器里。你可以从练习册的「设置」导出 JSON 备份，换设备时再导入。</p>
          </section>
          <section className="exam-aside-card exam-aside-meta">
            <div><span>创建日期</span><strong>{formatDate(exam.createdAt)}</strong></div>
            <div><span>最近更新</span><strong>{formatDate(exam.updatedAt)}</strong></div>
            <div><span>出题来源</span><strong>{SOURCE_LABELS[exam.source] || '试卷'}</strong></div>
          </section>
          <section className="exam-aside-card exam-danger-card">
            <div><Trash2 size={16} /><h3>管理这张试卷</h3></div>
            <p>删除后，试卷与平台上的离线文件会被移除。已经下载到电脑上的 HTML 不受影响。</p>
            <button type="button" className="btn btn-quiet-danger btn-sm" onClick={removeExam} disabled={deleting}>
              {deleting ? <LoaderCircle size={15} className="spin" /> : <Trash2 size={15} />} {deleting ? '正在删除…' : '删除试卷'}
            </button>
          </section>
        </aside>
      </div>

      <footer className="exam-footer">
        <span>问径 WENJING</span><span>这张卷子，先问，再解。</span><span>Offline-ready</span>
      </footer>
    </div>
  );
}
