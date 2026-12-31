/** 5 个销售使用角色。按真实建联任务打分，满分 100。 */

export type AgentCheck = {
  id: string;
  label: string;
  points: number;
  pass: boolean;
  detail: string;
};

export type AgentScore = {
  id: string;
  name: string;
  role: string;
  score: number;
  usability: number;
  help: number;
  checks: AgentCheck[];
  reasons: string[];
};

export type ProductEvidence = {
  homeText: string;
  letterText: string;
  deskText: string;
  waitingText: string;
  firstLetter: string;
  hasDeskQueues: boolean;
  hasConversationBoard: boolean;
  hasStructuredFactsOnLetter: boolean;
  canCopyContact: boolean;
  canLogRealReply: boolean;
  canPrepareRealFollowup: boolean;
  smtpBindPath: boolean;
  nodRequired: boolean;
  noInventedEmail: boolean;
  wechatVisible: boolean;
  whatsappVisible: boolean;
  socialVisible: boolean;
  labelsDemo: boolean;
  waitingStaysOnDesk: boolean;
  genericLetter: boolean;
};

function scoreChecks(checks: AgentCheck[]): { score: number; usability: number; help: number; reasons: string[] } {
  const usabilityChecks = checks.filter((c) => c.id.startsWith("u"));
  const helpChecks = checks.filter((c) => c.id.startsWith("h"));
  const usability = usabilityChecks.reduce((s, c) => s + (c.pass ? c.points : 0), 0);
  const help = helpChecks.reduce((s, c) => s + (c.pass ? c.points : 0), 0);
  const reasons = checks.filter((c) => !c.pass).map((c) => `${c.label}：${c.detail}`);
  return { score: usability + help, usability, help, reasons };
}

function check(id: string, label: string, points: number, pass: boolean, detail: string): AgentCheck {
  return { id, label, points, pass, detail };
}

export function scoreSalesAgents(ev: ProductEvidence): { agents: AgentScore[]; average: number } {
  const agents: AgentScore[] = [
    scoreNewbie(ev),
    scoreProspecting(ev),
    scoreFollowup(ev),
    scoreManager(ev),
    scoreChannel(ev),
  ];
  const average = Math.round((agents.reduce((s, a) => s + a.score, 0) / agents.length) * 10) / 10;
  return { agents, average };
}

function scoreNewbie(ev: ProductEvidence): AgentScore {
  const checks = [
    check("u1", "首页说清这是建联台", 10, /建联|该回|该跟|该发|在等/.test(ev.homeText) && !/^这次想找什么样的品牌/.test(ev.homeText.trim()), "新人打开后应先看到今天要处理的建联，而不是只看到找品牌"),
    check("u2", "能从一句话或官网开始", 10, /官网|名单|品牌/.test(ev.homeText), "要能开始一轮新的建联"),
    check("u3", "未完成的建联能回去", 10, ev.hasDeskQueues, "离开页面后还要找得到等点头、在等回复的品牌"),
    check("u4", "点头前不会发出写清楚", 10, /点头/.test(ev.homeText + ev.letterText), "必须看见点头才发"),
    check("u5", "邮箱没绑时知道发不出去", 10, /未绑|不会真发|没有真的发出/.test(ev.homeText + ev.letterText), "不能让新人以为已经发出"),
    check("h1", "第一封能直接拿去谈", 10, !ev.genericLetter && ev.firstLetter.length > 40, "通用的“看到官网想聊聊”帮不上销售"),
    check("h2", "写稿页能看见联系方式", 10, ev.hasStructuredFactsOnLetter, "建联时要同时看见邮箱、手机、微信、WhatsApp"),
    check("h3", "找完品牌后进入建联而不是只筛选", 10, ev.hasConversationBoard, "找回来之后应进入可写稿、可发出的名单"),
    check("h4", "发出后知道下一步", 10, /登记|跟进|回复/.test(ev.waitingText), "发出后要能登记回复或准备跟进"),
    check("h5", "今天先做什么一目了然", 10, ev.hasDeskQueues && /该回|回复了|等你点头|在等/.test(ev.deskText + ev.homeText), "销售上班先处理该回和该发的"),
  ];
  return { id: "newbie", name: "林晓", role: "新人销售", checks, ...scoreChecks(checks) };
}

function scoreProspecting(ev: ProductEvidence): AgentScore {
  const checks = [
    check("u1", "找品牌入口清楚", 10, /官网|品牌|名单/.test(ev.homeText), "拓客要能贴官网或说要找谁"),
    check("u2", "结果不是一堆纯文字", 10, ev.hasStructuredFactsOnLetter || ev.hasConversationBoard, "关键信息要结构化"),
    check("u3", "来源能核对", 10, /来源|打开|官网/.test(ev.letterText + ev.homeText + ev.deskText), "要能点回实际打开的页面"),
    check("u4", "待补全不会假装能发", 10, ev.noInventedEmail, "没找到邮箱就不能编"),
    check("u5", "改稿和重写还在", 10, /改一改|重写/.test(ev.letterText), "销售要能改第一封"),
    check("h1", "第一封用了品牌事实", 10, !ev.genericLetter, "拓客信要像写给这个品牌，不是套话"),
    check("h2", "邮箱手机能直接用", 10, ev.canCopyContact, "找到联系方式后要能复制去建联"),
    check("h3", "微信 WhatsApp 社媒一起呈现", 10, ev.wechatVisible && ev.whatsappVisible && ev.socialVisible, "国内拓客不只看邮箱"),
    check("h4", "找完就能写稿发出", 10, ev.hasConversationBoard, "筛选完还要能进入建联"),
    check("h5", "没联系方式的品牌被拦住", 10, ev.noInventedEmail && /待补全|没写|补全/.test(ev.letterText + ev.deskText + ev.homeText), "不能对空联系方式点头真发"),
  ];
  return { id: "prospecting", name: "陈可", role: "DTC 拓客", checks, ...scoreChecks(checks) };
}

