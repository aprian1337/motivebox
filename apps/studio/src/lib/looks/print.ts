import { t } from "../i18n.js";
import { looksOf } from "./make.js";

const look = looksOf("print");

export const PRINT = [
  look(
    "woodcut",
    t("Woodcut"),
    "editorial_2d",
    ["#EFE3C8", "#B3261E", "#27465C", "#17120E"],
    ["blackletter", "inter"],
    "rays",
    "paper",
    "Carved from a plank: heavy black areas, light cut out as tapering wedge-shaped lines that follow the form, skies of long gouged rays, wood grain in the flat parts. Edges are angular and slightly rough. One red block printed a little out of place. Pictures are pressed on in one hit, then lift off."
  ),
  look(
    "linocut",
    t("Linocut"),
    "editorial_2d",
    ["#F2EDE2", "#0F6B5C", "#E2A32B", "#12211E"],
    ["bricolage", "geist"],
    "plain",
    "paper",
    "Lino print in one deep color: bold round shapes, white lines of even width scooped out with a gouge, small stray cut marks left in the background, ink that is a bit patchy. Leaves, fish, birds and hands with rhythmic patterns inside. New blocks are rolled on and laid over each other."
  ),
  look(
    "pop-screenprint",
    t("Pop print"),
    "clean_motion_graphics",
    ["#FFD91A", "#E6147D", "#0A8FD6", "#141018"],
    ["anton", "inter"],
    "plain",
    "halftone",
    "One everyday object repeated in a grid, every copy in other flat, loud colors. The colors lie roughly over a high-contrast black print and miss its edges. No depth, no gradients. Repetition is the joke: the grid multiplies on the beat, and one field changes when something matters."
  ),
  look(
    "constructivist",
    t("Red wedge"),
    "clean_motion_graphics",
    ["#EFE6D2", "#C8201A", "#6F6A60", "#141210"],
    ["oswald", "archivo"],
    "plain",
    "paper",
    "A poster of the twenties in red, black and cream: diagonals everywhere, wedges, circles, bars and cranes, cut-out figures in black and grey dots, letters that run along the slant. Strong tension between one very big and many small shapes. Parts shoot in along the diagonal and lock with a jolt."
  ),
  look(
    "bauhaus",
    t("Circle and square"),
    "clean_motion_graphics",
    ["#F3EDE0", "#D8342A", "#1F4E9E", "#1A1A1A"],
    ["righteous", "dm"],
    "plain",
    "none",
    "Everything is built from circles, half circles, squares, triangles and bars in red, blue, yellow (#F0B323) and black on warm white. Things are recognisable but reduced to these parts. Shapes overlap with a mixed color. They roll, swing and slide on arcs and a grid, balanced like a mobile."
  ),
  look(
    "art-deco",
    t("Grand hotel"),
    "clean_motion_graphics",
    ["#0F2A2C", "#D9A954", "#E9725B", "#F8EFD9"],
    ["limelight", "manrope"],
    "rays",
    "none",
    "Luxury of the twenties: strict symmetry, stepped towers, fans, sunbursts and chevrons in thin gold lines on deep green, streamlined figures and cars with metallic gradients. Double borders frame the picture. Fans unfold from the middle, gold lines draw outward left and right at once."
  ),
  look(
    "art-nouveau",
    t("Flowing lines"),
    "editorial_2d",
    ["#EFE3C4", "#A6562C", "#4E7A63", "#2E2519"],
    ["cormorant", "geist"],
    "plain",
    "paper",
    "Poster art of 1900: whiplash curves, long hair and stems that turn into ornament, a dark even contour round flat dusty colors, a halo or arch behind the subject, borders of lilies and leaves. Nothing is straight. Tendrils grow along the frame, hair and smoke flow slowly and never stop."
  ),
  look(
    "sixties-swirl",
    t("Sixties swirl"),
    "clean_motion_graphics",
    ["#5B1A8B", "#FF6B1A", "#FFE03D", "#FFF6E0"],
    ["shrikhand", "nunito"],
    "rings",
    "none",
    "Concert posters of the late sixties: thick wavy bands in clashing hot colors, melting around the subject like echoes, flowers, eyes, suns, letters that swell to fill a shape. Every contour repeats outward five times or more. It all breathes: bands travel outward and colors rotate through them."
  ),
  look(
    "travel-poster",
    t("Travel poster"),
    "cinematic_illustration",
    ["#F5DDB0", "#C4452D", "#1F6377", "#1E2B38"],
    ["righteous", "manrope"],
    "horizon",
    "paper",
    "A railway poster of the thirties: a grand landscape in five or six flat colors, long shadows, simplified peaks with one light and one dark side, a tiny train, ship or person for scale, low sun. Edges are clean, sky in broad steps. Layers glide at different speeds, the way a view passes a window."
  ),
  look(
    "matchbox",
    t("Matchbox label"),
    "editorial_2d",
    ["#F2C230", "#C0281C", "#1C5B47", "#1D1713"],
    ["rye", "inter"],
    "rays",
    "halftone",
    "A small old matchbox label: one proud animal or object in the middle, a border with corner ornaments, sunrays, three cheap inks that do not quite meet, coarse print and tiny white gaps. Symmetrical and a bit naive. The label is stamped in, and its animal blinks or lifts a foot, no more."
  ),
  look(
    "newspaper",
    t("Morning paper"),
    "editorial_2d",
    ["#EDE8DC", "#A81E1E", "#5A564E", "#191816"],
    ["blackletter", "typewriter"],
    "plain",
    "halftone",
    "A newspaper of the last century: narrow columns, thin rules, big headlines, photos as coarse black dots, engraved small ads. Only black on yellowish paper, with one red pencil circle. Pages spin in and stop, the camera jumps from column to column, photos come alive in their dots."
  ),
  look(
    "wood-type",
    t("Wood type"),
    "clean_motion_graphics",
    ["#F1E6CF", "#C63A22", "#23496B", "#1B1512"],
    ["slab", "archivo"],
    "plain",
    "paper",
    "Letterpress with big wooden letters: words and numbers are the picture, set very large and tight in different widths, with worn faces, dents and uneven ink. Rules, stars and pointing hands fill the gaps. Pictures are built out of letters. Type is locked in piece by piece and printed with one press."
  ),
  look(
    "postage-stamp",
    t("Postage stamps"),
    "editorial_2d",
    ["#DCE4E0", "#B5382E", "#255C7A", "#1E2A30"],
    ["cormorant", "inter"],
    "plain",
    "paper",
    "Every scene is a stamp: a perforated white edge, a fine engraved picture in one or two inks, a small number for the value and a wavy postmark over a corner. Animals, monuments, machines and inventors. Stamps are laid out, turned and stuck on, the postmark lands on the word that counts."
  ),
  look(
    "punk-zine",
    t("Photocopied zine"),
    "editorial_2d",
    ["#F4F4F0", "#FF2E63", "#5E5E5E", "#0D0D0D"],
    ["typewriter", "typewriter"],
    "plain",
    "dust",
    "Made at night with scissors, glue and a bad photocopier: letters cut from different papers, harsh black and white pictures with torn edges, tape, staples, black toner bars and specks, one shocking pink. Nothing is straight. Cut-outs jump between two or three positions instead of moving smoothly."
  ),
  look(
    "memphis",
    t("Squiggle party"),
    "clean_motion_graphics",
    ["#FFF4EC", "#F0476C", "#12A39A", "#1C1A2E"],
    ["righteous", "dm"],
    "blobs",
    "none",
    "Design of the eighties: squiggles, zigzags, half circles, grids and confetti in pastel and primary colors, black and white stripes, hard offset shadows, columns and stairs that lead nowhere. Playful, crowded at the edges, calm in the middle. Pieces tumble in, spin once and stop at an odd angle."
  ),
  look(
    "atomic-fifties",
    t("Atomic fifties"),
    "clean_motion_graphics",
    ["#CFE5DC", "#D9482B", "#1D6F78", "#26221F"],
    ["righteous", "nunito"],
    "stars",
    "halftone",
    "Adverts of the fifties: starbursts, boomerangs, atoms with orbits, kidney shapes behind thin-legged furniture, cheerful simplified people with tiny feet. Flat turquoise, tomato and mustard (#E3A72F) that miss the black line a little. Bouncy timing, stars twinkle, orbits turn."
  ),
  look(
    "wanted-poster",
    t("Wild west"),
    "editorial_2d",
    ["#E3C795", "#8E2F1B", "#5B4A2C", "#2B1B10"],
    ["rye", "typewriter"],
    "horizon",
    "paper",
    "The wild west on sun-bleached paper: brown ink, nail holes, burnt curled edges, portraits in rough engraving, wide deserts with table mountains, cacti and one rider. Ornate rules between lines of type. Dust blows through, posters flap in the wind, bullet holes punch in on hard words."
  ),
];
