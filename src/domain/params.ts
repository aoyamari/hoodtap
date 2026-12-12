// Model call parameters, locked on the server (R5, R9): the browser cannot change any of them.
export const MODEL_PARAMS = {
  reasoning_effort: "none",
  temperature: 0.2,
  max_tokens: 8000,
  stream: true,
  stream_options: { include_usage: true },
} as const;

/** Rate limit and daily cap for the live path (R9, R23). */
export const LIVE_LIMITS = { perIpPerMinute: 10, dailyCapDefault: 1000, blobsTimeoutMs: 2000 } as const;
