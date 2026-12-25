/** What each background job is called while it runs. */
export const STAGE_LABELS: Record<string, { running: string }> = {
  research: { running: "Finding sources" },
  topic_ideas: { running: "Finding topics" },
  script: { running: "Writing script" },
  voice: { running: "Recording narration" },
  transcribe: { running: "Listening to your recording" },
  scene_plan: { running: "Planning scenes" },
  translate: { running: "Translating" },
  scene_regen: { running: "Drawing scene" },
  custom_scene: { running: "Drawing a new scene" },
  youtube_upload: { running: "Uploading to YouTube" },
  scene_clip: { running: "Making video clip" },
  scene_footage: { running: "Fetching footage" },
  footage: { running: "Finding footage" },
  own_clip: { running: "Preparing your clip" },
  render: { running: "Exporting video" },
};
