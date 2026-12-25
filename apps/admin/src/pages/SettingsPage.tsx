import React, { useState } from "react";
import { ArrowLeft } from "@phosphor-icons/react";
import { ConfirmDialog, SecretInput } from "@motivebox/ui";
import { adminApi, type ModelChoice, type ServiceName, type ServiceSettings } from "../api.js";
import { when } from "../format.js";
import { CopyLine, Outside, Step } from "../Steps.js";
import { FormError, ListState, PageTitle, useLoad, useSubmit } from "../shared.js";

type Field = {
  name: string;
  label: string;
  /** Hidden while it is typed, and never shown again. */
  secret?: boolean;
  optional?: boolean;
  placeholder?: string;
  hint?: string;
  /** Radio buttons in the place of a text. */
  choices?: Array<{ value: string; label: string; note: string }>;
};

type Guide = {
  title: string;
  intro: string;
  steps: Array<{ title: string; body: (settings: ServiceSettings) => React.ReactNode }>;
  /** Heading of the step with the form. */
  enter: string;
  checked?: string;
  fields: Field[];
  /** What stops when it is removed. */
  without: string;
};

const mode = (live: string): Field => ({
  name: "live",
  label: "Mode",
  choices: [
    { value: "false", label: "Test", note: "No real money" },
    { value: "true", label: "Live", note: live },
  ],
});

