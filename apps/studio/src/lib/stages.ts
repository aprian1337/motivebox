import { t } from "./i18n.js";

/** What each background job is called while it runs. */
export const STAGE_LABELS: Record<string, { running: string }> = {
  research: { running: t("Finding sources") },
  topic_ideas: { running: t("Finding topics") },
  script: { running: t("Writing script") },
  voice: { running: t("Recording narration") },
  scene_voice: { running: t("Recording one scene") },
  transcribe: { running: t("Listening to your recording") },
  scene_plan: { running: t("Planning scenes") },
  translate: { running: t("Translating") },
  scene_regen: { running: t("Drawing scene") },
  custom_scene: { running: t("Drawing a new scene") },
  film: { running: t("Filming, drawing and editing") },
  soundtrack: { running: t("Choosing the sounds") },
  youtube_upload: { running: t("Uploading to YouTube") },
  scene_clip: { running: t("Making video clip") },
  scene_footage: { running: t("Fetching footage") },
  footage: { running: t("Finding footage") },
  own_clip: { running: t("Preparing your clip") },
  publish_kit: { running: t("Writing titles and description") },
  thumbnail: { running: t("Making thumbnail") },
  short_moments: { running: t("Finding moments for Shorts") },
  short: { running: t("Laying out the Short") },
  render: { running: t("Exporting video") },
};
