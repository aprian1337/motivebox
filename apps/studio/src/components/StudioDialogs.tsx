import React, { useState } from "react";
import type { NewEpisode, NewProject } from "../lib/useStudio.js";
import { LOOKS } from "../lib/looks.js";
import { LookPicker } from "./LookPicker.js";
import { Modal } from "./Modal.js";

type AspectRatio = "9:16" | "16:9";

const ASPECTS: Array<{ value: AspectRatio; label: string }> = [
  { value: "9:16", label: "Vertical 9:16" },
  { value: "16:9", label: "Wide 16:9" },
];

const DURATIONS = [30, 45, 60, 90];

export const AspectField: React.FC<{
  value: AspectRatio;
  onChange: (value: AspectRatio) => void;
}> = ({ value, onChange }) => (
  <fieldset className="mb-field">
    <legend className="mb-label">Format</legend>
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

/** Runs `submit`, closes on success, and keeps the form open with the reason when it fails. */
function useSubmit(submit: () => Promise<void>, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await submit();
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, onSubmit };
}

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
      {busy ? "Creating..." : label}
    </button>
  </div>
);

const NewProjectForm: React.FC<{
  onCreate: (project: NewProject) => Promise<void>;
  onDone: () => void;
}> = ({ onCreate, onDone }) => {
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("id");
  const [aspect, setAspect] = useState<AspectRatio>("9:16");
  const [style, setStyle] = useState(LOOKS[1].tokens);
  const form = useSubmit(
    () => onCreate({ name: name.trim(), language, default_aspect_ratio: aspect, style }),
    onDone
  );
  return (
    <form onSubmit={form.onSubmit}>
      <div className="mb-field">
        <label className="mb-label" htmlFor="project-name">
          Channel name
        </label>
        <input
          id="project-name"
          className="mb-input"
          value={name}
          maxLength={80}
          placeholder="Body Science"
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="mb-field">
        <label className="mb-label" htmlFor="project-language">
          Spoken language
        </label>
        <select
          id="project-language"
          className="mb-select"
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
        >
          <option value="id">Indonesian</option>
          <option value="en">English</option>
        </select>
      </div>
      <AspectField value={aspect} onChange={setAspect} />
      <p className="mb-label">Look, which you can change later</p>
      <LookPicker value={style} onChange={setStyle} />
      <FormFooter {...form} disabled={!name.trim()} label="Create project" />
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
          Title
        </label>
        <input
          id="episode-title"
          className="mb-input"
          value={title}
          maxLength={160}
          placeholder="Why muscles ache two days later"
          autoFocus
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="mb-field">
        <label className="mb-label" htmlFor="episode-topic">
          What should it explain?
        </label>
        <textarea
          id="episode-topic"
          className="mb-textarea"
          value={topic}
          placeholder="The question, who is watching, and anything that must be covered"
          onChange={(e) => setTopic(e.target.value)}
        />
      </div>
      <div className="mb-field">
        <label className="mb-label" htmlFor="episode-duration">
          Target length
        </label>
        <select
          id="episode-duration"
          className="mb-select"
          value={duration}
          onChange={(e) => setDuration(Number(e.target.value))}
        >
          {DURATIONS.map((sec) => (
            <option key={sec} value={sec}>
              {sec} seconds
            </option>
          ))}
        </select>
      </div>
      <AspectField value={aspect} onChange={setAspect} />
      <FormFooter {...form} disabled={!title.trim() || !topic.trim()} label="Create episode" />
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
    title="New project"
    description="One project per channel. It keeps the look, the host and the voice the same in every episode."
  >
    <NewProjectForm onCreate={onCreate} onDone={() => onOpenChange(false)} />
  </Modal>
);

export const NewEpisodeDialog: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultAspect: AspectRatio;
  onCreate: (episode: NewEpisode) => Promise<void>;
}> = ({ open, onOpenChange, defaultAspect, onCreate }) => (
  <Modal open={open} onOpenChange={onOpenChange} title="New episode">
    <NewEpisodeForm
      defaultAspect={defaultAspect}
      onCreate={onCreate}
      onDone={() => onOpenChange(false)}
    />
  </Modal>
);
