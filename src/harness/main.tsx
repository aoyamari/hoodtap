// Dev/eval-only page (not in the production build): renders one program against one snapshot with
// the real library and the live rhythm, and records render errors for scripts/lib/render-check.ts.
import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { Renderer } from "@openuidev/react-lang";
import { buildIndex, complaintsByComponent, recallRows, type Snapshot } from "../domain/evidence";
import { stripFences } from "../domain/stream";
import { library } from "../ui/library";
import { EvidenceContext } from "../ui/library/context";
import { replay } from "../app/batcher";
import "../ui/library/hoodtap.css";
import "../app/app.css";

type Log = { kind: string; at: number; data?: unknown };
declare global { interface Window { __load?: (job: { program: string; snapshot: Snapshot }) => void; __log: Log[]; __toolCalls: Record<string, number> } }
window.__log = [];
window.__toolCalls = {};
const log = (kind: string, data?: unknown) => window.__log.push({ kind, at: performance.now(), data });

function Harness({ program, snapshot }: { program: string; snapshot: Snapshot }) {
  const ix = useMemo(() => buildIndex(snapshot), [snapshot]);
  const [text, setText] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(true);
  const [cuts, setCuts] = useState<Record<string, number>>({});
  useEffect(() => replay(program, (t) => { setText(stripFences(t)); log("flush", t.length); }, () => { setStreaming(false); log("stream-end"); }), [program]);
  const tools = useMemo(() => ({
    complaints_by_component: async (a: Record<string, unknown>) => { window.__toolCalls.complaints_by_component = (window.__toolCalls.complaints_by_component ?? 0) + 1; return complaintsByComponent(ix, a.component); },
    recalls: async () => { window.__toolCalls.recalls = (window.__toolCalls.recalls ?? 0) + 1; return recallRows(ix); },
  }), [ix]);
  return (
    <div className="hx">
      <EvidenceContext.Provider value={{ ix, cuts, setCut: (s, d) => setCuts((c) => ({ ...c, [s]: d ?? 0 })) }}>
        <Renderer response={text} library={library} isStreaming={streaming} toolProvider={tools} publishObservability={false}
          onError={(errs) => log("onError", { streaming, errs: errs.map((e) => ({ code: e.code, message: String(e.message).slice(0, 300), severity: e.severity ?? "error", statementId: (e as { statementId?: string }).statementId })) })}
          onAction={(ev) => log("action", { type: ev.type })} />
      </EvidenceContext.Provider>
    </div>
  );
}

window.addEventListener("error", (e) => log("pageerror", String(e.message)));
window.__load = (job) => { log("load"); createRoot(document.getElementById("root")!).render(<Harness program={job.program} snapshot={job.snapshot} />); };
