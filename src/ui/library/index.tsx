// The Hoodtap component library and the generate prompt built from it. Component signatures match
// the E0 v2 probe (InspectionStep with part, recall last) plus the R11 signatures for SymptomBand and
// WalkAwayRule. The prompt text is generated at build time into src/generated/system-prompt.ts.
import { createLibrary, defineAction, defineComponent } from "@openuidev/react-lang";
import { z } from "zod";
import { arr, carName, str } from "./context";
import { GoButton, Note, PhaseBar, PhaseTab } from "./shell";
import { CarThermal, ComplaintList, HotZone, RecallTag, ScanSummary } from "./scan";
import { DashLamp, InspectionStep } from "./walk";
import { SpeedScrub, SymptomBand } from "./drive";
import { Leverage, OfferMeter, WalkAwayRule, WalkAwayStamp } from "./deal";
import { useHost } from "./context";

const blocks = [ScanSummary, CarThermal, RecallTag, ComplaintList, InspectionStep, DashLamp, SpeedScrub, SymptomBand, OfferMeter, WalkAwayStamp, Note, GoButton];
const block = z.union(blocks.map((b) => b.ref) as unknown as [z.ZodTypeAny, z.ZodTypeAny, ...z.ZodTypeAny[]]);

export const Row = defineComponent({
  name: "Row",
  description: "Horizontal group of blocks.",
  props: z.object({ children: z.array(block) }),
  component: ({ props, renderNode }) => <div className="ht-row" data-testid="row">{renderNode(arr(props.children))}</div>,
});

export const Phase = defineComponent({
  name: "Phase",
  description: "One full screen of the inspection (one phase). title and hint say what the buyer does now.",
  props: z.object({ title: z.string(), hint: z.string().optional(), children: z.array(z.union([block, Row.ref])) }),
  component: ({ props, renderNode }) => (
    <section className="ht-phase" data-testid="phase">
      <h2>{str(props.title)}</h2>
      {props.hint ? <p className="ht-hint">{str(props.hint)}</p> : null}
      {renderNode(arr(props.children))}
    </section>
  ),
});

export const App = defineComponent({
  name: "App",
  description: "Root. car names the model-year. bar is the PhaseBar. body is the current Phase (a $screen ternary).",
  props: z.object({ car: z.string(), bar: PhaseBar.ref, body: Phase.ref }),
  component: ({ props, renderNode }) => {
    const { ix } = useHost();
    const car = ix ? carName(ix.snap.car.year, ix.snap.car.make, ix.snap.car.model) : str(props.car);
    return (
      <div className="ht-app" data-testid="app">
        <h1 className="ht-car">{car}</h1>
        {renderNode(props.bar)}
        <main className="ht-body">{renderNode(props.body)}</main>
      </div>
    );
  },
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
  id: "hoodtap",
});

// Query tools the host answers from the bundled or fetched NHTSA snapshot (no model, no network).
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

export const PREAMBLE = "You are Hoodtap's screen writer. You answer only with openui-lang for the Hoodtap component library.";

// E0 v2 rules (e0/scripts/probe-prompt.mjs, groupedRules with GROUPED_STEP_RULE_V2), with these
// edits: body comes from the CAR line's options (R10); DashLamp, SymptomBand and WalkAwayRule cite
// numbers of one family (R11); after eval run 1 (11 Dec, coverage 100/107: orphan steps and two
// same-family groups sharing one step) recall steps come first, one per group, and every step must
// be listed in a Phase.
export const RULES = [
  "This is a NEW program for the car in the user message: write the whole program, not an edit patch.",
  "You are writing Hoodtap, a full-screen used-car inspection app a buyer holds at the seller's lot. Plain English for a non-expert. Never say the car is safe. Never write dollar amounts or repair cost estimates.",
  "Exactly five phases, routed by $screen: \"scan\", \"outside\", \"inside\", \"drive\", \"deal\". Write $screen = \"scan\", bar = PhaseBar(\"screen\", [PhaseTab(\"scan\", \"Scan\"), PhaseTab(\"outside\", \"Walk around\"), PhaseTab(\"inside\", \"Cabin & engine\"), PhaseTab(\"drive\", \"Test drive\"), PhaseTab(\"deal\", \"Deal\")], $screen) and body = a nested ternary on $screen that picks one Phase statement per phase.",
  "scan phase: ScanSummary with the TOTALS numbers; CarThermal(body, HotZones) where body is one of the body options in the CAR line, with one HotZone per top component family (heat = its share, count = its complaints, action @Set($zone, \"<family name>\")); a RecallTag for every recall; zoneComplaints = Query(\"complaints_by_component\", {component: $zone}, {total: 0, rows: []}) as its own statement and ComplaintList(zoneComplaints.rows). Set $zone to the top family name.",
  "outside and inside phases: 8 to 14 InspectionSteps in total. Every group in RECALL GROUPS gets at least one step whose recall argument is one of that group's campaign numbers: write these recall steps first, one per group, and give two groups their own steps even when they share a family (e.g. SERVICE BRAKES and SERVICE BRAKES, HYDRAULIC). Each step names one evidence group's family as its part argument (the family of its recall, or of the part being checked) and cites ODI numbers only from that group: 3 numbers, or every number in it when it lists fewer than 3. Never cite a number from a different group, and never invent an ODI or campaign number. Argument order: InspectionStep(\"s1\", zone, part, title, how, severity, [odi numbers], $s1, recall) with recall last and left out when the step has no recall; bind each step to its own variable ($s1, $s2 and so on).",
  "Every InspectionStep statement you write must be listed in the children of the outside or inside Phase (directly or inside a Row): a step that no Phase lists is never shown.",
  "inside phase also shows DashLamps for warning lights owners reported, each citing ODI numbers whose component matches that lamp.",
  "drive phase: SpeedScrub(\"mph\", 90, $mph) and SymptomBands built from SPEED COMPLAINTS and evidence-group complaints whose mph column is filled: SymptomBand(from_mph, to_mph, part, symptom, [odi numbers], $mph), where part is one component family and every ODI number cited is a complaint of that family (at least one).",
  "deal phase: OfferMeter(\"asking\", [Leverage...], $asking): recall leverage uses the campaign number as source; failed-check leverage uses an ODI number as source and active = ($sN == \"fail\"). WalkAwayStamp(triggered = an || expression over the high-severity step variables, rules), where each rule is WalkAwayRule(text, part, [evidence numbers]) and every evidence number belongs to the family in part: its ODI numbers, plus that family's recall campaign number when it has one. Add GoButton(\"Saved cars\", @Navigate(\"garage\")).",
  "End each of the first four phases with a GoButton that moves to the next phase with @Set($screen, \"...\").",
  "Use only the components listed in this prompt. There is no Button, Stack, Card, Table, TextContent, Select or Form.",
  "Declare every Query as its own statement; never put Query(...) inside another call.",
  "ODI numbers and campaign numbers are strings, e.g. \"11296946\" and \"13V584000\".",
];

export const systemPrompt = () => library.prompt({ preamble: PREAMBLE, additionalRules: RULES, tools: TOOLS, editMode: true, bindings: true, toolCalls: true });
