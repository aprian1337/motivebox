import React, { useEffect, useState } from "react";
import { Coins, Percent, Plus, Ticket, TrendUp, X, type Icon } from "@phosphor-icons/react";
import { Modal } from "@motivebox/ui";
import {
  adminApi,
  type Audience,
  type Promotion,
  type PromotionPlan,
  type PromotionPreview,
  type Reward,
} from "../api.js";
import { count, idr, plural } from "../format.js";
import {
  FACTS,
  NEW_PLAN,
  PACK_ITEMS,
  PASSES,
  PASS_ITEMS,
  TIERS,
  audienceText,
  isGift,
  itemName,
  rewardText,
  type Fact,
  type PassPlan,
  type Rule,
  type ShopItem,
  type Tier,
} from "../promotions.js";
import { FormError, useLoad, useSubmit } from "../shared.js";

const REWARDS: { kind: Reward["kind"]; label: string; text: string; icon: Icon }[] = [
  { kind: "credits", label: "Promo credits", text: "Kept apart from bought ones", icon: Coins },
  { kind: "pass_days", label: "Days of a pass", text: "Runs once it is opened", icon: Ticket },
  { kind: "pack_bonus", label: "More with a pack", text: "Promo credits on top", icon: TrendUp },
  { kind: "discount", label: "Lower price", text: "On packs and passes", icon: Percent },
];
const FRESH: Record<Reward["kind"], Reward> = {
  credits: { kind: "credits", credits: 100, valid_days: 30 },
  pass_days: { kind: "pass_days", plan: "editor", days: 14 },
  pack_bonus: { kind: "pack_bonus", percent: 25, valid_days: 30, items: [], every_purchase: false },
  discount: { kind: "discount", percent: 20, items: [], every_purchase: false },
};
const HEADLINES: Record<Reward["kind"], string> = {
  credits: "A gift for you",
  pass_days: "A gift for you",
  pack_bonus: "More credits with your next pack",
  discount: "A lower price for you",
};

/** Below this a pack earns less than the plan for launch expects. */
const THIN_MARGIN = 20;

const Part: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="mb-12">
    <h2 className="mb-5 font-display text-2xl font-extrabold tracking-[-0.03em]">{title}</h2>
    {children}
  </section>
);

const NumberField: React.FC<{
  id: string;
  label: string;
  hint?: string;
  unit?: string;
  value: number | null | undefined;
  min?: number;
  max?: number;
  required?: boolean;
  placeholder?: string;
  onChange: (value: number | null) => void;
}> = ({ id, label, hint, unit, value, min = 0, max, required = false, placeholder, onChange }) => (
  <div className="mb-field">
    <label className="mb-label" htmlFor={id}>
      {label}
      {hint ? <span>{hint}</span> : null}
    </label>
    <div className="con-number">
      <input
        id={id}
        type="number"
        inputMode="numeric"
        className="mb-input mb-mono"
        min={min}
        max={max}
        step={1}
        required={required}
        placeholder={placeholder}
        value={value ?? ""}
        onChange={(e) =>
          onChange(e.target.value === "" ? null : Math.round(Number(e.target.value)))
        }
      />
      {unit ? <span aria-hidden="true">{unit}</span> : null}
    </div>
  </div>
);

/** Buttons of which one is picked. */
function Pick<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="mb-segmented mb-6 max-w-[520px]">
      {(Object.entries(options) as [T, string][]).map(([id, text]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
          {text}
        </button>
      ))}
    </div>
  );
}

const Items: React.FC<{
  all: ShopItem[];
  value: ShopItem[];
  onChange: (value: ShopItem[]) => void;
}> = ({ all, value, onChange }) => (
  <fieldset className="mb-field">
    <legend className="mb-label">
      Counts for<span>{value.length ? "" : "Everything, until you pick some"}</span>
    </legend>
    <div className="con-chips">
      {all.map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={value.includes(item)}
          onClick={() =>
            onChange(value.includes(item) ? value.filter((i) => i !== item) : [...value, item])
          }
        >
          {itemName(item)}
        </button>
      ))}
    </div>
  </fieldset>
);

