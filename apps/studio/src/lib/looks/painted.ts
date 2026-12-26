import { t } from "../i18n.js";
import { looksOf } from "./make.js";

const look = looksOf("painted");

export const PAINTED = [
  look(
    "ink-wash",
    t("Ink wash"),
    "cinematic_illustration",
    ["#F2EEE4", "#B8322A", "#6E7672", "#191A1A"],
    ["cormorant", "inter"],
    "plain",
    "paper",
    "Brush and ink on rice paper: few confident strokes that start wet and black and end dry and streaky, mountains as pale washes that dissolve into mist, most of the paper empty. One small red seal. Ink blooms into the wet paper, a stroke is made in one breath, then there is a pause."
  ),
  look(
    "oil-impasto",
    t("Thick oil"),
    "cinematic_illustration",
    ["#14264A", "#F4B32C", "#4FA3C7", "#FFF4DA"],
    ["fraunces", "geist"],
    "plain",
    "grain",
    "Oil paint laid on thickly: everything is made of short, visible, curved strokes that follow the form and swirl in the sky, ridges with a light and a dark side, unmixed blues next to yellows. No outlines, no smooth areas. The strokes keep flowing along their direction as if the paint were still wet."
  ),
  look(
    "pointillism",
    t("Dots of color"),
    "cinematic_illustration",
    ["#EADFC2", "#C9502E", "#2F6FA5", "#2A2C45"],
    ["playfair", "inter"],
    "plain",
    "none",
    "Painted only with small round dabs of pure color set side by side: blue and violet in the shade of a green tree, orange in sunlit grass, so that it mixes in the eye. Calm scenes by the water with clear silhouettes. Dabs shimmer gently and gather into the next scene like a slow swarm."
  ),
  look(
    "cubist",
    t("Many sides"),
    "editorial_2d",
    ["#D8CBB0", "#A5482B", "#3E5F6B", "#231D19"],
    ["syne", "geist"],
    "plain",
    "grain",
    "One thing seen from several sides at once: broken into angular overlapping planes, each shaded from dark to light at one edge, a profile inside a front view, table, guitar and window folded into one flat space. Ochre, grey, brown with little blue. Planes swing like doors and show another side."
  ),
  look(
    "gouache",
    t("Gouache"),
    "cinematic_illustration",
    ["#F7C9A3", "#C2412D", "#2C5E6E", "#2A2333"],
    ["bricolage", "geist"],
    "hills",
    "paper",
    "Matt opaque paint in flat, slightly chalky shapes: a landscape in warm and cool blocks, light painted over dark, dry-brush texture at the edges, a few precise small strokes for grass, windows and birds. No outlines. Big shadow shapes move slowly over the land, light changes with the hour."
  ),
  look(
    "fresco",
    t("Fresco"),
    "cinematic_illustration",
    ["#E6D3B3", "#A4432B", "#3E6480", "#33261F"],
    ["cinzel", "cormorant"],
    "arc",
    "dust",
    "A renaissance wall painting: earthy pigments sunk into plaster, arches and tiled floors in perfect perspective, robes with soft folds, calm gestures, halos of dull gold. Fine cracks run through it and some plaster has fallen off. Slow, solemn camera, fresh color spreads over the bare wall."
  ),
  look(
    "dreamscape",
    t("Dreamscape"),
    "cinematic_illustration",
    ["#F0C9A0", "#B5402F", "#2F6B8F", "#2B2140"],
    ["playfair", "geist"],
    "horizon",
    "none",
    "A surreal desert dream painted with cool precision: an empty plain with a far horizon, very long shadows, ordinary things in the wrong size or place, a door without a house, a cloud indoors, something soft that ought to be hard. Smooth gradients. Everything moves slowly and as if it were normal."
  ),
  look(
    "color-fields",
    t("Color fields"),
    "clean_motion_graphics",
    ["#5A1220", "#F07A2B", "#F2C14E", "#FFF0DD"],
    ["manrope", "geist"],
    "plain",
    "grain",
    "Two or three huge soft-edged blocks of glowing color, one above the other, nothing else but small type and one simple shape. The subject is told by color, size and distance alone: a block rises like heat, another sinks. Edges are blurred and breathe. Very slow and very large."
  ),
  look(
    "paint-splash",
    t("Paint splash"),
    "editorial_2d",
    ["#F5F2EA", "#E4312B", "#1746C2", "#111111"],
    ["marker", "geist"],
    "plain",
    "none",
    "Paint thrown and poured: long looping drips, splatters with hundreds of drops around them, layers of black, red, blue and yellow (#F7C51E) over raw canvas, and the subject appearing as a silhouette left free or filled by splashes. Paint lands with force on the hard words and keeps dripping after."
  ),
  look(
    "soft-pastel",
    t("Soft pastel"),
    "cinematic_illustration",
    ["#2F3550", "#F29C7A", "#8FC7C0", "#FFF3E8"],
    ["cormorant", "nunito"],
    "plain",
    "grain",
    "Powdery pastel sticks on dark tinted paper: soft side-strokes that let the paper shine through, dancers, cafes, fruit and evening light, colors rubbed into each other with a finger, brightest touches last. Edges are lost on the dark side. Color is laid on in broad powdery sweeps, dust falls."
  ),
  look(
    "illuminated",
    t("Illuminated book"),
    "editorial_2d",
    ["#F1E2BE", "#B0261E", "#1F4F93", "#2B1A10"],
    ["blackletter", "cormorant"],
    "plain",
    "paper",
    "A page made by monks: parchment, a huge painted initial with gold leaf, vines with strawberries, snails and odd little beasts in the margins, flat people with large hands and no perspective. Deep blue, red and real gold that glints. Vines grow along the border, creatures act out the sentence."
  ),
  look(
    "airbrush",
    t("Airbrush eighties"),
    "cinematic_illustration",
    ["#120E2E", "#FF5F8F", "#4FD8F2", "#FFF0F6"],
    ["shrikhand", "manrope"],
    "horizon",
    "grain",
    "Airbrushed covers of the eighties: perfectly smooth gradients, chrome with a horizon mirrored in it, lips, fruit, sports cars and palms with star-shaped glints, a hard mask edge on one side and fog on the other. Glossy and a bit too beautiful. Reflections slide over chrome, glints flare on the beat."
  ),
];
