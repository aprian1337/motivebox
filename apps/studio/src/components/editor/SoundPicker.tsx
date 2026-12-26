import React, { useDeferredValue, useMemo, useState } from "react";
import { Pause, Play } from "@phosphor-icons/react";
import { librarySound, type LibrarySound } from "@motivebox/compositions";
import { Modal } from "@motivebox/ui";
import { t, tx } from "../../lib/i18n.js";
import { findSounds, nameOf, SOUND_GROUPS } from "../../lib/sounds.js";
import { useHearing } from "../../lib/useHearing.js";

/** Loud enough to judge a sound by, and below the voice as it will be. */
const JUDGED_AT_DB = -6;

/** Finds a sound in the library by its group or by a word, with each to hear before it is used. */
export const SoundPicker: React.FC<{
  /** The sound that is replaced. */
  value: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
}> = ({ value, onPick, onClose }) => {
  const [group, setGroup] = useState(librarySound(value ?? "")?.group ?? SOUND_GROUPS[0].id);
  const [typed, setTyped] = useState("");
  const words = useDeferredValue(typed.trim());
  const { heard, hear, stop } = useHearing();
  const found = useMemo(
    () => findSounds(words).filter((sound) => words !== "" || sound.group === group),
    [words, group]
  );

  const row = (sound: LibrarySound) => {
    const name = nameOf(sound);
    const playing = heard === sound.id;
    return (
      <li key={sound.id} data-picked={sound.id === value}>
        <button
          type="button"
          className="mb-icon-btn"
          aria-label={
            playing ? t("Stop {title}", { title: name }) : t("Hear {title}", { title: name })
          }
          onClick={() =>
            playing ? stop() : hear({ sound: sound.id, level_db: JUDGED_AT_DB }, sound.id)
          }
        >
          {playing ? <Pause size={16} weight="fill" /> : <Play size={16} weight="fill" />}
        </button>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{name}</span>
          <span className="mb-mono block text-[13px] text-ink-secondary">
            {(sound.ms / 1000).toFixed(1)} s
          </span>
        </span>
        <button
          type="button"
          className="mb-btn"
          aria-label={t("Use {name}", { name })}
          onClick={() => onPick(sound.id)}
        >
          {sound.id === value ? t("In use") : t("Use")}
        </button>
      </li>
    );
  };

  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={t("Choose a sound")}>
      <input
        type="search"
        className="mb-input"
        aria-label={t("Search sounds")}
        placeholder={t("Rain, door, dog, coin")}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
      />
      {words === "" ? (
        <div className="mb-sound-groups" role="radiogroup" aria-label={t("Kind of sound")}>
          {SOUND_GROUPS.map(({ id, name }) => (
            <label key={id}>
              <input
                type="radio"
                name="sound-group"
                className="sr-only"
                checked={id === group}
                onChange={() => setGroup(id)}
              />
              {name}
            </label>
          ))}
        </div>
      ) : (
        <p role="status" className="mt-4 text-sm text-ink-secondary">
          {found.length === 0
            ? t("Nothing found. Try the thing itself, such as glass or water.")
            : tx("{count} sounds", { count: found.length })}
        </p>
      )}
      <ul className="mb-sound-list" key={words || group}>
        {found.map(row)}
      </ul>
    </Modal>
  );
};
