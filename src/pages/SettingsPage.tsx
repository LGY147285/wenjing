import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight, Check, CircleAlert, CloudOff, Eye, EyeOff, KeyRound, LoaderCircle, LockKeyhole,
  PlugZap, Save, ShieldCheck, Sparkles, WandSparkles, Wifi
} from 'lucide-react';
import { api } from '../api';
import { useToast } from '../components/Toast';
import type { AISettingsStatus } from '../types';

type ProviderKey = '' | 'deepseek' | 'openai' | 'custom';
type Notice = { tone: 'success' | 'error' | 'info'; text: string };

const PROVIDERS = [
  { key: 'deepseek' as const, name: 'DeepSeek', mark: 'DS', description: 'OpenAI 兼容 · 文本拆题', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', visionModel: '' },
  { key: 'openai' as const, name: 'OpenAI', mark: 'AI', description: 'GPT 模型 · 文本与视觉', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', visionModel: 'gpt-4o-mini' },
  { key: 'custom' as const, name: '自定义服务', mark: 'API', description: '任何 OpenAI 兼容接口', baseUrl: '', model: '', visionModel: '' },
];

export default function SettingsPage() {
  const toast = useToast();
  const [status, setStatus] = useState<AISettingsStatus | null>(null);
  const [loadError, setLoadError] = useState('');
  const [provider, setProvider] = useState<ProviderKey>('custom');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [visionModel, setVisionModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  function hydrate(current: AISettingsStatus) {
    setStatus(current);
    setProvider((current.provider || 'custom') as ProviderKey);
    setBaseUrl(current.baseUrl || '');
    setModel(current.model || '');
    setVisionModel(current.visionModel || '');
    setApiKey('');
  }

  useEffect(() => {
    document.title = 'AI 设置 · 问径';
    api.getSettings().then(hydrate).catch((reason: Error) => setLoadError(reason.message || '读取设置失败。'));
  }, []);

  const dirty = useMemo(() => {
    if (!status) return false;
    return provider !== (status.provider || 'custom') || baseUrl.trim() !== (status.baseUrl || '') || model.trim() !== (status.model || '') || visionModel.trim() !== (status.visionModel || '') || apiKey.trim().length > 0;
  }, [provider, baseUrl, model, visionModel, apiKey, status]);

  function chooseProvider(key: ProviderKey) {
    setProvider(key);
    setNotice(null);
    if (key === 'custom') {
      if (status && status.provider !== 'custom') { setBaseUrl(''); setModel(''); setVisionModel(''); }
      return;
    }
    const preset = PROVIDERS.find((item) => item.key === key);
    if (preset) {
      setBaseUrl(preset.baseUrl);
      setModel(preset.model);
      setVisionModel(preset.visionModel);
    }
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const payload: { provider: string; baseUrl: string; model: string; visionModel: string; apiKey?: string } = {
        provider: provider || 'custom', baseUrl: baseUrl.trim(), model: model.trim(), visionModel: visionModel.trim(),
      };
      if (apiKey.trim()) payload.apiKey = apiKey.trim();
      const result = await api.saveSettings(payload);
      hydrate(result);
      setNotice({ tone: 'success', text: '设置已保存到本机。现在可以测试连接，或直接去导入试卷。' });
      toast('AI 设置已保存。', 'success');
    } catch (reason) {
      setNotice({ tone: 'error', text: reason instanceof Error ? reason.message : '保存失败，请稍后重试。' });
    } finally {
      setSaving(false);
    }
  }

  async function testConnection() {
    if (dirty) { setNotice({ tone: 'info', text: '有未保存的修改。请先保存设置，再测试连接。' }); return; }
    if (!status?.configured) { setNotice({ tone: 'info', text: '还没有可测试的完整配置。请填写 API 地址、模型和 Key 后保存。' }); return; }
    setTesting(true);
    setNotice(null);
    try {
      const result = await api.testSettings();
      setNotice({ tone: 'success', text: `连接成功 · ${result.latencyMs} ms${result.reply ? ` · 模型回复：「${result.reply}」` : ''}` });
    } catch (reason) {
      setNotice({ tone: 'error', text: reason instanceof Error ? reason.message : '连接失败，请检查 API 地址、模型和 Key。' });
    } finally {
      setTesting(false);
    }
  }

  async function clearKey() {
    if (!status?.hasKey || clearing) return;
    if (!window.confirm('确定清除已保存的 API Key 吗？清除后 AI 拆题、AI 精评和整卷复盘会暂时不可用，离线练习不受影响。')) return;
    setClearing(true);
    setNotice(null);
    try {
      const result = await api.saveSettings({ provider: provider || 'custom', baseUrl: baseUrl.trim(), model: model.trim(), visionModel: visionModel.trim(), clearKey: true });
      hydrate(result);
      setNotice({ tone: 'success', text: 'API Key 已清除。' });
      toast('API Key 已清除。', 'success');
    } catch (reason) {
      setNotice({ tone: 'error', text: reason instanceof Error ? reason.message : '清除失败，请稍后重试。' });
    } finally {
      setClearing(false);
    }
  }

  if (loadError) {
    return (
      <div className="page settings-page">
        <div className="page-topline"><span className="page-kicker"><span className="kicker-dot" /> 系统设置 / AI SETTINGS</span></div>
        <div className="state-panel state-error" role="alert"><h2>设置读取失败</h2><p>{loadError}</p><button className="btn btn-secondary" onClick={() => window.location.reload()}>重新加载</button></div>
      </div>
    );
  }

  if (!status) {
    return (
      <div className="page settings-page">
        <div className="page-topline"><span className="page-kicker"><span className="kicker-dot" /> 系统设置 / AI SETTINGS</span></div>
        <div className="settings-skeleton"><div className="skeleton skeleton-title" /><div className="skeleton skeleton-hero-wide" /></div>
      </div>
    );
  }

  return (
    <div className="page settings-page">
      <div className="page-topline">
        <span className="page-kicker"><span className="kicker-dot" /> 系统设置 <i>/</i> AI SETTINGS</span>
        <span className="page-date"><span className={`config-state ${status.configured ? 'is-ready' : 'is-off'}`}><i /> {status.configured ? 'AI 已配置' : 'AI 未配置'}</span></span>
      </div>

      <header className="settings-hero">
        <div>
          <span className="eyebrow"><i /> OPTIONAL, BUT POWERFUL</span>
          <h1>让 AI 帮忙拆题，<br />但不让它成为必需品。</h1>
          <p>不配置也能使用：示例卷、规则拆分、离线练习和本地评估都可以运行。配置一个 OpenAI 兼容接口后，拆题会补上答案、解析、知识点和六问锚点；练习册里的 AI 精评与整卷复盘也会解锁。</p>
        </div>
        <div className="settings-hero-mark" aria-hidden="true"><Sparkles size={38} strokeWidth={1.2} /><span>AI</span></div>
      </header>

      <div className="settings-layout">
        <form className="settings-form-card" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <div className="settings-card-head">
            <div><span className="eyebrow"><i /> PROVIDER</span><h2>选择服务商</h2></div>
            <span className={`inline-status ${status.configured ? 'is-ready' : 'is-off'}`}><i /> {status.configured ? `${status.provider === 'custom' ? '自定义服务' : PROVIDERS.find((p) => p.key === status.provider)?.name || '服务'} · ${status.model}` : '尚未配置'}</span>
          </div>

          <div className="provider-grid" role="radiogroup" aria-label="AI 服务商">
            {PROVIDERS.map((item) => {
              const selected = provider === item.key;
              return (
                <button key={item.key} type="button" role="radio" aria-checked={selected} className={`provider-card${selected ? ' is-selected' : ''}`} onClick={() => chooseProvider(item.key)}>
                  <span className="provider-mark">{item.mark}</span>
                  <span className="provider-text"><strong>{item.name}</strong><small>{item.description}</small></span>
                  <span className="provider-check" aria-hidden="true">{selected && <Check size={13} />}</span>
                </button>
              );
            })}
          </div>

          <div className="settings-fields">
            <div>
              <label className="field-label" htmlFor="baseUrl"><span>API 地址</span><small>OpenAI 兼容，需包含 /v1</small></label>
              <input id="baseUrl" className="input" type="url" value={baseUrl} onChange={(event) => { setBaseUrl(event.target.value); setNotice(null); }} placeholder="https://api.deepseek.com/v1" spellCheck={false} autoComplete="off" />
            </div>
            <div className="form-grid-2">
              <div>
                <label className="field-label" htmlFor="model"><span>文本模型</span><small>用来拆题与精评</small></label>
                <input id="model" className="input" value={model} onChange={(event) => { setModel(event.target.value); setNotice(null); }} placeholder="deepseek-chat" spellCheck={false} autoComplete="off" />
              </div>
              <div>
                <label className="field-label" htmlFor="visionModel"><span>视觉模型</span><small>仅图片试卷需要，可留空</small></label>
                <input id="visionModel" className="input" value={visionModel} onChange={(event) => { setVisionModel(event.target.value); setNotice(null); }} placeholder="需支持图像输入" spellCheck={false} autoComplete="off" />
              </div>
            </div>
            <div>
              <label className="field-label" htmlFor="apiKey"><span>API Key</span><small>{status.hasKey ? `已保存 ${status.keyHint}，留空保持不变` : '只保存在这台电脑上'}</small></label>
              <div className="secret-input-wrap">
                <KeyRound size={16} aria-hidden="true" />
                <input id="apiKey" className="input secret-input" type={showKey ? 'text' : 'password'} value={apiKey} onChange={(event) => { setApiKey(event.target.value); setNotice(null); }} placeholder={status.hasKey ? '输入新的 Key 以替换（可留空）' : '粘贴你的 API Key'} spellCheck={false} autoComplete="new-password" />
                <button type="button" className="secret-toggle" onClick={() => setShowKey((value) => !value)} aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}>{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              </div>
              <p className="input-hint">Key 只保存在本机 <code>.data/settings.json</code>，不会出现在页面源码、导出的离线 HTML 或学习记录里。</p>
            </div>
          </div>

          {notice && (
            <div className={`notice notice-${notice.tone}`} role="status">
              {notice.tone === 'success' ? <Check size={17} /> : <CircleAlert size={17} />}
              <p>{notice.text}</p>
            </div>
          )}

          <div className="settings-form-actions">
            <div className="settings-form-left">
              {status.hasKey && <button type="button" className="btn btn-quiet-danger btn-sm" onClick={clearKey} disabled={clearing}>{clearing ? <LoaderCircle size={14} className="spin" /> : <KeyRound size={14} />} 清除 Key</button>}
              {dirty && <span className="unsaved-note"><i /> 有未保存的修改</span>}
            </div>
            <div className="settings-form-right">
              <button type="button" className="btn btn-secondary" onClick={testConnection} disabled={testing || dirty}>
                {testing ? <><LoaderCircle size={16} className="spin" /> 正在测试…</> : <><PlugZap size={16} /> 测试连接</>}
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving || !dirty}>
                {saving ? <><LoaderCircle size={16} className="spin" /> 正在保存…</> : <><Save size={16} /> 保存设置</>}
              </button>
            </div>
          </div>
          <p className="settings-save-note"><ShieldCheck size={14} /> 未配置也可以正常使用示例卷、离线练习与本地评估。只有点击 AI 拆题、AI 精评时才会调用外部接口。</p>
        </form>

        <aside className="settings-aside">
          <section className="aside-card settings-aside-card">
            <span className="eyebrow"><i /> WHAT AI ADDS</span>
            <h3>配置 AI 之后，多出什么？</h3>
            <ul className="settings-benefits">
              <li><Sparkles size={16} /><div><strong>拆题补全答案与解析</strong><p>原始试卷没有答案也没关系。AI 会逐题独立求解，再生成知识点、思路步骤与易错点。</p></div></li>
              <li><WandSparkles size={16} /><div><strong>单题 AI 精评</strong><p>读完你的六问与作答，指出知识和思路上的具体证据与下一步建议。</p></div></li>
              <li><Sparkles size={16} /><div><strong>整卷 AI 复盘</strong><p>把逐题记录汇总成学习模式、优先级和一份可执行的复习安排。</p></div></li>
            </ul>
          </section>
          <section className="aside-card settings-aside-card">
            <div className="aside-line-icon"><LockKeyhole size={17} /><h3>关于数据与费用</h3></div>
            <p>题目、六问和作答会在你请求 AI 时发送到你配置的服务商；除此之外，都可以在完全离线的情况下完成。</p>
            <p>AI 调用通常由服务商按量计费。失败或余额不足不会影响已有的离线练习册与本地报告。</p>
          </section>
          <section className="aside-card settings-aside-card settings-no-ai">
            <CloudOff size={18} />
            <div><h3>不配置，也完全可以</h3><p>示例卷和手写的规则拆分不需要 API。你仍然可以写下六问、作答、对应解析，并得到整卷的本地学习报告。</p></div>
          </section>
          {!status.configured && (
            <Link to="/import" className="settings-side-link">先不配置，去导入一张试卷 <ArrowUpRight size={14} /></Link>
          )}
        </aside>
      </div>

      <div className="settings-help-strip">
        <div><Wifi size={16} /><span>支持任何遵循 OpenAI <code>/chat/completions</code> 格式的服务（含自建网关）。</span></div>
        <div><ShieldCheck size={16} /><span>不支持浏览器直接调用也没问题：所有 AI 请求都由本机后端转发。</span></div>
      </div>
    </div>
  );
}
