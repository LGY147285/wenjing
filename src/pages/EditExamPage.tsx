import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, CircleAlert, LoaderCircle, Save } from 'lucide-react';
import { api } from '../api';
import { useToast } from '../components/Toast';
import ExamContentEditor from '../components/ExamContentEditor';
import type { Exam } from '../types';

function validateExam(exam: Exam) {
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

export default function EditExamPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const [draft, setDraft] = useState<Exam | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    document.title = '编辑试卷 · 问径';
    api.getExam(id).then((result) => setDraft(result.exam)).catch((reason: Error) => setLoadError(reason.message || '读取试卷失败。'));
  }, [id]);

  async function save() {
    if (!draft || !id || saving) return;
    const issues = validateExam(draft);
    if (issues.length) {
      setError(`还不能保存：${issues.slice(0, 5).join('；')}${issues.length > 5 ? ' 等' : ''}。`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await api.updateExam(id, { ...draft, totalPoints: draft.questions.reduce((sum, question) => sum + Number(question.points || 0), 0) });
      toast('修改已保存，离线练习册已重新生成。', 'success');
      navigate(`/exam/${result.exam.id}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '保存失败，请稍后再试。');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <div className="page edit-exam-page">
        <div className="page-topline"><Link to="/" className="back-link"><ArrowLeft size={14} /> 学习台</Link></div>
        <div className="state-panel state-error" role="alert"><h2>没有打开这份试卷</h2><p>{loadError}</p><Link className="btn btn-primary" to="/">回到我的试卷</Link></div>
      </div>
    );
  }

  if (!draft) {
    return (
      <div className="page edit-exam-page">
        <div className="page-topline"><Link to="/" className="back-link"><ArrowLeft size={14} /> 学习台</Link></div>
        <div className="loading-inline"><LoaderCircle className="spin" size={20} /> 正在读取试卷…</div>
        <div className="skeleton skeleton-title" />
        <div className="skeleton skeleton-hero-wide" />
      </div>
    );
  }

  return (
    <div className="page edit-exam-page">
      <div className="page-topline">
        <Link to={`/exam/${draft.id}`} className="back-link"><ArrowLeft size={14} /> 试卷详情</Link>
        <span className="page-kicker"><span className="kicker-dot" /> 编辑试卷 <i>/</i> EDIT PAPER</span>
      </div>

      <div className="import-heading edit-heading">
        <span className="eyebrow"><i /> ONE LAST CHECK</span>
        <h1>把这张试卷，<br />修整到你满意的样子。</h1>
        <p>题干、答案、解析和知识点都可以修改。保存后，平台会重新生成同一份离线练习册。</p>
      </div>

      <div className="notice notice-warning" role="status">
        <CircleAlert size={17} />
        <p>如果已经用旧版练习册做过题，重新生成后请重新下载 HTML。旧文件里保存的六问与作答不会自动迁移到新题面。</p>
      </div>

      {error && <div className="notice notice-error" role="alert"><p>{error}</p></div>}

      <ExamContentEditor exam={draft} onChange={setDraft} />

      <div className="review-actions-bar">
        <button type="button" className="btn btn-text" onClick={() => navigate(`/exam/${draft.id}`)}><ArrowLeft size={15} /> 取消编辑</button>
        <div className="review-actions-main">
          <span><Check size={14} /> 保存前会检查题干、答案和选项是否完整。</span>
          <button type="button" className="btn btn-primary btn-lg" onClick={save} disabled={saving}>
            {saving ? <><LoaderCircle size={17} className="spin" /> 正在保存…</> : <><Save size={16} /> 保存修改并重新生成</>}
          </button>
        </div>
      </div>
    </div>
  );
}
