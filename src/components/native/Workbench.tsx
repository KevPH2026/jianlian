"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import type { Brand, DeskItem, DeskPayload, PendingItem, RunPayload, SendChannel, View } from "./types";
import { BrandFacts } from "./BrandFacts";
import { ConversationBoard } from "./ConversationBoard";
import { DeskHome } from "./DeskHome";
import { toast, ToastHost } from "./toast";
import { buildWhatsAppLaunchUrls, whatsappLaunchGate } from "@/lib/outreach/channels";

function bodyToHtml(body: string) {
  return body
    .split(/\n\n+/)
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join("");
}

function htmlToBody(html: string) {
  const tmp = html
    .replace(/<div><br><\/div>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"');
  return tmp.replace(/\n{3,}/g, "\n\n").trim();
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
}

const ARROW_L = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </svg>
);
const ARROW_R = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
const MARK_DROP = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
  </svg>
);
const MARK_KEEP = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

export function Workbench() {
  const { data: session } = useSession();
  const [view, setView] = useState<View>("start");
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<PendingItem[]>([]);
  const [desk, setDesk] = useState<DeskPayload | null>(null);
  const [deskReady, setDeskReady] = useState(false);
  const [smtpOpen, setSmtpOpen] = useState(false);
  const [smtpCanBind, setSmtpCanBind] = useState(false);
  const [smtpForm, setSmtpForm] = useState({ host: "", port: "587", user: "", pass: "", from: "", secure: false });
  const [replyPaste, setReplyPaste] = useState("");
  const [run, setRun] = useState<RunPayload | null>(null);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [idx, setIdx] = useState(0);
  const [history, setHistory] = useState<{ id: string; decision: "keep" | "drop" }[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftHtml, setDraftHtml] = useState("");
  const [busy, setBusy] = useState(false);
  const [mcpOpen, setMcpOpen] = useState(false);
  const [mcpUrl, setMcpUrl] = useState("");
  const [mcpSaved, setMcpSaved] = useState(false);
  const [emailBound, setEmailBound] = useState(false);
  const [emailFrom, setEmailFrom] = useState("");
  const [channel, setChannel] = useState<SendChannel>("email");
  const [waLaunch, setWaLaunch] = useState<{
    appUrl: string;
    webUrl: string;
    warnUnknown: boolean;
  } | null>(null);
  const [notice, setNotice] = useState("");
  const [searchStatus, setSearchStatus] = useState("正在核对");
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ x0: number; active: boolean }>({ x0: 0, active: false });
  const searchTimer = useRef<number | null>(null);

  const current = useMemo(
    () => brands.find((b) => b.id === currentId) || null,
    [brands, currentId]
  );

  const loadPending = useCallback(async () => {
    const res = await fetch("/api/outreach/pending");
    if (!res.ok) return;
    const data = await res.json();
    setPending(data.items || []);
  }, []);

  const loadDesk = useCallback(async () => {
    const res = await fetch("/api/outreach/desk");
    if (!res.ok) {
      setDeskReady(true);
      return;
    }
    const data = (await res.json()) as DeskPayload;
    setDesk(data);
    setDeskReady(true);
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

  const loadChannels = useCallback(async () => {
    const res = await fetch("/api/outreach/channels");
    if (!res.ok) return;
    const data = await res.json();
    setEmailBound(Boolean(data.email?.bound));
    setEmailFrom(data.email?.from || "");
  }, []);

  const loadMcp = useCallback(async () => {
    const res = await fetch("/api/outreach/mcp");
    if (!res.ok) return;
    const data = await res.json();
    setMcpSaved(Boolean(data.connected && data.live === false && data.endpointUrl));
    // connected address saved but not live — show as saved note only when live would be true; product rule: don't show 已接上 unless truly connected
    setMcpSaved(false);
    if (data.live) setMcpSaved(true);
  }, []);

  useEffect(() => {
    loadPending();
    loadDesk();
    loadMcp();
    loadChannels();
    loadSmtp();
  }, [loadPending, loadDesk, loadMcp, loadChannels, loadSmtp]);

  useEffect(() => {
    return () => {
      if (searchTimer.current) window.clearTimeout(searchTimer.current);
    };
  }, []);

  async function startSearch(input: string) {
    const q = input.trim();
    if (!q || busy) return;
    setQuery(q);
    setView("searching");
    setBusy(true);
    setNotice("");
    const looksSites =
      !q.includes("@") &&
      q
        .split(/[\s,，;；、]+/)
        .filter(Boolean)
        .every((t) => /^(?:https?:\/\/)?(?:www\.)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[\/?#]\S*)?$/i.test(t));
    const looksList = !looksSites && (/@|,|\t|\n/.test(q) || /公司|邮箱|姓名/.test(q));
    const steps = looksSites
      ? ["在打开你贴的官网，读页面上写出的联系方式", "没找到的标成待补全"]
      : looksList
      ? ["在核对贴进来的名单", "给先谈的品牌写第一封"]
      : ["在公开网页里找品牌官网", "打开官网，读页面上写出的邮箱、手机、微信、WhatsApp 和社媒"];
    setSearchStatus(steps[0]);
    let stepIdx = 0;
    const tick = window.setInterval(() => {
      stepIdx += 1;
      if (steps[stepIdx]) setSearchStatus(steps[stepIdx]);
    }, 700);
    await new Promise((r) => {
      searchTimer.current = window.setTimeout(r, 1400);
    });
    window.clearInterval(tick);
    try {
      const res = await fetch("/api/outreach/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: q }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "开始失败");
        setView("start");
        return;
      }
      setRun(data);
      setBrands(data.brands || []);
      setNotice(data.notice || "");
      setIdx(0);
      setHistory([]);
      if (!data.brands?.length) {
        setView("empty");
      } else {
        setCurrentId(data.focusBrandId || data.brands[0]?.id || null);
        setView("board");
        void loadDesk();
      }
    } catch {
      toast("网络出错");
      setView("start");
    } finally {
      setBusy(false);
    }
  }

  function openLetter(brand: Brand) {
    setCurrentId(brand.id);
    setEditing(false);
    if (brand.sendStatus === "replied") {
      setDraftHtml(bodyToHtml(brand.replyDraft || ""));
      setView("reply");
    } else if (brand.sendStatus === "followup") {
      setDraftHtml(bodyToHtml(brand.followupBody || ""));
      setView("followup");
    } else if (brand.sendStatus === "booked" || brand.sendStatus === "handed_off") {
      setDraftHtml(bodyToHtml(brand.handoffBrief || ""));
      setView("handoff");
    } else if (brand.sendStatus === "wa_ready") {
      setDraftHtml(bodyToHtml(brand.draftBody || ""));
      const gate = whatsappLaunchGate({ phone: brand.phone, whatsappStatus: brand.whatsappStatus });
      if (gate.ok) {
        const urls = buildWhatsAppLaunchUrls({ phoneDigits: gate.phoneDigits, text: brand.draftBody || "" });
        setWaLaunch({ ...urls, warnUnknown: gate.warnUnknown });
      } else {
        setWaLaunch(null);
      }
      setView("wa_launch");
    } else if (brand.sendStatus === "waiting" || brand.sendStatus === "sent") {
      setDraftHtml(bodyToHtml(brand.draftBody || ""));
      setView("waiting");
    } else {
      setDraftHtml(bodyToHtml(brand.draftBody || ""));
      setView("letter");
    }
  }

  async function openDeskItem(item: DeskItem) {
    const res = await fetch(`/api/outreach/brand/${item.brandId}`);
    if (!res.ok) return;
    const b = (await res.json()) as Brand;
    setBrands((prev) => {
      if (prev.some((x) => x.id === b.id)) {
        return prev.map((x) => (x.id === b.id ? { ...x, ...b } : x));
      }
      return [...prev, b];
    });
    setCurrentId(b.id);
    setReplyPaste("");
    openLetter(b);
  }

  function openPending(item: PendingItem, brand: Brand) {
    setCurrentId(brand.id);
    setEditing(false);
    if (item.kind === "followup" || brand.sendStatus === "followup") {
      setDraftHtml(bodyToHtml(brand.followupBody || ""));
      setView("followup");
      return;
    }
    if (item.kind === "reply" || brand.sendStatus === "replied") {
      setDraftHtml(bodyToHtml(brand.replyDraft || ""));
      setView("reply");
      return;
    }
    openLetter(brand);
  }

  async function decide(brand: Brand, decision: "keep" | "drop") {
    const res = await fetch("/api/outreach/decide", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brandId: brand.id, decision }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "决定失败");
      return;
    }
    setBrands((prev) =>
      prev.map((b) =>
        b.id === brand.id
          ? {
              ...b,
              decision,
              draftBody: data.draftBody ?? b.draftBody,
              draftSubject: data.draftSubject ?? b.draftSubject,
              sendStatus: data.sendStatus ?? b.sendStatus,
            }
          : b
      )
    );
    setHistory((h) => [...h, { id: brand.id, decision }]);
    setDragX(0);
    setDragging(false);
    if (idx + 1 >= brands.length) {
      setIdx(brands.length);
      setView("summary");
    } else {
      setIdx((i) => i + 1);
    }
  }

  function undoLast() {
    if (!history.length) return;
    const last = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setBrands((prev) => prev.map((b) => (b.id === last.id ? { ...b, decision: null } : b)));
    const i = brands.findIndex((b) => b.id === last.id);
    if (i >= 0) {
      setIdx(i);
      setView("swipe");
    }
  }

  async function nodCurrent(brandOverride?: Brand) {
    const brand = brandOverride || current;
    if (!brand || busy) return;
    const fromReply = view === "reply" || brand.sendStatus === "replied";
    const fromFollowup = view === "followup" || brand.sendStatus === "followup";
    const body = editing
      ? htmlToBody(draftHtml)
      : fromFollowup
        ? brand.followupBody || ""
        : fromReply
          ? brand.replyDraft || ""
          : brand.draftBody;
    if (!body) {
      toast("还没有正文");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/outreach/nod", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brandId: brand.id, body, subject: brand.draftSubject, channel }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "点头失败");
        return;
      }
      setBrands((prev) =>
        prev.map((b) =>
          b.id === brand.id
            ? {
                ...b,
                draftBody: fromReply || fromFollowup ? b.draftBody : body,
                followupBody: fromFollowup ? "" : b.followupBody,
                sendStatus: data.sendStatus,
                dryRun: data.dryRun,
                sendChannel: data.channel || channel,
              }
            : b
        )
      );
      toast(data.message || "已点头");
      if (data.channel === "whatsapp" && data.whatsappLaunch) {
        setWaLaunch(data.whatsappLaunch);
        try {
          window.location.href = data.whatsappLaunch.appUrl;
        } catch {
          /* ignore */
        }
        setView("wa_launch");
        loadPending();
        return;
      }
      setWaLaunch(null);
      const timeText = [brand.replyRead || "", brand.replyDraft || "", brand.bookingNote || ""].join(" ");
      const wantBook =
        fromReply &&
        /下周|周[一二三四五六日天]|\d{1,2}\s*[:：]\s*\d{2}|有空|给了时间|定在/.test(timeText);
      if (wantBook) {
        setBrands((prev) =>
          prev.map((b) => {
            if (b.id !== brand.id) return b;
            const m = (b.replyRead || "").match(/给了时间[：:]\s*([^。]+)/);
            return {
              ...b,
              bookingNote: b.bookingNote || (m ? m[1].trim() : "对方给了时间，待你确认"),
            };
          })
        );
        setView("book");
      } else {
        setView("waiting");
      }
      loadPending();
      loadDesk();
    } finally {
      setBusy(false);
    }
  }
  async function rewrite() {
    const brand = current;
    if (!brand) return;
    const res = await fetch("/api/outreach/rewrite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brandId: brand.id }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "重写失败");
      return;
    }
    setBrands((prev) =>
      prev.map((b) => (b.id === brand.id ? { ...b, draftBody: data.draftBody, sendStatus: "draft" } : b))
    );
    setDraftHtml(bodyToHtml(data.draftBody));
    toast("重写了一版，短一些");
  }

  async function saveMcp() {
    const res = await fetch("/api/outreach/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpointUrl: mcpUrl.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "没接上");
      return;
    }
    setMcpOpen(false);
    setMcpSaved(false); // 未真正连接，不显示已接上
    toast(data.notice || "地址已记下，还没有真正连接");
  }

  // swipe pointer handlers
  function onPointerDown(e: React.PointerEvent) {
    dragRef.current = { x0: e.clientX, active: true };
    setDragging(true);
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!dragRef.current.active) return;
    setDragX(e.clientX - dragRef.current.x0);
  }
  function onPointerUp() {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    const x = dragX;
    setDragging(false);
    const brand = brands[idx];
    if (!brand) return;
    if (x > 120) void decide(brand, "keep");
    else if (x < -120) void decide(brand, "drop");
    else setDragX(0);
  }

  useEffect(() => {
    if (view !== "swipe") return;
    const onKey = (e: KeyboardEvent) => {
      const brand = brands[idx];
      if (!brand) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        void decide(brand, "keep");
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        void decide(brand, "drop");
      } else if (e.key === "Backspace" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        undoLast();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const focusBrand =
    brands.find((b) => b.id === (run?.focusBrandId || currentId)) ||
    brands.find((b) => b.suggestKeep && !b.needContact && b.draftBody) ||
    brands[0];

  return (
    <>
      <header className="top">
        <div
          className="brand"
          role="button"
          tabIndex={0}
          title="回到开始"
          onClick={() => {
            setView("start");
            setEditing(false);
            void loadDesk();
          }}
          onKeyDown={(e) => e.key === "Enter" && setView("start")}
        >
          <img src="/mark.svg" alt="建联标志" />
          <span className="logo">建联</span>
          <span className="sub">dtc.lab  DTC 品牌增长线索</span>
        </div>
        <div className="right">
          {((view === "board" || view === "swipe" || view === "result" || view === "summary") &&
            (run?.sourceMode === "demo" || brands.some((b) => b.isDemo))) ||
          Boolean(current?.isDemo) ? (
            <span className="demo">演示数据</span>
          ) : null}
          <button
            className="channel-pill"
            type="button"
            title={emailBound ? emailFrom || "企业邮箱已绑定" : "点这里处理企业邮箱"}
            onClick={() => {
              void loadSmtp();
              setSmtpOpen(true);
            }}
          >
            {emailBound ? "企业邮箱已绑" : "企业邮箱未绑"}
          </button>
          <button
            className="minor top-exit"
            onClick={() => signOut({ callbackUrl: "/login" })}
          >
            {session?.user?.email || "退出"}
          </button>
        </div>
      </header>

      <main id="app">
        {view === "start" && (
          <section className="view start">
            <div className="inner">
              <h1>这次想找什么样的品牌？</h1>
              <form
                className="ask"
                onSubmit={(e) => {
                  e.preventDefault();
                  void startSearch(query);
                }}
              >
                <textarea
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="这次想找什么样的品牌？"
                  placeholder="说一句，或贴名单、贴官网地址"
                  rows={1}
                  autoFocus
                />
                <button className="btn primary" type="submit" disabled={!query.trim() || busy}>
                  开始找
                </button>
              </form>
              <div className="chips" aria-hidden="true">
                <span className="chip">一句话</span>
                <span className="chip">名单</span>
                <span className="chip">贴官网</span>
              </div>
              {pending[0] && (
                <button
                  className="pending"
                  type="button"
                  onClick={async () => {
                    const item = pending[0];
                    const res = await fetch(`/api/outreach/brand/${item.brandId}`);
                    if (!res.ok) return;
                    const b = (await res.json()) as Brand;
                    setBrands((prev) => {
                      if (prev.some((x) => x.id === b.id)) {
                        return prev.map((x) => (x.id === b.id ? { ...x, ...b } : x));
                      }
                      return [...prev, b];
                    });
                    openPending(item, b);
                  }}
                >
                  <span className="bar" />
                  <span className="dot" />
                  <span className="t">
                    <b>
                      {pending[0].title}{" "}
                      {pending[0].isDemo && <span className="demo-tag">演示品牌</span>}
                    </b>
                    <p>{pending[0].subtitle}</p>
                  </span>
                  <span className="go">去看 →</span>
                </button>
              )}
              <button
                className="desk-entry"
                type="button"
                onClick={() => {
                  void loadDesk();
                  setView("desk");
                }}
              >
                今天的建联
                {desk ? ` · 该回 ${desk.counts.reply} · 该发 ${desk.counts.nod}` : ""}
                <span aria-hidden="true"> →</span>
              </button>
            </div>
          </section>
        )}

        {view === "desk" && (
          <DeskHome
            query={query}
            busy={busy}
            desk={desk}
            deskReady={deskReady}
            onQuery={setQuery}
            onStart={() => void startSearch(query)}
            onOpen={(item) => void openDeskItem(item)}
            onBack={() => setView("start")}
          />
        )}

        {view === "searching" && (
          <section className="view searching">
            <div>
              <div className="said">{query.replace(/\s*\n\s*/g, " · ")}</div>
              <h1>正在找合适的品牌</h1>
              <div className="track">
                <i />
              </div>
              <div className="st">{searchStatus}</div>
            </div>
          </section>
        )}

        {view === "empty" && run && (
          <section className="view result">
            <div className="wrap">
              <div className="crumb">
                <button type="button" onClick={() => setView("start")}>
                  ← 回开始
                </button>
              </div>
              <div className="judge">{run.judgment || "这次没有找回来品牌。"}</div>
              <p className="why">{run.notice}</p>
              <form
                className="ask"
                style={{ marginTop: 28 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  void startSearch(query);
                }}
              >
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="把名单贴进这里，或换一句话"
                />
                <button className="btn primary" type="submit" disabled={!query.trim()}>
                  再试一次
                </button>
              </form>
            </div>
          </section>
        )}

        {view === "board" && run && (
          <ConversationBoard
            run={run}
            brands={brands}
            notice={notice}
            onBack={() => {
              setView("start");
              void loadDesk();
            }}
            onOpen={(brand) => openLetter(brand)}
            onSwipe={() => {
              setIdx(0);
              setHistory([]);
              setDragX(0);
              setView("swipe");
            }}
          />
        )}

        {view === "result" && run && focusBrand && (
          <ResultView
            run={run}
            brand={focusBrand}
            notice={notice}
            draftHtml={draftHtml || bodyToHtml(focusBrand.draftBody)}
            editing={editing}
            mcpSaved={mcpSaved}
            busy={busy}
            channel={channel}
            emailBound={emailBound}
            onChannel={setChannel}
            onBack={() => setView("start")}
            onEditToggle={() => {
              if (!editing) {
                setDraftHtml(bodyToHtml(focusBrand.draftBody));
                setCurrentId(focusBrand.id);
              } else {
                const body = htmlToBody(draftHtml);
                setBrands((prev) =>
                  prev.map((b) => (b.id === focusBrand.id ? { ...b, draftBody: body } : b))
                );
                toast("改好了。点头之前不会发出。");
              }
              setEditing((v) => !v);
            }}
            onDraftHtml={setDraftHtml}
            onRewrite={() => {
              setCurrentId(focusBrand.id);
              void rewrite();
            }}
            onNod={() => {
              setCurrentId(focusBrand.id);
              if (!draftHtml) setDraftHtml(bodyToHtml(focusBrand.draftBody));
              void nodCurrent(focusBrand);
            }}
            onSwipe={() => {
              setIdx(0);
              setHistory([]);
              setDragX(0);
              setView("swipe");
            }}
            onMcp={() => setMcpOpen(true)}
          />
        )}

        {view === "swipe" && brands[idx] && (
          <SwipeView
            brands={brands}
            idx={idx}
            dragX={dragX}
            dragging={dragging}
            onBack={() => setView("board")}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onKeep={() => void decide(brands[idx], "keep")}
            onDrop={() => void decide(brands[idx], "drop")}
            onUndo={undoLast}
            canUndo={history.length > 0}
          />
        )}

        {view === "summary" && (
          <section className="view result">
            <div className="summary">
              <h2>看完了</h2>
              <div className="lst">
                {brands
                  .filter((b) => b.decision === "keep")
                  .map((b) => (
                    <div className="li" key={b.id}>
                      <b>
                        {b.name} {b.isDemo && <span className="demo-tag">演示品牌</span>}
                      </b>
                      <span className="s">{b.needContact ? "留下等补全" : "留下 · 可写稿"}</span>
                    </div>
                  ))}
                {!brands.some((b) => b.decision === "keep") && (
                  <div className="li">这次没有留下品牌。</div>
                )}
              </div>
              <div className="acts" style={{ marginTop: 26 }}>
                <button
                  className="btn primary"
                  type="button"
                  onClick={() => {
                    const next = brands.find(
                      (b) => b.decision === "keep" && !b.needContact && b.draftBody
                    );
                    if (next) openLetter(next);
                    else setView("start");
                  }}
                >
                  {brands.some((b) => b.decision === "keep" && b.draftBody)
                    ? "去看稿"
                    : "回开始"}
                </button>
                <button className="minor" type="button" onClick={() => setView("swipe")}>
                  再看一遍
                </button>
              </div>
            </div>
          </section>
        )}

        {(view === "letter" || view === "waiting" || view === "reply" || view === "followup") && current && (
          <LetterStage
            view={view}
            brand={current}
            draftHtml={
              draftHtml ||
              bodyToHtml(
                view === "followup"
                  ? current.followupBody || ""
                  : view === "reply"
                    ? current.replyDraft || ""
                    : current.draftBody
              )
            }
            editing={editing}
            busy={busy}
            channel={channel}
            emailBound={emailBound}
            onChannel={setChannel}
            onBack={() => {
              setView("start");
              void loadDesk();
            }}
            onEditToggle={() => {
              if (!editing) {
                const src =
                  view === "followup"
                    ? current.followupBody || ""
                    : view === "reply"
                      ? current.replyDraft || ""
                      : current.draftBody;
                setDraftHtml(bodyToHtml(src));
              } else {
                const body = htmlToBody(draftHtml);
                setBrands((prev) =>
                  prev.map((b) => {
                    if (b.id !== current.id) return b;
                    if (view === "followup") return { ...b, followupBody: body };
                    if (view === "reply") return { ...b, replyDraft: body };
                    return { ...b, draftBody: body };
                  })
                );
                toast("改好了。点头之前不会发出。");
              }
              setEditing((v) => !v);
            }}
            onDraftHtml={setDraftHtml}
            onRewrite={() => void rewrite()}
            onNod={() => void nodCurrent()}
            replyPaste={replyPaste}
            onReplyPaste={setReplyPaste}
            onLogReply={async () => {
              const res = await fetch(`/api/outreach/brand/${current.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "logReply", snippet: replyPaste }),
              });
              const data = await res.json();
              if (!res.ok) {
                toast(data.error || "没能登记回复");
                return;
              }
              setBrands((prev) => prev.map((b) => (b.id === current.id ? { ...b, ...data } : b)));
              setDraftHtml(bodyToHtml(data.replyDraft || ""));
              setReplyPaste("");
              toast("已登记回复。下一句等你点头，不会自动发出。");
              setView("reply");
              loadDesk();
            }}
            onFillContact={async (input) => {
              const res = await fetch(`/api/outreach/brand/${current.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "fillContact", ...input }),
              });
              const data = await res.json();
              if (!res.ok) {
                toast(data.error || "没能补上联系方式");
                return;
              }
              setBrands((prev) => prev.map((b) => (b.id === current.id ? { ...b, ...data } : b)));
              setDraftHtml(bodyToHtml(data.draftBody || ""));
              toast("已补上你核对到的联系方式。系统没有编造。点头之前不会发出。");
              setView("letter");
              void loadDesk();
            }}
            onPrepareFollowup={async () => {
              const res = await fetch(`/api/outreach/brand/${current.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "prepareFollowup" }),
              });
              const data = await res.json();
              if (!res.ok) {
                toast(data.error || "没能准备跟进稿");
                return;
              }
              setBrands((prev) => prev.map((b) => (b.id === current.id ? { ...b, ...data } : b)));
              setDraftHtml(bodyToHtml(data.followupBody || ""));
              toast("跟进稿已起草，点头之前不会发出。");
              setView("followup");
              loadDesk();
            }}
            onStopFollowup={async () => {
              const res = await fetch(`/api/outreach/brand/${current.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "stopFollowup" }),
              });
              const data = await res.json();
              if (!res.ok) {
                toast(data.error || "没能停掉跟进");
                return;
              }
              setBrands((prev) =>
                prev.map((b) =>
                  b.id === current.id ? { ...b, sendStatus: "waiting", followupBody: "" } : b
                )
              );
              toast("不再跟进。这封没有发出。");
              setView("waiting");
              loadPending();
            }}
            onSimulateReply={async () => {
              const res = await fetch("/api/outreach/pending", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "reply" }),
              });
              const data = await res.json();
              if (!res.ok) {
                toast(data.error || "没有演示回复");
                return;
              }
              setBrands((prev) =>
                prev.map((b) =>
                  b.id === data.brandId
                    ? {
                        ...b,
                        sendStatus: "replied",
                        replyFrom: data.replyFrom,
                        replySnippet: data.replySnippet,
                        replyRead: data.replyRead,
                        replyDraft: data.replyDraft,
                        bookingNote: data.bookingNote || b.bookingNote,
                        followupBody: "",
                      }
                    : b
                )
              );
              setCurrentId(data.brandId);
              setDraftHtml(bodyToHtml(data.replyDraft || ""));
              setView("reply");
              loadPending();
            }}
            onSimulateFollowup={async () => {
              const res = await fetch("/api/outreach/pending", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "followup" }),
              });
              const data = await res.json();
              if (!res.ok) {
                toast(data.error || "没有演示跟进");
                return;
              }
              setBrands((prev) =>
                prev.map((b) =>
                  b.id === data.brandId
                    ? {
                        ...b,
                        sendStatus: "followup",
                        followupBody: data.followupBody,
                        draftSubject: data.draftSubject || b.draftSubject,
                      }
                    : b
                )
              );
              setCurrentId(data.brandId);
              setDraftHtml(bodyToHtml(data.followupBody || ""));
              setView("followup");
              loadPending();
            }}
          />
        )}

        {view === "book" && current && (
          <BookView
            brand={current}
            busy={busy}
            onBack={() => setView("reply")}
            onConfirm={async () => {
              setBusy(true);
              try {
                const res = await fetch(`/api/outreach/brand/${current.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "confirmBooking",
                    bookingNote: current.bookingNote || "",
                  }),
                });
                const data = await res.json();
                if (!res.ok) {
                  toast(data.error || "确认约上失败");
                  return;
                }
                setBrands((prev) =>
                  prev.map((b) =>
                    b.id === current.id
                      ? {
                          ...b,
                          sendStatus: "booked",
                          bookingNote: data.bookingNote,
                          handoffBrief: data.handoffBrief,
                        }
                      : b
                  )
                );
                toast("已记为约上。");
                setView("handoff");
                void loadDesk();
              } finally {
                setBusy(false);
              }
            }}
          />
        )}

        {view === "handoff" && current && (
          <HandoffView
            brand={current}
            busy={busy}
            onBack={() => {
              setView("start");
              void loadDesk();
            }}
            onConfirm={async () => {
              setBusy(true);
              try {
                const res = await fetch(`/api/outreach/brand/${current.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "confirmHandoff",
                    handoffBrief: current.handoffBrief || "",
                  }),
                });
                const data = await res.json();
                if (!res.ok) {
                  toast(data.error || "交接失败");
                  return;
                }
                setBrands((prev) =>
                  prev.map((b) =>
                    b.id === current.id
                      ? { ...b, sendStatus: "handed_off", handoffBrief: data.handoffBrief }
                      : b
                  )
                );
                toast("已交接。没有自动外发。");
                setView("start");
                loadPending();
                void loadDesk();
              } finally {
                setBusy(false);
              }
            }}
          />
        )}

      </main>

        {view === "wa_launch" && current && waLaunch && (
          <section className="view waiting">
            <div className="wrap">
              <div className="crumb">
                <button type="button" onClick={() => setView("start")}>
                  ← 回开始
                </button>
              </div>
              <h1 className="title">消息已带到 WhatsApp</h1>
              <p className="read">
                需要你自己在 WhatsApp 里点发送。拉起不等于系统已经发出。
                {waLaunch.warnUnknown
                  ? " 还不知道这个号是否开通了 WhatsApp，不要当成已开通。"
                  : ""}
              </p>
              <div className="letter" style={{ marginTop: 20 }}>
                <div className="lbl">已点头的正文</div>
                <div className="text" style={{ whiteSpace: "pre-wrap" }}>
                  {current.draftBody}
                </div>
              </div>
              <div className="foot" style={{ marginTop: 22 }}>
                <div className="acts">
                  <a className="btn primary" href={waLaunch.appUrl}>
                    再打开本机 WhatsApp
                  </a>
                  <a className="btn keep" href={waLaunch.webUrl} target="_blank" rel="noreferrer">
                    用网页打开
                  </a>
                </div>
              </div>
            </div>
          </section>
        )}

      {smtpOpen && (
        <>
          <div className="scrim" onClick={() => setSmtpOpen(false)} />
          <div className="sheet" role="dialog" aria-modal="true">
            <button className="x" aria-label="关掉" type="button" onClick={() => setSmtpOpen(false)}>
              ×
            </button>
            <h2>企业邮箱</h2>
            <p>
              {emailBound
                ? `已绑定 ${emailFrom || "企业邮箱"}。点头后才会用它发出。`
                : "还没有绑定企业邮箱。现在点头只会记下演练，不会真发。"}
            </p>
            {smtpCanBind ? (
              <>
                <label htmlFor="smtpHost">SMTP 主机</label>
                <input id="smtpHost" value={smtpForm.host} onChange={(e) => setSmtpForm({ ...smtpForm, host: e.target.value })} placeholder="smtp.exmail.qq.com" />
                <label htmlFor="smtpPort">端口</label>
                <input id="smtpPort" value={smtpForm.port} onChange={(e) => setSmtpForm({ ...smtpForm, port: e.target.value })} />
                <label htmlFor="smtpUser">账号</label>
                <input id="smtpUser" value={smtpForm.user} onChange={(e) => setSmtpForm({ ...smtpForm, user: e.target.value })} />
                <label htmlFor="smtpPass">密码</label>
                <input id="smtpPass" type="password" value={smtpForm.pass} onChange={(e) => setSmtpForm({ ...smtpForm, pass: e.target.value })} placeholder="留空则不改已保存的密码" />
                <label htmlFor="smtpFrom">发件人</label>
                <input id="smtpFrom" value={smtpForm.from} onChange={(e) => setSmtpForm({ ...smtpForm, from: e.target.value })} placeholder="销售 <bd@company.com>" />
                <div className="fine">密码只存在服务端，保存后不回显。这里不改线上环境变量。</div>
                <div className="acts">
                  <button
                    className="btn primary"
                    type="button"
                    onClick={async () => {
                      const res = await fetch("/api/outreach/smtp", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(smtpForm),
                      });
                      const data = await res.json();
                      if (!res.ok) {
                        toast(data.error || "没能保存");
                        return;
                      }
                      setEmailBound(Boolean(data.bound));
                      setEmailFrom(data.from || "");
                      setSmtpOpen(false);
                      toast(data.bound ? "企业邮箱已绑定" : "已保存，但还没绑上主机");
                    }}
                  >
                    保存企业邮箱
                  </button>
                  <button className="minor" type="button" onClick={() => setSmtpOpen(false)}>
                    先不绑
                  </button>
                </div>
              </>
            ) : (
              <p>请管理员绑定企业邮箱后再发。销售这边不能自己改发信账号。</p>
            )}
          </div>
        </>
      )}

      {mcpOpen && (
        <>
          <div className="scrim" onClick={() => setMcpOpen(false)} />
          <div className="sheet" role="dialog" aria-modal="true">
            <button className="x" aria-label="关掉" type="button" onClick={() => setMcpOpen(false)}>
              ×
            </button>
            <h2>接上你自己的工具</h2>
            <p>
              可以接上你自己的 MCP 工具，用来找数据、核对品牌，或在交接时把交接说明交过去。接上之后，它找来的内容只作为依据。不能绕过点头去发信。
            </p>
            <div className="empty">现在还没有接上任何工具。</div>
            <label htmlFor="mcpAddr">你的 MCP 地址</label>
            <input
              id="mcpAddr"
              value={mcpUrl}
              onChange={(e) => setMcpUrl(e.target.value)}
              placeholder="粘贴你自己的 MCP 地址"
              autoComplete="off"
            />
            <div className="fine">这里不填、不显示密钥。保存地址后也不会假装已经连上。</div>
            <div className="acts">
              <button className="btn primary" type="button" onClick={() => void saveMcp()}>
                记下地址
              </button>
              <button className="minor" type="button" onClick={() => setMcpOpen(false)}>
                先不接
              </button>
            </div>
          </div>
        </>
      )}

      <ToastHost />
    </>
  );
}


