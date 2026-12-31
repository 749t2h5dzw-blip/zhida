# -*- coding: utf-8 -*-
"""职达 · 本地投递引擎（Playwright，同步 API）

设计取舍：
- 只用页面自身的「立即沟通」入口与可信鼠标 / 键盘事件，不调用平台私有接口、不重放签名；
- 发送后必须重新核验“我方消息气泡”稳定存在，避免把乐观渲染误判为送达；
- 出现验证码 / 登录失效 / 频控提示立即暂停，交还用户处理；
- 每日上限、随机间隔、30 天去重、公司 / JD 排除词全部在本地生效；
- 不承诺“零风险”：自动化接入招聘平台可能与用户协议冲突。
"""
from __future__ import annotations

import json
import os
import random
import re
import threading
import time
import traceback
import urllib.parse
from pathlib import Path

ENGINE_DIR = Path(__file__).resolve().parent
ROOT = ENGINE_DIR.parent
DATA_DIR = ENGINE_DIR / "data"
VERSION = "1.0.0"

ACTIVE_STATES = ("starting", "running", "paused", "stopping")

CARD_JS = r"""
() => {
  const SEL = '.job-card-wrapper, .job-card-wrap, .job-card-box, .job-list-box .job-card-body, .rec-job-list .job-card-wrapper';
  const txt = (el, sels) => {
    for (const s of sels) { const n = el.querySelector(s); if (n && (n.innerText || '').trim()) return n.innerText.trim().replace(/\s+/g, ' '); }
    return '';
  };
  const seen = {}; const out = [];
  document.querySelectorAll(SEL).forEach((card) => {
    const link = card.querySelector('a[href*="/job_detail/"]');
    if (!link) return;
    let url = link.href || link.getAttribute('href') || '';
    try { url = new URL(url, location.origin).href; } catch (e) {}
    const m = url.match(/\/job_detail\/([^/?#]+)\.html/);
    const id = m ? m[1] : url;
    if (!id || seen[id]) return;
    seen[id] = 1;
    out.push({
      id: id, url: url,
      title: txt(card, ['.job-name', '.job-title .job-name', '.job-title']) || (link.innerText || '').trim(),
      company: txt(card, ['.company-name', '.company-text .name', '.boss-name']),
      salary: txt(card, ['.salary', '.job-salary', '.salary-desc']),
      tags: Array.prototype.map.call(card.querySelectorAll('.tag-list li, .job-card-tag, .job-card-footer li, .info-desc span'), (n) => (n.innerText || '').trim()).filter(Boolean),
      raw: (card.innerText || '').replace(/\s+/g, ' ')
    });
  });
  return out;
}
"""

READ_JOB_JS = r"""
() => {
  const txt = (sel) => { const n = document.querySelector(sel); return n && n.innerText ? n.innerText.trim() : ''; };
  let title = '';
  for (const s of ['.job-banner .name h1', '.job-banner h1', '.job-name', 'h1']) { title = txt(s); if (title) break; }
  let company = '';
  const m = (document.title || '').match(/_([^_]+?)招聘/);
  if (m) company = m[1];
  if (!company) { const c = document.querySelector('.sider-company .company-name'); if (c) company = (c.innerText || '').trim(); }
  company = company.replace(/-BOSS直聘.*$/, '').replace(/（模拟）.*$/, '').trim();
  let jd = '';
  for (const s of ['.job-sec-text', '.job-detail-section .job-sec-text', '.job-detail-body', '.job-detail-section']) {
    jd = txt(s); if (jd.length > 40) break;
  }
  if (jd.length <= 40) {
    const body = (document.body && document.body.innerText) || '';
    const i = body.search(/职位描述|岗位职责|工作职责/);
    if (i >= 0) jd = body.slice(i, i + 1800);
  }
  const btn = document.querySelector('.btn-startchat');
  const cont = document.querySelector('.btn-continue-chat');
  return {
    title: title.replace(/招聘$/, '').replace(/^「|」$/g, '').trim(),
    company: company, jd: jd,
    bodyText: ((document.body && document.body.innerText) || '').slice(0, 1600),
    hasStart: !!btn, hasContinue: !!cont,
    btnText: btn ? (btn.innerText || '').trim() : ''
  };
}
"""

FILL_CHECK_JS = r"""
(key) => {
  const el = document.querySelector('#chat-input, .chat-input[contenteditable="true"]');
  return !!el && (el.innerText || '').replace(/\s+/g, '').includes(key);
}
"""

FALLBACK_FILL_JS = r"""
(text) => {
  const el = document.querySelector('#chat-input, .chat-input[contenteditable="true"]');
  if (!el) return false;
  el.focus();
  try {
    const range = document.createRange(); range.selectNodeContents(el);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
    document.execCommand('insertText', false, text);
  } catch (e) {}
  if (!(el.innerText || '').includes(text.slice(0, 8))) {
    el.textContent = text;
    try { el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text })); }
    catch (e) { el.dispatchEvent(new Event('input', { bubbles: true })); }
  }
  return true;
}
"""