const GUIDES: Record<Exclude<ServiceName, "models">, Guide> = {
  openrouter: {
    title: "OpenRouter",
    intro:
      "One account for all the AI: research, writing, drawings, pictures, clips and the paid voices. Workspaces that pay with credits use this key.",
    steps: [
      {
        title: "Make a key",
        body: () => (
          <p>
            Add money under <Outside href="https://openrouter.ai/settings/credits">Credits</Outside>
            , then press Create key under{" "}
            <Outside href="https://openrouter.ai/settings/keys">API keys</Outside>. Give the key a
            monthly limit, so a mistake can never cost more than that.
          </p>
        ),
      },
    ],
    enter: "Paste the key",
    checked: "OpenRouter shows the key only once. We check it there and store it encrypted.",
    fields: [{ name: "api_key", label: "API key", secret: true, placeholder: "sk-or-v1-..." }],
    without: "Workspaces that pay with credits can no longer use AI. Those with their own key can.",
  },
  elevenlabs: {
    title: "ElevenLabs",
    intro:
      "A second source of paid voices. Motivebox's own voice is free, and OpenRouter has paid ones too, so this is optional.",
    steps: [
      {
        title: "Make a key",
        body: () => (
          <p>
            Press Create key under{" "}
            <Outside href="https://elevenlabs.io/app/settings/api-keys">API keys</Outside> and allow
            Text to Speech, and reading Voices and User.
          </p>
        ),
      },
    ],
    enter: "Paste the key",
    checked: "We check it with ElevenLabs and store it encrypted.",
    fields: [{ name: "api_key", label: "API key", secret: true }],
    without: "Projects with an ElevenLabs voice need another voice.",
  },
  footage: {
    title: "Pexels and Pixabay",
    intro:
      "Camera footage works without a key, from Wikimedia Commons and NASA. These two libraries are free too and find much more. One of them is enough.",
    steps: [
      {
        title: "Ask for the keys",
        body: () => (
          <p>
            <Outside href="https://www.pexels.com/api/">Pexels</Outside> gives one after a short
            form. <Outside href="https://pixabay.com/api/docs/">Pixabay</Outside> shows it on this
            page once you are signed in.
          </p>
        ),
      },
    ],
    enter: "Paste them",
    checked: "We check each key with its library and store it encrypted.",
    fields: [
      { name: "pexels_key", label: "Pexels API key", secret: true, optional: true },
      { name: "pixabay_key", label: "Pixabay API key", secret: true, optional: true },
      {
        name: "contact",
        label: "Contact for Wikimedia",
        optional: true,
        placeholder: "https://example.com",
        hint: "A page or an email address they can write to when this server asks too much.",
      },
    ],
    without: "Only the free archives are searched for footage.",
  },
  midtrans: {
    title: "Midtrans",
    intro: "Takes payments in rupiah, by QRIS and bank transfer.",
    steps: [
      {
        title: "Tell Midtrans where to report payments",
        body: ({ webhook_url }) => (
          <>
            <p>
              In the <Outside href="https://dashboard.midtrans.com">dashboard</Outside>, open
              Settings, then Payment, and paste this as the notification URL. Test and Live each
              have their own.
            </p>
            <CopyLine label="Midtrans" text={webhook_url ?? ""} />
          </>
        ),
      },
    ],
    enter: "Paste the server key",
    checked:
      "It stands under Settings, then Access Keys. We check it with Midtrans and store it encrypted.",
    fields: [
      mode("Customers pay with real money"),
      { name: "server_key", label: "Server key", secret: true, placeholder: "Mid-server-..." },
    ],
    without: "Nobody can pay in rupiah any more. Payments that are still open are not noticed.",
  },
  dodo: {
    title: "Dodo Payments",
    intro: "Takes cards in dollars and handles the taxes of other countries.",
    steps: [
      {
        title: "Make one product",
        body: () => (
          <p>
            In the <Outside href="https://app.dodopayments.com">dashboard</Outside>, add a product
            with a single payment in USD, turn on Pay what you want and set a minimum of $1.
            Motivebox fills in the amount of each order. Leave adaptive pricing off.
          </p>
        ),
      },
      {
        title: "Tell Dodo where to report payments",
        body: ({ webhook_url }) => (
          <>
            <p>
              Under Developer, then Webhooks, add an endpoint with this address, for the payment,
              refund and dispute events.
            </p>
            <CopyLine label="Dodo Payments" text={webhook_url ?? ""} />
          </>
        ),
      },
    ],
    enter: "Paste what Dodo shows",
    checked: "We check the key and the product with Dodo and store the secrets encrypted.",
    fields: [
      mode("Customers pay with real money"),
      { name: "api_key", label: "API key", secret: true },
      {
        name: "webhook_secret",
        label: "Signing secret of the webhook",
        secret: true,
        placeholder: "whsec_...",
      },
      { name: "product_id", label: "Product ID", placeholder: "pdt_..." },
    ],
    without: "Nobody can pay in dollars any more. Payments that are still open are not noticed.",
  },
  resend: {
    title: "Resend",
    intro:
      "Sends invitations, password links, receipts and reminders. Sign-up can only be open with it.",
    steps: [
      {
        title: "Add your domain",
        body: () => (
          <p>
            Press Add domain under <Outside href="https://resend.com/domains">Domains</Outside> and
            wait until it says Verified.
          </p>
        ),
      },
      {
        title: "Make a key",
        body: () => (
          <p>
            Press Create API key under{" "}
            <Outside href="https://resend.com/api-keys">API keys</Outside>. Sending access is
            enough.
          </p>
        ),
      },
    ],
    enter: "Paste the key",
    checked: "We check it with Resend and store it encrypted.",
    fields: [
      { name: "api_key", label: "API key", secret: true, placeholder: "re_..." },
      { name: "from", label: "Sender", placeholder: "Motivebox <hello@example.com>" },
    ],
    without: "Emails wait until it is set up again.",
  },
  signup: {
    title: "Sign-up",
    intro: "Who may create a workspace. Those who have one keep it either way.",
    steps: [],
    enter: "",
    fields: [
      {
        name: "open",
        label: "New workspaces",
        choices: [
          { value: "false", label: "By invitation", note: "Only people you invite" },
          { value: "true", label: "Open to everyone", note: "Anyone with an email address" },
        ],
      },
    ],
    without: "",
  },
};

const WORK: Array<{ name: string; label: string; note: string }> = [
  { name: "research", label: "Research", note: "Reads the sources and collects the facts" },
  { name: "writing", label: "Writing", note: "Scripts, scenes, translations and titles" },
  { name: "edits", label: "Quick work", note: "Edits by request, footage searches and checks" },
  { name: "drawing", label: "Drawing", note: "Scenes that move, and free scenes" },
];

