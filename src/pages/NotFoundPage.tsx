import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <div className="page not-found-page">
      <div className="not-found-mark" aria-hidden="true"><span>4</span><Compass size={56} strokeWidth={1} /><span>4</span></div>
      <span className="eyebrow"><i /> THIS PATH LEADS NOWHERE</span>
      <h1>这一页，<br />不在学习地图上。</h1>
      <p>可能是地址写错了，或者试卷已经被删除。回到学习台，重新选一条路。</p>
      <Link to="/" className="btn btn-primary"><ArrowLeft size={16} /> 回到学习台</Link>
    </div>
  );
}
