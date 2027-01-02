"use client";

import { useEffect, useState } from "react";
import type { Brand, SendChannel, View } from "./types";
import { BrandAvatar, getContactSubtitle } from "./BrandAvatar";
import { whatsappLaunchGate } from "@/lib/outreach/channels";

export type WaLaunchState = {
  appUrl: string;
  webUrl: string;
  warnUnknown: boolean;
  body: string;
};

function ChatBubbleIcon() {
  return (
    <svg width="46" height="46" viewBox="0 0 24 24" fill="#ff3b7f">
      <path d="M12 3C6.9 3 2.8 6.5 2.8 10.9c0 2.1.9 4 2.4 5.4l-1 4.1 4.2-1.4c1.1.4 2.3.6 3.6.6 5.1 0 9.2-3.5 9.2-7.9S17.1 3 12 3z" />
    </svg>
  );
}

export function BrandThread({
  brand,
  view,
  channel,
  emailBound,
  emailFrom,
  waLaunch,
  busy,
  onBack,
  onChangeChannel,
  onNod,
  onSaveDraft,
  onRewrite,
  onFillContact,
  onLogReply,
  onPrepareFollowup,
  onStopFollowup,
  onConfirmBooking,
  onConfirmHandoff,
  onSimulateDemoReply,
  onReturnToThreadFromWa,
}: {
  brand: Brand;
  view: View;
  channel: SendChannel;
  emailBound: boolean;
  emailFrom: string;
  waLaunch: WaLaunchState | null;
  busy: boolean;
  onBack: () => void;
  onChangeChannel: (ch: SendChannel) => void;
  onNod: (opts: { body: string; subject?: string; channel: SendChannel }) => Promise<void>;
  onSaveDraft: (opts: { draftSubject?: string; draftBody?: string; followupBody?: string }) => Promise<void>;
  onRewrite: () => Promise<void>;
  onFillContact: (opts: { email: string; phone: string; wechatId: string }) => Promise<void>;
  onLogReply: (snippet: string) => Promise<void>;
  onPrepareFollowup: () => Promise<void>;
  onStopFollowup: () => Promise<void>;
  onConfirmBooking: (note: string) => Promise<void>;
  onConfirmHandoff: () => Promise<void>;
  onSimulateDemoReply: () => Promise<void>;
  onReturnToThreadFromWa: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [subject, setSubject] = useState(brand.draftSubject || "");
  const [body, setBody] = useState("");
  const [contactForm, setContactForm] = useState({ email: brand.email || "", phone: brand.phone || "", wechatId: brand.wechatId || "" });
  const [replyInput, setReplyInput] = useState("");
  const [showReplyBox, setShowReplyBox] = useState(false);
  const [bookingInput, setBookingInput] = useState(brand.bookingNote || "");

  useEffect(() => {
    setEditing(false);
    setSubject(brand.draftSubject || "");
    if (view === "reply") setBody(brand.replyDraft || "");
    else if (view === "followup") setBody(brand.followupBody || "");
    else setBody(brand.draftBody || "");
    setContactForm({
      email: brand.email || "",
      phone: brand.phone || "",
      wechatId: brand.wechatId || "",
    });
    setBookingInput(brand.bookingNote || "");
    setShowReplyBox(false);
  }, [brand.id, brand.draftBody, brand.draftSubject, brand.replyDraft, brand.followupBody, brand.email, brand.phone, brand.wechatId, brand.bookingNote, view]);

  const waGate = whatsappLaunchGate({ phone: brand.phone, whatsappStatus: brand.whatsappStatus });
  const contactSubtitle = getContactSubtitle(brand);

  // 11.png — WhatsApp 拉起屏
  if (view === "wa_launch" && waLaunch) {
    return (
      <div style={{ flex: 1, display: "flex", flexDirection: "column" }} data-testid="wa-launch-screen">
        <div className="t-thread-head">
          <button type="button" className="t-back-btn" onClick={onReturnToThreadFromWa} aria-label="返回">
            ‹
          </button>
          <BrandAvatar name={brand.name} imageUrl={brand.productImageUrl} size={42} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 17, fontWeight: 800, display: "flex", alignItems: "center", gap: 6 }}>
              <span>{brand.name}</span>
              {brand.isDemo ? <span className="t-demo-tag">演示</span> : null}
            </div>
            <div className="t-thread-sub">{contactSubtitle}</div>
          </div>
        </div>

        <div className="t-wa-card">
          <ChatBubbleIcon />
          <h2 className="t-wa-title">消息已带到 WhatsApp</h2>
          <p className="t-wa-sub">需要你自己在 WhatsApp 里点发送。</p>
          {waLaunch.warnUnknown ? (
            <div className="t-wa-warn">
              <span className="t-warn-dot" style={{ borderColor: "#ff5c96", color: "#ff5c96" }}>i</span>
              <span>还不知道这个号是否开通了 WhatsApp，不要当成已开通。</span>
            </div>
          ) : null}
          <div className="t-wa-preview">{waLaunch.body}</div>
        </div>

        <div className="t-stack-btns">
          <a
            href={waLaunch.appUrl}
            className="t-btn-primary"
            data-testid="open-whatsapp-btn"
          >
            打开 WhatsApp
          </a>
          <a
            href={waLaunch.webUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="t-btn-outline"
            style={{ fontSize: 14, height: 42 }}
          >
            没拉起本机？用网页版 wa.me 打开
          </a>
          <button
            type="button"
            className="t-btn-outline"
            onClick={onReturnToThreadFromWa}
          >
            回到会话
          </button>
        </div>

        <p className="t-footer-rule" style={{ marginTop: 16 }}>
          你点头之前，一封都不会发出。
        </p>
      </div>
    );
  }

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }} data-testid="brand-thread">
      <div className="t-thread-head">
        <button type="button" className="t-back-btn" onClick={onBack} aria-label="返回已留下" data-testid="thread-back-btn">
          ‹
        </button>
        <BrandAvatar name={brand.name} imageUrl={brand.productImageUrl} size={42} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 17, fontWeight: 800, display: "flex", alignItems: "center", gap: 6 }}>
            <span>{brand.name}</span>
            {brand.isDemo ? <span className="t-demo-tag">演示</span> : null}
          </div>
          <div className="t-thread-sub">{contactSubtitle}</div>
        </div>
      </div>

      {/* 缺联系方式补全 */}
      {brand.needContact && !brand.draftBody ? (
        <div className="t-bubbles">
          <div className="t-info-card">
            <h3>官网未找到公开邮箱或电话</h3>
            <p style={{ marginBottom: 12 }}>
              系统没有编造联系方式。把你在官网或对方回复里核对到的填进来，填完再写第一封，补全前不会发出。
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <input
                className="t-input"
                placeholder="邮箱（如 partner@brand.com）"
                value={contactForm.email}
                onChange={(e) => setContactForm((f) => ({ ...f, email: e.target.value }))}
                data-testid="fill-email-input"
              />
              <input
                className="t-input"
                placeholder="手机号 / WhatsApp 号（带区号，如 +14155550123）"
                value={contactForm.phone}
                onChange={(e) => setContactForm((f) => ({ ...f, phone: e.target.value }))}
                data-testid="fill-phone-input"
              />
              <input
                className="t-input"
                placeholder="微信号（可选）"
                value={contactForm.wechatId}
                onChange={(e) => setContactForm((f) => ({ ...f, wechatId: e.target.value }))}
              />
              <button
                type="button"
                className="t-btn-primary"
                disabled={busy}
                onClick={() => onFillContact(contactForm)}
                data-testid="fill-contact-submit"
              >
                保存联系方式并起草第一封
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* 09.png 第一封等你点头 */}
      {view === "letter" && (brand.draftBody || !brand.needContact) ? (
        <>
          <div className="t-bubbles">
            <div className="t-bubble-group out">
              <span className="t-draft-pill">草稿，未发出</span>
              {editing ? (
                <div className="t-edit-box">
                  {channel === "email" ? (
                    <input
                      className="t-input"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="邮件主题"
                    />
                  ) : null}
                  <textarea
                    className="t-textarea"
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                  />
                  <div className="t-btn-row">
                    <button
                      type="button"
                      className="t-btn-outline"
                      style={{ height: 40, fontSize: 13 }}
                      onClick={() => setEditing(false)}
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      className="t-btn-primary"
                      style={{ height: 40, fontSize: 14 }}
                      disabled={busy}
                      onClick={async () => {
                        await onSaveDraft({ draftSubject: subject, draftBody: body });
                        setEditing(false);
                      }}
                    >
                      保存修改
                    </button>
                  </div>
                  <button
                    type="button"
                    className="t-btn-outline"
                    style={{ height: 38, fontSize: 13 }}
                    disabled={busy}
                    onClick={onRewrite}
                  >
                    换一版更短的
                  </button>
                </div>
              ) : (
                <div className="t-bubble-out" data-testid="draft-bubble">
                  {channel === "email" && subject ? (
                    <div className="t-bubble-subject">主题：{subject}</div>
                  ) : null}
                  {body || "（尚未生成草稿）"}
                </div>
              )}
            </div>

            {channel === "whatsapp" && !waGate.ok ? (
              <div className="t-info-card" style={{ borderColor: "rgba(255, 184, 77, 0.45)" }}>
                <p style={{ color: "#ffd084" }}>
                  暂不能拉起 WhatsApp：{waGate.reason}。
                </p>
              </div>
            ) : null}

            {channel === "whatsapp" && waGate.ok && waGate.warnUnknown ? (
              <div className="t-info-card">
                <p style={{ fontSize: 13, color: "var(--muted)" }}>
                  ⓘ 还不知道这个号是否开通了 WhatsApp，不要当成已开通。点头后会拉起本机 WhatsApp，由你自己点发送。
                </p>
              </div>
            ) : null}

            {channel === "email" && !emailBound ? (
              <div className="t-info-card">
                <p style={{ fontSize: 13, color: "var(--muted)" }}>
                  当前未绑定企业邮箱，点头后会按演练记录，不会真的发信；可在右上角菜单里绑定企业邮箱。
                </p>
              </div>
            ) : channel === "email" && emailFrom ? (
              <div style={{ textAlign: "right", fontSize: 12, color: "var(--muted)" }}>
                发件企业邮箱：{emailFrom}
              </div>
            ) : null}
          </div>

          <div className="t-stack-btns">
            <button
              type="button"
              className="t-btn-primary"
              disabled={busy || !body.trim() || (channel === "whatsapp" && !waGate.ok)}
              onClick={() => onNod({ body, subject, channel })}
              data-testid="nod-send-btn"
            >
              {channel === "whatsapp" ? "点头，带到 WhatsApp" : "点头，用企业邮箱发出"}
            </button>
            <div className="t-btn-row">
              <button
                type="button"
                className="t-btn-outline"
                onClick={() => onChangeChannel(channel === "email" ? "whatsapp" : "email")}
                data-testid="switch-channel-btn"
              >
                {channel === "email" ? "切到 WhatsApp" : "切回企业邮箱"}
              </button>
              <button
                type="button"
                className="t-btn-outline"
                onClick={() => setEditing((v) => !v)}
                data-testid="edit-draft-btn"
              >
                {editing ? "收起编辑" : "改一改"}
              </button>
            </div>
          </div>
        </>
      ) : null}

      {/* 等待回复 */}
      {view === "waiting" ? (
        <>
          <div className="t-bubbles">
            <div className="t-bubble-group out">
              <div className="t-bubble-out">
                {brand.draftSubject ? (
                  <div className="t-bubble-subject">主题：{brand.draftSubject}</div>
                ) : null}
                {brand.draftBody}
              </div>
              <span className="t-sent-caption">
                {brand.sendStatus === "wa_ready"
                  ? "已带到 WhatsApp（由你发送）"
                  : brand.dryRun
                    ? "已点头（演练记录，未真实发信）"
                    : "已发出"}
              </span>
            </div>

            {showReplyBox ? (
              <div className="t-edit-box">
                <textarea
                  className="t-textarea"
                  placeholder="贴上对方回复的原文…"
                  value={replyInput}
                  onChange={(e) => setReplyInput(e.target.value)}
                />
                <div className="t-btn-row">
                  <button
                    type="button"
                    className="t-btn-outline"
                    style={{ height: 40, fontSize: 13 }}
                    onClick={() => setShowReplyBox(false)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="t-btn-primary"
                    style={{ height: 40, fontSize: 14 }}
                    disabled={busy || !replyInput.trim()}
                    onClick={async () => {
                      await onLogReply(replyInput);
                      setReplyInput("");
                      setShowReplyBox(false);
                    }}
                  >
                    登记回复并起草下一句
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="t-stack-btns">
            <button
              type="button"
              className="t-btn-primary"
              onClick={() => setShowReplyBox(true)}
            >
              对方回复了，登记原文
            </button>
            <div className="t-btn-row">
              <button
                type="button"
                className="t-btn-outline"
                disabled={busy}
                onClick={onPrepareFollowup}
              >
                准备跟进稿
              </button>
              {brand.isDemo ? (
                <button
                  type="button"
                  className="t-btn-outline"
                  disabled={busy}
                  onClick={onSimulateDemoReply}
                >
                  模拟对方回复
                </button>
              ) : (
                <button type="button" className="t-btn-outline" onClick={onBack}>
                  回到已留下
                </button>
              )}
            </div>
          </div>
        </>
      ) : null}

      {/* 10.png 对方回复了，下一句等你点头 */}
      {view === "reply" ? (
        <>
          <div className="t-bubbles">
            {brand.draftBody ? (
              <div className="t-bubble-group out">
                <div className="t-bubble-out">{brand.draftBody}</div>
                <span className="t-sent-caption">已发出</span>
              </div>
            ) : null}

            <div className="t-bubble-group in">
              <div className="t-bubble-in" data-testid="incoming-reply-bubble">
                {brand.replySnippet || "对方已回复。"}
              </div>
            </div>

            <div className="t-bubble-group out">
              <span className="t-draft-pill">草稿，未发出</span>
              {editing ? (
                <div className="t-edit-box">
                  <textarea
                    className="t-textarea"
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                  />
                  <button
                    type="button"
                    className="t-btn-outline"
                    style={{ height: 38, fontSize: 13 }}
                    onClick={() => setEditing(false)}
                  >
                    完成编辑
                  </button>
                </div>
              ) : (
                <div className="t-bubble-out" data-testid="reply-draft-bubble">
                  {body}
                </div>
              )}
            </div>
          </div>

          <div className="t-stack-btns">
            <button
              type="button"
              className="t-btn-primary"
              disabled={busy || !body.trim()}
              onClick={() => onNod({ body, subject: brand.draftSubject || `回复：${brand.name}`, channel })}
              data-testid="nod-reply-btn"
            >
              点头发出
            </button>
            <button
              type="button"
              className="t-btn-outline"
              onClick={() => setEditing((v) => !v)}
            >
              {editing ? "收起编辑" : "改一改"}
            </button>
          </div>
        </>
      ) : null}

      {/* 跟进稿等你点头 */}
      {view === "followup" ? (
        <>
          <div className="t-bubbles">
            {brand.draftBody ? (
              <div className="t-bubble-group out">
                <div className="t-bubble-out">{brand.draftBody}</div>
                <span className="t-sent-caption">已发出</span>
              </div>
            ) : null}
            <div className="t-bubble-group out">
              <span className="t-draft-pill">跟进草稿，未发出</span>
              {editing ? (
                <div className="t-edit-box">
                  <textarea
                    className="t-textarea"
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                  />
                  <button
                    type="button"
                    className="t-btn-primary"
                    style={{ height: 40, fontSize: 14 }}
                    disabled={busy}
                    onClick={async () => {
                      await onSaveDraft({ followupBody: body });
                      setEditing(false);
                    }}
                  >
                    保存跟进稿
                  </button>
                </div>
              ) : (
                <div className="t-bubble-out">{body}</div>
              )}
            </div>
          </div>

          <div className="t-stack-btns">
            <button
              type="button"
              className="t-btn-primary"
              disabled={busy || !body.trim()}
              onClick={() => onNod({ body, subject: brand.draftSubject || `跟进：${brand.name}`, channel })}
            >
              点头发出跟进
            </button>
            <div className="t-btn-row">
              <button type="button" className="t-btn-outline" onClick={() => setEditing((v) => !v)}>
                改一改
              </button>
              <button type="button" className="t-btn-outline" disabled={busy} onClick={onStopFollowup}>
                先不跟进
              </button>
            </div>
          </div>
        </>
      ) : null}

      {/* 约时间 / 交接 */}
      {view === "book" ? (
        <>
          <div className="t-bubbles">
            <div className="t-info-card">
              <h3>确认约定时间</h3>
              <p style={{ marginBottom: 12 }}>
                确认约好的时间后，会生成给后续提案的交接说明。
              </p>
              <input
                className="t-input"
                placeholder="例如：周四下午 3 点"
                value={bookingInput}
                onChange={(e) => setBookingInput(e.target.value)}
              />
            </div>
          </div>
          <button
            type="button"
            className="t-btn-primary"
            disabled={busy}
            onClick={() => onConfirmBooking(bookingInput)}
          >
            确认已约上
          </button>
        </>
      ) : null}

      {view === "handoff" ? (
        <>
          <div className="t-bubbles">
            <div className="t-info-card">
              <h3>交接说明</h3>
              <p style={{ whiteSpace: "pre-wrap" }}>
                {brand.handoffBrief || `品牌：${brand.name}\n约定时间：${brand.bookingNote || "待确认"}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="t-btn-primary"
            disabled={busy || brand.sendStatus === "handed_off"}
            onClick={onConfirmHandoff}
          >
            {brand.sendStatus === "handed_off" ? "已确认交接" : "确认交接"}
          </button>
        </>
      ) : null}

      <p className="t-footer-rule">你点头之前，一封都不会发出。</p>
    </div>
  );
}
