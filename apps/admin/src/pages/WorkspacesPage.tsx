import React, { useEffect, useState } from "react";
import { ArrowLeft } from "@phosphor-icons/react";
import { ConfirmDialog, Modal } from "@motivebox/ui";
import { adminApi, type IssuedLink, type OrganizationChange } from "../api.js";
import { ago, size, usd, when } from "../format.js";
import {
  AI_ACCESS,
  FormError,
  LinkBox,
  ListState,
  PageTitle,
  Pager,
  messageOf,
  useLoad,
  useSubmit,
} from "../shared.js";
import { BillingSection } from "./BillingSection.js";
import { AuditTable } from "./AuditPage.js";
import { JobTable } from "./JobsPage.js";

const SuspendForm: React.FC<{ onSuspend: (reason: string) => Promise<void> }> = ({ onSuspend }) => {
  const [reason, setReason] = useState("");
  const form = useSubmit(() => onSuspend(reason));
  return (
    <form onSubmit={form.onSubmit}>
      <div className="mb-field">
        <label className="mb-label" htmlFor="suspend-reason">
          Reason
          <span>Goes in the audit log</span>
        </label>
        <textarea
          id="suspend-reason"
          className="mb-textarea"
          required
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
      <FormError error={form.error} />
      <button type="submit" className="mb-btn mb-btn-danger" disabled={form.busy}>
        {form.busy ? "Suspending..." : "Suspend workspace"}
      </button>
    </form>
  );
};

