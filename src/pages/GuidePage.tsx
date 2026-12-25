import { Link } from 'react-router-dom';
import {
  ArrowRight, ArrowUpRight, BookOpen, Check, CircleHelp, CloudOff, Compass, Eye,
  FileText, Lightbulb, ListChecks, ShieldCheck, Sparkles, Target
} from 'lucide-react';

const LENSES = [
  { no: '01', title: '疑问起点', question: '我卡在哪一步？', desc: '别写“我不会”。写清楚是哪个条件没看懂、哪句话接不上，或者哪个符号让你停住了。', tone: 'accent' },
  { no: '02', title: '条件与目标', question: '给了什么？要我求什么？', desc: '用自己的话把已知条件、定义域、所求目标说清楚。很多卡住，其实只是没把目标读准。', tone: 'green' },
  { no: '03', title: '概念追问', question: '考的是哪个定义、定理或公式？', desc: '把题目里的符号和一个概念联系起来。它为什么能用？条件和结论分别是什么？', tone: 'gold' },
  { no: '04', title: '思路推演', question: '第一步是什么？为什么这样走？', desc: '不写完整过程，只写“下一步”和“为什么”。这一步，是从看懂走向会做的桥。', tone: 'green' },
  { no: '05', title: '易错预警', question: '哪里最容易漏、写错？', desc: '等号能不能取到？定义域、端点、符号会不会变？先预测自己会掉进哪个坑。', tone: 'accent' },
  { no: '06', title: '检验迁移', question: '怎么验证？换个条件呢？', desc: '答案合理吗？可以代回、举反例、画图吗？把这道题想的办法，带到下一道题。', tone: 'gold' },
];

