import React, { useEffect, useRef, useState } from "react";
import { Eye, EyeSlash } from "@phosphor-icons/react";

interface SecretInputProps extends Omit<React.ComponentPropsWithoutRef<"input">, "type"> {
  /** What the button says to a screen reader, such as "Show password". */
  showLabel: string;
  hideLabel: string;
}

/** A password or a key, hidden until its owner wants to see what they typed. */
export const SecretInput: React.FC<SecretInputProps> = ({
  showLabel,
  hideLabel,
  className = "",
  ...input
}) => {
  const [shown, setShown] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const label = shown ? hideLabel : showLabel;

  // Sending the form hides it again, so it is not left on the screen and a
  // browser does not keep it as ordinary text.
  useEffect(() => {
    const form = field.current?.form;
    const hide = () => setShown(false);
    form?.addEventListener("submit", hide);
    return () => form?.removeEventListener("submit", hide);
  }, []);

  return (
    <div className="mb-secret">
      <input
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        {...input}
        ref={field}
        type={shown ? "text" : "password"}
        className={`mb-input ${className}`}
      />
      <button
        type="button"
        className="mb-icon-btn"
        aria-label={label}
        title={label}
        // Keeps the cursor in the field, and the phone's keyboard open.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setShown(!shown)}
      >
        {shown ? <EyeSlash size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  );
};
