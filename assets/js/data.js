/* 职达 · 内置数据（示例简历 / 城市码 / 常量） */
(function () {
  'use strict';

  window.ZD_SAMPLE = {
    basics: {
      name: '沈子墨',
      role: '企业客户经理',
      phone: '136-5182-9047',
      email: 'shen.zimo@example.com',
      city: '杭州',
      years: '6 年',
      website: '',
      summary: '6 年企业客户与 SaaS 销售经验，熟悉从线索开发、方案演示、商务谈判到回款续约的完整流程。累计开拓签约企业客户 200+ 家，连续 3 年达成年度回款指标 110% 以上；擅长用 CRM 做商机分层与大客户维护，抗压自驱，结果导向。'
    },
    intention: {
      roles: '企业客户经理 / SaaS 销售经理',
      cities: '杭州 · 上海',
      salaryMin: '12',
      salaryMax: '20',
      availability: '两周内到岗'
    },
    skills: '客户开发、商务谈判、渠道管理、大客户维护、回款管理、CRM 客户管理、招投标、市场调研、方案演示、续约复购',
    education: [
      { school: '浙江工商大学', degree: '本科', major: '市场营销', start: '2016.09', end: '2020.06', desc: '校级营销策划大赛一等奖；连续三年获专业奖学金' }
    ],
    experience: [
      {
        company: '云启数智科技有限公司（示例）', title: '企业客户经理', start: '2023.04', end: '至今', location: '杭州',
        bullets: '负责长三角企业客户开发与 SaaS 软件销售，通过展会、转介绍与电话拓客累计新增签约客户 86 家\n主导年度框架协议商务谈判与招投标，年度回款总额突破 1200 万元，连续 3 年指标完成率超 112%\n建立客户分级跟进机制并优化 CRM 商机管理，重点客户续约率由 76% 提升至 91%，复购增购金额占比达 38%'
      },
      {
        company: '锐驰企业服务集团（示例）', title: '销售代表', start: '2020.07', end: '2023.03', location: '上海',
        bullets: '面向制造业与连锁零售客户推广数字化管理系统，月均新增有效商机 28 个，转化率稳定在 22%\n独立完成需求调研、方案报价与合同回款全流程，连续两年个人业绩位列大区团队前 15%'
      }
    ],
    projects: [
      {
        name: '重点行业标杆客户攻坚专项', role: '项目负责人', start: '2024.03', end: '2024.12', link: '',
        bullets: '牵头制定制造园区批量获客方案，3 个月内完成 40 家目标企业上门拜访与需求诊断\n促成 12 家园区标杆企业签约，带动单季度新增回款 260 万元，并形成可复制渠道合作手册'
      }
    ],
    extras: '2024 年度区域销售冠军（示例）；英语 CET-4（可进行日常英文商务邮件沟通）；C1 驾驶证，可接受短途出差'
  };

  window.ZD_EMPTY = {
    basics: { name: '', role: '', phone: '', email: '', city: '', years: '', website: '', summary: '' },
    intention: { roles: '', cities: '', salaryMin: '', salaryMax: '', availability: '' },
    skills: '',
    education: [{ school: '', degree: '本科', major: '', start: '', end: '', desc: '' }],
    experience: [{ company: '', title: '', start: '', end: '', location: '', bullets: '' }],
    projects: [{ name: '', role: '', start: '', end: '', link: '', bullets: '' }],
    extras: ''
  };

  // 中国经济十强城市（GDP 前十）+ 珠三角其余城市（广州、深圳已在十强中，去重后共 17 个）
  // code 均已对照 BOSS 官方城市字典 /wapi/zpCommon/data/city.json 核实
  window.ZD_CITIES = [
    { name: '上海', code: '101020100', group: 'top10' },
    { name: '北京', code: '101010100', group: 'top10' },
    { name: '深圳', code: '101280600', group: 'top10' },
    { name: '重庆', code: '101040100', group: 'top10' },
    { name: '广州', code: '101280100', group: 'top10' },
    { name: '苏州', code: '101190400', group: 'top10' },
    { name: '成都', code: '101270100', group: 'top10' },
    { name: '杭州', code: '101210100', group: 'top10' },
    { name: '武汉', code: '101200100', group: 'top10' },
    { name: '南京', code: '101190100', group: 'top10' },
    { name: '佛山', code: '101280800', group: 'prd' },
    { name: '东莞', code: '101281600', group: 'prd' },
    { name: '珠海', code: '101280700', group: 'prd' },
    { name: '中山', code: '101281700', group: 'prd' },
    { name: '惠州', code: '101280300', group: 'prd' },
    { name: '江门', code: '101281100', group: 'prd' },
    { name: '肇庆', code: '101280900', group: 'prd' }
  ];

  window.ZD_DEGREES = [
    { value: '', label: '不限（不过滤学历）' },
    { value: '本科', label: '本科' },
    { value: '大专', label: '大专' },
    { value: '硕士', label: '硕士' },
    { value: '博士', label: '博士' },
    { value: '高中', label: '高中' },
    { value: '中专/中技', label: '中专/中技' },
    { value: '初中及以下', label: '初中及以下' }
  ];

  // 职位方向预设：20 个相对优质行业的销售岗（剔除高门槛与低门槛坑岗）+ 扩充的传统行业补充
  // 依据 2025–2026 行业增速、招聘缺口、底薪体系与合规口碑整理（调研摘要见 README / 调研报告）
  window.ZD_JOB_PRESETS = [
    {
      kind: 'sales',
      title: '精选行业销售岗（20 个行业）',
      sub: '已剔除高/低门槛行业 · 筛选依据见下方展开',
      items: [
        { label: '新能源汽车销售', tip: '直营门店', desc: '新势力直营店产品专家/销售顾问，无责底薪普遍6–9K（区别于底薪800–2000的传统合资4S店）' },
        { label: 'SaaS销售', tip: '企业软件', desc: 'CRM/ERP/HR 等企业软件销售，企业数字化采购需求稳定，SDR/销售代表到大客户销售路径清晰' },
        { label: '云计算销售', tip: '云生态', desc: '云服务/云厂商生态伙伴销售，企业上云与数字化升级带来持续的政企客户需求' },
        { label: 'AI应用销售', tip: '企业AI方案', desc: '企业AI客服/数字人/办公助手等应用方案销售，卖成熟产品而非研发算法，门槛适中' },
        { label: '网络安全销售', tip: '安全服务', desc: '安全软件与托管安全服务销售（软件与服务增速快于硬件），优先选产品型厂商' },
        { label: '储能销售', tip: '工商业储能', desc: '工商业储能/储能系统区域销售，面向工厂园区降本需求做方案型销售，避开纯低价比价岗' },
        { label: '无人机销售', tip: '低空行业应用', desc: '行业无人机（巡检/测绘/植保）及配套方案销售，低空经济增量方向，非研发岗' },
        { label: '工业自动化销售', tip: '工控/仪表', desc: '工控自动化、PLC、传感器与仪器仪表销售，受益国产替代，客户黏性强、经验可复利' },
        { label: '电子元器件销售', tip: '分销代理', desc: '电子元器件分销与国产芯片代理商销售（半导体产业链中门槛适中的销售入口）' },
        { label: '医疗器械销售', tip: '设备/耗材', desc: '常规医疗设备与耗材渠道销售（2025年器械招投标回暖），避开需深厚临床背景的手术机器人岗' },
        { label: '跨境物流销售', tip: '货代/海外仓', desc: '跨境货代/FBA/海外仓销售，底薪+毛利提成（优先有自建海外仓与直客资源的中大型公司）' },
        { label: '外贸销售', tip: '出海业务', desc: '机电/制造出口外贸业务开发，中国制造业出海带动岗位需求，英语要求多在四级左右' },
        { label: '展会销售', tip: '会展B2B', desc: '国内外展会展位与企业出海参展服务销售，企业客户付费清晰、回款周期明确' },
        { label: '智能硬件销售', tip: '3C/家居', desc: '智能家居、3C数码、IoT设备渠道销售，品牌体系成熟、终端培训完善' },
        { label: '广告销售', tip: '数字营销', desc: '互联网广告与数字营销方案销售，优先平台直营或头部代理，避开纯拉新返点岗' },
        { label: '快消品销售', tip: '品牌渠道', desc: '食品饮料/日化品牌渠道销售代表，大牌分销体系规范（常见7–10K×14薪），抗周期能力强' },
        { label: '人力资源销售', tip: '企业服务', desc: '招聘外包/RPO/灵活用工等企业人力资源服务销售，企业用工刚需、大专可投' },
        { label: '充电桩销售', tip: '充电基建', desc: '充电桩/液冷超充设备与场站合作销售（B端设备销售，与C端卖车区分），受益充电网络扩建' },
        { label: '宠物用品销售', tip: '宠物经济', desc: '宠物食品/用品品牌渠道与经销商销售，宠物消费保持增长，门槛适中' },
        { label: '酒店销售', tip: '商旅B端', desc: '酒店集团/高星酒店协议客户与大客户销售（面向企业客户签约，非前台服务岗）' }
      ]
    },
    {
      kind: 'service',
      title: '传统行业与服务（补充）',
      sub: '经营/管理/通用岗位补充 · 默认不勾选',
      items: [
        { label: '餐饮管理', tip: '', desc: '连锁餐饮门店日常运营与团队管理' },
        { label: '酒店运营', tip: '', desc: '酒店前厅、客房与综合运营管理' },
        { label: '旅游顾问', tip: '', desc: '文旅产品规划与客户出行咨询' },
        { label: '门店店长', tip: '', desc: '零售门店综合经营与业绩管理' },
        { label: '物流专员', tip: '', desc: '仓储运输调度与物流跟单' },
        { label: '物业经理', tip: '', desc: '住宅/商业物业管理与业主服务' },
        { label: '连锁招商', tip: '', desc: '连锁品牌加盟招商与渠道拓展' },
        { label: '商超店长', tip: '', desc: '商超/生鲜超市现场管理与损耗控制' },
        { label: '采购专员', tip: '', desc: '供应商比价、采购执行与交期跟进' },
        { label: '仓储主管', tip: '', desc: '仓库收发货、库存盘点与人员排班' },
        { label: '建材销售', tip: '', desc: '瓷砖/卫浴/涂料等建材家装渠道销售' },
        { label: '五金机电销售', tip: '', desc: '五金工具、机电设备门店与工程客户销售' },
        { label: '汽车售后顾问', tip: '', desc: '4S店售后接待（服务顾问SA），相比新车销售底薪更稳' },
        { label: '家政运营', tip: '', desc: '家政公司派单调度、阿姨管理与客户服务' }
      ]
    }
  ];

  window.ZD_TONES = [
    { id: 'steady', label: '专业稳重', desc: '突出匹配度与结果' },
    { id: 'warm', label: '热情直接', desc: '表达兴趣与意愿' },
    { id: 'concise', label: '简洁高效', desc: '三句话讲清价值' }
  ];

  window.ZD_DEFAULTS = {
    apply: {
      keywords: '新能源汽车销售,SaaS销售,云计算销售,AI应用销售,储能销售,工业自动化销售,医疗器械销售,跨境物流销售,外贸销售,智能硬件销售',
      city: '101020100',
      salaryMin: '3',
      salaryMax: '50',
      degree: '',
      includeTitles: '',
      excludeTitles: '外包,外派,驻场,实习,电话销售,保险,贷款,信贷,房产经纪,置业顾问,会销,主播,地推',
      excludeCompanies: '劳务派遣',
      excludeJd: '外包,驻场,单休,大小周,拉人头,发展下线',
      dailyCap: 30,
      minDelay: 12,
      maxDelay: 28,
      autoSend: false
    },
    ai: {
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat'
    }
  };

  // 10 款简历模板（8 款高级简约 + 2 款微个性），版式灵感来自 GitHub 高星开源项目
  window.ZD_TEMPLATES = [
    { id: 'jake', name: 'Jake 经典', tag: '简约 ATS', kind: 'clean', accent: '#1d1d1f', note: '居中姓名与细线分节，经典稳妥' },
    { id: 'awesome', name: 'Awesome 雅线', tag: '高级简约', kind: 'clean', accent: '#0a4a8f', note: '大字号层次与细色线分区' },
    { id: 'open', name: 'OpenResume 净白', tag: '纯净黑白', kind: 'clean', accent: '#1d1d1f', note: '黑白无花饰，网申 ATS 友好' },
    { id: 'rendercv', name: 'RenderCV 浅底章', tag: '清爽现代', kind: 'clean', accent: '#0a4a8f', note: '浅底标题块配右对齐日期' },
    { id: 'deedy', name: 'Deedy 左时栏', tag: '左日期双栏', kind: 'clean', accent: '#0a4a8f', note: '左日期窄栏 + 右内容区' },
    { id: 'swiss', name: '瑞士网格', tag: '左标题网格', kind: 'clean', accent: '#8f2d3c', note: '左章节名右内容的网格秩序' },
    { id: 'sidebar', name: 'Azurill 浅侧栏', tag: '双栏侧栏', kind: 'clean', accent: '#0a4a8f', note: '浅侧栏放技能联系，主栏写经历' },
    { id: 'timeline', name: '轻时间轴', tag: '节点时间线', kind: 'clean', accent: '#0f6b5c', note: '竖线圆点串经历，底格排教育' },
    { id: 'editorial', name: '杂志编辑风', tag: '微个性 · 衬线', kind: 'bold', accent: '#0a4a8f', note: '衬线大标题与章节序号，杂志质感' },
    { id: 'ink', name: '墨蓝横幅', tag: '微个性 · 深头版', kind: 'bold', accent: '#0a4a8f', note: '深色通栏头版反白姓名，醒目出挑' }
  ];

  // 关键词词典：技术 + 销售/商务 + 通用职能（用于本地匹配度分析与缺失项提示，非大模型）
  window.ZD_KEYWORDS = [
    'Java', 'Python', 'Go', 'Golang', 'C++', 'C#', 'Rust', 'JavaScript', 'TypeScript', 'SQL',
    'React', 'Vue', 'Angular', 'Node.js', 'Spring Boot', 'Spring Cloud', 'Django', 'Flask', 'FastAPI',
    'MySQL', 'PostgreSQL', 'Oracle', 'MongoDB', 'Redis', 'Elasticsearch', 'Kafka', 'RabbitMQ', 'RocketMQ',
    'Docker', 'Kubernetes', 'K8s', 'Linux', 'Git', 'Nginx', 'CI/CD', 'DevOps',
    '微服务', '分布式', '高并发', '高可用', '性能优化', '系统设计', '消息队列', '缓存', '分库分表',
    '订单', '支付', '履约', '电商', 'SaaS', '中台', '供应链', '风控',
    '数据分析', '数据仓库', 'Spark', 'Flink', 'Hadoop', 'ETL', '机器学习', '深度学习', '大模型', 'LLM', 'RAG', 'LangChain', 'Agent',
    '前端', '后端', '全栈', '移动端', '测试', '运维', '架构', '团队管理', '项目管理', '需求分析', '产品设计', '英语',
    // 销售与商务
    '销售', '客户开发', '客户维护', '大客户', 'KA', '渠道', '渠道管理', '招商', '回款', '商务谈判', '谈判',
    '陌拜', '展会', '招投标', '投标', 'CRM', '复购', '续约', '转化率', '客单价', '市场拓展', '区域开拓', '经销商',
    '代理商', '分销', 'B2B', '外贸', '跨境电商', '海外', '解决方案', '客户成功', '售前', '售后', '门店', '零售', '快消',
    '业绩目标', '目标管理', '抗压', '商务拓展', 'BD', '合同谈判', '报价', '回款率', '线索', '商机',
    // 运营、市场与综合职能
    '运营', '新媒体', '短视频', '内容运营', '用户增长', '社群运营', '社群', '品牌', '营销策划', '活动策划', '文案',
    '市场推广', '市场调研', '品牌推广', '直播', '私域', '采购', '供应商管理', '仓储', '物流', '库存',
    '财务', '会计', '出纳', '税务', '成本管控', '预算', '行政', '人力资源', '招聘', '员工培训', '薪酬', '绩效',
    '客服', '客户投诉', '质量管理', '生产制造', '精益生产', 'CAD', 'SolidWorks', '项目管理', 'PMP', '沟通协调'
  ].filter(function (v, i, arr) { return arr.indexOf(v) === i; });

  window.ZD_RESEARCH = {
    projects: [
      {
        name: 'get_jobs（工作无忧）', stack: 'Java 21 · Spring Boot · Playwright', stars: '10k+',
        path: '桌面端 Playwright 驱动真实浏览器，网页表单配置，AI 按 JD 生成招呼语',
        borrow: '持久登录、黑名单、图片简历、企业微信通知、AI 失败回退默认话术',
        limit: '体积重（JDK + 构建）；作者明确提示 BOSS 有检测机制，不要依赖程序投递',
        url: 'https://github.com/loks666/get_jobs'
      },
      {
        name: 'GeekGeekRun（牛人快跑）', stack: 'Electron · Puppeteer · TypeScript', stars: '1.2k+',
        path: '桌面客户端，快速海投、自动开聊、两阶段 AI 职位筛选、登录助手',
        borrow: '“AI 粗筛 → 详情复核”两阶段匹配；无法确定时跳过而不是乱投',
        limit: '仅 BOSS；README 明确说明与用户协议条款相冲突，存在限权/封号风险',
        url: 'https://github.com/geekgeekrun/geekgeekrun'
      },
      {
        name: 'boss-auto-apply（轻量版）', stack: 'Tampermonkey · 纯前端', stars: '1k+（合并统计）',
        path: '油猴脚本，4–10 秒随机间隔、每日 150 上限、30 天去重、两周活跃度过滤',
        borrow: '固定安全上限、跨天去重、试运行、验证码立即停',
        limit: '依赖 Vue 内部实例与 friend/add 接口；接口与页面一改版即失效，纯接口调用风控更高',
        url: 'https://github.com/ultraplan-bit/boss-auto-apply'
      },
      {
        name: 'job-chat-copilot', stack: '浏览器插件 · Go 本地服务 · LLM', stars: '开源项目',
        path: '插件只做页面内真实事件操作，本地服务做编排、限速、LLM 网关与 SQLite 账本',
        borrow: '“默认进审核队列，确认后发送”；护栏不可关闭；验证码/掉登录全局暂停',
        limit: '架构组件多，部署重；作者坦言输入框是最脆弱的选择器环节',
        url: 'https://github.com/LinuxSuRen/job-chat-copilot'
      },
      {
        name: 'AIHawk', stack: 'Python · Playwright 系 · LangChain', stars: '32k+',
        path: '海外主流路线：读简历 → 匹配职位 → 用户挑选确认 → 自动填表投递',
        borrow: '“用户先选岗、再批量投递”的确认节点；申请结果截图留档',
        limit: '不覆盖国内平台；媒体与作者均提示平台禁止自动化、LLM 可能编造内容',
        url: 'https://github.com/feder-cr/Jobs_Applier_AI_Agent_AIHawk'
      }
    ],
    resumeTools: [
      { name: 'Jake’s Resume（jakegut/resume）', note: '模板「Jake 经典」灵感来源：MIT 开源 LaTeX 单栏模板，居中姓名与小标题细线，高星简洁经典。', url: 'https://github.com/jakegut/resume' },
      { name: 'Awesome-CV（posquit0/Awesome-CV）', note: '模板「Awesome 雅线」灵感来源：GitHub 约 29.7k★ 的 LaTeX 简历模板，字号层次与克制的强调色著称。', url: 'https://github.com/posquit0/Awesome-CV' },
      { name: 'OpenResume（xitanggg/open-resume）', note: '模板「OpenResume 净白」灵感来源：GitHub 约 8.3k★ 的开源简历工具，强调 ATS 可读与干净排版。', url: 'https://github.com/xitanggg/open-resume' },
      { name: 'RenderCV', note: '模板「RenderCV 浅底章」灵感来源：GitHub 约 18k★，YAML 内容与主题分离，浅底标题与统一日期层级。', url: 'https://github.com/rendercv/rendercv' },
      { name: 'Deedy-Resume 及中文版', note: '模板「Deedy 左时栏」灵感来源：左侧时间/标签栏 + 右侧经历区的经典双栏网格（dyweb/Deedy-Resume-for-Chinese 支持中文）。', url: 'https://github.com/dyweb/Deedy-Resume-for-Chinese' },
      { name: 'universal-resume（WebPraktikos）', note: '模板「瑞士网格」灵感来源：GitHub 约 1.8k★ 的极简网格 CV，左标题列 + 右内容列的秩序感。', url: 'https://github.com/WebPraktikos/universal-resume' },
      { name: 'Reactive Resume · Azurill', note: '模板「Azurill 浅侧栏」灵感来源：GitHub 25k+★ 开源简历生成器中的浅色侧栏双栏模板。', url: 'https://github.com/AmruthPillai/Reactive-Resume' },
      { name: 'AltaCV（liantze/AltaCV）', note: '模板「轻时间轴」灵感来源：色彩分组与竖向时间线条目设计，提升扫读效率。', url: 'https://github.com/liantze/AltaCV' },
      { name: 'JSON Resume · elegant / even 主题', note: '模板「杂志编辑风」（微个性）灵感参考之一：经典优雅主题中的衬线标题、双线与小写字母分节。', url: 'https://jsonresume.org/' },
      { name: 'moderncv / 墨蓝头版设计', note: '模板「墨蓝横幅」（微个性）灵感参考：深色通栏头版与反白字体的现代履历表达，兼顾醒目与克制。', url: 'https://github.com/xdanaux/moderncv' },
      { name: 'JSON Resume 标准', note: '结构化简历数据标准，事实与版式分离。', url: 'https://jsonresume.org/' }
    ],
    facts: [
      '平台规则并不欢迎自动化：BOSS 直聘用户协议不允许未经许可的脚本、插件等第三方工具接入，也不允许用模拟程序读取平台数据。',
      '“自动发送”经常是假成功：公开实测显示，网页脚本模拟点击发送时，消息会先显示、随后被服务端丢弃。纯脚本无法可靠完成发送。',
      '额度不是目标，投得多不等于回复多：每日主动开聊额度随账号与会员等级变化（公开反馈免费用户约 40–100 次）；投递-回复比过低、话术高度重复，本身就是风控信号。'
    ],
    sources: [
      { label: 'get_jobs README / 项目说明（loks666）', url: 'https://github.com/loks666/get_jobs' },
      { label: 'GeekGeekRun 使用必读及免责声明', url: 'https://github.com/geekgeekrun/geekgeekrun' },
      { label: 'boss-auto-apply README（ultraplan-bit）', url: 'https://github.com/ultraplan-bit/boss-auto-apply' },
      { label: 'job-chat-copilot README（LinuxSuRen）', url: 'https://github.com/LinuxSuRen/job-chat-copilot' },
      { label: 'BOSS 求职端 DOM/URI 实测笔记（2026-10）', url: 'https://github.com/LemonShark0128/boss-zhipin-jobhunt/blob/main/docs/boss-site-notes.md' },
      { label: 'JobPilot BOSS DOM 手册', url: 'https://github.com/MaTouNB/JobPilot/blob/main/docs/05-boss-dom-handbook.md' },
      { label: 'AI-BOSS 海投助手（Greasy Fork）', url: 'https://greasyfork.org/zh-CN/scripts/611004' },
      { label: 'AIHawk', url: 'https://github.com/feder-cr/Jobs_Applier_AI_Agent_AIHawk' },
      { label: 'BOSS 直聘自动投递风险说明（第三方整理）', url: 'https://resume.skystudio.work/boss-zhipin-fenghao.html' },
      { label: 'BOSS 每日打招呼额度说明（第三方整理）', url: 'https://jobgenius.cn/guide/boss-daily-greet-limit' }
    ]
  };
})();
