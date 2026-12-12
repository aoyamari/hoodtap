// Screen frame pieces: phase bar, notes and go buttons (App, Phase and Row live in index.tsx).
import { action, defineComponent, reactive, useIsStreaming, useStateField, useTriggerAction } from "@openuidev/react-lang";
import { z } from "zod";
import { arr, str, useHost } from "./context";

export const PhaseTab = defineComponent({
  name: "PhaseTab",
  description: "One inspection phase in the PhaseBar. id is the $screen value it selects.",
  props: z.object({ id: z.string(), label: z.string() }),
  component: ({ props }) => <span>{str(props.label)}</span>,
});

export const PhaseBar = defineComponent({
  name: "PhaseBar",
  description: "Top bar of inspection phases. value binds the current screen id (use $screen).",
  props: z.object({ name: z.string(), tabs: z.array(PhaseTab.ref), value: reactive(z.string().optional()) }),
  component: ({ props }) => {
    const field = useStateField(props.name, props.value);
    const { failCount = 0 } = useHost();
    const tabs = arr<{ props?: { id?: unknown; label?: unknown } }>(props.tabs);
    return (
      <nav className="ht-phasebar" data-testid="phasebar" aria-label="Inspection phases">
        {tabs.map((t, i) => {
          const id = str(t.props?.id);
          const on = field.value === id;
          return (
            <button key={id || i} type="button" data-phase={id} aria-current={on ? "step" : undefined} className={on ? "on" : ""} onClick={() => field.setValue(id)}>
              <span className="ht-phasebar-n">{i + 1}</span>
              {str(t.props?.label) || id}
              {id === "deal" && failCount > 0 && (
                <span className="ht-phasebar-badge" data-testid="fail-badge">{failCount} fail</span>
              )}
            </button>
          );
        })}
      </nav>
    );
  },
});

export const Note = defineComponent({
  name: "Note",
  description: "Short plain-language note. tone info, warn or danger.",
  props: z.object({ text: z.string(), tone: z.enum(["info", "warn", "danger"]).optional() }),
  component: ({ props }) => <p className={`ht-note ht-tone-${props.tone ?? "info"}`} data-testid="note">{str(props.text)}</p>,
});

export const GoButton = defineComponent({
  name: "GoButton",
  description: "Button that runs an action, e.g. @Set($screen, \"drive\") or @Navigate(\"garage\").",
  props: z.object({ label: z.string(), action: action() }),
  component: ({ props }) => {
    const trigger = useTriggerAction();
    const streaming = useIsStreaming();
    return (
      <button type="button" className="ht-go" data-go={str(props.label)} disabled={streaming} onClick={() => { trigger(str(props.label), undefined, props.action); window.scrollTo?.({ top: 0 }); }}>
        {str(props.label)} <span aria-hidden>→</span>
      </button>
    );
  },
});
