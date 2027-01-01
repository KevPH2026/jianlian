import type { Brand, SocialLink } from "./types";

function displayProductImage(url: string): string {
  try {
    const u = new URL(url);
    const width = Number(u.searchParams.get("width") || "0");
    if (/cdn\.shopify\.com$/i.test(u.hostname) || /shopify/i.test(u.hostname)) {
      if (!width || width > 640) u.searchParams.set("width", "640");
    }
    return u.toString();
  } catch {
    return url;
  }
}

function factState(value: string | null | undefined, empty: string): { text: string; tone: "yes" | "no" | "maybe" } {
  if (value && value.trim()) return { text: value.trim(), tone: "yes" };
  return { text: empty, tone: "no" };
}

function whatsappFact(brand: Brand): { text: string; tone: "yes" | "no" | "maybe" } {
  if (brand.whatsappStatus === "confirmed") {
    return { text: brand.whatsappNote || "官网写出了入口", tone: "yes" };
  }
  if (brand.whatsappStatus === "not_on_whatsapp") {
    return { text: "已确认未开通", tone: "no" };
  }
  if (brand.whatsappNote) return { text: brand.whatsappNote, tone: "maybe" };
  return { text: "官网没写", tone: "no" };
}

function wechatFact(brand: Brand): { text: string; tone: "yes" | "no" | "maybe" } {
  if (brand.wechatId) return { text: brand.wechatId, tone: "yes" };
  if (brand.wechatNote) return { text: brand.wechatNote, tone: "maybe" };
  return { text: "官网没写", tone: "no" };
}

function brief(text: string, max = 88): string {
  const t = (text || "").replace(/（打开了 \d+ 个页面）/g, "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

function hostLabel(src: string): string {
  try {
    const u = new URL(src);
    const host = u.host.replace(/^www\./, "");
    return u.pathname && u.pathname !== "/" ? host + u.pathname : host;
  } catch {
    return src;
  }
}

async function copyValue(value: string) {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    /* ignore */
  }
}

export function BrandFacts(props: { brand: Brand; compact?: boolean; onCopied?: (label: string) => void }) {
  const { brand } = props;
  const email = factState(brand.email, "没写");
  const phone = factState(brand.phone, "没写");
  const wa = whatsappFact(brand);
  const wx = wechatFact(brand);
  const socials = brand.socials || [];
  const sug = brand.needContact ? "待补全" : brand.suggestKeep ? "可建联" : "先不谈";
  const sugCls = brand.needContact ? "todo" : brand.suggestKeep ? "keep" : "drop";

  return (
    <div className={"facts" + (props.compact ? " compact" : "")}>
      <div className="facts-head">
        <div>
          <div className="facts-name">
            {brand.name}
            {brand.isDemo && <span className="demo-tag">演示品牌</span>}
          </div>
          <div className="facts-meta">{brand.meta}</div>
        </div>
        <span className={`tag ${sugCls}`}>{sug}</span>
      </div>
      <div className="product-facts">
        <div className="product-facts-label">做什么产品</div>
        <div className="product-facts-body">
          {brand.productImageUrl ? (
            <div className="product-photo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={displayProductImage(brand.productImageUrl)}
                alt={brand.name + " 产品图"}
                referrerPolicy="no-referrer"
                loading="eager"
              />
              {brand.productImageSource ? (
                <a className="product-src" href={brand.productImageSource} target="_blank" rel="noreferrer">
                  图来自该页
                </a>
              ) : null}
            </div>
          ) : null}
          <div className="product-side">
            {(brand.productKeywords || []).length > 0 ? (
              <div className="kw-row">
                {brand.productKeywords.map((k) => (
                  <span className="kw" key={k}>
                    {k}
                  </span>
                ))}
              </div>
            ) : null}
            {brand.productNote ? <div className="product-note">{brand.productNote}</div> : null}
            {!brand.productImageUrl && !(brand.productKeywords || []).length && !brand.productNote ? (
              <div className="product-note">还不知道做什么产品。</div>
            ) : null}
          </div>
        </div>
      </div>
      <dl className="facts-grid">
        <Fact
          k="邮箱"
          text={email.text}
          tone={email.tone}
          href={brand.email ? `mailto:${brand.email}` : undefined}
          copy={brand.email || undefined}
          onCopied={props.onCopied}
        />
        <Fact
          k="手机"
          text={phone.text}
          tone={phone.tone}
          href={brand.phone ? `tel:${brand.phone}` : undefined}
          copy={brand.phone || undefined}
          onCopied={props.onCopied}
        />
        <Fact k="WhatsApp" text={wa.text} tone={wa.tone} />
        <Fact
          k="微信"
          text={wx.text}
          tone={wx.tone}
          copy={brand.wechatId || undefined}
          onCopied={props.onCopied}
        />
      </dl>
      <div className="facts-social">
        <span className="facts-k">社媒</span>
        {socials.length ? (
          socials.map((s) => <SocialChip key={s.network} link={s} />)
        ) : (
          <span className="facts-empty">官网没写出可打开的主页</span>
        )}
      </div>
      {!props.compact && (
        <>
          <p className="facts-line">
            <b>它是谁</b>
            <span>{brief(brand.who)}</span>
          </p>
          <p className="facts-line">
            <b>为什么谈</b>
            <span>{brief(brand.why, 96)}</span>
          </p>
          {brand.sources.length > 0 && (
            <div className="facts-src">
              {brand.sources.slice(0, 3).map((src) =>
                /^https?:\/\//i.test(src) ? (
                  <a key={src} href={src} target="_blank" rel="noopener noreferrer">
                    {hostLabel(src)}
                  </a>
                ) : (
                  <span key={src}>{src}</span>
                )
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Fact(props: {
  k: string;
  text: string;
  tone: "yes" | "no" | "maybe";
  href?: string;
  copy?: string;
  onCopied?: (label: string) => void;
}) {
  return (
    <div className={`fact ${props.tone}`}>
      <dt>{props.k}</dt>
      <dd>
        {props.href ? (
          <a href={props.href}>{props.text}</a>
        ) : (
          props.text
        )}
      </dd>
      {props.copy && (
        <button
          type="button"
          className="fact-copy"
          onClick={() => {
            void copyValue(props.copy!);
            props.onCopied?.(props.k);
          }}
        >
          复制
        </button>
      )}
    </div>
  );
}

function SocialChip(props: { link: SocialLink }) {
  const { link } = props;
  if (link.url) {
    return (
      <a className="social yes" href={link.url} target="_blank" rel="noopener noreferrer">
        {link.label}
      </a>
    );
  }
  return (
    <span className="social maybe" title={link.note}>
      {link.label}
    </span>
  );
}
