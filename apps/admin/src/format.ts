const TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

export const when = (iso: string) => TIME.format(new Date(iso));
const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
export const date = (iso: string) => DATE.format(new Date(iso));
export const idr = (value: number) => `Rp ${Math.round(value).toLocaleString("id-ID")}`;
/** What a customer paid, in the currency they paid it in. */
export const paid = (p: { amount_idr: number; amount_usd_cents?: number | null }) =>
  p.amount_usd_cents ? `$${(p.amount_usd_cents / 100).toFixed(2)}` : idr(p.amount_idr);
/** For a headline figure: 11781000 is "Rp 11.8M". */
export const idrShort = (value: number) =>
  value < 1e6
    ? idr(value)
    : `Rp ${(value / 1e6).toLocaleString("en-US", { maximumFractionDigits: 1 })}M`;
export const day = (iso: string) => DAY.format(new Date(iso));

/** How long ago, in the largest unit that fits. */
export function ago(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "Now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h ago`;
  return `${Math.round(minutes / 1440)} days ago`;
}

export const count = (value: number) => value.toLocaleString("en-US");
/** "1 day", "30 days". */
export const plural = (value: number, one: string, many = `${one}s`) =>
  `${count(value)} ${value === 1 ? one : many}`;

export const usd = (value: string | number) =>
  Number(value).toLocaleString("en-US", { style: "currency", currency: "USD" });

export function size(bytes: number): string {
  if (bytes < 1e6) return `${Math.round(bytes / 1e3)} KB`;
  return bytes < 1e9 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e9).toFixed(1)} GB`;
}

export const STAGES: Record<string, string> = {
  research: "Research",
  topic_ideas: "Topic ideas",
  script: "Script",
  voice: "Voice",
  scene_voice: "Voice of one scene",
  transcribe: "Own recording",
  scene_plan: "Scene plan",
  translate: "Translation",
  scene_clip: "Video clips",
  footage: "Camera footage",
  scene_footage: "Camera footage",
  custom_scene: "Own scenes",
  own_clip: "Own clips",
  youtube_upload: "YouTube uploads",
  character_sheet: "Character drawings",
  scene_visuals: "Scene drawing",
  scene_regen: "Scene drawing",
  film: "Whole video by AI",
  soundtrack: "Sound effects by AI",
  publish_kit: "Titles and description",
  thumbnail: "Thumbnail",
  short_moments: "Moments for Shorts",
  short: "Shorts",
  render: "Export",
};

export const STATUSES: Record<string, { label: string; tone: string }> = {
  queued: { label: "Waiting", tone: "text-ink-secondary" },
  running: { label: "Running", tone: "text-accent-text" },
  succeeded: { label: "Done", tone: "text-ok" },
  canceled: { label: "Canceled", tone: "text-ink-secondary" },
  failed: { label: "Failed", tone: "text-err" },
  dead_letter: { label: "Failed", tone: "text-err" },
};

export const ACTIONS: Record<string, string> = {
  "admin.sign_in": "Signed in",
  "admin.setup": "Set up their sign-in",
  "admin.password_reset": "Chose a new password",
  "organization.suspend": "Suspended a workspace",
  "organization.reactivate": "Reactivated a workspace",
  "organization.set_ai_access": "Changed AI access",
  "credits.adjust": "Adjusted credits",
  "pass.set": "Changed a pass",
  "payment.resolve": "Solved a payment",
  "payout.settle": "Settled a payout",
  "promotion.create": "Planned a promotion",
  "promotion.update": "Changed a promotion",
  "promotion.delete": "Deleted a promotion",
  "promotion.launch": "Launched a promotion",
  "promotion.pause": "Paused a promotion",
  "promotion.resume": "Resumed a promotion",
  "promotion.end": "Ended a promotion",
  "user.password_reset_link": "Made a password link",
  "invite.create": "Invited a creator",
  "invite.revoke": "Withdrew an invitation",
  "job.retry": "Retried a job",
  "job.cancel": "Canceled a job",
  "google.save": "Set up Google",
  "google.remove": "Removed Google",
  "settings.save": "Changed a service",
  "settings.remove": "Removed a service",
  "telegram.save": "Set up Telegram",
  "telegram.remove": "Removed Telegram",
  "content.decide": "Judged a refused text",
  "operator.invite": "Added an operator",
  "operator.update": "Changed an operator",
};
