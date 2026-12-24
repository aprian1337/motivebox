/** What each background job is called while it runs. */
export const STAGE_LABELS: Record<string, { running: string }> = {
  research: { running: "Finding sources" },
  script: { running: "Writing script" },
  voice: { running: "Recording narration" },
  scene_plan: { running: "Planning scenes" },
  scene_regen: { running: "Drawing scene" },
  render: { running: "Exporting video" },
};
