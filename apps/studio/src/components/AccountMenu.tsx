import React from "react";
import { CaretUpDown, SignOut, UserCircle } from "@phosphor-icons/react";
import { Menu } from "@motivebox/ui";
import type { Studio } from "../lib/useStudio.js";
import { t } from "../lib/i18n.js";

/**
 * Whoever is signed in, with their settings and the way out. A row with the name at the foot of the
 * sidebar, or only the initial at the top of a phone.
 */
export const AccountMenu: React.FC<{
  studio: Studio;
  compact?: boolean;
  onOpenAccount: () => void;
}> = ({ studio, compact = false, onOpenAccount }) => {
  const user = studio.account?.user;
  if (!user) return null;
  const name = user.name.trim() || user.email;
  const initial = (
    <span
      aria-hidden="true"
      className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-canvas"
    >
      {[...name][0]?.toUpperCase()}
    </span>
  );
  const who = (
    <>
      <span className="block truncate font-semibold">{name}</span>
      {name === user.email ? null : (
        <span className="block truncate text-[13px] text-ink-secondary">{user.email}</span>
      )}
    </>
  );
  return (
    <Menu
      label={t("Account of {name}", { name })}
      side={compact ? "down" : "up"}
      trigger={
        compact
          ? { className: "mb-icon-btn", content: initial }
          : {
              className:
                "flex min-h-14 w-full items-center gap-3 rounded-md px-2 text-left text-[15px] hover:bg-muted aria-expanded:bg-muted",
              content: (
                <>
                  {initial}
                  <span className="min-w-0 flex-1">{who}</span>
                  <CaretUpDown
                    size={16}
                    className="shrink-0 text-ink-secondary"
                    aria-hidden="true"
                  />
                </>
              ),
            }
      }
      header={compact ? <div className="max-w-[240px]">{who}</div> : undefined}
      items={[
        {
          label: t("Account settings"),
          icon: <UserCircle size={18} aria-hidden="true" />,
          onSelect: onOpenAccount,
        },
        {
          label: t("Log out"),
          icon: <SignOut size={18} aria-hidden="true" />,
          onSelect: () => void studio.signOut(),
        },
      ]}
    />
  );
};
