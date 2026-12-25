import React, { useCallback, useEffect, useState } from "react";
import { ConfirmDialog, Menu } from "@motivebox/ui";
import { studioApi, type MembersResponse } from "../lib/api.js";
import { useSubmit } from "../lib/useSubmit.js";
import type { Studio } from "../lib/useStudio.js";
import { FormError } from "./AccountLayout.js";
import { shortDate } from "./PublishForm.js";
import { t, tx } from "../lib/i18n.js";

const ROLES: Array<{ id: string; label: string; can: string }> = [
  { id: "editor", label: t("Editor"), can: t("Makes and exports episodes") },
  { id: "viewer", label: t("Viewer"), can: t("Watches and downloads") },
  { id: "admin", label: t("Admin"), can: t("Also buys, invites and sets keys") },
];

const InviteForm: React.FC<{
  onInvited: (email: string, url: string) => void;
}> = ({ onInvited }) => {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const form = useSubmit(
    async () => onInvited(email, (await studioApi.inviteMember(email, role)).url),
    () => setEmail("")
  );
  return (
    <form className="mt-8 max-w-[640px]" onSubmit={form.onSubmit}>
      <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_140px_auto]">
        <div>
          <label className="mb-label" htmlFor="invite-email">
            {t("Invite by email")}
          </label>
          <input
            id="invite-email"
            type="email"
            className="mb-input"
            autoComplete="off"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div>
          <label className="mb-label" htmlFor="invite-role">
            {t("Role")}
          </label>
          <select
            id="invite-role"
            className="mb-select"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            {ROLES.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="mb-btn" disabled={form.busy}>
          {form.busy ? t("Sending...") : t("Send invitation")}
        </button>
      </div>
      <p className="mt-2 mb-3 text-sm text-ink-secondary">
        {ROLES.find(({ id }) => id === role)?.can}.
      </p>
      <FormError error={form.error} />
    </form>
  );
};

/** Who is in the workspace, and who was asked to join. */
export const People: React.FC<{ studio: Studio; canEdit: boolean }> = ({ studio, canEdit }) => {
  const [data, setData] = useState<MembersResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);
  const [removing, setRemoving] = useState<MembersResponse["members"][number] | null>(null);
  const seats = studio.billing?.limits?.seats;

  const load = useCallback(async () => {
    try {
      setData(await studioApi.listMembers());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);
  useEffect(() => void load(), [load]);

  const attempt = (task: Promise<unknown>) =>
    void task.then(load).catch((err: Error) => setError(err.message));

  if (!data) {
    return (
      <p role={error ? "alert" : "status"} className="text-[15px] text-ink-secondary">
        {error ?? t("Loading...")}
      </p>
    );
  }
  const taken = data.members.length + data.invites.length;

  return (
    <>
      <ul>
        {data.members.map((member) => (
          <li
            key={member.user_id}
            className="flex items-center justify-between gap-4 border-t border-line py-3 first:border-t-0 first:pt-0"
          >
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold">
                {member.name}
                {member.user_id === studio.account?.user?.id ? (
                  <span className="font-normal text-ink-secondary">{t(" (you)")}</span>
                ) : null}
              </p>
              <p className="truncate text-sm text-ink-secondary">{member.email}</p>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className="capitalize">{member.role}</span>
              {canEdit && member.role !== "owner" && member.user_id !== studio.account?.user?.id ? (
                <Menu
                  label={t("More for {name}", { name: member.name })}
                  items={[
                    ...ROLES.filter(({ id }) => id !== member.role).map(({ id, label }) => ({
                      label: t("Make {toLowerCase}", { toLowerCase: label.toLowerCase() }),
                      onSelect: () => attempt(studioApi.updateMember(member.user_id, id)),
                    })),
                    {
                      label: t("Remove"),
                      danger: true,
                      onSelect: () => setRemoving(member),
                    },
                  ]}
                />
              ) : null}
            </div>
          </li>
        ))}
        {data.invites.map((invite) => (
          <li
            key={invite.id}
            className="flex items-center justify-between gap-4 border-t border-line py-3"
          >
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold">{invite.email}</p>
              <p className="text-sm text-ink-secondary">
                {tx("Invited as {role}, until {expiresat}", {
                  role: invite.role,
                  expiresat: shortDate(invite.expires_at),
                })}
              </p>
            </div>
            {canEdit ? (
              <button
                type="button"
                className="mb-btn"
                onClick={() => attempt(studioApi.withdrawInvite(invite.id))}
              >
                {t("Withdraw")}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-err">
          {error}
        </p>
      ) : null}
      {link ? (
        <div role="status" className="mt-6 rounded-md bg-accent-soft px-5 py-4 text-[15px]">
          <p>
            {tx(
              "The invitation for {bold} is on its way. You can also send this link yourself, it is shown only now.",
              { bold: <strong>{link.email}</strong> }
            )}
          </p>
          <p className="mb-mono mt-2 text-sm break-all">{link.url}</p>
        </div>
      ) : null}
      {canEdit && (seats === undefined || taken < seats) ? (
        <InviteForm
          onInvited={(email, url) => {
            setLink({ email, url });
            void load();
          }}
        />
      ) : canEdit ? (
        <p className="mt-6 text-sm text-ink-secondary">
          {seats === 1
            ? t("Your plan is for one person. The Studio plan has room for five.")
            : t("All {seats} places are taken.", { seats })}
        </p>
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={() => setRemoving(null)}
        title={t("Remove {v}?", { v: removing?.name ?? "" })}
        body={t("They are signed out of this workspace right away. What they made stays.")}
        action={t("Remove")}
        onConfirm={async () => {
          if (!removing) return;
          await studioApi.removeMember(removing.user_id);
          await load();
        }}
      />
    </>
  );
};