function scoreFollowup(ev: ProductEvidence): AgentScore {
  const checks = [
    check("u1", "在等回复的品牌还在台上", 10, ev.waitingStaysOnDesk, "发出后品牌不能从工作台消失"),
    check("u2", "真实品牌能登记回复", 10, ev.canLogRealReply, "跟进销售不能只靠演示回复"),
    check("u3", "真实品牌能准备跟进稿", 10, ev.canPrepareRealFollowup, "一直没回时要能起草跟进，且仍需点头"),
    check("u4", "该回和该跟分开", 10, ev.hasDeskQueues, "回复和跟进不能混成一条筛选结果"),
    check("u5", "跟进稿点头前不发", 10, ev.nodRequired, "到点只起草"),
    check("h1", "回复后有下一句", 10, ev.canLogRealReply, "登记回复后要起草下一句"),
    check("h2", "对方给了时间能进入约定", 10, /约|时间|回复/.test(ev.waitingText + ev.letterText + ev.deskText), "建联的目标是约上，不是停在已发送"),
    check("h3", "跟进不是再筛一遍品牌", 10, ev.canPrepareRealFollowup && ev.waitingStaysOnDesk, "跟进发生在已建联的品牌上"),
    check("h4", "演示和真实跟进分开", 10, /演示/.test(ev.waitingText + ev.homeText + ev.letterText) || ev.canLogRealReply, "真实品牌要有自己的跟进路径"),
    check("h5", "今天先回谁看得到", 10, ev.hasDeskQueues, "跟进销售上班先看该回"),
  ];
  return { id: "followup", name: "周宁", role: "跟进销售", checks, ...scoreChecks(checks) };
}

function scoreManager(ev: ProductEvidence): AgentScore {
  const checks = [
    check("u1", "点头门还在", 10, ev.nodRequired, "主管要确认没点头发不出去"),
    check("u2", "工作台能看见全队进度的个人队列", 10, ev.hasDeskQueues, "至少要看见该回、该发、在等"),
    check("u3", "企业邮箱能在产品里处理", 10, ev.smtpBindPath, "未绑时要有处理路径，不能只显示未绑"),
    check("u4", "演示数据有标记", 10, ev.labelsDemo, "演示不能冒充真实建联"),
    check("u5", "发出状态说真话", 10, /不会真发|没有真的发出|演练|未绑/.test(ev.letterText + ev.waitingText + ev.homeText), "dry-run 不能写成已发出"),
    check("h1", "不编造联系方式", 10, ev.noInventedEmail, "主管要能相信名单上的邮箱是页面写的"),
    check("h2", "建联闭环完整", 10, ev.canLogRealReply && ev.canPrepareRealFollowup && ev.hasDeskQueues, "只有筛选没有回访，帮不上团队产出"),
    check("h3", "第一封质量能过目", 10, !ev.genericLetter, "套话信会浪费品牌机会"),
    check("h4", "渠道动作可审计", 10, ev.whatsappVisible && /点头/.test(ev.letterText), "WhatsApp 只能点头后拉起，不能代发"),
    check("h5", "销售离开后工作还在", 10, ev.waitingStaysOnDesk && ev.hasDeskQueues, "不能每次从空白搜索重新开始"),
  ];
  return { id: "manager", name: "赵衡", role: "销售主管", checks, ...scoreChecks(checks) };
}

function scoreChannel(ev: ProductEvidence): AgentScore {
  const checks = [
    check("u1", "微信状态看得见", 10, ev.wechatVisible, "国内建联先看有没有微信号或入口"),
    check("u2", "WhatsApp 状态看得见", 10, ev.whatsappVisible, "要区分官网写了入口和没写"),
    check("u3", "社媒主页能打开或标明只是提及", 10, ev.socialVisible, "小红书、LinkedIn、抖音等只展示官网公开的信息"),
    check("u4", "手机号能直接用", 10, ev.canCopyContact, "渠道销售要能复制或拨打页面写出的号码"),
    check("u5", "WhatsApp 不代发", 10, /WhatsApp/.test(ev.letterText) && ev.nodRequired, "只能点头后拉起本机"),
    check("h1", "写稿时渠道信息还在", 10, ev.hasStructuredFactsOnLetter, "不能只在筛选卡片上看见渠道"),
    check("h2", "没写微信号不编造", 10, ev.wechatVisible && ev.noInventedEmail, "只记录官网写出的号"),
    check("h3", "邮箱不是唯一建联路径", 10, ev.wechatVisible && ev.whatsappVisible, "国内品牌经常走微信或电话"),
    check("h4", "复制后能继续点头发出", 10, ev.canCopyContact && /点头/.test(ev.letterText), "渠道动作之后还要回到建联稿"),
    check("h5", "社媒不靠爬站内页", 10, ev.socialVisible, "只使用品牌自己公开的主页链接"),
  ];
  return { id: "channel", name: "吴岚", role: "渠道销售", checks, ...scoreChecks(checks) };
}
