// Headless render check for E0 (d). The driver injects one generated program plus that car's
// NHTSA rows; the program is streamed into a full-screen Renderer like a recorded preset.
import { createElement as h, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Renderer } from "@openuidev/react-lang";
const { library } = await import(new URLSearchParams(location.search).get("lib") === "v2" ? "./lib-v2.mjs" : "./lib.mjs");
import { family } from "../scripts/families.mjs";
window.__log = []; window.__toolCalls = {};
const log = (kind, data) => window.__log.push({ t: Math.round(performance.now()), kind, data });
let setJob;
function Shell() {
  const [job, _set] = useState(null); setJob = _set;
  const [response, setResponse] = useState(""); const [streaming, setStreaming] = useState(true);
  useEffect(() => {
    if (!job) return;
    let i = 0; setResponse(""); setStreaming(true);
    const id = setInterval(() => { i += job.chunk; setResponse(job.program.slice(0, i)); if (i >= job.program.length) { clearInterval(id); setStreaming(false); log("stream-end", {}); } }, 8);
    return () => clearInterval(id);
  }, [job]);
  if (!job) return h("div", null, "idle");
  const rows = job.rows, recalls = job.recalls;
  const counted = (name, fn) => async (args) => { window.__toolCalls[name] = (window.__toolCalls[name] ?? 0) + 1; log("tool", { name, args }); await new Promise((r) => setTimeout(r, 30)); return fn(args ?? {}); };
  const toolProvider = {
    complaints_by_component: counted("complaints_by_component", ({ component }) => {
      const want = String(component ?? "").toUpperCase(), fam = family(want);
      const hit = rows.filter((r) => r.fams.includes(fam) || r.comps.toUpperCase().includes(want));
      return { total: hit.length, rows: hit.slice(0, 25).map(({ fams, comps, ...r }) => r) };
    }),
    recalls: counted("recalls", () => ({ rows: recalls })),
  };
  return h(Renderer, { response, library, isStreaming: streaming, toolProvider,
    onAction: (e) => log("action", { type: e.type, params: e.params }),
    onStateUpdate: (s) => log("state", s),
    onError: (errs) => log("onError", { streaming, errs: errs.map((e) => ({ code: e.code, severity: e.severity ?? "error", statementId: e.statementId ?? null, source: e.source ?? null, message: String(e.message ?? "").slice(0, 300) })) }) });
}
window.__load = (job) => setJob({ chunk: 48, ...job });
createRoot(document.getElementById("root")).render(h(Shell));
