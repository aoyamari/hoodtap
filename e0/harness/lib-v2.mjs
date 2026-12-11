// Hoodtap E0 component library. Plain JS (no JSX) so Node can import it to build the prompt
// and Vite can bundle it for the headless render check. Visuals are deliberately bare: E0
// measures whether the model writes valid, grounded programs, not how they look.
import { createElement as h } from "react";
import {
  action,
  createLibrary,
  defineAction,
  defineComponent,
  reactive,
  useIsStreaming,
  useStateField,
  useTriggerAction,
} from "@openuidev/react-lang";
import { z } from "zod";

const ZONES = ["hood", "engine", "front", "rear", "left", "right", "cabin", "dash", "wheels", "underbody", "roof", "battery", "trunk"];
const zone = z.enum(ZONES);
const arr = (v) => (Array.isArray(v) ? v.filter((x) => x != null) : []);
const str = (v) => (v == null ? "" : String(v));
const box = (testid, style, ...kids) => h("div", { "data-testid": testid, style }, ...kids);

export const PhaseTab = defineComponent({
  name: "PhaseTab",
  description: "One inspection phase in the PhaseBar. id is the $screen value it selects.",
  props: z.object({ id: z.string(), label: z.string() }),
  component: ({ props }) => h("span", null, str(props.label)),
});

export const PhaseBar = defineComponent({
  name: "PhaseBar",
  description: "Top bar of inspection phases. value binds the current screen id (use $screen).",
  props: z.object({ name: z.string(), tabs: z.array(PhaseTab.ref), value: reactive(z.string().optional()) }),
  component: ({ props }) => {
    const field = useStateField(props.name, props.value);
    return box("phasebar", { display: "flex", gap: 6 }, ...arr(props.tabs).map((t, i) => {
      const id = str(t?.props?.id);
      return h("button", { key: id || i, "data-phase": id, onClick: () => field.setValue(id), style: { fontWeight: field.value === id ? 700 : 400 } }, str(t?.props?.label) || id);
    }));
  },
});

export const ScanSummary = defineComponent({
  name: "ScanSummary",
  description: "Headline numbers for this model-year: owner complaints, recalls, crashes, fires, injuries.",
  props: z.object({ complaints: z.number(), recalls: z.number(), crashes: z.number().optional(), fires: z.number().optional(), injuries: z.number().optional() }),
  component: ({ props }) => box("scansummary", {}, `${props.complaints ?? "?"} complaints · ${props.recalls ?? "?"} recalls · ${props.crashes ?? 0} crashes · ${props.fires ?? 0} fires · ${props.injuries ?? 0} injuries`),
});

export const HotZone = defineComponent({
  name: "HotZone",
  description: "A glowing area on the car silhouette. heat is 0..1 (share of complaints). count is how many complaints. action runs on tap (e.g. @Set($zone, \"ENGINE\")).",
  props: z.object({ zone, heat: z.number(), label: z.string(), count: z.number().optional(), action: action().optional() }),
  component: ({ props }) => {
    const trigger = useTriggerAction();
    return h("button", { "data-zone": props.zone, onClick: () => trigger(str(props.label), undefined, props.action), style: { opacity: 0.3 + 0.7 * Math.max(0, Math.min(1, Number(props.heat) || 0)) } }, `${str(props.label)} ${props.count ?? ""}`);
  },
});

export const CarThermal = defineComponent({
  name: "CarThermal",
  description: "Thermal-camera car silhouette for the body type, with HotZone hot spots.",
  props: z.object({ body: z.enum(["sedan", "suv", "pickup", "minivan", "hatch", "wagon"]), zones: z.array(HotZone.ref) }),
  component: ({ props, renderNode }) => box("carthermal", { border: "1px solid #333", padding: 8 }, `[${str(props.body)}] `, renderNode(arr(props.zones))),
});

export const RecallTag = defineComponent({
  name: "RecallTag",
  description: "An official NHTSA recall pinned to a zone. campaign is the NHTSA campaign number exactly as given.",
  props: z.object({ campaign: z.string(), zone, title: z.string(), remedy: z.string().optional() }),
  component: ({ props }) => box("recalltag", {}, `RECALL ${str(props.campaign)} · ${str(props.title)}`),
});

export const ComplaintList = defineComponent({
  name: "ComplaintList",
  description: "Owner complaints as quote strips. rows come from Query(\"complaints_by_component\", ...).rows.",
  props: z.object({ rows: z.array(z.any()) }),
  component: ({ props }) => box("complaintlist", {}, ...arr(props.rows).slice(0, 8).map((r, i) => h("div", { key: str(r?.odi) || i }, `ODI ${str(r?.odi)}: ${str(r?.summary).slice(0, 120)}`))),
});

