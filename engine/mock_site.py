# -*- coding: utf-8 -*-
"""离线演练用的模拟 BOSS 页面。

页面结构与 2026-10 公开实测笔记保持一致：职位卡片、详情页、整页跳转的聊天页、
contenteditable 输入框、空内容时带 disabled 类的发送按钮，并且只接受“可信事件”发送
（非可信 click 会被 0.9 秒后撤回，用来提醒“纯脚本自动点击发送”并不可靠）。
"""
import json
from html import escape

MOCK_JOBS = [
    {
        "id": "J001", "title": "新能源汽车门店产品专家", "company": "星途汽车直营中心", "salary": "15-25K",
        "city": "上海", "degree": "大专", "kw": ["新能源汽车销售"], "contacted": False,
        "jd": "岗位职责：\n1. 负责新势力直营门店到店客户接待、产品讲解与试驾邀约；\n2. 跟进意向客户促成订单转化并维护车主社群。\n任职要求：\n1. 大专及以上学历，形象气质良好、沟通表达清晰；\n2. 热爱汽车行业，有无销售经验均可（带薪培训，无责底薪7000+）。"
    },
    {
        "id": "J002", "title": "企业SaaS销售顾问", "company": "明道云科", "salary": "12-20K",
        "city": "北京", "degree": "本科", "kw": ["SaaS销售"], "contacted": False,
        "jd": "岗位职责：\n1. 面向中小企业负责人推介 CRM 客户管理软件与协同办公 SaaS 方案；\n2. 通过电话+线上演示+拜访完成需求挖掘、方案报价与签约回款。\n任职要求：\n1. 本科及以上学历，学习能力强、目标感强；\n2. 公司提供市场线索与客户资源池，非纯陌生电销。"
    },
    {
        "id": "J003", "title": "云计算渠道销售经理", "company": "青云生态伙伴", "salary": "18-32K",
        "city": "深圳", "degree": "本科", "kw": ["云计算销售"], "contacted": False,
        "jd": "岗位职责：\n1. 拓展区域云生态代理商与系统集成商伙伴，联合拓展企业上云客户；\n2. 完成云资源与云安全服务季度销售业绩指标。\n任职要求：\n1. 熟悉企业客户销售流程，有IT渠道经验优先；\n2. 具备商务谈判能力，本科及以上。"
    },
    {
        "id": "J004", "title": "新能源汽车交付顾问", "company": "远途汽车交付中心", "salary": "18-26K",
        "city": "上海", "degree": "本科", "kw": ["新能源汽车销售"], "contacted": False,
        "jd": "岗位职责：负责新能源车主交付仪式、车辆功能讲解与上牌资料对接。\n任职要求：服务意识强，本科及以上，底薪加交付绩效。"
    },
    {
        "id": "J005", "title": "SaaS大客户销售经理", "company": "企服云科技", "salary": "22-35K",
        "city": "上海", "degree": "大专", "kw": ["SaaS销售"], "contacted": False,
        "jd": "岗位职责：负责中大型企业 HR SaaS 系统销售，组织产品演示与招投标商务谈判。\n任职要求：大专及以上，2年以上To B软件销售经验，能独立撰写方案。"
    },
    {
        "id": "J006", "title": "电话销售代表", "company": "某外呼科技公司", "salary": "5-9K",
        "city": "上海", "degree": "学历不限", "kw": ["新能源汽车销售", "SaaS销售"], "contacted": False,
        "jd": "岗位职责：纯电话外呼拨打客户名单推销会员服务，按通话时长与成单计提。\n任职要求：学历不限，普通话流利。"
    },
    {
        "id": "J007", "title": "保险顾问", "company": "某寿险营销服务部", "salary": "8-15K",
        "city": "深圳", "degree": "大专", "kw": ["SaaS销售"], "contacted": False,
        "jd": "岗位职责：销售家庭重疾与人寿保障计划，通过客户转介绍与保险沙龙获客。\n任职要求：认可保险行业，时间弹性。"
    },
    {
        "id": "J008", "title": "置业顾问", "company": "安家房产经纪", "salary": "8-14K",
        "city": "上海", "degree": "学历不限", "kw": ["云计算销售"], "contacted": False,
        "jd": "岗位职责：负责二手房房源开发、带客户看房与斡旋签约。\n任职要求：抗压能力强，熟悉周边小区优先。"
    },
    {
        "id": "J009", "title": "金融贷款专员", "company": "融易商务咨询", "salary": "12-25K",
        "city": "深圳", "degree": "大专", "kw": ["SaaS销售"], "contacted": False,
        "jd": "岗位职责：协助中小企业主对接银行贷款渠道，按放款金额抽取佣金。\n任职要求：有金融渠道资源者优先。"
    },
    {
        "id": "J010", "title": "展会地推助理", "company": "会务执行服务社", "salary": "2-2.8K",
        "city": "广州", "degree": "学历不限", "kw": ["新能源汽车销售"], "contacted": False,
        "jd": "岗位职责：在展会入口派发汽车宣传折页并引导扫码登记。\n任职要求：吃苦耐劳，服从现场安排。"
    },
    {
        "id": "J011", "title": "大区云业务销售总监", "company": "某央企云分公司", "salary": "65-95K",
        "city": "北京", "degree": "硕士", "kw": ["云计算销售"], "contacted": False,
        "jd": "岗位职责：统筹省级政务云与央企大客户整体签约。\n任职要求：硕士及以上学历，12年以上行业客户高层资源。"
    },
    {
        "id": "J012", "title": "AI应用方案销售", "company": "智言科技", "salary": "15-26K",
        "city": "杭州", "degree": "本科", "kw": ["AI应用销售"], "contacted": False,
        "jd": "岗位职责：向零售与电商企业推介 AI 智能客服与营销文案生成工具，完成演示与签约。\n任职要求：对 AI 应用感兴趣，表达清晰，有无技术背景均可。"
    },
    {
        "id": "J013", "title": "跨境物流销售代表", "company": "跨海通国际物流", "salary": "10-20K",
        "city": "深圳", "degree": "大专", "kw": ["跨境物流销售"], "contacted": False,
        "jd": "岗位职责：开发亚马逊与TikTok跨境电商卖家，提供FBA头程海运与海外仓尾程方案。\n任职要求：大专及以上，有外贸或物流客户资源优先。"
    },
    {
        "id": "J014", "title": "医疗器械渠道销售代表", "company": "康瑞医疗设备", "salary": "12-20K",
        "city": "上海", "degree": "本科", "kw": ["医疗器械销售"], "contacted": False,
        "jd": "岗位职责：负责监护与超声设备经销商渠道维护、医院临床科室产品推介。\n任职要求：本科及以上，能接受区域出差，公司提供产品培训。"
    },
    {
        "id": "J015", "title": "宠物食品渠道销售", "company": "萌宠星球品牌方", "salary": "9-15K",
        "city": "广州", "degree": "大专", "kw": ["宠物用品销售"], "contacted": False,
        "jd": "岗位职责：拓展宠物门店与区域经销商，维护陈列与月度进货计划。\n任职要求：喜欢小动物，沟通能力强，大专及以上学历。"
    },
    {
        "id": "J016", "title": "餐饮门店店长", "company": "老巷餐饮", "salary": "8-12K",
        "city": "广州", "degree": "高中", "kw": ["餐饮管理"], "contacted": False,
        "jd": "岗位职责：负责连锁餐饮门店日常运营、排班与成本控制。\n任职要求：有餐饮服务管理经验者优先。"
    },
    {
        "id": "J017", "title": "企业SaaS销售顾问（外包）", "company": "恒川人力资源外包", "salary": "10-18K",
        "city": "上海", "degree": "大专", "kw": ["SaaS销售"], "contacted": False,
        "jd": "岗位职责：外包驻场客户现场做软件推广与实施协助。\n任职要求：能接受外包驻场，单休。"
    },
]

