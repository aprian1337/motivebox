import React from "react";
import { PageTitle } from "../shared.js";

type When = "NEXT" | "SOON" | "LATER";

/** Follows the phases in MOTIVEBOX.md. Update both together. */
const MODULES: Array<{ name: string; what: string; when: When }> = [
  {
    name: "Creative Learning",
    what: "Lessons from published episodes, approved by the creator.",
    when: "NEXT",
  },
  { name: "YouTube upload", what: "Exports go to a channel as private drafts.", when: "NEXT" },
  {
    name: "Payments in dollars",
    what: "Credits and passes for customers outside Indonesia.",
    when: "NEXT",
  },
  {
    name: "Review queue",
    what: "Everything the content check refused, with a second look.",
    when: "SOON",
  },
  { name: "Plan builder", what: "New prices as versions, without a release.", when: "SOON" },
  {
    name: "Refunds through the gateway",
    what: "One button here instead of the Midtrans dashboard.",
    when: "SOON",
  },
  { name: "Alerts", what: "A message when failures or spend leave the usual range.", when: "SOON" },
  {
    name: "Routing per task",
    what: "Moves work to another model when one gets worse or dearer.",
    when: "LATER",
  },
  {
    name: "Read-only visits",
    what: "See a workspace the way its owner does, written down.",
    when: "LATER",
  },
  {
    name: "Compliance exports",
    what: "The audit log and a customer's data as files.",
    when: "LATER",
  },
];

const TONES: Record<When, string> = {
  NEXT: "bg-ink text-canvas",
  SOON: "bg-accent-soft text-accent-text",
  LATER: "bg-muted text-ink-secondary",
};

export const RoadmapPage: React.FC = () => (
  <>
    <PageTitle title="Roadmap & Modules" />
    <p className="mb-8 max-w-[60ch] text-[17px] text-ink-secondary">
      What this console cannot do yet. Nothing here is running.
    </p>
    <ul className="max-w-[760px]">
      {MODULES.map(({ name, what, when }) => (
        <li
          key={name}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-6 border-t border-line py-4"
        >
          <div>
            <p className="text-[15px] font-semibold">{name}</p>
            <p className="mt-0.5 text-[15px] text-ink-secondary">{what}</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${TONES[when]}`}>{when}</span>
        </li>
      ))}
    </ul>
  </>
);
