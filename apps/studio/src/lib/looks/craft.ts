import { t } from "../i18n.js";
import { looksOf } from "./make.js";

const look = looksOf("craft");

export const CRAFT = [
  look(
    "origami",
    t("Origami"),
    "paper_cutout",
    ["#E9EEF2", "#D8432F", "#2C6E9B", "#1D2A35"],
    ["dm", "inter"],
    "plain",
    "paper",
    "Folded paper: every body is made of flat facets with sharp creases, each facet a slightly lighter or darker shade of one sheet, a fine pattern on some sides, a soft shadow on the table. No curves, no drawn faces. Things come to be by folding: a sheet creases, flips and opens into the animal."
  ),
  look(
    "embroidery",
    t("Embroidery"),
    "paper_cutout",
    ["#F3E9D8", "#C0344A", "#2F7A5E", "#33272A"],
    ["fraunces", "nunito"],
    "plain",
    "paper",
    "Stitched on linen: shapes filled with parallel satin stitches that shine where the thread turns, outlines in small backstitches, French knots for dots, the weave of the cloth visible, a wooden hoop around it. Flowers, birds and letters. The thread runs in stitch by stitch and pulls tight."
  ),
  look(
    "knitted",
    t("Knitted"),
    "paper_cutout",
    ["#B3282D", "#FFFFFF", "#F3C64B", "#FFF7EE"],
    ["baloo", "nunito"],
    "plain",
    "none",
    "A knitted jumper: the whole picture is rows of small V-shaped stitches and every stitch has one color, so forms are stepped and simple, with bands of zigzags, snowflakes and hearts. Soft wool light. Pictures are knitted row by row from below, and unravel by one pulled thread."
  ),
  look(
    "felt",
    t("Felt and thread"),
    "paper_cutout",
    ["#BFD8D2", "#D2552F", "#3C5A8A", "#26313A"],
    ["baloo", "nunito"],
    "hills",
    "grain",
    "Thick felt cut with scissors: round simple pieces with slightly fuzzy edges, a dashed running stitch just inside every edge, button eyes, a visible thickness and a soft shadow. Muted wool colors. Moves like stop motion, twelve small steps a second, pieces are laid down and patted flat."
  ),
  look(
    "quilt",
    t("Patchwork"),
    "paper_cutout",
    ["#F0E4D0", "#B23A48", "#2E5E7E", "#2D2430"],
    ["fraunces", "nunito"],
    "checks",
    "paper",
    "A patchwork quilt: triangles, squares and strips of printed cotton with dots, checks and small flowers, sewn into pictures, with quilting lines of stitches over everything that make it puffy. Pieces have seams, never outlines. Blocks turn and swap places until they form the next picture."
  ),
  look(
    "stained-glass",
    t("Stained glass"),
    "cinematic_illustration",
    ["#14121F", "#F2A81D", "#2E8BE0", "#FBF1DC"],
    ["blackletter", "manrope"],
    "plain",
    "vignette",
    "A church window with sun behind it: pieces of deep glowing glass, each one slightly uneven in color, held by thick black lead lines that divide everything, figures too. Rays of colored light fall into dark dusty air. Pieces light up one after the other, the sun wanders over the glass."
  ),
  look(
    "mosaic",
    t("Mosaic"),
    "paper_cutout",
    ["#E8DCC3", "#B7472A", "#1E6F86", "#2A2420"],
    ["cinzel", "inter"],
    "plain",
    "paper",
    "Small square stones set in mortar: rows of stones follow the outline of the figure like echoes, gaps show everywhere, each stone has its own shade, a few are gold and catch the light. Fish, faces, waves, borders of braids. Stones drop into place along the rows, a glint runs over the wall."
  ),
  look(
    "wood-inlay",
    t("Wood inlay"),
    "paper_cutout",
    ["#E5C79C", "#8A3B1E", "#4B5D3A", "#2C1A10"],
    ["playfair", "geist"],
    "plain",
    "none",
    "Pictures inlaid from thin sheets of wood: every area is another timber, from pale maple to nearly black walnut, with its own direction of grain, fitted without gaps. No color that wood does not have, except a little green stain. Satin shine that moves with the camera. Pieces slide in flush like a puzzle."
  ),
  look(
    "toy-bricks",
    t("Toy bricks"),
    "paper_cutout",
    ["#8FD0F5", "#D91F26", "#F6C915", "#152238"],
    ["baloo", "nunito"],
    "plain",
    "none",
    "A world of plastic building bricks: rectangular blocks with round studs on top, bright solid colors, a small shine on each, stairs instead of curves, everything on a grid. Things are built brick by brick with a click from above, and fall apart into bricks when they are over."
  ),
  look(
    "paper-theatre",
    t("Paper theatre"),
    "paper_cutout",
    ["#2C1838", "#F2B04C", "#E46A6E", "#FFF2DE"],
    ["fraunces", "nunito"],
    "plain",
    "vignette",
    "A box with many layers of cut paper, lit from behind: dark frames of branches, curtains or rocks in front, paler and paler silhouettes toward a glowing middle, a soft shadow between layers. Deep, still and secret. The camera glides in through the layers, figures on sticks move sideways."
  ),
  look(
    "string-art",
    t("String art"),
    "clean_motion_graphics",
    ["#1E2430", "#F26B4E", "#53C7D9", "#F3F1EA"],
    ["space", "inter"],
    "plain",
    "none",
    "Nails in a dark board and thread stretched between them: every form is made of many straight fine threads that together make curves and nets, brighter where they cross. Small nail heads with a glint. A thread runs from nail to nail, quick and in order, until the picture appears."
  ),
  look(
    "beadwork",
    t("Beadwork"),
    "paper_cutout",
    ["#1B1A24", "#FF6A3D", "#3FD0C9", "#FFF5E4"],
    ["syne", "nunito"],
    "plain",
    "none",
    "Glass beads sewn close together in rows: every bead a tiny shiny ring with a light spot, strong colors, geometric patterns, animals and masks in clear zones. Rows shift like bricks. Beads roll in along a thread and click together, light sparkles over them when the piece turns."
  ),
  look(
    "cardboard",
    t("Cardboard"),
    "paper_cutout",
    ["#D9B48A", "#C73E2C", "#28607A", "#2E1E12"],
    ["marker", "nunito"],
    "plain",
    "paper",
    "Built from old boxes: brown corrugated card with its wavy edge showing, tape, creases, torn spots, faces and dials drawn on with a black marker, cogs and levers held by split pins. Homemade machines that really move. Parts hinge, slide and wobble on sticks, and tape gets slapped on."
  ),
  look(
    "balloon",
    t("Balloons"),
    "paper_cutout",
    ["#FFE3EC", "#E3265F", "#3F6FE8", "#36182B"],
    ["baloo", "nunito"],
    "blobs",
    "none",
    "Everything is an inflated balloon: tight glossy skins with a bright window reflection and a darker rim, pinched knots and twists, animals made of sausages, letters of foil with wrinkles at the seams. Bright and weightless. Things inflate with a squeak, bob on strings, squash when they touch and pop to leave."
  ),
  look(
    "cookie-icing",
    t("Iced cookies"),
    "paper_cutout",
    ["#F9E7D2", "#C2314F", "#3B7F6D", "#4A2A1A"],
    ["baloo", "nunito"],
    "plain",
    "none",
    "Baked cookies with sugar icing: brown edges, smooth glossy icing with a raised border, piped lines and dots, sprinkles and crumbs on baking paper. Cute, thick and edible. Icing flows out to the border and settles, sprinkles rain down, and a bite is taken for what gets lost."
  ),
];
