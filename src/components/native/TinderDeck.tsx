"use client";

import { useEffect, useRef, useState } from "react";
import type { Brand } from "./types";
import {
  BrandPhotoStage,
  getBrandImages,
  getBrandKeywords,
  getContactLines,
} from "./BrandAvatar";

type SwipeAction = "keep" | "drop" | "priority";

function UndoIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 14L4 9l5-5" />
      <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

function StarIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="url(#t-star-grad)">
      <defs>
        <linearGradient id="t-star-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#69a8ff" />
          <stop offset="50%" stopColor="#b55cff" />
          <stop offset="100%" stopColor="#ff4688" />
        </linearGradient>
      </defs>
      <path d="M12 2.4l2.9 6 6.6.9-4.8 4.6 1.2 6.6L12 17.4l-5.9 3.1 1.2-6.6-4.8-4.6 6.6-.9L12 2.4z" />
    </svg>
  );
}

function HeartIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="#ffffff">
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
    </svg>
  );
}

export function OpeningScreen({
  totalCount,
  brand,
  onStart,
}: {
  totalCount: number;
  brand: Brand;
  onStart: () => void;
}) {
  const keywords = getBrandKeywords(brand);
  const images = getBrandImages(brand);
  const barCount = Math.max(1, images.length);

  return (
    <div className="t-opening" data-testid="opening-screen">
      <h1 className="t-opening-h1">
        你不在的时候，
        <br />
        我看了<span className="t-opening-num">{totalCount}</span>个官网。
      </h1>
      <p className="t-opening-sub">先从最值得谈的开始。</p>

      <div
        className="t-opening-card-wrap"
        onClick={onStart}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") onStart();
        }}
        data-testid="opening-card"
      >
        <div className="t-card" style={{ position: "relative", flex: 1 }}>
          <div className="t-bars">
            {Array.from({ length: barCount }).map((_, i) => (
              <div key={i} className={`t-bar ${i === 0 ? "active" : ""}`} />
            ))}
          </div>
          <BrandPhotoStage brand={brand} />
          <div className="t-card-body">
            <h2 className="t-brand-wordmark">{brand.name}</h2>
            {keywords.length > 0 ? (
              <div className="t-chips">
                {keywords.map((kw) => (
                  <span key={kw} className="t-chip">{kw}</span>
                ))}
              </div>
            ) : null}
            <div className="t-ai-line">
              <span className="t-sparkle">✦</span>
              <span>{brand.suggestKeep ? "这个我建议留下。" : "这个先看一眼再定。"}</span>
            </div>
          </div>
        </div>
      </div>

      <button
        type="button"
        className="t-btn-primary"
        style={{ marginTop: 14 }}
        onClick={onStart}
        data-testid="opening-start-btn"
      >
        开始划这一轮
      </button>
    </div>
  );
}

