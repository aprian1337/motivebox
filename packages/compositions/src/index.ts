export {
  MotiveboxComposition,
  type MotiveboxCompositionProps,
} from "./MotiveboxComposition.js";
export { CaptionOverlay, type CaptionOverlayProps } from "./CaptionOverlay.js";
export {
  CharacterExplain,
  HookTitleCard,
  IllustratedPan,
  KineticStatCallout,
  OutroCta,
  SceneTemplateRenderer,
  SplitCompare,
  type TemplateSceneProps,
} from "./templates/index.js";
export {
  bgmDuckDbToPreviewVolume,
  calculateDurationInFrames,
  calculateWcagContrast,
  formatAnimatedStat,
  getReadableInk,
  isCaptionsHiddenAtMs,
  msToFrames,
  msToStartFrame,
  parseStatValue,
  resolveActiveCaptionWindow,
  resolveCameraTransform,
  splitComparisonPair,
  type ActiveCaptionWindow,
  type ParsedStatValue,
} from "./motion.js";
