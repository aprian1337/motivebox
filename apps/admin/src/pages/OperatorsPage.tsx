import React, { useState } from "react";
import { Plus } from "@phosphor-icons/react";
import { Modal } from "@motivebox/ui";
import { adminApi, type IssuedLink, type OperatorRow } from "../api.js";
import { FormError, LinkBox, ListState, PageTitle, messageOf, useLoad, useSubmit } from "../shared.js";

const ROLES: Record<string, { label: string; can: string }> = {
  support: { label: "Support", can: "Sees everything, invites creators, makes password links" },
  finance: { label: "Finance", can: "Sees everything, changes nothing" },
  ops: { label: "Operations", can: "Also suspends workspaces and restarts jobs" },
  super_admin: { label: "Super admin", can: "Also manages operators" },
};

const OperatorForm: React.FC<{ onAdded: (link: IssuedLink) => void }> = ({ onAdded }) => {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("support");
  const form = useSubmit(async () => onAdded(await adminApi.addOperator({ email, name, role })));
  return (
    <form onSubmit={form.onSubmit}>
      <div className="mb-field">
        <label className="mb-label" htmlFor="operator-name">
          Name
        </label>
        <input
          id="operator-name"
          className="mb-input"
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="mb-field">
        <label className="mb-label" htmlFor="operator-email">
          Email
        </label>
        <input
          id="operator-email"
          type="email"
          className="mb-input"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <fieldset className="mb-field">
        <legend className="mb-label">Role</legend>
        <div className="grid gap-2">
          {Object.entries(ROLES).map(([value, { label, can }]) => (
            <label key={value} className="mb-choice" data-selected={role === value}>
              <input
                type="radio"
                name="role"
                className="sr-only"
                checked={role === value}
                onChange={() => setRole(value)}
              />
              <span>
                {label}
                <span className="block font-normal text-ink-secondary">{can}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <FormError error={form.error} />
      <button type="submit" className="mb-btn mb-btn-primary mb-btn-lg" disabled={form.busy}>
        {form.busy ? "Adding..." : "Add operator"}
      </button>
    </form>
  );
};

export const OperatorsPage: React.FC<{ email: string }> = ({ email }) => {
  const { data, error, reload } = useLoad(adminApi.operators, "operators");
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState<IssuedLink | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const change = async (operator: OperatorRow, body: { role?: string; disabled?: boolean }) => {
    setProblem(null);
    try {
      await adminApi.changeOperator(operator.id, body);
      reload();
    } catch (err) {
      setProblem(messageOf(err));
    }
  };

  return (
    <>
      <PageTitle title="Operators">
        <button
          type="button"
          className="mb-btn mb-btn-primary"
          onClick={() => {
            setLink(null);
            setOpen(true);
          }}
        >
          <Plus size={18} aria-hidden="true" />
          Add operator
        </button>
      </PageTitle>
      <FormError error={problem} />
      <ListState loading={!data} error={error} empty={false} onRetry={reload} />
      {data ? (
        <div className="con-scroll">
          <table className="mb-table">
            <thead>
              <tr>
                <th>Operator</th>
                <th>Role</th>
                <th>Authenticator</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((operator) => {
                const self = operator.email === email;
                return (
                  <tr key={operator.id}>
                    <td>
                      <span className="font-semibold">{operator.name}</span>
                      <span className="block text-sm text-ink-secondary">{operator.email}</span>
                    </td>
                    <td>
                      {self || operator.disabled_at ? (
                        ROLES[operator.role]?.label
                      ) : (
                        <select
                          aria-label={`Role of ${operator.name}`}
                          className="mb-select w-[170px]"
                          value={operator.role}
                          onChange={(e) => void change(operator, { role: e.target.value })}
                        >
                          {Object.entries(ROLES).map(([value, { label }]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className={operator.mfa_ready ? "text-ok" : "text-ink-secondary"}>
                      {operator.mfa_ready ? "Set up" : "Not yet"}
                    </td>
                    <td className="text-right">
                      {self ? (
                        <span className="text-ink-secondary">You</span>
                      ) : (
                        <button
                          type="button"
                          className="mb-text-btn"
                          onClick={() => void change(operator, { disabled: !operator.disabled_at })}
                        >
                          {operator.disabled_at ? "Let back in" : "Shut out"}
                        </button>
                      )}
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
        title={link ? "Send them this link" : "Add an operator"}
      >
        {link ? (
          <LinkBox link={link} text="They choose a password and connect an authenticator app." />
        ) : (
          <OperatorForm
            onAdded={(next) => {
              setLink(next);
              reload();
            }}
          />
        )}
      </Modal>
    </>
  );
};
