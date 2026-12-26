import { librarySound, SOUND_LIBRARY, type LibrarySound } from "@motivebox/compositions";
import { language, t } from "./i18n.js";

/** The groups of the sound library, in the order in which they are offered. */
export const SOUND_GROUPS: Array<{ id: string; name: string }> = [
  { id: "movement", name: t("Movement") },
  { id: "hits", name: t("Hits") },
  { id: "pops", name: t("Something appears") },
  { id: "good", name: t("Good moments") },
  { id: "tension", name: t("Tension") },
  { id: "nature", name: t("Nature and weather") },
  { id: "animals", name: t("Animals") },
  { id: "people", name: t("People") },
  { id: "house", name: t("Home and tools") },
  { id: "vehicles", name: t("Vehicles and machines") },
  { id: "digital", name: t("Screens and data") },
  { id: "game", name: t("Games and magic") },
];

export function nameOf(sound: LibrarySound): string {
  const name = language() === "id" ? sound.name_id : sound.name;
  return sound.take ? `${name} ${sound.take}` : name;
}

/** AI names the sounds that it computes itself, in the way of the library. */
export function soundName(id: string): string {
  const known = librarySound(id);
  return known ? nameOf(known) : id.charAt(0).toUpperCase() + id.slice(1).replaceAll("_", " ");
}

const WORDS = new Map(
  SOUND_LIBRARY.map((sound) => {
    const group = SOUND_GROUPS.find(({ id }) => id === sound.group)?.name ?? "";
    const text = [sound.name, sound.name_id, sound.take, sound.about, group, sound.id];
    return [sound.id, text.join(" ").toLowerCase()];
  })
);

/** The sounds in which every word that was typed comes up, in both languages. */
export function findSounds(typed: string): LibrarySound[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return SOUND_LIBRARY.filter(({ id }) => words.every((word) => WORDS.get(id)?.includes(word)));
}
