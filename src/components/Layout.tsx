import { useEffect, useState } from 'react';
import { NavLink, Link, Outlet, useLocation } from 'react-router-dom';
import {
  ArrowUpRight, Compass, FileUp, LibraryBig, Menu, SlidersHorizontal, X
} from 'lucide-react';

const mainNav = [
  { to: '/', label: '学习台', hint: '我的试卷', icon: LibraryBig, end: true },
  { to: '/import', label: '导入试卷', hint: '文件或文字', icon: FileUp },
  { to: '/guide', label: '六问方法', hint: '先问，再解', icon: Compass },
];

const systemNav = [
  { to: '/settings', label: 'AI 设置', hint: '可选增强', icon: SlidersHorizontal },
];

export function Brand({ onClick, light = true }: { onClick?: () => void; light?: boolean }) {
  return (
    <Link to="/" className={`brand${light ? ' brand-light' : ''}`} onClick={onClick} aria-label="问径 · 回到学习台">
      <span className="brand-seal" aria-hidden="true">问</span>
      <span className="brand-copy"><strong>问径</strong><small>WENJING</small></span>
    </Link>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const navClass = ({ isActive }: { isActive: boolean }) => `nav-item${isActive ? ' is-active' : ''}`;

  return (
    <div className="app-shell">
      <header className="mobile-header">
        <Brand light={false} onClick={() => setOpen(false)} />
        <button className="mobile-menu-button" type="button" aria-label="打开导航菜单" aria-expanded={open} onClick={() => setOpen(true)}>
          <Menu size={21} />
        </button>
      </header>

      {open && <button type="button" className="sidebar-scrim" aria-label="关闭导航菜单" onClick={() => setOpen(false)} />}

      <aside className={`sidebar${open ? ' is-open' : ''}`} aria-label="主导航">
        <div className="sidebar-top">
          <Brand onClick={() => setOpen(false)} />
          <button type="button" className="sidebar-close" aria-label="关闭导航菜单" onClick={() => setOpen(false)}>
            <X size={18} />
          </button>
        </div>

        <div className="sidebar-nav-wrap">
          <p className="sidebar-label">学习空间 <span>STUDY SPACE</span></p>
          <nav className="sidebar-nav">
            {mainNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink key={item.to} to={item.to} end={item.end} className={navClass}>
                  <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                  <span className="nav-copy"><strong>{item.label}</strong><small>{item.hint}</small></span>
                </NavLink>
              );
            })}
          </nav>

          <p className="sidebar-label sidebar-label-secondary">系统 <span>SETTINGS</span></p>
          <nav className="sidebar-nav">
            {systemNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink key={item.to} to={item.to} className={navClass}>
                  <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                  <span className="nav-copy"><strong>{item.label}</strong><small>{item.hint}</small></span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="sidebar-note">
          <span className="sidebar-note-kicker">METHOD NOTE</span>
          <p>先别急着找答案。<br />把“我不确定”的地方，<br />写成六个问题。</p>
          <Link to="/guide" className="sidebar-note-link" onClick={() => setOpen(false)}>
            看懂六问怎么用 <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </div>

        <div className="sidebar-footer">
          <span className="sidebar-footer-dot" aria-hidden="true" /> 本地优先 · 离线可练
          <span className="sidebar-footer-version">v1.0</span>
        </div>
      </aside>

      <div className="main-shell">
        <main className="page-frame">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
