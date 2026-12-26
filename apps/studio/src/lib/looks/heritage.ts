import { t } from "../i18n.js";
import { looksOf } from "./make.js";

const look = looksOf("heritage");

export const HERITAGE = [
  look(
    "batik",
    t("Batik"),
    "paper_cutout",
    ["#F0DFC0", "#7A3B18", "#1F3A5F", "#2A170D"],
    ["playfair", "geist"],
    "plain",
    "paper",
    "Javanese batik cloth: motifs in cream wax lines and dots on indigo and soga brown, diagonal bands, four-petal grids, wings, vines and clouds, every gap filled with fine dots, thin crackle where the wax broke. Subjects become motifs. Wax lines are drawn with the pen, then the dye floods in around them."
  ),
  look(
    "shadow-puppets",
    t("Wayang"),
    "cinematic_illustration",
    ["#E9A94B", "#4A160C", "#FFE9B8", "#1E0C06"],
    ["cinzel", "geist"],
    "plain",
    "vignette",
    "A shadow play behind a cloth lit by an oil lamp: flat leather figures in profile with long arms on sticks, narrow waists, crowns and lace-like holes that let the light through, a leaf-shaped mountain in the middle. Closer to the lamp is larger and softer. Figures lean, point and tremble, the flame sways."
  ),
  look(
    "songket",
    t("Songket"),
    "clean_motion_graphics",
    ["#5E0F24", "#E9BC4E", "#F2E2B0", "#FFF3D9"],
    ["cinzel", "geist"],
    "plain",
    "none",
    "Gold thread woven into deep red silk: stars, lozenges, bamboo shoots and stepped flowers, all built from short horizontal threads on a loom grid, mirrored, with rich borders at both ends. Gold catches the light in bands. Pictures are woven line by line with the beat of the loom, a shine passes over the cloth."
  ),
  look(
    "ikat",
    t("Woven ikat"),
    "clean_motion_graphics",
    ["#EBDCC2", "#8C2A1C", "#23405A", "#211814"],
    ["archivo", "geist"],
    "plain",
    "paper",
    "Handwoven cloth from the eastern islands: rows of stylised horses, birds, people and hooks in rust, indigo and cream, every edge feathered along the thread because the yarn was dyed before weaving. Bands of different height, mirrored left and right. Bands scroll past, figures step in the rhythm of weaving."
  ),
  look(
    "temple-relief",
    t("Temple relief"),
    "cinematic_illustration",
    ["#5A564F", "#E8AE62", "#CFC8B8", "#FBF6EA"],
    ["cinzel", "geist"],
    "plain",
    "grain",
    "Carved in volcanic stone like a temple wall: rounded figures, trees, ships and elephants standing out from the block, all in one grey stone, form shown only by light and shadow, blocks with joints, some moss. Low sun from the side. The light moves over the wall and wakes figures, stone turns with a grinding slowness."
  ),
  look(
    "floating-world",
    t("Great wave"),
    "editorial_2d",
    ["#EFE4C9", "#C8452E", "#1F4E79", "#16243A"],
    ["playfair", "geist"],
    "plain",
    "paper",
    "Japanese woodblock prints: flat color with a thin dark blue contour, skies that fade in one soft band, waves with claw-like foam, rain as fine slanted lines, bold cropping with something large in front and a mountain far away, a red cartouche. Layers of color are printed one after the other, waves curl and hold."
  ),
  look(
    "window-flowers",
    t("Red papercut"),
    "paper_cutout",
    ["#FFF6E9", "#C4161C", "#E0A021", "#3A0D0D"],
    ["playfair", "nunito"],
    "plain",
    "paper",
    "Chinese papercuts for the window: one sheet of red paper, everything connected, round symmetrical pictures of animals, flowers and children, cut out with rows of fine teeth, crescents and drops. No second layer, gold only as an accent. The folded paper is cut and opens up to reveal the mirrored picture."
  ),
  look(
    "fiesta-paper",
    t("Fiesta banners"),
    "paper_cutout",
    ["#FFE7B3", "#D3216D", "#0D8A8A", "#38122E"],
    ["shrikhand", "nunito"],
    "stripes",
    "none",
    "Mexican tissue paper banners on strings: rectangles in pink, turquoise, orange (#F07F1B) and violet with a fringed edge, pictures punched out of them as holes, skeletons that dance, birds, flowers and suns. Light shines through and layers mix. Banners flutter in rows, new ones are pulled across on the string."
  ),
  look(
    "star-tiles",
    t("Star tiles"),
    "clean_motion_graphics",
    ["#F3EAD6", "#0F6E84", "#C98A1B", "#16303A"],
    ["cormorant", "geist"],
    "plain",
    "none",
    "Geometry of Moorish tiles: eight and sixteen pointed stars whose lines weave over and under each other and fill the plane without end, glazed turquoise, cobalt, honey and white with thin joints, arches as frames. Only patterns, no figures, ideas become symmetry and number. Stars unfold from one point, tiles turn into the next pattern."
  ),
  look(
    "blue-tiles",
    t("Blue tiles"),
    "editorial_2d",
    ["#F5F7F4", "#1D4E9E", "#6E9BD1", "#142B57"],
    ["playfair", "geist"],
    "plain",
    "none",
    "A wall of white glazed tiles painted with cobalt blue: brush drawings with thin and thick strokes and watery blue shade, ships, windmills, birds and gardens that run over many tiles, ornamental corners, small chips. Only blue. Tiles are set or flipped one by one, and the painted ship sails through the joints."
  ),
  look(
    "greek-vase",
    t("Greek vase"),
    "editorial_2d",
    ["#D9793A", "#1B1210", "#F4E3C3", "#1B1210"],
    ["cinzel", "geist"],
    "plain",
    "paper",
    "Figures on a Greek vase: glossy black silhouettes on orange clay, always in profile, with fine scratched lines for eyes, muscles and folds, spears, shields, horses and ships, a band of meanders above and below. No depth, everyone stands on one line. The frieze turns past as if the vase were spinning."
  ),
  look(
    "pharaoh-wall",
    t("Pharaoh's wall"),
    "editorial_2d",
    ["#E8CF9C", "#B4452A", "#1C6E7D", "#2A1C10"],
    ["cinzel", "geist"],
    "plain",
    "grain",
    "A painted tomb wall: people with the head and legs from the side and the shoulders from the front, the important one much larger, rows of small workers, animals, boats, columns of picture signs, flat red ochre, turquoise and gold. Everything on register lines. Torchlight travels along the wall and figures take a stiff step."
  ),
  look(
    "cave-painting",
    t("Cave painting"),
    "cinematic_illustration",
    ["#C79A6B", "#7A2412", "#3A2A20", "#23150D"],
    ["marker", "geist"],
    "plain",
    "grain",
    "Painted on rock by firelight: bison, deer, pigs and hunters in ochre, rust and charcoal, bodies in one swelling smeared shape with thin legs, blown hand prints, rows of dots. The bumps and cracks of the rock are part of the animal. Pigment is blown and rubbed on, the flicker of the fire makes the herd run."
  ),
  look(
    "nordic-folk",
    t("Nordic folk"),
    "paper_cutout",
    ["#F6EEDF", "#C2272D", "#1F4B6E", "#1E2430"],
    ["fraunces", "nunito"],
    "plain",
    "none",
    "Painted wood from the north: horses, birds, hearts and houses in flat red and blue, filled with symmetrical brush strokes shaped like commas and drops, tulips and tendrils, white dots along the edges. Simple, friendly, mirrored. Ornaments grow out of the middle stroke by stroke, animals rock like toys."
  ),
  look(
    "golden-seams",
    t("Golden seams"),
    "cinematic_illustration",
    ["#22282B", "#E3B04B", "#7FA6A0", "#F4EFE4"],
    ["cormorant", "geist"],
    "plain",
    "none",
    "Broken pottery mended with gold: calm dark glazes, bowls and plain forms, cracks that branch like rivers and shine as thin gold seams, much empty space. What is damaged becomes the most beautiful line of the picture. Things break slowly along their cracks, drift apart, come together and gold runs into the gaps."
  ),
];