export function TinderDeck({
  brand,
  nextBrand,
  canUndo,
  undoToast,
  busy,
  onKeep,
  onDrop,
  onPriority,
  onUndo,
}: {
  brand: Brand;
  nextBrand: Brand | null;
  canUndo: boolean;
  undoToast: boolean;
  busy: boolean;
  onKeep: (brand: Brand) => void;
  onDrop: (brand: Brand) => void;
  onPriority: (brand: Brand) => void;
  onUndo: () => void;
}) {
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [flying, setFlying] = useState<SwipeAction | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [imageIdx, setImageIdx] = useState(0);

  const startRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const flyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setDrag({ x: 0, y: 0 });
    setDragging(false);
    setFlying(null);
    setDetailsOpen(false);
    setImageIdx(0);
    return () => {
      if (flyTimerRef.current) window.clearTimeout(flyTimerRef.current);
    };
  }, [brand.id]);

  function triggerAction(action: SwipeAction) {
    if (busy || flying) return;
    setDetailsOpen(false);
    setFlying(action);
    if (flyTimerRef.current) window.clearTimeout(flyTimerRef.current);
    flyTimerRef.current = window.setTimeout(() => {
      if (action === "keep") onKeep(brand);
      else if (action === "drop") onDrop(brand);
      else onPriority(brand);
    }, 220);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (busy || flying || detailsOpen) return;
    const target = e.target as HTMLElement;
    if (target.closest("button")) return;
    startRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!startRef.current || !dragging) return;
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    setDrag({ x: dx, y: dy });
  }

  function handlePointerUp() {
    if (!startRef.current || !dragging) return;
    const { x: dx, y: dy } = drag;
    startRef.current = null;
    setDragging(false);

    if (dy < -75 && Math.abs(dy) > Math.abs(dx) * 1.1) {
      triggerAction("priority");
    } else if (dx > 85) {
      triggerAction("keep");
    } else if (dx < -85) {
      triggerAction("drop");
    } else {
      setDrag({ x: 0, y: 0 });
    }
  }

  // 当前手势方向
  let liveIntent: SwipeAction | null = flying;
  if (!liveIntent && dragging) {
    if (drag.y < -28 && Math.abs(drag.y) > Math.abs(drag.x) * 1.1) {
      liveIntent = "priority";
    } else if (drag.x > 22) {
      liveIntent = "keep";
    } else if (drag.x < -22) {
      liveIntent = "drop";
    }
  }

  const stampOpacity = flying
    ? 1
    : liveIntent === "priority"
      ? Math.min(1, Math.abs(drag.y) / 85)
      : liveIntent
        ? Math.min(1, Math.abs(drag.x) / 90)
        : 0;

  let transformStyle = "translate3d(0px, 0px, 0px) rotate(0deg)";
  let opacityStyle = 1;
  if (flying === "keep") {
    transformStyle = "translate3d(420px, 28px, 0px) rotate(20deg)";
    opacityStyle = 0;
  } else if (flying === "drop") {
    transformStyle = "translate3d(-420px, 28px, 0px) rotate(-20deg)";
    opacityStyle = 0;
  } else if (flying === "priority") {
    transformStyle = "translate3d(0px, -460px, 0px) scale(0.95)";
    opacityStyle = 0;
  } else if (dragging) {
    transformStyle = `translate3d(${drag.x}px, ${drag.y}px, 0px) rotate(${(drag.x * 0.045).toFixed(2)}deg)`;
  }

  const keywords = getBrandKeywords(brand);
  const images = getBrandImages(brand);
  const barCount = Math.max(1, images.length);
  const nextKeywords = nextBrand ? getBrandKeywords(nextBrand) : [];

  // 详情抽屉 06.png
  if (detailsOpen) {
    const contactLines = getContactLines(brand);
    return (
      <div className="t-details" data-testid="details-sheet">
        <div className="t-details-hero">
          <BrandPhotoStage brand={brand} compact />
          <h2 className="t-brand-wordmark" style={{ fontSize: 32, marginBottom: 8 }}>
            {brand.name}
          </h2>
          {keywords.length > 0 ? (
            <div className="t-chips" style={{ marginBottom: 6 }}>
              {keywords.map((kw) => (
                <span key={kw} className="t-chip">{kw}</span>
              ))}
            </div>
          ) : null}
          {brand.isDemo ? (
            <div style={{ marginBottom: 6 }}>
              <span className="t-demo-tag">演示品牌</span>
            </div>
          ) : null}
          <button
            type="button"
            className="t-detail-trigger"
            onClick={() => setDetailsOpen(false)}
            aria-label="收起详情"
            data-testid="close-details-btn"
          >
            ⌄ 收起详情
          </button>
        </div>

        <div className="t-info-card">
          <h3>官网在卖什么</h3>
          <p>{brand.who || brand.productNote || brand.meta || "官网未写明具体产品说明。"}</p>
        </div>

        <div className="t-info-card">
          <h3>联系方式</h3>
          {contactLines.map((row, idx) => (
            <div key={idx} className="t-contact-row">
              <span className={row.ok ? "t-check-dot" : "t-warn-dot"}>
                {row.ok ? "✓" : "!"}
              </span>
              <span>{row.text}</span>
            </div>
          ))}
        </div>

        <div className="t-info-card">
          <h3>我为什么建议谈</h3>
          <p>{brand.why || "官网信息完整，适合先看一眼是否推进。"}</p>
          {brand.sources && brand.sources.length > 0 ? (
            <p style={{ marginTop: 8, fontSize: 12, color: "var(--muted)" }}>
              来源：{brand.sources.join(" · ")}
            </p>
          ) : null}
        </div>

        <div className="t-actions" style={{ marginTop: 4, marginBottom: 2 }}>
          <div className="t-act-wrap">
            <button
              type="button"
              className="t-act-btn t-act-md"
              onClick={() => triggerAction("drop")}
              disabled={busy}
            >
              <CloseIcon />
            </button>
            <span className="t-act-label">不留</span>
          </div>
          <div className="t-act-wrap">
            <button
              type="button"
              className="t-act-btn t-act-md"
              onClick={() => triggerAction("priority")}
              disabled={busy}
            >
              <StarIcon />
            </button>
            <span className="t-act-label">优先谈</span>
          </div>
          <div className="t-act-wrap">
            <button
              type="button"
              className="t-act-btn t-act-lg t-act-keep"
              onClick={() => triggerAction("keep")}
              disabled={busy}
            >
              <HeartIcon />
            </button>
            <span className="t-act-label">留下</span>
          </div>
        </div>
        <p className="t-footer-rule">留下不等于发出。</p>
      </div>
    );
  }

  return (
    <div className="t-swipe-main" data-testid="swipe-deck">
      {undoToast ? (
        <div className="t-undo-pill" data-testid="undo-toast">
          已撤回上一张
        </div>
      ) : null}

      <div className="t-deck">
        {nextBrand ? (
          <div className="t-card t-card-back" aria-hidden="true">
            <div className="t-bars">
              <div className="t-bar active" />
            </div>
            <BrandPhotoStage brand={nextBrand} />
            <div className="t-card-body">
              <h2 className="t-brand-wordmark">{nextBrand.name}</h2>
              {nextKeywords.length > 0 ? (
                <div className="t-chips">
                  {nextKeywords.map((kw) => (
                    <span key={kw} className="t-chip">{kw}</span>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <div
          className={`t-card t-card-front ${!dragging ? "t-card-animating" : ""}`}
          style={{ transform: transformStyle, opacity: opacityStyle }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          data-testid="active-card"
        >
          {liveIntent === "keep" ? (
            <div className="t-stamp t-stamp-keep" style={{ opacity: stampOpacity }}>
              留下
            </div>
          ) : null}
          {liveIntent === "drop" ? (
            <div className="t-stamp t-stamp-drop" style={{ opacity: stampOpacity }}>
              不留
            </div>
          ) : null}
          {liveIntent === "priority" ? (
            <div className="t-stamp t-stamp-priority" style={{ opacity: stampOpacity }}>
              ★ 优先谈
            </div>
          ) : null}

          <div className="t-bars">
            {Array.from({ length: barCount }).map((_, i) => (
              <div key={i} className={`t-bar ${i === imageIdx ? "active" : ""}`} />
            ))}
          </div>

          <BrandPhotoStage
            brand={brand}
            imageIdx={imageIdx}
            onPrevImage={() => setImageIdx((n) => Math.max(0, n - 1))}
            onNextImage={() => setImageIdx((n) => Math.min(images.length - 1, n + 1))}
          />

          <div className="t-card-body">
            <h2 className="t-brand-wordmark">{brand.name}</h2>
            {keywords.length > 0 ? (
              <div className="t-chips">
                {keywords.map((kw) => (
                  <span key={kw} className="t-chip">{kw}</span>
                ))}
              </div>
            ) : null}
            <div className="t-ai-line">
              <span className="t-sparkle">✦</span>
              <span>
                {brand.suggestKeep
                  ? "这个我建议留下。"
                  : brand.needContact
                    ? "方向对，但官网还没找到公开邮箱。"
                    : "这个我建议先不留。"}
              </span>
            </div>
            <div>
              <button
                type="button"
                className="t-detail-trigger"
                onClick={() => setDetailsOpen(true)}
                data-testid="open-details-btn"
              >
                ⌃ 上滑看详情
              </button>
            </div>
          </div>
        </div>
      </div>

      {liveIntent === "priority" ? (
        <div className="t-priority-hint">优先谈：排到这一轮最前面。</div>
      ) : null}

      <div className="t-actions">
        <div className="t-act-wrap">
          <button
            type="button"
            className={`t-act-btn t-act-sm ${undoToast ? "t-act-glow" : ""}`}
            onClick={onUndo}
            disabled={!canUndo || busy}
            aria-label="撤回"
            data-testid="btn-undo"
          >
            <UndoIcon />
          </button>
          <span className="t-act-label">撤回</span>
        </div>

        <div className="t-act-wrap">
          <button
            type="button"
            className={`t-act-btn t-act-md ${liveIntent === "drop" ? "t-act-glow" : ""}`}
            onClick={() => triggerAction("drop")}
            disabled={busy}
            aria-label="不留"
            data-testid="btn-drop"
          >
            <CloseIcon />
          </button>
          <span className="t-act-label">不留</span>
        </div>

        <div className="t-act-wrap">
          <button
            type="button"
            className={`t-act-btn t-act-md ${liveIntent === "priority" ? "t-act-priority-glow" : ""}`}
            onClick={() => triggerAction("priority")}
            disabled={busy}
            aria-label="优先谈"
            data-testid="btn-priority"
          >
            <StarIcon />
          </button>
          <span className="t-act-label">优先谈</span>
        </div>

        <div className="t-act-wrap">
          <button
            type="button"
            className={`t-act-btn t-act-lg t-act-keep ${liveIntent === "keep" ? "t-act-glow" : ""}`}
            onClick={() => triggerAction("keep")}
            disabled={busy}
            aria-label="留下"
            data-testid="btn-keep"
          >
            <HeartIcon />
          </button>
          <span className="t-act-label">留下</span>
        </div>
      </div>
    </div>
  );
}
