import React, { useState } from "react";
import { LanguageOptions } from "./LanguageOptions.js";
import type { Language } from "../lib/languages.js";
import { Modal } from "@motivebox/ui";
import { localLanguage } from "../lib/currency.js";
import type { NewEpisode, NewProject } from "../lib/useStudio.js";
import { LOOKS } from "../lib/looks.js";
import { LONG_EPISODE_SEC } from "../lib/chapters.js";
import { useSubmit } from "../lib/useSubmit.js";
import { LengthField } from "./LengthField.js";
import { LookPicker } from "./LookPicker.js";
import { t } from "../lib/i18n.js";

type AspectRatio = "9:16" | "16:9";

const ASPECTS: Array<{ value: AspectRatio; label: string }> = [
  { value: "9:16", label: t("Vertical 9:16") },
  { value: "16:9", label: t("Wide 16:9") },
];

export const AspectField: React.FC<{
  value: AspectRatio;
  onChange: (value: AspectRatio) => void;
}> = ({ value, onChange }) => (
  <fieldset className="mb-field">
    <legend className="mb-label">{t("Format")}</legend>
    <div className="grid grid-cols-2 gap-2">
      {ASPECTS.map((aspect) => (
        <label key={aspect.value} className="mb-choice" data-selected={value === aspect.value}>
          <input
            type="radio"
            name="aspect-ratio"
            className="sr-only"
            checked={value === aspect.value}
            onChange={() => onChange(aspect.value)}
          />
          <span
            aria-hidden="true"
            className="rounded-[3px] border-2 border-current"
            style={aspect.value === "9:16" ? { width: 13, height: 22 } : { width: 24, height: 14 }}
          />
          <span>{aspect.label}</span>
        </label>
      ))}
    </div>
  </fieldset>
);

const FormFooter: React.FC<{
  busy: boolean;
  error: string | null;
  disabled: boolean;
  label: string;
}> = ({ busy, error, disabled, label }) => (
  <div className="mt-5 flex items-center justify-between gap-3">
    <p role="alert" className="text-sm text-err">
      {error}
    </p>
    <button type="submit" className="mb-btn mb-btn-primary mb-btn-lg" disabled={busy || disabled}>
      {busy ? t("Creating...") : label}
    </button>
  </div>
);

const NewProjectForm: React.FC<{
  onCreate: (project: NewProject) => Promise<void>;
  onDone: () => void;
}> = ({ onCreate, onDone }) => {
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [language, setLanguage] = useState<Language>(localLanguage);
  const [aspect, setAspect] = useState<AspectRatio>("9:16");
  const [style, setStyle] = useState(LOOKS[1].tokens);
  const form = useSubmit(
    () =>
      onCreate({
        name: name.trim(),
        about: about.trim(),
        language,
        default_aspect_ratio: aspect,
        style,
      }),
    onDone
  );
  return (
    <form onSubmit={form.onSubmit}>
      <div className="mb-field">
        <label className="mb-label" htmlFor="project-name">
          {t("Channel name")}
        </label>
        <input
          id="project-name"
          className="mb-input"
          value={name}
          maxLength={80}
          placeholder={t("Body Science")}
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="mb-field">
        <label className="mb-label" htmlFor="project-about">
          {t("What is it about?")}
          <span>{t("Optional")}</span>
        </label>
        <input
          id="project-about"
          className="mb-input"
          value={about}
          maxLength={400}
          placeholder={t("Everyday questions about the body")}
          onChange={(e) => setAbout(e.target.value)}
        />
      </div>
      <div className="mb-field">
        <label className="mb-label" htmlFor="project-language">
          {t("Spoken language")}
        </label>
        <select
          id="project-language"
          className="mb-select"
          value={language}
          onChange={(e) => setLanguage(e.target.value as Language)}
        >
          <LanguageOptions />
        </select>
      </div>
      <AspectField value={aspect} onChange={setAspect} />
      <p className="mb-label">{t("Look, which you can change later")}</p>
      <LookPicker value={style} onChange={setStyle} />
      <FormFooter {...form} disabled={!name.trim()} label={t("Create project")} />
    </form>
  );
};