MOCK_CITY_NAMES = {
    "101020100": "上海", "101010100": "北京", "101280600": "深圳", "101040100": "重庆", "101280100": "广州",
    "101190400": "苏州", "101270100": "成都", "101210100": "杭州", "101200100": "武汉", "101190100": "南京",
    "101280800": "佛山", "101281600": "东莞", "101280700": "珠海", "101281700": "中山", "101280300": "惠州",
    "101281100": "江门", "101280900": "肇庆",
}

MOCK_STYLE = """
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#222;background:#f6f7f8}
a{text-decoration:none;color:inherit}
.top{height:52px;background:#fff;border-bottom:1px solid #e8e8e8;display:flex;align-items:center;padding:0 28px;font-weight:700;color:#00bebd;gap:10px}
.top span{font-size:12px;color:#999;font-weight:400;margin-left:8px}
.demo-tip{background:#fff7e6;border-bottom:1px solid #ffe2b0;color:#8a5a12;font-size:12px;padding:7px 28px}
.wrap{display:flex;gap:18px;padding:18px 28px;max-width:1180px;margin:0 auto;align-items:flex-start}
.list{width:430px;flex:none;display:flex;flex-direction:column;gap:10px}
.job-card-wrapper{background:#fff;border:1px solid #e8e8e8;border-radius:10px;padding:14px 16px;transition:box-shadow .15s}
.job-card-wrapper:hover{box-shadow:0 6px 18px rgba(0,0,0,.06)}
.job-card-box{display:flex;flex-direction:column;gap:6px}
.job-card-box .row1{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.job-name{font-size:16px;font-weight:600;color:#222}
.job-salary{color:#fe574a;font-size:14px;font-weight:600;white-space:nowrap}
.company-name{font-size:13px;color:#555}
.job-area{font-size:12px;color:#999}
.btn-startchat,.btn-continue-chat{display:inline-block;margin-top:8px;padding:8px 18px;border-radius:8px;font-size:13px;font-weight:600;cursor:pointer;border:none}
.btn-startchat{background:#00bebd;color:#fff}
.btn-continue-chat{background:#f2f2f2;color:#666}
.detail{flex:1;background:#fff;border:1px solid #e8e8e8;border-radius:10px;padding:24px 26px;min-width:0}
.job-banner .name h1{font-size:22px;margin:0 0 8px}
.job-banner .salary{color:#fe574a;font-size:18px;font-weight:700}
.job-banner .meta{color:#888;font-size:12.5px;margin-top:8px}
.job-detail-section{margin-top:20px;border-top:1px solid #f0f0f0;padding-top:16px}
.job-sec-text{white-space:pre-wrap;line-height:1.9;font-size:13.5px;color:#444}
.sider-company{margin-top:22px;border-top:1px solid #f0f0f0;padding-top:14px;font-size:13px;color:#666}
.op-btn-chat{margin-top:18px}
.chat-layout{display:flex;height:calc(100vh - 52px - 31px);background:#fff}
.chat-side{width:290px;border-right:1px solid #eee;padding:16px;background:#fafafa}
.chat-side h3{font-size:13px;color:#999;margin:0 0 12px;font-weight:500}
.friend-item{padding:10px 12px;border-radius:8px;background:#fff;border:1px solid #eee;margin-bottom:8px;font-size:13px}
.friend-item b{display:block}.friend-item small{color:#999}
.chat-conversation{flex:1;display:flex;flex-direction:column;min-width:0}
.top-info-content{padding:16px 22px;border-bottom:1px solid #eee;font-weight:600;font-size:15px}
.message-list{flex:1;overflow-y:auto;padding:20px 22px;display:flex;flex-direction:column;gap:12px;background:#fafafa}
.message-item{display:flex}
.message-item.item-myself{justify-content:flex-end}
.message-content{max-width:70%;background:#fff;border:1px solid #e8e8e8;border-radius:12px;padding:10px 14px;font-size:13.5px;line-height:1.7;white-space:pre-wrap}
.message-item.item-myself .message-content{background:#e9faf8;border-color:#c8efec}
.message-status{font-size:11px;color:#aaa;margin-left:6px;align-self:flex-end}
.composer{border-top:1px solid #eee;padding:12px 16px;display:flex;gap:10px;align-items:flex-end;background:#fff}
.chat-input{flex:1;min-height:46px;max-height:140px;overflow-y:auto;border:1px solid #e2e2e2;border-radius:10px;padding:11px 13px;font-size:13.5px;line-height:1.6;outline:none;white-space:pre-wrap}
.chat-input:focus{border-color:#00bebd}
.btn-send{border:none;border-radius:9px;background:#00bebd;color:#fff;font-size:13.5px;font-weight:600;padding:11px 22px;cursor:pointer}
.btn-send.disabled{background:#d5d5d5;cursor:not-allowed}
.toast{position:fixed;left:50%;top:70px;transform:translateX(-50%);background:#333;color:#fff;padding:8px 16px;border-radius:999px;font-size:12.5px;opacity:0;transition:opacity .2s;pointer-events:none;z-index:9}
.toast.show{opacity:1}
"""