const Workspace: React.FC<{
  id: string;
  role: string;
  onBack: () => void;
  onOpenPromotion: (path: string) => void;
}> = ({ id, role, onBack, onOpenPromotion }) => {
  const { data, setData, error, reload } = useLoad(() => adminApi.organization(id), id);
  const [suspending, setSuspending] = useState(false);
  const [access, setAccess] = useState<string | null>(null);
  const [link, setLink] = useState<IssuedLink | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const operates = role === "super_admin" || role === "ops";
  const supports = operates || role === "support";

  const change = async (next: OrganizationChange) =>
    setData(await adminApi.changeOrganization(id, next));
  const attempt = async (work: () => Promise<void>) => {
    setProblem(null);
    try {
      await work();
    } catch (err) {
      setProblem(messageOf(err));
    }
  };

  const back = (
    <button type="button" className="mb-btn mb-6" onClick={onBack}>
      <ArrowLeft size={18} aria-hidden="true" />
      Workspaces
    </button>
  );
  if (!data) {
    return (
      <>
        {back}
        <ListState loading error={error} empty={false} onRetry={reload} />
      </>
    );
  }
  const { organization: org, members, recent_jobs, audit } = data;
  const suspended = org.status === "suspended";
  const heading = "mb-3 font-display text-2xl font-extrabold tracking-[-0.03em]";

  return (
    <>
      {back}
      <PageTitle title={org.name}>
        {operates ? (
          <div className="flex flex-wrap gap-2">
            {org.ai_access === "credits" ? null : (
              <button type="button" className="mb-btn" onClick={() => setAccess(org.ai_access)}>
                Change AI access
              </button>
            )}
            {suspended ? (
              <button
                type="button"
                className="mb-btn mb-btn-primary"
                onClick={() => void attempt(() => change({ change: "reactivate" }))}
              >
                Reactivate
              </button>
            ) : (
              <button type="button" className="mb-btn text-err" onClick={() => setSuspending(true)}>
                Suspend
              </button>
            )}
          </div>
        ) : null}
      </PageTitle>
      <FormError error={problem} />
      {suspended ? (
        <p className="mb-8 max-w-[70ch] text-[17px]">
          <strong className="text-err">Suspended.</strong> {org.suspended_reason}
        </p>
      ) : null}
      <dl className="con-figures mb-14">
        <div>
          <dt>Episodes</dt>
          <dd>
            {org.videos}
            <small>{org.published_videos} published</small>
          </dd>
        </div>
        <div>
          <dt>AI spend</dt>
          <dd>
            {usd(org.usd_cost)}
            <small>{AI_ACCESS[org.ai_access]}</small>
          </dd>
        </div>
        <div>
          <dt>Storage</dt>
          <dd>{size(org.storage_bytes)}</dd>
        </div>
        <div>
          <dt>Last here</dt>
          <dd>
            {ago(org.last_active_at)}
            <small>joined {when(org.created_at)}</small>
          </dd>
        </div>
      </dl>

      <BillingSection
        id={id}
        role={role}
        canGetGifts={org.ai_access === "credits" && !suspended}
        onOpenPromotion={onOpenPromotion}
      />

      <section className="mb-14">
        <h2 className={heading}>People</h2>
        {members.length ? (
          <div className="con-scroll">
            <table className="mb-table">
              <tbody>
                {members.map((member) => (
                  <tr key={member.user_id}>
                    <td>
                      <span className="font-semibold">{member.name}</span>
                      <span className="block text-sm text-ink-secondary">{member.email}</span>
                    </td>
                    <td className="capitalize">{member.role}</td>
                    <td className="text-ink-secondary">
                      Signed in {ago(member.last_login_at).toLowerCase()}
                    </td>
                    <td className="text-right">
                      {supports ? (
                        <button
                          type="button"
                          className="mb-text-btn"
                          onClick={() =>
                            void attempt(async () =>
                              setLink(await adminApi.resetPassword(member.user_id))
                            )
                          }
                        >
                          New password link
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[15px] text-ink-secondary">Nobody signs in to this workspace.</p>
        )}
      </section>

      <section className="mb-14">
        <h2 className={heading}>Latest jobs</h2>
        {recent_jobs.length ? (
          <JobTable
            jobs={recent_jobs}
            canChange={operates}
            showWorkspace={false}
            onChanged={(job) =>
              setData({ ...data, recent_jobs: recent_jobs.map((j) => (j.id === job.id ? job : j)) })
            }
          />
        ) : (
          <p className="text-[15px] text-ink-secondary">No jobs yet.</p>
        )}
      </section>

      {audit.length ? (
        <section>
          <h2 className={heading}>What operators changed</h2>
          <AuditTable rows={audit} />
        </section>
      ) : null}

      <Modal
        open={suspending}
        onOpenChange={setSuspending}
        title={`Suspend ${org.name}?`}
        description="Everyone in it is signed out and its jobs stop. Nothing is deleted, and you can reactivate it."
      >
        <SuspendForm
          onSuspend={async (reason) => {
            await change({ change: "suspend", reason });
            setSuspending(false);
          }}
        />
      </Modal>
      <ConfirmDialog
        open={access !== null}
        onOpenChange={(open) => !open && setAccess(null)}
        title={access === "byok" ? "Pay for their AI?" : "Switch to their own keys?"}
        body={
          access === "byok"
            ? "New jobs run on Motivebox's provider accounts, and we pay for them."
            : "New jobs stop until the workspace has a key of its own."
        }
        action={access === "byok" ? "Use our accounts" : "Use their keys"}
        onConfirm={() =>
          change({ change: "set_ai_access", ai_access: access === "byok" ? "managed" : "byok" })
        }
      />
      <Modal open={link !== null} onOpenChange={() => setLink(null)} title="Send them this link">
        {link ? <LinkBox link={link} text="It lets them choose a new password." /> : null}
      </Modal>
    </>
  );
};

export const WorkspacesPage: React.FC<{
  role: string;
  openId: string | null;
  onOpen: (id: string | null) => void;
  onOpenPromotion: (path: string) => void;
}> = ({ role, openId, onOpen, onOpenPromotion }) => {
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim());
      setPage(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [typed]);
  const { data, error, reload } = useLoad(
    () => adminApi.organizations(search, page),
    `${search}/${page}/${openId}`
  );

  if (openId) {
    return (
      <Workspace
        key={openId}
        id={openId}
        role={role}
        onBack={() => onOpen(null)}
        onOpenPromotion={onOpenPromotion}
      />
    );
  }
  return (
    <>
      <PageTitle title="Workspaces">
        <input
          type="search"
          aria-label="Search by workspace or email"
          placeholder="Workspace or email"
          className="mb-input max-w-[280px]"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </PageTitle>
      <ListState
        loading={!data}
        error={error}
        empty={
          data?.length === 0 && (search ? `Nothing matches "${search}".` : "No workspaces yet.")
        }
        onRetry={reload}
      />
      {data?.length ? (
        <div className="con-scroll">
          <table className="mb-table">
            <thead>
              <tr>
                <th>Workspace</th>
                <th>AI</th>
                <th>Episodes</th>
                <th>Published</th>
                <th>AI spend</th>
                <th>Storage</th>
                <th>Last here</th>
              </tr>
            </thead>
            <tbody>
              {data.map((org) => (
                <tr key={org.id} className="con-clickable" onClick={() => onOpen(org.id)}>
                  <td>
                    <button
                      type="button"
                      className="text-left font-semibold"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpen(org.id);
                      }}
                    >
                      {org.name}
                    </button>
                    <span className="block text-sm text-ink-secondary">
                      {org.status === "suspended" ? (
                        <span className="text-err">Suspended, </span>
                      ) : null}
                      {org.owner_email ?? "no owner"}
                    </span>
                  </td>
                  <td>{AI_ACCESS[org.ai_access]}</td>
                  <td className="mb-mono text-sm">{org.videos}</td>
                  <td className="mb-mono text-sm">{org.published_videos}</td>
                  <td className="mb-mono text-sm">{usd(org.usd_cost)}</td>
                  <td className="mb-mono text-sm">{size(org.storage_bytes)}</td>
                  <td className="text-ink-secondary">{ago(org.last_active_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <Pager page={page} rows={data?.length ?? 0} onPage={setPage} />
    </>
  );
};
