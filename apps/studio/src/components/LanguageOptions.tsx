import React from "react";
import { LANGUAGES, type Language } from "../lib/languages.js";

const ALL = Object.keys(LANGUAGES) as Language[];

export const LanguageOptions: React.FC<{ without?: ReadonlyArray<string> }> = ({
  without = [],
}) => (
  <>
    {ALL.filter((code) => !without.includes(code)).map((code) => (
      <option key={code} value={code}>
        {LANGUAGES[code]}
      </option>
    ))}
  </>
);