export const isService = (name: string | null): name is ServiceName =>
  name === "models" || (name !== null && name in GUIDES);

const valueOf = (settings: ServiceSettings, name: string) =>
  settings.fields.find((field) => field.name === name)?.value ?? "";

const Head: React.FC<{ title: string; intro: string; onBack: () => void }> = ({
  title,
  intro,
  onBack,
}) => (
  <>
    <button
      type="button"
      className="mb-text-btn mb-4 inline-flex min-h-11 items-center gap-1.5"
      onClick={onBack}
    >
      <ArrowLeft size={16} aria-hidden="true" />
      Services
    </button>
    <PageTitle title={title} />
    <p className="mb-10 max-w-[56ch] text-[17px] text-ink-secondary">{intro}</p>
  </>
);

/** Whether a service works, whose settings it uses, and a way to forget them. */
const Status: React.FC<{
  settings: ServiceSettings;
  onRemove: () => void;
  children?: React.ReactNode;
}> = ({ settings, onRemove, children }) => {
  const { on, unreadable, updated_by, updated_at, service } = settings;
  const testing = settings.fields.some((field) => field.name === "live" && field.value !== "true");
  const saved = updated_by ? `Saved by ${updated_by} ${updated_at ? when(updated_at) : ""}` : "";
  if (unreadable) {
    return (
      <p role="alert" className="mb-10 max-w-[64ch] text-[15px] text-err">
        What was saved here cannot be opened, because the VAULT_KEY of the server is another one
        now. Enter it again.
      </p>
    );
  }
  if (!on) return null;
  return (
    <div className="mb-10 flex flex-wrap items-center gap-x-6 gap-y-3">
      <p role="status" className="min-w-0 text-[15px]">
        <span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full bg-ok" />
        <span className="font-semibold text-ok">On.</span>
        {testing ? " Test mode, no real money." : ""}
        <span className="block text-sm text-ink-secondary">
          {saved || "From the settings of the server. What is saved here replaces it."}
        </span>
      </p>
      {children}
      {saved && service !== "signup" ? (
        <button type="button" className="mb-btn" onClick={onRemove}>
          Remove
        </button>
      ) : null}
    </div>
  );
};