function ChannelPicker(props: {
  brand: Brand;
  channel: SendChannel;
  emailBound: boolean;
  onChannel: (c: SendChannel) => void;
}) {
  const { brand } = props;
  const phone = (brand.phone || "").trim();
  const status = brand.whatsappStatus || "unknown";
  let waHint = "";
  let waDisabled = false;
  if (!phone) {
    waDisabled = true;
    waHint = brand.isDemo
      ? "演示品牌没有真实手机号，不能拉起 WhatsApp。"
      : "还不知道手机号，不能拉起 WhatsApp。";
  } else if (status === "not_on_whatsapp") {
    waDisabled = true;
    waHint = "已确认这个号未开通 WhatsApp，不能拉起。";
  } else if (status === "unknown") {
    waHint = brand.whatsappNote || "官网没写出 WhatsApp 入口。可以拉起，需你自己确认后发送。";
  } else {
    waHint = brand.whatsappNote || "官网写出了 WhatsApp 入口。拉起后需你自己点发送。";
  }

  return (
    <div className="channel-pick">
      <div className="channel-pick-label">点头后怎么发出</div>
      <div className="channel-pick-opts">
        <button
          type="button"
          className={"channel-opt" + (props.channel === "email" ? " on" : "")}
          onClick={() => props.onChannel("email")}
        >
          企业邮箱
          <span>{props.emailBound ? "已绑定，点头后发出" : "未绑定，点头后不会真发"}</span>
        </button>
        <button
          type="button"
          className={"channel-opt" + (props.channel === "whatsapp" ? " on" : "")}
          disabled={waDisabled}
          onClick={() => !waDisabled && props.onChannel("whatsapp")}
        >
          WhatsApp
          <span>{waHint}</span>
        </button>
      </div>
    </div>
  );
}

