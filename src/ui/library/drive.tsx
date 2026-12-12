// Test-drive phase: the speed scrub and the speed bands owners reported trouble in.
import { defineComponent, reactive, useStateField } from "@openuidev/react-lang";
import { z } from "zod";
import { checkCited } from "../../domain/evidence";
import { Evidence } from "./walk";
import { num, reports, str, titleCase, useHost } from "./context";

export const SpeedScrub = defineComponent({
  name: "SpeedScrub",
  description: "Draggable speedometer for the ghost drive. value binds the speed in mph (use $mph). max is the top of the dial.",
  props: z.object({ name: z.string(), max: z.number(), value: reactive(z.number().optional()) }),
  component: ({ props }) => {
    const field = useStateField(props.name, props.value);
    const max = Math.max(20, Math.min(160, num(props.max) ?? 90));
    const v = Math.max(0, Math.min(max, Number(field.value) || 0));
    const a = (-210 + (240 * v) / max) * (Math.PI / 180);
    return (
      <div className="ht-scrub" data-testid="speedscrub">
        <svg viewBox="0 0 200 130" aria-hidden>
          <path d="M28,118 A80,80 0 1,1 172,118" fill="none" stroke="#3a1a5c" strokeWidth="10" strokeLinecap="round" />
          <line x1="100" y1="90" x2={100 + 68 * Math.cos(a)} y2={90 + 68 * Math.sin(a)} stroke="#ffb02e" strokeWidth="4" strokeLinecap="round" />
          <circle cx="100" cy="90" r="6" fill="#ffb02e" />
          <text x="100" y="122" textAnchor="middle" className="ht-scrub-num">{v} mph</text>
        </svg>
        <input type="range" min={0} max={max} step={1} value={v} aria-label="Speed in mph" onChange={(e) => field.setValue(Number(e.target.value))} />
      </div>
    );
  },
});

export const SymptomBand = defineComponent({
  name: "SymptomBand",
  description: "A symptom owners reported between from_mph and to_mph. part is the component family of the complaints it cites. odi lists supporting complaint ODI numbers of that family. mph is the current scrub speed (pass $mph) so the band lights up when the needle is inside it.",
  props: z.object({ from_mph: z.number(), to_mph: z.number(), part: z.string(), symptom: z.string(), odi: z.array(z.string()), mph: z.number().optional() }),
  component: ({ props }) => {
    const { ix } = useHost();
    if (!ix) return null;
    const c = checkCited(ix, props.part, props.odi);
    if (c.shown.length === 0) return null; // R11: hidden without a matching owner report
    const lo = Math.min(props.from_mph, props.to_mph), hi = Math.max(props.from_mph, props.to_mph);
    const mph = num(props.mph);
    const on = mph != null && mph >= lo && mph <= hi;
    const scale = 100;
    return (
      <article className={`ht-band${on ? " on" : ""}`} data-testid="symptomband" data-on={on} data-family={c.family ?? ""}>
        <div className="ht-band-track" aria-hidden>
          <span style={{ left: `${(Math.min(lo, scale) / scale) * 100}%`, width: `${(Math.max(2, Math.min(hi, scale) - Math.min(lo, scale)) / scale) * 100}%` }} />
          {mph != null && <i style={{ left: `${(Math.min(mph, scale) / scale) * 100}%` }} />}
        </div>
        <p><b>{lo}–{hi} mph</b> · {str(props.symptom)}</p>
        <Evidence key={`${lo}-${hi}:${c.shown.map((x) => x.odi).join(",")}`} shown={c.shown} label={`${reports(c.shown.length)} · ${titleCase(c.family ?? "")}`} testid="band-evidence" />
      </article>
    );
  },
});