const RewardFields: React.FC<{ reward: Reward; onChange: (reward: Reward) => void }> = ({
  reward,
  onChange,
}) => {
  const days = (value: number, set: (days: number) => Reward) => (
    <NumberField
      id="valid-days"
      label={reward.kind === "pack_bonus" ? "Good for" : "Good for, once opened"}
      unit="days"
      min={1}
      max={365}
      required
      value={value || null}
      onChange={(next) => onChange(set(next ?? 0))}
    />
  );
  const every = (value: boolean, set: (every: boolean) => Reward) => (
    <Pick
      label="How often"
      options={{ once: "Next purchase", every: "Every purchase" }}
      value={value ? "every" : "once"}
      onChange={(next) => onChange(set(next === "every"))}
    />
  );
  switch (reward.kind) {
    case "credits":
      return (
        <div className="grid gap-x-4 sm:grid-cols-2">
          <NumberField
            id="reward-credits"
            label="Credits for each"
            min={1}
            max={10_000}
            required
            value={reward.credits || null}
            onChange={(next) => onChange({ ...reward, credits: next ?? 0 })}
          />
          {days(reward.valid_days, (valid_days) => ({ ...reward, valid_days }))}
        </div>
      );
    case "pass_days":
      return (
        <div className="grid gap-x-4 sm:grid-cols-2">
          <div className="mb-field">
            <label className="mb-label" htmlFor="reward-plan">
              Pass
            </label>
            <select
              id="reward-plan"
              className="mb-select"
              value={reward.plan}
              onChange={(e) => onChange({ ...reward, plan: e.target.value as PassPlan })}
            >
              {Object.entries(PASSES).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <NumberField
            id="reward-days"
            label="Runs for"
            unit="days"
            min={1}
            max={366}
            required
            value={reward.days || null}
            onChange={(next) => onChange({ ...reward, days: next ?? 0 })}
          />
        </div>
      );
    case "pack_bonus":
      return (
        <>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <NumberField
              id="reward-percent"
              label="Extra credits"
              unit="%"
              min={1}
              max={200}
              required
              value={reward.percent || null}
              onChange={(next) => onChange({ ...reward, percent: next ?? 0 })}
            />
            {days(reward.valid_days, (valid_days) => ({ ...reward, valid_days }))}
          </div>
          <Items
            all={PACK_ITEMS}
            value={reward.items}
            onChange={(items) => onChange({ ...reward, items })}
          />
          {every(reward.every_purchase, (every_purchase) => ({ ...reward, every_purchase }))}
        </>
      );
    case "discount":
      return (
        <>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <NumberField
              id="reward-percent"
              label="Off the price"
              unit="%"
              min={1}
              max={70}
              required
              value={reward.percent || null}
              onChange={(next) => onChange({ ...reward, percent: next ?? 0 })}
            />
          </div>
          <Items
            all={[...PACK_ITEMS, ...PASS_ITEMS]}
            value={reward.items}
            onChange={(items) => onChange({ ...reward, items })}
          />
          {every(reward.every_purchase, (every_purchase) => ({ ...reward, every_purchase }))}
        </>
      );
  }
};

const SegmentFields: React.FC<{
  audience: Extract<Audience, { who: "segment" }>;
  onChange: (audience: Audience) => void;
}> = ({ audience, onChange }) => {
  const { data: presets, error, reload } = useLoad(adminApi.segments, "segments");
  const { tiers, rules } = audience;
  const setRule = (at: number, rule: Rule) =>
    onChange({ ...audience, rules: rules.map((old, i) => (i === at ? rule : old)) });
  return (
    <>
      <fieldset className="mb-field">
        <legend className="mb-label">
          Ready-made<span>The number is how many fit now</span>
        </legend>
        {error ? (
          <p role="alert" className="text-sm text-err">
            {error}{" "}
            <button type="button" className="mb-text-btn ml-2" onClick={reload}>
              Try again
            </button>
          </p>
        ) : presets ? (
          <div className="con-chips">
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                aria-pressed={JSON.stringify(preset.audience) === JSON.stringify(audience)}
                onClick={() => onChange(preset.audience)}
              >
                {preset.name}
                <span>{count(preset.matching)}</span>
              </button>
            ))}
          </div>
        ) : (
          <p role="status" className="text-sm text-ink-secondary">
            Counting...
          </p>
        )}
      </fieldset>
      <fieldset className="mb-field">
        <legend className="mb-label">
          Plan<span>{tiers.length ? "" : "Any, until you pick some"}</span>
        </legend>
        <div className="con-chips">
          {(Object.entries(TIERS) as [Tier, string][]).map(([tier, name]) => (
            <button
              key={tier}
              type="button"
              aria-pressed={tiers.includes(tier)}
              onClick={() =>
                onChange({
                  ...audience,
                  tiers: tiers.includes(tier) ? tiers.filter((t) => t !== tier) : [...tiers, tier],
                })
              }
            >
              {name}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="mb-field">
        <legend className="mb-label">
          Rules<span>All of them have to be true</span>
        </legend>
        {rules.map((rule, i) => {
          const { label, unit } = FACTS[rule.fact];
          const edge = (side: "min" | "max", word: string) => (
            <label className="con-number">
              <span className="sr-only">
                {label}, {word}
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                className="mb-input mb-mono"
                placeholder={word}
                value={rule[side] ?? ""}
                onChange={(e) =>
                  setRule(i, {
                    ...rule,
                    [side]: e.target.value === "" ? null : Math.round(Number(e.target.value)),
                  })
                }
              />
            </label>
          );
          return (
            <div key={i} className="con-rule">
              <select
                aria-label="What to look at"
                className="mb-select"
                value={rule.fact}
                onChange={(e) => setRule(i, { ...rule, fact: e.target.value as Fact })}
              >
                {(Object.entries(FACTS) as [Fact, { label: string }][]).map(([fact, one]) => (
                  <option key={fact} value={fact}>
                    {one.label}
                  </option>
                ))}
              </select>
              {edge("min", "at least")}
              {edge("max", "at most")}
              <span className="text-sm text-ink-secondary">{unit}</span>
              <button
                type="button"
                className="mb-icon-btn"
                aria-label={`Remove the rule about ${label.toLowerCase()}`}
                onClick={() => onChange({ ...audience, rules: rules.filter((_, at) => at !== i) })}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          );
        })}
        {rules.length < 12 ? (
          <button
            type="button"
            className="mb-btn"
            onClick={() =>
              onChange({
                ...audience,
                rules: [...rules, { fact: "days_since_seen", min: 30, max: null }],
              })
            }
          >
            <Plus size={18} aria-hidden="true" />
            Add a rule
          </button>
        ) : null}
      </fieldset>
    </>
  );
};

const ChosenFields: React.FC<{
  audience: Extract<Audience, { who: "chosen" }>;
  onChange: (audience: Audience) => void;
}> = ({ audience, onChange }) => {
  const [typed, setTyped] = useState("");
  const [names, setNames] = useState<Record<string, string>>({});
  const search = useLater(typed.trim(), 250);
  const { data, error } = useLoad(
    () => (search ? adminApi.organizations(search, 0) : Promise.resolve([])),
    search
  );
  const { workspaces } = audience;
  const unnamed = workspaces.filter((id) => !names[id]).slice(0, 20);
  useEffect(() => {
    for (const id of unnamed) {
      adminApi.organization(id).then(
        ({ organization }) => setNames((all) => ({ ...all, [id]: organization.name })),
        () => setNames((all) => ({ ...all, [id]: "A deleted workspace" }))
      );
    }
    // Only the names that are missing when the form opens. A picked one brings its name along.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const found = (data ?? []).filter((org) => !workspaces.includes(org.id)).slice(0, 6);
  return (
    <div className="mb-field">
      <label className="mb-label" htmlFor="find-workspace">
        Find a workspace
      </label>
      <input
        id="find-workspace"
        type="search"
        className="mb-input"
        placeholder="Workspace or email"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
      />
      {error ? <p className="mt-2 text-sm text-err">{error}</p> : null}
      {search && data && !found.length ? (
        <p className="mt-2 text-sm text-ink-secondary">Nothing else matches "{search}".</p>
      ) : null}
      {found.length ? (
        <ul className="mt-2 divide-y divide-line">
          {found.map((org) => (
            <li key={org.id} className="flex items-center justify-between gap-4 py-2">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{org.name}</span>
                <span className="block truncate text-sm text-ink-secondary">{org.owner_email}</span>
              </span>
              {org.ai_access === "credits" ? (
                <button
                  type="button"
                  className="mb-btn"
                  onClick={() => {
                    setNames({ ...names, [org.id]: org.name });
                    onChange({ who: "chosen", workspaces: [...workspaces, org.id] });
                  }}
                >
                  Add
                </button>
              ) : (
                <span className="text-sm text-ink-secondary">Pays nothing</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {workspaces.length ? (
        <ul className="con-chips mt-4" aria-label="Chosen workspaces">
          {workspaces.map((id) => (
            <li key={id}>
              <button
                type="button"
                aria-pressed="true"
                aria-label={`Remove ${names[id] ?? "this workspace"}`}
                onClick={() =>
                  onChange({ who: "chosen", workspaces: workspaces.filter((one) => one !== id) })
                }
              >
                {names[id] ?? "Loading..."}
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};

/** The value, once it has stayed the same for a moment. */
function useLater<T>(value: T, ms: number): T {
  const [late, setLate] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setLate(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return late;
}

/** Who it reaches and what it costs, again after every change. */
function usePreview(plan: PromotionPlan) {
  const asked = useLater(
    JSON.stringify({
      audience: plan.audience,
      reward: plan.reward,
      quiet_days: plan.delivery === "code" ? 0 : plan.quiet_days,
      max_people: plan.max_people,
      holdout_percent: canCompare(plan) ? plan.holdout_percent : 0,
    }),
    300
  );
  return useLoad(() => adminApi.previewPromotion(JSON.parse(asked)), asked);
}

const canCompare = (plan: PromotionPlan) =>
  plan.delivery !== "code" && plan.audience.who !== "chosen";

const Costs: React.FC<{ plan: PromotionPlan; preview: PromotionPreview }> = ({ plan, preview }) => {
  const loses = preview.margins.filter((row) => row.margin_percent < 0);
  const thin = preview.margins.some(
    (row) => row.margin_percent >= 0 && row.margin_percent < THIN_MARGIN
  );
  const cost = `${preview.is_cost_measured ? "measured over the last 30 days" : "an estimate until enough was used"}`;
  const tone = (percent: number) =>
    percent < 0 ? "text-err" : percent < THIN_MARGIN ? "text-warn" : "";
  return (
    <>
      <p className="font-display text-[34px] leading-tight font-extrabold tracking-[-0.035em]">
        {plural(preview.people, "workspace")}
      </p>
      <p className="text-sm text-ink-secondary">
        {[
          plan.delivery === "code"
            ? "may use the code now."
            : plan.delivery === "ongoing"
              ? "get it now, and everybody who fits later."
              : "get it.",
          preview.had_recently
            ? `${count(preview.had_recently)} more had something in the last ${plural(plan.quiet_days, "day")}.`
            : "",
          preview.held_out ? `${count(preview.held_out)} stay without, to compare.` : "",
          plan.max_people && plan.max_people < preview.matching
            ? `${count(preview.matching)} fit.`
            : "",
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
      {preview.sample.length ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-accent-text">See who</summary>
          <ul className="mt-2 grid gap-2">
            {preview.sample.map((person) => (
              <li key={person.organization_id} className="min-w-0">
                <span className="block truncate">{person.email}</span>
                <span className="text-ink-secondary">
                  {TIERS[person.tier]}, here{" "}
                  {person.days_since_seen
                    ? `${plural(person.days_since_seen, "day")} ago`
                    : "today"}
                  {person.paid_idr ? `, paid ${idr(person.paid_idr)}` : ""}
                </span>
              </li>
            ))}
            {preview.people > preview.sample.length ? (
              <li className="text-ink-secondary">
                and {count(preview.people - preview.sample.length)} more
              </li>
            ) : null}
          </ul>
        </details>
      ) : null}

      {preview.cost_idr != null && preview.cost_each_idr != null ? (
        <dl className="mt-6 grid gap-3 border-t border-line pt-5">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-ink-secondary">Costs us at most</dt>
            <dd className="text-lg font-bold">{idr(preview.cost_idr)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 text-sm">
            <dt className="text-ink-secondary">For each</dt>
            <dd className="mb-mono">{idr(preview.cost_each_idr)}</dd>
          </div>
          {preview.worth_each_idr != null ? (
            <div className="flex items-baseline justify-between gap-4 text-sm">
              <dt className="text-ink-secondary">Worth to each</dt>
              <dd className="mb-mono">{idr(preview.worth_each_idr)}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {preview.margins.length ? (
        <div className="mt-6 border-t border-line pt-4">
          <table className="con-margins">
            <thead>
              <tr>
                <th>Left of the price</th>
                <th>Now</th>
                <th>With this</th>
              </tr>
            </thead>
            <tbody>
              {preview.margins.map((row) => (
                <tr key={row.item}>
                  <td>
                    {row.name}
                    <span>
                      {row.promo_credits
                        ? `+${count(row.promo_credits)} credits`
                        : idr(row.price_idr)}
                    </span>
                  </td>
                  <td>{Math.round(row.list_margin_percent)}%</td>
                  <td className={tone(row.margin_percent)}>{Math.round(row.margin_percent)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          {loses.length ? (
            <p role="alert" className="mt-3 text-sm text-err">
              {loses.length === 1 ? `${loses[0]!.name} is` : `${loses.length} of these are`} sold at
              a loss if every credit is used.
            </p>
          ) : thin ? (
            <p className="mt-3 text-sm text-warn">Little is left on the marked ones.</p>
          ) : null}
        </div>
      ) : null}
      {preview.cost_idr != null || preview.margins.length ? (
        <p className="mt-3 text-[13px] text-ink-secondary">
          If all of it is used. A credit costs us Rp{" "}
          {preview.credit_cost_idr.toLocaleString("en-US", { maximumFractionDigits: 1 })}, {cost}.
        </p>
      ) : null}
      {plan.notify && plan.delivery !== "code" ? (
        <p
          className={`mt-3 text-[13px] ${preview.email_ready ? "text-ink-secondary" : "text-err"}`}
        >
          {preview.email_ready
            ? `${plural(preview.by_email, "email")}. A free Resend account sends 100 a day, and the rest waits.`
            : "Email is not set up yet, so nothing is sent. The gift still shows in Studio."}
        </p>
      ) : null}
    </>
  );
};

const toLocal = (iso: string | null | undefined) => {
  if (!iso) return "";
  const at = new Date(iso);
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromLocal = (value: string) => (value ? new Date(value).toISOString() : null);

export const PromotionForm: React.FC<{
  /** The draft that is changed, or none for a new one. */
  id: string | null;
  start: PromotionPlan;
  onSaved: (promotion: Promotion, launched: boolean) => void;
}> = ({ id, start, onSaved }) => {
  const [plan, setPlan] = useState(start);
  const [draftId, setDraftId] = useState(id);
  const [asking, setAsking] = useState(false);
  const { data: preview, error: problem } = usePreview(plan);
  const set = (change: Partial<PromotionPlan>) => setPlan((old) => ({ ...old, ...change }));

  const save = async () => {
    const saved = await adminApi.savePromotion(draftId, {
      ...plan,
      code: plan.delivery === "code" ? plan.code : null,
    });
    setDraftId(saved.id);
    return saved;
  };
  const keep = useSubmit(async () => onSaved(await save(), false));
  const launch = useSubmit(async () => {
    const { id: saved } = await save();
    onSaved(await adminApi.changePromotion(saved, { step: "launch", take_back: false }), true);
  });
  const pickReward = (kind: Reward["kind"]) =>
    set({
      reward: FRESH[kind],
      headline: Object.values(HEADLINES).includes(plan.headline) ? HEADLINES[kind] : plan.headline,
    });
  const pickAudience = (who: Audience["who"]) =>
    set({
      audience:
        who === "everyone"
          ? { who }
          : who === "chosen"
            ? { who, workspaces: [] }
            : NEW_PLAN.audience,
    });

  return (
    <form
      className="con-planner"
      onSubmit={(e) => {
        e.preventDefault();
        setAsking(true);
      }}
    >
      <div className="min-w-0">
        <Part title="What they get">
          <div role="radiogroup" aria-label="Reward" className="mb-6 grid gap-2 sm:grid-cols-2">
            {REWARDS.map(({ kind, label, text, icon: RewardIcon }) => (
              <label key={kind} className="mb-choice" data-selected={plan.reward.kind === kind}>
                <input
                  type="radio"
                  name="reward"
                  className="sr-only"
                  checked={plan.reward.kind === kind}
                  onChange={() => pickReward(kind)}
                />
                <RewardIcon size={22} aria-hidden="true" />
                <span className="py-3">
                  {label}
                  <span className="block font-normal text-ink-secondary">{text}</span>
                </span>
              </label>
            ))}
          </div>
          <RewardFields reward={plan.reward} onChange={(reward) => set({ reward })} />
        </Part>

        <Part title="Who gets it">
          <Pick
            label="Audience"
            options={{ segment: "A segment", chosen: "Chosen", everyone: "Everyone" }}
            value={plan.audience.who}
            onChange={pickAudience}
          />
          {plan.audience.who === "segment" ? (
            <SegmentFields audience={plan.audience} onChange={(audience) => set({ audience })} />
          ) : plan.audience.who === "chosen" ? (
            <ChosenFields audience={plan.audience} onChange={(audience) => set({ audience })} />
          ) : (
            <p className="text-[15px] text-ink-secondary">
              Every active workspace that pays with credits. Invited ones pay nothing, so they are
              left out.
            </p>
          )}
        </Part>

        <Part title="How it goes out">
          <Pick
            label="Delivery"
            options={{ once: "Once", ongoing: "Keeps going", code: "With a code" }}
            value={plan.delivery}
            onChange={(delivery) => set({ delivery })}
          />
          <p className="-mt-2 mb-6 max-w-[60ch] text-sm text-ink-secondary">
            {plan.delivery === "once"
              ? "Everybody who fits at the start gets it."
              : plan.delivery === "ongoing"
                ? "Whoever fits later gets it too, within ten minutes, until you end it."
                : "You share the code. It works for people who fit, once each."}
          </p>
          {plan.delivery === "code" ? (
            <div className="mb-field">
              <label className="mb-label" htmlFor="promo-code">
                Code<span>4 to 24 letters, numbers or dashes</span>
              </label>
              <input
                id="promo-code"
                className="mb-input mb-mono max-w-[320px] uppercase"
                required
                minLength={4}
                maxLength={24}
                pattern="[A-Za-z0-9\-]+"
                autoComplete="off"
                value={plan.code ?? ""}
                onChange={(e) => set({ code: e.target.value })}
              />
            </div>
          ) : null}
          <div className="grid gap-x-4 sm:grid-cols-2">
            <div className="mb-field">
              <label className="mb-label" htmlFor="starts-at">
                Starts<span>Empty means at launch</span>
              </label>
              <input
                id="starts-at"
                type="datetime-local"
                className="mb-input"
                value={toLocal(plan.starts_at)}
                onChange={(e) => set({ starts_at: fromLocal(e.target.value) })}
              />
            </div>
            <div className="mb-field">
              <label className="mb-label" htmlFor="ends-at">
                Ends<span>Empty means when you end it</span>
              </label>
              <input
                id="ends-at"
                type="datetime-local"
                className="mb-input"
                value={toLocal(plan.ends_at)}
                onChange={(e) => set({ ends_at: fromLocal(e.target.value) })}
              />
            </div>
            {plan.delivery === "code" && isGift(plan.reward) ? null : (
              <NumberField
                id="open-days"
                label={isGift(plan.reward) ? "Time to open it" : "Time to use it"}
                unit="days"
                min={1}
                max={365}
                required
                value={plan.open_days || null}
                onChange={(next) => set({ open_days: next ?? 0 })}
              />
            )}
            <NumberField
              id="max-people"
              label="For at most"
              unit="workspaces"
              min={1}
              placeholder="No limit"
              value={plan.max_people}
              onChange={(max_people) => set({ max_people })}
            />
            {plan.delivery === "code" ? null : (
              <NumberField
                id="quiet-days"
                label="Not if they had something in the last"
                unit="days"
                max={365}
                value={plan.quiet_days}
                onChange={(next) => set({ quiet_days: next ?? 0 })}
              />
            )}
            {canCompare(plan) ? (
              <NumberField
                id="holdout"
                label="Leave out, to compare"
                unit="%"
                max={50}
                value={plan.holdout_percent}
                onChange={(next) => set({ holdout_percent: next ?? 0 })}
              />
            ) : null}
          </div>
          {canCompare(plan) ? (
            <p className="-mt-2 mb-6 max-w-[60ch] text-sm text-ink-secondary">
              The ones left out get nothing. Later you see if the others bought more than they did.
            </p>
          ) : null}
          {plan.delivery === "code" ? null : (
            <div className="flex items-center gap-3">
              <button
                type="button"
                role="switch"
                id="notify"
                aria-checked={plan.notify}
                aria-labelledby="notify-label"
                className="mb-switch"
                onClick={() => set({ notify: !plan.notify })}
              />
              <label id="notify-label" htmlFor="notify" className="text-[15px]">
                <span className="block font-semibold">Also by email</span>
                <span className="text-sm text-ink-secondary">
                  And a reminder three days before it ends. People can stop these emails.
                </span>
              </label>
            </div>
          )}
        </Part>

        <Part title="What they read">
          <div className="mb-field">
            <label className="mb-label" htmlFor="headline">
              Headline<span>{plan.headline.length} of 80</span>
            </label>
            <input
              id="headline"
              className="mb-input"
              required
              maxLength={80}
              value={plan.headline}
              onChange={(e) => set({ headline: e.target.value })}
            />
          </div>
          <div className="mb-field">
            <label className="mb-label" htmlFor="message">
              Message<span>If you like, up to 400 characters</span>
            </label>
            <textarea
              id="message"
              className="mb-textarea"
              maxLength={400}
              value={plan.message}
              onChange={(e) => set({ message: e.target.value })}
            />
          </div>
          <div className="mb-field">
            <label className="mb-label" htmlFor="name">
              Name<span>Only operators see it</span>
            </label>
            <input
              id="name"
              className="mb-input"
              maxLength={80}
              placeholder={plan.headline}
              value={plan.name}
              onChange={(e) => set({ name: e.target.value })}
            />
          </div>
        </Part>
      </div>

      <aside className="con-summary" aria-label="Before it goes out">
        <div aria-live="polite">
          {problem ? (
            <p className="text-[15px] text-ink-secondary">
              <span className="block font-semibold text-ink">Not ready yet</span>
              {problem[0]!.toUpperCase() + problem.slice(1)}.
            </p>
          ) : preview ? (
            <Costs plan={plan} preview={preview} />
          ) : (
            <p className="text-[15px] text-ink-secondary">Counting...</p>
          )}
        </div>
        <div className="con-gift mt-6">
          <p className="text-[13px]">What they see</p>
          <p className="mt-1 font-display text-xl leading-tight font-extrabold tracking-[-0.03em]">
            {plan.headline || "A headline"}
          </p>
          {plan.message ? <p className="mt-2 text-sm whitespace-pre-line">{plan.message}</p> : null}
          {preview?.words && !problem ? <p className="mt-2 text-sm">{preview.words}</p> : null}
        </div>
        <div className="mt-6 grid gap-3">
          <FormError error={keep.error} />
          <button type="submit" className="mb-btn mb-btn-primary mb-btn-lg" disabled={!!problem}>
            Launch
          </button>
          <button
            type="button"
            className="mb-btn mb-btn-lg"
            disabled={keep.busy || !!problem}
            onClick={() => void keep.onSubmit()}
          >
            {keep.busy ? "Saving..." : "Save as draft"}
          </button>
        </div>
      </aside>

      <Modal
        open={asking}
        onOpenChange={setAsking}
        title={
          plan.starts_at
            ? "Launch it on its date?"
            : plan.delivery === "code"
              ? "Open the code now?"
              : `Give it to ${plural(preview?.people ?? 0, "workspace")} now?`
        }
        description={`${rewardText(plan.reward)}. ${audienceText(plan.audience)}. ${
          preview?.cost_idr != null
            ? `Costs us ${idr(preview.cost_idr)} at most.`
            : "What it costs depends on what they buy."
        } After this it can be paused or ended, not changed.`}
      >
        <FormError error={launch.error} />
        <div className="flex justify-end gap-2">
          <button type="button" className="mb-btn mb-btn-lg" onClick={() => setAsking(false)}>
            Not yet
          </button>
          <button
            type="button"
            className="mb-btn mb-btn-primary mb-btn-lg"
            disabled={launch.busy}
            onClick={() => void launch.onSubmit()}
          >
            {launch.busy ? "Launching..." : "Launch"}
          </button>
        </div>
      </Modal>
    </form>
  );
};