export const InspectionStep = defineComponent({
  name: "InspectionStep",
  description: "One physical check the buyer does at the seller's lot. part is the family name of the evidence group the step's ODI numbers come from, copied exactly. odi lists owner-complaint ODI numbers from that group (copy them exactly). value binds pass/fail/skip. recall is the NHTSA campaign number when the check comes from a recall; it is the last argument and is left out when there is none.",
  props: z.object({
    name: z.string(),
    zone,
    part: z.string(),
    title: z.string(),
    how: z.string(),
    severity: z.enum(["low", "medium", "high"]),
    odi: z.array(z.string()),
    value: reactive(z.string().optional()),
    recall: z.string().optional(),
  }),
  component: ({ props }) => {
    const field = useStateField(props.name, props.value);
    const streaming = useIsStreaming();
    return box("step", { borderLeft: "3px solid #999", paddingLeft: 6, margin: "4px 0" },
      h("b", null, str(props.title)), ` [${str(props.zone)}|${str(props.part)}] ${props.recall ? "recall " + str(props.recall) : ""} odi:${arr(props.odi).join(",")}`,
      ...["pass", "fail", "skip"].map((v) => h("button", { key: v, "data-step": str(props.name), "data-v": v, disabled: streaming, onClick: () => field.setValue(v), style: { fontWeight: field.value === v ? 700 : 400 } }, v)));
  },
});

export const DashLamp = defineComponent({
  name: "DashLamp",
  description: "A warning lamp on the dashboard replica that owners reported. odi lists supporting complaint ODI numbers.",
  props: z.object({ lamp: z.enum(["check_engine", "abs", "airbag", "battery", "oil", "temperature", "tpms", "brake", "stability", "power_steering", "ev_system", "transmission"]), label: z.string(), odi: z.array(z.string()), on: z.boolean().optional() }),
  component: ({ props }) => box("dashlamp", { color: props.on === false ? "#999" : "#c00" }, `● ${str(props.lamp)} ${str(props.label)}`),
});

export const SpeedScrub = defineComponent({
  name: "SpeedScrub",
  description: "Draggable speedometer for the ghost drive. value binds the speed in mph (use $mph). max is the top of the dial.",
  props: z.object({ name: z.string(), max: z.number(), value: reactive(z.number().optional()) }),
  component: ({ props }) => {
    const field = useStateField(props.name, props.value);
    return box("speedscrub", {}, h("input", { type: "range", min: 0, max: Number(props.max) || 100, value: Number(field.value) || 0, onChange: (e) => field.setValue(Number(e.target.value)) }), ` ${Number(field.value) || 0} mph`);
  },
});

export const SymptomBand = defineComponent({
  name: "SymptomBand",
  description: "A symptom owners reported between from_mph and to_mph. mph is the current scrub speed (pass $mph) so the band lights up when the needle is inside it. odi lists supporting complaint ODI numbers.",
  props: z.object({ from_mph: z.number(), to_mph: z.number(), symptom: z.string(), odi: z.array(z.string()), mph: z.number().optional() }),
  component: ({ props }) => {
    const on = props.mph != null && props.mph >= props.from_mph && props.mph <= props.to_mph;
    return box("symptomband", { fontWeight: on ? 700 : 400 }, `${props.from_mph ?? "?"}–${props.to_mph ?? "?"} mph: ${str(props.symptom)}`);
  },
});

export const Leverage = defineComponent({
  name: "Leverage",
  description: "A negotiation point. source is the recall campaign number or an ODI number it rests on. active says whether it currently applies (e.g. $s3 == \"fail\").",
  props: z.object({ label: z.string(), source: z.string(), kind: z.enum(["recall", "failed_check", "pattern"]), active: z.boolean().optional() }),
  component: ({ props }) => box("leverage", { opacity: props.active === false ? 0.4 : 1 }, `${str(props.kind)}: ${str(props.label)} (${str(props.source)})`),
});

export const OfferMeter = defineComponent({
  name: "OfferMeter",
  description: "Buyer types the seller's asking price (value binds $asking); lists leverage points. Never invent dollar amounts.",
  props: z.object({ name: z.string(), points: z.array(Leverage.ref), value: reactive(z.number().optional()) }),
  component: ({ props, renderNode }) => {
    const field = useStateField(props.name, props.value);
    return box("offermeter", {}, h("input", { type: "number", value: field.value ?? "", onChange: (e) => field.setValue(Number(e.target.value)) }), renderNode(arr(props.points)));
  },
});