function ResultView(props: {
  run: RunPayload;
  brand: Brand;
  notice: string;
  draftHtml: string;
  editing: boolean;
  mcpSaved: boolean;
  busy: boolean;
  channel: SendChannel;
  emailBound: boolean;
  onChannel: (c: SendChannel) => void;
  onBack: () => void;
  onEditToggle: () => void;
  onDraftHtml: (h: string) => void;
  onRewrite: () => void;
  onNod: () => void;
  onSwipe: () => void;
  onMcp: () => void;
}) {
  const { run, brand } = props;
  const judgment = run.judgment.split("\n").map((line, i) => (
    <span key={i}>
      {i > 0 && <br />}
      {line.split(/(青石宠物|山尾犬舍用品)/).map((part, j) =>
        part === "青石宠物" || part === "山尾犬舍用品" ? <em key={j}>{part}</em> : part
      )}
    </span>
  ));

  return (
    <section className="view result">
      <div className="wrap">
        <div className="crumb">
          <button type="button" onClick={props.onBack}>
            ← {run.query.slice(0, 18) || "回开始"}
          </button>
        </div>
        <div className="judge">{judgment}</div>
        <p className="why">{run.whyNote}</p>
        {props.notice && (
          <p className="why" style={{ marginTop: 8, color: "var(--amber)" }}>
            {props.notice}
          </p>
        )}
        <BrandFacts brand={brand} compact />
        {brand.draftBody ? (
          <div className="letter">
            <div className="lbl">第一封已经写好</div>
            <div className="to">
              <span>写给</span> <b>{brand.name}</b>{" "}
              {brand.isDemo && <span className="demo-tag">演示品牌</span>}
            </div>
            <div className="subj">{brand.draftSubject}</div>
            <div
              className="text"
              contentEditable={props.editing}
              suppressContentEditableWarning
              onInput={(e) => props.onDraftHtml((e.target as HTMLDivElement).innerHTML)}
              dangerouslySetInnerHTML={{ __html: props.draftHtml }}
            />
            <details className="ev">
              <summary>依据 · 这封为什么这样写</summary>
              <div className="body">
                {brand.draftEvidence.map((e) => (
                  <div key={e}>{e}</div>
                ))}
              </div>
            </details>
            <div className="foot">
              <ChannelPicker
                brand={brand}
                channel={props.channel}
                emailBound={props.emailBound}
                onChannel={props.onChannel}
              />
              <div className="acts">
                <button
                  className="btn primary"
                  type="button"
                  disabled={props.busy || (props.channel === "whatsapp" && !brand.phone)}
                  onClick={props.onNod}
                >
                  {props.channel === "whatsapp" ? "点头，带到 WhatsApp" : "点头，用企业邮箱发出"}
                </button>
                <button className="minor" type="button" onClick={props.onEditToggle}>
                  {props.editing ? "改好了" : "改一改"}
                </button>
                <button className="minor" type="button" onClick={props.onRewrite}>
                  让系统重写
                </button>
              </div>
            </div>
          </div>
        ) : (
          <p className="why" style={{ marginTop: 24 }}>
            先谈的品牌还没有可发的稿（可能待补全）。可以一个一个看，决定留谁。
          </p>
        )}
        <div className="under">
          <span className="note">你点头之前，一封都不会发出。</span>
          <span style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <button className="tool" type="button" onClick={props.onMcp}>
              接上我的工具
            </button>
            <button className="minor link" type="button" onClick={props.onSwipe}>
              想自己决定留谁？一个一个看 →
            </button>
          </span>
        </div>
      </div>
    </section>
  );
}

