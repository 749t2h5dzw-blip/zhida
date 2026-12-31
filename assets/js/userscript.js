/* 职达 · 油猴辅助脚本运行时（会被序列化并注入用户配置，生成 .user.js）
 * 设计原则：只做“定制 + 预填”，发送动作始终由用户本人按 Enter 完成。
 * 原因：公开实测表明 BOSS 聊天页会丢弃非可信 click 发出的消息，自动点击发送不可靠且风险更高。
 */
function ZHIDA_ENGINE(CONFIG) {
  'use strict';
  if (window.top !== window) return;
  if (window.__zhidaAssistLoaded) return;
  window.__zhidaAssistLoaded = true;

  var P = CONFIG.profile || {};
  var F = CONFIG.filters || {};
  var L = CONFIG.limits || {};
  var CAP = Math.max(1, Math.min(150, parseInt(L.dailyCap, 10) || 30));
  var K = 'zhida:v1:';
  var S = { route: '', rendered: '', logs: [], scan: [], handledKey: '', warn: '', busy: false, filledFor: '' };

  /* ---------------- 基础工具 ---------------- */
  function storeGet(key, def) {
    try {
      var raw = (typeof GM_getValue === 'function') ? GM_getValue(K + key, null) : localStorage.getItem(K + key);
      if (raw == null) return def;
      if (typeof raw !== 'string') return raw;
      return JSON.parse(raw);
    } catch (e) { return def; }
  }
  function storeSet(key, val) {
    try {
      var raw = JSON.stringify(val);
      if (typeof GM_setValue === 'function') GM_setValue(K + key, raw);
      else localStorage.setItem(K + key, raw);
    } catch (e) {}
  }
  function storeDel(key) {
    try {
      if (typeof GM_deleteValue === 'function') GM_deleteValue(K + key);
      else localStorage.removeItem(K + key);
    } catch (e) {}
  }
  function dayKey(d) {
    d = d || new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }
  function norm(s) { return String(s || '').replace(/\s+/g, ''); }
  function contains(hay, needle) { return String(hay || '').toLowerCase().indexOf(String(needle || '').toLowerCase()) !== -1; }
  function list(v) {
    if (Array.isArray(v)) return v.map(function (x) { return String(x || '').trim(); }).filter(Boolean);
    return String(v || '').split(/[,，、;；\n]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function waitFor(fn, timeout, interval) {
    timeout = timeout || 8000; interval = interval || 250;
    return new Promise(function (resolve) {
      var start = Date.now();
      (function tick() {
        var v = null;
        try { v = fn(); } catch (e) {}
        if (v) return resolve(v);
        if (Date.now() - start > timeout) return resolve(null);
        setTimeout(tick, interval);
      })();
    });
  }
  function log(msg, level) {
    var d = new Date();
    var t = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2);
    S.logs.push({ t: t, m: msg, l: level || 'info' });
    if (S.logs.length > 8) S.logs.shift();
  }
  function routeType() {
    var p = location.pathname;
    if (/^\/web\/geek\/(job|jobs|job-recommend)/.test(p)) return 'list';
    if (/^\/job_detail\//.test(p)) return 'detail';
    if (/^\/web\/geek\/chat/.test(p)) return 'chat';
    return 'other';
  }
  function jobIdFromUrl(url) {
    var m = String(url || '').match(/\/job_detail\/([^/?#]+)\.html/);
    return m ? m[1] : '';
  }
  function includesTerm(textLower, term) {
    var t = String(term || '').toLowerCase();
    if (!t) return false;
    if (/^[a-z0-9+#.\-\s]+$/.test(t)) {
      var e = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp('(^|[^a-z0-9])' + e + '([^a-z0-9]|$)').test(textLower);
    }
    return textLower.indexOf(t) !== -1;
  }

  /* ---------------- 本地账本 ---------------- */
  function history() { return storeGet('history', []) || []; }
  function addRecord(rec) {
    var h = history();
    rec.at = rec.at || new Date().toISOString();
    h.push(rec);
    if (h.length > 400) h = h.slice(h.length - 400);
    storeSet('history', h);
  }
  function todaySent() {
    var today = dayKey();
    return history().filter(function (r) { return r.status === 'sent' && dayKey(new Date(r.at)) === today; }).length;
  }
  function alreadySent(id) {
    var cutoff = Date.now() - 30 * 86400000;
    return history().some(function (r) {
      return r.id === id && (r.status === 'sent' || r.status === 'skipped') && new Date(r.at).getTime() > cutoff;
    });
  }

  /* ---------------- 页面风险识别（只提示，不绕过） ---------------- */
  function riskReason() {
    if (/\/security-check\b/.test(location.pathname + location.search)) return '安全验证';
    var txt = '';
    if (S.route === 'chat') {
      var dialogs = document.querySelectorAll('.dialog-wrap, [role="dialog"], .dialog-container');
      for (var i = 0; i < dialogs.length; i++) {
        if (dialogs[i].offsetParent !== null) txt += ' ' + (dialogs[i].innerText || '');
      }
      var input = document.querySelector('#chat-input, .chat-input[contenteditable="true"]');
      if (!input) txt += ' ' + (document.title || '');
      var hit = txt.match(/安全验证|请完成验证|滑动验证|人机验证|操作(过于)?频繁|沟通次数已达上限|今日沟通.*上限|已达.*上限|请先登录|登录后/);
      return hit ? hit[0] : '';
    }
    txt = (document.title || '') + ' ' + ((document.body && document.body.innerText) || '').slice(0, 1800);
    var m = txt.match(/滑动验证|安全验证|请完成验证|人机验证|操作(过于)?频繁|沟通次数已达上限|今日沟通.*上限|已达.*上限|账号.*异常|请先登录/);
    if (m) return m[0];
    if (document.querySelector('.job-list-login-gate, #loginname, .login-dialog, .passport-login')) return '登录已失效';
    return '';
  }

  /* ---------------- 招呼语生成（仅使用 CONFIG 中的真实信息） ---------------- */
  function buildGreeting(title, company, jd, seed) {
    var text = (String(title || '') + ' ' + String(jd || '')).toLowerCase();
    var skills = (P.skills || []).filter(Boolean);
    var matched = skills.filter(function (s) { return includesTerm(text, s); }).slice(0, 3);
    var chosen = (matched.length ? matched : skills.slice(0, 3)).join('、') || '相关技术';
    var hl = (P.highlights || []).filter(Boolean)[0] || '';
    hl = String(hl).replace(/[，,；;。.\s]+$/, '');
    if (hl && !/^曾|^主导|^负责|^参与|^推动|^设计|^搭建|^完成|^将|^把/.test(hl)) hl = '曾' + hl;
    var years = String(P.years || '').replace(/\s+/g, '') || '多年';
    years = years.replace(/^(\d+)年/, '$1 年');
    var role = String(P.role || '相关岗位').replace(/\s+/g, '');
    var t = String(title || P.role || '目标岗位').trim();
    var c = String(company || '').trim() || '贵公司';
    var skLeft = (/^[A-Za-z0-9]/.test(chosen) ? ' ' : '') + chosen;
    var skMid = skLeft + (/[A-Za-z0-9]$/.test(chosen) ? ' ' : '');
    var de = /[A-Za-z0-9]$/.test(c) ? ' 的 ' : '的';
    var tPad = /^[A-Za-z0-9]/.test(t) ? ' ' : '';
    var variants = [
      '您好，关注到' + c + de + tPad + t + '岗位。我在' + skMid + '方面有实战积累' + (hl ? '，' + hl : '') + '。' + years + role + '经历，与岗位要求较为契合，期待进一步沟通。',
      '您好，看到' + c + '在招' + tPad + t + '。我的经历集中在' + skMid + '方向' + (hl ? '，' + hl : '') + '，相信能较快承接岗位职责。期待有机会和您聊聊，谢谢。'
    ];
    var out = variants[Math.abs(seed || 0) % variants.length];
    if (out.length > 160) out = variants[1].replace(hl ? '，' + hl : '', '');
    if (out.length > 168) out = out.slice(0, 166) + '。';
    return out.replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  }
  function jobSeed(id) {
    var s = 0; String(id || '').split('').forEach(function (ch) { s = (s * 31 + ch.charCodeAt(0)) % 9973; });
    return s + todaySent();
  }

  /* ---------------- 面板（Shadow DOM 隔离样式） ---------------- */
  function ensureHost() {
    var host = document.getElementById('zhida-assist-host');
    if (host) return host;
    host = document.createElement('div');
    host.id = 'zhida-assist-host';
    host.style.cssText = 'position:fixed;right:18px;top:82px;z-index:2147483000;';
    var shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<style>' +
      ':host{all:initial}' +
      '.zd{width:336px;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;color:#1c1a17;background:#fffdf8;border:1px solid #e3dccf;border-radius:16px;box-shadow:0 22px 60px -26px rgba(20,18,14,.5);overflow:hidden;font-size:13px;line-height:1.55}' +
      '.zd-h{display:flex;align-items:center;gap:10px;padding:12px 14px;background:#0f6b5c;color:#fff}' +
      '.zd-l{width:28px;height:28px;border-radius:8px;background:#f7f3e8;color:#0f6b5c;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px}' +
      '.zd-h b{display:block;font-size:13px;letter-spacing:.2px}.zd-h small{display:block;font-size:11px;opacity:.82}' +
      '.zd-x{margin-left:auto;cursor:pointer;border:0;background:rgba(255,255,255,.16);color:#fff;width:24px;height:24px;border-radius:7px;font-size:14px;line-height:1}' +
      '.zd-b{padding:12px 14px;max-height:46vh;overflow:auto}.zd-b p{margin:0 0 8px}.zd-muted{color:#7a7468;font-size:12px}' +
      '.zd-tag{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:600;margin-right:6px}' +
      '.zd-tag.ok{background:#e6f2ee;color:#0f6b5c}.zd-tag.warn{background:#fbeee0;color:#9a5a12}.zd-tag.err{background:#f9e5df;color:#a33a24}' +
      '.zd-box{border:1px solid #e8e2d6;background:#fff;border-radius:10px;padding:9px 10px;font-size:12px;line-height:1.65;color:#35312b;white-space:pre-wrap;word-break:break-word}' +
      '.zd-ta{width:100%;box-sizing:border-box;border:1px solid #ded7c9;border-radius:10px;padding:8px 10px;font-size:12px;line-height:1.6;resize:vertical;min-height:74px;font-family:inherit;color:#1c1a17;background:#fff}' +
      '.zd-row{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}' +
      '.zd-btn{appearance:none;border:1px solid #d8d1c3;background:#fff;color:#2b2722;border-radius:9px;padding:7px 11px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit}' +
      '.zd-btn:hover{background:#f6f2e9}.zd-btn.pri{background:#0f6b5c;border-color:#0f6b5c;color:#fff}.zd-btn.pri:hover{background:#0b5649}.zd-btn.danger{color:#a33a24;border-color:#e7c7bd}' +
      '.zd-btn:disabled{opacity:.5;cursor:not-allowed}' +
      '.zd-logs{margin:0;padding:8px 14px 11px;border-top:1px dashed #e7e1d5;background:#fbf8f1;font-size:11px;color:#6d675c;max-height:104px;overflow:auto}' +
      '.zd-logs div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.zd-logs .err{color:#a33a24}.zd-logs .ok{color:#0f6b5c}' +
      '.zd-foot{padding:8px 14px;border-top:1px solid #eee8dc;font-size:11px;color:#8b8578;display:flex;justify-content:space-between;gap:8px}' +
      '.zd-hide .zd-b,.zd-hide .zd-logs,.zd-hide .zd-foot{display:none}' +
      '</style><div class="zd" id="zdRoot"></div>';
    (document.body || document.documentElement).appendChild(host);
    return host;
  }
  function logsHtml() {
    return S.logs.map(function (x) { return '<div class="' + (x.l === 'bad' ? 'err' : x.l === 'good' ? 'ok' : '') + '">' + esc(x.t) + ' ' + esc(x.m) + '</div>'; }).join('');
  }
  function render(inner, opts) {
    opts = opts || {};
    var host = ensureHost();
    var root = host.shadowRoot.getElementById('zdRoot');
    var q = storeGet('queue', null);
    var progress = '';
    if (q && Array.isArray(q.items) && q.items.length) progress = '<span class="zd-tag ok">队列 ' + Math.min(q.index + 1, q.items.length) + '/' + q.items.length + '</span>';
    root.className = 'zd' + (opts.min ? ' zd-hide' : '');
    root.innerHTML =
      '<div class="zd-h"><div class="zd-l">职</div><div><b>职达 · ' + esc(opts.title || '投递助手') + '</b><small>' + esc(opts.sub || '辅助模式 · 发送前由你按 Enter') + '</small></div>' +
      '<button class="zd-x" id="zdMin" title="收起 / 展开">' + (opts.min ? '+' : '−') + '</button></div>' +
      '<div class="zd-b">' + inner + '</div>' +
      '<div class="zd-logs" id="zdLogs">' + logsHtml() + '</div>' +
      '<div class="zd-foot"><span>今日已确认 ' + todaySent() + ' / ' + CAP + '</span>' + progress + '</div>';
    root.querySelector('#zdMin').addEventListener('click', function () { render(inner, { title: opts.title, sub: opts.sub, min: !opts.min }); });
    var logs = root.querySelector('#zdLogs'); if (logs) logs.scrollTop = logs.scrollHeight;
    return root;
  }
  function bind(sel, evt, fn) {
    var host = ensureHost();
    var el = host.shadowRoot.querySelector(sel);
    if (el) el.addEventListener(evt, fn);
  }

  /* ---------------- 列表页：扫描 + 过滤 + 建队列 ---------------- */
  var CARD_SEL = '.job-card-wrapper, .job-card-wrap, .job-card-box, .job-list-box .job-card-body, .rec-job-list .job-card-wrapper';
  function txtOf(el, sels) {
    for (var i = 0; i < sels.length; i++) {
      var n = el.querySelector(sels[i]);
      if (n && (n.innerText || '').trim()) return n.innerText.trim().replace(/\s+/g, ' ');
    }
    return '';
  }
  function parseSalary(s) {
    s = String(s || '').replace(/\s+/g, '');
    var m = s.match(/(\d+(?:\.\d+)?)\s*[-–—~至]\s*(\d+(?:\.\d+)?)\s*(K|k|千|万|元)/);
    if (!m) { var one = s.match(/(\d+(?:\.\d+)?)\s*(K|k|千|万|元)/); if (!one) return null; m = [null, one[1], one[1], one[2]]; }
    var lo = parseFloat(m[1]), hi = parseFloat(m[2]), unit = m[3];
    var mul = (unit === '万') ? 10 : (unit === '元') ? 0.001 : 1;
    return { lo: lo * mul, hi: hi * mul };
  }
  function scanDomCards() {
    var nodes = document.querySelectorAll(CARD_SEL), out = [], seen = {};
    for (var i = 0; i < nodes.length; i++) {
      var card = nodes[i];
      var link = card.querySelector('a[href*="/job_detail/"]');
      if (!link) continue;
      var url = link.href || link.getAttribute('href');
      try { url = new URL(url, location.origin).href; } catch (e) {}
      var id = jobIdFromUrl(url);
      if (!id || seen[id]) continue;
      seen[id] = 1;
      out.push({
        id: id, url: url,
        title: txtOf(card, ['.job-name', '.job-title .job-name', '.job-title']) || (link.innerText || '').trim(),
        company: txtOf(card, ['.company-name', '.company-text .name', '.boss-name']),
        salary: txtOf(card, ['.salary', '.job-salary', '.salary-desc']),
        raw: (card.innerText || '').replace(/\s+/g, ' ')
      });
    }
    return out;
  }
  function passCard(job) {
    if (alreadySent(job.id)) return '已投递 / 已跳过（30 天内去重）';
    if (/继续沟通|已沟通/.test(job.raw || '')) return '已沟通过';
    var inc = list(F.includeTitles), exc = list(F.excludeTitles), excC = list(F.excludeCompanies);
    if (inc.length && !inc.some(function (w) { return contains(job.title, w); })) return '职位名不含目标词';
    if (exc.some(function (w) { return contains(job.title, w); })) return '职位名命中排除词';
    if (excC.some(function (w) { return contains(job.company, w); })) return '公司命中排除词';
    var min = parseFloat(F.salaryMin) || 0, max = parseFloat(F.salaryMax) || 0;
    var sal = parseSalary(job.salary);
    if (min > 0 && sal && sal.hi < min) return '薪资 ' + job.salary + ' 低于下限 ' + min + 'K';
    if (max > 0 && sal && sal.lo > max) return '薪资 ' + job.salary + ' 高于上限 ' + max + 'K';
    var degSel = F.degree || '';
    if (degSel) {
      var degSrc = String(job.raw || '').replace(job.title || '', ' ').replace(job.company || '', ' ');
      var m = degSrc.match(/(初中及以下|初中|中专[\/／]?中技|中专|中技|高中|大专|本科|硕士|博士(?!后)|学历不限)/);
      if (m) {
        var tag = m[1];
        if (tag.indexOf('中专') === 0 || tag === '中技') tag = '中专/中技';
        else if (tag.indexOf('初中') === 0) tag = '初中及以下';
        if (tag !== degSel) return '岗位要求「' + tag + '」学历，非所选「' + degSel + '」';
      }
    }
    return '';
  }
  function buildQueue() {
    var cards = scanDomCards();
    var remaining = Math.max(0, CAP - todaySent());
    var picked = [], skipped = [];
    cards.forEach(function (j) {
      var why = passCard(j);
      if (why) skipped.push({ title: j.title, why: why });
      else picked.push(j);
    });
    picked = picked.slice(0, remaining);
    S.scan = { cards: cards, picked: picked, skipped: skipped, remaining: remaining };
    log('扫描 ' + cards.length + ' 个岗位，符合 ' + picked.length + ' 个，跳过 ' + skipped.length + ' 个', picked.length ? 'good' : '');
    return S.scan;
  }
  function renderList() {
    var q = storeGet('queue', null);
    var s = S.scan;
    var html = '';
    if (q && q.items && q.items.length) {
      var cur = q.items[q.index] || q.items[0];
      html += '<p><span class="zd-tag warn">进行中</span>队列还剩 ' + (q.items.length - q.index) + ' 个岗位</p>' +
        '<div class="zd-box">下一个：' + esc(cur.title || '') + (cur.company ? ' · ' + esc(cur.company) : '') + '</div>' +
        '<div class="zd-row"><button class="zd-btn pri" id="zdResumeQ">继续辅助队列</button><button class="zd-btn danger" id="zdDropQ">放弃队列</button></div>' +
        '<p class="zd-muted" style="margin-top:8px">规则：自动打开岗位与聊天页并填入招呼语；你按 Enter 发送后点“已发送，下一位”。</p>';
      render(html, { title: '辅助队列 · 职位列表' });
      bind('#zdResumeQ', 'click', function () { var it = q.items[q.index]; if (it) { q.phase = 'detail'; storeSet('queue', q); location.href = it.url; } });
      bind('#zdDropQ', 'click', function () { storeDel('queue'); storeDel('pending'); log('已放弃队列'); renderList(); });
      return;
    }
    if (!s) {
      html += '<p>在 BOSS 搜索结果页按你的条件筛选后，点下方按钮扫描当前列表。脚本只读取当前页，不翻页、不调用平台接口。</p>' +
        '<div class="zd-box">目标词：' + esc(list(F.includeTitles).join(' / ') || '不限（按搜索词）') + '<br>排除词：' + esc(list(F.excludeTitles).concat(list(F.excludeCompanies)).join(' / ') || '无') + '<br>月薪区间：' + esc(F.salaryMin || 3) + '–' + esc(F.salaryMax || 50) + 'K · 学历：' + esc(F.degree || '不限') + '<br>今日剩余额度：' + Math.max(0, CAP - todaySent()) + '</div>' +
        '<div class="zd-row"><button class="zd-btn pri" id="zdScan">扫描当前页岗位</button></div>';
      render(html, { title: '辅助队列 · 职位列表' });
      bind('#zdScan', 'click', function () { buildQueue(); renderList(); });
      return;
    }
    html += '<p><span class="zd-tag ok">扫描完成</span>' + s.cards.length + ' 个岗位中符合 <b>' + s.picked.length + '</b> 个</p>';
    if (s.picked.length) {
      html += '<div class="zd-box">' + s.picked.slice(0, 4).map(function (j) { return '· ' + esc(j.title) + (j.salary ? '　' + esc(j.salary) : ''); }).join('<br>') + (s.picked.length > 4 ? '<br>… 其余 ' + (s.picked.length - 4) + ' 个' : '') + '</div>';
    } else {
      html += '<div class="zd-box">没有符合筛选条件的岗位。可放宽关键词 / 薪资下限，或先在 BOSS 页面切换搜索条件。</div>';
    }
    if (s.skipped.length) {
      html += '<p class="zd-muted" style="margin-top:8px">跳过示例：' + s.skipped.slice(0, 3).map(function (x) { return esc(x.title + '（' + x.why + '）'); }).join('；') + '</p>';
    }
    html += '<div class="zd-row">' + (s.picked.length ? '<button class="zd-btn pri" id="zdStartQ">开始辅助队列（' + s.picked.length + '）</button>' : '') + '<button class="zd-btn" id="zdRescan">重新扫描</button></div>' +
      '<p class="zd-muted" style="margin-top:8px">流程：逐个打开岗位 → 按 JD 生成招呼语 → 打开沟通页并填入 → <b>你按 Enter 发送</b> → 点“已发送，下一位”。</p>';
    render(html, { title: '辅助队列 · 职位列表' });
    bind('#zdRescan', 'click', function () { S.scan = null; renderList(); });
    bind('#zdStartQ', 'click', function () {
      var it = s.picked[0];
      var queue = { items: s.picked, index: 0, phase: 'detail', searchUrl: location.href, startedAt: new Date().toISOString() };
      storeSet('queue', queue); storeDel('pending');
      log('队列已创建，前往第一个岗位…', 'good');
      location.href = it.url;
    });
  }

  /* ---------------- 详情页：生成招呼语并打开沟通 ---------------- */
  function readJd() {
    var sels = ['.job-sec-text', '.job-detail-section .job-sec-text', '.job-detail-body', '.job-detail-section', '.job-detail'];
    for (var i = 0; i < sels.length; i++) {
      var n = document.querySelector(sels[i]);
      if (n && (n.innerText || '').trim().length > 40) return n.innerText.trim();
    }
    var body = (document.body && document.body.innerText) || '';
    var idx = body.search(/职位描述|岗位职责|工作职责/);
    return idx >= 0 ? body.slice(idx, idx + 1600) : '';
  }
  function readJob() {
    var title = '';
    var ts = ['.job-banner .name h1', '.job-banner h1', '.job-name', 'h1'];
    for (var i = 0; i < ts.length; i++) { var n = document.querySelector(ts[i]); if (n && (n.innerText || '').trim()) { title = n.innerText.trim(); break; } }
    var company = '';
    var titleTag = document.title || '';
    var m = titleTag.match(/_([^_]+?)招聘/); if (m) company = m[1];
    if (!company) { var s = document.querySelector('.sider-company .company-name, .sider-company .name'); if (s) company = (s.innerText || '').trim(); }
    company = company.replace(/-BOSS直聘.*$/, '').trim();
    title = title.replace(/招聘$/, '').replace(/^「|」$/g, '').trim();
    return { title: title, company: company, jd: readJd() };
  }
  function detailBlocked(job, extra) {
    var excJd = list(F.excludeJd), excT = list(F.excludeTitles), excC = list(F.excludeCompanies);
    var inc = list(F.includeTitles);
    if (inc.length && job.title && !inc.some(function (w) { return contains(job.title, w); })) return '职位名不含目标词';
    if (excT.some(function (w) { return contains(job.title, w); })) return '职位名命中排除词';
    if (excC.some(function (w) { return contains(job.company, w); })) return '公司命中排除词';
    if (excJd.some(function (w) { return contains(job.jd, w); })) return 'JD 命中排除词';
    if (/Oops|职位已下线|已下线|职位不存在/.test((extra || '') + ' ' + job.title)) return '岗位已下线';
    if (/需下载|需跳转\s*App|App\s*内查看|去小程序/.test(extra || '')) return '该岗位仅支持 App 查看';
    return '';
  }
  function armStartChat(job) {
    var btn = document.querySelector('.btn-startchat');
    if (!btn) return false;
    btn.setAttribute('data-zhida-armed', '1');
    setTimeout(function () { btn.click(); }, 450);
    setTimeout(function () {
      if (routeType() === 'detail') {
        var href = btn.getAttribute('href') || (btn.closest('a') && btn.closest('a').href);
        if (href) location.href = new URL(href, location.href).href;
      }
    }, 1200);
    return true;
  }
  function processDetail() {
    var r = riskReason();
    if (r) { log('检测到「' + r + '」，已暂停，请先人工处理', 'bad'); renderRisk(r); return; }
    var job = readJob(); var jd = job.jd || '';
    if (!job.title && !jd) { log('未读取到岗位内容，页面可能尚未渲染', 'bad'); }

    var q = storeGet('queue', null);
    if (q && q.items && q.items.length) {
      if (q.phase !== 'detail') { q.phase = 'detail'; storeSet('queue', q); }
      var it = q.items[q.index] || {};
      var key = q.startedAt + ':' + q.index;
      if (S.handledKey === key) return;
      if (it.id && jobIdFromUrl(location.href) && it.id !== jobIdFromUrl(location.href)) {
        log('当前岗位与队列不一致，跳过当前页并继续队列', 'bad');
        S.handledKey = key; advanceQueue(q, 'skipped', 'URL 不一致'); return;
      }
      if (todaySent() >= CAP) { S.handledKey = key; finishQueue(q, '今日已达上限（' + CAP + '）'); return; }
      if (!job.title) job.title = it.title || '目标岗位';
      if (!job.company) job.company = it.company || '';
      var why = detailBlocked(job, (document.body && document.body.innerText) || '');
      if (why) {
        log('跳过「' + job.title + '」：' + why);
        addRecord({ id: it.id || jobIdFromUrl(location.href), title: job.title, company: job.company, url: location.href, status: 'skipped', reason: why });
        S.handledKey = key; advanceQueue(q, null, null); return;
      }
      var startProbe = document.querySelector('.btn-startchat');
      if (document.querySelector('.btn-continue-chat') || (startProbe && /继续沟通|已沟通/.test(startProbe.innerText || ''))) {
        log('已沟通过的岗位，跳过');
        addRecord({ id: it.id || '', title: job.title, company: job.company, url: location.href, status: 'skipped', reason: '已沟通' });
        S.handledKey = key; advanceQueue(q, null, null); return;
      }
      var greeting = buildGreeting(job.title, job.company, jd, jobSeed(it.id || job.title));
      var pending = { id: it.id || jobIdFromUrl(location.href), title: job.title, company: job.company, greeting: greeting, ts: Date.now(), from: 'queue' };
      storeSet('pending', pending);
      var q2 = storeGet('queue', null); if (q2) { q2.phase = 'chat'; storeSet('queue', q2); }
      S.handledKey = key;
      log('已生成招呼语（' + greeting.length + ' 字），正在打开沟通页…', 'good');
      render('<p><span class="zd-tag ok">' + (q.index + 1) + ' / ' + q.items.length + '</span>' + esc(job.title) + (job.company ? ' · ' + esc(job.company) : '') + '</p>' +
        '<div class="zd-box">' + esc(greeting) + '</div><p class="zd-muted" style="margin-top:8px">正在跳转到聊天页并自动填入，请稍候…</p>', { title: '辅助队列 · 岗位详情' });
      if (!armStartChat(job)) { log('未找到「立即沟通」按钮，跳过', 'bad'); advanceQueue(storeGet('queue', q2) || q2, 'skipped', '未找到立即沟通按钮'); }
      return;
    }

    // 单岗位辅助
    var single = { title: job.title || P.role || '目标岗位', company: job.company || '', greeting: buildGreeting(job.title, job.company, jd, jobSeed(job.title)), jd: jd };
    var matchedCount = (P.skills || []).filter(function (s) { return contains(job.title + ' ' + jd, s); }).length;
    var chatBtn = document.querySelector('.btn-startchat');
    var contBtn = document.querySelector('.btn-continue-chat');
    var html = '<p><span class="zd-tag ok">' + (job.title ? '已读取岗位' : '未识别岗位') + '</span>命中技能 ' + matchedCount + ' / ' + ((P.skills || []).length || 0) + '</p>' +
      '<div class="zd-muted" style="margin-bottom:6px">' + esc(job.title || '') + (job.company ? ' · ' + esc(job.company) : '') + '</div>' +
      '<textarea class="zd-ta" id="zdGreet" maxlength="220">' + esc(single.greeting) + '</textarea>' +
      '<div class="zd-row">' +
      (chatBtn ? '<button class="zd-btn pri" id="zdOpenChat">打开沟通并填入</button>' : '') +
      '<button class="zd-btn" id="zdCopy">复制招呼语</button>' +
      '</div>' +
      (contBtn ? '<p class="zd-muted" style="margin-top:8px">你已与这个岗位沟通过。可复制上面的跟进语，到聊天页手动发送。</p>' : '') +
      (!chatBtn && !contBtn ? '<p class="zd-muted" style="margin-top:8px">没有找到「立即沟通」按钮：页面可能尚未加载完，或岗位已下线 / 需在 App 查看。</p>' : '') +
      '<p class="zd-muted" style="margin-top:8px">点“打开沟通并填入”后，脚本只负责把招呼语放进输入框；<b>发送请由你按 Enter</b>。</p>';
    render(html, { title: '单岗位辅助 · 岗位详情' });
    var ta = ensureHost().shadowRoot.querySelector('#zdGreet');
    bind('#zdCopy', 'click', function () { copyText(ta ? ta.value : single.greeting); log('招呼语已复制', 'good'); });
    bind('#zdOpenChat', 'click', function () {
      var g = (ta && ta.value.trim()) || single.greeting;
      if (!g) return;
      storeSet('pending', { id: jobIdFromUrl(location.href) || job.title, title: job.title, company: job.company, greeting: g, ts: Date.now(), from: 'single' });
      log('正在打开沟通页…', 'good');
      if (!armStartChat(job)) log('未找到「立即沟通」按钮，请手动点击', 'bad');
    });
  }
  function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text); return; }
    } catch (e) {}
    var ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
  }
  function renderRisk(reason) {
    render('<p><span class="zd-tag err">已暂停</span>检测到「' + esc(reason) + '」</p>' +
      '<div class="zd-box">脚本不会绕过验证码、不会自动重试或换号。请在这个标签页手动完成验证 / 登录，确认页面恢复正常后，再重新开始。</div>' +
      '<div class="zd-row"><button class="zd-btn" id="zdAck">我已手动处理，刷新状态</button></div>', { title: '安全提示', sub: '需要你本人处理' });
    bind('#zdAck', 'click', function () { route(true); });
  }

  /* ---------------- 聊天页：填入输入框，等用户发送 ---------------- */
  function chatInput() { return document.querySelector('#chat-input.chat-input[contenteditable="true"], #chat-input, .chat-input[contenteditable="true"]'); }
  function fillChatInput(text) {
    var input = chatInput();
    if (!input) return false;
    input.focus();
    try {
      var sel = window.getSelection(); var range = document.createRange();
      range.selectNodeContents(input); sel.removeAllRanges(); sel.addRange(range);
      document.execCommand('insertText', false, text);
    } catch (e) {}
    var key = norm(text).slice(0, 10);
    if (key && norm(input.innerText).indexOf(key) === -1) {
      input.textContent = text;
      try { input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text })); } catch (e) { input.dispatchEvent(new Event('input', { bubbles: true })); }
    }
    try { input.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
    return key ? norm(input.innerText).indexOf(key) !== -1 : true;
  }
  function ownBubbles() {
    return Array.prototype.slice.call(document.querySelectorAll('.message-item.item-myself, .message-item.item-mine'));
  }
  function verifyOwnBubble(text) {
    var key = norm(text).slice(0, 12);
    if (!key) return false;
    return ownBubbles().some(function (b) { return norm(b.innerText).indexOf(key) !== -1; });
  }
  function pendingValid(p) { return p && p.greeting && (Date.now() - p.ts) < 10 * 60 * 1000; }
  function processChat() {
    var r = riskReason();
    if (r) { log('检测到「' + r + '」，已暂停', 'bad'); renderRisk(r); return; }
    var pending = storeGet('pending', null);
    if (!pendingValid(pending)) { if (pending) storeDel('pending'); return; }
    if (S.filledFor === pending.ts && S.rendered === 'chat:' + pending.ts) return;
    S.rendered = 'chat:' + pending.ts;
    var q = storeGet('queue', null);
    var inQueue = pending.from === 'queue' && q && q.items && q.items.length;

    render('<p><span class="zd-tag warn">正在填入</span>正在等待聊天输入框…</p>', { title: inQueue ? '辅助队列 · 聊天页' : '单岗位辅助 · 聊天页' });
    waitFor(chatInput, 12000, 300).then(function (input) {
      if (!input) {
        log('未找到聊天输入框，可能会话未打开或页面已改版', 'bad');
        render('<p><span class="zd-tag err">未找到输入框</span></p><div class="zd-box">请在 BOSS 聊天页手动打开与「' + esc(pending.company || '') + '」的会话，然后重新尝试；或直接复制招呼语手动发送。</div>' +
          '<div class="zd-box" style="margin-top:8px">' + esc(pending.greeting) + '</div>' +
          '<div class="zd-row"><button class="zd-btn" id="zdCopyP">复制招呼语</button>' + (inQueue ? '<button class="zd-btn" id="zdSkipP">跳过并继续</button><button class="zd-btn danger" id="zdDropP">放弃队列</button>' : '') + '</div>', { title: '需要人工处理' });
        bind('#zdCopyP', 'click', function () { copyText(pending.greeting); log('已复制'); });
        if (inQueue) bind('#zdDropP', 'click', function () { dropQueue(); });
        if (inQueue) bind('#zdSkipP', 'click', function () { storeDel('pending'); advanceQueue(storeGet('queue', null), 'skipped', '未找到输入框'); });
        return;
      }
      var ok = fillChatInput(pending.greeting);
      S.filledFor = pending.ts;
      log(ok ? '已把招呼语填入输入框，等待你按 Enter 发送' : '填入失败，请手动复制发送', ok ? 'good' : 'bad');
      if (inQueue) {
        var html = '<p><span class="zd-tag ok">已填入 · ' + (q.index + 1) + ' / ' + q.items.length + '</span>' + esc(pending.title || '') + (pending.company ? ' · ' + esc(pending.company) : '') + '</p>' +
          '<div class="zd-box">' + esc(pending.greeting) + '</div>' +
          '<div class="zd-row"><button class="zd-btn pri" id="zdSent">已发送，下一位</button><button class="zd-btn" id="zdSkip">跳过并继续</button><button class="zd-btn" id="zdCopyP">复制</button><button class="zd-btn danger" id="zdDrop">放弃队列</button></div>' +
          '<p class="zd-muted" style="margin-top:8px">请先在 BOSS 输入框按 <b>Enter</b> 发送；脚本不会替你点击发送。' + (S.warn ? '<br><span style="color:#a33a24">' + esc(S.warn) + '</span>' : '') + '</p>';
        render(html, { title: '辅助队列 · 等待你发送' });
        bind('#zdCopyP', 'click', function () { copyText(pending.greeting); log('已复制'); });
        bind('#zdSkip', 'click', function () { S.warn = ''; storeDel('pending'); advanceQueue(storeGet('queue', null), 'skipped', '用户跳过'); });
        bind('#zdDrop', 'click', function () { dropQueue(); });
        bind('#zdSent', 'click', function () {
          if (!verifyOwnBubble(pending.greeting)) {
            S.warn = '未检测到已发送的消息气泡。请确认已在 BOSS 中按 Enter 发送；若输入框还有内容，请先发送。';
            log('未检测到已发送气泡，未记账', 'bad');
            S.rendered = ''; processChat(); return;
          }
          S.warn = '';
          addRecord({ id: pending.id, title: pending.title, company: pending.company, greeting: pending.greeting, url: location.href, status: 'sent' });
          log('已记录发送：' + pending.title, 'good');
          storeDel('pending');
          advanceQueue(storeGet('queue', null), null, null);
        });
      } else {
        var html2 = '<p><span class="zd-tag ok">已填入输入框</span>请在 BOSS 中检查后按 <b>Enter</b> 发送</p>' +
          '<div class="zd-box">' + esc(pending.greeting) + '</div>' +
          '<div class="zd-row"><button class="zd-btn pri" id="zdSentSingle">已发送，记录</button><button class="zd-btn" id="zdCopyP">复制</button><button class="zd-btn" id="zdCloseP">关闭</button></div>' +
          '<p class="zd-muted" style="margin-top:8px">脚本不会自动发送，也不会自动点击发送按钮。</p>';
        render(html2, { title: '单岗位辅助 · 等待你发送' });
        bind('#zdCopyP', 'click', function () { copyText(pending.greeting); log('已复制'); });
        bind('#zdCloseP', 'click', function () { storeDel('pending'); render('<p class="zd-muted">已关闭本次提示。</p>', { title: '单岗位辅助' }); });
        bind('#zdSentSingle', 'click', function () {
          if (!verifyOwnBubble(pending.greeting)) {
            S.warn = '未检测到已发送气泡，请在 BOSS 按 Enter 发送后再试。';
            log('未检测到已发送气泡', 'bad');
            S.rendered = ''; processChat(); return;
          }
          addRecord({ id: pending.id, title: pending.title, company: pending.company, greeting: pending.greeting, url: location.href, status: 'sent' });
          storeDel('pending'); S.warn = '';
          log('已记录发送：' + pending.title, 'good');
          render('<p class="zd-muted">已记录到本地账本（今日 ' + todaySent() + ' / ' + CAP + '）。</p>', { title: '单岗位辅助' });
        });
      }
    });
  }

  /* ---------------- 队列推进 ---------------- */
  function dropQueue() {
    storeDel('pending'); storeDel('queue');
    var ip = chatInput();
    if (ip) { try { ip.innerText = ''; ip.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {} }
    S.warn = ''; S.rendered = '';
    log('已放弃队列，并清空输入框中的招呼语。', 'warn');
    render('<p><span class="zd-tag warn">已放弃</span>队列已清空，输入框中的招呼语已清除。你可以继续手动浏览岗位，或回到搜索页重新扫描。</p>', { title: '辅助队列' });
  }
  function advanceQueue(q, status, reason) {
    if (!q || !q.items) { storeDel('pending'); return; }
    q.index = (q.index || 0) + 1;
    if (status) addRecord({ id: (q.items[q.index - 1] || {}).id || '', title: (q.items[q.index - 1] || {}).title || '', status: status, reason: reason || '', url: location.href });
    if (q.index >= q.items.length) { finishQueue(q, '本轮队列已完成'); return; }
    if (todaySent() >= CAP) { finishQueue(q, '今日已达上限（' + CAP + '）'); return; }
    storeSet('queue', q);
    var next = q.items[q.index];
    log('下一位：' + (next.title || ''), 'good');
    S.handledKey = ''; S.rendered = '';
    setTimeout(function () { location.href = next.url; }, 900);
  }
  function finishQueue(q, msg) {
    storeDel('pending'); storeDel('queue');
    log(msg, 'good');
    var back = (q && q.searchUrl) || '/web/geek/job';
    render('<p><span class="zd-tag ok">队列结束</span>' + esc(msg) + '</p><div class="zd-box">今日已确认 ' + todaySent() + ' / ' + CAP + '。正在返回职位列表…</div>', { title: '辅助队列' });
    setTimeout(function () { location.href = back; }, 1600);
  }

  /* ---------------- 路由 ---------------- */
  function route(force) {
    var t = routeType();
    var key = t + ':' + location.pathname + location.search;
    if (!force && key === S.route) return;
    S.route = key; S.rendered = '';
    if (t === 'list') { S.scan = null; renderList(); }
    else if (t === 'detail') { processDetail(); }
    else if (t === 'chat') { processChat(); }
  }

  // SPA 路由监听（BOSS 使用前端路由，需轮询 URL 变化）
  var lastHref = location.href;
  setInterval(function () {
    if (location.href !== lastHref) { lastHref = location.href; setTimeout(function () { route(false); }, 350); }
  }, 500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(function () { route(true); }, 500); });
  else setTimeout(function () { route(true); }, 500);
}
