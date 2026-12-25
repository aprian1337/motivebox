import React from "react";
import { AccountLayout, FormError } from "../components/AccountLayout.js";
import { studioApi } from "../lib/api.js";
import { useSubmit } from "../lib/useSubmit.js";
import { t } from "../lib/i18n.js";

/** Where the link at the foot of an offer leads. It asks first, because mail scanners open links. */
export const UnsubscribePage: React.FC<{ token: string }> = ({ token }) => {
  const [done, setDone] = React.useState(false);
  const form = useSubmit(
    () => studioApi.stopOffers(token),
    () => setDone(true)
  );
  return (
    <AccountLayout
      title={done ? t("No more offers") : t("Stop these emails?")}
      intro={
        done
          ? t(
              "You still get receipts, and news about your account that you need. Gifts still wait for you in Studio."
            )
          : t("We then write to you only about your account, such as receipts and passwords.")
      }
      color="var(--color-film-violet)"
      expression={done ? "neutral" : "curious"}
    >
      {done ? (
        <a href="/studio" className="mb-btn mb-btn-lg">
          {t("Open Studio")}
        </a>
      ) : (
        <form onSubmit={form.onSubmit}>
          <FormError error={form.error} />
          <button type="submit" className="mb-btn mb-btn-primary mb-btn-lg" disabled={form.busy}>
            {form.busy ? t("Stopping...") : t("Stop emails with offers")}
          </button>
        </form>
      )}
    </AccountLayout>
  );
};
