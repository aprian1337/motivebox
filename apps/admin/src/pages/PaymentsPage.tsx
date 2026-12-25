import React, { useState } from "react";
import { PLANS } from "../promotions.js";
import { Modal } from "@motivebox/ui";
import { adminApi, type AdminPayment } from "../api.js";
import { paid, when } from "../format.js";
import {
  FormError,
  ListState,
  PageTitle,
  Pager,
  messageOf,
  useLoad,
  useSubmit,
} from "../shared.js";

const STATUSES: Record<string, { label: string; tone: string }> = {
  pending: { label: "Waiting", tone: "text-accent-text" },
  paid: { label: "Paid", tone: "text-ok" },
  expired: { label: "Not paid", tone: "text-ink-secondary" },
  failed: { label: "Failed", tone: "text-err" },
  refunded: { label: "Refunded", tone: "text-ink-secondary" },
};
const METHODS: Record<string, string> = {
  qris: "QRIS",
  bca: "BCA",
  bni: "BNI",
  bri: "BRI",
  permata: "Permata",
  card: "Card",
};
const itemOf = (p: AdminPayment) =>
  p.kind === "pack"
    ? "Credit top-up"
    : `${PLANS[p.item as keyof typeof PLANS] ?? p.item}${p.term ? `, 1 ${p.term}` : ""}`;

const ResolveForm: React.FC<{ payment: AdminPayment; onDone: () => void }> = ({
  payment,
  onDone,
}) => {
  const [note, setNote] = useState("");
  const [refunded, setRefunded] = useState(false);
  const form = useSubmit(async () => {
    await adminApi.resolvePayment(payment.id, { note, refunded });
    onDone();
  });
  return (
    <form onSubmit={form.onSubmit}>
      {payment.review_note ? (
        <p className="mb-5 rounded-md bg-muted px-5 py-4 text-[15px]">{payment.review_note}.</p>
      ) : null}
      <div className="mb-field">
        <label className="mb-label" htmlFor="payment-note">
          What did you find and do?
        </label>
        <textarea
          id="payment-note"
          className="mb-textarea"
          required
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      {payment.status === "paid" ? (
        <label className="mb-check mb-5 items-start">
          <input
            type="checkbox"
            checked={refunded}
            onChange={(e) => setRefunded(e.target.checked)}
          />
          <span>
            I returned the money in the {payment.method === "card" ? "Dodo" : "Midtrans"} dashboard.
            <span className="block text-ink-secondary">
              {payment.kind === "pack"
                ? "Takes back the credits that are still in the wallet."
                : "End the plan on the workspace page as well. That takes back its credits."}
            </span>
          </span>
        </label>
      ) : null}
      <FormError error={form.error} />
      <button type="submit" className="mb-btn mb-btn-primary" disabled={form.busy}>
        {form.busy ? "Saving..." : refunded ? "Record the refund" : "Mark as solved"}
      </button>
    </form>
  );
};

export const PaymentTable: React.FC<{
  payments: AdminPayment[];
  role: string;
  showWorkspace?: boolean;
  onOpenWorkspace?: (id: string) => void;
  onChanged: () => void;
}> = ({ payments, role, showWorkspace = true, onOpenWorkspace, onChanged }) => {
  const [checking, setChecking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [resolving, setResolving] = useState<AdminPayment | null>(null);
  const finance = role === "super_admin" || role === "finance";

  const check = async (id: string) => {
    setChecking(id);
    setProblem(null);
    try {
      await adminApi.checkPayment(id);
      onChanged();
    } catch (err) {
      setProblem(messageOf(err));
    } finally {
      setChecking(null);
    }
  };

  return (
    <>
      <FormError error={problem} />
      <div className="con-scroll">
        <table className="mb-table">
          <thead>
            <tr>
              {showWorkspace ? <th>Workspace</th> : null}
              <th>Bought</th>
              <th className="text-right">Amount</th>
              <th>Paid by</th>
              <th>Status</th>
              <th>Started</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id}>
                {showWorkspace ? (
                  <td>
                    <button
                      type="button"
                      className="font-semibold hover:underline"
                      onClick={() => onOpenWorkspace?.(p.organization_id)}
                    >
                      {p.organization_name}
                    </button>
                  </td>
                ) : null}
                <td>{itemOf(p)}</td>
                <td className="mb-mono text-right text-sm">{paid(p)}</td>
                <td>{METHODS[p.method]}</td>
                <td>
                  <span className={STATUSES[p.status]?.tone}>{STATUSES[p.status]?.label}</span>
                  {p.review_note || p.refund_note ? (
                    <span
                      className={`block max-w-[32ch] text-sm whitespace-normal ${
                        p.review_note ? "text-warn" : "text-ink-secondary"
                      }`}
                    >
                      {p.review_note ?? p.refund_note}
                    </span>
                  ) : null}
                </td>
                <td className="text-ink-secondary">{when(p.created_at)}</td>
                <td className="text-right">
                  {p.status === "pending" || p.status === "expired" ? (
                    <button
                      type="button"
                      className="mb-text-btn"
                      disabled={checking === p.id}
                      onClick={() => void check(p.id)}
                    >
                      {checking === p.id
                        ? "Asking..."
                        : p.method === "card"
                          ? "Ask Dodo"
                          : "Ask Midtrans"}
                    </button>
                  ) : null}
                  {finance && (p.review_note || p.status === "paid") ? (
                    <button
                      type="button"
                      className="mb-text-btn ml-4"
                      onClick={() => setResolving(p)}
                    >
                      {p.review_note ? "Solve" : "Refund"}
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal
        open={resolving !== null}
        onOpenChange={() => setResolving(null)}
        title={resolving ? `${itemOf(resolving)}, ${paid(resolving)}` : ""}
      >
        {resolving ? (
          <ResolveForm
            payment={resolving}
            onDone={() => {
              setResolving(null);
              onChanged();
            }}
          />
        ) : null}
      </Modal>
    </>
  );
};

const FILTERS = [
  { id: "", label: "All" },
  { id: "review", label: "Needs a look" },
  { id: "pending", label: "Waiting" },
  { id: "paid", label: "Paid" },
  { id: "refunded", label: "Refunded" },
];

export const PaymentsPage: React.FC<{
  role: string;
  initialStatus: string;
  onOpenWorkspace: (id: string) => void;
}> = ({ role, initialStatus, onOpenWorkspace }) => {
  const [status, setStatus] = useState(initialStatus);
  const [page, setPage] = useState(0);
  const { data, error, reload } = useLoad(
    () => adminApi.payments(status, page),
    `${status}/${page}`,
    30_000
  );
  return (
    <>
      <PageTitle title="Payments" />
      <div role="group" aria-label="Show" className="mb-filters">
        {FILTERS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={status === id}
            onClick={() => {
              setStatus(id);
              setPage(0);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <ListState
        loading={!data}
        error={error}
        empty={
          data?.length === 0 &&
          (status === "review" ? "Every payment matches what was asked." : "No payments here.")
        }
        onRetry={reload}
      />
      {data?.length ? (
        <PaymentTable
          payments={data}
          role={role}
          onOpenWorkspace={onOpenWorkspace}
          onChanged={reload}
        />
      ) : null}
      <Pager page={page} rows={data?.length ?? 0} onPage={setPage} />
    </>
  );
};
