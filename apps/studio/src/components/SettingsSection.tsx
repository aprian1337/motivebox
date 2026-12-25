import React from "react";

/** One part of a settings page: what it is on the left, the fields on the right. */
export const SettingsSection: React.FC<{
  title: string;
  note?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, note, children }) => (
  <section className="grid gap-x-16 gap-y-6 border-t border-line py-10 lg:grid-cols-[280px_minmax(0,1fr)]">
    <div>
      <h2 className="font-display text-2xl font-extrabold tracking-[-0.03em]">{title}</h2>
      {note ? <p className="mt-2 text-[15px] text-ink-secondary">{note}</p> : null}
    </div>
    <div className="min-w-0">{children}</div>
  </section>
);