export const WalkAwayRule = defineComponent({
  name: "WalkAwayRule",
  description: "A condition that should end the deal. evidence lists ODI or recall numbers.",
  props: z.object({ text: z.string(), evidence: z.array(z.string()) }),
  component: ({ props }) => box("walkrule", {}, str(props.text)),
});

export const WalkAwayStamp = defineComponent({
  name: "WalkAwayStamp",
  description: "Big WALK AWAY stamp. triggered is a boolean expression over step values (e.g. $s2 == \"fail\" || $s5 == \"fail\").",
  props: z.object({ triggered: z.boolean(), rules: z.array(WalkAwayRule.ref) }),
  component: ({ props, renderNode }) => box("walkaway", { border: props.triggered ? "3px solid red" : "1px dashed #999" }, props.triggered ? "WALK AWAY" : "no deal-breaker yet", renderNode(arr(props.rules))),
});

export const Note = defineComponent({
  name: "Note",
  description: "Short plain-language note. tone info, warn or danger.",
  props: z.object({ text: z.string(), tone: z.enum(["info", "warn", "danger"]).optional() }),
  component: ({ props }) => box("note", {}, str(props.text)),
});

export const GoButton = defineComponent({
  name: "GoButton",
  description: "Button that runs an action, e.g. @Set($screen, \"drive\") or @Navigate(\"garage\").",
  props: z.object({ label: z.string(), action: action() }),
  component: ({ props }) => {
    const trigger = useTriggerAction();
    return h("button", { "data-go": str(props.label), onClick: () => trigger(str(props.label), undefined, props.action) }, str(props.label));
  },
});

const blocks = [ScanSummary, CarThermal, RecallTag, ComplaintList, InspectionStep, DashLamp, SpeedScrub, SymptomBand, OfferMeter, WalkAwayStamp, Note, GoButton];
const block = z.union(blocks.map((b) => b.ref));

export const Row = defineComponent({
  name: "Row",
  description: "Horizontal group of blocks.",
  props: z.object({ children: z.array(block) }),
  component: ({ props, renderNode }) => box("row", { display: "flex", gap: 8, flexWrap: "wrap" }, renderNode(arr(props.children))),
});

export const Phase = defineComponent({
  name: "Phase",
  description: "One full screen of the inspection (one phase). title and hint say what the buyer does now.",
  props: z.object({ title: z.string(), hint: z.string().optional(), children: z.array(z.union([block, Row.ref])) }),
  component: ({ props, renderNode }) => box("phase", {}, h("h2", null, str(props.title)), props.hint ? h("p", null, str(props.hint)) : null, renderNode(arr(props.children))),
});

export const App = defineComponent({
  name: "App",
  description: "Root. car names the model-year. bar is the PhaseBar. body is the current Phase (a $screen ternary).",
  props: z.object({ car: z.string(), bar: PhaseBar.ref, body: Phase.ref }),
  component: ({ props, renderNode }) => box("app", {}, h("h1", null, str(props.car)), renderNode(props.bar), renderNode(props.body)),
});

export const navigate = defineAction({
  name: "Navigate",
  description: "Ask the app for a screen outside this program: \"garage\" (saved cars) or \"compare\".",
  params: z.object({ screen: z.string() }),
});

export const library = createLibrary({
  components: [App, PhaseBar, PhaseTab, Phase, Row, ...blocks, HotZone, Leverage, WalkAwayRule],
  actions: [navigate],
  root: "App",
  id: "hoodtap-e0",
});

// Query tools the host answers from fetched NHTSA data for the current car (no model call).
export const TOOLS = [
  {
    name: "complaints_by_component",
    description: "Owner complaints for the current car whose NHTSA component matches. component is an NHTSA component name such as \"ENGINE\" or \"AIR BAGS\".",
    inputSchema: { type: "object", properties: { component: { type: "string" } }, required: ["component"] },
    outputSchema: { type: "object", properties: { total: { type: "number" }, rows: { type: "array", items: { type: "object", properties: { odi: { type: "string" }, date: { type: "string" }, summary: { type: "string" }, mph: { type: "number" }, crash: { type: "boolean" }, fire: { type: "boolean" } } } } } },
    annotations: { readOnlyHint: true },
  },
  {
    name: "recalls",
    description: "All official NHTSA recalls for the current car.",
    inputSchema: { type: "object", properties: {} },
    outputSchema: { type: "object", properties: { rows: { type: "array", items: { type: "object", properties: { campaign: { type: "string" }, component: { type: "string" }, summary: { type: "string" }, remedy: { type: "string" } } } } } },
    annotations: { readOnlyHint: true },
  },
];
export { ZONES };
