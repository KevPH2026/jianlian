"use client";

import type { DeskItem, DeskPayload } from "./types";

const QUEUES: { key: keyof DeskPayload["counts"]; label: string; empty: string }[] = [
  { key: "reply", label: "该回", empty: "现在没有待回的回复" },
  { key: "followup", label: "该跟", empty: "现在没有待点头的跟进稿" },
  { key: "nod", label: "该发", empty: "现在没有等你点头的第一封" },
  { key: "waiting", label: "在等", empty: "现在没有已建联、在等回复的品牌" },
];

const CLOSE_QUEUES: { key: keyof DeskPayload["counts"]; label: string; empty: string }[] = [
  { key: "needContact", label: "待补全", empty: "现在没有缺联系方式的品牌" },
  { key: "booked", label: "已约", empty: "现在没有待交接的约定" },
  { key: "handedOff", label: "已交接", empty: "现在没有已交接的品牌" },
];

export function DeskHome(props: {
  query: string;
  busy: boolean;
  desk: DeskPayload | null;
  deskReady: boolean;
  onQuery: (q: string) => void;
  onStart: () => void;
  onOpen: (item: DeskItem) => void;
  onBack?: () => void;
}) {
  const desk = props.desk;
  return (
    <section className="view desk">
      <div className="wrap">
        {props.onBack ? (
          <div className="crumb">
            <button type="button" onClick={props.onBack}>
              ← 回到开始
            </button>
          </div>
        ) : null}
        <h1 className="desk-title">今天的建联</h1>
        <p className="desk-lead">先处理该回、该跟、该发的。缺联系方式的先补全。约上的再交接。点头之前，一封都不会发出。</p>
        {!props.deskReady && <p className="desk-lead">正在读取今天的建联。</p>}
        <div className="desk-queues">
          {QUEUES.map((q) => {
            const items = (desk?.[q.key] as DeskItem[] | undefined) || [];
            const count = desk?.counts[q.key] ?? 0;
            return (
              <div className="desk-col" data-queue={q.key} key={q.key}>
                <div className="desk-col-h">
                  <b>{q.label}</b>
                  <span className="num">{count}</span>
                </div>
                {items.length ? (
                  items.map((item) => (
                    <button className="desk-item" type="button" key={item.brandId + item.kind} onClick={() => props.onOpen(item)}>
                      <b>
                        {item.name} {item.isDemo && <span className="demo-tag">演示品牌</span>}
                      </b>
                      {item.meta ? <span className="desk-host">{item.meta}</span> : null}
                      <span>{item.subtitle}</span>
                    </button>
                  ))
                ) : (
                  <p className="desk-empty">{props.deskReady ? q.empty : "读取中"}</p>
                )}
              </div>
            );
          })}
        </div>
        <div className="desk-queues desk-close">
          {CLOSE_QUEUES.map((q) => {
            const items = (desk?.[q.key] as DeskItem[] | undefined) || [];
            const count = desk?.counts[q.key] ?? 0;
            return (
              <div className="desk-col" data-queue={q.key} key={q.key}>
                <div className="desk-col-h">
                  <b>{q.label}</b>
                  <span className="num">{count}</span>
                </div>
                {items.length ? (
                  items.map((item) => (
                    <button className="desk-item" type="button" key={item.brandId + item.kind} onClick={() => props.onOpen(item)}>
                      <b>
                        {item.name} {item.isDemo && <span className="demo-tag">演示品牌</span>}
                      </b>
                      {item.meta ? <span className="desk-host">{item.meta}</span> : null}
                      <span>{item.subtitle}</span>
                    </button>
                  ))
                ) : (
                  <p className="desk-empty">{props.deskReady ? q.empty : "读取中"}</p>
                )}
              </div>
            );
          })}
        </div>
        <form
          className="ask desk-ask"
          onSubmit={(e) => {
            e.preventDefault();
            props.onStart();
          }}
        >
          <textarea
            value={props.query}
            onChange={(e) => props.onQuery(e.target.value)}
            aria-label="开一轮新的建联"
            placeholder="开一轮新的建联：说要找谁，或贴官网、名单"
            rows={2}
          />
          <button className="btn primary" type="submit" disabled={!props.query.trim() || props.busy}>
            开始建联
          </button>
        </form>
      </div>
    </section>
  );
}
