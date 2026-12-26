export {
  AUDIO_TAGS,
  MotiveboxComposition,
  type MotiveboxCompositionProps,
} from "./MotiveboxComposition.js";
export {
  ThumbnailComposition,
  type ThumbnailDesign,
  type ThumbnailProps,
} from "./ThumbnailComposition.js";
export { CaptionOverlay, type CaptionOverlayProps } from "./CaptionOverlay.js";
export { MotionCanvas, resolveMotionColor, type MotionCanvasProps } from "./MotionCanvas.js";
export {
  CharacterExplain,
  HookTitleCard,
  IllustratedPan,
  KineticStatCallout,
  MotionCanvasScene,
  OutroCta,
  SceneTemplateRenderer,
  SplitCompare,
  type TemplateSceneProps,
} from "./templates/index.js";
export { FONT_PAIRINGS, type FontPairing } from "./fontPairings.js";
export { fitFontSize, resolveStage, templateUsesArt } from "./layout.js";
export {
  bgmDuckDbToPreviewVolume,
  calculateDurationInFrames,
  calculateWcagContrast,
  formatAnimatedStat,
  getReadableInk,
  isCaptionsHiddenAtMs,
  isOnFootage,
  mixHex,
  msToFrames,
  msToStartFrame,
  parseStatValue,
  resolveActiveCaptionWindow,
  resolveCameraTransform,
  entersByItself,
  playedScenes,
  shotsOf,
  shotStart,
  splitComparisonPair,
  transitionFrames,
  type ActiveCaptionWindow,
  type ParsedStatValue,
} from "./motion.js";
export {
  hasFootage,
  MUSIC_RETURNS_MS,
  MUSIC_STOPS_MS,
  silencesOf,
  librarySound,
  SOUND_LEVEL_DB,
  soundCue,
  soundCues,
  type LibrarySound,
  type SoundCue,
} from "./sounds.js";
export { SOUND_LIBRARY } from "./soundLibrary.js";
export { makeSound, SOUND_LOUDNESS_DB, VOICE_LOUDNESS_DB, wavOf } from "./madeSound.js";
export { letPitchMove, SoundPlayer } from "./SoundPlayer.js";
export { BackdropPicture, backdropOf } from "./templates/Backdrop.js";
export { FOOTAGE_LOOKS } from "./footageLook.js";
export { momentLook, momentMs, wordsOfScene, type MomentEffect } from "./moments.js";
export { factsOf } from "./custom/facts.js";
export { inspectCustomScene, momentOfText } from "./custom/inspect.js";
export { isOpenScene, toolsOf } from "./custom/open/isOpen.js";
export { paintedShapes } from "./custom/CustomSceneLayer.js";
export { SCENE_GALLERY, type GalleryScene } from "./custom/gallery/index.js";
