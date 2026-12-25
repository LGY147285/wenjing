export const demoExam = {
  id: 'demo-derivative-diagnostic',
  title: '导数与单调性 · 诊断卷',
  subject: '数学',
  grade: '高二',
  description:
    '围绕「导数与函数单调性」这一条主线，检查三件事：概念是否说得清、思路是否有起点、检验是否成为习惯。',
  durationMinutes: 25,
  totalPoints: 100,
  source: 'sample',
  questions: [
    {
      id: 'q1',
      number: 1,
      type: 'single',
      stem: '函数 f(x)=x³−3x 的单调递减区间是（　　）',
      options: [
        { label: 'A', text: '(−∞,−1)' },
        { label: 'B', text: '(−1,1)' },
        { label: 'C', text: '(1,+∞)' },
        { label: 'D', text: '(−∞,1)' }
      ],
      answer: 'B',
      acceptableAnswers: ['B', '(−1,1)', '(-1,1)'],
      explanation:
        'f′(x)=3x²−3=3(x−1)(x+1)．由 f′(x)<0，得 −1<x<1，所以 f(x) 的单调递减区间为 (−1,1)．',
      knowledgePoints: [
        {
          name: '导数符号与单调性',
          summary: '在定义域内，f′(x)>0 对应递增，f′(x)<0 对应递减。',
          keywords: ['导数符号', '单调性', 'f′(x)', '大于零', '小于零']
        },
        {
          name: '二次不等式求解',
          summary: 'x²−1<0 ⇔ −1<x<1；先因式分解，再判断区间。',
          keywords: ['二次不等式', '因式分解', 'x²−1', '解集', '区间']
        }
      ],
      approach: [
        {
          title: '先定目标',
          detail: '求单调递减区间，只需要判断 f′(x) 的符号，不必先求极值。',
          keywords: ['单调递减区间', '目标', 'f′(x)', '符号', '极值']
        },
        {
          title: '求导并因式分解',
          detail: 'f′(x)=3x²−3=3(x−1)(x+1)，把符号问题化成两个一次因式的乘积。',
          keywords: ['求导', '3x²−3', 'x−1', 'x+1', '因式分解']
        },
        {
          title: '解 f′(x)<0',
          detail: '3(x−1)(x+1)<0 ⇔ −1<x<1，故单调递减区间为 (−1,1)．',
          keywords: ['小于0', '−1<x<1', '解不等式', '区间', '(−1,1)']
        },
        {
          title: '回头验证',
          detail: '取 x=0，f′(0)=−3<0，说明该区间内确实递减；注意写成开区间。',
          keywords: ['验证', 'x=0', '开区间', '端点', '代入']
        }
      ],
      pitfalls: [
        {
          title: '把 f′(x)<0 解成 x<1',
          detail: '忘记二次项有两个根。应先因式分解，再画数轴判断符号。'
        },
        {
          title: '把驻点直接并入单调区间',
          detail: '本题严格递减区间写成开区间 (−1,1)；端点要结合连续性与定义判断。'
        }
      ],
      check: '取区间内一个数代入 f′(x)，检查符号是否为负；再检查区间端点是否被误写为闭区间。',
      difficulty: '基础',
      estimatedMinutes: 2,
      points: 15
    },
    {
      id: 'q2',
      number: 2,
      type: 'single',
      stem: '若函数 f(x)=ln x+ax 在 (0,+∞) 上单调递增，则实数 a 的取值范围是（　　）',
      options: [
        { label: 'A', text: 'a≥0' },
        { label: 'B', text: 'a>0' },
        { label: 'C', text: 'a≤0' },
        { label: 'D', text: 'a≥1' }
      ],
      answer: 'A',
      acceptableAnswers: ['A', 'a≥0', 'a>=0', '[0,+∞)'],
      explanation:
        'f′(x)=1/x+a．f(x) 在 (0,+∞) 上单调递增，需 f′(x)≥0 对 x>0 恒成立（且不恒为 0）：1/x+a≥0 ⇔ a≥−1/x 对一切 x>0 成立．−1/x 在 x>0 时恒负，且随 x→∞ 趋近于 0，所以 a≥0．当 a=0 时 f′(x)=1/x>0，满足要求，因此 0 可以取到．故选 A．',
      knowledgePoints: [
        {
          name: '单调性的充要条件',
          summary: '可导函数在区间上单调递增，需要 f′(x)≥0 恒成立且不在子区间恒为 0。',
          keywords: ['f′(x)≥0', '恒成立', '不恒为0', '单调递增', '充要条件']
        },
        {
          name: '恒成立求参数',
          summary: 'a≥g(x) 对任意 x∈D 恒成立 ⇔ a≥g(x) 的最大值（或上确界）。',
          keywords: ['恒成立', '参数', '最大值', '上确界', '最值']
        },
        {
          name: '定义域与边界检验',
          summary: '先看定义域 (0,+∞)；边界值 a=0 要单独代回检验。',
          keywords: ['定义域', '边界', 'a=0', '检验', '端点']
        }
      ],
      approach: [
        {
          title: '写出导数，翻译单调性',
          detail: 'f′(x)=1/x+a．f 在 (0,+∞) 上单调递增，需 f′(x)≥0 对 x>0 恒成立，且不恒为 0。',
          keywords: ['f′(x)', '1/x+a', '恒成立', '单调递增', '导数']
        },
        {
          title: '把参数分离出来',
          detail: '1/x+a≥0 ⇔ a≥−1/x 对一切 x>0 恒成立。',
          keywords: ['a≥−1/x', '参数', '分离', '恒成立']
        },
        {
          title: '求右侧式子的最值',
          detail: '−1/x 在 x>0 时恒负，且随 x→∞ 趋近于 0，所以 a≥0。',
          keywords: ['−1/x', '趋近于0', '最值', 'a≥0', '上确界']
        },
        {
          title: '检查边界',
          detail: '当 a=0 时 f′(x)=1/x>0，满足要求，因此 0 可以取到。',
          keywords: ['a=0', '检验', '边界', '1/x>0', '满足']
        }
      ],
      pitfalls: [
        {
          title: '把 a≥0 写成 a>0',
          detail: '右侧式子的上确界是 0，虽不取到，但参数 a=0 仍满足恒成立。'
        },
        {
          title: '把恒成立当成有解',
          detail: '题目要求对任意 x>0 都成立，应看最值而不是只找一个 x。'
        }
      ],
      check: '把 a=0 代回，f′(x)=1/x>0；再取 a=−0.1，x=20 时 f′(x)=−0.05<0，确认边界。',
      difficulty: '中档',
      estimatedMinutes: 3,
      points: 20
    },
    {
      id: 'q3',
      number: 3,
      type: 'fill',
      stem: '曲线 y=xeˣ 在点 (0,0) 处的切线方程为________．',
      options: [],
      answer: 'y=x',
      acceptableAnswers: ['y=x', 'y = x', 'y=x+0'],
      explanation:
        'y′=eˣ+xeˣ=(x+1)eˣ，所以 y′|ₓ₌₀=1．切线过点 (0,0)，由点斜式得 y−0=1·(x−0)，即 y=x．',
      knowledgePoints: [
        {
          name: '导数的几何意义',
          summary: '曲线 y=f(x) 在点 x₀ 处的切线斜率就是 f′(x₀)。',
          keywords: ['几何意义', '切线', '斜率', 'f′(x₀)', '导数']
        },
        {
          name: '乘积求导法则',
          summary: '(uv)′=u′v+uv′；这里 (xeˣ)′=eˣ+xeˣ。',
          keywords: ['乘积法则', 'u′v+uv′', 'eˣ', 'xeˣ', '求导']
        },
        {
          name: '直线的点斜式',
          summary: '过点 (x₀,y₀) 且斜率为 k 的直线：y−y₀=k(x−x₀)。',
          keywords: ['点斜式', '切线方程', 'y−y₀', 'k(x−x₀)', '斜率']
        }
      ],
      approach: [
        {
          title: '先认题型',
          detail: '求曲线在某点处的切线：先求导得斜率，再用点斜式。',
          keywords: ['切线', '题型', '求导', '斜率', '点斜式']
        },
        {
          title: '求导',
          detail: 'y′=(xeˣ)′=eˣ+xeˣ=(x+1)eˣ。',
          keywords: ['y′', 'eˣ+xeˣ', '(x+1)eˣ', '求导', '乘积法则']
        },
        {
          title: '代点求斜率',
          detail: 'x=0 时 y′=1，切线斜率 k=1。',
          keywords: ['x=0', '斜率', 'k=1', '代入']
        },
        {
          title: '写切线并检查',
          detail: '过 (0,0)，y−0=1(x−0)，即 y=x。检查 x=0 处 y=0，且斜率为 1。',
          keywords: ['y=x', '点斜式', '检验', '过点']
        }
      ],
      pitfalls: [
        {
          title: '把 xeˣ 的导数写成 eˣ',
          detail: '乘积求导会多出 xeˣ 这一项：y′=(x+1)eˣ，不是 eˣ。'
        },
        {
          title: '把「在点 (0,0) 处」当成「过点 (0,0)」',
          detail: '在点处说明该点就在曲线上，可直接由该点求斜率；过点的题目还要设切点。'
        }
      ],
      check: '代 x=0 检查 y=0；再对切线 y=x 看斜率是否为 1。',
      difficulty: '基础',
      estimatedMinutes: 2,
      points: 15
    },
    {
      id: 'q4',
      number: 4,
      type: 'solution',
      stem: '已知函数 f(x)=x³−3ax+1（a∈R）．\n(1) 若 f(x) 在 x=1 处取得极值，求 a 的值，并判断该极值是极大值还是极小值；\n(2) 若 f(x) 在区间 [0,1] 上单调递减，求 a 的取值范围．',
      options: [],
      answer:
        '(1) a=1，x=1 为极小值点，极小值为 f(1)=−1；\n(2) a≥1．',
      acceptableAnswers: [],
      explanation:
        'f′(x)=3x²−3a．\n(1) f(x) 在 x=1 处取得极值，且 f 可导，所以 f′(1)=0，得 3−3a=0，即 a=1．此时 f′(x)=3(x−1)(x+1)：当 0<x<1 时 f′(x)<0，当 x>1 时 f′(x)>0，所以 x=1 是极小值点，极小值为 f(1)=1−3+1=−1．\n(2) f(x) 在 [0,1] 上单调递减，需 f′(x)≤0 在 [0,1] 上恒成立（且不恒为 0）．即 3x²−3a≤0，a≥x² 对一切 x∈[0,1] 恒成立．x² 在 [0,1] 上的最大值为 1，所以 a≥1．当 a=1 时，f′(x)=3(x²−1)≤0，仅在 x=1 处取 0，仍满足单调递减，故 a≥1 可以取到．',
      knowledgePoints: [
        {
          name: '极值的必要条件',
          summary: '可导函数在 x₀ 处取得极值 ⇒ f′(x₀)=0；但 f′(x₀)=0 只是驻点，还需判断两侧导数符号是否改变。',
          keywords: ['极值', 'f′(x₀)=0', '必要条件', '驻点', '符号改变']
        },
        {
          name: '极值的充分条件',
          summary: 'f′ 在 x₀ 左负右正 ⇒ 极小值；左正右负 ⇒ 极大值。',
          keywords: ['极小值', '极大值', '导数符号', '充分条件', '两侧']
        },
        {
          name: '单调性与参数范围',
          summary: 'f 在区间上单调递减 ⇔ f′≤0 恒成立；分离参数后求最值，并检验边界。',
          keywords: ['单调递减', 'f′(x)≤0', '恒成立', '参数', 'a≥x²', '最大值']
        },
        {
          name: '闭区间端点讨论',
          summary: '[0,1] 上 f′≤0 恒成立时，只需 a≥max x²=1；a=1 仍可。',
          keywords: ['端点', 'a=1', '闭区间', '最大值', '边界']
        }
      ],
      approach: [
        {
          title: '求导，贯穿两问',
          detail: 'f′(x)=3x²−3a。两问都围绕导数的符号与零点展开。',
          keywords: ['f′(x)', '3x²−3a', '求导', '两问']
        },
        {
          title: '(1) 用必要条件锁定参数',
          detail: '极值点处 f′(1)=0 ⇒ 3−3a=0 ⇒ a=1。',
          keywords: ['f′(1)=0', 'a=1', '必要条件', '极值']
        },
        {
          title: '(1) 验证是极大还是极小',
          detail: 'a=1 时 f′(x)=3(x−1)(x+1)，在 x=1 左侧为负、右侧为正，所以 x=1 为极小值点；f(1)=−1。',
          keywords: ['x=1', '左负右正', '极小值', 'f(1)=−1', '验证']
        },
        {
          title: '(2) 把单调性翻译为恒成立',
          detail: 'f′≤0 在 [0,1] 上恒成立 ⇔ 3x²−3a≤0 ⇔ a≥x² 对一切 x∈[0,1] 成立。',
          keywords: ['f′≤0', '恒成立', 'a≥x²', '单调递减', '[0,1]']
        },
        {
          title: '(2) 求最值并检验边界',
          detail: 'x² 在 [0,1] 的最大值为 1，得 a≥1；a=1 时 f′≤0 且不恒为 0，满足题意。',
          keywords: ['最大值', 'a≥1', 'a=1', '检验', '不恒为0']
        }
      ],
      pitfalls: [
        {
          title: '由 f′(1)=0 直接下结论',
          detail: 'f′(x)=0 只是极值的必要条件，还要验证两侧导数是否异号。'
        },
        {
          title: '第 (2) 问漏掉 a=1',
          detail: '把 f′<0 当成唯一条件会漏掉端点等号；需用 f′≤0 恒成立并检查是否恒为 0。'
        },
        {
          title: '只代入 x=1 判断 a 的范围',
          detail: '应在整个区间 [0,1] 上恒成立，用 x² 的最大值；只取端点可能漏掉区间内的值。'
        }
      ],
      check: '第 (1) 问把 a=1 代回，画 f′ 的符号表；第 (2) 问取 a=1 和 a=0.9，分别在区间内取 x 验算 f′ 的符号。',
      difficulty: '中档',
      estimatedMinutes: 8,
      points: 35
    },
    {
      id: 'q5',
      number: 5,
      type: 'single',
      stem: '已知函数 f(x) 在 x=x₀ 处可导，且 f′(x₀)=0．下列说法正确的是（　　）',
      options: [
        { label: 'A', text: 'f(x) 在 x₀ 处一定取得极值' },
        { label: 'B', text: 'x₀ 一定是 f(x) 的极小值点' },
        { label: 'C', text: 'f(x) 在 x₀ 处可能取得极值，也可能不取得极值' },
        { label: 'D', text: 'f(x) 在 x₀ 的某个邻域内一定单调' }
      ],
      answer: 'C',
      acceptableAnswers: ['C'],
      explanation:
        'f′(x₀)=0 只说明 x₀ 是驻点，不能保证极值．例如 f(x)=x³，f′(0)=0，但 f 在 R 上单调递增，x=0 不是极值点；而 f(x)=x² 在 x=0 处 f′(0)=0 且取得极小值．所以应选 C．',
      knowledgePoints: [
        {
          name: '驻点与极值点',
          summary: '导数为 0 的点叫驻点；驻点不一定是极值点，需要看两侧导数是否异号。',
          keywords: ['驻点', '极值点', 'f′(x₀)=0', '必要不充分', '反例']
        },
        {
          name: '反例意识',
          summary: '判断命题为假，举出一个满足条件但不满足结论的例子即可，如 f(x)=x³。',
          keywords: ['反例', 'x³', '举反例', '单调']
        }
      ],
      approach: [
        {
          title: '抓住条件',
          detail: '已知可导且 f′(x₀)=0，只能得到 x₀ 是驻点，不能直接判定极值。',
          keywords: ['可导', 'f′(x₀)=0', '驻点', '条件']
        },
        {
          title: '回想定义与必要条件',
          detail: '极值点要求两侧函数值都更大或都更小；驻点是必要条件而非充分条件。',
          keywords: ['极值', '两侧', '必要不充分', '定义']
        },
        {
          title: '举反例排除',
          detail: 'f(x)=x³ 在 x=0 处 f′(0)=0，但 x=0 不是极值点，排除 A、B、D；C 正确。',
          keywords: ['x³', '反例', '排除', 'C', '不是极值点']
        },
        {
          title: '给正例说明可能',
          detail: 'f(x)=x² 在 x=0 处 f′(0)=0 且为极小值，说明「可能取得极值」成立。',
          keywords: ['x²', '正例', 'x=0', '极小值', '可能']
        }
      ],
      pitfalls: [
        {
          title: '把 f′(x₀)=0 当作极值的充分条件',
          detail: '驻点未必是极值点，如 f(x)=x³ 在 x=0 处。'
        },
        {
          title: '一个例子否定所有情况',
          detail: '要判断「可能」，既看反例也看正例；本题 C 用了「可能」而不是「一定」。'
        }
      ],
      check: '分别用 f(x)=x³ 与 f(x)=x² 检验「不一定」与「可能」两层含义。',
      difficulty: '中档',
      estimatedMinutes: 2,
      points: 15
    }
  ]
};
