import type { PublishingResponse } from "./api.js";

const ADDED = "2026-12-24T00:00:00Z";

/** What the demo episode shows on its Publish page. */
export const SAMPLE_PUBLISHING: PublishingResponse = {
  readiness: {
    findings: [
      {
        key: "sample-sources",
        kind: "no_sources",
        level: "look",
        scene_ids: [],
        quotes: [],
        accepted: false,
      },
      {
        key: "sample-health",
        kind: "sensitive",
        level: "look",
        scene_ids: [],
        subject: "health",
        quotes: [],
        accepted: false,
      },
    ],
    disclosure: { needed: false, scene_ids: [] },
    compared_with: 0,
    has_scenes: true,
    source_count: 0,
  },
  kit: {
    title_options: [
      { text: "Why Your Legs Hurt Two Days Later", why: "It names a pain that viewers know." },
      {
        text: "Lactic Acid Is Not the Reason You Are Sore",
        why: "It takes away something people believe.",
      },
      {
        text: "What 48 Hours Do to a Tired Muscle",
        why: "The figure promises a clear answer.",
      },
    ],
    intro:
      "Sore legs two days after training do not come from lactic acid. This is what really happens in the muscle, and why it peaks around 48 hours.",
    tags: ["muscle soreness", "DOMS", "lactic acid myth", "why muscles hurt"],
    cover_lines: ["Not lactic acid", "48 hours later", "Your coach was wrong"],
  },
  thumbnail: null,
  origins: [
    {
      asset_id: "01950100-0000-7000-8000-000000000020",
      what: "sprite",
      origin: "motivebox",
      name: "Raka",
      scene_ids: [],
      sha256: "",
      added_at: ADDED,
    },
    {
      asset_id: "01950100-0000-7000-8000-000000000011",
      what: "bgm",
      origin: "motivebox",
      name: "Editorial Warmth",
      scene_ids: [],
      sha256: "",
      added_at: ADDED,
    },
  ],
  can_make_shorts: false,
  moments: [],
  shorts: [],
  short_of: null,
};
