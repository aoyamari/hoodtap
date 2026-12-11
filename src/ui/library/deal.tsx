// Deal phase. Dollar amounts come only from the buyer: the asking price and what they want off per
// point. The model never supplies money; Hoodtap only adds up the buyer's own numbers.
import { defineComponent, reactive, useIsStreaming, useStateField } from "@openuidev/react-lang";
import { z } from "zod";
import { checkCited, lookupNumber, type EvidenceIndex } from "../../domain/evidence";
import { arr, num, reports, str, useHost } from "./context";

const KINDS = ["recall", "failed_check", "pattern"] as const;
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const sourceText = (ix: EvidenceIndex, source: unknown) => {
  const hit = lookupNumber(ix, source);
  return !hit ? null : hit.kind === "recall" ? `recall ${hit.recall.campaign}` : `owner report ODI ${hit.odi}`;
};

export const Leverage = defineComponent({
  name: "Leverage",
  description: "A negotiation point. source is the recall campaign number or an ODI number it rests on. active says whether it currently applies (e.g. $s3 == \"fail\").",
  props: z.object({ label: z.string(), source: z.string(), kind: z.enum(KINDS), active: z.boolean().optional() }),
  component: ({ props }) => {
    const { ix, cuts, setCut } = useHost();
    const streaming = useIsStreaming();
    if (!ix) return null;
    const src = sourceText(ix, props.source);
    if (!src) return null; // the point must rest on a real recall or owner report of this car
    const key = str(props.source);
    const active = props.active !== false;
    return (
      <div className={`ht-lever${active ? " active" : ""}`} data-testid="leverage" data-active={active} data-source={key}>
        <div>
          <span className={`ht-chip ht-kind-${props.kind}`}>{props.kind === "recall" ? "Recall" : props.kind === "failed_check" ? "Your check failed" : "Owner pattern"}</span>
          <b>{str(props.label)}</b>
          {!str(props.label).includes(key) && <span className="ht-muted"> · {src}</span>}
          {!active && <p className="ht-muted">Applies only if you mark that check Fail.</p>}
        </div>
        {active && (
          <label className="ht-cut">
            <span>Ask off</span>
            <input type="number" inputMode="numeric" min={0} step={50} placeholder="$" disabled={streaming} value={cuts[key] ?? ""} data-cut={key}
              onChange={(e) => setCut(key, e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0))} aria-label={`Dollars to ask off for ${str(props.label)}`} />
          </label>
        )}
      </div>
    );
  },
});

export const OfferMeter = defineComponent({
  name: "OfferMeter",
  description: "Buyer types the seller's asking price (value binds $asking); lists leverage points. Never invent dollar amounts.",
  props: z.object({ name: z.string(), points: z.array(Leverage.ref), value: reactive(z.number().optional()) }),
  component: ({ props, renderNode }) => {
    const { ix, cuts } = useHost();
    const field = useStateField(props.name, props.value);
    const streaming = useIsStreaming();
    const asking = num(field.value) ?? 0;
    const points = arr<{ props?: { source?: unknown; active?: unknown } }>(props.points);
    const counted = ix ? points.filter((p) => p.props?.active !== false && !!sourceText(ix, p.props?.source)) : [];
    const off = counted.reduce((s, p) => s + (cuts[str(p.props?.source)] ?? 0), 0);
    const offer = Math.max(0, asking - off);
    return (
      <section className="ht-offer" data-testid="offermeter">
        <label className="ht-asking">
          <span>Seller's asking price</span>
          <input type="number" inputMode="numeric" min={0} step={100} placeholder="$" disabled={streaming} value={asking || ""} data-testid="asking"
            onChange={(e) => field.setValue(e.target.value === "" ? 0 : Math.max(0, Number(e.target.value) || 0))} />
        </label>
        <div className="ht-levers">{renderNode(points)}</div>
        <div className="ht-offer-total" data-testid="offer-total" data-offer={asking > 0 ? Math.round(offer) : ""}>
          {asking > 0 ? (
            <>
              <span>Asking {usd(asking)} − your points {usd(off)}</span>
              <b>Open at {usd(offer)}</b>
            </>
          ) : (
            <span className="ht-muted">Type the asking price. Hoodtap never suggests dollar amounts: every number here is yours.</span>
          )}
        </div>
      </section>
    );
  },
});

export const WalkAwayRule = defineComponent({
  name: "WalkAwayRule",
  description: "A condition that should end the deal. part is the component family it is about. evidence lists ODI numbers of that family and, when there is one, a recall campaign number of that family.",
  props: z.object({ text: z.string(), part: z.string(), evidence: z.array(z.string()) }),
  component: ({ props }) => {
    const { ix } = useHost();
    if (!ix) return null;
    const c = checkCited(ix, props.part, props.evidence);
    const bits = [c.shown.length ? reports(c.shown.length) : null, ...c.recalls.map((r) => `recall ${r.campaign}`)].filter(Boolean);
    return (
      <li className="ht-rule" data-testid="walkrule" data-family={c.family ?? ""}>
        <span>{str(props.text)}</span>
        {bits.length > 0 && <span className="ht-muted"> · {bits.join(" · ")}</span>}
      </li>
    );
  },
});

export const WalkAwayStamp = defineComponent({
  name: "WalkAwayStamp",
  description: "Big WALK AWAY stamp. triggered is a boolean expression over step values (e.g. $s2 == \"fail\" || $s5 == \"fail\").",
  props: z.object({ triggered: z.boolean(), rules: z.array(WalkAwayRule.ref) }),
  component: ({ props, renderNode }) => (
    <section className={`ht-walk${props.triggered ? " triggered" : ""}`} data-testid="walkaway" data-triggered={!!props.triggered}>
      {props.triggered ? <p className="ht-stamp" role="alert">WALK AWAY</p> : <p className="ht-walk-calm">No deal-breaker found yet</p>}
      <p className="ht-muted">Walk away if any of these happen:</p>
      <ul>{renderNode(arr(props.rules))}</ul>
    </section>
  ),
});