def _page(title, body, script=""):
    return f"""<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{escape(title)}</title><style>{MOCK_STYLE}</style></head>
<body><div class="top">BOSS直聘 <span>离线模拟环境 · 非真实网站</span></div><div class="demo-tip">这是本机生成的模拟页面，用于验证投递引擎流程；页面只接受可信的鼠标 / 键盘事件，非可信 click 会被撤回。</div>{body}{('<script>' + script + '</script>') if script else ''}</body></html>"""


def render_jobs(query="", city=""):
    matched = [j for j in MOCK_JOBS if not query or query in j.get("kw", []) or query.lower() in j["title"].lower()]
    if not matched:
        matched = MOCK_JOBS
    city_label = MOCK_CITY_NAMES.get(city) or city or "上海"
    cards = []
    for j in matched:
        deg = j.get("degree", "本科")
        cards.append(
            f'<div class="job-card-wrapper" data-job-id="{j["id"]}"><div class="job-card-box">'
            f'<div class="row1"><a class="job-name" href="/mock/job_detail/{j["id"]}.html">{escape(j["title"])}</a><span class="job-salary">{escape(j["salary"])}</span></div>'
            f'<div class="company-name">{escape(j["company"])}</div>'
            f'<div class="job-area">{escape(city_label)} · 3-5年 · {escape(deg)}</div>'
            f'<ul class="tag-list" style="list-style:none;margin:4px 0 0;padding:0;display:flex;gap:6px"><li style="font-size:11px;color:#666;background:#f2f4f5;border-radius:4px;padding:2px 6px">3-5年</li><li style="font-size:11px;color:#666;background:#f2f4f5;border-radius:4px;padding:2px 6px">{escape(deg)}</li></ul>'
            f'</div></div>'
        )
    body = f'<div class="wrap"><div class="list" id="jobList">{"".join(cards)}</div><div class="detail"><div class="job-detail"><div class="job-detail-section"><div class="job-sec-text">从左侧选择一个岗位查看详情（模拟）。<br>本次查询：{escape(query or "全部")} · 城市：{escape(city_label)}（{escape(city or "-")}）</div></div></div></div></div>'
    return _page("BOSS直聘-互联网招聘神器（离线模拟）", body)