BUBBLE_JS = r"""
(key) => {
  const rows = document.querySelectorAll('.message-item.item-myself, .message-item.item-mine');
  for (const row of rows) {
    const t = (row.innerText || '').replace(/\s+/g, '');
    if (t.includes(key)) return true;
  }
  return false;
}
"""

SEND_ENABLED_JS = r"""
() => {
  const b = document.querySelector('button.btn-v2.btn-sure-v2.btn-send, button.btn-send');
  if (!b) return false;
  if (b.classList.contains('disabled')) return false;
  if (b.disabled) return false;
  if ((b.getAttribute('aria-disabled') || '') === 'true') return false;
  return true;
}
"""

CHAT_INPUT_SEL = '#chat-input, .chat-input[contenteditable="true"]'
SEND_BTN_SEL = 'button.btn-v2.btn-sure-v2.btn-send, button.btn-send'
RISK_PATTERNS = [
    r"滑动验证", r"安全验证", r"请完成验证", r"人机验证", r"操作过于频繁", r"操作频繁",
    r"沟通次数已达上限", r"今日沟通.{0,8}上限", r"已达到沟通上限", r"账号.{0,4}异常", r"请先登录", r"登录后查看",
]


def _now() -> float:
    return time.time()


def _today() -> str:
    return time.strftime("%Y-%m-%d")


class Ledger:
    """本地投递账本：按模式分文件保存，最多保留 800 条。"""

    def __init__(self, kind: str, persist: bool = True):
        self.path = DATA_DIR / f"ledger_{kind}.json"
        self.persist = persist
        self.records = []
        if persist:
            try:
                if self.path.exists():
                    data = json.loads(self.path.read_text(encoding="utf-8"))
                    self.records = data.get("records", []) if isinstance(data, dict) else []
            except Exception:
                self.records = []

    def save(self):
        if not self.persist:
            return
        try:
            DATA_DIR.mkdir(parents=True, exist_ok=True)
            self.records = self.records[-800:]
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(json.dumps({"records": self.records}, ensure_ascii=False, indent=1), encoding="utf-8")
            tmp.replace(self.path)
        except Exception:
            pass

    def add(self, rec: dict):
        rec = dict(rec)
        rec.setdefault("date", _today())
        rec.setdefault("at", time.strftime("%Y-%m-%d %H:%M:%S"))
        self.records.append(rec)
        self.save()

    def today_count(self) -> int:
        return sum(1 for r in self.records if r.get("date") == _today() and r.get("status") in ("sent", "manual_sent", "unknown"))

    def already(self, job_id: str) -> bool:
        cutoff = time.time() - 30 * 86400
        for r in reversed(self.records):
            if r.get("id") != job_id:
                continue
            if r.get("status") not in ("sent", "manual_sent", "unknown", "skipped"):
                continue
            try:
                ts = time.mktime(time.strptime(r.get("at", "")[:19], "%Y-%m-%d %H:%M:%S"))
            except Exception:
                ts = time.time()
            if ts >= cutoff:
                return True
        return False


def contains_term(text_lower: str, term: str) -> bool:
    t = str(term or "").strip().lower()
    if not t:
        return False
    if re.fullmatch(r"[a-z0-9+#.\-\s]+", t):
        return re.search(r"(^|[^a-z0-9])" + re.escape(t) + r"([^a-z0-9]|$)", text_lower) is not None
    return t in text_lower


def parse_salary(salary_text: str):
    s = re.sub(r"\s+", "", salary_text or "")
    m = re.search(r"(\d+(?:\.\d+)?)[-–—~至](\d+(?:\.\d+)?)(K|k|千|万|元)", s)
    if not m:
        one = re.search(r"(\d+(?:\.\d+)?)(K|k|千|万|元)", s)
        if not one:
            return None
        lo = hi = float(one.group(1))
        unit = one.group(2)
    else:
        lo, hi, unit = float(m.group(1)), float(m.group(2)), m.group(3)
    mul = 10.0 if unit == "万" else (0.001 if unit == "元" else 1.0)
    return lo * mul, hi * mul


DEGREE_RE = re.compile(r"(初中及以下|初中|中专[\/／]?中技|中专|中技|高中|大专|本科|硕士|博士(?!后)|学历不限)")


def parse_degree_tag(text: str) -> str:
    m = DEGREE_RE.search(text or "")
    if not m:
        return ""
    t = m.group(1)
    if t.startswith("中专") or t == "中技":
        return "中专/中技"
    if t.startswith("初中"):
        return "初中及以下"
    return t


