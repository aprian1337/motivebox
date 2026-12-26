import { t } from "./i18n.js";

/** The voice on our own server. */
export const BUILT_IN_PROVIDER = "motivebox_voice";
export const DEFAULT_BUILT_IN_VOICE = "m1";

const five = [1, 2, 3, 4, 5];
export const BUILT_IN_VOICES = [
  ...five.map((n) => ({ id: `m${n}`, name: t("Man {n}", { n }) })),
  ...five.map((n) => ({ id: `f${n}`, name: t("Woman {n}", { n }) })),
];

const SOUNDS: Record<string, string> = {
  m1: t("Light and lively, goes up and down a lot"),
  m2: t("Very deep and even"),
  m3: t("Medium height, quick and clear"),
  m4: t("Medium height, soft and dark"),
  m5: t("Very deep, slow and warm"),
  f1: t("Medium height, calm, good at telling"),
  f2: t("High and lively, young"),
  f3: t("Low, slow and grown up"),
  f4: t("High, quick and bright"),
  f5: t("Low, warm and expressive"),
};
/** What a voice is like, for whoever casts a story. */
export const soundOf = (voice: string) => SOUNDS[voice] ?? "";

/** Voices every ElevenLabs account can use. Any other voice works by its ID. */
export const ELEVENLABS_VOICES = "george sarah alice brian charlie jessica laura lily will".split(
  " "
);

const TEST_LINES: Record<string, string> = {
  id: "Halo! Hari ini kita bahas kenapa otot justru paling sakit di hari kedua.",
  en: t("Hello! Today we look at why muscles hurt most on the second day."),
};
export const testLine = (language: string) => TEST_LINES[language] ?? TEST_LINES.en;
