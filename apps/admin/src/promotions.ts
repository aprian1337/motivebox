import type { Audience, Promotion, PromotionPlan, Reward } from "./api.js";
import { count, idr, plural } from "./format.js";

type Segment = Extract<Audience, { who: "segment" }>;
export type Rule = Segment["rules"][number];
export type Fact = Rule["fact"];
export type Tier = Segment["tiers"][number];
export type ShopItem = Extract<Reward, { kind: "discount" }>["items"][number];
export type PassPlan = Extract<Reward, { kind: "pass_days" }>["plan"];

export const PASSES: Record<PassPlan, string> = {
  editor: "Editor Pass",
  pro: "Pro Pass",
  studio: "Studio Pass",
};
export const PACK_ITEMS: ShopItem[] = [
  "starter_pack",
  "creator_pack",
  "pro_pack",
  "studio_pack",
  "long_pack",
  "channel_pack",
];
export const PASS_ITEMS: ShopItem[] = ["editor_pass", "pro_pass", "studio_pass"];
export const itemName = (item: ShopItem) =>
  item
    .split("_")
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(" ");

export const TIERS: Record<Tier, string> = {
  trial: "Never paid",
  credits: "Credits only",
  editor: "Editor Pass",
  pro: "Pro Pass",
  studio: "Studio Pass",
};

/** What a rule asks about, and the unit of its number. */
export const FACTS: Record<Fact, { label: string; unit: string }> = {
  days_since_seen: { label: "Not here for", unit: "days" },
  days_since_signup: { label: "Signed up", unit: "days ago" },
  paid_idr: { label: "Paid in total", unit: "rupiah" },
  payments: { label: "Payments", unit: "" },
  days_since_payment: { label: "Last paid", unit: "days ago" },
  exports: { label: "Videos exported", unit: "" },
  days_since_export: { label: "Last export", unit: "days ago" },
  credits_left: { label: "Credits left", unit: "" },
  credits_used30d: { label: "Credits used in 30 days", unit: "" },
  days_to_pass_end: { label: "Pass ends in", unit: "days" },
  days_since_pass_end: { label: "Pass ended", unit: "days ago" },
};

export const STATES: Record<string, { label: string; tone: string }> = {
  draft: { label: "Draft", tone: "text-ink-secondary" },
  scheduled: { label: "Scheduled", tone: "text-accent-text" },
  running: { label: "Running", tone: "text-ok" },
  paused: { label: "Paused", tone: "text-warn" },
  ended: { label: "Ended", tone: "text-ink-secondary" },
};

export const GIFT_STATUSES: Record<string, { label: string; tone: string }> = {
  waiting: { label: "Not used yet", tone: "text-accent-text" },
  opened: { label: "Opened", tone: "text-ok" },
  used: { label: "Bought with it", tone: "text-ok" },
  expired: { label: "Ran out", tone: "text-ink-secondary" },
  control: { label: "Got nothing, to compare", tone: "text-ink-secondary" },
};

/** "100 promo credits", for lists. */
export function rewardText(reward: Reward): string {
  switch (reward.kind) {
    case "credits":
      return `${plural(reward.credits, "promo credit")} for ${plural(reward.valid_days, "day")}`;
    case "pass_days":
      return `${plural(reward.days, "day")} of ${PASSES[reward.plan]}`;
    case "pack_bonus":
      return `${reward.percent}% more credits with a pack`;
    case "discount":
      return `${reward.percent}% off`;
  }
}

export function ruleText({ fact, min, max }: Rule): string {
  const { label, unit } = FACTS[fact];
  const number = (value: number) => (fact === "paid_idr" ? idr(value) : count(value));
  const range =
    min != null && max != null
      ? min === max
        ? number(min)
        : `${number(min)} to ${number(max)}`
      : min != null
        ? `${number(min)} or more`
        : `${number(max ?? 0)} or less`;
  return `${label}: ${range}${unit && unit !== "rupiah" ? ` ${unit}` : ""}`;
}

export function audienceText(audience: Audience): string {
  if (audience.who === "everyone") return "Everyone";
  if (audience.who === "chosen") return plural(audience.workspaces.length, "chosen workspace");
  return [...audience.tiers.map((tier) => TIERS[tier]), ...audience.rules.map(ruleText)].join(", ");
}

export const isGift = (reward: Reward) => reward.kind === "credits" || reward.kind === "pass_days";

export const NEW_PLAN: PromotionPlan = {
  name: "",
  headline: "A gift for you",
  message: "",
  reward: { kind: "credits", credits: 100, valid_days: 30 },
  // The loyal ones, as the server describes them.
  audience: {
    who: "segment",
    tiers: [],
    rules: [
      { fact: "payments", min: 3, max: null },
      { fact: "days_since_seen", min: null, max: 30 },
    ],
  },
  delivery: "once",
  code: null,
  starts_at: null,
  ends_at: null,
  open_days: 14,
  max_people: null,
  quiet_days: 30,
  holdout_percent: 0,
  notify: false,
};

/** The plan of an earlier promotion, to change it or to start a new one from it. */
export const planOf = (p: Promotion): PromotionPlan => ({
  name: p.name,
  headline: p.headline,
  message: p.message,
  reward: p.reward,
  audience: p.audience,
  delivery: p.delivery as PromotionPlan["delivery"],
  code: p.code,
  starts_at: new Date(p.starts_at) > new Date() ? p.starts_at : null,
  ends_at: p.ends_at,
  open_days: p.open_days,
  max_people: p.max_people,
  quiet_days: p.quiet_days,
  holdout_percent: p.holdout_percent,
  notify: p.notify,
});
