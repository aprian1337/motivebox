import React from "react";
import { withLinks } from "../lib/withLinks.js";

/** A text in which `[words](address)` is a link. */
export const Words: React.FC<{ text: string }> = ({ text }) =>
  withLinks(text).map((part, i) =>
    typeof part === "string" ? (
      part
    ) : (
      <a key={i} href={part.href}>
        {part.words}
      </a>
    )
  );
