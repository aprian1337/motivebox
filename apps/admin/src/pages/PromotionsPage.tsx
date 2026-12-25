import React, { useState } from "react";
import { ArrowLeft, Plus } from "@phosphor-icons/react";
import { ConfirmDialog, Modal } from "@motivebox/ui";
import { adminApi, type Promotion } from "../api.js";
import { count, date, idr, idrShort, plural, when } from "../format.js";
import {
  GIFT_STATUSES,
  NEW_PLAN,
  STATES,
  audienceText,
  isGift,
  ITEMS,
  planOf,
  rewardText,
} from "../promotions.js";
import { FormError, ListState, PageTitle, Pager, useLoad, useSubmit } from "../shared.js";
import { PromotionForm } from "./PromotionForm.js";

const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

const Back: React.FC<{ onBack: () => void }> = ({ onBack }) => (
  <button type="button" className="mb-btn mb-6" onClick={onBack}>
    <ArrowLeft size={18} aria-hidden="true" />
    Promotions
  </button>
);

const EndForm: React.FC<{ promotion: Promotion; onDone: (next: Promotion) => void }> = ({
  promotion,
  onDone,
}) => {
  const [takeBack, setTakeBack] = useState(false);
  const form = useSubmit(async () =>
    onDone(await adminApi.changePromotion(promotion.id, { step: "end", take_back: takeBack }))
  );
  return (
    <form onSubmit={form.onSubmit}>
      {promotion.credits_left ? (
        <label className="mb-check mb-5">
          <input
            type="checkbox"
            checked={takeBack}
            onChange={(e) => setTakeBack(e.target.checked)}
          />
          Also take back {plural(promotion.credits_left, "promo credit")} that nobody used yet
        </label>
      ) : null}
      <FormError error={form.error} />
      <button type="submit" className="mb-btn mb-btn-danger" disabled={form.busy}>
        {form.busy ? "Ending..." : "End it"}
      </button>
    </form>
  );
};

const Results: React.FC<{ p: Promotion }> = ({ p }) => {
  const gift = isGift(p.reward);
  const bonus = p.reward.kind === "credits" || p.reward.kind === "pack_bonus";
  return (
    <>
      <dl className="con-figures mb-6">
        <div>
          <dt>{p.delivery === "code" ? "Entered the code" : "Got it"}</dt>
          <dd>
            {count(p.given)}
            {p.max_people ? <small>of {count(p.max_people)} at most</small> : null}
          </dd>
        </div>
        <div>
          <dt>{gift ? "Opened it" : "Bought with it"}</dt>
          <dd>
            {share(gift ? p.opened : p.used, p.given)}%
            <small>{plural(gift ? p.opened : p.used, "workspace")}</small>
          </dd>
        </div>
        {bonus ? (
          <div>
            <dt>Promo credits used</dt>
            <dd>
              {count(p.credits_used)}
              <small>
                {p.credits
                  ? `of ${count(p.credits)}, ${count(p.credits_left)} left`
                  : "none handed out yet"}
                {p.credits_expired ? `, ${count(p.credits_expired)} ended` : ""}
              </small>
            </dd>
          </div>
        ) : null}
        {gift ? null : (
          <div>
            <dt>Paid with it</dt>
            <dd>
              {idrShort(p.revenue_idr)}
              <small>
                {plural(p.orders, "payment")}
                {p.discount_idr ? `, ${idr(p.discount_idr)} taken off` : ""}
              </small>
            </dd>
          </div>
        )}
        {bonus ? (
          <div>
            <dt>Cost so far</dt>
            <dd>
              {idrShort(p.cost_idr)}
              <small>for the credits that were used</small>
            </dd>
          </div>
        ) : null}
      </dl>
      {p.given ? (
        <p className="mb-14 max-w-[64ch] text-[15px]">
          Within 30 days, <strong>{share(p.bought, p.given)}%</strong> of the ones who got it bought
          something
          {p.control ? (
            <>
              , and <strong>{share(p.control_bought, p.control)}%</strong> of the {count(p.control)}{" "}
              who got nothing
            </>
          ) : null}
          .
          {p.control && p.given + p.control < 100 ? (
            <span className="text-ink-secondary">
              {" "}
              With this few people the difference can be luck.
            </span>
          ) : null}
        </p>
      ) : null}
    </>
  );
};

