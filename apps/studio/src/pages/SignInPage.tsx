import React, { useState } from "react";
import { AccountLayout, FormError, PasswordField } from "../components/AccountLayout.js";
import { studioApi } from "../lib/api.js";
import { useSubmit } from "../lib/useSubmit.js";

export const SignInPage: React.FC<{ onSignedIn: () => void }> = ({ onSignedIn }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [secret, setSecret] = useState(false);
  const form = useSubmit(() => studioApi.login(email, password), onSignedIn);

  return (
    <AccountLayout
      title="Sign in"
      intro="Your channels, your host and every episode are where you left them."
      color="var(--color-film-yellow)"
      expression={form.error ? "surprised" : secret ? "neutral" : "curious"}
    >
      <form onSubmit={form.onSubmit}>
        <div className="mb-field">
          <label className="mb-label" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            className="mb-input"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <PasswordField
          id="password"
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          onFocus={() => setSecret(true)}
          onBlur={() => setSecret(false)}
        />
        <FormError error={form.error} />
        <button
          type="submit"
          className="mb-btn mb-btn-primary mb-btn-lg mt-2 w-full"
          disabled={form.busy}
        >
          {form.busy ? "Signing in..." : "Sign in"}
        </button>
      </form>
      <p className="mt-8 text-[15px] leading-relaxed text-ink-secondary">
        Motivebox is in private beta, so new accounts start with an invitation. Forgot your password?
        Whoever invited you can send you a new link.
      </p>
    </AccountLayout>
  );
};
