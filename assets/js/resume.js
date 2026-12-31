/* 职达 · 简历渲染（10 款模板：8 款高级简约 + 2 款微个性；预览与 PDF 导出共用） */
(function () {
  'use strict';

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function lines(v) {
    return String(v || '').split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function has(obj, keys) {
    for (var i = 0; i < keys.length; i++) {
      if (obj && obj[keys[i]] && String(obj[keys[i]]).trim()) return true;
    }
    return false;
  }
  function range(a, b) {
    a = (a || '').trim(); b = (b || '').trim();
    if (a && b) return a + ' – ' + b;
    return a || b || '';
  }
  function normId(id) {
    if (id === 'classic') return 'jake';
    if (id === 'modern') return 'sidebar';
    var list = window.ZD_TEMPLATES || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return id;
    return 'jake';
  }
  function prep(profile) {
    var p = profile || {};
    var b = p.basics || {}, it = p.intention || {};
    var edu = (p.education || []).filter(function (e) { return has(e, ['school', 'major', 'start', 'end', 'desc']); });
    var exp = (p.experience || []).filter(function (e) { return has(e, ['company', 'title', 'start', 'end', 'bullets', 'location']); });
    var prj = (p.projects || []).filter(function (e) { return has(e, ['name', 'role', 'start', 'end', 'bullets', 'link']); });
    var skills = String(p.skills || '').split(/[、,，;；\/|\n]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    var ext = lines(p.extras).map(function (x) { return x.replace(/^[-•·]\s*/, ''); });
    var contacts = [b.phone, b.email, b.city, b.years ? (b.years + (String(b.years).indexOf('年') === -1 ? '经验' : '')) : '', b.website]
      .map(function (x) { return String(x || '').trim(); }).filter(Boolean);
    var intents = [];
    if (it.roles) intents.push(['意向岗位', it.roles]);
    if (it.cities) intents.push(['意向城市', it.cities]);
    if (it.salaryMin || it.salaryMax) intents.push(['期望薪资', (it.salaryMin || '?') + '–' + (it.salaryMax || '?') + 'K']);
    if (it.availability) intents.push(['到岗时间', it.availability]);
    return { b: b, it: it, edu: edu, exp: exp, prj: prj, skills: skills, ext: ext, contacts: contacts, intents: intents };
  }

  function blHtml(arr, cls) {
    return arr.length ? '<ul class="rz-bullets ' + (cls || '') + '">' + arr.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '';
  }
  function st(zh, en) {
    return '<div class="rz-st"><h2>' + esc(zh) + '</h2>' + (en ? '<small>' + esc(en) + '</small>' : '') + '</div>';
  }
  function stN(num, zh, en) {
    return '<div class="rz-st-num"><b>' + esc(num) + '</b><h2>' + esc(zh) + '</h2>' + (en ? '<i>' + esc(en) + '</i>' : '') + '</div>';
  }
  function tags(arr) {
    return '<div class="rz-tags">' + arr.map(function (s) { return '<span>' + esc(s) + '</span>'; }).join('') + '</div>';
  }
  function kvGrid(pairs) {
    return '<div class="rz-kvs">' + pairs.map(function (kv) { return '<div><b>' + esc(kv[0]) + '</b><span>' + esc(kv[1]) + '</span></div>'; }).join('') + '</div>';
  }
  function itemStd(title, sub, metaRight, bulletsArr, link, extraDesc) {
    return '<article class="rz-item"><div class="rz-ih"><div class="rz-imain"><b>' + esc(title) + '</b>' +
      (sub ? '<span class="rz-isub">' + esc(sub) + '</span>' : '') + '</div>' +
      '<div class="rz-idate">' + esc(metaRight || '') + '</div></div>' +
      blHtml(bulletsArr) +
      (extraDesc ? '<div class="rz-edesc">' + esc(extraDesc) + '</div>' : '') +
      (link ? '<div class="rz-link">' + esc(link) + '</div>' : '') + '</article>';
  }

  /* 1. Jake 经典 */
  function renderJake(d) {
    var b = d.b, h = [];
    h.push('<header class="rz-head-c"><h1 class="rz-name">' + esc(b.name || '你的姓名') + '</h1>' +
      (b.role ? '<div class="rz-role">' + esc(b.role) + '</div>' : '') +
      (d.contacts.length ? '<div class="rz-contact">' + d.contacts.map(esc).join('<i>·</i>') + '</div>' : '') + '</header>');
    if (b.summary) h.push('<section class="rz-sec">' + st('个人简介', 'Summary') + '<p class="rz-p">' + esc(b.summary) + '</p></section>');
    if (d.intents.length) h.push('<section class="rz-sec">' + st('求职意向', 'Objective') + kvGrid(d.intents) + '</section>');
    if (d.exp.length) {
      h.push('<section class="rz-sec">' + st('工作经历', 'Experience') + d.exp.map(function (e) {
        return '<article class="rz-jitem"><div class="rz-jl1"><b>' + esc(e.company) + '</b><span>' + esc(range(e.start, e.end)) + '</span></div>' +
          '<div class="rz-jl2"><i>' + esc(e.title) + (e.location ? ' · ' + esc(e.location) : '') + '</i></div>' + blHtml(lines(e.bullets)) + '</article>';
      }).join('') + '</section>');
    }
    if (d.prj.length) {
      h.push('<section class="rz-sec">' + st('项目经历', 'Projects') + d.prj.map(function (e) {
        return '<article class="rz-jitem"><div class="rz-jl1"><b>' + esc(e.name) + '</b><span>' + esc(range(e.start, e.end)) + '</span></div>' +
          '<div class="rz-jl2"><i>' + esc(e.role || '') + '</i></div>' + blHtml(lines(e.bullets)) +
          (e.link ? '<div class="rz-link">' + esc(e.link) + '</div>' : '') + '</article>';
      }).join('') + '</section>');
    }
    if (d.edu.length) {
      h.push('<section class="rz-sec">' + st('教育经历', 'Education') + d.edu.map(function (e) {
        return '<div class="rz-jedu"><div><b>' + esc(e.school) + '</b> · <span>' + esc([e.major, e.degree].filter(Boolean).join(' ')) + '</span></div><span class="rz-jedate">' + esc(range(e.start, e.end)) + '</span></div>' +
          (e.desc ? '<div class="rz-edesc">' + esc(e.desc) + '</div>' : '');
      }).join('') + '</section>');
    }
    if (d.skills.length) h.push('<section class="rz-sec">' + st('专业技能', 'Skills') + '<p class="rz-ptext">' + esc(d.skills.join(' · ')) + '</p></section>');
    if (d.ext.length) h.push('<section class="rz-sec">' + st('证书与荣誉', 'Honors') + blHtml(d.ext) + '</section>');
    return h.join('');
  }

  /* 2. Awesome 雅线 */
  function renderAwesome(d) {
    var b = d.b, h = [];
    h.push('<header class="rz-head-a"><div class="rz-name-row"><h1 class="rz-name">' + esc(b.name || '你的姓名') + '</h1><span class="rz-role">' + esc(b.role || '') + '</span></div>' +
      '<div class="rz-contact">' + d.contacts.map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('<em>|</em>') + '</div></header>');
    function stA(t, en) { return '<div class="rz-st-a"><i></i><h2>' + esc(t) + '</h2><small>' + esc(en) + '</small></div>'; }
    if (b.summary) h.push('<section class="rz-sec">' + stA('个人简介', 'PROFILE') + '<p class="rz-p">' + esc(b.summary) + '</p></section>');
    if (d.intents.length) h.push('<section class="rz-sec">' + stA('求职意向', 'OBJECTIVE') + kvGrid(d.intents) + '</section>');
    if (d.exp.length) h.push('<section class="rz-sec">' + stA('工作经历', 'EXPERIENCE') + d.exp.map(function (e) {
      return itemStd(e.company || e.title, e.company ? e.title : '', range(e.start, e.end) + (e.location ? ' · ' + e.location : ''), lines(e.bullets));
    }).join('') + '</section>');
    if (d.prj.length) h.push('<section class="rz-sec">' + stA('项目经历', 'PROJECTS') + d.prj.map(function (e) {
      return itemStd(e.name, e.role, range(e.start, e.end), lines(e.bullets), e.link);
    }).join('') + '</section>');
    if (d.edu.length) h.push('<section class="rz-sec">' + stA('教育经历', 'EDUCATION') + d.edu.map(function (e) {
      return itemStd(e.school, [e.major, e.degree].filter(Boolean).join(' · '), range(e.start, e.end), [], '', e.desc);
    }).join('') + '</section>');
    if (d.skills.length) h.push('<section class="rz-sec">' + stA('专业技能', 'SKILLS') + tags(d.skills) + '</section>');
    if (d.ext.length) h.push('<section class="rz-sec">' + stA('证书与荣誉', 'HONORS') + blHtml(d.ext) + '</section>');
    return h.join('');
  }

  /* 3. OpenResume 净白 */
  function renderOpen(d) {
    var b = d.b, h = [];
    h.push('<header class="rz-head-o"><h1 class="rz-name">' + esc(b.name || '你的姓名') + '</h1>' +
      (b.role ? '<div class="rz-role">' + esc(b.role) + '</div>' : '') +
      '<div class="rz-contact">' + d.contacts.map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('<em> | </em>') + '</div></header>');
    function stO(t) { return '<div class="rz-st-o"><h2>' + esc(t) + '</h2></div>'; }
    if (b.summary) h.push('<section class="rz-sec">' + stO('个人简介') + '<p class="rz-p">' + esc(b.summary) + '</p></section>');
    if (d.exp.length) h.push('<section class="rz-sec">' + stO('工作经历') + d.exp.map(function (e) {
      return itemStd(e.title || e.company, e.title && e.company ? e.company : '', range(e.start, e.end), lines(e.bullets));
    }).join('') + '</section>');
    if (d.prj.length) h.push('<section class="rz-sec">' + stO('项目经历') + d.prj.map(function (e) {
      return itemStd(e.name, e.role, range(e.start, e.end), lines(e.bullets));
    }).join('') + '</section>');
    if (d.intents.length) h.push('<section class="rz-sec">' + stO('求职意向') + kvGrid(d.intents) + '</section>');
    if (d.edu.length) h.push('<section class="rz-sec">' + stO('教育经历') + d.edu.map(function (e) {
      return itemStd(e.school, [e.major, e.degree].filter(Boolean).join(' · '), range(e.start, e.end), [], '', e.desc);
    }).join('') + '</section>');
    if (d.skills.length) h.push('<section class="rz-sec">' + stO('专业技能') + '<p class="rz-ptext"><b>核心能力：</b>' + esc(d.skills.join('、')) + '</p></section>');
    if (d.ext.length) h.push('<section class="rz-sec">' + stO('证书与补充') + '<p class="rz-ptext">' + esc(d.ext.join('；')) + '</p></section>');
    return h.join('');
  }

  /* 4. RenderCV 浅底章 */
  function renderRenderCV(d) {
    var b = d.b, h = [];
    h.push('<header class="rz-head-r"><h1 class="rz-name">' + esc(b.name || '你的姓名') + '</h1>' +
      (b.role ? '<div class="rz-badge-role">' + esc(b.role) + '</div>' : '') +
      '<div class="rz-contact">' + d.contacts.map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('<i></i>') + '</div></header>');
    function stR(t) { return '<h2 class="rz-bar-t">' + esc(t) + '</h2>'; }
    if (b.summary) h.push('<section class="rz-sec">' + stR('个人简介') + '<p class="rz-p">' + esc(b.summary) + '</p></section>');
    if (d.exp.length) h.push('<section class="rz-sec">' + stR('工作经历') + d.exp.map(function (e) {
      return itemStd(e.company || e.title, e.company ? e.title : '', range(e.start, e.end) + (e.location ? ' · ' + e.location : ''), lines(e.bullets));
    }).join('') + '</section>');
    if (d.prj.length) h.push('<section class="rz-sec">' + stR('项目经历') + d.prj.map(function (e) {
      return itemStd(e.name, e.role, range(e.start, e.end), lines(e.bullets), e.link);
    }).join('') + '</section>');
    if (d.intents.length) h.push('<section class="rz-sec">' + stR('求职意向') + kvGrid(d.intents) + '</section>');
    if (d.edu.length) h.push('<section class="rz-sec">' + stR('教育经历') + d.edu.map(function (e) {
      return itemStd(e.school, [e.major, e.degree].filter(Boolean).join(' · '), range(e.start, e.end), [], '', e.desc);
    }).join('') + '</section>');
    if (d.skills.length) h.push('<section class="rz-sec">' + stR('专业技能') + tags(d.skills) + '</section>');
    if (d.ext.length) h.push('<section class="rz-sec">' + stR('证书与荣誉') + blHtml(d.ext) + '</section>');
    return h.join('');
  }

  /* 5. Deedy 左时栏 */
  function renderDeedy(d) {
    var b = d.b, h = [];
    h.push('<header class="rz-head-d"><h1 class="rz-name">' + esc(b.name || '你的姓名') + '</h1><div class="rz-contact">' +
      (b.role ? '<b>' + esc(b.role) + '</b><i>·</i>' : '') + d.contacts.map(esc).join('<i>·</i>') + '</div></header>');
    function railRow(date, loc, title, sub, bulletsArr, desc, link) {
      return '<div class="rz-rrow"><div class="rz-rdate">' + esc(date) + (loc ? '<small>' + esc(loc) + '</small>' : '') + '</div>' +
        '<div class="rz-rbody"><div class="rz-rhead"><b>' + esc(title) + '</b>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</div>' +
        blHtml(bulletsArr) + (desc ? '<div class="rz-edesc">' + esc(desc) + '</div>' : '') +
        (link ? '<div class="rz-link">' + esc(link) + '</div>' : '') + '</div></div>';
    }
    if (b.summary) h.push('<section class="rz-sec">' + st('个人简介', 'PROFILE') + '<p class="rz-p">' + esc(b.summary) + '</p></section>');
    if (d.exp.length) h.push('<section class="rz-sec">' + st('工作经历', 'EXPERIENCE') + d.exp.map(function (e) {
      return railRow(range(e.start, e.end), e.location || '', e.title || e.company, e.title && e.company ? e.company : '', lines(e.bullets));
    }).join('') + '</section>');
    if (d.prj.length) h.push('<section class="rz-sec">' + st('项目经历', 'PROJECTS') + d.prj.map(function (e) {
      return railRow(range(e.start, e.end), '', e.name, e.role || '', lines(e.bullets), '', e.link);
    }).join('') + '</section>');
    if (d.intents.length) h.push('<section class="rz-sec">' + st('求职意向', 'OBJECTIVE') + kvGrid(d.intents) + '</section>');
    if (d.edu.length) h.push('<section class="rz-sec">' + st('教育经历', 'EDUCATION') + d.edu.map(function (e) {
      return railRow(range(e.start, e.end), '', e.school, [e.major, e.degree].filter(Boolean).join(' · '), [], e.desc);
    }).join('') + '</section>');
    if (d.skills.length) h.push('<section class="rz-sec">' + st('专业技能', 'SKILLS') + '<div class="rz-rrow"><div class="rz-rdate"><small>核心技能</small></div><div class="rz-rbody">' + tags(d.skills) + '</div></div></section>');
    if (d.ext.length) h.push('<section class="rz-sec">' + st('证书荣誉', 'HONORS') + '<div class="rz-rrow"><div class="rz-rdate"></div><div class="rz-rbody">' + blHtml(d.ext) + '</div></div></section>');
    return h.join('');
  }

  /* 6. 瑞士网格 */
  function renderSwiss(d) {
    var b = d.b, h = [], n = 0;
    function num() { n++; return ('0' + n).slice(-2); }
    h.push('<header class="rz-head-s"><div class="rz-sw-bar"></div><h1 class="rz-name">' + esc(b.name || '你的姓名') + '</h1>' +
      (b.role ? '<div class="rz-role">' + esc(b.role) + '</div>' : '') +
      '<div class="rz-contact">' + d.contacts.map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('') + '</div></header>');
    function gridSec(zh, inner) {
      return '<section class="rz-sgrid"><div class="rz-slabel"><small>' + num() + '</small><h2>' + esc(zh) + '</h2></div><div class="rz-sbody">' + inner + '</div></section>';
    }
    if (b.summary) h.push(gridSec('个人简介', '<p class="rz-p">' + esc(b.summary) + '</p>'));
    if (d.intents.length) h.push(gridSec('求职意向', kvGrid(d.intents)));
    if (d.exp.length) h.push(gridSec('工作经历', d.exp.map(function (e) {
      return itemStd(e.title || e.company, e.title && e.company ? e.company : '', range(e.start, e.end) + (e.location ? ' · ' + e.location : ''), lines(e.bullets));
    }).join('')));
    if (d.prj.length) h.push(gridSec('项目经历', d.prj.map(function (e) {
      return itemStd(e.name, e.role, range(e.start, e.end), lines(e.bullets), e.link);
    }).join('')));
    if (d.edu.length) h.push(gridSec('教育经历', d.edu.map(function (e) {
      return itemStd(e.school, [e.major, e.degree].filter(Boolean).join(' · '), range(e.start, e.end), [], '', e.desc);
    }).join('')));
    if (d.skills.length) h.push(gridSec('专业技能', '<p class="rz-ptext">' + esc(d.skills.join(' · ')) + '</p>'));
    if (d.ext.length) h.push(gridSec('其他信息', blHtml(d.ext)));
    return h.join('');
  }

  /* 7. Azurill 浅侧栏 */
  function renderSidebar(d) {
    var b = d.b, aside = [], main = [];
    var initial = (b.name || '简').trim().slice(0, 1);
    aside.push('<div class="rz-mono">' + esc(initial) + '</div>');
    if (b.phone || b.email || b.city || b.years || b.website) {
      var pairs = [];
      if (b.phone) pairs.push(['电话', b.phone]);
      if (b.email) pairs.push(['邮箱', b.email]);
      if (b.city) pairs.push(['城市', b.city]);
      if (b.years) pairs.push(['经验', b.years]);
      if (b.website) pairs.push(['主页', b.website]);
      aside.push('<div class="rz-ablock"><h3>联系方式</h3><ul class="rz-alist">' + pairs.map(function (kv) {
        return '<li><small>' + esc(kv[0]) + '</small><span>' + esc(kv[1]) + '</span></li>';
      }).join('') + '</ul></div>');
    }
    if (d.intents.length) {
      aside.push('<div class="rz-ablock"><h3>求职意向</h3><ul class="rz-alist">' + d.intents.map(function (kv) {
        return '<li><small>' + esc(kv[0]) + '</small><span>' + esc(kv[1]) + '</span></li>';
      }).join('') + '</ul></div>');
    }
    if (d.skills.length) aside.push('<div class="rz-ablock"><h3>专业技能</h3>' + tags(d.skills) + '</div>');
    if (d.ext.length) aside.push('<div class="rz-ablock"><h3>证书与补充</h3>' + blHtml(d.ext) + '</div>');

    main.push('<div class="rz-mid"><h1 class="rz-name">' + esc(b.name || '你的姓名') + '</h1>' + (b.role ? '<div class="rz-role">' + esc(b.role) + '</div>' : '') + '</div>');
    if (b.summary) main.push('<section class="rz-sec">' + st('个人简介', '') + '<p class="rz-p">' + esc(b.summary) + '</p></section>');
    if (d.exp.length) main.push('<section class="rz-sec">' + st('工作经历', '') + d.exp.map(function (e) {
      return itemStd(e.company || e.title, e.company ? e.title : '', range(e.start, e.end), lines(e.bullets));
    }).join('') + '</section>');
    if (d.prj.length) main.push('<section class="rz-sec">' + st('项目经历', '') + d.prj.map(function (e) {
      return itemStd(e.name, e.role, range(e.start, e.end), lines(e.bullets), e.link);
    }).join('') + '</section>');
    if (d.edu.length) main.push('<section class="rz-sec">' + st('教育经历', '') + d.edu.map(function (e) {
      return itemStd(e.school, [e.major, e.degree].filter(Boolean).join(' · '), range(e.start, e.end), [], '', e.desc);
    }).join('') + '</section>');

    return '<div class="rz-cols"><aside class="rz-aside">' + aside.join('') + '</aside><div class="rz-main">' + main.join('') + '</div></div>';
  }

  /* 8. 轻时间轴 */
  function renderTimeline(d) {
    var b = d.b, h = [];
    h.push('<header class="rz-head-t"><div><h1 class="rz-name">' + esc(b.name || '你的姓名') + '</h1>' + (b.role ? '<div class="rz-role">' + esc(b.role) + '</div>' : '') + '</div>' +
      '<div class="rz-tcontact">' + d.contacts.map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('') + '</div></header>');
    if (b.summary) h.push('<section class="rz-sec">' + st('个人简介', '') + '<p class="rz-p">' + esc(b.summary) + '</p></section>');
    if (d.intents.length) h.push('<section class="rz-sec">' + st('求职意向', '') + kvGrid(d.intents) + '</section>');
    if (d.exp.length) {
      h.push('<section class="rz-sec">' + st('工作经历', '') + '<div class="rz-tl">' + d.exp.map(function (e) {
        return '<div class="rz-tl-item"><div class="rz-ih"><div class="rz-imain"><b>' + esc(e.title || e.company) + '</b><span class="rz-isub">' + esc(e.company && e.title ? e.company : '') + '</span></div><span class="rz-tdate">' + esc(range(e.start, e.end)) + '</span></div>' +
          (e.location ? '<div class="rz-tloc">' + esc(e.location) + '</div>' : '') + blHtml(lines(e.bullets)) + '</div>';
      }).join('') + '</div></section>');
    }
    if (d.prj.length) {
      h.push('<section class="rz-sec">' + st('项目经历', '') + '<div class="rz-tl">' + d.prj.map(function (e) {
        return '<div class="rz-tl-item"><div class="rz-ih"><div class="rz-imain"><b>' + esc(e.name) + '</b><span class="rz-isub">' + esc(e.role || '') + '</span></div><span class="rz-tdate">' + esc(range(e.start, e.end)) + '</span></div>' + blHtml(lines(e.bullets)) + '</div>';
      }).join('') + '</div></section>');
    }
    var eduCol = d.edu.length ? st('教育经历', '') + d.edu.map(function (e) {
      return '<div class="rz-mini-item"><b>' + esc(e.school) + '</b><span>' + esc([e.major, e.degree].filter(Boolean).join(' · ')) + '</span><small>' + esc(range(e.start, e.end)) + '</small>' + (e.desc ? '<p>' + esc(e.desc) + '</p>' : '') + '</div>';
    }).join('') : '';
    var skillCol = (d.skills.length ? '<p class="rz-ptext" style="margin-bottom:8px">' + esc(d.skills.join('、')) + '</p>' : '') + (d.ext.length ? blHtml(d.ext) : '');
    if (eduCol || skillCol) {
      h.push('<div class="rz-two-col">' +
        (eduCol ? '<section class="rz-sec" style="margin-bottom:0">' + eduCol + '</section>' : '') +
        (skillCol ? '<section class="rz-sec" style="margin-bottom:0">' + st('技能与其他', '') + skillCol + '</section>' : '') +
        '</div>');
    }
    return h.join('');
  }

  /* 9. 杂志编辑风（微个性 1） */
  function renderEditorial(d) {
    var b = d.b, h = [], n = 0;
    function edSec(zh, en, inner) {
      n++; var no = ('0' + n).slice(-2);
      return '<section class="rz-sec rz-ed-sec">' + stN(no, zh, en) + '<div class="rz-ed-body">' + inner + '</div></section>';
    }
    h.push('<header class="rz-head-e"><div class="rz-mast-line"></div><h1 class="rz-name">' + esc(b.name || '你的姓名') + '</h1>' +
      (b.role ? '<div class="rz-role">' + esc(b.role) + '</div>' : '') +
      '<div class="rz-mast-bar">' + d.contacts.map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('') + '</div></header>');
    if (b.summary) h.push(edSec('个人简介', 'PROFILE', '<p class="rz-p">' + esc(b.summary) + '</p>'));
    if (d.intents.length) h.push(edSec('求职意向', 'OBJECTIVE', kvGrid(d.intents)));
    if (d.exp.length) h.push(edSec('工作经历', 'EXPERIENCE', d.exp.map(function (e) {
      return itemStd(e.title || e.company, e.title && e.company ? e.company : '', range(e.start, e.end) + (e.location ? ' · ' + e.location : ''), lines(e.bullets));
    }).join('')));
    if (d.prj.length) h.push(edSec('项目经历', 'PROJECTS', d.prj.map(function (e) {
      return itemStd(e.name, e.role, range(e.start, e.end), lines(e.bullets), e.link);
    }).join('')));
    if (d.edu.length) h.push(edSec('教育经历', 'EDUCATION', d.edu.map(function (e) {
      return itemStd(e.school, [e.major, e.degree].filter(Boolean).join(' · '), range(e.start, e.end), [], '', e.desc);
    }).join('')));
    if (d.skills.length || d.ext.length) {
      h.push(edSec('技能与补充', 'NOTES', (d.skills.length ? '<p class="rz-ptext" style="margin-bottom:8px">' + esc(d.skills.join(' · ')) + '</p>' : '') + blHtml(d.ext)));
    }
    return h.join('');
  }

  /* 10. 墨蓝横幅（微个性 2） */
  function renderInk(d) {
    var b = d.b, h = [];
    h.push('<header class="rz-banner"><div class="rz-banner-kicker">CURRICULUM VITAE</div><h1 class="rz-name">' + esc(b.name || '你的姓名') + '</h1>' +
      (b.role ? '<div class="rz-role">' + esc(b.role) + '</div>' : '') +
      '<div class="rz-banner-contact">' + d.contacts.map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('') + '</div></header>');
    h.push('<div class="rz-body-ink">');
    function stI(t) { return '<div class="rz-st-i"><i></i><h2>' + esc(t) + '</h2></div>'; }
    if (b.summary) h.push('<section class="rz-sec">' + stI('个人简介') + '<p class="rz-p">' + esc(b.summary) + '</p></section>');
    if (d.intents.length) h.push('<section class="rz-sec">' + stI('求职意向') + kvGrid(d.intents) + '</section>');
    if (d.exp.length) h.push('<section class="rz-sec">' + stI('工作经历') + d.exp.map(function (e) {
      return itemStd(e.title || e.company, e.title && e.company ? e.company : '', range(e.start, e.end) + (e.location ? ' · ' + e.location : ''), lines(e.bullets));
    }).join('') + '</section>');
    if (d.prj.length) h.push('<section class="rz-sec">' + stI('项目经历') + d.prj.map(function (e) {
      return itemStd(e.name, e.role, range(e.start, e.end), lines(e.bullets), e.link);
    }).join('') + '</section>');
    if (d.edu.length) h.push('<section class="rz-sec">' + stI('教育经历') + d.edu.map(function (e) {
      return itemStd(e.school, [e.major, e.degree].filter(Boolean).join(' · '), range(e.start, e.end), [], '', e.desc);
    }).join('') + '</section>');
    var bottom = [];
    if (d.skills.length) bottom.push('<div><h3 class="rz-subh">专业技能</h3><p class="rz-ptext">' + esc(d.skills.join(' · ')) + '</p></div>');
    if (d.ext.length) bottom.push('<div><h3 class="rz-subh">证书与补充</h3>' + blHtml(d.ext) + '</div>');
    if (bottom.length) h.push('<div class="rz-ink-foot">' + bottom.join('') + '</div>');
    h.push('</div>');
    return h.join('');
  }

  var RENDERERS = {
    jake: renderJake, awesome: renderAwesome, open: renderOpen, rendercv: renderRenderCV,
    deedy: renderDeedy, swiss: renderSwiss, sidebar: renderSidebar, timeline: renderTimeline,
    editorial: renderEditorial, ink: renderInk
  };
  var PAD0 = { sidebar: 1, ink: 1 };

  function renderResume(profile, template) {
    var id = normId(template);
    var html = (RENDERERS[id] || renderJake)(prep(profile || {}));
    var padCls = PAD0[id] ? ' rz-pad0' : '';
    return '<div class="resume-inner tm-' + id + '"><div class="rz-wrap' + padCls + '">' + html + '</div></div>';
  }

  function completeness(profile) {
    var p = profile || {}, b = p.basics || {};
    var skills = String(p.skills || '').split(/[、,，;；\/|\n]+/).filter(function (s) { return s.trim(); });
    var exp = (p.experience || []).filter(function (e) { return has(e, ['company', 'title', 'bullets']); });
    var expGood = exp.some(function (e) { return lines(e.bullets).some(function (l) { return /\d/.test(l) && l.length >= 12; }); });
    var items = [
      { label: '姓名与求职意向', weight: 12, done: !!(b.name && (b.role || (p.intention && String(p.intention.roles || '').trim()))) },
      { label: '联系方式（电话或邮箱）', weight: 12, done: !!(String(b.phone || '').trim() || String(b.email || '').trim()) },
      { label: '个人简介 60 字以上', weight: 12, done: (b.summary || '').trim().length >= 60 },
      { label: '至少 3 项专业技能', weight: 10, done: skills.length >= 3 },
      { label: '工作经历（公司 / 岗位 / 要点）', weight: 18, done: exp.length > 0 },
      { label: '至少一条量化成果（含数字）', weight: 14, done: expGood },
      { label: '教育经历', weight: 10, done: (p.education || []).some(function (e) { return e.school && e.degree; }) },
      { label: '项目 / 专项经历（可选）', weight: 6, done: (p.projects || []).some(function (e) { return e.name && lines(e.bullets).length; }) },
      { label: '证书 / 荣誉等补充信息', weight: 6, done: lines(p.extras).length > 0 }
    ];
    var score = items.reduce(function (s, it) { return s + (it.done ? it.weight : 0); }, 0);
    return { score: score, items: items };
  }

  function plainText(profile) {
    var p = profile || {}, b = p.basics || {};
    var out = [];
    out.push((b.name || '') + '｜' + (b.role || ''));
    out.push([b.phone, b.email, b.city, b.years].filter(Boolean).join(' · '));
    if (b.summary) out.push('个人简介：' + b.summary);
    if (p.skills) out.push('技能：' + p.skills);
    (p.experience || []).forEach(function (e) {
      out.push('工作：' + [e.company, e.title, range(e.start, e.end)].filter(Boolean).join(' / '));
      out.push(lines(e.bullets).join('\n'));
    });
    (p.projects || []).forEach(function (e) {
      out.push('项目：' + [e.name, e.role, range(e.start, e.end)].filter(Boolean).join(' / '));
      out.push(lines(e.bullets).join('\n'));
    });
    (p.education || []).forEach(function (e) {
      out.push('教育：' + [e.school, e.major, e.degree, range(e.start, e.end)].filter(Boolean).join(' / '));
    });
    if (p.extras) out.push('其他：' + p.extras);
    return out.filter(Boolean).join('\n');
  }

  function applyAccent(el, hex) {
    if (!el) return;
    var c = String(hex || '#0a4a8f').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(c)) c = '0a4a8f';
    var r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
    el.style.setProperty('--accent', '#' + c);
    el.style.setProperty('--accent-soft', 'rgba(' + r + ',' + g + ',' + b + ',0.08)');
    el.style.setProperty('--accent-line', 'rgba(' + r + ',' + g + ',' + b + ',0.26)');
  }

  window.ZDResume = {
    esc: esc, lines: lines, range: range,
    render: renderResume, completeness: completeness, plainText: plainText,
    templateId: normId, applyAccent: applyAccent
  };
})();
