import { PROMPT_HASH } from "../generated/system-prompt";
/** Changes whenever the library or prompt changes; garage entries and presets carry it (R19). */
export const PIPELINE_VERSION = `2.${PROMPT_HASH.slice(0, 8)}`;
