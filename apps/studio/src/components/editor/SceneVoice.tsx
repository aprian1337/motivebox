import React, { useRef, useState } from "react";
import { Microphone, Stop, UploadSimple } from "@phosphor-icons/react";
import type { Cast, Price } from "../../lib/api.js";
import { useMicrophone } from "../../lib/microphone.js";
import { t } from "../../lib/i18n.js";
import { saidIn } from "../../lib/story.js";
import { DialogueLines } from "../story/DialogueLines.js";
import { Cost } from "../billing/Cost.js";

export interface SceneVoiceProps {
  /** What is said now. In a story every turn has its name in front. */
  text: string;
  /** Everybody in the story, when this is one. */
  cast: Cast | null;
  price?: Price;
  /** For a recording of one's own. */
  minutePrice?: Price;
  working: boolean;
  problem: string | null;
  onSay: (text: string) => Promise<unknown>;
  onUpload: (recording: Blob) => Promise<unknown>;
}

/** Records the words of one scene again: with the project's voice, a microphone or a file. */
export const SceneVoice: React.FC<SceneVoiceProps> = (props) => {
  const { working, problem } = props;
  const [open, setOpen] = useState(false);
  if (working) {
    return (
      <p role="status" className="mt-2 text-sm text-ink-secondary">
        {t("Recording this scene. You can keep working.")}
      </p>
    );
  }
  return open ? (
    <Recorder {...props} onClose={() => setOpen(false)} />
  ) : (
    <>
      <button type="button" className="mb-text-btn mt-1" onClick={() => setOpen(true)}>
        {t("Say this again")}
      </button>
      {problem ? (
        <p role="alert" className="mt-1 text-sm text-err">
          {problem}
        </p>
      ) : null}
    </>
  );
};

const Recorder: React.FC<SceneVoiceProps & { onClose: () => void }> = ({
  text,
  cast,
  price,
  minutePrice,
  onSay,
  onUpload,
  onClose,
}) => {
  const [draft, setDraft] = useState(text);
  const [sending, setSending] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const mic = useMicrophone();
  const send = (task: Promise<unknown>) => {
    setSending(true);
    void task.finally(() => {
      setSending(false);
      onClose();
    });
  };

  if (mic.seconds !== null) {
    return (
      <div className="mt-2">
        <p className="text-[15px] leading-relaxed whitespace-pre-line">
          {cast ? saidIn(draft) : draft}
        </p>
        <button type="button" className="mb-btn mt-3 w-full !bg-canvas" onClick={mic.stop}>
          <Stop size={16} weight="fill" className="text-err" aria-hidden="true" />
          {t("Stop")}
          <span className="mb-mono" aria-hidden="true">
            {`${Math.floor(mic.seconds / 60)}:${String(mic.seconds % 60).padStart(2, "0")}`}
          </span>
        </button>
      </div>
    );
  }

  if (mic.take) {
    const { take } = mic;
    return (
      <div className="mt-2">
        <audio controls src={take.url} aria-label={t("Your recording")} className="w-full" />
        <button
          type="button"
          className="mb-btn mt-2 w-full !bg-canvas"
          disabled={sending}
          onClick={() => send(onUpload(take.file))}
        >
          {sending ? t("Uploading...") : t("Use this recording")}
          {sending ? null : <Cost price={minutePrice} />}
        </button>
        <div className="mt-1 flex gap-5">
          <button type="button" className="mb-text-btn" onClick={() => void mic.start()}>
            {t("Record again")}
          </button>
          <button type="button" className="mb-text-btn" onClick={mic.forget}>
            {t("Go back")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2">
      {cast ? (
        <DialogueLines
          text={draft}
          cast={cast}
          label={t("What is said in this scene")}
          onChange={setDraft}
        />
      ) : (
        <textarea
          aria-label={t("What is said in this scene")}
          className="mb-textarea !bg-canvas"
          maxLength={1500}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      )}
      <button
        type="button"
        className="mb-btn mt-2 w-full !bg-canvas"
        disabled={sending || !saidIn(draft).trim()}
        onClick={() => send(onSay(draft))}
      >
        {cast ? t("Record with their voices") : t("Record with the project's voice")}
        <Cost price={price} />
      </button>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          className="mb-btn !bg-canvas !px-3"
          disabled={sending}
          onClick={() => void mic.start()}
        >
          <Microphone size={16} aria-hidden="true" />
          {t("Microphone")}
        </button>
        <button
          type="button"
          className="mb-btn !bg-canvas !px-3"
          disabled={sending}
          onClick={() => file.current?.click()}
        >
          <UploadSimple size={16} aria-hidden="true" />
          {t("Upload")}
        </button>
      </div>
      <input
        ref={file}
        type="file"
        hidden
        accept=".mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/wav"
        aria-label={t("Your recording")}
        onChange={(e) => {
          const [picked] = e.target.files ?? [];
          e.target.value = "";
          if (picked) send(onUpload(picked));
        }}
      />
      {mic.error ? (
        <p role="alert" className="mt-2 text-sm text-err">
          {mic.error}
        </p>
      ) : (
        <p className="mt-2 text-sm text-ink-secondary">
          {t("Only this scene changes. The scenes after it move with it.")}
        </p>
      )}
      <button type="button" className="mb-text-btn mt-1" onClick={onClose}>
        {t("Cancel")}
      </button>
    </div>
  );
};
