/** 把搜索页标题收成销售能认的品牌名，并丢掉加盟、名录这类不是 DTC 的结果。 */

const NON_DTC = /加盟|连锁店|连锁品牌|开宠物店|开店招商|招商加盟|名录|批发市场/;
const NOISE_PART =
  /加盟|连锁|开店|名录|排行|猫粮|狗粮|化毛膏|营养膏|益生菌|维生素|钙片|推荐|旗舰店|官方网站|首页/;

export function isNonDtcTitle(raw: string): boolean {
  return NON_DTC.test((raw || "").replace(/\s+/g, ""));
}

function stripSuffix(part: string): string {
  return part
    .replace(/[（(]\s*(官网|官方网站|首页)\s*[）)]/gu, "")
    .replace(/(官网|官方网站|官方旗舰店|旗舰店|首页)$/u, "")
    .replace(/宠物食品推荐排行/g, "")
    .trim();
}

function preferBrandToken(part: string): string {
  const chinese = part.match(/^[\u4e00-\u9fff]{2,8}/);
  if (chinese && /[A-Za-z0-9]/.test(part)) return chinese[0];
  return part;
}

export function shortBrandName(raw: string, host = ""): string {
  const text = (raw || "").replace(/\s+/g, " ").trim();
  const hostLabel = host.replace(/^www\./i, "").split(".")[0] || "";
  if (!text) return hostLabel || "未命名品牌";

  const whole = stripSuffix(text);
  if (whole && whole.length <= 12 && !isNonDtcTitle(whole) && !NOISE_PART.test(whole)) return whole;

  const parts = text
    .split(/[\s|｜_\-–—·【】\[\]()（）,，/]+/)
    .map(stripSuffix)
    .map(preferBrandToken)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2 && p.length <= 12 && !NOISE_PART.test(p) && !isNonDtcTitle(p));

  if (parts.length) return [...parts].sort((a, b) => a.length - b.length)[0];
  if (whole && whole.length <= 16 && !isNonDtcTitle(whole)) return whole;
  return hostLabel || text.slice(0, 12);
}