export default function GuidePage() {
  return (
    <div className="page guide-page">
      <div className="page-topline">
        <span className="page-kicker"><span className="kicker-dot" /> 六问方法 <i>/</i> THE METHOD</span>
        <span className="page-date">先问，再解</span>
      </div>

      <header className="guide-hero">
        <div>
          <span className="eyebrow"><i /> A SMALL CHANGE BEFORE SOLVING</span>
          <h1>先别急着找答案。<br /><em>先问六个问题。</em></h1>
          <p>大多数“不会做”，不是完全没听过，而是不知道自己究竟卡在哪里。问径把“做题前先写下六个问题”变成一种固定的学习动作，再让你的问题和答案解析一一对应。</p>
          <div className="guide-hero-actions">
            <Link to="/exam/demo-derivative-diagnostic" className="btn btn-primary btn-lg">打开示例卷，试一试 <ArrowUpRight size={17} /></Link>
            <Link to="/import" className="btn btn-text">导入自己的试卷 <ArrowRight size={15} /></Link>
          </div>
        </div>
        <div className="guide-hero-art" aria-hidden="true">
          <div className="guide-art-card"><span>01</span><p>我在哪一步停住了？</p></div>
          <div className="guide-art-card"><span>02</span><p>题目究竟给了我什么？</p></div>
          <div className="guide-art-card"><span>03</span><p>第一步为什么这样走？</p></div>
          <div className="guide-art-card guide-art-card-accent"><span>06</span><p>怎么知道它是对的？</p></div>
          <span className="guide-art-big">六</span>
        </div>
      </header>

      <section className="guide-section">
        <div className="section-heading">
          <div><span className="eyebrow"><i /> WHY IT WORKS</span><h2>把“不会”，问清楚。</h2></div>
          <p>不是多写六句话。六问是一张小小的学习地图，让注意力从「求答案」转向「弄明白」。</p>
        </div>
        <div className="guide-reasons">
          <article><span><Eye size={20} /></span><h3>把模糊的“不会”变具体</h3><p>是概念不清、条件漏看，还是方法想不到？写下来的过程，本身就是第一次诊断。</p></article>
          <article><span><Target size={20} /></span><h3>把注意力放回思路</h3><p>当你先写下“第一步是什么、为什么”，再作答，你练习的是可迁移的解题过程。</p></article>
          <article><span><Lightbulb size={20} /></span><h3>让解析回答你的问题</h3><p>解析不再是一段“标准答案”。你的每个疑问，都能找到对应的知识点或思路步骤。</p></article>
        </div>
      </section>

      <section className="guide-section">
        <div className="section-heading">
          <div><span className="eyebrow"><i /> THE SIX LENSES</span><h2>六个角度，不是六条规定。</h2></div>
          <p>这些只是脚手架。写下你真正想问的——哪怕它不属于任何一个角度。</p>
        </div>
        <div className="guide-lenses">
          {LENSES.map((lens) => (
            <article key={lens.no} className={`guide-lens guide-lens-${lens.tone}`}>
              <span className="guide-lens-no">{lens.no}</span>
              <span className="guide-lens-label">{lens.title}</span>
              <h3>{lens.question}</h3>
              <p>{lens.desc}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="guide-flow-section">
        <div className="guide-flow-copy">
          <span className="eyebrow"><i /> HOW A QUESTION BECOMES A PATH</span>
          <h2>从一张卷子，<br />到一条复习路径。</h2>
          <p>问径会把你的六问和解析的每一段做本地匹配，标出“直接对应”“相关线索”和“弱相关”。弱相关不等于你问错了，只是它在提醒你：回去读完整解析。</p>
        </div>
        <ol className="guide-flow">
          <li><span>01</span><div><h3>六问 · 先写下你的不确定</h3><p>六题都能写完、且不重复，才进入作答。你的问题会自动保存。</p></div></li>
          <li><span>02</span><div><h3>作答 · 收起问题，独立完成</h3><p>每道题作答之前，还不会看到标准答案。提交后，六问与答案解析一起打开。</p></div></li>
          <li><span>03</span><div><h3>对照 · 每条疑问都有回应</h3><p>知识覆盖、思路覆盖、六问质量与作答准确共同给出单题学习信号与下一步建议。</p></div></li>
          <li><span>04</span><div><h3>复盘 · 一张整卷学习地图</h3><p>五维学习信号、优先补强项、四次短复习安排。你可以把它打印或存成 PDF。</p></div></li>
        </ol>
      </section>

      <section className="guide-honesty">
        <div className="guide-honesty-icon"><ShieldCheck size={26} /></div>
        <div>
          <span className="eyebrow"><i /> BE HONEST ABOUT ASSESSMENT</span>
          <h2>关于这些评估，先把话说清楚。</h2>
          <p>本地评估用关键词与词面重合度，把你的六问和解析做匹配。它适合帮你发现“值得回看的线索”，不能替代教师判断或正式测评。所有分数都只是学习信号，不是标签。AI 精评是可选的一层补充；没有 API，离线评估与整卷报告照样完整可用。</p>
          <div className="guide-honesty-points">
            <span><Check size={14} /> 弱相关会被明确标出</span>
            <span><Check size={14} /> 你可以自评并调整</span>
            <span><Check size={14} /> 所有记录只留在本机</span>
          </div>
        </div>
      </section>

      <section className="guide-privacy">
        <div><CloudOff size={20} /><div><h3>离线可用</h3><p>题目、答案、解析和评估规则都装进一个 HTML 文件。没有网络也能写完一整张卷子。</p></div></div>
        <div><FileText size={20} /><div><h3>一个问题也不丢</h3><p>你的六问、作答、自评和报告，都保存在这个 HTML 所在的浏览器里，可导出、可导入。</p></div></div>
        <div><Sparkles size={20} /><div><h3>API 是可选项</h3><p>它让拆题和点评更进一步，但不会成为使用平台的前提。没有 Key，也能练。</p></div></div>
      </section>

      <section className="guide-cta">
        <span className="guide-cta-mark"><Compass size={32} strokeWidth={1.4} /></span>
        <div><h2>下一次翻开卷子时，<br />先问六个问题。</h2><p>从一道题开始，把“不会”问清楚。</p></div>
        <Link to="/import" className="btn btn-primary btn-lg">导入一张试卷 <ArrowUpRight size={17} /></Link>
      </section>
    </div>
  );
}
