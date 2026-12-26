import { t } from "../i18n.js";
import { looksOf } from "./make.js";

const look = looksOf("drawn");

export const DRAWN = [
  look(
    "pencil-sketch",
    t("Pencil sketch"),
    "editorial_2d",
    ["#F4F1EA", "#A63D2F", "#4A5A6A", "#2B2A29"],
    ["caveat", "geist"],
    "plain",
    "paper",
    "Graphite on drawing paper. Light construction circles and axes stay visible under two or three searching outlines. Shade is slanted strokes that get closer together, never a flat fill. Smudges in the darkest places. One red pencil for what matters. Things appear as strokes that are drawn, rough shape first, details last."
  ),
  look(
    "ballpoint-notes",
    t("Ballpoint notes"),
    "editorial_2d",
    ["#FBFAF3", "#1F3FA8", "#D23B3B", "#1B2A5C"],
    ["caveat", "nunito"],
    "stripes",
    "paper",
    "Doodles in a school notebook: ruled lines and a red margin, blue ballpoint of one thin width, shapes filled by scribbling back and forth. Stars, arrows and boxes in the margin. A wrong word is crossed out and written again. Everything is written or scribbled in real time, a little crooked."
  ),
  look(
    "stipple",
    t("Ink dots"),
    "editorial_2d",
    ["#F7F5EF", "#C2542D", "#2E6E73", "#161514"],
    ["cormorant", "inter"],
    "plain",
    "none",
    "Built from thousands of tiny pen dots and no outlines at all. Dots crowd together in the shade and thin out to bare paper in the light, so volume comes from density alone. One small area in a second ink. Dots drift in and settle until the form is there, and scatter when it leaves."
  ),
  look(
    "crosshatch",
    t("Crosshatched ink"),
    "editorial_2d",
    ["#EFE9DC", "#9C2A1F", "#31566B", "#1A1613"],
    ["playfair", "inter"],
    "plain",
    "paper",
    "Dip pen and black ink: firm outlines that swell and thin, shade in layers of crossed parallel lines, one direction for light tones, three for the dark. Sky and water are long horizontal strokes. White paper is the light. Hatching fills in layer by layer, the camera moves slowly over the plate."
  ),
  look(
    "charcoal",
    t("Charcoal"),
    "cinematic_illustration",
    ["#DAD5CC", "#A33A24", "#6B645B", "#1C1A19"],
    ["cormorant", "inter"],
    "plain",
    "grain",
    "Broad soft charcoal on grey paper: heavy black masses with ragged edges, smeared by hand into fog, light lifted out with an eraser in clean strokes. No thin outlines, no small detail. Forms are wiped away and drawn again, so a ghost of the last picture stays behind the next."
  ),
  look(
    "crayon",
    t("Wax crayon"),
    "paper_cutout",
    ["#FFFBEF", "#D9362B", "#2468C8", "#2B2440"],
    ["marker", "nunito"],
    "plain",
    "paper",
    "A child's drawing in wax crayon: wobbly thick lines, coloring that goes over the edge and leaves white gaps, a sun in the corner, houses and people with simple faces, sizes by importance and not by perspective. Colors straight from the box. Drawings boil slightly, three redraws a second."
  ),
  look(
    "highlighter",
    t("Marked-up page"),
    "clean_motion_graphics",
    ["#FFFFFF", "#E0245E", "#FFE94A", "#16181D"],
    ["fraunces", "inter"],
    "plain",
    "none",
    "A printed page that is being studied: calm black type and plain figures, and on top of it fluorescent marker strokes, circles, brackets and short notes in the margin. Marker ink multiplies over the print and overlaps itself darker. The camera travels to the line that counts, then the marker sweeps over it."
  ),
  look(
    "one-line",
    t("One line"),
    "clean_motion_graphics",
    ["#F6EFE7", "#D8572A", "#2F6F6B", "#1D1B1A"],
    ["cormorant", "dm"],
    "plain",
    "none",
    "Everything is one unbroken line of even width that never lifts: it loops, crosses itself and becomes a face, a hand, a city. Lots of empty space and one loose spot of flat color that does not fit the line exactly. The line runs from one picture straight into the next. Nothing fades, it is drawn or pulled away."
  ),
  look(
    "storybook-ink",
    t("Storybook"),
    "paper_cutout",
    ["#FBF3E2", "#C4572B", "#4C7A5B", "#33261D"],
    ["fraunces", "nunito"],
    "hills",
    "paper",
    "An old children's book: small animals in clothes, scratchy brown pen lines, transparent washes that stay inside the lines only roughly, tiny things to discover in the grass. Pictures fade out into white paper instead of having a frame. Gentle movement: a scarf, a tail, a leaf, steam from a cup."
  ),
  look(
    "whiteboard",
    t("Whiteboard"),
    "clean_motion_graphics",
    ["#FAFBFC", "#D92B2B", "#1769D2", "#15181E"],
    ["marker", "nunito"],
    "plain",
    "none",
    "Dry-erase markers on a glossy white board: black for the drawing, red and blue for what matters, quick capitals, boxes, arrows and simple figures with real proportions. Strokes are slightly streaky. An idea builds up in reading order, then half of it is wiped away with a smear and the next is drawn in the gap."
  ),
  look(
    "storyboard",
    t("Storyboard"),
    "editorial_2d",
    ["#E9E6DF", "#E4572E", "#3B4A54", "#17191B"],
    ["oswald", "inter"],
    "plain",
    "paper",
    "A film planned on paper: rough frames of grey marker in three tones, loose black pen lines on top, big orange arrows for how the camera and people move. Frame numbers and short notes under each picture. Frames slide over the table, and the one that is told about grows until it fills the screen and starts to move."
  ),
  look(
    "manga",
    t("Manga page"),
    "editorial_2d",
    ["#FFFFFF", "#D3121F", "#5C6068", "#0B0B0D"],
    ["comic", "inter"],
    "rays",
    "halftone",
    "Black ink on white with grey dot tones: slanted panels with thick gutters, speed lines that run to one point, very large close-ups of eyes and hands, solid black for drama. Red is kept for one thing in a scene. Impacts freeze for a moment in negative, then the panels slide on diagonally."
  ),
  look(
    "graffiti",
    t("Spray wall"),
    "editorial_2d",
    ["#2A2B31", "#FF5A1F", "#27E0C0", "#FFFFFF"],
    ["marker", "archivo"],
    "checks",
    "dust",
    "Spray paint on a concrete or brick wall: fat letters with an outline, a highlight and a hard block shadow, soft overspray round every edge, drips that run down, older layers showing through. Caps rattle and strokes come in one fast sweep. Loud colors on grey, thick over thin."
  ),
];
