import { shortDate } from "../components/PublishForm.js";
import type { EpisodeSummary } from "./api.js";
import { languageName } from "./languages.js";
import { t } from "./i18n.js";

export type EpisodeStatus = "making" | "exported" | "published";

export function statusOf(video: EpisodeSummary): EpisodeStatus {
  if (video.published_at) return "published";
  return video.current_stage === "exported" ? "exported" : "making";
}

export function progressOf(video: EpisodeSummary): string {
  if (video.published_at)
    return t("Published {publishedat}", {
      publishedat: shortDate(video.published_at),
    });
  if (video.current_stage === "exported") return t("Exported");
  if (video.is_draft) return t("Not made yet, only words");
  return video.cover_document ? t("Editing") : t("Writing");
}

/** Which language it is in, for an episode made from another one. */
export function noteOf(video: EpisodeSummary): string {
  const progress = progressOf(video);
  return video.translated_from && video.language
    ? t("In {language}. {progress}", {
        language: languageName(video.language),
        progress,
      })
    : progress;
}
