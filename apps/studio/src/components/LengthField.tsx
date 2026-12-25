import React from "react";
import { LONG_EPISODE_SEC, lengthText } from "../lib/chapters.js";
import { t } from "../lib/i18n.js";

const LENGTHS = [30, 45, 60, 90, 180, 300, 480, 600];

/** How long an episode should be. Lengths made elsewhere, by the API for example, stay as they are. */
export const LengthField: React.FC<{
  id: string;
  value: number;
  disabled?: boolean;
  onChange: (seconds: number) => void;
}> = ({ id, value, disabled, onChange }) => {
  const all = LENGTHS.includes(value) ? LENGTHS : [...LENGTHS, value].sort((a, b) => a - b);
  const options = (lengths: number[]) =>
    lengths.map((seconds) => (
      <option key={seconds} value={seconds}>
        {lengthText(seconds)}
      </option>
    ));
  return (
    <select
      id={id}
      className="mb-select"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      <optgroup label={t("Short")}>{options(all.filter((s) => s < LONG_EPISODE_SEC))}</optgroup>
      <optgroup label={t("Long, in chapters")}>
        {options(all.filter((s) => s >= LONG_EPISODE_SEC))}
      </optgroup>
    </select>
  );
};
