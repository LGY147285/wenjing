import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown, ArrowRight, ArrowUpRight, BookOpen, Clock, CloudOff, Download, FileText,
  Layers, Plus, ShieldCheck, Sparkles, Target
} from 'lucide-react';
import { api } from '../api';
import type { AISettingsStatus, ExamSummary } from '../types';

const sourceLabels: Record<string, string> = {
  sample: '示例卷',
  ai: 'AI 拆题',
  rule: '规则拆分',
  upload: '已导入',
};

function ExamCard({ exam }: { exam: ExamSummary }) {
  return (
    <article className="exam-card">
      <div className="exam-card-top">
        <span className="subject-chip">{exam.subject}</span>
        <span className={`source-tag source-${exam.source}`}>
          <i aria-hidden="true" /> {sourceLabels[exam.source] || '试卷'}
        </span>
      </div>
      {exam.source === 'rule' && <p className="exam-card-warning">规则拆分 · 答案与解析仍需核对</p>}
      <Link to={`/exam/${exam.id}`} className="exam-card-link">
        <h3>{exam.title}</h3>
        <p className="exam-card-desc">{exam.description}</p>
      </Link>
      <dl className="exam-card-meta">
        <div><dt><FileText size={13} /> 题目</dt><dd>{exam.questionCount} 题</dd></div>
        <div><dt><Clock size={13} /> 建议</dt><dd>{exam.durationMinutes} 分钟</dd></div>
        <div><dt><Target size={13} /> 分值</dt><dd>{exam.totalPoints} 分</dd></div>
      </dl>
      <div className="exam-card-bottom">
        <Link to={`/exam/${exam.id}`} className="exam-open-link">
          查看试卷 <ArrowRight size={14} aria-hidden="true" />
        </Link>
        {exam.hasWorkbook && (
          <a
            className="icon-action"
            href={`/api/exams/${exam.id}/workbook?download=1`}
            download
            aria-label={`下载《${exam.title}》离线练习册`}
            title="下载离线 HTML"
          >
            <Download size={16} />
          </a>
        )}
      </div>
    </article>
  );
}

