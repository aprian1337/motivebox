import { t } from "../i18n.js";
import { looksOf } from "./make.js";

const look = looksOf("film");

export const FILM = [
  look(
    "film-noir",
    t("Film noir"),
    "cinematic_illustration",
    ["#101112", "#D9D4C7", "#A3221E", "#F1EEE6"],
    ["limelight", "inter"],
    "beams",
    "grain",
    "A crime film in black and white: hard light through blinds that stripes walls and faces, a hat, smoke, wet streets with one lamp, very long shadows, slanted camera. Half of each picture is pure black. Only one thing may be red. Slow turns, a match flares, a shadow enters before its owner."
  ),
  look(
    "silent-film",
    t("Silent film"),
    "editorial_2d",
    ["#221C17", "#E3CFA0", "#B08D57", "#F5EAD0"],
    ["limelight", "cormorant"],
    "plain",
    "dust",
    "A film of 1920 in sepia: painted sets with crooked houses and a paper moon, big gestures, round black mask that opens and closes on faces, text cards with an ornamental frame. Scratches, dust, flicker, slightly jerky motion. The circle closes on what matters, then a card says the one line."
  ),
  look(
    "dusk-silhouettes",
    t("Dusk silhouettes"),
    "cinematic_illustration",
    ["#F2935C", "#5B1E4B", "#FFE2A0", "#241030"],
    ["manrope", "geist"],
    "horizon",
    "none",
    "All figures are flat black shapes against a huge evening sky that runs from yellow to violet: trees, grass, animals, people, birds, with detail only at the outline. A large low sun and thin clouds. No light on the front of anything. Grass and hair move in the wind, birds cross, the sun sinks during the film."
  ),
  look(
    "pulp-space",
    t("Pulp space"),
    "cinematic_illustration",
    ["#0F1F3D", "#F0532D", "#F6C945", "#FFF3D6"],
    ["shrikhand", "manrope"],
    "stars",
    "halftone",
    "The covers of old space magazines: finned rockets with portholes, ringed planets very close, craters, domed cities, astronauts in round helmets, monsters behind a ridge. Saturated red, teal and yellow, airbrushed shade with visible print dots. Bold diagonals, rockets leave thick puffy trails."
  ),
  look(
    "northern-lights",
    t("Northern lights"),
    "cinematic_illustration",
    ["#071326", "#4DF0A8", "#A06CF5", "#EAF6FF"],
    ["cormorant", "geist"],
    "stars",
    "none",
    "A polar night: tall curtains of green and violet light that wave above snow and black firs, their glow mirrored in a still lake, countless stars, small warm windows far away. Cold air and silence. Curtains ripple slowly from side to side, things are told as shapes inside the light."
  ),
  look(
    "rainy-window",
    t("Rainy window"),
    "cinematic_illustration",
    ["#151B2B", "#FFB454", "#5FA8D3", "#EEF3FA"],
    ["instrument", "geist"],
    "plain",
    "none",
    "Seen through a wet window at night: the city outside is large soft circles of light, in front of it sharp drops that hold the picture upside down and run down in crooked paths. Things are drawn or wiped with a finger on the fogged glass. Quiet and close. Focus moves between the glass and the street."
  ),
  look(
    "lantern-light",
    t("Lantern light"),
    "cinematic_illustration",
    ["#1C0F08", "#FF9B2F", "#E85D2A", "#FFEBCB"],
    ["fraunces", "geist"],
    "plain",
    "vignette",
    "Only a flame gives light: a warm circle with deep brown dark around it, faces and hands lit from below or the side, gold on the edges of things, big soft shadows that dance on the wall. Old wood, books, tools, tents. The light flickers and is carried, and shows one thing after the other."
  ),
  look(
    "x-ray",
    t("X-ray"),
    "cinematic_illustration",
    ["#050B12", "#8FD6F2", "#FF7A59", "#E8F6FC"],
    ["ibm", "jetbrains"],
    "plain",
    "grain",
    "An X-ray on a light box: bodies and machines are see-through, dense parts glow pale blue and white, thin parts fade into black, overlaps add up brighter. No outlines, only soft density and crisp inner structures. A small letter and a scale at the edge. One part is marked in warm red. The scan passes over things and opens them."
  ),
  look(
    "cyanotype",
    t("Sun print"),
    "editorial_2d",
    ["#123C73", "#BFE0F2", "#F2D8A0", "#F4FAFF"],
    ["cormorant", "geist"],
    "plain",
    "paper",
    "Blue photograms made by the sun: white and pale blue shapes of real things laid on paper, plants, feathers, tools and lace, crisp where they touched it, blurred where they did not. Brushed uneven edges around the picture. Only blue and white. Shadows sharpen as the print develops from pale to deep blue."
  ),
  look(
    "double-exposure",
    t("Double exposure"),
    "cinematic_illustration",
    ["#EDEBE6", "#C0492F", "#3D6B73", "#1E2326"],
    ["cormorant", "geist"],
    "plain",
    "grain",
    "Two pictures in one: a large profile, hand or animal on empty pale ground, filled with another world, a forest, a city, a sea, that fades out toward its edge. Muted, airy, few colors. Both pictures mean something together. The inner world moves, birds leave the head, the outline stays still."
  ),
];