def _job(job_id):
    for j in MOCK_JOBS:
        if j["id"] == job_id:
            return j
    return None


def render_detail(job_id):
    j = _job(job_id)
    if not j:
        return _page("Oops! 页面不存在", '<div class="wrap"><div class="detail"><h1>Oops!</h1><p>职位不存在或已下线。</p></div></div>')
    if j["contacted"]:
        btn = f'<a class="btn-continue-chat" href="/mock/chat?job={j["id"]}">继续沟通</a>'
    else:
        btn = f'<a class="btn-startchat" href="/mock/chat?job={j["id"]}">立即沟通</a>'
    body = f'''<div class="wrap"><div class="list"><div class="detail" style="border:none;padding:0"><div style="font-size:12px;color:#999;margin-bottom:8px">← 返回列表（示意）</div><div class="job-card-wrapper"><div class="job-card-box"><div class="row1"><span class="job-name">{escape(j["title"])}</span><span class="job-salary">{escape(j["salary"])}</span></div><div class="company-name">{escape(j["company"])}</div><div class="job-area">{escape(j["city"])}</div></div></div></div></div>
    <div class="detail"><div class="job-banner"><div class="name"><h1>{escape(j["title"])}</h1></div><div class="salary">{escape(j["salary"])}</div><div class="meta">{escape(j["city"])} · 3-5年 · {escape(j.get("degree", "本科"))}</div><div class="op-btn-chat">{btn}</div></div>
    <div class="job-detail-section"><h3 style="margin:0 0 10px">职位描述</h3><div class="job-sec-text">{escape(j["jd"])}</div></div>
    <div class="sider-company"><div class="company-name">{escape(j["company"])}</div><p>公司规模：100-499人 · 互联网</p></div></div></div>'''
    return _page(f"「{j['title']}招聘」_{j['company']}招聘-BOSS直聘", body)


