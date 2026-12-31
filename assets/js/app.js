/* 职达 · 前端应用逻辑 */
(function () {
  'use strict';

  var $ = function (s, root) { return (root || document).querySelector(s); };
  var $$ = function (s, root) { return Array.prototype.slice.call((root || document).querySelectorAll(s)); };
  var LS = { profile: 'zhida.profile.v1', ui: 'zhida.ui.v1', apply: 'zhida.apply.v3', greeting: 'zhida.greeting.v1', ai: 'zhida.ai.v1' };
  var ENGINE_BASE = (location.protocol.indexOf('http') === 0 && location.port === '8765') ? location.origin : 'http://127.0.0.1:8765';
  var IS_ONLINE_PREVIEW = location.protocol === 'https:';
  var S = {
    profile: null,
    ui: {
      view: 'overview', editorTab: 'basics', template: 'jake', accent: '#0a4a8f', projectOpen: false,
      tone: 'steady', jobTitle: '', company: '', jd: '', greeting: '', greetingSource: '',
      variant: 0, match: null
    },
    apply: null,
    ai: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: '' },
    greetingDefault: '',
    engine: {
      online: false, info: null, source: null, running: false, serverState: 'idle',
      runId: null, stats: { scanned: 0, sent: 0, skipped: 0, failed: 0 },
      current: '', canResume: false, resumeLabel: '', logCount: 0,
      pollTimer: null, simAbort: false, lastPausedType: '', token: ''
    },
    saveTimer: null, previewRaf: null, jdCountTimer: null
  };

  /* ================= 工具 ================= */
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function esc(v) { return window.ZDResume.esc(v); }
  function splitList(v) { return String(v || '').split(/[,，、;；\n]+/).map(function (s) { return s.trim(); }).filter(Boolean); }
  function getPath(obj, path) {
    var parts = String(path).split('.'), cur = obj;
    for (var i = 0; i < parts.length; i++) { if (cur == null) return ''; cur = cur[parts[i]]; }
    return cur == null ? '' : cur;
  }
  function setPath(obj, path, val) {
    var parts = String(path).split('.'), cur = obj;
    for (var i = 0; i < parts.length - 1; i++) { cur = cur[parts[i]]; }
    cur[parts[parts.length - 1]] = val;
  }
  function readLS(key, def) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : def; } catch (e) { return def; }
  }
  function writeLS(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
  function mergeDeep(base, patch) {
    if (Array.isArray(base)) return Array.isArray(patch) ? patch : base;
    if (base && typeof base === 'object') {
      var out = {};
      Object.keys(base).forEach(function (k) { out[k] = (patch && typeof patch === 'object' && k in patch) ? mergeDeep(base[k], patch[k]) : base[k]; });
      if (patch && typeof patch === 'object') Object.keys(patch).forEach(function (k) { if (!(k in out)) out[k] = patch[k]; });
      return out;
    }
    return patch === undefined ? base : patch;
  }
  var toastTimer = null;
  function toast(msg, ms) {
    var el = $('#toast'); if (!el) return;
    el.textContent = msg; el.classList.add('is-show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.remove('is-show'); }, ms || 2600);
  }
  function nowTime() { var d = new Date(); return [d.getHours(), d.getMinutes(), d.getSeconds()].map(function (n) { return ('0' + n).slice(-2); }).join(':'); }
  function saveState(text) { var el = $('#saveState'); if (el) el.textContent = text; }
  function persistAll() {
    clearTimeout(S.saveTimer); S.saveTimer = null;
    writeLS(LS.profile, S.profile);
    writeLS(LS.ui, { view: S.ui.view, editorTab: S.ui.editorTab, template: S.ui.template, accent: S.ui.accent, tone: S.ui.tone, jobTitle: S.ui.jobTitle, company: S.ui.company, jd: S.ui.jd, greeting: S.ui.greeting, greetingSource: S.ui.greetingSource });
    writeLS(LS.apply, S.apply);
    writeLS(LS.ai, { baseUrl: S.ai.baseUrl, model: S.ai.model });
    writeLS(LS.greeting, { defaultGreeting: S.greetingDefault });
    saveState('已自动保存 ' + nowTime());
  }
  function saveNow() { persistAll(); }
  function saveSoon() {
    clearTimeout(S.saveTimer); saveState('正在保存…');
    S.saveTimer = setTimeout(persistAll, 450);
  }
  function copyText(text, okMsg) {
    if (!text) { toast('没有可复制的内容'); return; }
    var done = function () { toast(okMsg || '已复制到剪贴板'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('复制失败，请手动选择文本复制'); }
      ta.remove();
    }
  }
  function download(filename, content, mime) {
    var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function deepCloneSafe(o) { return clone(o); }

  /* ================= 数据加载 ================= */
  function isUntouchedSample(p) {
    return !!(p && p.basics && p.basics.name === (window.ZD_SAMPLE.basics || {}).name && JSON.stringify(p.basics) === JSON.stringify(window.ZD_SAMPLE.basics));
  }
  function loadAll() {
    var savedProfile = readLS(LS.profile, null);
    // 新访客或只看过未改过的示例简历：默认从空白简历起步；改过内容的用户完整保留
    S.profile = (savedProfile && savedProfile.basics && !isUntouchedSample(savedProfile))
      ? mergeDeep(clone(window.ZD_EMPTY), savedProfile) : clone(window.ZD_EMPTY);
    var ui = readLS(LS.ui, null);
    if (ui && typeof ui === 'object') {
      Object.keys(S.ui).forEach(function (k) { if (k in ui && k !== 'match') S.ui[k] = ui[k]; });
      if (['overview', 'resume', 'greeting', 'apply', 'scheme'].indexOf(S.ui.view) === -1) S.ui.view = 'overview';
      // 清理上一版已知错误模板在本地缓存留下的病句，避免刷新后仍展示「目标岗位岗位 / 岗位相关技能 / 多年」假文
      if (/目标岗位岗位|岗位相关技能|多年相关岗位工作经验|多年实战经验/.test(S.ui.greeting || '')) {
        S.ui.greeting = ''; S.ui.greetingSource = '';
      }
      if (['basics', 'intention', 'career', 'education', 'skills', 'experience', 'projects'].indexOf(S.ui.editorTab) === -1) S.ui.editorTab = 'basics';
      if (S.ui.editorTab === 'experience' || S.ui.editorTab === 'projects') S.ui.editorTab = 'career';
    }
    if (S.ui.template === 'classic') S.ui.template = 'jake';
    if (S.ui.template === 'modern') S.ui.template = 'sidebar';
    S.ui.template = window.ZDResume.templateId(S.ui.template);
    if (!/^#[0-9a-fA-F]{6}$/.test(String(S.ui.accent || ''))) S.ui.accent = '#0a4a8f';
    if (typeof S.ui.projectOpen !== 'boolean') {
      S.ui.projectOpen = (S.profile.projects || []).some(function (x) { return (x.name || '').trim() || (x.bullets || '').trim(); });
    }
    var applySaved = readLS(LS.apply, null);
    S.apply = mergeDeep(clone(window.ZD_DEFAULTS.apply), applySaved || {});
    if (!applySaved) {
      // 切换到销售岗版投递配置：保留旧版投递节奏与目标城市，其余采用新版默认
      var oldApply = readLS('zhida.apply.v2', null) || readLS('zhida.apply.v1', null) || {};
      ['dailyCap', 'minDelay', 'maxDelay', 'paceMode', 'city'].forEach(function (k) { if (oldApply[k] != null) S.apply[k] = oldApply[k]; });
    }
    if (['steady', 'standard', 'custom'].indexOf(S.apply.paceMode) === -1) S.apply.paceMode = 'auto';
    var aiSaved = readLS(LS.ai, null);
    if (aiSaved) { if (aiSaved.baseUrl) S.ai.baseUrl = aiSaved.baseUrl; if (aiSaved.model) S.ai.model = aiSaved.model; }
    try { S.ai.apiKey = sessionStorage.getItem('zhida.aiKey') || ''; } catch (e) {}
    var gSaved = readLS(LS.greeting, null);
    if (gSaved && gSaved.defaultGreeting) S.greetingDefault = gSaved.defaultGreeting;
  }

  /* ================= 导航 ================= */
  var VIEW_TITLES = { overview: '概览', resume: '写简历', greeting: '打招呼', apply: '去投递', scheme: '说明' };
  function go(view) {
    if (VIEW_TITLES[view] == null) view = 'overview';
    S.ui.view = view;
    // 先原子地完成 DOM 状态切换与视图持久化，保证导航高亮、当前页面和刷新恢复永远一致
    $$('.nav-item').forEach(function (b) { b.classList.toggle('is-active', b.dataset.view === view); });
    $$('.view').forEach(function (v) { v.classList.toggle('is-active', v.id === 'view-' + view); });
    var cr = $('#crumbCurrent'); if (cr) cr.textContent = VIEW_TITLES[view];
    try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, 0); }
    saveNow();
    try {
      if (view === 'apply') {
        checkEngine(true);
        var synced = syncApplyFromIntention(false);
        if (synced) toast('已按你的简历意向带入投递关键词与目标城市');
      }
      if (view === 'greeting') {
        updateGreetModeBadge();
        if (!(S.ui.jobTitle || '').trim()) {
          var roleGuess = String((S.profile.intention && S.profile.intention.roles) || '').split(/[\/、,，]/)[0].trim() || (S.profile.basics && S.profile.basics.role) || '';
          if (roleGuess) { S.ui.jobTitle = roleGuess; var jt = $('#jobTitleInput'); if (jt) jt.value = roleGuess; }
        }
        if (!(S.ui.jd || '').trim()) {
          var a0 = window.ZDGreet.analyze(S.profile, '', S.ui.jobTitle);
          S.ui.match = a0; updateMatchUI(a0);
          if (!(S.ui.greeting || '').trim() && window.ZDGreet.hasResumeFacts(S.profile)) {
            var g0 = window.ZDGreet.generate(S.profile, { jd: '', title: S.ui.jobTitle, company: S.ui.company, tone: S.ui.tone, variant: 0, analysis: a0 });
            if (!g0.isPlaceholder) setGreeting(g0.text, '按简历已填信息生成 · 粘贴 JD 后可按岗位定制');
            else setGreeting('', '');
          } else if (!(S.ui.greeting || '').trim()) {
            setGreeting('', '');
          }
        }
        saveNow();
      }
    } catch (err) { console.error('navigation hook error', err); }
  }

  /* ================= 概览 ================= */
  function updateOverview() {
    var c = window.ZDResume.completeness(S.profile);
    var name = (S.profile.basics && S.profile.basics.name) || '未命名';
    var el = $('#pipeResumeMeta'); if (el) el.textContent = name + ' · 完整度 ' + c.score + '%';
    var gy = $('#pipeGreetMeta'); if (gy) gy.textContent = S.ui.greeting ? ('当前招呼语 ' + S.ui.greeting.length + ' 字') : '只引用简历里的事实';
    var cap = $('#boardCap'); if (cap) cap.textContent = S.apply.dailyCap;
    var dl = $('#boardDelay'); if (dl) dl.textContent = S.apply.minDelay + '–' + S.apply.maxDelay;
    var bs = $('#boardSent'); if (bs) bs.textContent = S.engine.stats.sent || 0;
    var chip = $('#boardModeChip'); if (chip) chip.textContent = S.engine.running ? '引擎运行中' : (S.engine.serverState === 'done' ? '本次已完成' : '人工兜底');
    var pr = $('#pipeRunState');
    if (pr) pr.textContent = S.engine.running ? '运行中' : (S.engine.serverState === 'done' ? '已完成' : '待启动');
    var step = document.querySelector('.pipe-step.is-next');
    if (step) step.classList.toggle('is-done', S.engine.serverState === 'done' && !S.engine.running);
  }

  /* ================= 简历工坊（分步引导，无标签列表） ================= */
  var WIZ_STEPS = [
    ['basics', '基本信息'], ['intention', '求职意向'], ['career', '工作与项目'],
    ['education', '教育经历'], ['skills', '技能证书']
  ];
  function stepIndexOf(id) {
    if (id === 'experience' || id === 'projects') return 2;
    for (var i = 0; i < WIZ_STEPS.length; i++) { if (WIZ_STEPS[i][0] === id) return i; }
    return 0;
  }
  function stepHasContent(id) {
    var p = S.profile || {};
    if (id === 'basics') return !!((p.basics.name || '').trim() && ((p.basics.phone || '').trim() || (p.basics.email || '').trim()));
    if (id === 'intention') return !!((p.intention.roles || '').trim() || (p.intention.cities || '').trim());
    if (id === 'career') return (p.experience || []).some(function (e) { return (e.company || '').trim() || (e.bullets || '').trim(); }) || (p.projects || []).some(function (e) { return (e.name || '').trim(); });
    if (id === 'education') return (p.education || []).some(function (e) { return (e.school || '').trim(); });
    if (id === 'skills') return !!(String(p.skills || '').trim() || String(p.extras || '').trim());
    return false;
  }
  function syncWizardChrome(tab) {
    var idx = stepIndexOf(tab), last = WIZ_STEPS.length - 1;
    var segs = $$('#wizardBars .wizard-seg');
    segs.forEach(function (seg, i) {
      var cur = i === idx, filled = stepHasContent(WIZ_STEPS[i][0]);
      seg.classList.toggle('is-current', cur);
      if (cur) seg.setAttribute('aria-current', 'step'); else seg.removeAttribute('aria-current');
      var bar = seg.querySelector('i');
      if (bar) { bar.classList.toggle('is-current', cur); bar.classList.toggle('is-filled', filled && !cur); }
    });
    var doneCount = WIZ_STEPS.filter(function (s) { return stepHasContent(s[0]); }).length;
    var title = $('#wizardStepTitle'), count = $('#wizardStepCount'), prev = $('#btnStepPrev'), next = $('#btnStepNext'), tip = $('#wizardTip');
    if (title) title.textContent = '第 ' + (idx + 1) + ' 步 · ' + WIZ_STEPS[idx][1];
    if (count) count.textContent = (idx + 1) + ' / ' + WIZ_STEPS.length + ' · 已填 ' + doneCount + '/' + WIZ_STEPS.length;
    if (prev) prev.disabled = idx === 0;
    if (next) next.textContent = idx < last ? '下一步：' + WIZ_STEPS[idx + 1][1] + ' →' : '去导出简历 ↓';
    if (tip) tip.textContent = idx < last ? '不填也能直接进入「' + WIZ_STEPS[idx + 1][1] + '」' : '无需全部填完也可下载文件';
  }
  function focusFirstField() {
    if (window.innerWidth <= 960) return; // 手机端不自动弹键盘遮挡页面
    var first = $('#editorFields input[data-path]');
    if (first) { try { first.focus({ preventScroll: true }); } catch (e) {} }
  }
  function stickyOffset() {
    var nav = document.querySelector('.topnav');
    return (nav ? nav.offsetHeight : 60) + 12;
  }
  function finishResumeSteps() {
    var panel = document.querySelector('.export-panel');
    if (panel) {
      panel.classList.add('is-highlight');
      setTimeout(function () { panel.classList.remove('is-highlight'); }, 2400);
      var topAbs = window.scrollY + panel.getBoundingClientRect().top;
      window.scrollTo({ top: Math.max(0, topAbs - stickyOffset() - 24), behavior: 'instant' });
    }
    toast('已到导出区：可直接下载 PDF / Word，或点下方按钮继续写岗位招呼语', 4500);
  }
  function goWizardStep(targetIdx, moveFocus) {
    var last = WIZ_STEPS.length - 1;
    if (targetIdx > last) { finishResumeSteps(); return; }
    var idx = Math.max(0, targetIdx);
    S.ui.editorTab = WIZ_STEPS[idx][0];
    renderEditor(); schedulePreview(); saveSoon();
    var wrap = $('#editorFields'); if (wrap) wrap.scrollTop = 0;
    var card = document.querySelector('.editor-card');
    if (card) {
      var r = card.getBoundingClientRect();
      if (r.top < 70 || window.innerWidth <= 960) window.scrollTo({ top: Math.max(0, window.scrollY + r.top - stickyOffset()), behavior: 'instant' });
    }
    if (moveFocus !== false) setTimeout(focusFirstField, 80);
  }

  function fInput(label, path, val, ph, type) {
    return '<label class="field"><span>' + label + '</span><input type="' + (type || 'text') + '" data-path="' + path + '" value="' + esc(val) + '" placeholder="' + esc(ph || '') + '"></label>';
  }
  function fArea(label, path, val, rows, ph, extra) {
    return '<label class="field"><span>' + label + (extra || '') + '</span><textarea data-path="' + path + '" rows="' + (rows || 4) + '" placeholder="' + esc(ph || '') + '">' + esc(val) + '</textarea></label>';
  }
  function renderEditor() {
    var idx = stepIndexOf(S.ui.editorTab);
    S.ui.editorTab = WIZ_STEPS[idx][0];
    syncWizardChrome(S.ui.editorTab);
    var p = S.profile, tab = S.ui.editorTab, html = '';
    if (tab === 'basics') {
      var b = p.basics;
      html += '<div class="form-row two">' + fInput('姓名', 'basics.name', b.name, '例如：王小明') + fInput('求职意向 / 头衔', 'basics.role', b.role, '例如：大客户销售经理') + '</div>';
      html += '<div class="form-row two">' + fInput('手机', 'basics.phone', b.phone, '138-0000-0000') + fInput('邮箱', 'basics.email', b.email, 'name@example.com', 'email') + '</div>';
      html += '<div class="form-row two">' + fInput('所在城市', 'basics.city', b.city, '上海') + fInput('工作年限', 'basics.years', b.years, '3 年') + '</div>';
      html += fInput('主页 / 个人作品（可选）', 'basics.website', b.website, '个人主页或作品集链接（没有可留空）');
      html += '<label class="field"><span>个人简介 <button class="btn btn-link btn-sm" type="button" data-action="gen-summary" id="btnGenSummary">' + (window.ZDGreet.llmConfig(S.ai).ready ? 'AI 润色摘要' : '整理 / 生成摘要') + '</button></span><textarea data-path="basics.summary" rows="5" placeholder="X 年×岗位经验，擅长……，曾负责……并取得……业绩，用 60–110 字讲清你的核心价值。">' + esc(b.summary) + '</textarea></label>';
      html += '<p class="editor-tip">摘要只基于你填写的真实经历。未配置 AI 接口时，会用本地模板根据技能与经历自动拼一段，可继续手动修改。</p>';
    } else if (tab === 'intention') {
      var it = p.intention;
      html += '<div class="form-row two">' + fInput('意向岗位', 'intention.roles', it.roles, '销售经理 / 大客户代表 / 渠道销售') + fInput('意向城市', 'intention.cities', it.cities, '上海 · 深圳 · 广州') + '</div>';
      html += '<div class="form-row three">' + fInput('期望月薪下限（K）', 'intention.salaryMin', it.salaryMin, '6', 'number') + fInput('期望月薪上限（K）', 'intention.salaryMax', it.salaryMax, '15', 'number') + fInput('到岗时间', 'intention.availability', it.availability, '一周内到岗') + '</div>';
      html += '<p class="editor-tip">求职意向会显示在简历中，也用于招呼语与岗位筛选。销售岗常写「底薪+提成」区间或期望月薪区间，建议填真实可接受的范围。</p>';
    } else if (tab === 'career') {
      html += '<p class="editor-tip">优先写“做了什么 + 怎么做的 + 拿到什么结果”。销售岗建议写出业绩数字（如年销售额、回款额、开发客户数、转化率、排名）。</p>';
      (p.experience || []).forEach(function (e, i) {
        html += '<div class="entry"><div class="entry-head"><strong>工作经历 ' + ('0' + (i + 1)).slice(-2) + '</strong>' + (p.experience.length > 1 ? '<button class="entry-remove" type="button" data-action="remove-entry" data-list="experience" data-index="' + i + '">移除</button>' : '') + '</div>';
        html += '<div class="form-row two">' + fInput('公司名称', 'experience.' + i + '.company', e.company, '公司全称（示例公司请注明）') + fInput('职位名称', 'experience.' + i + '.title', e.title, '大客户销售经理') + '</div>';
        html += '<div class="form-row three">' + fInput('开始时间', 'experience.' + i + '.start', e.start, '2023.07') + fInput('结束时间', 'experience.' + i + '.end', e.end, '至今') + fInput('工作城市', 'experience.' + i + '.location', e.location, '上海') + '</div>';
        html += fArea('工作要点（每行一条，建议 2–4 条）', 'experience.' + i + '.bullets', e.bullets, 5, '例如：主导区域客户开发，年回款突破 1200 万元\n例如：优化客户分层跟进，重点客户续约率提升至 91%');
        html += '</div>';
      });
      html += '<button class="add-entry" type="button" data-action="add-entry" data-list="experience">＋ 添加一段工作经历</button>';
      var prOpen = S.ui.projectOpen || (p.projects || []).some(function (x) { return (x.name || '').trim() || (x.bullets || '').trim(); });
      html += '<details class="project-sub" id="projectSubDetails"' + (prOpen ? ' open' : '') + '><summary><span>代表性项目 / 专项经历 <small>选填，点此处展开（大客户攻坚、渠道搭建等）</small></span></summary><div class="project-sub-inner">';
      (p.projects || []).forEach(function (e, i) {
        html += '<div class="entry"><div class="entry-head"><strong>项目经历 ' + ('0' + (i + 1)).slice(-2) + '</strong>' + (p.projects.length > 1 ? '<button class="entry-remove" type="button" data-action="remove-entry" data-list="projects" data-index="' + i + '">移除</button>' : '') + '</div>';
        html += '<div class="form-row two">' + fInput('项目 / 专项名称', 'projects.' + i + '.name', e.name, '例如：华东区重点客户拓展项目') + fInput('担任角色', 'projects.' + i + '.role', e.role, '例如：项目负责人 / 核心成员') + '</div>';
        html += '<div class="form-row three">' + fInput('开始时间', 'projects.' + i + '.start', e.start, '2025.03') + fInput('结束时间', 'projects.' + i + '.end', e.end, '2025.11') + fInput('项目链接（可选）', 'projects.' + i + '.link', e.link, 'https://…') + '</div>';
        html += fArea('项目要点（每行一条）', 'projects.' + i + '.bullets', e.bullets, 4, '例如：牵头开拓 30 家区域经销商，半年内回款 800 万元');
        html += '</div>';
      });
      html += '<button class="add-entry" type="button" data-action="add-entry" data-list="projects">＋ 添加一段项目经历</button></div></details>';
    } else if (tab === 'education') {
      (p.education || []).forEach(function (e, i) {
        html += '<div class="entry"><div class="entry-head"><strong>教育经历 ' + ('0' + (i + 1)).slice(-2) + '</strong>' + (p.education.length > 1 ? '<button class="entry-remove" type="button" data-action="remove-entry" data-list="education" data-index="' + i + '">移除</button>' : '') + '</div>';
        html += '<div class="form-row two">' + fInput('学校', 'education.' + i + '.school', e.school, '学校名称') + fInput('专业', 'education.' + i + '.major', e.major, '计算机科学与技术') + '</div>';
        html += '<div class="form-row three">' + fInput('学历', 'education.' + i + '.degree', e.degree, '本科') + fInput('开始时间', 'education.' + i + '.start', e.start, '2017.09') + fInput('结束时间', 'education.' + i + '.end', e.end, '2021.06') + '</div>';
        html += fArea('补充（可选）', 'education.' + i + '.desc', e.desc, 2, '主修课程、奖学金、竞赛等');
        html += '</div>';
      });
      html += '<button class="add-entry" type="button" data-action="add-entry" data-list="education">＋ 添加一段教育经历</button>';
    } else if (tab === 'skills') {
      html += fArea('专业技能（用顿号或逗号分隔）', 'skills', p.skills, 4, '例如：客户开发、商务谈判、渠道管理、大客户维护、CRM 系统', '<span class="hint">会用于 JD 匹配与招呼语</span>');
      html += '<p class="editor-tip">只写能经得起追问的技能。顺序上把与目标岗位最相关的放在前面，匹配分析和招呼语会优先使用。</p>';
      html += fArea('证书 / 荣誉 / 其他补充（每行一条）', 'extras', p.extras, 4, '阿里云 ACP 认证\n2023 年度优秀员工');
      html = html.replace('<label class="field"><span>专业技能（用顿号或逗号分隔）<span class="hint">会用于 JD 匹配与招呼语</span></span>', '<label class="field"><span>专业技能（用顿号或逗号分隔）</span><span class="hint" style="display:block;margin:-2px 0 6px;font-weight:400">会用于 JD 匹配与招呼语；把最相关的放在前面</span>');
    }
    var wrap = $('#editorFields'); wrap.innerHTML = html; wrap.scrollTop = 0;
  }

  function schedulePreview() {
    if (S.previewRaf) return;
    S.previewRaf = requestAnimationFrame(function () { S.previewRaf = null; renderPreview(); });
  }
  function buildTemplateGallery() {
    var wrap = $('#templateGallery');
    if (!wrap || !window.ZD_TEMPLATES) return;
    var twMap = {
      jake: '<div class="tw-c"><i class="tw-title"></i><i class="tw-sub"></i><i class="tw-line tw-acc" style="height:1px;opacity:.4"></i><i></i><i></i><i style="width:85%"></i><i class="tw-line" style="height:1px"></i><i></i></div>',
      awesome: '<div class="tw-a"><i class="tw-title"></i><i class="tw-acc" style="width:28%;height:3px;margin-bottom:4px"></i><i class="tw-acc" style="width:16%;height:5px"></i><i style="margin-bottom:3px"></i><i class="tw-acc" style="width:16%;height:5px"></i><i style="margin-bottom:3px"></i></div>',
      open: '<div class="tw-o"><i class="tw-title"></i><i style="height:1px;background:#444"></i><i class="tw-title" style="width:26%;height:3.5px;margin:3px 0"></i><i></i><i></i><i class="tw-title" style="width:26%;height:3.5px;margin:3px 0"></i><i></i></div>',
      rendercv: '<div class="tw-r"><i class="tw-title" style="width:40%;height:4.5px"></i><i class="tw-bar"></i><i></i><i style="width:88%"></i><i class="tw-bar"></i><i></i></div>',
      deedy: '<div class="tw-d"><i class="tw-title" style="width:34%;height:4px;margin-bottom:5px"></i><div class="tw-row"><i></i><i></i></div><div class="tw-row"><i></i><i></i></div><div class="tw-row"><i></i><i></i></div><div class="tw-row"><i></i><i></i></div></div>',
      swiss: '<div class="tw-s"><i class="tw-title" style="width:36%;height:4px;margin-bottom:3px"></i><div class="tw-row"><i></i><i></i></div><div class="tw-row"><i></i><i></i></div><div class="tw-row"><i></i><i></i></div></div>',
      sidebar: '<div class="tw-side"><div class="tw-aside"><i style="width:70%;margin:0 auto 4px"></i><i style="width:85%;margin:0 auto 4px"></i><i style="width:65%;margin:0 auto"></i></div><div class="tw-main"><i class="tw-title" style="width:52%;height:4px"></i><i></i><i style="width:88%"></i><i class="tw-acc" style="width:36%;height:3px"></i><i></i><i style="width:80%"></i></div></div>',
      timeline: '<div class="tw-t"><i class="tw-title" style="width:36%;height:4px;margin-bottom:4px"></i><div class="tw-tl"><i class="tw-acc" style="width:38%;height:3px"></i><i></i><i class="tw-acc" style="width:38%;height:3px;margin-top:3px"></i><i></i></div><div class="tw-grid2"><i></i><i></i></div></div>',
      editorial: '<div class="tw-e"><div class="tw-mast"></div><i class="tw-title"></i><i style="width:50%;margin:0 auto 5px;height:2px"></i><i class="tw-dline"></i><i></i><i style="width:90%"></i><i class="tw-dline"></i><i></i></div>',
      ink: '<div class="tw-ink"><div class="tw-banner"><i></i></div><div style="padding:0 5px"><i style="width:32%;height:4px;background:var(--tc)"></i><i></i><i style="width:90%"></i><i style="width:32%;height:4px;background:var(--tc)"></i><i></i></div></div>'
    };
    wrap.innerHTML = window.ZD_TEMPLATES.map(function (t) {
      return '<button type="button" class="tpl-card' + (t.kind === 'bold' ? ' is-bold' : '') + '" data-tpl="' + esc(t.id) + '" style="--tc:' + esc(t.accent) + '" title="' + esc(t.name + '：' + t.note) + '">' +
        '<div class="tpl-thumb">' + (twMap[t.id] || '') + '</div><span class="tpl-name">' + esc(t.name) + '</span><span class="tpl-tag">' + esc(t.tag) + '</span></button>';
    }).join('');
    wrap.addEventListener('click', function (e) {
      var card = e.target.closest('.tpl-card'); if (!card) return;
      S.ui.template = card.dataset.tpl;
      var tpl = (window.ZD_TEMPLATES || []).filter(function (t) { return t.id === S.ui.template; })[0];
      if (tpl && tpl.accent) S.ui.accent = tpl.accent;
      schedulePreview(); saveSoon();
    });
  }
  function syncTemplateGalleryUI() {
    $$('#templateGallery .tpl-card').forEach(function (c) { c.classList.toggle('is-active', c.dataset.tpl === S.ui.template); });
    var tpl = (window.ZD_TEMPLATES || []).filter(function (t) { return t.id === S.ui.template; })[0];
    var note = $('#currentTplNote');
    if (note && tpl) note.textContent = '当前：' + tpl.name + ' · ' + tpl.note;
  }

  function renderPreview() {
    var paper = $('#resumePreview');
    if (!paper) return;
    window.ZDResume.applyAccent(paper, S.ui.accent);
    var inner = window.ZDResume.render(S.profile, S.ui.template);
    paper.innerHTML = inner;
    var pr = $('#printRoot');
    pr.innerHTML = '<div class="resume-paper">' + inner + '</div>';
    if (pr.firstElementChild) window.ZDResume.applyAccent(pr.firstElementChild, S.ui.accent);
    syncTemplateGalleryUI();
    $$('#accentRow .accent-dot').forEach(function (b) { b.classList.toggle('is-active', b.dataset.accent === S.ui.accent); });
    updateCompleteness();
    var hint = $('#pageHint');
    if (hint) {
      var h = paper.scrollHeight;
      hint.textContent = h > 1160 ? 'A4 · 内容略多时导出会自动紧凑为 1 页' : 'A4 · 210 × 297 mm · 预计 1 页';
    }
    updateOverview();
    renderHero();
  }
  function renderHero() {
    var hero = $('#heroResume'); if (!hero) return;
    window.ZDResume.applyAccent(hero, S.ui.accent);
    hero.innerHTML = window.ZDResume.render(S.profile, 'jake');
    var b = S.profile.basics || {};
    var nm = (b.name || '你的姓名').trim() || '你的姓名';
    var av = $('#heroAvatar'); if (av) av.textContent = nm.slice(0, 1);
    var hn = $('#heroNoteName'); if (hn) hn.textContent = nm;
    var hr = $('#heroNoteRole'); if (hr) hr.textContent = b.role || '求职意向';
    var ht = $('#heroNoteText');
    if (ht) {
      var g = (S.greetingDefault || (S.ui.greetingSource !== '已手动修改' ? '' : S.ui.greeting) || '').trim();
      if (!g) {
        if (window.ZDGreet.hasResumeFacts(S.profile)) {
          var gr = window.ZDGreet.generate(S.profile, { jd: '', title: '', company: '', tone: 'steady', variant: 0 });
          g = gr.isPlaceholder ? '' : gr.text;
        }
      }
      ht.textContent = g || '填好技能与工作经历后，这里会按你的真实成果生成专属招呼语，不编造、不凑数。';
    }
  }
  var COMP_STEP_MAP = [
    ['姓名与求职意向', 0, '姓名与求职意向'], ['联系方式（电话或邮箱）', 0, '电话或邮箱'], ['个人简介 60 字以上', 0, '个人简介'],
    ['至少 3 项专业技能', 4, '至少 3 项技能'], ['工作经历（公司 / 岗位 / 要点）', 2, '一段工作经历'], ['至少一条量化成果（含数字）', 2, '带数字的成果'],
    ['教育经历', 3, '学校与学历'], ['项目 / 专项经历（可选）', 2, '项目经历（选填）'], ['证书 / 荣誉等补充信息', 4, '证书或荣誉']
  ];
  function updateCompleteness() {
    var c = window.ZDResume.completeness(S.profile);
    var bar = $('#completenessBar'), txt = $('#completenessText'), tips = $('#compTips');
    if (bar) bar.style.width = c.score + '%';
    if (txt) txt.textContent = '完整度 ' + c.score + '%';
    if (tips) {
      if (c.score >= 100) {
        tips.innerHTML = '<span class="comp-ok">信息已填完整，可以直接导出 PDF / Word</span>';
      } else {
        var missing = c.items.filter(function (it) { return !it.done && it.weight >= 10; }); // 优先列必填/重要项，选填项靠后
        var optional = c.items.filter(function (it) { return !it.done && it.weight < 10; });
        missing = missing.concat(optional);
        var html = '<span class="comp-tips-label">还差（点击去补）：</span>';
        missing.slice(0, 4).forEach(function (it) {
          var m = COMP_STEP_MAP.filter(function (row) { return row[0] === it.label; })[0];
          if (m) html += '<button type="button" class="comp-chip" data-comp-step="' + m[1] + '">' + esc(m[2]) + '</button>';
        });
        if (missing.length > 4) html += '<span class="comp-tips-label">等 ' + missing.length + ' 项</span>';
        tips.innerHTML = html;
      }
    }
  }
  function generateLocalSummary() {
    var p = S.profile, b = p.basics || {};
    var existing = String(b.summary || '').replace(/\s+/g, ' ').trim();
    var skills = window.ZDGreet.splitSkills(p.skills).slice(0, 4);
    var hls = window.ZDGreet.topHighlights ? window.ZDGreet.topHighlights(p).slice(0, 2) : [];
    var years = String(b.years || '').replace(/\s+/g, '').replace(/^(\d+)年/, '$1 年');
    var role = (b.role || (p.intention && String(p.intention.roles || '').split(/[\/、]/)[0].trim()) || '').replace(/\s+/g, '');
    var city = String(b.city || '').trim(), avail = String((p.intention && p.intention.availability) || '').trim();
    if (existing.length >= 15) {
      // 已有用户写的简介：只做清理排版，不覆盖事实
      var cleaned = existing.replace(/([。！？])\s+/g, '$1').replace(/([，；])[\s]+/g, '$1');
      if (!/[。！？]$/.test(cleaned)) cleaned += '。';
      return cleaned;
    }
    // 没有任何真实技能也没有真实经历要点时，拒绝生成个人简介（绝不拿头衔+性格套话冒充履历）
    if (!skills.length && !hls.length) return '';
    var s = '';
    if (years && role) s = years + role + '经验';
    else if (role) s = '求职方向为' + role;
    if (skills.length) s += (s ? '，' : '') + '熟悉' + skills.join('、');
    var body = s ? s + '。' : '';
    if (hls[0]) body += hls[0] + '。';
    var extra = [];
    if (hls[1]) extra.push(hls[1] + '。');
    if (city && avail) extra.push('常住' + city + '，' + avail + '。');
    else if (city) extra.push('常住' + city + '。');
    else if (avail) extra.push('到岗时间：' + avail + '。');
    return (body + extra.join('')).replace(/。{2,}/g, '。').replace(/^[，。]+/, '');
  }
  function makeHighlights(profile) {
    if (window.ZDGreet.topHighlights) return window.ZDGreet.topHighlights(profile).slice(0, 3);
    return [];
  }

  function isValidPhoneVal(v) {
    var s = String(v || '').trim(); if (!s) return true;
    var d = s.replace(/[\s-]/g, '').replace(/^\+86/, '');
    return /^1[3-9]\d{9}$/.test(d) || /^0\d{9,11}$/.test(d);
  }
  function isValidEmailVal(v) {
    var s = String(v || '').trim(); if (!s) return true;
    return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s);
  }
  function validateProfile(p) {
    var errs = [], b = (p && p.basics) || {}, it = (p && p.intention) || {};
    if (!String(b.name || '').trim()) errs.push({ path: 'basics.name', stepIdx: 0, msg: '姓名还未填写（空姓名导出的简历无法直接投递）' });
    if (!isValidPhoneVal(b.phone)) errs.push({ path: 'basics.phone', stepIdx: 0, msg: '手机号格式不对（当前为「' + b.phone + '」），请填 11 位手机号或有效座机' });
    if (!isValidEmailVal(b.email)) errs.push({ path: 'basics.email', stepIdx: 0, msg: '邮箱格式不对（当前为「' + b.email + '」），请检查 @ 和域名' });
    var mnS = String(it.salaryMin || '').trim(), mxS = String(it.salaryMax || '').trim();
    if (mnS && (isNaN(Number(mnS)) || Number(mnS) <= 0 || Number(mnS) > 200)) errs.push({ path: 'intention.salaryMin', stepIdx: 1, msg: '期望薪资下限不合理（当前「' + mnS + '」，单位是 K，如 12K 填 12）' });
    if (mxS && (isNaN(Number(mxS)) || Number(mxS) <= 0 || Number(mxS) > 200)) errs.push({ path: 'intention.salaryMax', stepIdx: 1, msg: '期望薪资上限不合理（当前「' + mxS + '」，单位是 K）' });
    if (mnS && mxS && !isNaN(Number(mnS)) && !isNaN(Number(mxS)) && Number(mnS) > Number(mxS)) errs.push({ path: 'intention.salaryMin', stepIdx: 1, msg: '期望薪资上下限倒置（当前 ' + mnS + '–' + mxS + 'K，下限高于上限）' });
    (p.experience || []).forEach(function (e, i) {
      var s = String(e.start || '').trim(), t = String(e.end || '').trim();
      function ym(x) { var m = x.match(/^(\d{4})[.\/-](\d{1,2})$/); return m ? Number(m[1]) * 100 + Number(m[2]) : 0; }
      var ys = ym(s), yt = ym(t);
      if (ys && yt && yt < ys) errs.push({ path: null, stepIdx: 2, msg: '第 ' + (i + 1) + ' 段工作经历结束时间早于开始时间（' + s + ' – ' + t + '）' });
    });
    return errs;
  }
  function clearFieldError(input) {
    if (!input) return;
    input.classList.remove('is-invalid');
    var lab = input.closest('label.field');
    if (lab) Array.prototype.forEach.call(lab.querySelectorAll('.field-err'), function (e) { e.remove(); });
  }
  function applyProfileFieldErrors(errs) {
    var wrap = $('#editorFields'); if (!wrap) return;
    Array.prototype.forEach.call(wrap.querySelectorAll('.field-err'), function (e) { e.remove(); });
    Array.prototype.forEach.call(wrap.querySelectorAll('.is-invalid'), function (e) { e.classList.remove('is-invalid'); });
    (errs || []).forEach(function (er) {
      if (!er.path) return;
      var input = wrap.querySelector('[data-path="' + er.path + '"]');
      if (!input || input.classList.contains('is-invalid')) return;
      input.classList.add('is-invalid');
      var lab = input.closest('label.field');
      if (lab) { var em = document.createElement('em'); em.className = 'field-err'; em.textContent = er.msg; lab.appendChild(em); }
    });
  }
  function validateSingleField(input) {
    if (!input || !input.dataset.path) return;
    var path = input.dataset.path;
    if (path === 'basics.name') return; // 姓名留空只在导出时提示，不在输入过程中标红
    var all = validateProfile(S.profile).filter(function (er) { return er.path === path; });
    clearFieldError(input);
    if (all.length && String(input.value || '').trim()) {
      input.classList.add('is-invalid');
      var lab = input.closest('label.field');
      if (lab) { var em = document.createElement('em'); em.className = 'field-err'; em.textContent = all[0].msg; lab.appendChild(em); }
    }
  }
  function showExportErrBar(kind, errs) {
    S.pendingExportKind = kind || S.pendingExportKind || 'pdf';
    var bar = $('#exportErrBar'), list = $('#exportErrList');
    if (!bar || !list) return;
    if (!errs || !errs.length) { bar.hidden = true; return; }
    list.innerHTML = errs.map(function (e) { return '<div>• ' + esc(e.msg) + '</div>'; }).join('');
    bar.hidden = false;
  }
  function hideExportErrBar() { var bar = $('#exportErrBar'); if (bar) bar.hidden = true; }

  function bindEditor() {
    var wrap = $('#editorFields');
    wrap.addEventListener('input', function (e) {
      var t = e.target.closest('[data-path]'); if (!t) return;
      setPath(S.profile, t.dataset.path, t.value);
      clearFieldError(t);
      validateSingleField(t);
      if (t.dataset.path === 'intention.salaryMin' || t.dataset.path === 'intention.salaryMax') {
        validateSingleField(wrap.querySelector('[data-path="intention.salaryMin"]'));
      }
      syncWizardChrome(S.ui.editorTab);
      updateCompleteness();
      if (t.dataset.path === 'intention.roles' || t.dataset.path === 'intention.cities' || t.dataset.path === 'basics.role' || t.dataset.path === 'basics.city') syncApplyFromIntention(false);
      schedulePreview(); saveSoon();
    });
    wrap.addEventListener('change', function (e) {
      var t = e.target.closest('[data-path]'); if (t) validateSingleField(t);
    });
    wrap.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-action]'); if (!btn) return;
      var act = btn.dataset.action;
      if (act === 'add-entry') {
        var list = btn.dataset.list;
        var presets = {
          experience: { company: '', title: '', start: '', end: '', location: '', bullets: '' },
          projects: { name: '', role: '', start: '', end: '', link: '', bullets: '' },
          education: { school: '', degree: '', major: '', start: '', end: '', desc: '' }
        };
        if (list === 'projects') S.ui.projectOpen = true;
        S.profile[list] = S.profile[list] || []; S.profile[list].push(presets[list]);
        renderEditor(); schedulePreview(); saveSoon();
        var entries = $$('.entry', wrap); if (entries.length) { var last = entries[entries.length - 1]; last.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); var inp = last.querySelector('input'); if (inp) inp.focus(); }
      } else if (act === 'remove-entry') {
        var l = btn.dataset.list, idx = parseInt(btn.dataset.index, 10);
        if (S.profile[l]) { S.profile[l].splice(idx, 1); renderEditor(); schedulePreview(); saveSoon(); }
      } else if (act === 'gen-summary') {
        var original = btn.textContent; btn.disabled = true; btn.textContent = '处理中…';
        function restore() { btn.disabled = false; btn.textContent = window.ZDGreet.llmConfig(S.ai).ready ? 'AI 润色摘要' : '整理 / 生成摘要'; }
        if (window.ZDGreet.llmConfig(S.ai).ready) {
          window.ZDGreet.generateSummaryLLM(S.profile, S.ai).then(function (text) {
            if (!text) throw new Error('未返回内容');
            S.profile.basics.summary = text; renderEditor(); schedulePreview(); updateCompleteness(); saveSoon(); toast('已用 AI 基于简历事实生成摘要，请检查确认');
          }).catch(function (err) {
            var s = generateLocalSummary();
            if (s) { S.profile.basics.summary = s; renderEditor(); schedulePreview(); updateCompleteness(); saveSoon(); toast('AI 生成失败，已改用本地事实整理结果兜底（' + err.message + '）', 3600); }
            else toast('AI 生成失败，且简历里还没有技能或经历可供本地整理');
          }).finally(restore);
        } else {
          var wasExisting = String(S.profile.basics.summary || '').trim().length >= 15;
          var ls = generateLocalSummary();
          if (!ls) { restore(); toast('简历里还没有岗位、技能或经历信息，请先填写后再生成摘要'); return; }
          S.profile.basics.summary = ls; renderEditor(); schedulePreview(); updateCompleteness(); saveSoon();
          restore();
          toast(wasExisting ? '已保留你的原文内容，只整理了标点与空格（未配置大模型，不做内容改写）' : '已按你填写的岗位、技能与经历整理出摘要，请检查修改');
        }
      }
    });
    var prevBtn = $('#btnStepPrev'), nextBtn = $('#btnStepNext');
    $$('#wizardBars .wizard-seg').forEach(function (b) {
      b.addEventListener('click', function () {
        goWizardStep(parseInt(b.dataset.stepIdx, 10) || 0, false);
      });
    });
    if (prevBtn) prevBtn.addEventListener('click', function () { goWizardStep(stepIndexOf(S.ui.editorTab) - 1); });
    if (nextBtn) nextBtn.addEventListener('click', function () { goWizardStep(stepIndexOf(S.ui.editorTab) + 1); });
    // 回车顺序推进：同一步内跳到下一个输入框；到最后一个输入框再回车则进入下一步
    wrap.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.isComposing || e.keyCode === 229) return;
      var t = e.target;
      if (!t || t.tagName !== 'INPUT' || !t.hasAttribute('data-path')) return;
      e.preventDefault();
      var inputs = $$('input[data-path]', wrap).filter(function (el) { return el.offsetParent !== null && !el.disabled; });
      var pos = inputs.indexOf(t);
      if (pos >= 0 && pos < inputs.length - 1) { inputs[pos + 1].focus(); }
      else { goWizardStep(stepIndexOf(S.ui.editorTab) + 1); }
    });
    buildTemplateGallery();
    wrap.addEventListener('toggle', function (e) {
      if (e.target && e.target.id === 'projectSubDetails') S.ui.projectOpen = !!e.target.open;
    }, true);
    var qpBtn = $('#btnQuickPreview');
    if (qpBtn) qpBtn.addEventListener('click', function () {
      var col = document.querySelector('.preview-col');
      if (col) window.scrollTo({ top: Math.max(0, window.scrollY + col.getBoundingClientRect().top - stickyOffset()), behavior: 'instant' });
    });
    var backBtn = $('#btnBackEditor');
    if (backBtn) backBtn.addEventListener('click', function () {
      var card = document.querySelector('.editor-card');
      if (card) window.scrollTo({ top: Math.max(0, window.scrollY + card.getBoundingClientRect().top - stickyOffset()), behavior: 'instant' });
    });
    $$('#accentRow .accent-dot').forEach(function (b) {
      b.addEventListener('click', function () { S.ui.accent = b.dataset.accent; schedulePreview(); saveSoon(); });
    });
    var printBtn = $('#btnPrintResume');
    if (printBtn) printBtn.addEventListener('click', function () {
      var errs = validateProfile(S.profile);
      if (errs.length) {
        showExportErrBar('print', errs);
        goWizardStep(errs[0].stepIdx, false);
        applyProfileFieldErrors(errs);
        toast('有 ' + errs.length + ' 处信息需要核对，已暂停打印导出，请先修改或在下方确认继续', 4200);
        return;
      }
      hideExportErrBar();
      window.print();
    });
    var fixBtn = $('#btnGoFixErrors'), forceBtn = $('#btnExportForce');
    if (fixBtn) fixBtn.addEventListener('click', function () {
      var errs = validateProfile(S.profile);
      if (!errs.length) { hideExportErrBar(); return; }
      goWizardStep(errs[0].stepIdx, false);
      applyProfileFieldErrors(errs);
      setTimeout(function () {
        var inp = errs[0].path ? wrap.querySelector('[data-path="' + errs[0].path + '"]') : wrap.querySelector('.is-invalid');
        if (inp) { try { inp.focus({ preventScroll: true }); } catch (e) { inp.focus(); } }
      }, 80);
    });
    if (forceBtn) forceBtn.addEventListener('click', function () {
      hideExportErrBar();
      if (S.pendingExportKind === 'print') { window.print(); return; }
      runResumeExport(S.pendingExportKind || 'pdf', null, true);
    });

    function runResumeExport(kind, btn, force) {
      if (!window.ZDExporter) { toast('导出组件未加载，请刷新页面重试'); return; }
      if (S.exporting) return;
      if (!force) {
        var errs = validateProfile(S.profile);
        if (errs.length) {
          showExportErrBar(kind, errs);
          goWizardStep(errs[0].stepIdx, false);
          applyProfileFieldErrors(errs);
          setTimeout(function () {
            var target = errs[0].path ? wrap.querySelector('[data-path="' + errs[0].path + '"]') : wrap.querySelector('.is-invalid');
            if (target) { try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); } }
          }, 80);
          toast('发现 ' + errs.length + ' 处信息需要核对，已先暂停导出（可去修改，或确认无误后点「仍要导出」）', 4500);
          return;
        }
      }
      hideExportErrBar();
      S.exporting = true;
      var allBtns = $$('[data-export]');
      allBtns.forEach(function (b) { b.disabled = true; b.classList.add('is-busy'); });
      var origHtml = btn ? btn.innerHTML : '';
      if (btn) btn.textContent = '正在生成…';
      toast(kind === 'pdf' ? '正在排版并生成 PDF 文件…' : '正在生成 Word 文档…', 6000);
      var opts = { template: S.ui.template, accent: S.ui.accent };
      var task = kind === 'pdf'
        ? window.ZDExporter.downloadPdf(S.profile, opts)
        : window.ZDExporter.downloadDocx(S.profile, opts);
      Promise.resolve(task).then(function (res) {
        var mobileUA = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
        if (mobileUA) {
          toast('已生成「' + res.filename + '」。请在浏览器底部下载列表或「文件」App 的「下载项」中打开，可用 WPS 查看。', 6500);
        } else {
          toast(kind === 'pdf'
            ? '已下载「' + res.filename + '」（共 ' + (res.pages || 1) + ' 页' + (res.compactFit ? '，已自动紧凑收进 1 页避免孤行' : '') + '），可直接用 WPS 或 PDF 阅读器打开'
            : '已下载「' + res.filename + '」，可直接用 WPS / Word 打开编辑', 4200);
        }
      }).catch(function (err) {
        console.error(err);
        toast('导出失败：' + ((err && err.message) || '请稍后重试'), 4500);
      }).then(function () {
        S.exporting = false;
        allBtns.forEach(function (b) { b.disabled = false; b.classList.remove('is-busy'); });
        if (btn) btn.innerHTML = origHtml;
      });
    }

    $$('[data-export]').forEach(function (b) {
      b.addEventListener('click', function () { runResumeExport(b.dataset.export, b); });
    });

    $('#btnLoadSample').addEventListener('click', function () {
      S.profile = clone(window.ZD_SAMPLE); S.ui.editorTab = 'basics'; S.ui.projectOpen = true;
      renderEditor(); schedulePreview(); saveSoon(); toast('已载入示例简历，直接修改文字即可换成你的信息');
    });
    $('#btnClearProfile').addEventListener('click', function () {
      if (!window.confirm('确定清空当前简历并从零开始填写？如需留档，建议先下载一份 PDF 或 Word。')) return;
      S.profile = clone(window.ZD_EMPTY); S.ui.editorTab = 'basics'; S.ui.projectOpen = false; renderEditor(); schedulePreview(); saveSoon(); toast('已清空，开始填写你的简历');
    });
    $('#btnExportJson').addEventListener('click', function () {
      var payload = { meta: { app: 'zhida', kind: 'resume', version: 1, exportedAt: new Date().toISOString() }, profile: S.profile };
      var nm = (S.profile.basics.name || '我的').replace(/[\\/:*?"<>|]/g, '');
      download('职达-简历备份-' + nm + '.json', JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
      toast('已下载备份文件（.json），仅供换设备恢复使用，不能用 WPS 打开看简历', 4200);
    });
    $('#btnImportJson').addEventListener('click', function () { $('#importFile').click(); });
    $('#importFile').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0]; if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var data = JSON.parse(String(reader.result));
          var p = data.profile || data;
          if (!p || !p.basics || !p.basics.name) throw new Error('JSON 中没有找到有效的简历结构');
          S.profile = mergeDeep(clone(window.ZD_EMPTY), p);
          renderEditor(); schedulePreview(); saveSoon(); toast('已导入：' + file.name);
        } catch (err) { toast('导入失败：' + err.message, 3200); }
      };
      reader.readAsText(file, 'utf-8'); e.target.value = '';
    });
  }

  /* ================= 招呼工坊 ================= */
  function updateGreetModeBadge() {
    var el = $('#greetModeBadge'); if (!el) return;
    var ready = window.ZDGreet.llmConfig(S.ai).ready;
    el.textContent = ready ? 'AI 润色已启用' : '本地规则生成';
    el.classList.toggle('is-ai', ready);
  }
  function jdCount() { var el = $('#jdCount'); if (el) el.textContent = (S.ui.jd || '').trim().length + ' 字'; }
  function updateMatchUI(a) {
    var ring = $('#scoreRing'), num = $('#scoreNum'), title = $('#matchTitle'), advice = $('#matchAdvice'), chips = $('#matchChips');
    if (!a || a.noJd) {
      ring.style.setProperty('--score', 0); num.textContent = '—';
      title.textContent = '请先粘贴岗位描述';
      advice.textContent = a ? (a.advice + (window.ZDGreet.hasResumeFacts(S.profile) ? '' : ' 另外你的简历技能/经历信息还较少，建议先去补充。')) : '粘贴完整的岗位描述后再做关键词匹配；未提供 JD 前不打分。';
      chips.innerHTML = '<span class="chip chip-muted">未提供有效 JD，不打分</span>';
      return;
    }
    if (!a.required || !a.required.length || a.score == null) {
      ring.style.setProperty('--score', 0); num.textContent = '—';
      title.textContent = '已按简历亮点定制';
      advice.textContent = a.advice || '已结合你的简历技能与代表性成果生成招呼语（这类偏综合素质的岗位更适合直接突出业绩亮点，不做关键词打分）。';
      var sk = window.ZDGreet.splitSkills(S.profile.skills || '').slice(0, 4);
      chips.innerHTML = sk.length ? sk.map(function (s) { return '<span class="chip chip-blue">重点突出 · ' + esc(s) + '</span>'; }).join('') : '<span class="chip chip-muted">已引用简历成果</span>';
      return;
    }
    ring.style.setProperty('--score', a.score); num.textContent = a.score;
    title.textContent = a.score >= 80 ? '很匹配' : a.score >= 62 ? '比较匹配' : a.score >= 45 ? '可以一试' : '关键词重合较少';
    if (!a.missing.length) {
      advice.textContent = '岗位提到的 ' + a.required.length + ' 个关键词，你的简历都覆盖到了。招呼语会优先突出「' + a.matched.slice(0, 3).join('、') + '」。';
    } else {
      advice.textContent = '你的简历覆盖了 ' + a.matched.length + ' 个关键词' + (a.matched.length ? '（' + a.matched.slice(0, 4).join('、') + '）' : '') + '；岗位还提到「' + a.missing.slice(0, 4).join('、') + '」，简历里暂时没有体现。有相关经历可以补进去，没有也不必硬凑。';
    }
    var html = '';
    a.matched.slice(0, 8).forEach(function (k) { html += '<span class="chip chip-blue">已具备 · ' + esc(k) + '</span>'; });
    a.missing.slice(0, 8).forEach(function (k) { html += '<span class="chip chip-gray">未体现 · ' + esc(k) + '</span>'; });
    if (!html) html = '<span class="chip chip-muted">未识别到技能关键词</span>';
    chips.innerHTML = html;
  }
  function refreshGreetLen() {
    var out = $('#greetOutput');
    var v = out ? out.value : '';
    var lenEl = $('#greetLen'); if (lenEl) lenEl.textContent = v.length + ' 字';
    var srcEl = $('#greetSource'); if (srcEl) srcEl.textContent = S.ui.greetingSource || '';
    var isPh = S.ui.greetingSource.indexOf('占位') !== -1 || /\[[^\]\n]{1,24}\]/.test(v);
    var w = $('#greetPhWarn'); if (w) w.hidden = !isPh;
    if (srcEl) srcEl.classList.toggle('is-ph', isPh);
  }
  function setGreeting(text, source) {
    S.ui.greeting = text; S.ui.greetingSource = source || '';
    var out = $('#greetOutput'); if (out) out.value = text;
    refreshGreetLen(); updateOverview(); saveSoon();
  }
  function runLocalGenerate(variant) {
    var jd = (S.ui.jd || '').trim(), title = (S.ui.jobTitle || '').trim(), company = (S.ui.company || '').trim();
    var a = window.ZDGreet.analyze(S.profile, jd, title);
    S.ui.match = a; updateMatchUI(a);
    var g = window.ZDGreet.generate(S.profile, { jd: jd, title: title, company: company, tone: S.ui.tone, variant: variant == null ? S.ui.variant : variant, analysis: a });
    S.ui.variant = (variant == null ? S.ui.variant : variant) + 1;
    setGreeting(g.text, g.isPlaceholder ? '占位草稿 · 方括号内需替换真实信息' : '本地规则生成 · 只引用简历已填信息');
    return { analysis: a, greeting: g };
  }
  function toastIfPlaceholder(r) {
    if (r && r.greeting && r.greeting.isPlaceholder) {
      toast('简历里可引用的事实还不足（至少需 1 条经历要点、2 项技能或一段简介），已生成带 [ ] 的占位草稿，请替换后再发', 5200);
      return true;
    }
    return false;
  }
  function analyzeAndGenerate() {
    var jd = (S.ui.jd || '').trim();
    if (jd.length < 10) { toast('请先粘贴较完整的岗位描述（至少 10 字）；没有 JD 时不做匹配打分'); $('#jdInput').focus(); return; }
    S.ui.variant = 0;
    var r = runLocalGenerate(0);
    if (!toastIfPlaceholder(r)) toast('已生成，可继续修改');
  }
  function bindGreeting() {
    var jd = $('#jdInput'), jobTitle = $('#jobTitleInput'), company = $('#companyInput'), out = $('#greetOutput');
    if (!jd) return;
    jd.value = S.ui.jd || ''; jobTitle.value = S.ui.jobTitle || ''; company.value = S.ui.company || ''; out.value = S.ui.greeting || '';
    jdCount(); refreshGreetLen(); updateGreetModeBadge();
    var jdAutoTimer = null;
    function autoAnalyzeFromJd() {
      var text = (jd.value || '').trim();
      if (text.length < 10) return;
      S.ui.jd = jd.value;
      if (S.ui.greetingSource !== '已手动修改') {
        S.ui.variant = 0;
        runLocalGenerate(0);
      } else {
        var a = window.ZDGreet.analyze(S.profile, text, (jobTitle.value || '').trim());
        S.ui.match = a; updateMatchUI(a); saveSoon();
      }
    }
    jd.addEventListener('input', function () {
      S.ui.jd = jd.value; jdCount(); saveSoon();
      clearTimeout(jdAutoTimer);
      if ((jd.value || '').trim().length < 10) {
        var aClr = window.ZDGreet.analyze(S.profile, jd.value, (jobTitle.value || '').trim());
        S.ui.match = aClr; updateMatchUI(aClr); saveSoon();
        return;
      }
      jdAutoTimer = setTimeout(autoAnalyzeFromJd, 500);
    });
    jobTitle.addEventListener('input', function () {
      S.ui.jobTitle = jobTitle.value; saveSoon();
      clearTimeout(jdAutoTimer);
      jdAutoTimer = setTimeout(autoAnalyzeFromJd, 700);
    });
    company.addEventListener('input', function () { S.ui.company = company.value; saveSoon(); });
    out.addEventListener('input', function () { S.ui.greeting = out.value; S.ui.greetingSource = '已手动修改'; refreshGreetLen(); updateOverview(); saveSoon(); });
    $('#btnAnalyze').addEventListener('click', analyzeAndGenerate);
    $('#btnPasteJd').addEventListener('click', function () {
      if (!navigator.clipboard || !navigator.clipboard.readText) { toast('当前浏览器不允许读取剪贴板，请直接在文本框 Ctrl+V'); jd.focus(); return; }
      navigator.clipboard.readText().then(function (text) {
        if (!text || text.trim().length < 10) { toast('剪贴板里没有可用的文本'); return; }
        S.ui.jd = text.trim(); jd.value = S.ui.jd; jdCount(); saveSoon(); analyzeAndGenerate();
      }).catch(function () { toast('未获得剪贴板权限，请直接在文本框 Ctrl+V'); jd.focus(); });
    });
    $$('#toneSeg .seg-btn').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.tone === S.ui.tone);
      b.addEventListener('click', function () {
        S.ui.tone = b.dataset.tone; $$('#toneSeg .seg-btn').forEach(function (x) { x.classList.toggle('is-active', x === b); });
        if ((S.ui.jd || '').trim().length >= 10) { S.ui.variant = 0; runLocalGenerate(0); }
        else { runLocalGenerate(S.ui.variant); }
        saveSoon();
      });
    });
    $('#btnVariant').addEventListener('click', function () {
      var r = runLocalGenerate(S.ui.variant);
      if (!toastIfPlaceholder(r)) toast('已换一条表达');
    });
    $('#btnCopyGreeting').addEventListener('click', function () {
      if (!out.value.trim()) { toast('还没有可复制的招呼语'); return; }
      copyText(out.value.trim(), '招呼语已复制');
      if (!$('#greetPhWarn').hidden) toast('注意：当前文本仍含 [ ] 占位符，粘贴发送前请替换成你的真实信息！', 4500);
    });
    $('#btnSaveDefault').addEventListener('click', function () {
      if (!out.value.trim()) { toast('还没有可保存的招呼语'); return; }
      S.greetingDefault = out.value.trim(); saveSoon(); toast('已设为默认招呼语');
    });
    $('#btnAiGreeting').addEventListener('click', function () {
      var cfg = window.ZDGreet.llmConfig(S.ai);
      if (!cfg.ready) {
        var rLocal = runLocalGenerate();
        if (!toastIfPlaceholder(rLocal)) toast('未配置大模型 Key，已用本地规则换一条（不改动简历事实）；如需大模型润色可在右上角齿轮里配置', 4200);
        return;
      }
      var jdText = (S.ui.jd || '').trim();
      if (jdText.length < 30) { toast('请先粘贴较完整的 JD'); return; }
      var btn = $('#btnAiGreeting'), old = btn.textContent; btn.disabled = true; btn.textContent = 'AI 生成中…';
      window.ZDGreet.generateLLM(S.profile, S.ai, { jd: jdText, title: S.ui.jobTitle, company: S.ui.company, tone: S.ui.tone }).then(function (text) {
        if (!text || text.length < 20) throw new Error('返回内容过短');
        setGreeting(text.replace(/\s*\n+\s*/g, ' ').trim(), 'AI 润色 · 基于简历事实，发送前请复核');
        var a = window.ZDGreet.analyze(S.profile, jdText, S.ui.jobTitle); S.ui.match = a; updateMatchUI(a);
        toast('AI 已生成，请逐句检查是否与事实一致');
      }).catch(function (err) {
        runLocalGenerate(S.ui.variant);
        toast('AI 润色失败：' + err.message + '；已回退本地规则', 4200);
      }).finally(function () { btn.disabled = false; btn.textContent = old; });
    });
    if (S.ui.jd && (S.ui.jd || '').trim().length >= 10) { var a = window.ZDGreet.analyze(S.profile, S.ui.jd, S.ui.jobTitle); S.ui.match = a; updateMatchUI(a); }
    else { updateMatchUI(window.ZDGreet.analyze(S.profile, '', S.ui.jobTitle)); }
  }

  /* ================= AI 设置 ================= */
  function openAiDialog() {
    $('#aiBaseUrl').value = S.ai.baseUrl || '';
    $('#aiModel').value = S.ai.model || '';
    $('#aiKey').value = S.ai.apiKey || '';
    var r = $('#aiTestResult'); r.textContent = ''; r.className = 'dialog-result';
    var d = $('#aiDialog'); if (d.showModal) d.showModal();
  }
  function readAiDialog() {
    return { baseUrl: $('#aiBaseUrl').value.trim(), model: $('#aiModel').value.trim(), apiKey: $('#aiKey').value.trim() };
  }
  function bindAi() {
    $('#btnAiSettings').addEventListener('click', openAiDialog);
    $('#btnAiSave').addEventListener('click', function () {
      var v = readAiDialog();
      S.ai.baseUrl = v.baseUrl || window.ZD_DEFAULTS.ai.baseUrl;
      S.ai.model = v.model || window.ZD_DEFAULTS.ai.model;
      S.ai.apiKey = v.apiKey;
      try { if (v.apiKey) sessionStorage.setItem('zhida.aiKey', v.apiKey); else sessionStorage.removeItem('zhida.aiKey'); } catch (e) {}
      saveSoon(); updateGreetModeBadge(); $('#aiDialog').close(); toast(v.apiKey ? 'AI 设置已保存（Key 仅保留在本标签页）' : '已清除 AI Key，继续使用本地规则');
    });
    $('#btnAiTest').addEventListener('click', function () {
      var v = readAiDialog(), r = $('#aiTestResult'), btn = $('#btnAiTest');
      r.className = 'dialog-result';
      if (!v.baseUrl || !v.model || !v.apiKey) { r.textContent = '请完整填写 Base URL、模型名称与 API Key。'; r.classList.add('is-err'); return; }
      btn.disabled = true; var old = btn.textContent; btn.textContent = '测试中…'; r.textContent = '正在请求模型…';
      window.ZDGreet.llmChat(v, [{ role: 'user', content: '请只回复：连接正常' }], { maxTokens: 16, timeout: 20000 }).then(function (text) {
        r.textContent = '连接成功，模型返回：' + text.slice(0, 40); r.classList.add('is-ok');
      }).catch(function (err) {
        r.textContent = '连接失败：' + err.message; r.classList.add('is-err');
      }).finally(function () { btn.disabled = false; btn.textContent = old; });
    });
    var dlg = $('#aiDialog');
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    var aiClose = $('#btnCloseAi'); if (aiClose) aiClose.addEventListener('click', function () { dlg.close(); });
    var aiCancel = $('#btnAiCancel'); if (aiCancel) aiCancel.addEventListener('click', function () { dlg.close(); });
  }

  /* ================= 一键投递配置 ================= */
  function buildCityOptions() {
    var sel = $('#cfgCity'); if (!sel) return;
    var top = window.ZD_CITIES.filter(function (c) { return c.group === 'top10'; });
    var prd = window.ZD_CITIES.filter(function (c) { return c.group === 'prd'; });
    function opts(list) { return list.map(function (c) { return '<option value="' + c.code + '">' + esc(c.name) + '</option>'; }).join(''); }
    sel.innerHTML = '<optgroup label="中国经济十强城市">' + opts(top) + '</optgroup><optgroup label="珠三角其他城市（广深见上方）">' + opts(prd) + '</optgroup>';
  }
  function buildDegreeOptions() {
    var sel = $('#cfgDegree'); if (!sel) return;
    sel.innerHTML = window.ZD_DEGREES.map(function (d) { return '<option value="' + esc(d.value) + '">' + esc(d.label) + '</option>'; }).join('');
  }
  function syncApplyFromIntention(force) {
    if (!S.apply) return false;
    var it = (S.profile && S.profile.intention) || {}, b = (S.profile && S.profile.basics) || {};
    var roles = String(it.roles || '').split(/[\/、,，\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!roles.length && b.role) roles = [String(b.role).trim()];
    var changed = false;
    if (roles.length && (force || !S.apply.manualKeywords)) {
      var nextKw = roles.slice(0, 6).join(',');
      if (S.apply.keywords !== nextKw) { S.apply.keywords = nextKw; changed = true; }
    }
    if (force || !S.apply.manualCity) {
      var citiesText = String(it.cities || b.city || ''), hit = null, bestPos = Infinity;
      (window.ZD_CITIES || []).forEach(function (c) {
        var pos = citiesText.indexOf(c.name);
        if (pos !== -1 && pos < bestPos) { bestPos = pos; hit = c; }
      });
      if (hit && S.apply.city !== hit.code) { S.apply.city = hit.code; changed = true; }
    }
    if (changed || force) {
      var kwEl = $('#cfgKeywords'), cityEl = $('#cfgCity');
      if (kwEl) kwEl.value = S.apply.keywords || '';
      if (cityEl) cityEl.value = S.apply.city;
      syncJobPresetChips(); saveSoon(); updateOverview();
    }
    return changed;
  }
  function renderJobPresets() {
    var wrap = $('#jobPresetGroups'); if (!wrap || !window.ZD_JOB_PRESETS) return;
    var EXCLUDE_NOTE = '为什么排除这些行业？（基于公开行业政策与招聘门槛定性整理，具体岗位以实时 JD 为准）\n' +
      '① 门槛过高的销售（普通人第一站难进入）：处方药医药代表（受集采与合规政策影响岗位收缩，专业背景要求高）、半导体前道原厂技术销售与 FAE 型销售（需微电子背景与技术经验）、私人银行/高净值财富管理（高度依赖既有客户资源）、手术机器人/高端放疗设备临床销售（需深厚临床背景）、IDC 算力基础设施大客户销售。\n' +
      '② 门槛过低、口碑或合规风险大的销售：保险代理人/增员拉人头（行业持续清虚，部分团队重增员轻专业）、房产中介（低底薪高流动、以到店带看考核为主）、纯电销/外呼（高频外呼合规与接通率风险）、贷款中介（金融黑灰产监管重点）、信用卡地推与无底薪直销、保健品会销/收藏品（涉老虚假宣传整治重点）。此外传统燃油 4S 店部分底薪岗提成波动大，新能源车方向相对更建议了解「新势力直营门店」。';
    wrap.innerHTML = window.ZD_JOB_PRESETS.map(function (g) {
      var html = '<div class="preset-group preset-' + esc(g.kind) + '">' +
        '<div class="preset-group-head"><strong>' + esc(g.title) + '</strong><span>' + esc(g.sub) + '</span></div>' +
        '<div class="kw-cloud">' + g.items.map(function (it) {
          return '<button type="button" class="kw-chip" data-kw="' + esc(it.label) + '" aria-pressed="false"' + (it.desc ? ' title="' + esc(it.desc) + '"' : '') + '>' +
            '<span>' + esc(it.label) + '</span>' + (it.tip ? '<small>' + esc(it.tip) + '</small>' : '') + '</button>';
        }).join('') + '</div>';
      if (g.kind === 'sales') {
        html += '<details class="preset-rationale"><summary>查看这 20 个行业的入行说明与排除理由 <i>+</i></summary><div class="rationale-body">' +
          '<div class="rationale-list">' + g.items.map(function (it, idx) {
            return '<div><b>' + (idx + 1) + '. ' + esc(it.label) + '</b><p>' + esc(it.desc || '') + '</p></div>';
          }).join('') + '</div>' +
          '<div class="rationale-exclude">' + esc(EXCLUDE_NOTE).replace(/\n/g, '<br>') + '</div></div></details>';
      }
      return html + '</div>';
    }).join('');
    $$('.kw-chip', wrap).forEach(function (b) {
      b.addEventListener('click', function () {
        var kw = b.dataset.kw;
        S.apply.manualKeywords = true;
        var list = splitList(S.apply.keywords);
        var idx = list.indexOf(kw);
        if (idx >= 0) list.splice(idx, 1); else list.push(kw);
        S.apply.keywords = list.join(',');
        var input = $('#cfgKeywords'); if (input) input.value = S.apply.keywords;
        syncJobPresetChips(); saveSoon();
      });
    });
    syncJobPresetChips();
  }
  function syncJobPresetChips() {
    var list = splitList(S.apply.keywords);
    $$('.kw-chip').forEach(function (b) {
      var on = list.indexOf(b.dataset.kw) !== -1;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function clampSalary(v, fallback) {
    var n = parseFloat(v);
    if (isNaN(n)) n = fallback;
    return Math.max(3, Math.min(50, Math.round(n * 10) / 10));
  }
  function effectiveSalaryRange() {
    var mn = clampSalary(S.apply.salaryMin, 3), mx = clampSalary(S.apply.salaryMax, 50);
    if (mn > mx) { var t = mn; mn = mx; mx = t; }
    return { min: mn, max: mx };
  }
  var CFG_FIELDS = [
    ['cfgKeywords', 'keywords', 'text'], ['cfgCity', 'city', 'text'],
    ['cfgSalaryMin', 'salaryMin', 'text'], ['cfgSalaryMax', 'salaryMax', 'text'], ['cfgDegree', 'degree', 'text'],
    ['cfgIncludeTitles', 'includeTitles', 'text'], ['cfgExcludeTitles', 'excludeTitles', 'text'],
    ['cfgExcludeJd', 'excludeJd', 'text'], ['cfgExcludeCompanies', 'excludeCompanies', 'text'],
    ['cfgMinDelay', 'minDelay', 'num'], ['cfgMaxDelay', 'maxDelay', 'num']
  ];
  function fillApplyForm() {
    CFG_FIELDS.forEach(function (f) { var el = $('#' + f[0]); if (el) el.value = S.apply[f[1]]; });
    var cap = $('#cfgDailyCap'); cap.value = S.apply.dailyCap;
    $('#cfgCapValue').textContent = S.apply.dailyCap;
    var known = window.ZD_CITIES.some(function (c) { return c.code === S.apply.city; });
    if (!known) S.apply.city = '101020100';
    var city = $('#cfgCity'); if (city) city.value = S.apply.city;
    syncJobPresetChips();
  }
  function bindApplyConfig() {
    buildCityOptions();
    buildDegreeOptions();
    renderJobPresets();
    CFG_FIELDS.forEach(function (f) {
      var el = $('#' + f[0]); if (!el) return;
      var evt = (el.tagName === 'SELECT') ? 'change' : 'input';
      el.addEventListener(evt, function () {
        var v = el.value;
        if (f[2] === 'num') { v = parseInt(v, 10); if (isNaN(v)) v = window.ZD_DEFAULTS.apply[f[1]]; }
        S.apply[f[1]] = v;
        if (f[1] === 'keywords') { S.apply.manualKeywords = true; syncJobPresetChips(); }
        if (f[1] === 'city') S.apply.manualCity = true;
        if ((f[1] === 'minDelay' || f[1] === 'maxDelay')) { normalizeDelay(f[1]); S.apply.paceMode = 'custom'; renderPace(); }
        saveSoon(); updateOverview();
      });
      if (f[1] === 'salaryMin' || f[1] === 'salaryMax') {
        el.addEventListener('change', function () {
          S.apply.salaryMin = String(clampSalary(S.apply.salaryMin, 3));
          S.apply.salaryMax = String(clampSalary(S.apply.salaryMax, 50));
          if (parseFloat(S.apply.salaryMin) > parseFloat(S.apply.salaryMax)) {
            if (f[1] === 'salaryMin') S.apply.salaryMin = S.apply.salaryMax;
            else S.apply.salaryMax = S.apply.salaryMin;
          }
          $('#cfgSalaryMin').value = S.apply.salaryMin;
          $('#cfgSalaryMax').value = S.apply.salaryMax;
          saveSoon();
        });
      }
    });
    var btnSync = $('#btnSyncIntention');
    if (btnSync) btnSync.addEventListener('click', function () {
      syncApplyFromIntention(true);
      toast('已按简历里的意向岗位与意向城市同步搜索关键词和目标城市');
    });
    var btnRec = $('#btnPresetRecommend');
    if (btnRec) btnRec.addEventListener('click', function () {
      S.apply.manualKeywords = true;
      S.apply.keywords = window.ZD_DEFAULTS.apply.keywords;
      $('#cfgKeywords').value = S.apply.keywords;
      syncJobPresetChips(); saveSoon();
      toast('已恢复精选行业销售推荐组合（可继续点选或取消其他行业）');
    });
    var btnClear = $('#btnPresetClear');
    if (btnClear) btnClear.addEventListener('click', function () {
      S.apply.manualKeywords = true;
      S.apply.keywords = '';
      $('#cfgKeywords').value = '';
      syncJobPresetChips(); saveSoon();
      toast('已清空搜索关键词，点选标签即可添加');
    });
    function normalizeDelay(changed) {
      var mn = Math.max(8, parseInt(S.apply.minDelay, 10) || 12), mx = Math.max(10, parseInt(S.apply.maxDelay, 10) || 28);
      if (mx <= mn) { if (changed === 'minDelay') mx = mn + 6; else mn = Math.max(8, mx - 6); }
      S.apply.minDelay = mn; S.apply.maxDelay = mx;
      $('#cfgMinDelay').value = mn; $('#cfgMaxDelay').value = mx;
    }
    $('#cfgDailyCap').addEventListener('input', function () {
      S.apply.dailyCap = parseInt(this.value, 10) || 30; S.apply.paceMode = 'custom'; renderPace(); saveSoon();
    });
  }
  var PACE_PRESETS = { steady: { dailyCap: 15, minDelay: 30, maxDelay: 60 }, standard: { dailyCap: 30, minDelay: 12, maxDelay: 28 } };
  function renderPace() {
    var mode = S.apply.paceMode;
    if (mode !== 'steady' && mode !== 'standard' && mode !== 'custom') {
      mode = 'custom';
      Object.keys(PACE_PRESETS).forEach(function (k) { var p = PACE_PRESETS[k]; if (+S.apply.dailyCap === p.dailyCap && +S.apply.minDelay === p.minDelay && +S.apply.maxDelay === p.maxDelay) mode = k; });
      S.apply.paceMode = mode;
    }
    var block = $('#paceCustom'); if (block) block.hidden = mode !== 'custom';
    $$('#paceGrid .pace-card').forEach(function (b) { b.classList.toggle('is-active', b.dataset.pace === mode); });
    var cap = $('#cfgDailyCap'); if (cap) cap.value = S.apply.dailyCap;
    var cv = $('#cfgCapValue'); if (cv) cv.textContent = S.apply.dailyCap;
    var mn = $('#cfgMinDelay'); if (mn) mn.value = S.apply.minDelay;
    var mx = $('#cfgMaxDelay'); if (mx) mx.value = S.apply.maxDelay;
    updateOverview();
  }
  function bindPace() {
    $$('#paceGrid .pace-card').forEach(function (b) {
      b.addEventListener('click', function () {
        var mode = b.dataset.pace;
        S.apply.paceMode = mode;
        if (PACE_PRESETS[mode]) { S.apply.dailyCap = PACE_PRESETS[mode].dailyCap; S.apply.minDelay = PACE_PRESETS[mode].minDelay; S.apply.maxDelay = PACE_PRESETS[mode].maxDelay; }
        renderPace(); saveSoon();
        if (mode === 'custom') toast('可在下方自定义上限与间隔', 1800);
        else toast('已切换为「' + (mode === 'steady' ? '稳妥' : '标准') + '」节奏', 1800);
      });
    });
    renderPace();
  }
  function hasBracketPlaceholder(t) { return /\[[^\]\n]{1,24}\]/.test(String(t || '')); }
  function defaultGreetingForCompile() {
    if (S.greetingDefault && S.greetingDefault.trim() && !hasBracketPlaceholder(S.greetingDefault)) return S.greetingDefault.trim();
    if (S.ui.greeting && S.ui.greeting.trim() && S.ui.greetingSource.indexOf('占位') === -1 && !hasBracketPlaceholder(S.ui.greeting)) return S.ui.greeting.trim();
    if (window.ZDGreet.hasResumeFacts(S.profile)) {
      var g = window.ZDGreet.generate(S.profile, { jd: '', title: '', company: '', tone: 'steady', variant: 0 });
      if (!g.isPlaceholder && !hasBracketPlaceholder(g.text)) return g.text;
    }
    return '';
  }
  function buildRunPayload() {
    var sal = effectiveSalaryRange();
    return {
      profile: S.profile,
      highlights: makeHighlights(S.profile),
      keywords: splitList(S.apply.keywords),
      city: S.apply.city,
      cityName: (window.ZD_CITIES.filter(function (c) { return c.code === S.apply.city; })[0] || {}).name || '',
      filters: {
        salaryMin: sal.min,
        salaryMax: sal.max,
        degree: S.apply.degree || '',
        includeTitles: splitList(S.apply.includeTitles),
        excludeTitles: splitList(S.apply.excludeTitles),
        excludeCompanies: splitList(S.apply.excludeCompanies),
        excludeJd: splitList(S.apply.excludeJd)
      },
      limits: { dailyCap: S.apply.dailyCap, minDelay: S.apply.minDelay, maxDelay: S.apply.maxDelay },
      greetingDefault: defaultGreetingForCompile()
    };
  }

  /* ================= 油猴脚本生成 ================= */
  function buildUserscript() {
    var payload = buildRunPayload();
    var cfg = {
      version: '1.0.0',
      generatedAt: new Date().toISOString(),
      profile: {
        name: S.profile.basics.name || '', role: S.profile.basics.role || '', years: S.profile.basics.years || '',
        city: S.profile.basics.city || '', skills: window.ZDGreet.splitSkills(S.profile.skills),
        highlights: payload.highlights, summary: S.profile.basics.summary || ''
      },
      filters: payload.filters,
      limits: payload.limits,
      greetingDefault: payload.greetingDefault
    };
    var json = JSON.stringify(cfg, null, 2).replace(/<\//g, '<\\/');
    var engine = (typeof window.ZHIDA_ENGINE === 'function') ? window.ZHIDA_ENGINE.toString() : '';
    var safeName = (S.profile.basics.name || '个人').replace(/[\s\/\\:*?"<>|]/g, '');
    var header = [
      '// ==UserScript==',
      '// @name         职达 · BOSS 投递助手（' + safeName + '）',
      '// @namespace    zhida.local/userscript',
      '// @version      1.0.0',
      '// @description  职达辅助投递：按 JD 定制招呼语并填入 BOSS 聊天框；发送由你本人按 Enter 完成。数据仅保存在本机。',
      '// @author       职达',
      '// @match        https://www.zhipin.com/web/geek/job*',
      '// @match        https://www.zhipin.com/web/geek/jobs*',
      '// @match        https://www.zhipin.com/web/geek/job-recommend*',
      '// @match        https://www.zhipin.com/job_detail/*',
      '// @match        https://www.zhipin.com/web/geek/chat*',
      '// @grant        GM_getValue',
      '// @grant        GM_setValue',
      '// @grant        GM_deleteValue',
      '// @run-at       document-idle',
      '// @noframes',
      '// @license      MIT',
      '// ==/UserScript==',
      '/* 本脚本由职达工作台在本地生成。它不包含 AI API Key，不上传任何数据。',
      ' * 使用前请阅读脚本内注释与工作台「方案与风控」页：自动化接入可能与平台协议冲突。',
      ' * 关闭 BOSS 的“自动发送默认招呼语”开关，避免 HR 收到两条消息。 */',
      ''
    ].join('\n');
    var wrapped = header + '(function () {\n  "use strict";\n  var CONFIG = ' + json + ';\n  var ENGINE = ' + engine + ';\n  ENGINE(CONFIG);\n})();\n';
    return { code: wrapped, filename: 'zhida-boss-' + safeName + '.user.js', cfg: cfg };
  }
  function downloadUserscript() {
    var name = (S.profile.basics && S.profile.basics.name) || '';
    if (!name) { toast('请先在简历工坊填写姓名，再下载脚本'); go('resume'); return; }
    if (!defaultGreetingForCompile()) { toast('简历还没有足够的技能/经历成果来生成真实招呼语，请先补充简历后再下载辅助脚本'); go('resume'); return; }
    var built = buildUserscript();
    download(built.filename, built.code, 'text/javascript;charset=utf-8');
    toast('已生成 ' + built.filename + '，按「查看安装步骤」导入 Tampermonkey', 3600);
    return built;
  }

  /* ================= 本地引擎桥接 ================= */
  var STATE_TEXT = { idle: '待命', starting: '启动中', running: '运行中', paused: '已暂停', done: '已完成', stopped: '已停止', error: '出错' };
  function pillClassFor(state) {
    if (state === 'running' || state === 'starting') return 'is-running';
    if (state === 'paused') return 'is-paused';
    if (state === 'done' || state === 'stopped') return 'is-done';
    if (state === 'error') return 'is-error';
    return 'is-idle';
  }
  function paintConsole(o) {
    var pill = $('#runStatePill'); if (!pill) return;
    pill.className = 'state-pill ' + pillClassFor(o.state);
    $('#runStateText').textContent = o.stateText || STATE_TEXT[o.state] || '待命';
    $('#statScanned').textContent = o.stats.scanned || 0;
    $('#statSent').textContent = o.stats.sent || 0;
    $('#statSkipped').textContent = o.stats.skipped || 0;
    $('#statFailed').textContent = o.stats.failed || 0;
    $('#consoleCurrent').textContent = o.current || '还没有开始。想先看筛选与跳过规则点「离线演示」；真正投递 BOSS 需本机运行投递程序。';
    var ct = $('#consoleTitle'); if (ct) { ct.textContent = { idle: '准备就绪', starting: '正在启动', running: '正在投递', paused: '需要你处理', stopping: '正在停止', done: '本轮已完成', stopped: '已停止', error: '出了点问题' }[o.state] || '投递记录'; }
    if (S.engine.source === 'sim' && o.stats) S.engine.stats = o.stats;
    $('#btnRunStop').disabled = !o.stopEnabled;
    var rb = $('#btnResumeRun');
    if (rb) { rb.hidden = !o.resumeEnabled; if (o.resumeLabel) rb.textContent = o.resumeLabel; }
    updateOverview();
  }
  function appendLog(text, level) {
    var box = $('#consoleLog'); if (!box) return;
    var row = document.createElement('div');
    row.className = 'log-line log-' + (level || 'info');
    var span = document.createElement('span'); span.textContent = nowTime();
    row.appendChild(span); row.appendChild(document.createTextNode(text));
    box.appendChild(row);
    while (box.children.length > 400) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
  }
  function clearConsole() { var box = $('#consoleLog'); if (box) box.innerHTML = ''; }
  function addSysLog(text) { appendLog(text, 'sys'); }

  function apiHeaders() { return { 'Content-Type': 'application/json', 'X-Zhida-Token': S.engine.token || '' }; }
  function setEngineOnline(ok, info) {
    var was = S.engine.online;
    S.engine.online = !!ok; S.engine.info = info || null; if (ok && info && info.token) S.engine.token = info.token; if (!ok) S.engine.token = '';
    var pill = $('#enginePill'); if (pill) { pill.classList.toggle('is-on', !!ok); pill.classList.toggle('is-off', !ok); $('#enginePillText').textContent = ok ? '本地引擎 · 在线' : (IS_ONLINE_PREVIEW ? '在线预览' : '本地引擎 · 未连接'); }
    var eo = $('#eoStatus'); if (eo) {
      eo.textContent = ok ? ((info && info.playwright === false) ? '已连接，但缺少 Playwright 依赖' : '本地引擎已连接 · 可以开始投递') : (IS_ONLINE_PREVIEW ? '在线预览模式 · 真实投递需在本机启动引擎' : '本地引擎未连接 · 点下方按钮查看启动方式');
      eo.classList.toggle('is-on', !!ok);
    }
    var eline = $('.engine-line'); if (eline) eline.classList.toggle('is-on', !!ok);
    if (ok && !was) addSysLog('本地引擎已连接。');
    if (!ok && was) addSysLog('本地引擎连接已断开。', 'warn');
  }
  function checkEngine(silent) {
    if (IS_ONLINE_PREVIEW && ENGINE_BASE.indexOf('http://') === 0) { setEngineOnline(false, null); return Promise.resolve(null); }
    var ctrl = new AbortController(); var timer = setTimeout(function () { ctrl.abort(); }, 1800);
    return fetch(ENGINE_BASE + '/api/health', { signal: ctrl.signal, cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (data) {
      clearTimeout(timer); setEngineOnline(!!(data && data.ok), data);
      if (data && data.ok && S.engine.source !== 'sim' && !S.engine.running) refreshStatusOnce();
      return data;
    }).catch(function () { clearTimeout(timer); setEngineOnline(false, null); return null; });
  }
  function refreshStatusOnce() {
    return fetch(ENGINE_BASE + '/api/status', { cache: 'no-store', headers: apiHeaders() }).then(function (r) { return r.json(); }).then(function (st) {
      if (!st) return;
      if (st.state && st.state !== 'idle') attachServerRun(st, true);
      return st;
    }).catch(function () {});
  }
  function attachServerRun(st, quiet) {
    S.engine.source = 'server';
    if (S.engine.runId !== st.runId) { S.engine.runId = st.runId; S.engine.logCount = 0; clearConsole(); if (!quiet) addSysLog('任务已提交，正在启动浏览器…'); }
    applyServerStatus(st);
    schedulePoll();
  }
  function applyServerStatus(st) {
    S.engine.serverState = st.state || 'idle';
    S.engine.running = ['starting', 'running', 'paused', 'stopping'].indexOf(S.engine.serverState) !== -1;
    S.engine.stats = st.stats || S.engine.stats;
    S.engine.canResume = !!st.canResume;
    S.engine.resumeLabel = st.resumeLabel || '已处理，继续';
    S.engine.lastPausedType = st.pausedType || '';
    var logs = st.logs || [];
    for (var i = S.engine.logCount; i < logs.length; i++) { appendLog(logs[i].msg, logs[i].level); }
    S.engine.logCount = logs.length;
    var cur = st.current;
    var curText = cur ? ('[' + (cur.index || 1) + '/' + (cur.total || '?') + '] ' + (cur.title || '') + (cur.company ? ' · ' + cur.company : '') + (st.message ? ' — ' + st.message : '')) : (st.message || '');
    if (S.engine.serverState === 'idle' && !curText) curText = '还没有开始。想先看筛选与跳过规则点「离线演示」；真正投递 BOSS 需本机运行投递程序。';
    paintConsole({
      state: S.engine.serverState, stateText: STATE_TEXT[S.engine.serverState] || st.state,
      stats: S.engine.stats, current: curText,
      stopEnabled: ['starting', 'running', 'paused'].indexOf(S.engine.serverState) !== -1,
      resumeEnabled: S.engine.serverState === 'paused' && S.engine.canResume, resumeLabel: S.engine.resumeLabel
    });
  }
  function schedulePoll() {
    clearTimeout(S.engine.pollTimer);
    S.engine.pollTimer = setTimeout(pollStatus, 900);
  }
  function pollStatus() {
    if (S.engine.source !== 'server') return;
    fetch(ENGINE_BASE + '/api/status', { cache: 'no-store', headers: apiHeaders() }).then(function (r) { return r.json(); }).then(function (st) {
      if (!st) return;
      applyServerStatus(st);
      if (['starting', 'running', 'paused', 'stopping'].indexOf(st.state) !== -1) schedulePoll();
      else { clearTimeout(S.engine.pollTimer); if (st.state === 'done' || st.state === 'error') refreshStatusOnce(); }
    }).catch(function () {
      addSysLog('与本地引擎的连接中断，正在重试…', 'warn');
      S.engine.pollTimer = setTimeout(pollStatus, 2000);
    });
  }
  function startEngineRun(mode) {
    if (!S.engine.online) { openEngineDialog(); return; }
    if (S.engine.running) { toast('已有任务在运行，请先停止或等待完成'); return; }
    if (!S.profile.basics.name) { toast('请先在简历工坊填写姓名'); go('resume'); return; }
    if (!defaultGreetingForCompile()) { toast('简历还没有足够的技能或经历成果生成真实招呼语，请先补充简历'); go('resume'); return; }
    if (!splitList(S.apply.keywords).length) { toast('请至少填写一个搜索关键词'); return; }
    var payload = buildRunPayload();
    payload.mode = mode;
    payload.pid = Date.now();
    clearConsole(); S.engine.logCount = 0; S.engine.runId = null; S.engine.source = 'server';
    addSysLog(mode === 'demo' ? '提交离线演示任务（本机模拟页面）…' : '提交真实投递任务…');
    paintConsole({ state: 'starting', stateText: '提交中', stats: { scanned: 0, sent: 0, skipped: 0, failed: 0 }, current: '正在启动本机浏览器…', stopEnabled: true, resumeEnabled: false });
    fetch(ENGINE_BASE + '/api/run', { method: 'POST', headers: apiHeaders(), body: JSON.stringify(payload) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok || !d.ok) throw new Error(d.error || ('HTTP ' + r.status)); return d; }); })
      .then(function (d) { S.engine.runId = d.runId; addSysLog('任务已创建：' + d.runId + '。浏览器窗口即将打开。'); schedulePoll(); })
      .catch(function (err) { addSysLog('任务启动失败：' + err.message, 'err'); toast('启动失败：' + err.message, 3200); S.engine.running = false; S.engine.serverState = 'error'; paintConsole({ state: 'error', stats: { scanned: 0, sent: 0, skipped: 0, failed: 0 }, current: '任务启动失败：' + err.message, stopEnabled: false, resumeEnabled: false }); });
  }
  function stopEngineRun() {
    if (S.engine.source === 'sim') { S.engine.simAbort = true; addSysLog('已请求停止模拟…', 'warn'); return; }
    if (!S.engine.online) return;
    addSysLog('已请求停止，等待当前步骤结束…', 'warn');
    fetch(ENGINE_BASE + '/api/stop', { method: 'POST', headers: apiHeaders(), body: '{}' }).catch(function () {});
  }
  function resumeEngineRun() {
    if (!S.engine.online) { toast('本地引擎未连接'); return; }
    fetch(ENGINE_BASE + '/api/resume', { method: 'POST', headers: apiHeaders(), body: JSON.stringify({ action: 'continue' }) })
      .then(function (r) { return r.json(); }).then(function (d) { if (d && d.ok) addSysLog('已发送继续指令。'); }).catch(function () { toast('继续指令发送失败'); });
  }

  /* 浏览器内模拟（不启动浏览器） */
  var FAKE_JOBS = [
    { title: '新能源汽车门店产品专家', company: '星途汽车（新势力直营）', salary: '15-25K', degree: '大专', kw: ['新能源汽车销售'], jd: '负责新势力直营门店客户接待、试驾邀约与订单转化，无责底薪7000元加单车提成，提供带薪培训。' },
    { title: '企业SaaS销售顾问', company: '明道云科', salary: '12-20K', degree: '大专', kw: ['SaaS销售'], jd: '负责CRM客户管理系统企业客户开拓，公司提供部分线索，底薪8K加提成。' },
    { title: '电话销售代表', company: '某外呼信息公司', salary: '5-9K', degree: '学历不限', kw: [], jd: '纯电话外呼推销产品，无需外出跑客户，靠通话时长考核提成。' },
    { title: 'SaaS大客户销售（AE）', company: '企服云', salary: '20-35K', degree: '本科', kw: ['SaaS销售'], jd: '负责中大型企业HR SaaS解决方案销售，制定客户成功方案并完成回款目标。' },
    { title: 'AI应用方案销售', company: '智言科技', salary: '15-28K', degree: '大专', kw: ['AI应用销售'], jd: '向企业客户推介AI智能客服与营销助手工具，标准化产品易上手，有人带教。' },
    { title: '展会现场协助员', company: '某会展服务公司', salary: '2-2.8K', degree: '学历不限', kw: [], jd: '在展会现场负责观众签到指引与物料摆放，工作轻松，按天结算补贴，提供午餐。' },
    { title: '云计算渠道销售经理', company: '青云生态', salary: '18-32K', degree: '本科', kw: ['云计算销售'], jd: '负责云厂商生态伙伴拓展与企业上云方案签约，定期拜访区域企业客户。要求有渠道开发与客户开发经验，熟悉商务谈判。' },
    { title: '跨境物流销售代表', company: '跨海通供应链', salary: '10-20K', degree: '大专', kw: ['跨境物流销售'], jd: '开发跨境电商卖家客户，提供FBA头程与海外仓物流服务，按毛利提成。' },
    { title: '保险顾问', company: '某寿险营销部', salary: '8-15K', degree: '大专', kw: [], jd: '负责家庭保险方案销售，以熟人转介绍和邀约沙龙为主。' },
    { title: '工商业储能客户经理', company: '储新能源', salary: '20-35K', degree: '大专', kw: ['储能销售'], jd: '负责工厂园区工商业储能项目客户开发、收益测算沟通与商务谈判。' },
    { title: '工业自动化销售工程师', company: '精工控制', salary: '12-22K', degree: '大专', kw: ['工业自动化销售'], jd: '负责PLC与传感器自动化产品销售，客户群体为制造业工厂，老客户复购稳定。' },
    { title: '储能事业部大客户总监', company: '某头部能源集团', salary: '60-80K', degree: '硕士', kw: [], jd: '统筹全国储能大客户资源与亿元级框架合同谈判，需十年以上能源行业资源积累。' },
    { title: '医疗器械渠道销售', company: '康瑞医疗', salary: '12-20K', degree: '本科', kw: ['医疗器械销售'], jd: '负责常规医疗设备与耗材的渠道维护、医院科室拜访与招投标资料跟进。' },
    { title: '外贸销售业务员', company: '远舟机电', salary: '10-18K', degree: '本科', kw: ['外贸销售'], jd: '通过海外展会与国际站开发机电设备海外买家，英语四级以上，底薪加订单提成。' },
    { title: '智能硬件渠道经理', company: '米家智联', salary: '15-25K', degree: '大专', kw: ['智能硬件销售'], jd: '负责智能家居产品线下经销商开拓、门店培训与动销活动支持。' },
    { title: '快消品销售代表', company: '鲜然食品', salary: '8-13K', degree: '高中', kw: ['快消品销售'], jd: '负责商超渠道日常拜访、产品陈列维护与促销执行，公司规范培训与13薪。' },
    { title: '新能源汽车交付顾问', company: '远途汽车', salary: '18-28K', degree: '本科', kw: ['新能源汽车销售'], jd: '负责新能源车型交付前准备与功能讲解，提升车主交付体验与满意度。要求有客户维护意识，能使用 CRM 跟进交付流程。' },
    { title: '酒店协议销售经理', company: '悦庭酒店', salary: '10-16K', degree: '大专', kw: ['酒店销售'], jd: '负责周边企业协议客户签约、商务会议与团队用房预订。要求有客户开发能力与回款意识，独立完成商务谈判。' },
    { title: '餐饮门店店长', company: '老巷餐饮', salary: '8-12K', degree: '高中', kw: ['餐饮管理'], jd: '负责连锁餐饮门店日常排班、出品质量与成本控制。' }
  ];
  function simSleep(ms) { return new Promise(function (resolve) { var t = 0; var tick = setInterval(function () { if (S.engine.simAbort) { clearInterval(tick); resolve(false); } else if ((t += 100) >= ms) { clearInterval(tick); resolve(true); } }, 100); }); }
  function parseSalaryK(s) {
    s = String(s || '').replace(/\s+/g, '');
    var m = s.match(/(\d+(?:\.\d+)?)[-–—~至](\d+(?:\.\d+)?)(K|k|千|万|元)/);
    if (!m) { var one = s.match(/(\d+(?:\.\d+)?)(K|k|千|万|元)/); if (!one) return null; m = [null, one[1], one[1], one[2]]; }
    var mul = m[3] === '万' ? 10 : m[3] === '元' ? 0.001 : 1;
    return { lo: parseFloat(m[1]) * mul, hi: parseFloat(m[2]) * mul };
  }
  function salarySkipReason(salaryText, minK, maxK) {
    var sal = parseSalaryK(salaryText);
    if (!sal) return '';
    if (minK > 0 && sal.hi < minK) return '薪资 ' + salaryText + ' 低于下限 ' + minK + 'K';
    if (maxK > 0 && sal.lo > maxK) return '薪资 ' + salaryText + ' 高于上限 ' + maxK + 'K';
    return '';
  }
  function extractDegreeTag(text) {
    var m = String(text || '').match(/(初中及以下|初中|中专[\/／]?中技|中专|中技|高中|大专|本科|硕士|博士(?!后)|学历不限)/);
    if (!m) return '';
    var t = m[1];
    if (t === '中专/中技' || t === '中专' || t === '中技' || t === '中专中技') return '中专/中技';
    if (t === '初中' || t === '初中及以下') return '初中及以下';
    return t;
  }
  function degreeSkipReason(text, selected) {
    if (!selected || selected === '不限') return '';
    var tag = extractDegreeTag(text);
    if (!tag) return ''; // 未标出学历时不武断跳过
    if (tag === selected) return '';
    return '岗位要求「' + tag + '」学历，与所选「' + selected + '」不符';
  }
  function pickHitWord(text, list) {
    var hit = (list || []).filter(function (w) { return w && (text || '').indexOf(w) !== -1; })[0];
    return hit || '';
  }
  async function runSimulation() {
    if (S.engine.running) { toast('已有任务在运行'); return; }
    clearConsole();
    S.engine.source = 'sim'; S.engine.simAbort = false; S.engine.running = true; S.engine.serverState = 'running';
    var stats = { scanned: 0, sent: 0, skipped: 0, failed: 0 };
    S.simStats = stats; S.engine.stats = stats;
    var cap = S.apply.dailyCap, salRange = effectiveSalaryRange(), selDegree = S.apply.degree || '';
    var kws = splitList(S.apply.keywords);
    // 4 个典型坑岗/超范围样本（kw 为空不会被普通关键词召回）专门混入队列演示硬过滤，并在日志中明示来源
    var EDGE_TITLES = ['电话销售代表', '展会现场协助员', '保险顾问', '储能事业部大客户总监'];
    var normalPool = kws.length ? FAKE_JOBS.filter(function (j) {
      return EDGE_TITLES.indexOf(j.title) === -1 && kws.some(function (k) { return (j.kw || []).indexOf(k) !== -1 || j.title.indexOf(k) !== -1; });
    }) : FAKE_JOBS.filter(function (j) { return EDGE_TITLES.indexOf(j.title) === -1; });
    var edgePool = EDGE_TITLES.map(function (t) { return FAKE_JOBS.filter(function (j) { return j.title === t; })[0]; }).filter(Boolean);
    // 交错排列，保证演示开始后很快就能看到「跳过」动作
    var pool = [], ni = 0, ei = 0;
    while (ni < normalPool.length || ei < edgePool.length) {
      if (ni < normalPool.length) pool.push(normalPool[ni++]);
      if (ei < edgePool.length && (ni % 3 === 1 || ni >= normalPool.length)) pool.push(edgePool[ei++]);
    }
    var inc = splitList(S.apply.includeTitles), excT = splitList(S.apply.excludeTitles), excC = splitList(S.apply.excludeCompanies), excJ = splitList(S.apply.excludeJd);
    paintConsole({ state: 'running', stateText: '模拟中', stats: stats, current: '浏览器内离线演练：不访问 BOSS，不启动浏览器。', stopEnabled: true, resumeEnabled: false });
    addSysLog('【模拟】筛选条件：月薪 ' + salRange.min + '–' + salRange.max + 'K，学历要求「' + (selDegree || '不限') + '」，启用排除词，最低匹配建议线 50 分（低于 50 分或无法评分一律跳过）。', 'info');
    addSysLog('【模拟】候选共 ' + pool.length + ' 个岗位：其中 ' + normalPool.length + ' 个按当前 ' + kws.length + ' 个搜索关键词匹配，另混入 ' + edgePool.length + ' 个已标明来源的典型边界岗位，用来演示排除词与薪资上限过滤。');
    if (!(await simSleep(420))) return finishSim();
    var today = 0;
    for (var i = 0; i < pool.length; i++) {
      if (S.engine.simAbort) return finishSim();
      var j = pool[i], why = '';
      var isEdge = EDGE_TITLES.indexOf(j.title) !== -1;
      var salWhy = salarySkipReason(j.salary, salRange.min, salRange.max), degWhy = degreeSkipReason(j.degree || '', selDegree);
      var ht = pickHitWord(j.title, excT), hc = pickHitWord(j.company, excC), hj = pickHitWord(j.jd, excJ);
      var a = window.ZDGreet.analyze(S.profile, j.jd, j.title);
      if (today >= cap) why = '已达到每日投递上限 ' + cap + ' 份';
      else if (inc.length && !inc.some(function (w) { return j.title.toLowerCase().indexOf(w.toLowerCase()) !== -1; })) why = '职位名不含你设定的必选词';
      else if (ht) why = '职位名命中排除词「' + ht + '」';
      else if (hc) why = '公司名命中排除词「' + hc + '」';
      else if (salWhy) why = salWhy;
      else if (degWhy) why = degWhy;
      else if (hj) why = '岗位描述命中排除词「' + hj + '」';
      else if (!window.ZDGreet.hasResumeFacts(S.profile)) why = '简历尚未填写足够的技能或经历成果，无法定制真实招呼语';
      else if (a.score == null) why = '未识别到岗位要求关键词（匹配度记为 —，不瞎打分），保守跳过不盲投';
      else if (a.score < 50) why = '匹配度仅 ' + a.score + ' 分（低于建议线 50 分），宁可跳过不硬投';

      paintConsole({ state: 'running', stateText: '模拟中', stats: stats, current: '[' + (i + 1) + '/' + pool.length + '] 筛选：' + j.title + ' · ' + j.company, stopEnabled: true, resumeEnabled: false });
      addSysLog('查看「' + j.title + ' · ' + j.company + '」(' + j.salary + '，' + j.degree + ')' + (isEdge ? '［边界演示样本］' : ''));
      await simSleep(320);
      if (S.engine.simAbort) return finishSim();
      if (why) {
        stats.skipped++; stats.scanned++;
        paintConsole({ state: 'running', stateText: '模拟中', stats: stats, current: '刚跳过：' + j.title + ' · ' + j.company, stopEnabled: true, resumeEnabled: false });
        addSysLog('跳过「' + j.title + ' · ' + j.company + '」：' + why + '（累计：扫描 ' + stats.scanned + ' = 发送 ' + stats.sent + ' + 跳过 ' + stats.skipped + '）', 'warn');
        await simSleep(220);
        continue;
      }
      var g = window.ZDGreet.generate(S.profile, { jd: j.jd, title: j.title, company: j.company, tone: 'steady', variant: today, analysis: a });
      if (g.isPlaceholder || /\[[^\]\n]{1,24}\]/.test(g.text)) {
        stats.skipped++; stats.scanned++;
        paintConsole({ state: 'running', stateText: '模拟中', stats: stats, current: '刚跳过：' + j.title + '（话术为占位草稿）', stopEnabled: true, resumeEnabled: false });
        addSysLog('跳过「' + j.title + ' · ' + j.company + '」：招呼语含占位草稿，禁止自动发送。', 'warn');
        continue;
      }
      addSysLog('匹配度 ' + a.score + ' 分（命中 ' + (a.matched.join('、') || '岗位要求词') + '），生成招呼语 ' + g.text.length + ' 字');
      await simSleep(380);
      if (S.engine.simAbort) return finishSim();
      addSysLog('在「' + j.company + '」会话点击「立即沟通」→ 填入 → 按 Enter（模拟可信输入）');
      await simSleep(420);
      if (S.engine.simAbort) return finishSim();
      addSysLog('核验通过：在「' + j.company + '」会话检测到本人气泡「' + g.text.slice(0, 14) + '…」，计入已发送', 'ok');
      stats.sent++; stats.scanned++; today++;
      paintConsole({ state: 'running', stateText: '模拟中', stats: stats, current: '刚发送给：' + j.company + ' · ' + j.title, stopEnabled: true, resumeEnabled: false });
      addSysLog('按间隔等待（模拟压缩为约 0.5 秒；真实运行为 ' + S.apply.minDelay + '–' + S.apply.maxDelay + ' 秒随机）');
      await simSleep(280);
    }
    finishSim();
  }
  function finishSim() {
    var aborted = S.engine.simAbort;
    var stats = S.simStats || { scanned: 0, sent: 0, skipped: 0, failed: 0 };
    S.engine.stats = stats;
    S.engine.running = false; S.engine.serverState = aborted ? 'stopped' : 'done';
    addSysLog(aborted ? ('【模拟】已按你的要求停止。累计：扫描 ' + stats.scanned + ' = 发送 ' + stats.sent + ' + 跳过 ' + stats.skipped + '。') : ('【模拟】结束：扫描 ' + stats.scanned + ' 个岗位 = 发送 ' + stats.sent + ' 份 + 跳过 ' + stats.skipped + ' 份。以上为规则演练，非真实投递。'), aborted ? 'warn' : 'ok');
    paintConsole({ state: S.engine.serverState, stateText: aborted ? '已停止' : '已完成', stats: stats, current: (aborted ? '模拟已停止：' : '本轮演练完成：') + '发送 ' + stats.sent + ' 份，跳过 ' + stats.skipped + ' 份（示例数据，非真实投递）', stopEnabled: false, resumeEnabled: false });
    updateOverview();
  }

  /* ================= 引擎对话框 ================= */
  function openEngineDialog() {
    var d = $('#engineDialog'); if (d.showModal) d.showModal();
  }
  function bindEngineUi() {
    $('#enginePill').addEventListener('click', function () { if (!S.engine.online) openEngineDialog(); else { go('apply'); toast('本地引擎在线'); } });
    $('#btnRunReal').addEventListener('click', function () { startEngineRun('boss'); });
    $('#btnRunDemo').addEventListener('click', function () { if (S.engine.online) startEngineRun('demo'); else runSimulation(); });
    $('#btnRunStop').addEventListener('click', stopEngineRun);
    $('#btnResumeRun').addEventListener('click', resumeEngineRun);
    var clearBtn = $('#btnClearLog'); if (clearBtn) clearBtn.addEventListener('click', function () { if (S.engine.running) { toast('任务运行中，结束后再清空日志'); return; } clearConsole(); addSysLog('日志已清空。'); });
    $('#btnCloseEngine').addEventListener('click', function () { $('#engineDialog').close(); });
    $('#btnCloseEngine2').addEventListener('click', function () { $('#engineDialog').close(); });
    $('#btnDialogDemo').addEventListener('click', function () { $('#engineDialog').close(); go('apply'); runSimulation(); });
    $('#btnCopyCmd').addEventListener('click', function () { copyText('python engine/server.py', '已复制启动命令：python engine/server.py'); });
    var dlg = $('#engineDialog'); dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    var inst = $('#installDialog'); $('#btnShowInstall').addEventListener('click', function () { if (inst.showModal) inst.showModal(); });
    $('#btnCloseInstall').addEventListener('click', function () { inst.close(); });
    $('#btnCloseInstall2').addEventListener('click', function () { inst.close(); });
    inst.addEventListener('click', function (e) { if (e.target === inst) inst.close(); });
  }

  /* ================= 方案与风控渲染 ================= */
  function renderScheme() {
    var R = window.ZD_RESEARCH;
    var fl = $('#factList'); if (fl) fl.innerHTML = R.facts.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('');
    var tb = $('#projectTable');
    if (tb) {
      tb.innerHTML = R.projects.map(function (p) {
        return '<tr><td><b>' + esc(p.name) + '</b><small>' + esc(p.stack) + ' · ★ ' + esc(p.stars) + '</small><a href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer">查看仓库 ↗</a></td>' +
          '<td>' + esc(p.path) + '</td><td>' + esc(p.borrow) + '</td><td>' + esc(p.limit) + '</td></tr>';
      }).join('');
    }
    var rt = $('#resumeToolsList');
    if (rt) rt.innerHTML = R.resumeTools.map(function (t) { return '<li><a href="' + esc(t.url) + '" target="_blank" rel="noopener noreferrer">' + esc(t.name) + ' ↗</a><span>' + esc(t.note) + '</span></li>'; }).join('');
    var sg = $('#sourceGrid');
    if (sg) sg.innerHTML = R.sources.map(function (s) { return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.label) + '</a>'; }).join('');
  }

  /* ================= 初始化 ================= */
  function init() {
    function safeStep(name, fn) {
      try { fn(); } catch (err) { console.error('[init] ' + name + ' failed:', err); }
    }
    // 0. 导航与全局委托最先绑定：无论后续哪个模块渲染或绑定失败，切页导航永远可用
    $$('.nav-item').forEach(function (b) { b.addEventListener('click', function () { go(b.dataset.view); }); });
    document.addEventListener('click', function (e) {
      var g = e.target && e.target.closest ? e.target.closest('[data-goto]') : null;
      if (g && g.dataset.goto) { go(g.dataset.goto); return; }
      var cc = e.target && e.target.closest ? e.target.closest('[data-comp-step]') : null;
      if (cc) { goWizardStep(parseInt(cc.dataset.compStep, 10) || 0, false); }
    });
    window.addEventListener('pagehide', function () { if (S.saveTimer) persistAll(); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && S.saveTimer) persistAll(); });

    // 1. 数据与页面各模块分步隔离初始化
    safeStep('loadAll', loadAll);
    safeStep('renderScheme', renderScheme);
    safeStep('bindEditor', bindEditor);
    safeStep('bindGreeting', bindGreeting);
    safeStep('bindAi', bindAi);
    safeStep('bindApplyConfig', bindApplyConfig);
    safeStep('bindPace', bindPace);
    safeStep('bindEngineUi', bindEngineUi);
    safeStep('bindDownloadUserScript', function () {
      var dbtn = $('#btnDownloadUserScript');
      if (dbtn) dbtn.addEventListener('click', downloadUserscript);
    });
    safeStep('fillApplyForm', fillApplyForm);
    safeStep('renderPace', renderPace);
    safeStep('initGreetingValue', function () { $('#greetOutput').value = S.ui.greeting || ''; });
    safeStep('renderEditor', renderEditor);
    safeStep('renderPreview', renderPreview);
    safeStep('renderEditorAfterPreview', renderEditor);
    safeStep('greetMeta', function () { jdCount(); refreshGreetLen(); });
    safeStep('goInitialView', function () { go(S.ui.view); });
    safeStep('initialOverview', function () { updateOverview(); updateCompleteness(); });

    safeStep('checkEngineInterval', function () {
      checkEngine(true);
      setInterval(function () { if (document.visibilityState === 'visible' && S.engine.source !== 'sim') checkEngine(true); }, 20000);
      window.addEventListener('focus', function () { if (S.engine.source !== 'sim') checkEngine(true); });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
