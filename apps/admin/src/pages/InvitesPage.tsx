import React, { useState } from "react";
import { Plus } from "@phosphor-icons/react";
import { ConfirmDialog, Modal } from "@motivebox/ui";
import { adminApi, type InviteRow, type IssuedLink } from "../api.js";
import { when } from "../format.js";
import { PLANS } from "../promotions.js";
import {
  AI_ACCESS,
  FormError,
  LinkBox,
  ListState,
  PageTitle,
  useLoad,
  useSubmit,
} from "../shared.js";

type Sent = { link: IssuedLink; to: string; emailed: boolean };

const InviteForm: React.FC<{
  /** An open invitation that gets a new link. */
  again: InviteRow | null;
  emailReady: boolean;
  onSetUpEmail?: () => void;
  onSent: (sent: Sent) => void;
}> = ({ again, emailReady, onSetUpEmail, onSent }) => {
  const [email, setEmail] = useState(again?.email ?? "");
  const [note, setNote] = useState(again?.note ?? "");
  const [access, setAccess] = useState(again?.ai_access ?? "byok");
  const [plan, setPlan] = useState(again?.plan ?? "");
  const [days, setDays] = useState(again?.plan_days ?? 30);
  const [byEmail, setByEmail] = useState(emailReady);
  const form = useSubmit(async () => {
    const link = await adminApi.invite({
      email,
      note: note || null,
      ai_access: access,
      plan: access === "credits" && plan ? { plan: plan as keyof typeof PLANS, days } : null,
      send_email: byEmail,
    });
    onSent({ link, to: email.trim(), emailed: byEmail });
  });
  return (
    <form onSubmit={form.onSubmit}>
      {again ? (
        <p className="mb-5 text-[15px] leading-relaxed text-ink-secondary">
          The link they already have will stop working.
        </p>
      ) : null}
      <div className="mb-field">
        <label className="mb-label" htmlFor="invite-email">
          Email
        </label>
        <input
          id="invite-email"
          type="email"
          className="mb-input"
          required
          readOnly={again !== null}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <fieldset className="mb-field">
        <legend className="mb-label">Who pays for the AI</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {Object.entries(AI_ACCESS).map(([value, label]) => (
            <label key={value} className="mb-choice" data-selected={access === value}>
              <input
                type="radio"
                name="ai-access"
                className="sr-only"
                checked={access === value}
                onChange={() => setAccess(value)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {access === "credits" ? (
        <div className="grid gap-x-4 sm:grid-cols-2">
          <div className="mb-field">
            <label className="mb-label" htmlFor="invite-plan">
              Starts with
            </label>
            <select
              id="invite-plan"
              className="mb-select"
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
            >
              <option value="">Free plan</option>
              {Object.entries(PLANS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}, a gift from us
                </option>
              ))}
            </select>
          </div>
          {plan ? (
            <div className="mb-field">
              <label className="mb-label" htmlFor="invite-days">
                Days
                <span>From the day they join</span>
              </label>
              <input
                id="invite-days"
                type="number"
                className="mb-input"
                required
                min={1}
                max={366}
                value={days || ""}
                onChange={(e) => setDays(Number(e.target.value))}
              />
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="mb-field">
        <label className="mb-label" htmlFor="invite-note">
          Note
          <span>Only operators see it</span>
        </label>
        <input
          id="invite-note"
          className="mb-input"
          maxLength={200}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <fieldset className="mb-field">
        <legend className="mb-label">How they get the link</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            { value: true, label: "Send it by email" },
            { value: false, label: "I send the link myself" },
          ].map(({ value, label }) => (
            <label
              key={label}
              className={`mb-choice ${value && !emailReady ? "pointer-events-none text-ink-secondary" : ""}`}
              data-selected={byEmail === value}
            >
              <input
                type="radio"
                name="delivery"
                className="sr-only"
                disabled={value && !emailReady}
                aria-describedby={emailReady ? undefined : "email-off"}
                checked={byEmail === value}
                onChange={() => setByEmail(value)}
              />
              {label}
            </label>
          ))}
        </div>
        {emailReady ? null : (
          <p id="email-off" className="mt-3 text-sm leading-relaxed text-ink-secondary">
            Motivebox cannot send email yet.{" "}
            {onSetUpEmail ? (
              <button type="button" className="mb-text-btn" onClick={onSetUpEmail}>
                Set up Resend
              </button>
            ) : (
              "A super admin sets up Resend under Services."
            )}
          </p>
        )}
      </fieldset>
      <FormError error={form.error} />
      <button type="submit" className="mb-btn mb-btn-primary mb-btn-lg" disabled={form.busy}>
        {byEmail
          ? form.busy
            ? "Sending..."
            : "Send the invitation"
          : form.busy
            ? "Creating..."
            : "Create the link"}
      </button>
    </form>
  );
};

function state(invite: InviteRow): { label: string; tone: string } {
  if (invite.used_at) return { label: `Joined ${when(invite.used_at)}`, tone: "text-ok" };
  if (new Date(invite.expires_at) < new Date())
    return { label: "Expired", tone: "text-ink-secondary" };
  return { label: `Open until ${when(invite.expires_at)}`, tone: "" };
}

/** Whether the email with the link went out, while it still matters. */
const EmailState: React.FC<{ invite: InviteRow }> = ({ invite }) => {
  if (invite.used_at || !invite.email_status) return null;
  if (invite.email_status === "failed") {
    return (
      <span className="block max-w-[36ch] text-sm whitespace-normal text-err">
        The email did not go out{invite.email_error ? `: ${invite.email_error}` : ""}
      </span>
    );
  }
  return (
    <span className="block text-sm text-ink-secondary">
      {invite.email_status === "sent" ? "Emailed" : "Email is on its way"}
    </span>
  );
};

export const InvitesPage: React.FC<{ canChange: boolean; onSetUpEmail?: () => void }> = ({
  canChange,
  onSetUpEmail,
}) => {
  const { data, error, reload } = useLoad(adminApi.invites, "invites", 15_000);
  const services = useLoad(adminApi.services, "services");
  const [open, setOpen] = useState(false);
  const [again, setAgain] = useState<InviteRow | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [revoking, setRevoking] = useState<InviteRow | null>(null);
  const start = (invite: InviteRow | null) => {
    setAgain(invite);
    setSent(null);
    setOpen(true);
  };
  return (
    <>
      <PageTitle title="Invitations">
        {canChange ? (
          <button type="button" className="mb-btn mb-btn-primary" onClick={() => start(null)}>
            <Plus size={18} aria-hidden="true" />
            Invite a creator
          </button>
        ) : null}
      </PageTitle>
      <ListState
        loading={!data}
        error={error}
        empty={data?.length === 0 && "Nobody is invited yet."}
        onRetry={reload}
      />
      {data?.length ? (
        <div className="con-scroll">
          <table className="mb-table">
            <thead>
              <tr>
                <th>Email</th>
                <th>State</th>
                <th>AI</th>
                <th>Invited by</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((invite) => {
                const { label, tone } = state(invite);
                return (
                  <tr key={invite.id} className="align-top">
                    <td className="!whitespace-normal">
                      <span className="font-semibold">{invite.email}</span>
                      {invite.note ? (
                        <span className="block text-sm text-ink-secondary">{invite.note}</span>
                      ) : null}
                    </td>
                    <td>
                      <span className={tone}>{label}</span>
                      <EmailState invite={invite} />
                    </td>
                    <td>
                      {AI_ACCESS[invite.ai_access]}
                      {invite.plan ? (
                        <span className="block text-sm text-ink-secondary">
                          {PLANS[invite.plan as keyof typeof PLANS]}, {invite.plan_days} days
                        </span>
                      ) : null}
                    </td>
                    <td className="text-ink-secondary">{invite.created_by}</td>
                    <td className="text-right">
                      {canChange && !invite.used_at ? (
                        <span className="inline-flex gap-4">
                          <button
                            type="button"
                            className="mb-text-btn"
                            aria-label={`New link for ${invite.email}`}
                            onClick={() => start(invite)}
                          >
                            New link
                          </button>
                          <button
                            type="button"
                            className="mb-text-btn"
                            aria-label={`Withdraw the invitation of ${invite.email}`}
                            onClick={() => setRevoking(invite)}
                          >
                            Withdraw
                          </button>
                        </span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={
          sent
            ? sent.emailed
              ? "The invitation is on its way"
              : "Send them this link"
            : again
              ? "Send a new link"
              : "Invite a creator"
        }
      >
        {sent ? (
          <LinkBox
            link={sent.link}
            text={
              sent.emailed
                ? `We are emailing ${sent.to}. You can also pass on the link yourself.`
                : "It opens the page where they create their studio."
            }
          />
        ) : services.error ? (
          <ListState
            loading={false}
            error={services.error}
            empty={false}
            onRetry={services.reload}
          />
        ) : !services.data ? (
          <ListState loading error={null} empty={false} onRetry={services.reload} />
        ) : (
          <InviteForm
            again={again}
            emailReady={services.data.email}
            onSetUpEmail={onSetUpEmail}
            onSent={(next) => {
              setSent(next);
              reload();
            }}
          />
        )}
      </Modal>
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(next) => !next && setRevoking(null)}
        title="Withdraw this invitation?"
        body={`The link for ${revoking?.email ?? ""} stops working. You can invite them again.`}
        action="Withdraw"
        onConfirm={async () => {
          if (revoking) await adminApi.revokeInvite(revoking.id);
          reload();
        }}
      />
    </>
  );
};
