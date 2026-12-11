import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { render } from "../../scripts/build-prompt";

it("the committed system prompt is generated from the current library (run `npm run prompt`)", () => {
  expect(readFileSync(new URL("./system-prompt.ts", import.meta.url), "utf8")).toBe(render());
});
