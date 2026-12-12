// Netlify Edge Function for live custom cars. Not deployed until the builder approves (T12).
import { getStore } from "@netlify/blobs";
import { handleGenerate } from "../shared/generate-core.ts";

declare const Netlify: { env: { get(name: string): string | undefined } };

async function incrementDaily(day: string): Promise<number> {
  const store = getStore("hoodtap-daily");
  const key = `count-${day}`;
  // Blobs has no atomic increment; under a race a few extra calls can slip past the cap, which the
  // per-IP rate limit bounds. The cap is a budget guard, not a billing meter.
  const cur = Number((await store.get(key)) ?? "0") || 0;
  await store.set(key, String(cur + 1));
  return cur + 1;
}

export default (req: Request) => handleGenerate(req, { env: (n) => Netlify.env.get(n), incrementDaily, fetch });

export const config = {
  path: "/api/generate",
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