const NewEpisodeForm: React.FC<{
  defaultAspect: AspectRatio;
  onCreate: (episode: NewEpisode) => Promise<void>;
  onDone: () => void;
}> = ({ defaultAspect, onCreate, onDone }) => {
  const [title, setTitle] = useState("");
  const [topic, setTopic] = useState("");
  const [duration, setDuration] = useState(60);
  const [aspect, setAspect] = useState<AspectRatio>(defaultAspect);
  const [aspectChosen, setAspectChosen] = useState(false);
  const long = duration >= LONG_EPISODE_SEC;
  const form = useSubmit(
    () =>
      onCreate({
        title: title.trim(),
        topic_brief: topic.trim(),
        target_duration_sec: duration,
        aspect_ratio: aspect,
      }),
    onDone
  );
  return (
    <form onSubmit={form.onSubmit}>
      <div className="mb-field">
        <label className="mb-label" htmlFor="episode-title">
          {t("Title")}
        </label>
        <input
          id="episode-title"
          className="mb-input"
          value={title}
          maxLength={160}
          placeholder={t("Why muscles ache two days later")}
          autoFocus
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="mb-field">
        <label className="mb-label" htmlFor="episode-topic">
          {t("What should it explain?")}
        </label>
        <textarea
          id="episode-topic"
          className="mb-textarea"
          value={topic}
          placeholder={t("The question, who is watching, and anything that must be covered")}
          onChange={(e) => setTopic(e.target.value)}
        />
      </div>
      <div className="mb-field">
        <label className="mb-label" htmlFor="episode-duration">
          {t("Target length")}
        </label>
        <LengthField
          id="episode-duration"
          value={duration}
          onChange={(seconds) => {
            setDuration(seconds);
            // Long videos are watched on a wide screen, unless somebody decides otherwise.
            if (!aspectChosen) setAspect(seconds >= LONG_EPISODE_SEC ? "16:9" : defaultAspect);
          }}
        />
        {long ? (
          <p className="mt-2 text-sm text-ink-secondary">
            {t("Written in chapters, which viewers can jump to on YouTube.")}
          </p>
        ) : null}
      </div>
      <AspectField
        value={aspect}
        onChange={(next) => {
          setAspect(next);
          setAspectChosen(true);
        }}
      />
      <FormFooter {...form} disabled={!title.trim() || !topic.trim()} label={t("Create episode")} />
    </form>
  );
};

export const NewProjectDialog: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (project: NewProject) => Promise<void>;
}> = ({ open, onOpenChange, onCreate }) => (
  <Modal
    open={open}
    onOpenChange={onOpenChange}
    title={t("New project")}
    description={t(
      "One project per channel. It keeps the look, the host and the voice the same in every episode."
    )}
  >
    <NewProjectForm onCreate={onCreate} onDone={() => onOpenChange(false)} />
  </Modal>
);

export const NewEpisodeDialog: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultAspect: AspectRatio;
  onCreate: (episode: NewEpisode) => Promise<void>;
  onFindTopic: () => void;
}> = ({ open, onOpenChange, defaultAspect, onCreate, onFindTopic }) => (
  <Modal open={open} onOpenChange={onOpenChange} title={t("New episode")}>
    <p className="-mt-3 mb-5 flex flex-wrap items-center gap-x-3 text-[15px] text-ink-secondary">
      {t("No topic yet?")}
      <button type="button" className="mb-text-btn" onClick={onFindTopic}>
        {t("Find one that fits this channel")}
      </button>
    </p>
    <NewEpisodeForm
      defaultAspect={defaultAspect}
      onCreate={onCreate}
      onDone={() => onOpenChange(false)}
    />
  </Modal>
);