def degree_skip_reason(job: dict, selected: str) -> str:
    selected = (selected or "").strip()
    if not selected or selected == "不限":
        return ""
    tags = " ".join(job.get("tags") or [])
    if not tags:
        tags = (job.get("raw") or "").replace(job.get("title") or "", " ").replace(job.get("company") or "", " ")
    tag = parse_degree_tag(tags)
    if not tag or tag == selected:
        return ""
    return f"岗位要求「{tag}」学历，非所选「{selected}」"


def _norm_space(s: str) -> str:
    return re.sub(r"\s+", "", str(s or ""))


def generate_greeting(profile: dict, highlights: list, title: str, company: str, jd: str, seed: int = 0, default: str = "") -> str:
    basics = (profile or {}).get("basics") or {}
    raw_skills = (profile or {}).get("skills")
    if isinstance(raw_skills, list):
        skills = [str(x).strip() for x in raw_skills if str(x).strip()]
    else:
        skills = [x.strip() for x in re.split(r"[、,，;；/|\n]+", str(raw_skills or "")) if x.strip()]
    text = (str(title or "") + " " + str(jd or "")).lower()
    matched = [s for s in skills if contains_term(text, s)][:3]
    chosen = matched or skills[:3] or ["相关技术"]
    ch = "、".join(chosen)
    hl = ""
    for h in (highlights or []):
        h = str(h).strip().rstrip("，,；;。. ")
        if h:
            hl = h
            break
    if hl and not re.match(r"^(曾|主导|负责|参与|推动|设计|搭建|完成|将|把)", hl):
        hl = "曾" + hl
    years = _norm_space(str(basics.get("years") or "")) or "多年"
    m_years = re.match(r"^(\d+)\s*年", years)
    if m_years:
        years = m_years.group(1) + " 年"
    role = _norm_space(str(basics.get("role") or "")) or "相关岗位"
    t = str(title or basics.get("role") or "目标岗位").strip()
    c = str(company or "").strip() or "贵公司"
    p_left = (" " if re.match(r"^[A-Za-z0-9]", ch) else "") + ch
    p_mid = p_left + (" " if re.search(r"[A-Za-z0-9]$", ch) else "")
    de = " 的 " if re.search(r"[A-Za-z0-9]$", c) else "的"
    t_pad = " " if re.match(r"^[A-Za-z0-9]", t) else ""
    variants = [
        f"您好，关注到{c}{de}{t_pad}{t}岗位。我在{p_mid}方面有实战积累" + (f"，{hl}" if hl else "") + f"。{years}{role}经历，与岗位要求较为契合，期待进一步沟通。",
        f"您好，看到{c}在招{t}。我的经历集中在{p_mid}方向" + (f"，{hl}" if hl else "") + "，相信能较快承接岗位职责。期待有机会和您聊聊，谢谢。",
    ]
    out = variants[seed % len(variants)]
    if len(out) > 160:
        out = variants[1].replace(f"，{hl}" if hl else "", "")
    if len(out) > 170:
        out = out[:168] + "。"
    out = re.sub(r"\s*\n\s*", " ", out).strip()
    return out or default or f"您好，我希望应聘{c}的{t}岗位，期待进一步沟通。"


