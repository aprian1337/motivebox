import React from "react";
import { Desktop, Moon, Sun } from "@phosphor-icons/react";
import type { ThemePreference } from "../lib/useTheme.js";

const OPTIONS: Array<{ id: ThemePreference; label: string; icon: typeof Sun }> = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "System", icon: Desktop },
];

export const ThemeSwitch: React.FC<{
  value: ThemePreference;
  onChange: (value: ThemePreference) => void;
}> = ({ value, onChange }) => (
  <div role="group" aria-label="Color theme" className="mb-segmented mb-segmented-full">
    {OPTIONS.map(({ id, label, icon: Icon }) => (
      <button
        key={id}
        type="button"
        aria-pressed={value === id}
        aria-label={`${label} theme`}
        title={`${label} theme`}
        onClick={() => onChange(id)}
        className="mb-segmented-btn"
      >
        <Icon size={14} aria-hidden="true" />
      </button>
    ))}
  </div>
);
