"use client";

import { useState } from "react";
import type { Brand } from "./types";

export function getBrandKeywords(brand: Pick<Brand, "productKeywords" | "meta">): string[] {
  const fromField = (brand.productKeywords || []).map((s) => s.trim()).filter(Boolean);
  if (fromField.length > 0) return fromField.slice(0, 3);
  return (brand.meta || "")
    .split(/[·|,/、]+/)
    .map((s) => s.trim())
    .filter((s) => s && s.length <= 12 && !/^(独立站|官网)$/i.test(s))
    .slice(0, 3);
}

function cardImageUrl(url: string): string {
  try {
    const u = new URL(url);
    const width = Number(u.searchParams.get("width") || "0");
    const shopifyCdn = /shopify/i.test(u.hostname) || /\/cdn\/shop\//i.test(u.pathname);
    if (shopifyCdn && (!width || width > 800)) {
      u.searchParams.set("width", "800");
    }
    return u.toString();
  } catch {
    return url;
  }
}

export function getBrandImages(brand: Pick<Brand, "productImageUrl">): string[] {
  if (!brand.productImageUrl) return [];
  return [cardImageUrl(brand.productImageUrl)];
}

export function getContactLines(brand: Brand): { ok: boolean; text: string }[] {
  const rows: { ok: boolean; text: string }[] = [];
  if (brand.email) {
    rows.push({ ok: true, text: `邮箱已在官网找到：${brand.email}` });
  } else if (brand.isDemo && brand.contactHint) {
    rows.push({ ok: true, text: `${brand.contactHint}（演示，不含真实可发地址）` });
  }
  if (brand.phone) {
    const waText =
      brand.whatsappStatus === "confirmed"
        ? "（已确认开通 WhatsApp）"
        : brand.whatsappStatus === "not_on_whatsapp"
          ? "（已确认未开通 WhatsApp）"
          : "（WhatsApp 状态未知）";
    rows.push({ ok: true, text: `电话已在官网找到：${brand.phone} ${waText}` });
  }
  if (brand.wechatId) {
    rows.push({ ok: true, text: `微信号已在官网找到：${brand.wechatId}` });
  }
  if (rows.length === 0) {
    rows.push({
      ok: false,
      text: "官网未找到公开邮箱或电话（留下后需要你补全，补全前不发）",
    });
  }
  return rows;
}

export function getContactSubtitle(brand: Brand): string {
  if (brand.email) return `邮箱已在官网找到 · ${brand.email}`;
  if (brand.phone) return `电话已在官网找到 · ${brand.phone}`;
  if (brand.isDemo && brand.contactHint) return `${brand.contactHint}（演示）`;
  if (brand.wechatId) return `微信号已在官网找到 · ${brand.wechatId}`;
  return "官网未找到公开邮箱或电话";
}

export function BrandAvatar({
  name,
  imageUrl,
  size = 56,
  priority = false,
}: {
  name: string;
  imageUrl?: string | null;
  size?: number;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const initial = (name || "?").trim().slice(0, 2);
  const src = imageUrl ? cardImageUrl(imageUrl) : null;

  return (
    <div
      className="t-avatar-ring"
      style={{ width: size, height: size, fontSize: Math.max(14, Math.round(size * 0.34)) }}
    >
      {(!src || failed || !loaded) ? (
        <span className="t-avatar-mono">{initial}</span>
      ) : null}
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={name}
          ref={(el) => {
            if (el?.complete && el.naturalWidth > 0) setLoaded(true);
          }}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          draggable={false}
          style={{
            position: loaded ? "static" : "absolute",
            inset: 0,
            opacity: loaded ? 1 : 0,
          }}
        />
      ) : null}
      {priority ? (
        <span
          style={{
            position: "absolute",
            right: 2,
            bottom: 2,
            width: 18,
            height: 18,
            borderRadius: "50%",
            background: "linear-gradient(135deg, #ff5893, #c41252)",
            color: "#fff",
            fontSize: 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: "1.5px solid #090508",
          }}
          title="优先谈"
        >
          ★
        </span>
      ) : null}
    </div>
  );
}

export function BrandPhotoStage({
  brand,
  imageIdx = 0,
  onPrevImage,
  onNextImage,
  compact = false,
}: {
  brand: Brand;
  imageIdx?: number;
  onPrevImage?: () => void;
  onNextImage?: () => void;
  compact?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const images = getBrandImages(brand);
  const activeUrl = images[imageIdx] || images[0] || null;
  const initial = (brand.name || "?").trim().slice(0, 2);

  return (
    <div className={compact ? "t-details-photo" : "t-photo-stage"}>
      {brand.isDemo && !compact ? (
        <div className="t-photo-demo-corner">
          <span className="t-demo-tag">演示</span>
        </div>
      ) : null}
      {activeUrl && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="t-photo-img"
          src={activeUrl}
          alt={brand.name}
          ref={(el) => {
            if (el?.complete && el.naturalWidth > 0) setLoaded(true);
          }}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          draggable={false}
          style={{ opacity: loaded ? 1 : 0 }}
        />
      ) : null}
      {(!activeUrl || failed || !loaded) ? (
        <div className="t-photo-fallback">
          <div className="t-photo-monogram">{initial}</div>
          <div className="t-photo-note">
            {brand.isDemo
              ? "演示品牌 · 未附官网实拍图"
              : brand.meta || "官网未抓到产品图"}
          </div>
        </div>
      ) : null}
      {!compact && images.length > 1 ? (
        <div className="t-photo-tap-zones">
          <div onClick={onPrevImage} />
          <div onClick={onNextImage} />
        </div>
      ) : null}
    </div>
  );
}