class EngineRunner:
    def __init__(self):
        self.lock = threading.RLock()
        self.thread = None
        self.active_page = None
        self._init_state("idle")

    # ---------------- 状态 ----------------
    def _init_state(self, state: str):
        self.run_id = None
        self.state = state
        self.logs = []
        self.stats = {"scanned": 0, "sent": 0, "skipped": 0, "failed": 0}
        self.current = None
        self.message = ""
        self.can_resume = False
        self.resume_label = "已处理，继续"
        self.paused_type = ""
        self.mode = "boss"
        self.started_at = None
        self.finished_at = None
        self._stop = threading.Event()
        self._resume = threading.Event()
        self._resume_action = None
        self._resume_lock = threading.Lock()

    def log(self, msg: str, level: str = "info"):
        entry = {"t": time.strftime("%H:%M:%S"), "level": level, "msg": str(msg)}
        with self.lock:
            self.logs.append(entry)
            if len(self.logs) > 500:
                self.logs = self.logs[-500:]
        try:
            print(f"[zhida:{level}] {msg}", flush=True)
        except Exception:
            pass

    def status(self) -> dict:
        with self.lock:
            return {
                "ok": True, "runId": self.run_id, "state": self.state, "stats": dict(self.stats),
                "logs": list(self.logs), "current": self.current, "message": self.message,
                "canResume": self.can_resume, "resumeLabel": self.resume_label,
                "pausedType": self.paused_type, "mode": self.mode,
                "startedAt": self.started_at, "finishedAt": self.finished_at, "engineVersion": VERSION,
            }

    def start(self, payload: dict) -> str:
        with self.lock:
            if self.thread and self.thread.is_alive():
                raise RuntimeError("已有任务正在运行，请先停止或等待完成")
            self._init_state("starting")
            self.run_id = time.strftime("%Y%m%d-%H%M%S") + "-" + "".join(random.choice("abcdef0123456789") for _ in range(4))
            self.mode = "demo" if payload.get("mode") == "demo" else "boss"
            self.started_at = _now()
            self.thread = threading.Thread(target=self._run, args=(payload,), daemon=True)
            self.thread.start()
            return self.run_id

    def stop(self) -> bool:
        self._stop.set()
        with self._resume_lock:
            self._resume_action = "stop"
            self._resume.set()
        with self.lock:
            if self.state in ACTIVE_STATES:
                self.message = "正在停止…"
        return True

    def resume(self, action: str = "continue") -> bool:
        with self.lock:
            if self.state != "paused":
                return False
            with self._resume_lock:
                self._resume_action = action or "continue"
                self._resume.set()
            self.can_resume = False
            self.state = "running"
            self.message = "已收到继续指令"
        return True

    def _pause(self, msg: str, ptype: str, can_resume: bool = True, label: str = "已处理，继续"):
        with self.lock:
            self.state = "paused"
            self.paused_type = ptype
            self.message = msg
            self.can_resume = can_resume
            self.resume_label = label
        with self._resume_lock:
            self._resume_action = None
        self._resume.clear()
        self.log(msg, "warn")
        while True:
            if self._stop.is_set():
                return None
            if self._resume.wait(0.3):
                if self._stop.is_set():
                    return None
                with self._resume_lock:
                    act = self._resume_action
                with self.lock:
                    self.state = "running"
                    self.can_resume = False
                    self.message = ""
                return act or "continue"

    def _sleep(self, seconds: float) -> bool:
        end = _now() + max(0.0, seconds)
        while _now() < end:
            if self._stop.is_set():
                return False
            time.sleep(min(0.2, max(0.0, end - _now())))
        return not self._stop.is_set()

    # ---------------- 主流程 ----------------
    def _run(self, payload: dict):
        try:
            self.log("任务启动：模式=" + ("离线演练（本机模拟页面）" if self.mode == "demo" else "真实投递（BOSS 直聘）"))
            from playwright.sync_api import sync_playwright
            with sync_playwright() as pw:
                self._playwright_run(pw, payload)
            with self.lock:
                if self.state != "error":
                    self.state = "stopped" if self._stop.is_set() else "done"
                if not self.message:
                    self.message = "任务已停止。" if self.state == "stopped" else (
                        f"本轮完成：发送 {self.stats['sent']} 份，跳过 {self.stats['skipped']} 份，失败 {self.stats['failed']} 份。"
                    )
        except Exception as e:  # noqa: BLE001
            tb = traceback.format_exc()
            with self.lock:
                self.state = "error"
                self.message = f"引擎异常：{e}"
                self.can_resume = False
                self.logs.append({"t": time.strftime("%H:%M:%S"), "level": "err", "msg": self.message})
            try:
                print(tb, flush=True)
            except Exception:
                pass
        finally:
            with self.lock:
                self.finished_at = _now()

    def _launch(self, pw, profile_dir: Path, headless: bool):
        profile_dir.mkdir(parents=True, exist_ok=True)
        kwargs = dict(
            user_data_dir=str(profile_dir),
            headless=headless,
            viewport=None if not headless else {"width": 1440, "height": 920},
            locale="zh-CN",
            args=["--start-maximized", "--disable-notifications"] if not headless else ["--disable-notifications"],
        )
        if not headless:
            for channel in ("chrome", "msedge"):
                try:
                    return pw.chromium.launch_persistent_context(channel=channel, **kwargs)
                except Exception:
                    continue
            self.log("未检测到可用的系统 Chrome / Edge，改用 Playwright 内置 Chromium 启动。")
        return pw.chromium.launch_persistent_context(**kwargs)

    def _risk_reason(self, page, where: str) -> str:
        try:
            url = page.url or ""
        except Exception:
            url = ""
        if "/security-check" in url:
            return "安全验证"
        try:
            if where == "chat":
                txt = page.evaluate(
                    """() => {
                        const ds = document.querySelectorAll('.dialog-wrap, [role="dialog"], .dialog-container');
                        let t = '';
                        ds.forEach((d) => { if (d.offsetParent !== null) t += ' ' + ((d.innerText || '')); });
                        const hasInput = !!document.querySelector('#chat-input, .chat-input[contenteditable="true"]');
                        if (!hasInput) t += ' ' + (((document.body && document.body.innerText) || '').slice(0, 900));
                        return t;
                    }"""
                )
            else:
                txt = page.evaluate("() => ((document.title || '') + ' ' + (((document.body && document.body.innerText) || '').slice(0, 1800)))")
        except Exception:
            return ""
        for pat in RISK_PATTERNS:
            m = re.search(pat, txt or "")
            if m:
                return m.group(0)
        return ""

    def _cards(self, page) -> list:
        try:
            return page.evaluate(CARD_JS) or []
        except Exception:
            return []

    def _handle_risk_pause(self, page, where: str, max_tries: int = 3) -> bool:
        """在当前页面检测风控，必要时暂停；返回 False 表示应停止任务。"""
        for _ in range(max_tries):
            risk = self._risk_reason(page, where)
            if not risk:
                return True
            act = self._pause(
                f"检测到平台提示「{risk}」。脚本不会绕过验证，请在弹出的浏览器中手动处理后，再点击“已处理，继续”。",
                "captcha", can_resume=True, label="已处理，继续",
            )
            if act is None:
                return False
            page.wait_for_timeout(1200)
        risk = self._risk_reason(page, where)
        if risk:
            self.log(f"页面仍处于「{risk}」状态，停止继续操作。", "err")
            return False
        return True

    def _playwright_run(self, pw, payload: dict):
        mode = self.mode
        demo = mode == "demo"
        profile = payload.get("profile") or {}
        basics = profile.get("basics") or {}
        filters = payload.get("filters") or {}
        limits = payload.get("limits") or {}
        highlights = payload.get("highlights") or []
        default_greeting = payload.get("greetingDefault") or ""
        keywords = [k for k in (payload.get("keywords") or []) if str(k).strip()] or [str(basics.get("role") or "后端开发")]
        if self.mode == "demo":
            keywords = keywords[:3]
        daily_cap = max(1, min(150, int(limits.get("dailyCap") or 30)))
        min_delay = max(8.0, float(limits.get("minDelay") or 12))
        max_delay = max(min_delay + 1.0, float(limits.get("maxDelay") or 28))
        if demo:
            min_delay, max_delay = 1.2, 2.2
        inc_titles = [str(x) for x in (filters.get("includeTitles") or []) if str(x).strip()]
        exc_titles = [str(x) for x in (filters.get("excludeTitles") or []) if str(x).strip()]
        exc_companies = [str(x) for x in (filters.get("excludeCompanies") or []) if str(x).strip()]
        exc_jd = [str(x) for x in (filters.get("excludeJd") or []) if str(x).strip()]
        min_salary = float(filters.get("salaryMin") or 0)
        max_salary = float(filters.get("salaryMax") or 0)
        sel_degree = str(filters.get("degree") or "").strip()
        city = str(payload.get("city") or "")

        local_base = str(payload.get("localBase") or "http://127.0.0.1:8765").rstrip("/")
        data_dir = DATA_DIR
        data_dir.mkdir(exist_ok=True)
        headless = bool(demo and os.environ.get("ZHIDA_HEADLESS") == "1")
        profile_dir = data_dir / ("profile_demo" if demo else "profile_boss")

        ledger = Ledger("demo" if demo else "boss", persist=not demo)
        run_cap = min(daily_cap, 5) if demo else daily_cap
        stats = self.stats
        seen_in_run = set()
        cap_reached = False

        self.log("正在启动浏览器（首次启动较慢）…")
        ctx = self._launch(pw, profile_dir, headless)
        try:
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            self.active_page = page
            page.set_default_timeout(12000)

            for kw in keywords:
                if self._stop.is_set():
                    break
                self.current = {"index": 0, "total": 0, "title": f"搜索：{kw}", "company": ""}
                if demo:
                    url = f"{local_base}/mock/jobs?query={urllib.parse.quote(str(kw))}&city={city}"
                else:
                    url = f"https://www.zhipin.com/web/geek/jobs?query={urllib.parse.quote(str(kw))}&city={city}"
                self.log(f"打开搜索页：{kw}")
                try:
                    page.goto(url, wait_until="domcontentloaded", timeout=45000)
                except Exception as e:  # noqa: BLE001
                    self.log(f"打开搜索页失败：{e}", "err")
                    continue
                page.wait_for_timeout(1200 if demo else 2800)
                cards = self._cards(page)
                if not cards and not demo:
                    act = self._pause(
                        "没有读取到职位列表。请在弹出的浏览器窗口中完成登录（扫码或手机号），确认已进入搜索结果页且卡片可见，然后点击“已登录，继续”。",
                        "login", can_resume=True, label="已登录，继续",
                    )
                    if act is None:
                        break
                    for _ in range(12):
                        page.wait_for_timeout(1500)
                        cards = self._cards(page)
                        if cards:
                            break
                if not cards:
                    self.log("未找到职位卡片：可能是未登录、无搜索结果或页面结构已变化。", "err")
                    continue
                stats["scanned"] += len(cards)

                queue, skipped = [], []
                for job in cards:
                    why = self._card_skip_reason(job, ledger, seen_in_run, inc_titles, exc_titles, exc_companies, min_salary, max_salary, sel_degree)
                    if why:
                        skipped.append((job, why))
                    else:
                        queue.append(job)
                sent_this_run = 0
                remaining = run_cap if demo else max(0, daily_cap - ledger.today_count())
                queue = queue[:remaining]
                stats["skipped"] += len(skipped)
                self.log(f"扫描到 {len(cards)} 个岗位：符合条件 {len(queue)} 个，跳过 {len(skipped)} 个，本次上限 {remaining} 份。", "info")
                for job, why in skipped[:4]:
                    self.log(f"  跳过「{job.get('title', '')}」：{why}")
                if len(skipped) > 4:
                    self.log(f"  …… 其余 {len(skipped) - 4} 个跳过项见本地账本")

                for idx, job in enumerate(queue):
                    if self._stop.is_set():
                        break
                    if demo:
                        if stats["sent"] >= run_cap:
                            cap_reached = True
                            break
                    elif ledger.today_count() >= daily_cap:
                        cap_reached = True
                        break
                    self.current = {"index": idx + 1, "total": len(queue), "title": job.get("title", ""), "company": job.get("company", "")}
                    self.log(f"[{idx + 1}/{len(queue)}] {job.get('title', '')} · {job.get('company', '')} · {job.get('salary', '')}")
                    page = self.active_page
                    outcome = self._process_job(
                        page, job, ledger, profile, highlights, default_greeting,
                        inc_titles, exc_titles, exc_companies, exc_jd, demo, run_cap, daily_cap,
                    )
                    page = self.active_page
                    if outcome == "sent":
                        stats["sent"] += 1
                        if idx < len(queue) - 1 and not self._stop.is_set():
                            wait = random.uniform(min_delay, max_delay)
                            self.log(f"随机等待 {wait:.1f} 秒后继续（模拟真人节奏）…")
                            if not self._sleep(wait):
                                break
                    elif outcome == "skipped":
                        stats["skipped"] += 1
                        if not self._sleep(0.5 if demo else random.uniform(1.5, 3.0)):
                            break
                    elif outcome == "failed":
                        stats["failed"] += 1
                        if not self._sleep(0.8 if demo else 2.0):
                            break
                    elif outcome == "cap":
                        cap_reached = True
                        break
                    elif outcome == "stopped":
                        break
                if self._stop.is_set():
                    break
        finally:
            try:
                ctx.close()
            except Exception:
                pass

        self.current = None
        if self._stop.is_set():
            self.message = "已按你的要求停止，未完成的岗位已保留在本地账本中（未计入已发送）。"
            self.log("任务已停止。", "warn")
        elif cap_reached:
            self.message = f"已达每日上限（{run_cap if demo else daily_cap} 份），任务自动结束。"
            self.log(self.message, "info")
        else:
            self.message = f"本轮完成：发送 {stats['sent']} 份，跳过 {stats['skipped']} 份，失败 {stats['failed']} 份。"
            self.log(self.message, "ok" if stats["sent"] else "info")

    def _card_skip_reason(self, job: dict, ledger: Ledger, seen: set, inc_titles, exc_titles, exc_companies, min_salary, max_salary=0, sel_degree="") -> str:
        jid = job.get("id") or ""
        if jid in seen:
            return "本轮已有相同岗位"
        seen.add(jid)
        if ledger.already(jid):
            return "30 天内已投递 / 已跳过"
        raw = job.get("raw") or ""
        if "继续沟通" in raw or "已沟通" in raw:
            return "已沟通过"
        title = job.get("title") or ""
        company = job.get("company") or ""
        if inc_titles and not any(w.lower() in title.lower() for w in inc_titles):
            return "职位名不含目标词"
        if any(w.lower() in title.lower() for w in exc_titles):
            return "职位名命中排除词"
        if any(w.lower() in company.lower() for w in exc_companies):
            return "公司命中排除词"
        sal = parse_salary(job.get("salary") or "")
        if min_salary > 0 and sal and sal[1] < min_salary:
            return f"薪资 {job.get('salary', '')} 低于下限 {min_salary:g}K"
        if max_salary > 0 and sal and sal[0] > max_salary:
            return f"薪资 {job.get('salary', '')} 高于上限 {max_salary:g}K"
        dwhy = degree_skip_reason(job, sel_degree)
        if dwhy:
            return dwhy
        return ""

    def _process_job(self, page, job, ledger, profile, highlights, default_greeting,
                     inc_titles, exc_titles, exc_companies, exc_jd, demo, run_cap, daily_cap) -> str:
        jid = job.get("id") or ""
        title = job.get("title") or "目标岗位"
        company = job.get("company") or ""
        try:
            page.goto(job["url"], wait_until="domcontentloaded", timeout=45000)
        except Exception as e:  # noqa: BLE001
            self.log(f"打开岗位详情失败：{e}", "err")
            ledger.add({"id": jid, "title": title, "company": company, "url": job.get("url"), "status": "failed", "reason": "详情页打开失败"})
            return "failed"
        page.wait_for_timeout(450 if demo else 1700)
        if not self._handle_risk_pause(page, "detail"):
            return "stopped"
        try:
            data = page.evaluate(READ_JOB_JS)
        except Exception as e:  # noqa: BLE001
            self.log(f"读取岗位内容失败：{e}", "err")
            data = {}
        d_title = (data.get("title") or "").strip() or title
        d_company = (data.get("company") or "").strip() or company
        jd = (data.get("jd") or "").strip()
        body_text = data.get("bodyText") or ""

        if re.search(r"Oops|职位不存在|已下线|职位已下线", body_text) and not data.get("hasStart"):
            self.log(f"跳过「{d_title}」：岗位已下线或页面不存在")
            ledger.add({"id": jid, "title": d_title, "company": d_company, "url": job.get("url"), "status": "skipped", "reason": "岗位已下线"})
            return "skipped"
        if data.get("hasContinue") and not data.get("hasStart"):
            self.log(f"跳过「{d_title}」：已沟通过（继续沟通）")
            ledger.add({"id": jid, "title": d_title, "company": d_company, "url": job.get("url"), "status": "skipped", "reason": "已沟通过"})
            return "skipped"
        if not jd:
            self.log(f"跳过「{d_title}」：未读取到岗位描述，无法做关键词过滤", "warn")
            ledger.add({"id": jid, "title": d_title, "company": d_company, "url": job.get("url"), "status": "skipped", "reason": "未读取到 JD"})
            return "skipped"
        if inc_titles and not any(w.lower() in d_title.lower() for w in inc_titles):
            self.log(f"跳过「{d_title}」：职位名不含目标词")
            ledger.add({"id": jid, "title": d_title, "company": d_company, "url": job.get("url"), "status": "skipped", "reason": "职位名不含目标词"})
            return "skipped"
        if any(w.lower() in d_title.lower() for w in exc_titles):
            self.log(f"跳过「{d_title}」：职位名命中排除词")
            ledger.add({"id": jid, "title": d_title, "company": d_company, "url": job.get("url"), "status": "skipped", "reason": "职位名命中排除词"})
            return "skipped"
        if any(w.lower() in d_company.lower() for w in exc_companies):
            self.log(f"跳过「{d_title}」：公司「{d_company}」命中排除词")
            ledger.add({"id": jid, "title": d_title, "company": d_company, "url": job.get("url"), "status": "skipped", "reason": "公司命中排除词"})
            return "skipped"
        hit = next((w for w in exc_jd if w.lower() in (jd + " " + d_title).lower()), None)
        if hit:
            self.log(f"跳过「{d_title}」：JD 命中排除词「{hit}」")
            ledger.add({"id": jid, "title": d_title, "company": d_company, "url": job.get("url"), "status": "skipped", "reason": f"JD 命中排除词：{hit}"})
            return "skipped"
        if not data.get("hasStart"):
            self.log(f"跳过「{d_title}」：未找到「立即沟通」按钮（页面可能改版或岗位状态异常）", "warn")
            ledger.add({"id": jid, "title": d_title, "company": d_company, "url": job.get("url"), "status": "skipped", "reason": "未找到立即沟通按钮"})
            return "skipped"
        seed = (sum(ord(c) for c in (jid + title)) + int(_today().replace("-", ""))) % 9973
        greeting = generate_greeting(profile, highlights, d_title, d_company, jd, seed, default_greeting)
        self.log(f"生成招呼语（{len(greeting)} 字）：{greeting}")

        # 点击「立即沟通」——真实鼠标事件；兼容整页跳转与偶尔的新标签页
        before_pages = list(getattr(page.context, "pages", []))
        try:
            page.locator(".btn-startchat").first.click(timeout=6000)
        except Exception as e:  # noqa: BLE001
            self.log(f"点击「立即沟通」失败：{e}", "err")
            ledger.add({"id": jid, "title": d_title, "company": d_company, "url": job.get("url"), "status": "failed", "reason": "点击立即沟通失败"})
            return "failed"
        try:
            page.wait_for_url(re.compile(r"/(?:web/geek/chat|mock/chat)"), timeout=15000)
        except Exception:
            after_pages = list(getattr(page.context, "pages", []))
            if len(after_pages) > len(before_pages):
                page = after_pages[-1]
                self.active_page = page
                try:
                    page.wait_for_load_state("domcontentloaded", timeout=12000)
                except Exception:
                    pass
            else:
                risk = self._risk_reason(page, "detail")
                if risk:
                    self._pause(f"点击后出现「{risk}」，请在浏览器中手动处理后点击继续。", "captcha", True, "已处理，继续")
                    return "failed"
                self.log("点击「立即沟通」后未跳转到聊天页，可能页面改版或操作被拦截。", "err")
                ledger.add({"id": jid, "title": d_title, "company": d_company, "url": job.get("url"), "status": "failed", "reason": "未跳转到聊天页"})
                return "failed"
        self.log("已进入聊天页，等待输入框…")
        try:
            page.locator(CHAT_INPUT_SEL).first.wait_for(state="visible", timeout=14000)
        except Exception:
            risk = self._risk_reason(page, "chat")
            if risk:
                self._pause(f"聊天页出现「{risk}」，请在浏览器中手动处理后点击继续。", "captcha", True, "已处理，继续")
            else:
                self.log("聊天页未出现输入框（可能未真正建立会话或页面改版）。", "err")
            ledger.add({"id": jid, "title": d_title, "company": d_company, "url": page.url, "status": "failed", "reason": "未找到聊天输入框"})
            return "failed"
        page.wait_for_timeout(500 if demo else 900)
        if not self._handle_risk_pause(page, "chat"):
            return "stopped"

        # 填入招呼语：真实键盘输入，触发输入框 input 事件
        inp = page.locator(CHAT_INPUT_SEL).first
        try:
            inp.click()
            page.keyboard.press("Control+A")
            page.wait_for_timeout(120)
            page.keyboard.insert_text(greeting)
            page.wait_for_timeout(450)
        except Exception as e:  # noqa: BLE001
            self.log(f"输入招呼语时出错：{e}", "err")
        key = _norm_space(greeting)[:10]
        filled = False
        try:
            filled = bool(page.evaluate(FILL_CHECK_JS, key))
        except Exception:
            filled = False
        if not filled:
            self.log("键盘输入未生效，尝试用兼容方式写入输入框…", "warn")
            try:
                page.evaluate(FALLBACK_FILL_JS, greeting)
                page.wait_for_timeout(450)
                filled = bool(page.evaluate(FILL_CHECK_JS, key))
            except Exception as e:  # noqa: BLE001
                self.log(f"兼容写入失败：{e}", "warn")
        if not filled:
            self.log("无法把招呼语写入输入框，停止该岗位（未发送）。", "err")
            ledger.add({"id": jid, "title": d_title, "company": d_company, "url": page.url, "status": "failed", "reason": "输入框写入失败"})
            return "failed"

        # 等发送按钮解锁，再用可信点击发送
        enabled = False
        try:
            page.wait_for_function(SEND_ENABLED_JS, timeout=6000)
            enabled = True
        except Exception:
            enabled = False
        try:
            if enabled:
                page.locator(SEND_BTN_SEL).first.click(timeout=5000)
            else:
                self.log("发送按钮在 6 秒内未解锁，改用回车键发送。", "warn")
                inp.click()
                page.keyboard.press("Enter")
        except Exception as e:  # noqa: BLE001
            self.log(f"点击发送失败：{e}，尝试回车键。", "warn")
            try:
                inp.click()
                page.keyboard.press("Enter")
            except Exception as e2:  # noqa: BLE001
                self.log(f"回车发送也失败：{e2}", "err")

        # 核验：必须出现稳定的本人消息气泡（等待 1.4 秒后仍存在，避免把乐观渲染当成送达）
        seen = False
        deadline = _now() + 9
        while _now() < deadline:
            if self._stop.is_set():
                return "stopped"
            try:
                if page.evaluate(BUBBLE_JS, key):
                    seen = True
                    break
            except Exception:
                pass
            page.wait_for_timeout(300)
        stable = False
        if seen:
            page.wait_for_timeout(1400)
            try:
                stable = bool(page.evaluate(BUBBLE_JS, key))
            except Exception:
                stable = False
        if stable:
            ledger.add({"id": jid, "title": d_title, "company": d_company, "salary": job.get("salary"), "url": page.url, "status": "sent", "greeting": greeting})
            self.log(f"发送成功并已核验气泡「{d_title} · {d_company}」", "ok")
            return "sent"

        # 发送结果不确定：停下询问，绝不自动重发
        self.log("发送后未检测到稳定的本人气泡，可能被平台丢弃或仍在发送中。", "warn")
        ledger.add({"id": jid, "title": d_title, "company": d_company, "salary": job.get("salary"), "url": page.url, "status": "unknown", "greeting": greeting})
        act = self._pause(
            "发送结果未确认：没有检测到稳定的本人消息气泡。请在浏览器里核对——若消息已发出，点「已确认发送，继续」；若没有发出，点「停止」，不要重复发送。",
            "review", can_resume=True, label="已确认发送，继续",
        )
        if act is None:
            return "stopped"
        self.log("你已人工确认消息发出，本岗按已发送记录。", "warn")
        return "sent"