function DashboardSkeleton() {
  return (
    <div className="dashboard-skeleton" aria-label="正在加载试卷库">
      <div className="skeleton skeleton-hero" />
      <div className="skeleton-grid">
        <div className="skeleton skeleton-card" />
        <div className="skeleton skeleton-card" />
        <div className="skeleton skeleton-card" />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [exams, setExams] = useState<ExamSummary[] | null>(null);
  const [settings, setSettings] = useState<AISettingsStatus | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = '学习台 · 问径';
    let active = true;
    Promise.all([api.listExams(), api.getSettings()])
      .then(([list, currentSettings]) => {
        if (!active) return;
        setExams(list.exams);
        setSettings(currentSettings);
      })
      .catch((reason: Error) => {
        if (!active) return;
        setError(reason.message || '读取试卷库失败。');
      });
    return () => { active = false; };
  }, []);

  const dateLabel = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());
  const totalQuestions = exams?.reduce((sum, exam) => sum + exam.questionCount, 0) || 0;
  const totalKnowledge = exams?.reduce((sum, exam) => sum + exam.knowledgePointCount, 0) || 0;

  return (
    <div className="page dashboard-page">
      <div className="page-topline">
        <span className="page-kicker"><span className="kicker-dot" /> 学习台 <i>/</i> STUDY DESK</span>
        <span className="page-date">{dateLabel}</span>
      </div>

      <section className="dash-hero" aria-labelledby="hero-title">
        <div className="dash-hero-copy">
          <span className="eyebrow"><i /> 先问，再解</span>
          <h1 id="hero-title">把一张试卷，<br />变成一条<span className="hero-accent">看得见</span><br className="hero-break-mobile" />的学习路径。</h1>
          <p className="hero-lead">
            上传一张卷子，问径会把它做成一份可以离线打开的 HTML 练习册。每道题先写下六个问题，再作答——你的问题会与答案解析逐一对应，变成可行动的学习建议。
          </p>
          <div className="hero-actions">
            <Link to="/import" className="btn btn-primary btn-lg">
              导入一张试卷 <ArrowUpRight size={18} aria-hidden="true" />
            </Link>
            <a href="#library" className="btn btn-text">
              先看看示例卷 <ArrowDown size={16} aria-hidden="true" />
            </a>
          </div>
          <div className="hero-trust">
            <span><ShieldCheck size={15} aria-hidden="true" /> 数据留在本机</span>
            <span><Sparkles size={15} aria-hidden="true" /> AI 可选接入</span>
            <span><CloudOff size={15} aria-hidden="true" /> 练习册离线可用</span>
          </div>
        </div>

        <div className="hero-visual" aria-hidden="true">
          <div className="hero-sheet hero-sheet-back">
            <span className="hero-sheet-back-label">ANSWER &amp; EXPLANATION</span>
            <div className="hero-sheet-back-lines"><i /><i /><i /><i /></div>
            <span className="hero-sheet-back-note">答案与解析，逐条回应</span>
          </div>
          <div className="hero-sheet hero-sheet-front">
            <div className="hero-sheet-head"><span>QUESTION 01</span><span>数学 · 5 题</span></div>
            <p className="hero-sheet-question">函数 f(x)=x³−3x 的单调递减区间是（　　）</p>
            <div className="hero-sheet-divider" />
            <span className="hero-sheet-eyebrow">在作答之前 · 写下六问</span>
            <ol className="hero-six-list">
              <li><i>01</i><span>为什么第一步要求导？</span></li>
              <li><i>02</i><span>f′(x)&lt;0 为什么对应递减？</span></li>
              <li><i>03</i><span>端点为什么取不到？</span></li>
              <li><i>04</i><span>最容易漏掉什么？</span></li>
              <li><i>05</i><span>怎样代一个数检验？</span></li>
              <li><i>06</i><span>换一个条件还成立吗？</span></li>
            </ol>
            <span className="hero-sheet-stamp">六问</span>
          </div>
          <span className="hero-visual-caption">先问 · 再答 · 对照 · 复盘</span>
        </div>
      </section>

      <section className="dash-stats" aria-label="学习概况">
        <div className="dash-stat">
          <span>试卷</span><strong>{exams ? exams.length : '—'}</strong><small>张</small>
        </div>
        <div className="dash-stat">
          <span>题目</span><strong>{exams ? totalQuestions : '—'}</strong><small>道</small>
        </div>
        <div className="dash-stat">
          <span>知识锚点</span><strong>{exams ? totalKnowledge : '—'}</strong><small>个</small>
        </div>
        <div className="dash-stat dash-stat-ai">
          <span>AI 拆题</span>
          <strong className={settings?.configured ? 'is-ready' : 'is-muted'}>
            <i aria-hidden="true" /> {settings?.configured ? '已就绪' : '未配置'}
          </strong>
          <Link to="/settings" className="text-link">去{settings?.configured ? '查看' : '配置'} <ArrowUpRight size={13} /></Link>
        </div>
      </section>

      <section className="library-section" id="library" aria-labelledby="library-title">
        <div className="section-heading">
          <div>
            <span className="eyebrow"><i /> EXAM LIBRARY</span>
            <h2 id="library-title">我的试卷</h2>
          </div>
          <p>示例卷可以直接体验。你导入的每一张试卷，都会成为一份属于自己的离线练习册。</p>
        </div>

        {error && (
          <div className="state-panel state-error" role="alert">
            <h3>试卷库加载失败</h3>
            <p>{error}</p>
            <button className="btn btn-secondary" type="button" onClick={() => window.location.reload()}>重新加载</button>
          </div>
        )}

        {!error && exams === null && <DashboardSkeleton />}

        {!error && exams !== null && exams.length === 0 && (
          <div className="state-panel state-empty">
            <span className="empty-seal"><BookOpen size={25} /></span>
            <h3>试卷库还是空的</h3>
            <p>导入第一张试卷：上传 PDF、Word、文字或试卷图片。问径会帮你把它变成可以离线练习的六问练习册。</p>
            <Link to="/import" className="btn btn-primary">导入第一张试卷 <ArrowUpRight size={16} /></Link>
          </div>
        )}

        {!error && exams !== null && exams.length > 0 && (
          <div className="exam-grid">
            {exams.map((exam) => <ExamCard key={exam.id} exam={exam} />)}
            <Link to="/import" className="exam-card exam-card-new">
              <span className="exam-new-icon"><Plus size={22} aria-hidden="true" /></span>
              <div>
                <h3>导入另一张试卷</h3>
                <p>支持 PDF、Word、TXT、Markdown、HTML 或图片</p>
              </div>
              <span className="exam-new-link">去导入 <ArrowUpRight size={15} aria-hidden="true" /></span>
            </Link>
          </div>
        )}
      </section>

      <section className="dash-method" aria-labelledby="dash-method-title">
        <div className="dash-method-head">
          <span className="eyebrow"><i /> THE SIX-QUESTION METHOD</span>
          <h2 id="dash-method-title">不是多写六句话，<br />而是把「不会」问清楚。</h2>
        </div>
        <div className="dash-method-steps">
          <div><span>01</span><h3>先写下六个问题</h3><p>读题后不急着算。把卡住你的概念、条件、思路、陷阱和检验方式写下来。</p></div>
          <div><span>02</span><h3>再独立作答</h3><p>六个问题被收好，但不会消失。现在只看题目，写出你能做到的部分。</p></div>
          <div><span>03</span><h3>让解析回应你的问题</h3><p>每一条疑问都会对应到答案解析里的一个位置，并标出对应的强与弱。</p></div>
          <div><span>04</span><h3>带着建议复习</h3><p>整卷完成之后，得到学习信号、下一步建议和一份不贪多的复习安排。</p></div>
        </div>
        <Link to="/guide" className="btn btn-text dash-method-link">看懂六问怎么用 <ArrowRight size={15} /></Link>
      </section>

      <footer className="dash-footer">
        <span>问径 WENJING</span>
        <span>先问，再解。一次只做一道题。</span>
        <span>把学习留下，而不是把答案抄走。</span>
      </footer>
    </div>
  );
}