const FieldInput: React.FC<{
  field: Field;
  id: string;
  saved: ServiceSettings["fields"][number] | undefined;
  value: string | undefined;
  onChange: (value: string) => void;
}> = ({ field, id, saved, value, onChange }) => {
  const has = saved?.ending != null || Boolean(saved?.value);
  if (field.choices) {
    const picked = value ?? saved?.value ?? "false";
    return (
      <fieldset className="mb-field">
        <legend className="mb-label">{field.label}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {field.choices.map((choice) => (
            <label key={choice.value} className="mb-choice" data-selected={picked === choice.value}>
              <input
                type="radio"
                name={id}
                className="sr-only"
                checked={picked === choice.value}
                onChange={() => onChange(choice.value)}
              />
              <span>
                {choice.label}
                <span className="block font-normal text-ink-secondary">{choice.note}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  const shared = {
    id,
    autoComplete: "off",
    spellCheck: false,
    "aria-describedby": field.hint ? `${id}-hint` : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value),
  };
  const inUse = saved?.ending ? `In use, ends with ${saved.ending}` : "In use";
  return (
    <div className="mb-field">
      <label className="mb-label" htmlFor={id}>
        {field.label}
        {field.optional ? <span>Optional</span> : null}
      </label>
      {field.secret ? (
        <SecretInput
          {...shared}
          showLabel={`Show ${field.label}`}
          hideLabel={`Hide ${field.label}`}
          className="mb-mono"
          placeholder={has ? inUse : field.placeholder}
          required={!field.optional && !has}
          value={value ?? ""}
        />
      ) : (
        <input
          {...shared}
          className="mb-input"
          placeholder={field.placeholder}
          required={!field.optional}
          value={value ?? saved?.value ?? ""}
        />
      )}
      {field.hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-ink-secondary">
          {field.hint}
        </p>
      ) : null}
    </div>
  );
};

/** Sets up one service: how to get what it needs, and the fields for it. */
const GuidePage: React.FC<{ service: Exclude<ServiceName, "models">; onBack: () => void }> = ({
  service,
  onBack,
}) => {
  const guide = GUIDES[service];
  const { data, error, setData, reload } = useLoad(adminApi.settings, service);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState(false);
  const [note, setNote] = useState("");
  const settings = data?.find((one) => one.service === service);
  const replace = (next: ServiceSettings) => {
    setData((all) => all && all.map((one) => (one.service === service ? next : one)));
    setTyped({});
  };
  const form = useSubmit(async () => {
    setNote("");
    replace(await adminApi.saveSettings(service, typed));
    setNote("Saved. It works from now on.");
  });
  const test = useSubmit(async () => {
    setNote("");
    await adminApi.testEmail();
    setNote("Sent to your own address.");
  });
  // A key field that was opened and left empty is no change.
  const changed = Object.entries(typed).some(([name, value]) => {
    const secret = guide.fields.find((field) => field.name === name)?.secret;
    return settings && (secret ? value !== "" : value !== valueOf(settings, name));
  });

  if (!settings) {
    return (
      <>
        <Head title={guide.title} intro={guide.intro} onBack={onBack} />
        <ListState loading error={error} empty={false} onRetry={reload} />
      </>
    );
  }
  const fields = (
    <form className="max-w-[520px]" onSubmit={form.onSubmit}>
      {guide.fields.map((field) => (
        <FieldInput
          key={field.name}
          field={field}
          id={`${service}-${field.name}`}
          saved={settings.fields.find((one) => one.name === field.name)}
          value={typed[field.name]}
          onChange={(value) => {
            setNote("");
            setTyped((all) => {
              const { [field.name]: _, ...rest } = all;
              return value === "" && field.secret ? rest : { ...all, [field.name]: value };
            });
          }}
        />
      ))}
      <FormError error={form.error ?? test.error} />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          className="mb-btn mb-btn-primary"
          disabled={form.busy || (settings.on && !changed) || (service === "signup" && !changed)}
        >
          {form.busy ? "Checking..." : "Save"}
        </button>
        <span role="status" className="text-[15px] text-ink-secondary">
          {note}
        </span>
      </div>
    </form>
  );
  return (
    <>
      <Head title={guide.title} intro={guide.intro} onBack={onBack} />
      <Status settings={settings} onRemove={() => setRemoving(true)}>
        {service === "resend" ? (
          <button
            type="button"
            className="mb-btn"
            disabled={test.busy}
            onClick={() => void test.onSubmit()}
          >
            {test.busy ? "Sending..." : "Send a test"}
          </button>
        ) : null}
      </Status>
      {guide.steps.length ? (
        <ol className="border-b border-line">
          {guide.steps.map((step, index) => (
            <Step key={step.title} number={index + 1} title={step.title}>
              {step.body(settings)}
            </Step>
          ))}
          <Step number={guide.steps.length + 1} title={guide.enter}>
            <p className="mb-5">{guide.checked}</p>
            {fields}
          </Step>
        </ol>
      ) : (
        fields
      )}
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={`Remove ${guide.title}?`}
        body={guide.without}
        action="Remove"
        onConfirm={async () => replace(await adminApi.resetSettings(service))}
      />
    </>
  );
};

const price = (usd: number) => `$${Number.isInteger(usd) ? usd : usd.toFixed(2)}`;

const ModelInput: React.FC<{
  id: string;
  label: string;
  value: string;
  choices: ModelChoice[];
  onChange: (value: string) => void;
}> = ({ id, label, value, choices, onChange }) => {
  const picked = choices.find((choice) => choice.id === value);
  return (
    <div className="mb-field">
      <label className="mb-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="mb-input mb-mono"
        list="model-choices"
        autoComplete="off"
        spellCheck={false}
        required
        aria-describedby={`${id}-price`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <p id={`${id}-price`} className="mt-1.5 min-h-5 text-sm text-ink-secondary">
        {picked
          ? `${price(picked.usd_in)} to read and ${price(picked.usd_out)} to write a million tokens`
          : choices.length
            ? "Not in the list of OpenRouter"
            : ""}
      </p>
    </div>
  );
};

/** Which model does which work. */
const ModelsPage: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { data, error, setData, reload } = useLoad(adminApi.settings, "models");
  const list = useLoad(adminApi.modelChoices, "choices");
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [removing, setRemoving] = useState(false);
  const settings = data?.find((one) => one.service === "models");
  const replace = (next: ServiceSettings) => {
    setData((all) => all && all.map((one) => (one.service === "models" ? next : one)));
    setTyped({});
  };
  const form = useSubmit(async () => {
    setNote("");
    replace(await adminApi.saveSettings("models", typed));
    setNote("Saved. The next step of each video uses them.");
  });
  const head = (
    <Head
      title="AI models"
      intro="Pick a model of OpenRouter for each kind of work, and one that takes over when the first does not answer. Credits keep their price, so a dearer model leaves less for you."
      onBack={onBack}
    />
  );
  if (!settings) {
    return (
      <>
        {head}
        <ListState loading error={error} empty={false} onRetry={reload} />
      </>
    );
  }
  const input = (name: string, label: string) => (
    <ModelInput
      id={`models-${name}`}
      label={label}
      value={typed[name] ?? valueOf(settings, name)}
      choices={list.data ?? []}
      onChange={(value) => {
        setNote("");
        setTyped((all) => ({ ...all, [name]: value.trim() }));
      }}
    />
  );
  const changed = Object.entries(typed).some(([name, value]) => value !== valueOf(settings, name));
  return (
    <>
      {head}
      <datalist id="model-choices">
        {list.data?.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {`${choice.name}, ${price(choice.usd_in)} and ${price(choice.usd_out)}`}
          </option>
        ))}
      </datalist>
      {list.error ? (
        <p role="alert" className="mb-6 text-[15px] text-err">
          The list of models did not load: {list.error}
        </p>
      ) : null}
      <form onSubmit={form.onSubmit}>
        <div className="mb-6 border-b border-line">
          {WORK.map(({ name, label, note: does }) => (
            <fieldset
              key={name}
              className="grid gap-x-8 gap-y-3 border-t border-line py-6 lg:grid-cols-[220px_minmax(0,1fr)_minmax(0,1fr)]"
            >
              <legend className="sr-only">{label}</legend>
              <div>
                <p aria-hidden="true" className="text-[17px] font-bold">
                  {label}
                </p>
                <p className="text-sm text-ink-secondary">{does}</p>
              </div>
              {input(name, "Model")}
              {name === "research" ? null : input(`${name}_backup`, "Backup")}
            </fieldset>
          ))}
        </div>
        <FormError error={form.error} />
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="mb-btn mb-btn-primary" disabled={form.busy || !changed}>
            {form.busy ? "Checking..." : "Save"}
          </button>
          {settings.updated_by ? (
            <button type="button" className="mb-btn" onClick={() => setRemoving(true)}>
              Use the standard models
            </button>
          ) : null}
          <span role="status" className="text-[15px] text-ink-secondary">
            {note ||
              (settings.updated_by
                ? `Saved by ${settings.updated_by} ${settings.updated_at ? when(settings.updated_at) : ""}`
                : "")}
          </span>
        </div>
      </form>
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title="Use the standard models?"
        body="Your choices are forgotten, and Motivebox works with the models it was built with."
        action="Use them"
        onConfirm={async () => replace(await adminApi.resetSettings("models"))}
      />
    </>
  );
};

export const SettingsPage: React.FC<{ service: ServiceName; onBack: () => void }> = ({
  service,
  onBack,
}) =>
  service === "models" ? (
    <ModelsPage onBack={onBack} />
  ) : (
    <GuidePage service={service} onBack={onBack} />
  );
