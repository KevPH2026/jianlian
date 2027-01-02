"use client";

import type { Brand, RunPayload } from "./types";
import { BrandFacts } from "./BrandFacts";

function statusLabel(b: Brand): string {
  if (b.sendStatus === "handed_off") return "已交接";
  if (b.sendStatus === "booked") return "已约上，待交接";
  if (b.needContact) return "待补全，补全前不发";
  if (b.sendStatus === "replied") return "对方回复了，下一句等你点头";
  if (b.sendStatus === "followup") return "跟进稿等你点头";
  if (b.sendStatus === "waiting" || b.sendStatus === "sent") return "已建联，在等回复";
  if (b.draftBody) return "第一封等你点头";
  return "还没有可发的稿";
}

export function ConversationBoard(props: {
  run: RunPayload;
  brands: Brand[];
  notice: string;
  onBack: () => void;
  onOpen: (brand: Brand) => void;
  onSwipe: () => void;
}) {
  return (
    <section className="view result">
      <div className="wrap">
        <div className="crumb">
          <button type="button" onClick={props.onBack}>
            ← 回建联台
          </button>
        </div>
        <h1 className="desk-title">这轮要建联的品牌</h1>
        <p className="why">{props.run.judgment.replace(/\n/g, " ")}</p>
        <p className="why">{props.run.whyNote}</p>
        {props.notice && (
          <p className="why" style={{ color: "var(--amber)" }}>
            {props.notice}
          </p>
        )}
        <div className="board">
          {props.brands.map((brand) => (
            <article className="board-card" key={brand.id}>
              <BrandFacts brand={brand} />
              <div className="board-foot">
                <span className="note">{statusLabel(brand)}</span>
                <button className="btn primary" type="button" onClick={() => props.onOpen(brand)}>
                  {brand.needContact ? "补联系方式" : brand.draftBody ? "去写稿建联" : "打开"}
                </button>
              </div>
            </article>
          ))}
        </div>
        <div className="under">
          <span className="note">你点头之前，一封都不会发出。</span>
          <button className="minor link" type="button" onClick={props.onSwipe}>
            想先过一遍再决定？一个一个看 →
          </button>
        </div>
      </div>
    </section>
  );
}
