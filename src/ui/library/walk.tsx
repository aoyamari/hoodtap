// Walk-around and cabin phases: inspection steps and dashboard lamps. Each step shows only owner
// reports that pass checkStep (real, same component family), topped up by the host when short.
import { useState } from "react";
import { defineComponent, reactive, useIsStreaming, useStateField } from "@openuidev/react-lang";
import { z } from "zod";
import { LAMPS, checkLamp, checkStep, type ShownComplaint } from "../../domain/evidence";
import { nhtsaComplaintsUrl, nhtsaRecallUrl, readable, reports, str, titleCase, useHost } from "./context";
import { ZONES } from "./silhouettes";

export function Evidence({ shown, label, testid = "evidence" }: { shown: ShownComplaint[]; label: string; testid?: string }) {
  const { ix } = useHost();
  const [open, setOpen] = useState(false);
  const url = nhtsaComplaintsUrl(ix);
  return (
    <div className="ht-evidence" data-testid={testid}>
      <button type="button" className="ht-evidence-head" aria-expanded={open} onClick={() => setOpen(!open)} disabled={shown.length === 0}>
        {label}
        {shown.length > 0 && <span aria-hidden>{open ? " ▴" : " ▾"}</span>}
      </button>
      {open && (
        <ul>
          {shown.map((s) => (
            <li key={s.odi} data-odi={s.odi} data-added={s.addedByHost ? "host" : "model"}>
              <span className="ht-quote-meta">
                <a className="ht-nhtsa-link" href={url} target="_blank" rel="noopener noreferrer">ODI {s.odi}</a>
                {s.addedByHost && <span className="ht-chip ht-chip-host" title="The model cited fewer than 3 matching reports, so Hoodtap added the next best ones from the same part">added by Hoodtap</span>}
                {s.complaint?.crash && <span className="ht-chip ht-chip-danger">crash</span>}
                {s.complaint?.fire && <span className="ht-chip ht-chip-danger">fire</span>}
              </span>
              {s.complaint && <q>{readable(s.complaint.text)}</q>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const VERDICTS = [["pass", "Pass"], ["fail", "Fail"], ["skip", "Skip"]] as const;

export const InspectionStep = defineComponent({
  name: "InspectionStep",
  description: "One physical check the buyer does at the seller's lot. part is the family name of the evidence group the step's ODI numbers come from, copied exactly. odi lists owner-complaint ODI numbers from that group (copy them exactly). value binds pass/fail/skip. recall is the NHTSA campaign number when the check comes from a recall; it is the last argument and is left out when there is none.",
  props: z.object({
    name: z.string(),
    zone: z.enum(ZONES),
    part: z.string(),
    title: z.string(),
    how: z.string(),
    severity: z.enum(["low", "medium", "high"]),
    odi: z.array(z.string()),
    value: reactive(z.string().optional()),
    recall: z.string().optional(),
  }),
  component: ({ props }) => {
    const { ix } = useHost();
    const field = useStateField(props.name, props.value);
    const streaming = useIsStreaming();
    if (!ix) return null;
    const c = checkStep(ix, props);
    if (c.status === "hidden") {
      return <p className="ht-step-hidden" data-testid="step-hidden" data-step-name={str(props.name)}>Hidden: no matching NHTSA evidence for “{str(props.title)}”.</p>;
    }
    const label = [
      `${reports(c.shown.length)}${c.familyTotal > c.shown.length ? ` of ${c.familyTotal.toLocaleString("en-US")}` : ""}`,
      c.recall ? `based on recall ${c.recall.campaign}` : null,
    ].filter(Boolean).join(" · ");
    const v = str(field.value);
    return (
      <article className={`ht-step sev-${props.severity}${v ? ` v-${v}` : ""}`} data-testid="step" data-step-name={str(props.name)} data-family={c.family ?? ""} data-shown={c.shown.length} data-topups={c.topUps}>
        <header>
          <span className={`ht-chip ht-sev-${props.severity}`}>{props.severity === "high" ? "High risk" : props.severity === "medium" ? "Medium" : "Low"}</span>
          <span className="ht-step-where">{[...new Set([titleCase(str(props.zone)), titleCase(c.family ?? "")])].filter(Boolean).join(" · ")}</span>
        </header>
        <h3>{str(props.title)}</h3>
        <p className="ht-step-how">{str(props.how)}</p>
        {c.recall && (
          <p className="ht-step-recall">
            <a className="ht-chip ht-chip-recall ht-nhtsa-link" href={nhtsaRecallUrl(c.recall.campaign)} target="_blank" rel="noopener noreferrer">Recall {c.recall.campaign}</a> ask for proof it was fixed
          </p>
        )}
        {/* keyed by step: React reuses components by position across phases, which would carry an open list over */}
        <Evidence key={str(props.name)} shown={c.shown} label={label} />
        <div className="ht-verdict" role="group" aria-label={`Result for ${str(props.title)}`}>
          {VERDICTS.map(([val, text]) => (
            <button key={val} type="button" data-step={str(props.name)} data-v={val} aria-pressed={v === val} className={v === val ? "on" : ""} disabled={streaming} onClick={() => field.setValue(v === val ? "" : val)}>
              {text}
            </button>
          ))}
        </div>
      </article>
    );
  },
});

const LAMP_TEXT: Record<(typeof LAMPS)[number], string> = {
  check_engine: "ENG", abs: "ABS", airbag: "SRS", battery: "BAT", oil: "OIL", temperature: "TEMP",
  tpms: "TPMS", brake: "BRAKE", stability: "ESC", power_steering: "EPS", ev_system: "EV", transmission: "AT",
};

export const DashLamp = defineComponent({
  name: "DashLamp",
  description: "A warning lamp on the dashboard replica that owners reported. odi lists supporting complaint ODI numbers.",
  props: z.object({ lamp: z.enum(LAMPS), label: z.string(), odi: z.array(z.string()), on: z.boolean().optional() }),
  component: ({ props }) => {
    const { ix } = useHost();
    if (!ix) return null;
    const c = checkLamp(ix, props.lamp, props.odi);
    if (c.shown.length === 0) return null; // R11: no matching report, no lamp
    return (
      <div className={`ht-lamp${props.on === false ? " off" : ""}`} data-testid="dashlamp" data-lamp={str(props.lamp)}>
        <span className="ht-lamp-icon" aria-hidden>{LAMP_TEXT[props.lamp as keyof typeof LAMP_TEXT] ?? "!"}</span>
        <div>
          <b>{str(props.label)}</b>
          <Evidence key={`${str(props.lamp)}:${c.shown.map((x) => x.odi).join(",")}`} shown={c.shown} label={reports(c.shown.length)} testid="lamp-evidence" />
        </div>
      </div>
    );
  },
});