def render_chat(job_id):
    j = _job(job_id) or MOCK_JOBS[0]
    friends = ''.join(
        f'<div class="friend-item"><b>{escape(x["company"])} · {escape(x["title"])}</b><small>{"已沟通" if x["contacted"] else "新岗位"}</small></div>'
        for x in MOCK_JOBS[:5]
    )
    script = r"""
(function(){
  var input = document.getElementById('chat-input');
  var btn = document.getElementById('sendBtn');
  var list = document.getElementById('msgList');
  var toast = document.getElementById('toast');
  var seq = 0;
  function sync(){ var has = input.innerText.replace(/\s+/g,'').length > 0; btn.classList.toggle('disabled', !has); }
  function showToast(t){ toast.textContent = t; toast.classList.add('show'); setTimeout(function(){ toast.classList.remove('show'); }, 2200); }
  function makeBubble(text, trusted){
    var id = 'm' + (++seq);
    var row = document.createElement('div');
    row.className = 'message-item item-myself';
    row.setAttribute('data-mid', id);
    row.innerHTML = '<div class="message-content"><div class="text"><p><span class="text-content"></span></p></div></div><span class="message-status">送达</span>';
    row.querySelector('.text-content').textContent = text;
    list.appendChild(row);
    list.scrollTop = list.scrollHeight;
    return row;
  }
  function send(ev){
    var text = (input.innerText || '').trim();
    if (!text) return;
    // 乐观渲染：先显示气泡
    var bubble = makeBubble(text, ev && ev.isTrusted);
    input.innerText = '';
    sync();
    if (!ev || !ev.isTrusted) {
      // 模拟 BOSS：非可信事件先乐观渲染，随后被服务端丢弃
      setTimeout(function(){
        if (bubble.parentNode) bubble.parentNode.removeChild(bubble);
        showToast('发送失败：非可信操作（模拟风控）');
      }, 900);
      return;
    }
    // 可信事件：保持气泡，并追加一条服务端回执
    setTimeout(function(){ showToast('消息已送达（模拟）'); }, 120);
  }
  input.addEventListener('input', sync);
  input.addEventListener('keydown', function(e){
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(e); }
  });
  btn.addEventListener('click', function(e){ send(e); });
  sync();
})();
"""
    body = f'''<script>window.__MOCK_JOB__ = {json.dumps(str(j["id"]))};</script>
<div class="chat-layout"><div class="chat-side"><h3>沟通列表（模拟）</h3>{friends}</div>
<div class="chat-conversation">
  <div class="top-info-content">{escape(j["company"])} · {escape(j["title"])}</div>
  <div class="message-list" id="msgList"></div>
  <div class="composer"><div class="chat-input" id="chat-input" contenteditable="true" role="textbox" aria-label="输入消息"></div><button class="btn-v2 btn-sure-v2 btn-send disabled" id="sendBtn" type="button">发送</button></div>
</div></div><div class="toast" id="toast"></div>'''
    return _page("BOSS直聘", body, script)