function SwipeView(props: {
  brands: Brand[];
  idx: number;
  dragX: number;
  dragging: boolean;
  onBack: () => void;
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerUp: () => void;
  onKeep: () => void;
  onDrop: () => void;
  onUndo: () => void;
  canUndo: boolean;
}) {
  const b = props.brands[props.idx];
  const keepWord = b.needContact ? "留下等补全" : "留下";
  const rot = props.dragX / 28;
  const keepOpacity = Math.min(1, Math.max(0, props.dragX / 120));
  const dropOpacity = Math.min(1, Math.max(0, -props.dragX / 120));
  const kept = props.brands.filter((x) => x.decision === "keep");
  const dropped = props.brands.filter((x) => x.decision === "drop");

  return (
    <section className="view swipe">
      <div className="wrap">
        <div className="crumb">
          <button type="button" onClick={props.onBack}>
            ← 回到那句判断
          </button>
          <div
            className="progress"
            aria-label={`第 ${props.idx + 1} 个，共 ${props.brands.length} 个`}
          >
            {props.brands.map((_, i) => (
              <i key={i} className={i < props.idx ? "done" : i === props.idx ? "now" : ""} />
            ))}
            <span className="n num">
              第 {props.idx + 1} 个，共 {props.brands.length} 个
            </span>
          </div>
        </div>
        <div className="deckzone">
          <div className={`side left ${dropOpacity > 0.35 ? "hot" : ""}`}>
            <div className="ring">{ARROW_L}</div>
            <div className="w">不留</div>
            <div className="d">向左划</div>
          </div>
          <div
            className={`side right ${b.needContact ? "todo" : ""} ${keepOpacity > 0.35 ? "hot" : ""}`}
          >
            <div className="ring">{ARROW_R}</div>
            <div className="w">{keepWord}</div>
            <div className="d">向右划</div>
          </div>
          {dropped.length > 0 && (
            <div className="pile left">
              {dropped.slice(-3).reverse().map((x) => (
                <div className="p" key={x.id}>
                  {x.name}
                </div>
              ))}
            </div>
          )}
          {kept.length > 0 && (
            <div className="pile right">
              {kept.slice(-3).reverse().map((x) => (
                <div className="p" key={x.id}>
                  {x.name}
                </div>
              ))}
            </div>
          )}

          <div className="deck">
            {props.brands[props.idx + 2] && <div className="bcard b2" />}
            {props.brands[props.idx + 1] && <div className="bcard b1" />}
            <div
              className="bcard front"
              style={{
                transform: `translateX(${props.dragX}px) rotate(${rot}deg)`,
                transition: props.dragging ? "none" : "transform .28s ease",
              }}
              onPointerDown={props.onPointerDown}
              onPointerMove={props.onPointerMove}
              onPointerUp={props.onPointerUp}
              onPointerCancel={props.onPointerUp}
            >
              <div
                className={`stamp ${b.needContact ? "todo keep" : "keep"}`}
                style={{ opacity: keepOpacity }}
              >
                {keepWord}
              </div>
              <div className="stamp drop" style={{ opacity: dropOpacity }}>
                不留
              </div>
              <BrandFacts brand={b} />
              <div className="cardacts">
                <button type="button" className="rnd drop" onClick={props.onDrop}>
                  <span className="ico">{MARK_DROP}</span>不留
                </button>
                <button
                  type="button"
                  className={`rnd keep ${b.needContact ? "todo" : ""}`}
                  onClick={props.onKeep}
                >
                  <span className="ico">{MARK_KEEP}</span>
                  {keepWord}
                </button>
              </div>
            </div>
          </div>
        </div>
        <div className="under" style={{ justifyContent: "space-between" }}>
          <button className="minor" type="button" disabled={!props.canUndo} onClick={props.onUndo}>
            撤回上一个
          </button>
          <span className="note">划只决定留或不留，不会发出。</span>
        </div>
      </div>
    </section>
  );
}
function LetterStage(props: {
  view: View;
  brand: Brand;
  draftHtml: string;
  editing: boolean;
  busy: boolean;
  channel: SendChannel;
  emailBound: boolean;
  onChannel: (c: SendChannel) => void;
  onBack: () => void;
  onEditToggle: () => void;
  onDraftHtml: (h: string) => void;
  onRewrite: () => void;
  onNod: () => void;
  onSimulateReply: () => void;
  onSimulateFollowup?: () => void;
  onStopFollowup?: () => void;
  replyPaste: string;
  onReplyPaste: (v: string) => void;
  onLogReply: () => void;
  onPrepareFollowup: () => void;
  onFillContact?: (input: { email: string; phone: string; wechatId: string }) => void;
}) {
  const { brand, view } = props;
  const waiting = view === "waiting";
  const reply = view === "reply";
  const followup = view === "followup";

  return (
    <section className="view result">
      <div className="wrap" style={{ paddingBottom: 48 }}>
        <div className="crumb">
          <button type="button" onClick={props.onBack}>
            ← 回建联台
          </button>
        </div>
        {waiting && (
          <h1 className="title">
            <span className="breath" />
            {brand.dryRun ? "已点头，这封没有真的发出" : "已发出"}，在等{brand.name}回复
          </h1>
        )}
        {reply && (
          <h1 className="title">
            {brand.name} 回复了，下一句已经起草好
          </h1>
        )}
        {followup && (
          <h1 className="title">{brand.name} 一直没回，跟进稿等你点头</h1>
        )}
        <BrandFacts brand={brand} onCopied={(label) => toast(`已复制${label}`)} />
        {brand.needContact && props.onFillContact && (
          <FillContactBox busy={props.busy} onFill={props.onFillContact} />
        )}
        <div className={`letter ${waiting ? "quiet" : ""}`}>
          {reply && brand.replySnippet && (
            <div className="reply">
              <div className="m">
                <b>{brand.replyFrom || brand.name}</b> · 回复{" "}
                {brand.isDemo && <span className="demo-tag">演示</span>}
              </div>
              <div className="c">{brand.replySnippet}</div>
            </div>
          )}
          {reply && brand.replyRead && (
            <p className="read">
              <b>读出来的意思：</b>
              {brand.replyRead}
            </p>
          )}
          {followup && (
            <p className="read">第一封你点头后发出的，之后没有回复。这是跟进稿，还没发出。</p>
          )}
          {reply && (
            <div className="draftlbl">
              下一句已起草 <span className="draft">草稿，未发出</span>
            </div>
          )}
          {followup && (
            <div className="draftlbl">
              跟进 <span className="draft">草稿，未发出</span>
            </div>
          )}
          {!reply && !waiting && !followup && <div className="lbl">待你点头</div>}
          <div className="to">
            {waiting && (
              <span className="sent-chip">
                ✓ 你点头后发出 · {brand.dryRun ? "演练" : "已记录"}
              </span>
            )}
            <span>写给</span> <b>{brand.name}</b>{" "}
            {brand.isDemo && <span className="demo-tag">演示品牌</span>}
            <span>
              · {brand.contactHint || "待补全"}{brand.phone && !(brand.contactHint || "").includes(brand.phone) ? ` · ${brand.phone}` : ""}
            </span>
          </div>
          <div className="subj">{brand.draftSubject}</div>
          {(reply || followup) ? (
            <div
              className="dtext"
              contentEditable={props.editing}
              suppressContentEditableWarning
              onInput={(e) => props.onDraftHtml((e.target as HTMLDivElement).innerHTML)}
              dangerouslySetInnerHTML={{
                __html:
                  props.draftHtml ||
                  bodyToHtml(followup ? brand.followupBody || "" : brand.replyDraft || ""),
              }}
            />
          ) : (
            <div
              className="text"
              contentEditable={props.editing && !waiting}
              suppressContentEditableWarning
              onInput={(e) => props.onDraftHtml((e.target as HTMLDivElement).innerHTML)}
              dangerouslySetInnerHTML={{ __html: props.draftHtml }}
            />
          )}
          {waiting && (
            <div className="waitbox">
              <div className="breath" />
              <p>
                <b>系统在盯回复。</b>
                {brand.dryRun
                  ? " 这封没有真的发出（演练或演示品牌）。对方回了，下一句会在这里起草好，等你点头。一直没回，到了该跟进的时候，跟进稿也会先放在这里等你点头，不会自动发出。"
                  : " 对方回了，下一句会在这里起草好，等你点头。一直没回，到了该跟进的时候，跟进稿也会先放在这里等你点头，不会自动发出。"}
              </p>
            </div>
          )}
          {!waiting && (
            <div className="foot">
              {!waiting && (
                <ChannelPicker
                  brand={brand}
                  channel={props.channel}
                  emailBound={props.emailBound}
                  onChannel={props.onChannel}
                />
              )}
              <div className="acts">
                <button
                  className="btn primary"
                  type="button"
                  disabled={props.busy || brand.needContact || (props.channel === "whatsapp" && !brand.phone)}
                  onClick={props.onNod}
                >
                  {props.channel === "whatsapp"
                    ? "点头，带到 WhatsApp"
                    : reply
                      ? "点头，用企业邮箱发出这句"
                      : "点头，用企业邮箱发出"}
                </button>
                <button className="minor" type="button" onClick={props.onEditToggle}>
                  {props.editing ? "改好了" : "改一改"}
                </button>
                {!reply && (
                  <button className="minor" type="button" onClick={props.onRewrite}>
                    让系统重写
                  </button>
                )}
                {followup && props.onStopFollowup && (
                  <>
                    <span className="spacer" />
                    <button className="minor" type="button" onClick={props.onStopFollowup}>
                      不再跟进
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
          {waiting && (
            <div className="wait-acts">
              <label htmlFor="replyPaste">登记对方回复</label>
              <textarea
                id="replyPaste"
                value={props.replyPaste}
                onChange={(e) => props.onReplyPaste(e.target.value)}
                placeholder="把对方回信原文贴在这里。系统只根据原文起草下一句，点头前不会发出。"
                rows={3}
              />
              <div className="acts">
                <button className="btn primary" type="button" disabled={!props.replyPaste.trim() || props.busy} onClick={props.onLogReply}>
                  登记回复，起草下一句
                </button>
                <button className="minor" type="button" disabled={props.busy} onClick={props.onPrepareFollowup}>
                  一直没回，准备跟进稿
                </button>
              </div>
              {brand.isDemo && (
                <div className="below" style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                  <button className="minor link" type="button" onClick={props.onSimulateReply}>
                    演示：对方回复了 →
                  </button>
                  {props.onSimulateFollowup && (
                    <button className="minor link" type="button" onClick={props.onSimulateFollowup}>
                      演示：一直没回，跟进稿 →
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        {waiting ? (
          <p className="note" style={{ marginTop: 16 }}>
            {brand.dryRun
              ? brand.isDemo
                ? "演示：这里只改变了界面状态，没有真的发出任何邮件。"
                : "这封没有真的发出。登记回复或准备跟进稿之后，仍要点头才会发出。"
              : "有回复或到点跟进时，会回到这里等你点头。"}
          </p>
        ) : (
          <p className="note" style={{ marginTop: 16 }}>
            {followup
              ? "到点只把稿放在这里。你点头之前，这封不会发出。"
              : "你点头之前，一封都不会发出。"}
          </p>
        )}
      </div>
    </section>
  );
}

function BookView(props: {
  brand: Brand;
  busy: boolean;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const note = props.brand.bookingNote || "对方给了时间，待你确认";
  return (
    <section className="view result">
      <div className="wrap" style={{ paddingBottom: 48 }}>
        <div className="crumb">
          <button type="button" onClick={props.onBack}>
            ← 回回复
          </button>
        </div>
        <h1 className="title">
          {props.brand.name} <em>约在{note}</em>
        </h1>
        <p className="why">对方给出了时间。确认后记为约上，再整理交接说明。不会自动外发。</p>
        <div className="letter">
          <div className="lbl">待确认的约定</div>
          <div className="qa">
            <div className="k">时间</div>
            <div className="v">{note}</div>
            <div className="k">出自</div>
            <div className="v">{props.brand.replySnippet || "对方回复里的时间"}</div>
            <div className="k">读出的意思</div>
            <div className="v">{props.brand.replyRead || "—"}</div>
          </div>
          <div className="foot">
            <div className="acts">
              <button className="btn primary" type="button" disabled={props.busy} onClick={props.onConfirm}>
                确认约上
              </button>
            </div>
          </div>
        </div>
        <p className="note" style={{ marginTop: 16 }}>确认前不会记为约上，也不会交接。</p>
      </div>
    </section>
  );
}

function FillContactBox(props: {
  busy: boolean;
  onFill: (input: { email: string; phone: string; wechatId: string }) => void;
}) {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [wechatId, setWechatId] = useState("");
  return (
    <form
      className="fill-box"
      onSubmit={(e) => {
        e.preventDefault();
        props.onFill({ email: email.trim(), phone: phone.trim(), wechatId: wechatId.trim() });
      }}
    >
      <b>官网没写出完整联系方式</b>
      <p className="why">只填你在官网或对方回复里核对到的。系统不会编造，补全前不会发出。</p>
      <label htmlFor="fillEmail">邮箱</label>
      <input id="fillEmail" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="对方公开写出的邮箱" />
      <label htmlFor="fillPhone">手机</label>
      <input id="fillPhone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="对方公开写出的手机号" />
      <label htmlFor="fillWechat">微信</label>
      <input id="fillWechat" value={wechatId} onChange={(e) => setWechatId(e.target.value)} placeholder="对方公开写出的微信号" />
      <div className="acts" style={{ marginTop: 14 }}>
        <button className="btn primary" type="submit" disabled={props.busy || !(email.trim() || phone.trim() || wechatId.trim())}>
          补上这些联系方式
        </button>
      </div>
    </form>
  );
}

function HandoffView(props: {
  brand: Brand;
  busy: boolean;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const brief = (props.brand.handoffBrief || "").split(/\n\n+/).filter(Boolean);
  const handed = props.brand.sendStatus === "handed_off";
  return (
    <section className="view result">
      <div className="wrap" style={{ paddingBottom: 48 }}>
        <div className="crumb">
          <button type="button" onClick={props.onBack}>
            ← 回建联台
          </button>
        </div>
        <h1 className="title">
          {props.brand.name} <em>{handed ? "已交接" : `约在${props.brand.bookingNote || "已约上"}`}</em>
        </h1>
        <p className="why">
          {handed
            ? "交接说明已经确认。没有自动外发。"
            : "交接说明已经整理好。你确认后，标为已交接。不会自动外发。"}
        </p>
        <div className="letter">
          <div className="lbl">交接说明</div>
          {brief.map((line, i) => (
            <div key={i} className="qa" style={{ marginTop: i === 0 ? 12 : 0, rowGap: 10 }}>
              <div className="k">{(line.split("：")[0] || "项").slice(0, 8)}</div>
              <div className="v">{line.includes("：") ? line.slice(line.indexOf("：") + 1) : line}</div>
            </div>
          ))}
          {!brief.length && <p className="why">还没有交接说明。</p>}
          {!handed && (
            <div className="foot">
              <div className="acts">
                <button className="btn primary" type="button" disabled={props.busy} onClick={props.onConfirm}>
                  确认，交给后续提案
                </button>
              </div>
            </div>
          )}
        </div>
        <p className="note" style={{ marginTop: 16 }}>
          {handed ? "这单已经交给后续提案。" : "确认前不会标为已交接。"}
        </p>
      </div>
    </section>
  );
}
