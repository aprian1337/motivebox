import React, { useState } from "react";
import { Plus } from "@phosphor-icons/react";
import { ConfirmDialog, Modal } from "@motivebox/ui";
import { adminApi, type InviteRow, type IssuedLink } from "../api.js";
import { when } from "../format.js";
import { AI_ACCESS, FormError, LinkBox, ListState, PageTitle, useLoad, useSubmit } from "../shared.js";

const InviteForm: React.FC<{ onSent: (link: IssuedLink) => void }> = ({ onSent }) => {
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [access, setAccess] = useState("byok");
  const form = useSubmit(async () =>
    onSent(await adminApi.invite({ email, note: note || null, ai_access: access }))
  );
  return (
    <form onSubmit={form.onSubmit}>
      <div className="mb-field">
        <label className="mb-label" htmlFor="invite-email">
          Email
        </label>
        <input
          id="invite-email"
          type="email"
          className="mb-input"
          required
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
      <FormError error={form.error} />
      <button type="submit" className="mb-btn mb-btn-primary mb-btn-lg" disabled={form.busy}>
        {form.busy ? "Creating..." : "Create the link"}
      </button>
    </form>
  );
};

function state(invite: InviteRow): { label: string; tone: string } {
  if (invite.used_at) return { label: `Joined ${when(invite.used_at)}`, tone: "text-ok" };
  if (new Date(invite.expires_at) < new Date()) return { label: "Expired", tone: "text-ink-secondary" };
  return { label: `Open until ${when(invite.expires_at)}`, tone: "" };
}

export const InvitesPage: React.FC<{ canChange: boolean }> = ({ canChange }) => {
  const { data, error, reload } = useLoad(adminApi.invites, "invites");
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState<IssuedLink | null>(null);
  const [revoking, setRevoking] = useState<InviteRow | null>(null);
  return (
    <>
      <PageTitle title="Invitations">
        {canChange ? (
          <button
            type="button"
            className="mb-btn mb-btn-primary"
            onClick={() => {
              setLink(null);
              setOpen(true);
            }}
          >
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
                    <td className={tone}>{label}</td>
                    <td>{AI_ACCESS[invite.ai_access]}</td>
                    <td className="text-ink-secondary">{invite.created_by}</td>
                    <td className="text-right">
                      {canChange && !invite.used_at ? (
                        <button
                          type="button"
                          className="mb-text-btn"
                          onClick={() => setRevoking(invite)}
                        >
                          Withdraw
                        </button>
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
        title={link ? "Send them this link" : "Invite a creator"}
      >
        {link ? (
          <LinkBox link={link} text="It opens the page where they create their studio." />
        ) : (
          <InviteForm
            onSent={(next) => {
              setLink(next);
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
