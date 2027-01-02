"use client";

import type { DeskItem, DeskPayload } from "./types";
import { BrandAvatar } from "./BrandAvatar";

function statusMeta(item: DeskItem): { label: string; pink: boolean } {
  switch (item.kind) {
    case "reply":
      return { label: "对方回复了，下一句等你点头", pink: true };
    case "followup":
      return { label: "跟进稿等你点头", pink: true };
    case "nod":
      return { label: "第一封等你点头", pink: true };
    case "booked":
      return { label: "已约上，交接说明等你确认", pink: true };
    case "waiting":
      return {
        label: item.sendStatus === "wa_ready" ? "已带到 WhatsApp，在等回复" : "已建联，在等回复",
        pink: false,
      };
    case "needContact":
      return { label: "待补全，补全前不发", pink: false };
    case "handedOff":
      return { label: "已交接", pink: false };
  }
}

export function KeptList({
  desk,
  loading,
  onOpenItem,
  onGoSwipe,
}: {
  desk: DeskPayload | null;
  loading: boolean;
  onOpenItem: (item: DeskItem) => void;
  onGoSwipe: () => void;
}) {
  const allItems: DeskItem[] = desk
    ? [
        ...desk.reply,
        ...desk.followup,
        ...desk.booked,
        ...desk.nod,
        ...desk.waiting,
        ...desk.needContact,
        ...desk.handedOff,
      ]
    : [];

  // 新留下：优先展示待点头 & 刚留下（按 sortOrder 升序，优先谈排最前）
  const newKept = desk
    ? [...desk.nod, ...desk.needContact, ...desk.reply]
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .slice(0, 10)
    : [];

  if (loading && allItems.length === 0) {
    return (
      <div className="t-kept-page" style={{ justifyContent: "center", alignItems: "center" }}>
        <p style={{ color: "var(--muted)", fontSize: 14 }}>正在加载已留下列表…</p>
      </div>
    );
  }

  if (allItems.length === 0) {
    return (
      <div className="t-kept-page" style={{ justifyContent: "center", alignItems: "center", textAlign: "center", gap: 14 }}>
        <p style={{ fontSize: 18, fontWeight: 800, margin: 0 }}>还没有留下的品牌</p>
        <p style={{ fontSize: 14, color: "var(--muted)", margin: 0 }}>
          右划或点「留下」后，品牌会出现在这里，等你点头才发出。
        </p>
        <button type="button" className="t-btn-primary" style={{ maxWidth: 240 }} onClick={onGoSwipe}>
          去划一划
        </button>
      </div>
    );
  }

  return (
    <div className="t-kept-page" data-testid="kept-list">
      {newKept.length > 0 ? (
        <>
          <h2 className="t-sec-title">新留下</h2>
          <div className="t-new-row">
            {newKept.map((item) => (
              <button
                key={item.brandId}
                type="button"
                className="t-new-item"
                onClick={() => onOpenItem(item)}
              >
                <BrandAvatar
                  name={item.name}
                  imageUrl={item.productImageUrl}
                  size={68}
                  priority={item.sortOrder < 0}
                />
                <span className="t-new-name">{item.name}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}

      <h2 className="t-sec-title">会话</h2>
      <div className="t-chat-list">
        {allItems.map((item) => {
          const st = statusMeta(item);
          return (
            <button
              key={item.brandId}
              type="button"
              className="t-chat-row"
              onClick={() => onOpenItem(item)}
              data-testid={`kept-row-${item.brandId}`}
            >
              <BrandAvatar
                name={item.name}
                imageUrl={item.productImageUrl}
                size={56}
                priority={item.sortOrder < 0}
              />
              <div className="t-chat-meta">
                <div className="t-chat-name">
                  <span>{item.name}</span>
                  {item.isDemo ? <span className="t-demo-tag">演示</span> : null}
                </div>
                <div className={`t-chat-status ${st.pink ? "pink" : ""}`}>
                  {st.label}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
