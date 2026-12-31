/* 职达 · 岗位匹配与招呼语生成（本地规则引擎 + 可选的大模型增强） */
(function () {
  'use strict';

  function uniq(arr) {
    var seen = {}, out = [];
    arr.forEach(function (x) { if (x && !seen[x]) { seen[x] = true; out.push(x); } });
    return out;
  }
  function splitSkills(str) {
    return uniq(String(str || '').split(/[、,，;；\/|\n]+/).map(function (s) { return s.trim(); }).filter(Boolean));
  }
  function corpus(profile) {
    var p = profile || {}, b = p.basics || {};
    var parts = [p.skills, b.summary, b.role];
    (p.experience || []).forEach(function (e) { parts.push(e.title, e.company, e.bullets); });
    (p.projects || []).forEach(function (e) { parts.push(e.name, e.role, e.bullets); });
    (p.education || []).forEach(function (e) { parts.push(e.major, e.desc); });
    parts.push(p.extras);
    return parts.filter(Boolean).join(' ').toLowerCase();
  }
  function includesTerm(textLower, term) {
    if (!term) return false;
    var t = String(term).toLowerCase();
    if (/^[a-z0-9+#.\-\s]+$/.test(t)) {
      var esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var re = new RegExp('(^|[^a-z0-9])' + esc + '([^a-z0-9]|$)');
      return re.test(textLower);
    }
    return textLower.indexOf(t) !== -1;
  }
  function jdKeywords(text) {
    var lower = String(text || '').toLowerCase();
    return window.ZD_KEYWORDS.filter(function (k) { return includesTerm(lower, k); });
  }

  function analyze(profile, jd, title) {
    var jdText = String(jd || '').trim();
    // JD 为空或太短（<10 字）一律不打分：绝不退回拿岗位名提词（岗位名与简历头衔自匹配会虚高到 96 分）
    if (jdText.length < 10) {
      return {
        score: null, required: [], matched: [], missing: [], coverage: 0, noJd: true,
        advice: jdText ? '岗位描述太短（不足 10 字），请粘贴完整的职位描述与任职要求后再评估匹配度。' : '请先粘贴岗位描述（JD）再评估匹配度；未粘贴 JD 前不打分，避免给出虚高分数误导判断。'
      };
    }
    // 去除被更长词包含的子词（如 JD 同时命中「商务谈判」和「谈判」，只把「商务谈判」计为一项要求，避免虚增分母）
    var req = jdKeywords(jdText).filter(function (k, i, arr) {
      return !arr.some(function (o) { return o !== k && o.length > k.length && o.indexOf(k) !== -1; });
    });
    var res = corpus(profile);
    var resumeSkills = splitSkills((profile && profile.skills) || '');
    var matched = req.filter(function (k) { return includesTerm(res, k) || resumeSkills.some(function (s) { return s.toLowerCase() === k.toLowerCase(); }); });
    var missing = req.filter(function (k) { return matched.indexOf(k) === -1; });
    if (!req.length) {
      return { score: null, required: [], matched: [], missing: [], coverage: 0, noKeywords: true, advice: '这段岗位描述以综合素质要求为主，未触发关键词打分；下面按你简历里已有的技能与成果组织话术，不做关键词打分。' };
    }
    var coverage = matched.length / req.length;
    var score = Math.round(18 + 78 * coverage);
    if (missing.length === 0) score = Math.max(90, score);
    score = Math.max(16, Math.min(96, score));
    var advice = missing.length === 0
      ? '岗位提到的 ' + req.length + ' 个关键词你的简历都覆盖到了，可以突出其中最相关的成果。'
      : '你的简历覆盖了 ' + matched.length + ' / ' + req.length + ' 个关键词，还缺少：' + missing.slice(0, 5).join('、') + '。有相关经历可如实补充，没有则不必硬凑。';
    return { score: score, required: req, matched: matched, missing: missing, coverage: coverage, advice: advice };
  }

  // 清理经历要点为可直接放进招呼语的事实短句：动词开头补「曾」，名词短语不硬加；超长按分句保住数字结果
  function cleanBullet(s) {
    var out = String(s || '').replace(/^[•\-·\s]+/, '').replace(/[，,；;。\s]+$/, '').trim();
    if (!out) return '';
    if (out.length > 42) {
      var parts = out.split(/[，,；;]/).map(function (x) { return x.trim(); }).filter(Boolean);
      var digitIdx = -1;
      for (var i = 0; i < parts.length; i++) { if (/\d/.test(parts[i])) { digitIdx = i; break; } }
      if (digitIdx < 0) out = parts[0];
      else if (digitIdx === 0) out = (parts.length > 1 && (parts[0] + '，' + parts[1]).length <= 44) ? parts[0] + '，' + parts[1] : parts[0];
      else {
        var joined = parts[0] + '，' + parts[digitIdx];
        out = joined.length <= 46 ? joined : parts[digitIdx];
      }
      if (out.length > 46) out = out.slice(0, 44).replace(/[0-9.,%]+$/, '') + '等成果';
    }
    out = out.replace(/[，,；;。.\s]+$/, '');
    if (/^(负责|主导|参与|推动|完成|通过|建立|搭建|开拓|优化|统筹|独立|牵头|管理|开发)/.test(out)) out = '曾' + out;
    return out;
  }

  function topHighlights(profile) {
    var p = profile || {}, pool = [], seen = {};
    (p.experience || []).concat(p.projects || []).forEach(function (e) {
      (window.ZDResume.lines(e.bullets) || []).forEach(function (b) {
        var k = String(b || '').trim(); if (!k || seen[k]) return; seen[k] = 1;
        var w = 0;
        if (/\d/.test(k)) w += 5;
        if (/[%％万]|\d+\s*(元|千|倍|家|名|个|人|K)/i.test(k)) w += 3;
        if (k.length >= 12 && k.length <= 46) w += 2;
        pool.push({ raw: k, w: w });
      });
    });
    pool.sort(function (a, b) { return b.w - a.w; });
    return pool.map(function (x) { return cleanBullet(x.raw); }).filter(function (s) { return s.length >= 6; });
  }

  function hasResumeFacts(profile) {
    var p = profile || {};
    var skills = splitSkills(p.skills).filter(function (s) { return s.length <= 20; });
    var summary = String((p.basics && p.basics.summary) || '').trim();
    return topHighlights(p).length > 0 || skills.length >= 2 || summary.length >= 20;
  }

  function asciiPadLeft(s) { return /^[A-Za-z0-9]/.test(s) ? ' ' + s : s; }
  function asciiPadRight(s) { return /[A-Za-z0-9]$/.test(s) ? s + ' ' : s; }

  function cleanJoin(text) {
    return String(text || '')
      .replace(/\s*\n+\s*/g, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/。{2,}/g, '。')
      .replace(/([，；])、/g, '$1')
      .replace(/([。！？])[\s，,；;]+/g, '$1')
      .trim();
  }

  // 超长兜底：只在标点边界收口，绝不切断数字或词语
  function trimToLimit(text, limit) {
    limit = limit || 148;
    if (text.length <= limit) return text;
    var cut = text.slice(0, limit - 10);
    var pIdx = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('；'), cut.lastIndexOf('，'));
    var base = (pIdx >= 72 ? cut.slice(0, pIdx) : cut.slice(0, limit - 14).replace(/[0-9.,%]+$/, '')).replace(/[，,；;、：:。]$/, '');
    return base + '，期待进一步沟通。';
  }

  function placeholderGreeting(company, titleClean, tone, analysis) {
    var de = /[A-Za-z0-9]$/.test(company) ? ' 的 ' : '的';
    var v = (tone || 'steady') === 'concise'
      ? '您好，应聘' + company + de + titleClean + '。我曾在[前公司名称]做[原岗位]，擅长[技能1、技能2]，曾[写1条带数字的成果]。匹配岗位要求中的[具体需求点]，期待进一步沟通。'
      : '您好，关注到' + company + '正在招聘' + asciiPadLeft(titleClean) + '。我曾在[前公司名称]担任[原岗位]，主要负责[1–2项核心职责]，在职期间[写1条带数字的业绩成果]。我的[技能1]与[技能2]和岗位要求较契合，期待进一步沟通。';
    return { text: cleanJoin(v), matched: analysis.matched || [], tone: tone, variant: 0, isPlaceholder: true };
  }

  function generate(profile, opt) {
    opt = opt || {};
    var p = profile || {}, b = p.basics || {}, it = p.intention || {};
    var rawTitle = String(opt.title || '').replace(/\s+/g, ' ').trim()
      || String(it.roles || '').split(/[\/、,，]/)[0].trim()
      || String(b.role || '').trim() || '这个职位';
    var titleClean = rawTitle.replace(/岗位$/, '').trim() || rawTitle;
    var company = String(opt.company || '').replace(/\s+/g, ' ').trim() || '贵公司';
    var tone = opt.tone || 'steady';
    var variant = Math.abs(parseInt(opt.variant || 0, 10)) || 0;
    var analysis = opt.analysis || analyze(p, opt.jd, opt.title || titleClean);

    // 简历事实不足：明确生成带方括号的占位草稿并打上 isPlaceholder 标记，绝不冒充真实经历
    if (!hasResumeFacts(p)) {
      var ph = placeholderGreeting(company, titleClean, tone, analysis);
      ph.variant = variant;
      return ph;
    }

    var resumeSkills = splitSkills(p.skills).filter(function (s) { return s.length <= 18; });
    var matchedInResume = analysis.matched.filter(function (m) { return resumeSkills.some(function (s) { return s.toLowerCase() === m.toLowerCase(); }); });
    var orderedSkills = [];
    matchedInResume.concat(resumeSkills).forEach(function (s) {
      if (orderedSkills.every(function (x) { return x.toLowerCase() !== s.toLowerCase(); })) orderedSkills.push(s);
    });

    var highlights = topHighlights(p);
    var yearsRaw = String(b.years || '').replace(/\s+/g, '');
    var years = yearsRaw ? yearsRaw.replace(/^(\d+)年/, '$1 年') : '';
    var roleClean = String(b.role || titleClean).replace(/\s+/g, '');
    var city = String(b.city || '').trim();
    var avail = String(it.availability || '').trim().replace(/[。．.]+$/, '');
    var intCities = String(it.cities || '').trim();
    var edu = (p.education || []).filter(function (e) { return e && String(e.school || '').trim(); })[0];
    var de = /[A-Za-z0-9]$/.test(company) ? ' 的 ' : '的';
    var tPad = asciiPadLeft(titleClean);

    var openers = {
      steady: [
        '您好，关注到' + company + '正在招聘' + tPad + '。',
        '您好，看到' + company + de + tPad + '机会，想来和您沟通。',
        '您好，了解到' + company + '在招' + tPad + '，希望争取一下这个机会。'
      ],
      warm: [
        '您好！我对' + company + de + tPad + '很感兴趣，特来和您打个招呼。',
        '您好！看到' + company + '在招聘' + tPad + '，我对这个机会很有意向。'
      ],
      concise: [
        '您好，应聘' + company + de + titleClean + '。',
        '您好，关注' + company + de + titleClean + '机会。'
      ]
    };
    var closings = [
      '期待有机会进一步沟通，谢谢。',
      '方便时可约时间细聊，盼回复。',
      '期待和您简单交流几句，谢谢。',
      '如果您觉得合适，欢迎随时联系我。'
    ];
    var skillFrames = [
      function (s) { return '我熟悉' + asciiPadLeft(s) + '。'; },
      function (s) { return '日常工作中主要用到' + asciiPadLeft(s) + '。'; },
      function (s) { return '我的技能方向集中在' + asciiPadLeft(s) + '。'; }
    ];

    var opener = (openers[tone] || openers.steady)[variant % (openers[tone] || openers.steady).length];
    var closing = closings[variant % closings.length];
    var usedSkillCount = Math.min(3, orderedSkills.length);
    var usedHlCount = highlights.length ? 1 : 0;

    // 干净拼装：例如 '拥有 6 年企业客户经理经验。'（years 形如 '6 年'）
    function assemble(extraClauses, withClosing) {
      var parts = [opener];
      if (usedSkillCount > 0) parts.push(skillFrames[variant % skillFrames.length](orderedSkills.slice(0, usedSkillCount).join('、')));
      for (var i = 0; i < usedHlCount; i++) parts.push(highlights[i] + '。');
      if (years) parts.push('拥有 ' + years + roleClean + '经验。');
      (extraClauses || []).forEach(function (c) { parts.push(c); });
      return cleanJoin(parts.join('') + (withClosing === false ? '' : closing));
    }

    var text = assemble([]);
    // 真实事实补充池（全部来自简历已填字段，不含任何虚构技能或数字）
    var fillers = [];
    if (highlights.length > 1) fillers.push('另外' + highlights[1] + '。');
    if (orderedSkills.length > usedSkillCount) fillers.push('同时熟悉' + asciiPadLeft(orderedSkills.slice(usedSkillCount, usedSkillCount + 3).join('、')) + '。');
    if (avail) fillers.push('目前' + avail + '。');
    if (city) fillers.push('目前常住' + city + '。');
    if (intCities && intCities !== city) fillers.push('期望工作地点在' + intCities + '。');
    if (edu) fillers.push('毕业于' + edu.school + (edu.major ? edu.major + '专业' : '') + '。');

    var added = [];
    for (var fi = 0; fi < fillers.length && text.length < 86; fi++) {
      var candidate = assemble(added.concat([fillers[fi]]));
      if (candidate.length <= 144) { added.push(fillers[fi]); text = candidate; }
    }
    // 极稀疏简历仍不足 82 字时，循环补充「未来意愿/做事态度」句（非过往事实），确保满足 80–150 字规则
    var goalPool = [
      '希望加入团队后能踏实做事、尽快上手做出实际产出。',
      '工作中我重视沟通效率与执行落地，愿意从具体任务做起，稳扎稳打做好每一项本职工作。'
    ];
    for (var gi = 0; gi < goalPool.length && text.length < 84; gi++) {
      var gTry = assemble(added.concat([goalPool[gi]]));
      if (gTry.length <= 146) { added.push(goalPool[gi]); text = gTry; }
    }
    if (text.length < 80) text = trimToLimit(assemble(added), 146);
    text = trimToLimit(text, 146);
    return { text: text, matched: analysis.matched || [], tone: tone, variant: variant, isPlaceholder: false };
  }

  /* ---------- 可选：OpenAI 兼容大模型接口 ---------- */
  function llmConfig(settings) {
    var s = settings || {};
    var base = String(s.baseUrl || '').trim().replace(/\/+$/, '');
    var key = String(s.apiKey || '').trim();
    var model = String(s.model || '').trim();
    return { base: base, key: key, model: model, ready: !!(base && key && model) };
  }

  function llmChat(settings, messages, opts) {
    opts = opts || {};
    var c = llmConfig(settings);
    if (!c.ready) return Promise.reject(new Error('尚未配置大模型接口'));
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, opts.timeout || 30000);
    return fetch(c.base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + c.key },
      body: JSON.stringify({
        model: c.model,
        messages: messages,
        temperature: opts.temperature == null ? 0.6 : opts.temperature,
        max_tokens: opts.maxTokens || 500,
        stream: false
      }),
      signal: ctrl.signal
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) { throw new Error('接口返回 ' + res.status + '：' + String(t).slice(0, 120)); });
      }
      return res.json();
    }).then(function (data) {
      var text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (!text) throw new Error('接口未返回有效内容');
      return String(text).trim();
    }).catch(function (err) {
      if (err && err.name === 'AbortError') throw new Error('请求超时（30 秒）');
      if (/Failed to fetch|NetworkError/i.test(String(err && err.message))) {
        throw new Error('网络请求失败，可能是跨域限制或地址不可达');
      }
      throw err;
    }).finally(function () { clearTimeout(timer); });
  }

  function profileFacts(profile) {
    var p = profile || {}, b = p.basics || {};
    var facts = {
      name: b.name, targetRole: b.role, years: b.years, city: b.city,
      skills: splitSkills(p.skills),
      summary: b.summary,
      experience: (p.experience || []).map(function (e) {
        return { company: e.company, title: e.title, period: window.ZDResume.range(e.start, e.end), bullets: window.ZDResume.lines(e.bullets) };
      }),
      projects: (p.projects || []).map(function (e) {
        return { name: e.name, role: e.role, period: window.ZDResume.range(e.start, e.end), bullets: window.ZDResume.lines(e.bullets) };
      })
    };
    return facts;
  }

  function generateLLM(profile, settings, opt) {
    var facts = profileFacts(profile);
    var analysis = analyze(profile, opt.jd || '', opt.title || '');
    var toneLabel = { steady: '专业稳重', warm: '热情直接', concise: '简洁高效' }[opt.tone || 'steady'];
    var sys = '你是一名严谨的中文求职顾问。你只能使用用户简历中已经存在的事实，严禁编造任何经历、数字、技能或公司。请直接输出一条可以发送给招聘方的招呼语，不要解释，不要加引号，不要换行。';
    var user = [
      '【目标岗位】' + (opt.title || '未提供') + ' | 公司：' + (opt.company || '未提供'),
      '【岗位描述 JD】\n' + String(opt.jd || '').slice(0, 2500),
      '【简历事实（只能引用这些）】\n' + JSON.stringify(facts),
      '【规则匹配结果（参考）】命中技能：' + (analysis.matched.join('、') || '无') + '；缺失关键词：' + (analysis.missing.join('、') || '无'),
      '【写作要求】',
      '1. 语气：' + toneLabel + '；长度 80–140 字，一条消息内发完，禁止换行。',
      '2. 必须提到目标岗位与公司；从命中技能中选 2–3 个最相关的词；引用一条最相关的量化成果。',
      '3. 不要出现"贵公司"以外的空泛套话，不要写"我完全符合"，不要承诺无法证明的事情。',
      '4. 若简历与岗位明显不匹配，也要礼貌表达可迁移的能力，不要编造。'
    ].join('\n');
    return llmChat(settings, [{ role: 'system', content: sys }, { role: 'user', content: user }], { temperature: 0.5, maxTokens: 320 })
      .then(function (text) {
        return trimToLimit(text.replace(/^["“”'「」]+|["“”'「」]+$/g, '').replace(/\s*\n+\s*/g, ' ').trim(), 148);
      });
  }

  function generateSummaryLLM(profile, settings) {
    var facts = profileFacts(profile);
    var sys = '你是一名严谨的中文简历顾问。只能基于提供的简历事实写作，不得编造经历、数字或技能。直接输出一段 70–110 字的个人简介，不要标题、不要换行、不要解释。';
    var user = '请基于以下简历事实写一段个人简介，突出：经验年限、核心能力方向、一条量化成果、工作风格。\n' + JSON.stringify(facts);
    return llmChat(settings, [{ role: 'system', content: sys }, { role: 'user', content: user }], { temperature: 0.4, maxTokens: 300 })
      .then(function (t) { return t.replace(/\s*\n+\s*/g, '').trim(); });
  }

  window.ZDGreet = {
    splitSkills: splitSkills, analyze: analyze, generate: generate, hasResumeFacts: hasResumeFacts, topHighlights: topHighlights,
    generateLLM: generateLLM, generateSummaryLLM: generateSummaryLLM,
    llmConfig: llmConfig, llmChat: llmChat
  };
})();
