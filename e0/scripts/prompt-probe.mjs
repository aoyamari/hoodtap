import { library, TOOLS } from "../harness/lib.mjs";
const p = library.prompt({ tools: TOOLS, editMode: true, bindings: true, toolCalls: true });
console.log("chars", p.length);
console.log(p);
