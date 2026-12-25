import React, { useState } from "react";
import { ConfirmDialog } from "@motivebox/ui";
import { adminApi, type ModelChoice, type ServiceSettings } from "../api.js";
import { when } from "../format.js";
import { FormError, ListState, useLoad, useSubmit } from "../shared.js";
import { Head, valueOf } from "./SettingsPage.js";

const LEVELS = [
  { id: "saver", name: "Saver", note: "Simple work, done quickly and for almost nothing" },
  { id: "balanced", name: "Balanced", note: "Most work. Good words at a fair price" },
  { id: "smart", name: "Smart", note: "Words people hear and drawings people see" },
  { id: "best", name: "Best", note: "Only when somebody asks for it" },
];

const WORK = [
  { id: "ideas", name: "Ideas", note: "Topics for a project" },
  { id: "research", name: "Research", note: "Sums up the sources" },
  { id: "script", name: "Script", note: "Hooks and narration" },
  { id: "scenes", name: "Scenes", note: "Cuts the narration into pictures" },
  { id: "translation", name: "Translation", note: "The episode in another language" },
  { id: "edits", name: "Requested edits", note: "Changes asked for in the editor" },
  { id: "footage", name: "Footage", note: "Looks at the finds for each scene" },
  { id: "drawing", name: "Drawings", note: "Illustrations and scenes from scratch" },
  { id: "publishing", name: "Publishing", note: "Titles, descriptions and Shorts" },
  {
    id: "checks",
    name: "Checks",
    note: "Forbidden texts and faulty drawings. Creators cannot change it",
  },
];

const EFFORTS = [
  { id: "low", name: "Briefly" },
  { id: "medium", name: "Normally" },
  { id: "high", name: "Long" },
  { id: "auto", name: "As it likes" },
];

const QUALITIES = [
  { id: "low", name: "Rough" },
  { id: "medium", name: "Normal" },
  { id: "high", name: "Fine" },
];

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
    <div>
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
          ? `${price(picked.usd_in)} in, ${price(picked.usd_out)} out${picked.sees ? "" : ". Cannot see pictures"}`
          : choices.length
            ? "Not in the list of OpenRouter"
            : ""}
      </p>
    </div>
  );
};

/** One of a few, in a row. */
const Pick: React.FC<{
  label: string;
  options: Array<{ id: string; name: string }>;
  value: string;
  onChange: (value: string) => void;
}> = ({ label, options, value, onChange }) => (
  <div role="group" aria-label={label} className="mb-segmented con-pick">
    {options.map((option) => (
      <button
        key={option.id}
        type="button"
        aria-pressed={option.id === value}
        onClick={() => onChange(option.id)}
      >
        {option.name}
      </button>
    ))}
  </div>
);

/** Four levels of AI, and which of them does which work. */
export const ModelsPage: React.FC<{ onBack: () => void }> = ({ onBack }) => {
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
      intro="Every AI step runs at one of four levels. Choose the model behind each level, and the level each step starts at. Creators can pick another level for their own episode."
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
  const value = (name: string) => typed[name] ?? valueOf(settings, name);
  const set = (name: string) => (next: string) => {
    setNote("");
    setTyped((all) => ({ ...all, [name]: next.trim() }));
  };
  const choices = list.data ?? [];
  const changed = Object.entries(typed).some(([name, now]) => now !== valueOf(settings, name));
  const heading = "font-display text-2xl font-extrabold tracking-[-0.03em]";
  return (
    <>
      {head}
      <datalist id="model-choices">
        {choices.map((choice) => (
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
        <section aria-labelledby="levels">
          <h2 id="levels" className={heading}>
            Levels
          </h2>
          <p className="mt-2 mb-6 max-w-[64ch] text-[15px] text-ink-secondary">
            Prices are dollars for a million tokens at OpenRouter. The backup answers when the model
            does not. Thoughts are paid like words, so a brief one saves most.
          </p>
          {LEVELS.map(({ id, name, note: does }) => (
            <fieldset key={id} className="con-level">
              <legend className="sr-only">{name}</legend>
              <div>
                <p aria-hidden="true" className="text-[17px] font-bold">
                  {name}
                </p>
                <p className="max-w-[32ch] text-sm text-ink-secondary">{does}</p>
              </div>
              <ModelInput
                id={`${id}-model`}
                label="Model"
                value={value(`${id}_model`)}
                choices={choices}
                onChange={set(`${id}_model`)}
              />
              <ModelInput
                id={`${id}-backup`}
                label="Backup"
                value={value(`${id}_backup`)}
                choices={choices}
                onChange={set(`${id}_backup`)}
              />
              <div>
                <label className="mb-label" htmlFor={`${id}-effort`}>
                  Thinks
                </label>
                <select
                  id={`${id}-effort`}
                  className="mb-select"
                  value={value(`${id}_effort`)}
                  onChange={(e) => set(`${id}_effort`)(e.target.value)}
                >
                  {EFFORTS.map((effort) => (
                    <option key={effort.id} value={effort.id}>
                      {effort.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-label" htmlFor={`${id}-weight`}>
                  Credits
                </label>
                <input
                  id={`${id}-weight`}
                  className="mb-input"
                  type="number"
                  min={1}
                  max={1000}
                  required
                  aria-describedby="weights"
                  value={value(`${id}_weight`)}
                  onChange={(e) => set(`${id}_weight`)(e.target.value)}
                />
              </div>
            </fieldset>
          ))}
          <p id="weights" className="mt-4 max-w-[64ch] text-sm text-ink-secondary">
            Credits compares the levels with each other: at 200 a step takes twice the credits it
            takes at 100. A step at the level it starts at always takes its normal price.
          </p>
        </section>

        <section aria-labelledby="work" className="mt-14">
          <h2 id="work" className={heading}>
            Where each step starts
          </h2>
          <p className="mt-2 mb-6 max-w-[64ch] text-[15px] text-ink-secondary">
            This decides most of your bill. A step costs creators the same when you start it at a
            dearer level, so that leaves less for you.
          </p>
          {WORK.map(({ id, name, note: does }) => (
            <div key={id} className="con-work">
              <div>
                <p className="text-[15px] font-semibold">{name}</p>
                <p className="text-sm text-ink-secondary">{does}</p>
              </div>
              <Pick label={name} options={LEVELS} value={value(id)} onChange={set(id)} />
            </div>
          ))}
          <div className="con-work">
            <div>
              <p className="text-[15px] font-semibold">Pictures of the host</p>
              <p className="text-sm text-ink-secondary">
                Drawn by an image model, so it has no level. Finer costs more
              </p>
            </div>
            <Pick
              label="Pictures of the host"
              options={QUALITIES}
              value={value("image_quality")}
              onChange={set("image_quality")}
            />
          </div>
        </section>

        <div className="mt-8">
          <FormError error={form.error} />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              className="mb-btn mb-btn-primary"
              disabled={form.busy || !changed}
            >
              {form.busy ? "Checking..." : "Save"}
            </button>
            {settings.updated_by ? (
              <button type="button" className="mb-btn" onClick={() => setRemoving(true)}>
                Use the standard choices
              </button>
            ) : null}
            <span role="status" className="text-[15px] text-ink-secondary">
              {note ||
                (settings.updated_by
                  ? `Saved by ${settings.updated_by} ${settings.updated_at ? when(settings.updated_at) : ""}`
                  : "")}
            </span>
          </div>
        </div>
      </form>
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title="Use the standard choices?"
        body="Your choices are forgotten, and Motivebox works with the models and levels it was built with."
        action="Use them"
        onConfirm={async () => replace(await adminApi.resetSettings("models"))}
      />
    </>
  );
};
