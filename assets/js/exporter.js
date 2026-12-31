/* 职达 · 简历文件导出（原生 Word .docx 与 A4 PDF 文件，浏览器本地生成） */
(function (root) {
  'use strict';

  function txt(v) { return String(v == null ? '' : v).trim(); }
  function lines(v) {
    return String(v || '').split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function range(a, b) {
    a = txt(a); b = txt(b);
    if (a && b) return a + ' – ' + b;
    return a || b || '';
  }
  function has(obj, keys) {
    for (var i = 0; i < keys.length; i++) {
      if (txt(obj && obj[keys[i]])) return true;
    }
    return false;
  }
  function cleanHex(c) {
    var s = String(c || '#0a4a8f').replace('#', '').trim();
    return /^[0-9a-fA-F]{6}$/.test(s) ? s : '0a4a8f';
  }
  function fileBase(profile) {
    var b = (profile && profile.basics) || {};
    var nm = txt(b.name) || '我的';
    var role = txt(b.role || (profile && profile.intention && profile.intention.roles) || '');
    var raw = nm + (role ? '-' + role : '') + '-简历';
    return raw.replace(/[\\/:*?"<>|\n\r]+/g, '').slice(0, 48);
  }

  function saveBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      try { URL.revokeObjectURL(url); } catch (e) {}
    }, 30000);
  }

  /* ================= Word（.docx） ================= */
  function buildDoc(profile, opts) {
    opts = opts || {};
    var D = opts.docxLib || root.docx;
    if (!D) throw new Error('Word 生成组件未加载，请刷新页面后重试');

    var p = profile || {};
    var b = p.basics || {}, it = p.intention || {};
    var accent = cleanHex(opts.accent);
    var INK = '1d1d1f', BODY = '333333', MUTED = '666666', LINE = 'd8d8de';
    var FONT = { ascii: 'Calibri', hAnsi: 'Calibri', eastAsia: '微软雅黑', cs: 'Calibri' };
    var CONTENT_W = 9906; // A4 宽 11906 - 左右各 1000 twips

    function run(text, extra) {
      var o = { text: String(text == null ? '' : text), font: FONT, size: 21, color: BODY };
      if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
      return new D.TextRun(o);
    }
    function dateRun(text) {
      return new D.TextRun({ children: [new D.Tab(), text], font: FONT, size: 19, color: MUTED });
    }

    function secTitle(title) {
      return new D.Paragraph({
        keepNext: true,
        spacing: { before: 240, after: 110, line: 260 },
        border: { bottom: { color: accent, space: 4, style: D.BorderStyle.SINGLE, size: 8 } },
        children: [run(title, { bold: true, size: 24, color: INK })]
      });
    }
    function bullet(text) {
      return new D.Paragraph({
        indent: { left: 320, hanging: 200 },
        spacing: { after: 50, line: 300 },
        children: [run('•  ', { color: accent, bold: true }), run(text)]
      });
    }

    var children = [];

    // 姓名 / 意向岗位 / 联系方式
    children.push(new D.Paragraph({
      spacing: { after: 40, line: 300 },
      children: [run(txt(b.name) || '你的姓名', { bold: true, size: 44, color: INK })]
    }));
    if (txt(b.role)) {
      children.push(new D.Paragraph({
        spacing: { after: 90, line: 260 },
        children: [run(txt(b.role), { bold: true, size: 24, color: accent })]
      }));
    }
    var ci = [b.phone, b.email, b.city, b.website, txt(b.years) ? txt(b.years) + '经验' : '']
      .map(txt).filter(Boolean);
    if (ci.length) {
      children.push(new D.Paragraph({
        spacing: { after: 120, line: 260 },
        border: { bottom: { color: LINE, space: 6, style: D.BorderStyle.SINGLE, size: 6 } },
        children: [run(ci.join('  ·  '), { size: 19, color: MUTED })]
      }));
    }

    // 个人简介
    if (txt(b.summary)) {
      children.push(secTitle('个人简介'));
      lines(b.summary).forEach(function (s) {
        children.push(new D.Paragraph({
          spacing: { after: 70, line: 310 },
          children: [run(s)]
        }));
      });
    }

    // 求职意向
    if (has(it, ['roles', 'cities', 'salaryMin', 'salaryMax', 'availability'])) {
      children.push(secTitle('求职意向'));
      var pairs = [];
      if (txt(it.roles)) pairs.push(['意向岗位', txt(it.roles)]);
      if (txt(it.cities)) pairs.push(['意向城市', txt(it.cities)]);
      if (txt(it.salaryMin) || txt(it.salaryMax)) pairs.push(['期望薪资', (txt(it.salaryMin) || '?') + '–' + (txt(it.salaryMax) || '?') + 'K']);
      if (txt(it.availability)) pairs.push(['到岗时间', txt(it.availability)]);
      pairs.forEach(function (kv, idx) {
        children.push(new D.Paragraph({
          spacing: { after: idx === pairs.length - 1 ? 60 : 40, line: 290 },
          children: [run(kv[0] + '：', { bold: true, color: INK }), run(kv[1])]
        }));
      });
    }

    var exp = (p.experience || []).filter(function (e) { return has(e, ['company', 'title', 'start', 'end', 'bullets', 'location']); });
    if (exp.length) {
      children.push(secTitle('工作经历'));
      exp.forEach(function (e, idx) {
        var meta = range(e.start, e.end) + (txt(e.location) ? ' · ' + txt(e.location) : '');
        children.push(new D.Paragraph({
          keepNext: true,
          tabStops: [{ type: D.TabStopType.RIGHT, position: CONTENT_W }],
          spacing: { before: idx ? 110 : 20, after: 40, line: 290 },
          children: [
            run(txt(e.company) || txt(e.title), { bold: true, size: 23, color: INK }),
            txt(e.title) && txt(e.company) ? run('  |  ' + txt(e.title), { size: 21, color: BODY }) : null,
            meta ? dateRun(meta) : null
          ].filter(Boolean)
        }));
        lines(e.bullets).forEach(function (s) { children.push(bullet(s)); });
      });
    }

    var prj = (p.projects || []).filter(function (e) { return has(e, ['name', 'role', 'start', 'end', 'bullets', 'link']); });
    if (prj.length) {
      children.push(secTitle('项目经历'));
      prj.forEach(function (e, idx) {
        var meta = range(e.start, e.end);
        children.push(new D.Paragraph({
          keepNext: true,
          tabStops: [{ type: D.TabStopType.RIGHT, position: CONTENT_W }],
          spacing: { before: idx ? 110 : 20, after: 40, line: 290 },
          children: [
            run(txt(e.name), { bold: true, size: 23, color: INK }),
            txt(e.role) ? run('  |  ' + txt(e.role), { size: 21, color: BODY }) : null,
            meta ? dateRun(meta) : null
          ].filter(Boolean)
        }));
        lines(e.bullets).forEach(function (s) { children.push(bullet(s)); });
        if (txt(e.link)) {
          children.push(new D.Paragraph({
            spacing: { after: 50, line: 260 },
            children: [run('项目链接：', { size: 19, color: MUTED, bold: true }), run(txt(e.link), { size: 19, color: MUTED })]
          }));
        }
      });
    }

    var edu = (p.education || []).filter(function (e) { return has(e, ['school', 'major', 'start', 'end', 'desc']); });
    if (edu.length) {
      children.push(secTitle('教育经历'));
      edu.forEach(function (e, idx) {
        children.push(new D.Paragraph({
          keepNext: !!txt(e.desc),
          tabStops: [{ type: D.TabStopType.RIGHT, position: CONTENT_W }],
          spacing: { before: idx ? 80 : 20, after: txt(e.desc) ? 30 : 60, line: 290 },
          children: [
            run(txt(e.school), { bold: true, size: 23, color: INK }),
            ([txt(e.major), txt(e.degree)].filter(Boolean).join(' · ')) ? run('  |  ' + [txt(e.major), txt(e.degree)].filter(Boolean).join(' · '), { size: 21 }) : null,
            txt(range(e.start, e.end)) ? dateRun(range(e.start, e.end)) : null
          ].filter(Boolean)
        }));
        if (txt(e.desc)) {
          lines(e.desc).forEach(function (s) {
            children.push(new D.Paragraph({ spacing: { after: 40, line: 290 }, children: [run(s, { size: 20 })] }));
          });
        }
      });
    }

    var skills = String(p.skills || '').split(/[、,，;；\/|\n]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (skills.length) {
      children.push(secTitle('专业技能'));
      children.push(new D.Paragraph({
        spacing: { after: 60, line: 310 },
        children: [run(skills.join('  ·  '))]
      }));
    }

    var ext = lines(p.extras);
    if (ext.length) {
      children.push(secTitle('其他信息'));
      ext.forEach(function (s) { children.push(bullet(s.replace(/^[-•·]\s*/, ''))); });
    }

    return new D.Document({
      creator: '职达求职工作台',
      title: (txt(b.name) || '我的') + '个人简历',
      description: '由职达求职工作台生成',
      styles: {
        default: {
          document: {
            run: { font: FONT, size: 21, color: BODY },
            paragraph: { spacing: { line: 290 } }
          }
        }
      },
      sections: [{
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 820, bottom: 820, left: 1000, right: 1000, header: 400, footer: 400 }
          }
        },
        children: children
      }]
    });
  }

  function downloadDocx(profile, opts) {
    opts = opts || {};
    var D = opts.docxLib || root.docx;
    var doc = buildDoc(profile, opts);
    var fname = fileBase(profile) + '.docx';
    return D.Packer.toBlob(doc).then(function (blob) {
      saveBlob(blob, fname);
      return { filename: fname, size: blob.size, blob: blob };
    });
  }

  /* ================= PDF（.pdf，适配 10 款模板 + 防孤行自动收页） ================= */
  function downloadPdf(profile, opts) {
    opts = opts || {};
    var h2c = opts.html2canvas || root.html2canvas;
    var jsPDFCtor = opts.jsPDF || (root.jspdf && root.jspdf.jsPDF);
    if (!h2c || !jsPDFCtor) return Promise.reject(new Error('PDF 生成组件未加载，请刷新页面后重试'));
    if (!root.ZDResume) return Promise.reject(new Error('简历模板未加载'));

    var template = root.ZDResume.templateId(opts.template);
    var accent = opts.accent || '#0a4a8f';

    var host = document.createElement('div');
    host.className = 'pdf-export-host';
    var paper = document.createElement('div');
    paper.className = 'resume-paper is-export';
    root.ZDResume.applyAccent(paper, accent);
    paper.innerHTML = root.ZDResume.render(profile, template);
    host.appendChild(paper);
    document.body.appendChild(host);

    var cleanup = function () {
      if (host.parentNode) host.parentNode.removeChild(host);
    };

    var fontReady = (document.fonts && document.fonts.ready) ? document.fonts.ready.catch(function () {}) : Promise.resolve();

    return fontReady.then(function () {
      return new Promise(function (r) { setTimeout(r, 60); });
    }).then(function () {
      var scale = opts.scale || 2;
      return h2c(paper, {
        scale: scale,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        logging: false,
        windowWidth: 1280,
        width: paper.offsetWidth,
        height: paper.offsetHeight,
        windowHeight: Math.max(1400, paper.offsetHeight + 100)
      });
    }).then(function (canvas) {
      var scale = opts.scale || 2;
      var W = canvas.width, totalH = canvas.height;
      var pagePx = Math.round(W * 297 / 210); // 精确 A4 纵横比像素高度

      // 逐行扫描像素密度（把 >240 的浅色视为背景留白），找出真实内容底边与行间隙
      var pixels = canvas.getContext('2d').getImageData(0, 0, W, totalH).data;
      var dark = new Uint16Array(totalH);
      for (var y = 0; y < totalH; y++) {
        var cnt = 0, rowOff = y * W * 4;
        for (var x = 0; x < W; x += 2) {
          var o = rowOff + x * 4;
          if (pixels[o] < 242 || pixels[o + 1] < 242 || pixels[o + 2] < 242) cnt++;
        }
        dark[y] = cnt;
      }
      var lastInkY = 0;
      for (var yy = totalH - 1; yy >= 0; yy--) { if (dark[yy] > 0) { lastInkY = yy; break; } }

      var bottomPadPx = Math.round(26 * scale);
      var contentBottomPx = Math.min(totalH, Math.max(Math.round(pagePx * 0.86), lastInkY + bottomPadPx));
      var overRatio = contentBottomPx / pagePx;
      var compactFit = false, numPages = 1, bounds = [];
      var headBandPx = Math.round(44 * scale);
      var headContPx = headBandPx + Math.round(14 * scale); // 续页正文起点（页眉线下方多留呼吸间距）
      var availH = pagePx - headContPx - Math.round(24 * scale); // 单页正文最大高度（兼容首页与续页，绝不溢出）

      // 收集 DOM 顶部边界：major 为模块/条目起点（标题随正文走），minor 为第 2 条起的要点起点（行首边界）
      var kRatio = canvas.height / Math.max(1, paper.offsetHeight);
      var paperTop = paper.getBoundingClientRect().top;
      function toCanvasY(el) { return Math.round((el.getBoundingClientRect().top - paperTop) * kRatio); }
      function cleanList(arr, minGap, maxY) {
        var uniq = arr.filter(function (v) { return v > 0 && v < maxY; })
          .filter(function (v, i, a) { return a.indexOf(v) === i; })
          .sort(function (a, b) { return a - b; });
        var out = [];
        for (var i = 0; i < uniq.length; i++) {
          if (!out.length || uniq[i] - out[out.length - 1] >= minGap) out.push(uniq[i]);
        }
        return out;
      }
      var majorRaw = [];
      Array.prototype.forEach.call(paper.querySelectorAll('.rz-sec, .rz-sgrid, .rz-item, .rz-jitem, .rz-rrow, .rz-jedu, .rz-two-col, .rz-ink-foot, .rz-ablock'), function (el) {
        majorRaw.push(toCanvasY(el));
      });
      var majorTops = cleanList(majorRaw, Math.round(44 * scale), contentBottomPx - Math.round(availH * 0.3));
      var minorRaw = [];
      Array.prototype.forEach.call(paper.querySelectorAll('.rz-bullets li'), function (el) {
        if (el.previousElementSibling) minorRaw.push(toCanvasY(el)); // 跳过首条要点，避免与条目标题分离
      });
      var minorTops = cleanList(minorRaw, Math.round(20 * scale), contentBottomPx - Math.round(availH * 0.3))
        .filter(function (v) { return majorTops.every(function (m) { return Math.abs(m - v) >= Math.round(20 * scale); }); });

      function pickFrom(list, targetY, minY, maxY) {
        var best = -1, bestDist = Infinity;
        for (var i = 0; i < list.length; i++) {
          var t = list[i];
          if (t < minY || t > maxY) continue;
          var d = Math.abs(t - targetY);
          if (d < bestDist) { bestDist = d; best = t; }
        }
        return best;
      }

      if (overRatio <= 1.24) {
        // 1 页内，或仅略微超 1 页（≤24%）：自动等比收进标准 A4 一页，杜绝第 2 页只有一两行的孤行页
        compactFit = overRatio > 1.002;
        numPages = 1;
        bounds.push({ sy: 0, sh: contentBottomPx });
      } else {
        // 多页：最少页数 + 剩余内容均分目标 + 模块/要点边界吸附；切片首尾相接、无缝无重叠且每片 ≤ availH
        var maxSlice = availH, minSlice = Math.round(availH * 0.42);
        var kPages = Math.max(2, Math.min(8, Math.ceil(contentBottomPx / (maxSlice * 0.92))));
        var starts = [0], prevC = 0;
        for (var e = 0; e < kPages - 1; e++) {
          var leftAfter = kPages - 1 - e;
          var loF = Math.max(prevC + minSlice, contentBottomPx - leftAfter * maxSlice);
          var hiF = Math.min(prevC + maxSlice, contentBottomPx - leftAfter * minSlice);
          if (hiF < loF) hiF = prevC + maxSlice;
          var target = Math.round(prevC + (contentBottomPx - prevC) / (leftAfter + 1));
          var chosen = pickFrom(majorTops, target, loF, hiF);
          if (chosen < 0) chosen = pickFrom(minorTops, target, loF, hiF);
          if (chosen < 0) chosen = Math.min(hiF, Math.max(loF, target));
          starts.push(chosen);
          prevC = chosen;
        }
        starts.push(contentBottomPx);
        for (var bs = 0; bs < starts.length - 1; bs++) {
          bounds.push({ sy: starts[bs], sh: starts[bs + 1] - starts[bs] });
        }
        numPages = bounds.length;
      }

      var pdf = new jsPDFCtor({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
      pdf.setProperties({ title: fileBase(profile), creator: '职达求职工作台' });

      var pageCanvas = document.createElement('canvas');
      pageCanvas.width = W;
      pageCanvas.height = pagePx;
      var ctx = pageCanvas.getContext('2d');

      for (var i = 0; i < numPages; i++) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, W, pagePx);
        ctx.textBaseline = 'middle';

        if (compactFit && overRatio > 1.002) {
          var fitK = (pagePx * 0.97) / bounds[0].sh;
          var destW = Math.round(W * fitK), destH = Math.round(bounds[0].sh * fitK);
          var dx = Math.round((W - destW) / 2), dy = Math.round(pagePx * 0.018);
          ctx.drawImage(canvas, 0, 0, W, bounds[0].sh, dx, dy, destW, destH);
        } else {
          var b0 = bounds[i];
          var yDest = i > 0 ? headContPx : Math.round(headBandPx * 0.5); // 首页顶距自然，续页在页眉线下留白
          ctx.drawImage(canvas, 0, b0.sy, W, b0.sh, 0, yDest, W, b0.sh);
          if (i > 0) {
            var nm = (profile && profile.basics && profile.basics.name) || '个人简历';
            ctx.fillStyle = '#6e6e78';
            ctx.font = '500 ' + Math.round(11 * scale) + 'px "PingFang SC", "Microsoft YaHei", sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(nm + ' · 个人简历', Math.round(52 * scale), headBandPx * 0.5);
            ctx.textAlign = 'right';
            ctx.fillText('第 ' + (i + 1) + ' 页 / 共 ' + numPages + ' 页', W - Math.round(52 * scale), headBandPx * 0.5);
            ctx.textAlign = 'left';
            ctx.strokeStyle = '#e4e4ec';
            ctx.lineWidth = Math.max(1, Math.round(scale * 0.6));
            ctx.beginPath();
            ctx.moveTo(Math.round(52 * scale), headBandPx - Math.round(8 * scale));
            ctx.lineTo(W - Math.round(52 * scale), headBandPx - Math.round(8 * scale));
            ctx.stroke();
          }
        }

        var dataUrl = pageCanvas.toDataURL('image/png');
        if (i > 0) pdf.addPage('a4', 'portrait');
        pdf.addImage(dataUrl, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
      }

      var blob = pdf.output('blob');
      var fname = fileBase(profile) + '.pdf';
      saveBlob(blob, fname);
      cleanup();
      return { filename: fname, pages: numPages, compactFit: compactFit, size: blob.size, blob: blob };
    }).catch(function (err) {
      cleanup();
      throw err;
    });
  }

  root.ZDExporter = {
    buildDoc: buildDoc,
    downloadDocx: downloadDocx,
    downloadPdf: downloadPdf,
    fileBase: fileBase,
    saveBlob: saveBlob
  };
})(typeof window !== 'undefined' ? window : globalThis);