const People: React.FC<{ id: string; onOpenWorkspace: (id: string) => void }> = ({
  id,
  onOpenWorkspace,
}) => {
  const [page, setPage] = useState(0);
  const { data, error, reload } = useLoad(
    () => adminApi.promotionPeople(id, page),
    `${id}/${page}`,
    30_000
  );
  return (
    <section>
      <h2 className="mb-3 font-display text-2xl font-extrabold tracking-[-0.03em]">Who got it</h2>
      <ListState
        loading={!data}
        error={error}
        empty={data?.length === 0 && "Nobody yet. It goes out within a minute of its start."}
        onRetry={reload}
      />
      {data?.length ? (
        <div className="con-scroll">
          <table className="mb-table">
            <thead>
              <tr>
                <th>Workspace</th>
                <th>Status</th>
                <th className="text-right">Credits used</th>
                <th className="text-right">Paid after it</th>
                <th className="text-right">Given</th>
              </tr>
            </thead>
            <tbody>
              {data.map((person) => (
                <tr key={person.organization_id}>
                  <td>
                    <button
                      type="button"
                      className="font-semibold hover:underline"
                      onClick={() => onOpenWorkspace(person.organization_id)}
                    >
                      {person.organization_name}
                    </button>
                  </td>
                  <td className={GIFT_STATUSES[person.status]?.tone}>
                    {GIFT_STATUSES[person.status]?.label}
                  </td>
                  <td className="mb-mono text-right text-sm">
                    {person.credits
                      ? `${count(person.credits_used)} of ${count(person.credits)}`
                      : ""}
                  </td>
                  <td className="mb-mono text-right text-sm">
                    {person.paid_after_idr ? idr(person.paid_after_idr) : ""}
                  </td>
                  <td className="text-right text-ink-secondary">{when(person.given_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <Pager page={page} rows={data?.length ?? 0} onPage={setPage} />
    </section>
  );
};

const Detail: React.FC<{
  id: string;
  canChange: boolean;
  onOpen: (path: string | null) => void;
  onOpenWorkspace: (id: string) => void;
}> = ({ id, canChange, onOpen, onOpenWorkspace }) => {
  const { data, setData, error, reload } = useLoad(() => adminApi.promotion(id), id, 30_000);
  const [asking, setAsking] = useState<"end" | "delete" | null>(null);
  const step = useSubmit(async () => {
    if (!data) return;
    const next = data.state === "paused" ? "resume" : "pause";
    setData(await adminApi.changePromotion(id, { step: next, take_back: false }));
  });
  if (!data) {
    return (
      <>
        <Back onBack={() => onOpen(null)} />
        <ListState loading error={error} empty={false} onRetry={reload} />
      </>
    );
  }
  const draft = data.state === "draft";
  const over = data.state === "ended";
  const { reward } = data;
  const facts: [string, React.ReactNode][] = [
    ["Reward", rewardText(reward)],
    ...("items" in reward
      ? ([
          [
            "Counts for",
            `${reward.items.length ? reward.items.map((item) => ITEMS[item]).join(", ") : "everything it fits"}, ${
              reward.every_purchase ? "every purchase" : "one purchase"
            }`,
          ],
        ] as [string, string][])
      : []),
    ["Audience", audienceText(data.audience)],
    [
      "Goes out",
      data.code ? (
        <>
          With the code <strong className="mb-mono select-all">{data.code}</strong>
        </>
      ) : data.delivery === "once" ? (
        "Once"
      ) : (
        "To everybody who fits, also later"
      ),
    ],
    [
      "Runs",
      `${when(data.starts_at)} to ${data.ends_at ? when(data.ends_at) : "the day you end it"}, ${plural(data.open_days, "day")} for each`,
    ],
    ["Email", data.notify ? "Yes, with a reminder" : "No"],
    ["Made by", `${data.created_by}, ${date(data.created_at)}`],
  ];
  return (
    <>
      <Back onBack={() => onOpen(null)} />
      <PageTitle title={data.name}>
        {canChange ? (
          <div className="flex flex-wrap gap-2">
            {draft ? (
              <button type="button" className="mb-btn text-err" onClick={() => setAsking("delete")}>
                Delete draft
              </button>
            ) : (
              <button type="button" className="mb-btn" onClick={() => onOpen(`new?like=${id}`)}>
                Duplicate
              </button>
            )}
            {draft || over ? null : (
              <button
                type="button"
                className="mb-btn"
                disabled={step.busy}
                onClick={() => void step.onSubmit()}
              >
                {data.state === "paused" ? "Resume" : "Pause"}
              </button>
            )}
            {draft || (over && !data.credits_left) ? null : (
              <button type="button" className="mb-btn text-err" onClick={() => setAsking("end")}>
                {over ? "Take credits back" : "End it"}
              </button>
            )}
          </div>
        ) : null}
      </PageTitle>
      <FormError error={step.error} />
      {draft && canChange ? (
        <PromotionForm
          id={id}
          start={planOf(data)}
          onSaved={(next, launched) => (launched ? setData(next) : onOpen(null))}
        />
      ) : (
        <>
          <p className="-mt-3 mb-8 text-[17px]">
            <strong className={STATES[data.state]?.tone}>{STATES[data.state]?.label}.</strong>{" "}
            {data.headline === data.name ? "" : data.headline}
          </p>
          {draft ? null : <Results p={data} />}
          <dl className="con-facts mb-14">
            {facts.map(([name, value]) => (
              <React.Fragment key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </React.Fragment>
            ))}
          </dl>
          {draft ? null : <People id={id} onOpenWorkspace={onOpenWorkspace} />}
        </>
      )}
      <Modal
        open={asking === "end"}
        onOpenChange={() => setAsking(null)}
        title={over ? "Take the credits back?" : "End this promotion?"}
        description={
          over
            ? "What was used stays used. The rest leaves the wallets."
            : "Gifts that nobody opened are gone, and offers stop at once. What people opened stays theirs. It cannot start again."
        }
      >
        <EndForm
          promotion={data}
          onDone={(next) => {
            setAsking(null);
            setData(next);
          }}
        />
      </Modal>
      <ConfirmDialog
        open={asking === "delete"}
        onOpenChange={() => setAsking(null)}
        title="Delete this draft?"
        body="Nobody got anything from it yet."
        action="Delete draft"
        onConfirm={async () => {
          await adminApi.deletePromotion(id);
          onOpen(null);
        }}
      />
    </>
  );
};

const New: React.FC<{ onOpen: (path: string | null) => void }> = ({ onOpen }) => {
  const asked = new URLSearchParams(window.location.search);
  const [like, workspace] = [asked.get("like"), asked.get("for")];
  const { data, error, reload } = useLoad(async () => {
    if (like) {
      const plan = planOf(await adminApi.promotion(like));
      return { ...plan, starts_at: null, ends_at: null, code: null };
    }
    return workspace
      ? {
          ...NEW_PLAN,
          quiet_days: 0,
          audience: { who: "chosen" as const, workspaces: [workspace] },
        }
      : NEW_PLAN;
  }, `${like}/${workspace}`);
  return (
    <>
      <Back onBack={() => onOpen(null)} />
      <PageTitle title="New promotion" />
      {data ? (
        <PromotionForm
          id={null}
          start={data}
          onSaved={(saved, launched) => onOpen(launched ? saved.id : null)}
        />
      ) : (
        <ListState loading error={error} empty={false} onRetry={reload} />
      )}
    </>
  );
};

/** Gifts and offers for a part of the customers. */
export const PromotionsPage: React.FC<{
  openId: string | null;
  canChange: boolean;
  onOpen: (path: string | null) => void;
  onOpenWorkspace: (id: string) => void;
}> = ({ openId, canChange, onOpen, onOpenWorkspace }) => {
  const { data, error, reload } = useLoad(
    () => (openId ? Promise.resolve([]) : adminApi.promotions()),
    openId ?? "list",
    30_000
  );
  if (openId === "new" && canChange) return <New onOpen={onOpen} />;
  if (openId && openId !== "new") {
    return (
      <Detail id={openId} canChange={canChange} onOpen={onOpen} onOpenWorkspace={onOpenWorkspace} />
    );
  }
  const result = (p: Promotion) =>
    p.state === "draft" || p.state === "scheduled" ? (
      ""
    ) : isGift(p.reward) ? (
      `${share(p.opened, p.given)}% opened`
    ) : p.orders === 0 ? (
      "No payments yet"
    ) : (
      <>
        {idrShort(p.revenue_idr)} from {plural(p.orders, "payment")}
      </>
    );
  return (
    <>
      <PageTitle title="Promotions">
        {canChange ? (
          <button type="button" className="mb-btn mb-btn-primary" onClick={() => onOpen("new")}>
            <Plus size={18} aria-hidden="true" />
            New promotion
          </button>
        ) : null}
      </PageTitle>
      <p className="-mt-3 mb-6 max-w-[64ch] text-[15px] text-ink-secondary">
        Gifts and lower prices for the customers you pick. You see who it reaches and what it costs
        before it goes out.
      </p>
      <ListState
        loading={!data}
        error={error}
        empty={data?.length === 0 && "No promotions yet."}
        onRetry={reload}
      />
      {data?.length ? (
        <div className="con-scroll">
          <table className="mb-table">
            <thead>
              <tr>
                <th>Promotion</th>
                <th>For</th>
                <th>Status</th>
                <th className="text-right">Got it</th>
                <th className="text-right">Result</th>
              </tr>
            </thead>
            <tbody>
              {data.map((p) => (
                <tr key={p.id} className="con-clickable" onClick={() => onOpen(p.id)}>
                  <td>
                    <button
                      type="button"
                      className="text-left font-semibold"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpen(p.id);
                      }}
                    >
                      {p.name}
                    </button>
                    <span className="block text-sm text-ink-secondary">{rewardText(p.reward)}</span>
                  </td>
                  <td>
                    <span className="block max-w-[34ch] whitespace-normal">
                      {audienceText(p.audience)}
                    </span>
                    {p.code ? (
                      <span className="mb-mono block text-sm text-ink-secondary">{p.code}</span>
                    ) : null}
                  </td>
                  <td>
                    <span className={STATES[p.state]?.tone}>{STATES[p.state]?.label}</span>
                    <span className="block text-sm text-ink-secondary">
                      {p.state === "scheduled"
                        ? `from ${when(p.starts_at)}`
                        : p.ends_at && p.state !== "draft"
                          ? `until ${when(p.ends_at)}`
                          : ""}
                    </span>
                  </td>
                  <td className="mb-mono text-right text-sm">
                    {p.state === "draft" ? "" : count(p.given)}
                  </td>
                  <td className="text-right text-sm text-ink-secondary">{result(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
};
