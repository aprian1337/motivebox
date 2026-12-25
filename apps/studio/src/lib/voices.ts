import { t } from "./i18n.js";

/** The voice on our own server. */
export const BUILT_IN_PROVIDER = "motivebox_voice";
export const DEFAULT_BUILT_IN_VOICE = "m1";

const five = [1, 2, 3, 4, 5];
export const BUILT_IN_VOICES = [
  ...five.map((n) => ({ id: `m${n}`, name: t("Man {n}", { n }) })),
  ...five.map((n) => ({ id: `f${n}`, name: t("Woman {n}", { n }) })),
];

/** Voices every ElevenLabs account can use. Any other voice works by its ID. */
export const ELEVENLABS_VOICES = "george sarah alice brian charlie jessica laura lily will".split(
  " "
);

const TEST_LINES: Record<string, string> = {
  id: "Halo! Hari ini kita bahas kenapa otot justru paling sakit di hari kedua.",
  en: t("Hello! Today we look at why muscles hurt most on the second day."),
};
export const testLine = (language: string) => TEST_LINES[language] ?? TEST_LINES.en;
