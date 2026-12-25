import React, { useState } from "react";
import { FormError, PasswordField } from "../components/AccountLayout.js";
import { SettingsSection } from "../components/SettingsSection.js";
import { studioApi } from "../lib/api.js";
import type { Studio } from "../lib/useStudio.js";
import { useSubmit } from "../lib/useSubmit.js";
import { t } from "../lib/i18n.js";

const PasswordForm: React.FC = () => {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [done, setDone] = useState(false);
  const form = useSubmit(
    () => {
      setDone(false);
      return studioApi.changePassword(current, next);
    },
    () => {
      setCurrent("");
      setNext("");
      setDone(true);
    }
  );
  return (
    <form className="max-w-[400px]" onSubmit={form.onSubmit}>
      <PasswordField
        id="current-password"
        label={t("Current password")}
        autoComplete="current-password"
        value={current}
        onChange={setCurrent}
      />
      <PasswordField
        id="next-password"
        label={t("New password")}
        hint={t("At least 10 characters")}
        autoComplete="new-password"
        value={next}
        onChange={setNext}
      />
      <FormError error={form.error} />
      <div className="flex items-center gap-4">
        <button type="submit" className="mb-btn" disabled={form.busy || !current || !next}>
          {form.busy ? t("Changing...") : t("Change password")}
        </button>
        <p role="status" className="text-sm text-ok">
          {done ? t("Changed. Other devices are signed out.") : null}
        </p>
      </div>
    </form>
  );
};

/** The signed-in person, the same in every workspace. Only in cloud mode. */
export const AccountSettings: React.FC<{ studio: Studio }> = ({ studio }) => {
  const user = studio.account?.user;
  if (!user) return null;
  return (
    <div>
      <h1 className="mb-10 font-display text-[40px] leading-none font-extrabold tracking-[-0.04em]">
        {t("Your account")}
      </h1>
      <SettingsSection title={t("Sign-in")} note={<span className="break-words">{user.email}</span>}>
        {user.has_password ? (
          <PasswordForm />
        ) : (
          <p className="text-[15px] text-ink-secondary">{t("You sign in with Google.")}</p>
        )}
      </SettingsSection>
      <SettingsSection title={t("Log out")} note={t("Only on this device.")}>
        <button type="button" className="mb-btn" onClick={() => void studio.signOut()}>
          {t("Log out")}
        </button>
      </SettingsSection>
    </div>
  );
};
