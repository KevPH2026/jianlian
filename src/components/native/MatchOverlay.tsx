"use client";

import { useState } from "react";
import type { Brand } from "./types";

function UserSilhouette() {
  return (
    <svg width="110" height="110" viewBox="0 0 120 120" fill="none">
      <circle cx="60" cy="40" r="21" fill="#090408" stroke="#ff5c96" strokeWidth="2" />
      <path
        d="M24 106c4-22 18-33 36-33s32 11 36 33"
        fill="#090408"
        stroke="#ff5c96"
        strokeWidth="2"
      />
    </svg>
  );
}

export function MatchOverlay({
  brand,
  isPriority,
  onOpenFirstLetter,
  onContinue,
}: {
  brand: Brand;
  isPriority?: boolean;
  onOpenFirstLetter: () => void;
  onContinue: () => void;
}) {
  const [imgErr, setImgErr] = useState(false);
  const hasContact = !brand.needContact && Boolean(brand.email || brand.phone || (brand.isDemo && brand.contactHint));

  return (
    <div className="t-match" data-testid="match-screen">
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
        <span className="t-sparkle" style={{ fontSize: 18 }}>✦</span>
        <h1 className="t-match-title" style={{ margin: 0 }}>配上了</h1>
        <span className="t-sparkle" style={{ fontSize: 18 }}>✦</span>
      </div>

      {isPriority ? (
        <div style={{ margin: "10px 0 14px" }}>
          <span className="t-chip" style={{ borderColor: "#ff5c96", color: "#ff8ab5" }}>
            ★ 优先谈 · 已排到这一轮最前面
          </span>
        </div>
      ) : (
        <div style={{ height: 22 }} />
      )}

      <div className="t-match-circles">
        <div className="t-match-circle">
          {brand.productImageUrl && !imgErr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={brand.productImageUrl}
              alt={brand.name}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
              onError={() => setImgErr(true)}
            />
          ) : (
            <span className="t-avatar-mono" style={{ fontSize: 40 }}>
              {brand.name.slice(0, 2)}
            </span>
          )}
          <span className="t-match-circle-label">{brand.name}</span>
        </div>

        <div className="t-match-circle">
          <UserSilhouette />
          <span className="t-match-circle-label">你</span>
        </div>
      </div>

      <p className="t-match-sub">
        {hasContact
          ? "联系方式在官网找到了，第一封已经写好。"
          : "官网还没找到公开邮箱或电话，补全联系方式前不会发出。"}
      </p>

      <div className="t-stack-btns" style={{ maxWidth: 330 }}>
        <button
          type="button"
          className="t-btn-primary"
          onClick={onOpenFirstLetter}
          data-testid="match-open-letter-btn"
        >
          {hasContact ? "去看第一封" : "去补全联系方式"}
        </button>
        <button
          type="button"
          className="t-btn-outline"
          onClick={onContinue}
          data-testid="match-continue-btn"
        >
          继续划
        </button>
      </div>

      <p className="t-footer-rule" style={{ marginTop: 20 }}>
        你点头之前，一封都不会发出。
      </p>
    </div>
  );
}
