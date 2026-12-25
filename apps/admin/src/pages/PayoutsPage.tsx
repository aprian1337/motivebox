import React, { useState } from "react";
import { Modal } from "@motivebox/ui";
import { adminApi, type AdminPayout } from "../api.js";
import { idr, when } from "../format.js";
import { FormError, ListState, PageTitle, useLoad, useSubmit } from "../shared.js";

const STATUSES: Record<string, { label: string; tone: string }> = {
  requested: { label: "To send", tone: "text-accent-text" },
  paid: { label: "Sent", tone: "text-ok" },
  refused: { label: "Not sent", tone: "text-ink-secondary" },
};

const SettleForm: React.FC<{ payout: AdminPayout; onDone: () => void }> = ({ payout, onDone }) => {
  const [paid, setPaid] = useState(true);
  const [note, setNote] = useState("");
  const form = useSubmit(async () => {
    await adminApi.settlePayout(payout.id, { paid, note });
    onDone();
  });
  return (
    <form onSubmit={form.onSubmit}>
      <dl className="mb-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-md bg-muted px-5 py-4 text-[15px]">
        <dt className="text-ink-secondary">Bank</dt>
        <dd>{payout.bank}</dd>
        <dt className="text-ink-secondary">Number</dt>
        <dd className="mb-mono select-all">{payout.account_number}</dd>
        <dt className="text-ink-secondary">Name</dt>
        <dd>{payout.account_name}</dd>
      </dl>
      <div role="group" aria-label="What happened" className="mb-filters">
        <button type="button" aria-pressed={paid} onClick={() => setPaid(true)}>
          I sent the money
        </button>
        <button type="button" aria-pressed={!paid} onClick={() => setPaid(false)}>
          I cannot send it
        </button>
      </div>
      <div className="mb-field">
        <label className="mb-label" htmlFor="payout-note">
          {paid ? "Reference of the transfer" : "Why not?"}
        </label>
        <input
          id="payout-note"
          className="mb-input"
          required
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <p className="mt-2 text-sm text-ink-secondary">
          The affiliate gets this by email.
          {paid ? "" : " The money goes back to their earnings, so they can ask again."}
        </p>
      </div>
      <FormError error={form.error} />
      <button type="submit" className="mb-btn mb-btn-primary" disabled={form.busy}>
        {form.busy ? "Saving..." : paid ? "Mark as sent" : "Refuse it"}
      </button>
    </form>
  );
};

/** Bank transfers that affiliates asked for. The money itself is sent from the bank. */
export const PayoutsPage: React.FC<{ onOpenWorkspace: (id: string) => void }> = ({
  onOpenWorkspace,
}) => {
  const { data, error, reload } = useLoad(adminApi.payouts, "payouts", 30_000);
  const [settling, setSettling] = useState<AdminPayout | null>(null);
  return (
    <>
      <PageTitle title="Payouts" />
      <p className="-mt-3 mb-6 max-w-[64ch] text-[15px] text-ink-secondary">
        What affiliates earned and want in their bank account. Send it from the bank first, then
        write down the reference here.
      </p>
      <ListState
        loading={!data}
        error={error}
        empty={data?.length === 0 && "Nobody has asked for a transfer."}
        onRetry={reload}
      />
      {data?.length ? (
        <div className="con-scroll">
          <table className="mb-table">
            <thead>
              <tr>
                <th>Workspace</th>
                <th className="text-right">Amount</th>
                <th>To</th>
                <th>Status</th>
                <th>Asked</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((p) => (
                <tr key={p.id}>
                  <td>
                    <button
                      type="button"
                      className="font-semibold hover:underline"
                      onClick={() => onOpenWorkspace(p.organization_id)}
                    >
                      {p.organization_name}
                    </button>
                  </td>
                  <td className="mb-mono text-right text-sm">{idr(p.amount_idr)}</td>
                  <td>
                    {p.bank}, {p.account_name}
                    <span className="mb-mono block text-sm text-ink-secondary">
                      {p.status === "requested" ? "" : "ends in "}
                      {p.account_number}
                    </span>
                  </td>
                  <td>
                    <span className={STATUSES[p.status]?.tone}>{STATUSES[p.status]?.label}</span>
                    {p.note ? (
                      <span className="block max-w-[32ch] text-sm whitespace-normal text-ink-secondary">
                        {p.note}
                      </span>
                    ) : null}
                  </td>
                  <td className="text-ink-secondary">{when(p.created_at)}</td>
                  <td className="text-right">
                    {p.status === "requested" ? (
                      <button type="button" className="mb-text-btn" onClick={() => setSettling(p)}>
                        Settle
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <Modal
        open={settling !== null}
        onOpenChange={() => setSettling(null)}
        title={settling ? `${idr(settling.amount_idr)} for ${settling.organization_name}` : ""}
      >
        {settling ? (
          <SettleForm
            payout={settling}
            onDone={() => {
              setSettling(null);
              reload();
            }}
          />
        ) : null}
      </Modal>
    </>
  );
};
