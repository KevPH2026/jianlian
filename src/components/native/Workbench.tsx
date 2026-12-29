"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import type { Brand, PendingItem, RunPayload, View } from "./types";
import { toast, ToastHost } from "./toast";

function chipsFor(q: string): string[] {
  const t = q.trim();
  if (!t) return [];
  const out: string[] = [];
  if (/宠物/.test(t)) out.push("宠物用品");
  if (/护肤|美妆/.test(t)) out.push("护肤");
  if (/独立站/.test(t)) out.push("独立站");
  if (/新品|上新/.test(t)) out.push("最近上新");
  if (/招/.test(t)) out.push("在招人");
  if (/改版/.test(t)) out.push("改版");
  if (!out.length) out.push("按这句话去找");
  return out;
}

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

export function Workbench() {
  const { data: session } = useSession();
  const [view, setView] = useState<View>("start");
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<PendingItem[]>([]);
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
  const [notice, setNotice] = useState("");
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
    loadMcp();
  }, [loadPending, loadMcp]);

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
    // brief searching UI, then call API
    await new Promise((r) => {
      searchTimer.current = window.setTimeout(r, 900);
    });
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
        setView("result");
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
    setDraftHtml(bodyToHtml(brand.draftBody || ""));
    setEditing(false);
    if (brand.sendStatus === "replied") setView("reply");
    else if (brand.sendStatus === "waiting" || brand.sendStatus === "sent") setView("waiting");
    else setView("letter");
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
    const body = editing ? htmlToBody(draftHtml) : brand.draftBody;
    if (!body) {
      toast("还没有正文");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/outreach/nod", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brandId: brand.id, body, subject: brand.draftSubject }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "点头失败");
        return;
      }
      setBrands((prev) =>
        prev.map((b) =>
          b.id === brand.id
            ? { ...b, draftBody: body, sendStatus: data.sendStatus, dryRun: data.dryRun }
            : b
        )
      );
      toast(data.message || "已点头");
      setView("waiting");
      loadPending();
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
          }}
          onKeyDown={(e) => e.key === "Enter" && setView("start")}
        >
          <img src="/mark.svg" alt="建联标志" />
          <span className="logo">建联</span>
          <span className="sub">dtc.lab · DTC 品牌增长线索</span>
        </div>
        <div className="right">
          {(run?.sourceMode === "demo" || brands.some((b) => b.isDemo)) && (
            <span className="demo">演示数据</span>
          )}
          <button
            className="minor"
            style={{ fontSize: 13, color: "var(--muted)", fontWeight: 600, padding: "6px 10px" }}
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
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="这次想找什么样的品牌？"
                  placeholder=""
                  autoFocus
                />
                <button className="btn primary" type="submit" disabled={!query.trim() || busy}>
                  开始找
                </button>
              </form>
              <div className="chips">
                {chipsFor(query).map((c) => (
                  <span className="chip" key={c}>
                    {c}
                  </span>
                ))}
              </div>
              <p className="below" style={{ marginTop: 18, textAlign: "left", color: "var(--faint)" }}>
                也可以把名单直接贴进或拖进这个输入框。点名一个品牌也可以写在这里。
              </p>
              {pending[0] && (
                <button
                  className="pending"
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
                    openLetter(b);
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
            </div>
          </section>
        )}

        {view === "searching" && (
          <section className="view searching">
            <div>
              <div className="said">{query}</div>
              <h1>正在找合适的品牌</h1>
              <div className="track">
                <i />
              </div>
              <div className="st">在公开网页里找，并逐个打开核对</div>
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

        {view === "result" && run && focusBrand && (
          <ResultView
            run={run}
            brand={focusBrand}
            notice={notice}
            draftHtml={draftHtml || bodyToHtml(focusBrand.draftBody)}
            editing={editing}
            mcpSaved={mcpSaved}
            busy={busy}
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
            onBack={() => setView("result")}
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

        {(view === "letter" || view === "waiting" || view === "reply") && current && (
          <LetterStage
            view={view}
            brand={current}
            draftHtml={draftHtml || bodyToHtml(current.draftBody)}
            editing={editing}
            busy={busy}
            onBack={() => setView("result")}
            onEditToggle={() => {
              if (!editing) setDraftHtml(bodyToHtml(current.draftBody));
              else {
                const body = htmlToBody(draftHtml);
                setBrands((prev) =>
                  prev.map((b) => (b.id === current.id ? { ...b, draftBody: body } : b))
                );
                toast("改好了。点头之前不会发出。");
              }
              setEditing((v) => !v);
            }}
            onDraftHtml={setDraftHtml}
            onRewrite={() => void rewrite()}
            onNod={() => void nodCurrent()}
            onSimulateReply={async () => {
              const res = await fetch("/api/outreach/pending", { method: "POST" });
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
                      }
                    : b
                )
              );
              setCurrentId(data.brandId);
              setDraftHtml(bodyToHtml(data.replyDraft || ""));
              setView("reply");
              loadPending();
            }}
          />
        )}
      </main>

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

function ResultView(props: {
  run: RunPayload;
  brand: Brand;
  notice: string;
  draftHtml: string;
  editing: boolean;
  mcpSaved: boolean;
  busy: boolean;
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
        {brand.draftBody ? (
          <div className="letter">
            <div className="lbl">第一封已经写好</div>
            <div className="to">
              <span>写给</span> <b>{brand.name}</b>{" "}
              {brand.isDemo && <span className="demo-tag">演示品牌</span>}
              <span>
                · {brand.contactHint || "待补全"} · 邮件
              </span>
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
              <div className="acts">
                <button className="btn primary" type="button" disabled={props.busy} onClick={props.onNod}>
                  点头，发出这封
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
          <div className="progress" aria-label={`第 ${props.idx + 1} 个，共 ${props.brands.length} 个`}>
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

          {props.brands[props.idx + 2] && <div className="bcard back2" />}
          {props.brands[props.idx + 1] && <div className="bcard back1" />}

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
            <div className="name">
              {b.name} {b.isDemo && <span className="demo-tag">演示品牌</span>}
            </div>
            <div className="meta">{b.meta}</div>
            <div className={`sug ${b.needContact ? "todo" : b.suggestKeep ? "keep" : "drop"}`}>
              {b.needContact ? "待补全" : b.suggestKeep ? "建议留下" : "建议不留"}
            </div>
            <div className="who">{b.who}</div>
            <div className="why">{b.why}</div>
            <div className="srcs">
              {b.sources.map((s) => (
                <span key={s} style={{ marginRight: 10 }}>{s}</span>
              ))}
            </div>
            <div className="contact">
              {b.contactHint ? `联系方式：${b.contactHint}` : "联系方式：待补全 · 补全前不写稿"}
            </div>
            <div className="cardacts">
              <button type="button" onClick={props.onDrop}>
                不留
              </button>
              <button type="button" className="keep" onClick={props.onKeep}>
                {keepWord}
              </button>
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
  onBack: () => void;
  onEditToggle: () => void;
  onDraftHtml: (h: string) => void;
  onRewrite: () => void;
  onNod: () => void;
  onSimulateReply: () => void;
}) {
  const { brand, view } = props;
  const waiting = view === "waiting";
  const reply = view === "reply";

  return (
    <section className="view result">
      <div className="wrap">
        <div className="crumb">
          <button type="button" onClick={props.onBack}>
            ← 回判断
          </button>
        </div>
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
          {reply && <div className="draftlbl">下一句已起草 <span className="draft">草稿</span></div>}
          {!reply && !waiting && <div className="lbl">待你点头</div>}
          <div className="to">
            {waiting && <span className="sent-chip">✓ 你点头后发出 · {brand.dryRun ? "演练" : "已记录"}</span>}
            <span>写给</span> <b>{brand.name}</b>{" "}
            {brand.isDemo && <span className="demo-tag">演示品牌</span>}
            <span>
              · {brand.contactHint || "待补全"} · 邮件
            </span>
          </div>
          <div className="subj">{brand.draftSubject}</div>
          {reply ? (
            <div
              className="dtext"
              contentEditable={props.editing}
              suppressContentEditableWarning
              onInput={(e) => props.onDraftHtml((e.target as HTMLDivElement).innerHTML)}
              dangerouslySetInnerHTML={{
                __html: props.draftHtml || bodyToHtml(brand.replyDraft || ""),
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
                <b>在等回复。</b>
                {brand.dryRun
                  ? " 这封没有真的发出（演练或演示品牌）。有回复时会回到这里。"
                  : " 有回复时会回到这里，下一句起草好再请你点头。"}
              </p>
            </div>
          )}
          {!waiting && (
            <div className="foot">
              <div className="acts">
                <button className="btn primary" type="button" disabled={props.busy} onClick={props.onNod}>
                  点头，发出这封
                </button>
                <button className="minor" type="button" onClick={props.onEditToggle}>
                  {props.editing ? "改好了" : "改一改"}
                </button>
                {!reply && (
                  <button className="minor" type="button" onClick={props.onRewrite}>
                    让系统重写
                  </button>
                )}
              </div>
            </div>
          )}
          {waiting && brand.isDemo && (
            <div className="below">
              <button className="minor link" type="button" onClick={props.onSimulateReply}>
                演示：对方回复了 →
              </button>
            </div>
          )}
        </div>
        <p className="note" style={{ marginTop: 16 }}>
          你点头之前，一封都不会发出。
        </p>
      </div>
    </section>
  );
}
