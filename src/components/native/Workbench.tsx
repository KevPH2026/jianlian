"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import type { Brand, DeskItem, DeskPayload, RunPayload, SendChannel, View } from "./types";
import { OpeningScreen, TinderDeck } from "./TinderDeck";
import { MatchOverlay } from "./MatchOverlay";
import { KeptList } from "./KeptList";
import { BrandThread, type WaLaunchState } from "./BrandThread";
import { toast, ToastHost } from "./toast";

type HistoryEntry = {
  brand: Brand;
  idx: number;
  action: "keep" | "drop" | "priority";
};

export function Workbench() {
  const { data: session } = useSession();
  const isAdmin = (session?.user as { role?: string } | undefined)?.role === "ADMIN";

  const [view, setView] = useState<View>("start");
  const [showOpening, setShowOpening] = useState(false);
  const [query, setQuery] = useState("");
  const [searchStatus, setSearchStatus] = useState("正在看官网，核对联系方式…");
  const [run, setRun] = useState<RunPayload | null>(null);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [idx, setIdx] = useState(0);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [undoToast, setUndoToast] = useState(false);
  const [matchedBrand, setMatchedBrand] = useState<{ brand: Brand; isPriority: boolean } | null>(null);

  const [desk, setDesk] = useState<DeskPayload | null>(null);
  const [deskLoading, setDeskLoading] = useState(true);

  const [currentBrand, setCurrentBrand] = useState<Brand | null>(null);
  const [channel, setChannel] = useState<SendChannel>("email");
  const [waLaunch, setWaLaunch] = useState<WaLaunchState | null>(null);

  const [emailBound, setEmailBound] = useState(false);
  const [emailFrom, setEmailFrom] = useState("");
  const [smtpOpen, setSmtpOpen] = useState(false);
  const [smtpCanBind, setSmtpCanBind] = useState(false);
  const [smtpForm, setSmtpForm] = useState({
    host: "",
    port: "587",
    user: "",
    pass: "",
    from: "",
    secure: false,
  });

  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const undoTimerRef = useRef<number | null>(null);
  const searchTimerRef = useRef<number | null>(null);

  const loadDesk = useCallback(async () => {
    setDeskLoading(true);
    try {
      const res = await fetch("/api/outreach/desk");
      if (res.ok) {
        const data = (await res.json()) as DeskPayload;
        setDesk(data);
      }
    } finally {
      setDeskLoading(false);
    }
  }, []);

  const loadChannels = useCallback(async () => {
    const res = await fetch("/api/outreach/channels");
    if (!res.ok) return;
    const data = await res.json();
    setEmailBound(Boolean(data.email?.bound));
    setEmailFrom(data.email?.from || "");
  }, []);

  const loadSmtp = useCallback(async () => {
    const res = await fetch("/api/outreach/smtp");
    if (!res.ok) return;
    const data = await res.json();
    setSmtpCanBind(Boolean(data.canBind));
    setSmtpForm({
      host: data.host || "",
      port: data.port || "587",
      user: data.user || "",
      pass: "",
      from: data.from || "",
      secure: Boolean(data.secure),
    });
  }, []);

  useEffect(() => {
    loadDesk();
    loadChannels();
    loadSmtp();
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    };
  }, [loadDesk, loadChannels, loadSmtp]);

  const totalKeptCount = useMemo(() => {
    if (!desk) return brands.filter((b) => b.decision === "keep").length;
    const c = desk.counts;
    return c.reply + c.followup + c.nod + c.waiting + c.needContact + c.booked + c.handedOff;
  }, [desk, brands]);

  const roundKeptCount = useMemo(() => {
    return brands.filter((b) => b.decision === "keep").length;
  }, [brands]);

  async function startBatch(input: string) {
    const q = input.trim();
    if (!q || busy) return;
    setQuery(q);
    setView("searching");
    setBusy(true);
    setSearchStatus("正在看官网，提取产品图与公开联系方式…");
    if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    searchTimerRef.current = window.setTimeout(() => {
      setSearchStatus("正在去重并整理第一封草稿…");
    }, 1500);

    try {
      const res = await fetch("/api/outreach/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: q }),
      });
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast(err.error || "没能开始这一轮");
        setView("start");
        return;
      }
      const data = (await res.json()) as RunPayload;
      setRun(data);
      const list = data.brands || [];
      setBrands(list);
      setIdx(0);
      setHistory([]);
      setMatchedBrand(null);
      setUndoToast(false);

      if (list.length === 0) {
        toast(data.notice || "这一轮没有找到可划的品牌");
        setView("start");
      } else {
        setShowOpening(true);
        setView("swipe");
      }
      loadDesk();
    } catch {
      toast("网络异常，请重试");
      setView("start");
    } finally {
      setBusy(false);
    }
  }

  function viewForBrand(b: Brand): View {
    if (b.sendStatus === "handed_off") return "handoff";
    if (b.sendStatus === "booked") return "book";
    if (b.sendStatus === "replied" && b.replyDraft) return "reply";
    if (b.sendStatus === "followup" && b.followupBody) return "followup";
    if (b.sendStatus === "waiting" || b.sendStatus === "sent" || b.sendStatus === "wa_ready") {
      return "waiting";
    }
    return "letter";
  }

  async function openBrandById(brandId: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/outreach/brand/${brandId}`);
      if (!res.ok) {
        toast("没能打开这个品牌");
        return;
      }
      const b = (await res.json()) as Brand;
      setCurrentBrand(b);
      setChannel(b.sendChannel === "whatsapp" ? "whatsapp" : !b.email && b.phone ? "whatsapp" : "email");
      setWaLaunch(null);
      setMatchedBrand(null);
      setView(viewForBrand(b));
    } finally {
      setBusy(false);
    }
  }

  async function handleSwipeDecision(brand: Brand, action: "keep" | "drop" | "priority") {
    if (busy) return;
    setBusy(true);
    setUndoToast(false);
    try {
      const apiDecision = action === "drop" ? "drop" : "keep";
      const res = await fetch("/api/outreach/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandId: brand.id,
          decision: apiDecision,
          priority: action === "priority",
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast(err.error || "操作失败");
        return;
      }
      const updated = await res.json();
      const updatedBrand: Brand = {
        ...brand,
        decision: updated.decision,
        draftSubject: updated.draftSubject ?? brand.draftSubject,
        draftBody: updated.draftBody ?? brand.draftBody,
        sendStatus: updated.sendStatus ?? brand.sendStatus,
        sortOrder: updated.sortOrder ?? brand.sortOrder,
      };

      setBrands((prev) => prev.map((b) => (b.id === brand.id ? updatedBrand : b)));
      setHistory((prev) => [...prev, { brand, idx, action }]);

      const nextIdx = idx + 1;
      setIdx(nextIdx);
      loadDesk();

      if (action === "keep" || action === "priority") {
        setMatchedBrand({ brand: updatedBrand, isPriority: action === "priority" });
      } else if (nextIdx >= brands.length) {
        setView("summary");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleUndo() {
    if (busy || history.length === 0) return;
    const last = history[history.length - 1];
    setBusy(true);
    try {
      await fetch("/api/outreach/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brandId: last.brand.id, decision: "undo" }),
      });
      setHistory((prev) => prev.slice(0, -1));
      setBrands((prev) =>
        prev.map((b) => (b.id === last.brand.id ? { ...b, decision: null } : b))
      );
      setIdx(last.idx);
      setMatchedBrand(null);
      setShowOpening(false);
      setView("swipe");
      setUndoToast(true);
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = window.setTimeout(() => setUndoToast(false), 2600);
      loadDesk();
    } finally {
      setBusy(false);
    }
  }

  function handleContinueAfterMatch() {
    setMatchedBrand(null);
    if (idx >= brands.length) {
      setView("summary");
    } else {
      setView("swipe");
    }
  }

  async function handleNod(opts: { body: string; subject?: string; channel: SendChannel }) {
    if (!currentBrand || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/outreach/nod", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandId: currentBrand.id,
          body: opts.body,
          subject: opts.subject,
          channel: opts.channel,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "没能发出");
        return;
      }

      if (opts.channel === "whatsapp" && data.whatsappLaunch) {
        setWaLaunch({
          appUrl: data.whatsappLaunch.appUrl,
          webUrl: data.whatsappLaunch.webUrl,
          warnUnknown: Boolean(data.whatsappLaunch.warnUnknown),
          body: opts.body,
        });
        setCurrentBrand((prev) => (prev ? { ...prev, sendStatus: data.sendStatus || "wa_ready" } : prev));
        setView("wa_launch");
        loadDesk();
        return;
      }

      toast(data.message || "已点头发出");
      const freshRes = await fetch(`/api/outreach/brand/${currentBrand.id}`);
      if (freshRes.ok) {
        const fresh = (await freshRes.json()) as Brand;
        setCurrentBrand(fresh);
        setView(viewForBrand(fresh));
      } else {
        setView("waiting");
      }
      loadDesk();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveDraft(opts: { draftSubject?: string; draftBody?: string; followupBody?: string }) {
    if (!currentBrand || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/outreach/brand/${currentBrand.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
      });
      if (!res.ok) {
        toast("保存失败");
        return;
      }
      const data = await res.json();
      setCurrentBrand((prev) =>
        prev
          ? {
              ...prev,
              draftSubject: data.draftSubject ?? prev.draftSubject,
              draftBody: data.draftBody ?? prev.draftBody,
              followupBody: data.followupBody ?? prev.followupBody,
            }
          : prev
      );
      toast("已保存草稿");
    } finally {
      setBusy(false);
    }
  }

  async function handleRewrite() {
    if (!currentBrand || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/outreach/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brandId: currentBrand.id }),
      });
      if (!res.ok) {
        toast("重写失败");
        return;
      }
      const data = await res.json();
      setCurrentBrand((prev) =>
        prev ? { ...prev, draftBody: data.draftBody, draftSubject: data.draftSubject } : prev
      );
      toast("已换一版更短的");
    } finally {
      setBusy(false);
    }
  }

  async function handleFillContact(opts: { email: string; phone: string; wechatId: string }) {
    if (!currentBrand || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/outreach/brand/${currentBrand.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "fillContact", ...opts }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "补全失败");
        return;
      }
      setCurrentBrand(data as Brand);
      setChannel(!data.email && data.phone ? "whatsapp" : "email");
      setView("letter");
      toast("已补全联系方式并起草第一封");
      loadDesk();
    } finally {
      setBusy(false);
    }
  }

  async function handleLogReply(snippet: string) {
    if (!currentBrand || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/outreach/brand/${currentBrand.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logReply", snippet }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "登记失败");
        return;
      }
      setCurrentBrand(data as Brand);
      setView("reply");
      loadDesk();
    } finally {
      setBusy(false);
    }
  }

  async function handlePrepareFollowup() {
    if (!currentBrand || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/outreach/brand/${currentBrand.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "prepareFollowup" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "准备跟进稿失败");
        return;
      }
      setCurrentBrand(data as Brand);
      setView("followup");
      loadDesk();
    } finally {
      setBusy(false);
    }
  }

  async function handleStopFollowup() {
    if (!currentBrand || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/outreach/brand/${currentBrand.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "stopFollowup" }),
      });
      if (res.ok) {
        setCurrentBrand((prev) => (prev ? { ...prev, sendStatus: "waiting", followupBody: "" } : prev));
        setView("waiting");
        loadDesk();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmBooking(note: string) {
    if (!currentBrand || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/outreach/brand/${currentBrand.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirmBooking", bookingNote: note }),
      });
      if (res.ok) {
        const data = await res.json();
        setCurrentBrand((prev) =>
          prev ? { ...prev, sendStatus: "booked", bookingNote: data.bookingNote, handoffBrief: data.handoffBrief } : prev
        );
        setView("handoff");
        loadDesk();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmHandoff() {
    if (!currentBrand || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/outreach/brand/${currentBrand.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirmHandoff" }),
      });
      if (res.ok) {
        setCurrentBrand((prev) => (prev ? { ...prev, sendStatus: "handed_off" } : prev));
        toast("已确认交接");
        loadDesk();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSimulateDemo(action: "reply" | "followup") {
    setBusy(true);
    try {
      const res = await fetch("/api/outreach/pending", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "先对一个演示品牌点头，再模拟回复");
        return;
      }
      toast(action === "reply" ? "已模拟对方回复（演示）" : "已模拟跟进稿（演示）");
      await loadDesk();
      if (data.brandId) {
        await openBrandById(data.brandId);
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveSmtp() {
    setBusy(true);
    try {
      const res = await fetch("/api/outreach/smtp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(smtpForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || "保存企业邮箱失败");
        return;
      }
      toast("企业邮箱已保存");
      setSmtpOpen(false);
      loadChannels();
      loadSmtp();
    } finally {
      setBusy(false);
    }
  }

  const isThreadView = ["letter", "waiting", "reply", "followup", "book", "handoff", "wa_launch"].includes(view);
  const activeSwipeBrand = brands[idx] || null;
  const nextSwipeBrand = brands[idx + 1] || null;
  const showBottomTabs = !isThreadView && !matchedBrand && !(view === "swipe" && showOpening) && view !== "searching";

  return (
    <div className="t-shell">
      <ToastHost />

      {/* 顶栏（会话页有自己的顶栏） */}
      {!isThreadView ? (
        <header className="t-top">
          <div className="t-top-left">
            <button
              type="button"
              className="t-logo"
              onClick={() => {
                setMatchedBrand(null);
                setView("start");
              }}
            >
              建联
            </button>
            {view === "desk" ? <span className="t-top-title">已留下</span> : null}
          </div>

          <div className="t-top-right">
            {view !== "desk" && !matchedBrand ? (
              <button
                type="button"
                className="t-kept-pill"
                onClick={() => {
                  setMatchedBrand(null);
                  setShowOpening(false);
                  setView("desk");
                  loadDesk();
                }}
                data-testid="top-kept-pill"
              >
                <span>已留下</span>
                <span>{totalKeptCount}</span>
              </button>
            ) : null}
            <button
              type="button"
              className="t-icon-btn"
              onClick={() => setMenuOpen(true)}
              aria-label="更多"
              data-testid="top-menu-btn"
            >
              ···
            </button>
          </div>
        </header>
      ) : null}

      {/* 1. 进料 / 开始页 */}
      {view === "start" ? (
        <div className="t-intake" data-testid="intake-screen">
          <div>
            <h1 className="t-intake-h1">
              贴官网或名单，
              <br />
              我帮你先挑一轮。
            </h1>
            <p className="t-intake-sub" style={{ marginTop: 8 }}>
              贴品牌官网网址（如 allbirds.com）、贴名单、或说想找哪类品牌。留下不等于发出，你点头前不会发一封。
            </p>
          </div>

          <textarea
            className="t-textarea"
            placeholder="贴官网网址（多个用空格或换行隔开）、贴名单，或说想找什么样的 DTC 品牌…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            data-testid="intake-textarea"
          />

          <div className="t-quick-chips">
            <button
              type="button"
              className="t-quick-chip"
              onClick={() => startBatch("演示：北美宠物独立站品牌")}
              data-testid="intake-demo-btn"
            >
              先用演示品牌划一轮
            </button>
            <button
              type="button"
              className="t-quick-chip"
              onClick={() => setQuery("allbirds.com")}
            >
              填入 allbirds.com
            </button>
            {brands.length > 0 && idx < brands.length ? (
              <button
                type="button"
                className="t-quick-chip"
                onClick={() => {
                  setShowOpening(false);
                  setView("swipe");
                }}
              >
                继续当前这一轮（剩 {brands.length - idx} 个）
              </button>
            ) : null}
          </div>

          <button
            type="button"
            className="t-btn-primary"
            disabled={busy || !query.trim()}
            onClick={() => startBatch(query)}
            data-testid="intake-submit-btn"
          >
            开始看官网
          </button>
        </div>
      ) : null}

      {/* 2. 搜索 / 核对中 */}
      {view === "searching" ? (
        <div className="t-done">
          <div className="t-empty-outline">
            <span className="t-empty-outline-star">✦</span>
          </div>
          <h2 className="t-done-h1" style={{ fontSize: 24 }}>正在看官网</h2>
          <p className="t-done-note">{searchStatus}</p>
        </div>
      ) : null}

      {/* 3. 开场屏 01.png */}
      {view === "swipe" && showOpening && activeSwipeBrand && !matchedBrand ? (
        <OpeningScreen
          totalCount={brands.length}
          brand={activeSwipeBrand}
          onStart={() => setShowOpening(false)}
        />
      ) : null}

      {/* 4. 叠卡划一划 02.png - 06.png, 13.png */}
      {view === "swipe" && !showOpening && activeSwipeBrand && !matchedBrand ? (
        <TinderDeck
          brand={activeSwipeBrand}
          nextBrand={nextSwipeBrand}
          canUndo={history.length > 0}
          undoToast={undoToast}
          busy={busy}
          onKeep={(b) => handleSwipeDecision(b, "keep")}
          onDrop={(b) => handleSwipeDecision(b, "drop")}
          onPriority={(b) => handleSwipeDecision(b, "priority")}
          onUndo={handleUndo}
        />
      ) : null}

      {/* 5. 配上了 07.png */}
      {matchedBrand ? (
        <MatchOverlay
          brand={matchedBrand.brand}
          isPriority={matchedBrand.isPriority}
          onOpenFirstLetter={() => openBrandById(matchedBrand.brand.id)}
          onContinue={handleContinueAfterMatch}
        />
      ) : null}

      {/* 6. 这一轮看完了 12.png */}
      {(view === "summary" || (view === "swipe" && !activeSwipeBrand && !matchedBrand)) ? (
        <div className="t-done" data-testid="round-done-screen">
          <div className="t-empty-outline">
            <span className="t-empty-outline-star">✦</span>
          </div>
          <h1 className="t-done-h1">今天这一轮看完了</h1>
          <p className="t-done-sub">
            <span className="t-sparkle">✦</span> 我已经备好下一轮
          </p>
          <p className="t-done-note">
            这一轮留下 {roundKeptCount} 个，第一封都在等你点头。
          </p>
          <div className="t-stack-btns" style={{ maxWidth: 330 }}>
            <button
              type="button"
              className="t-btn-primary"
              onClick={() => {
                setQuery("");
                setView("start");
              }}
              data-testid="round-new-btn"
            >
              开一轮新的
            </button>
            <button
              type="button"
              className="t-btn-outline"
              onClick={() => {
                setView("desk");
                loadDesk();
              }}
              data-testid="round-goto-kept-btn"
            >
              去看已留下
            </button>
          </div>
        </div>
      ) : null}

      {/* 7. 已留下 Tab 08-send.png */}
      {view === "desk" ? (
        <KeptList
          desk={desk}
          loading={deskLoading}
          onOpenItem={(item: DeskItem) => openBrandById(item.brandId)}
          onGoSwipe={() => {
            if (brands.length > 0 && idx < brands.length) {
              setShowOpening(false);
              setView("swipe");
            } else {
              setView("start");
            }
          }}
        />
      ) : null}

      {/* 8. 品牌会话 & WhatsApp 拉起 09.png - 11.png */}
      {isThreadView && currentBrand ? (
        <BrandThread
          brand={currentBrand}
          view={view}
          channel={channel}
          emailBound={emailBound}
          emailFrom={emailFrom}
          waLaunch={waLaunch}
          busy={busy}
          onBack={() => {
            setWaLaunch(null);
            setView("desk");
            loadDesk();
          }}
          onChangeChannel={setChannel}
          onNod={handleNod}
          onSaveDraft={handleSaveDraft}
          onRewrite={handleRewrite}
          onFillContact={handleFillContact}
          onLogReply={handleLogReply}
          onPrepareFollowup={handlePrepareFollowup}
          onStopFollowup={handleStopFollowup}
          onConfirmBooking={handleConfirmBooking}
          onConfirmHandoff={handleConfirmHandoff}
          onSimulateDemoReply={() => handleSimulateDemo("reply")}
          onReturnToThreadFromWa={() => {
            setWaLaunch(null);
            setView("waiting");
          }}
        />
      ) : null}

      {/* 底部双 Tab：划一划 / 已留下 */}
      {showBottomTabs ? (
        <>
          <nav className="t-tabs" aria-label="主导航">
            <button
              type="button"
              className={`t-tab ${view !== "desk" ? "active" : ""}`}
              onClick={() => {
                if (brands.length > 0 && idx < brands.length) {
                  setShowOpening(false);
                  setView("swipe");
                } else if (brands.length > 0 && idx >= brands.length) {
                  setView("summary");
                } else {
                  setView("start");
                }
              }}
              data-testid="tab-swipe"
            >
              划一划
            </button>
            <button
              type="button"
              className={`t-tab ${view === "desk" ? "active" : ""}`}
              onClick={() => {
                setView("desk");
                loadDesk();
              }}
              data-testid="tab-kept"
            >
              <span>已留下</span>
              {totalKeptCount > 0 ? <span className="t-tab-badge">{totalKeptCount}</span> : null}
            </button>
          </nav>
          {view === "desk" || view === "summary" ? (
            <p className="t-footer-rule">你点头之前，一封都不会发出。</p>
          ) : null}
        </>
      ) : null}

      {/* 更多菜单抽屉 */}
      {menuOpen ? (
        <div className="t-menu-backdrop" onClick={() => setMenuOpen(false)}>
          <div className="t-menu-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="t-menu-head">
              <span>建联菜单</span>
              <button type="button" onClick={() => setMenuOpen(false)}>关闭</button>
            </div>

            <button
              type="button"
              className="t-menu-item"
              onClick={() => {
                setMenuOpen(false);
                setMatchedBrand(null);
                setView("start");
              }}
            >
              <span>换一批 · 贴官网或名单</span>
              <small>开始新一轮</small>
            </button>

            <button
              type="button"
              className="t-menu-item"
              onClick={() => {
                setMenuOpen(false);
                setSmtpOpen(true);
              }}
            >
              <span>企业邮箱设置</span>
              <small>{emailBound ? `已绑定 ${emailFrom || ""}` : "未绑定"}</small>
            </button>

            {isAdmin ? (
              <Link href="/users" className="t-menu-item" onClick={() => setMenuOpen(false)}>
                <span>团队成员与账号</span>
                <small>/users</small>
              </Link>
            ) : null}

            <button
              type="button"
              className="t-menu-item"
              onClick={() => {
                setMenuOpen(false);
                handleSimulateDemo("reply");
              }}
            >
              <span>演示：模拟对方回复</span>
              <small>仅演示</small>
            </button>

            <button
              type="button"
              className="t-menu-item"
              onClick={() => {
                setMenuOpen(false);
                handleSimulateDemo("followup");
              }}
            >
              <span>演示：模拟到点跟进</span>
              <small>仅演示</small>
            </button>

            <button
              type="button"
              className="t-menu-item"
              onClick={() => signOut({ callbackUrl: "/login" })}
            >
              <span>退出登录</span>
              <small>{session?.user?.email || ""}</small>
            </button>
          </div>
        </div>
      ) : null}

      {/* 企业邮箱 SMTP 弹窗 */}
      {smtpOpen ? (
        <div className="t-menu-backdrop" onClick={() => setSmtpOpen(false)}>
          <div className="t-menu-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="t-menu-head">
              <span>企业邮箱（SMTP）</span>
              <button type="button" onClick={() => setSmtpOpen(false)}>关闭</button>
            </div>
            {smtpCanBind ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <input
                  className="t-input"
                  placeholder="SMTP 主机（如 smtp.exmail.qq.com）"
                  value={smtpForm.host}
                  onChange={(e) => setSmtpForm((f) => ({ ...f, host: e.target.value }))}
                />
                <input
                  className="t-input"
                  placeholder="端口（465 或 587）"
                  value={smtpForm.port}
                  onChange={(e) => setSmtpForm((f) => ({ ...f, port: e.target.value }))}
                />
                <input
                  className="t-input"
                  placeholder="登录账号"
                  value={smtpForm.user}
                  onChange={(e) => setSmtpForm((f) => ({ ...f, user: e.target.value }))}
                />
                <input
                  className="t-input"
                  type="password"
                  placeholder="密码 / 授权码（留空表示不改）"
                  value={smtpForm.pass}
                  onChange={(e) => setSmtpForm((f) => ({ ...f, pass: e.target.value }))}
                />
                <input
                  className="t-input"
                  placeholder="发件人地址（如 kevin@company.com）"
                  value={smtpForm.from}
                  onChange={(e) => setSmtpForm((f) => ({ ...f, from: e.target.value }))}
                />
                <button type="button" className="t-btn-primary" disabled={busy} onClick={saveSmtp}>
                  保存企业邮箱
                </button>
              </div>
            ) : (
              <p style={{ fontSize: 14, color: "var(--muted)", margin: "6px 0 12px" }}>
                {emailBound
                  ? `管理员已为你绑定企业邮箱：${emailFrom}`
                  : "当前账号尚未绑定企业邮箱，请联系管理员在 /users 页面绑定。"}
              </p>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
