import { t } from "../i18n.js";
import { looksOf } from "./make.js";

const look = looksOf("screen");

export const SCREEN = [
  look(
    "pixel-game",
    t("Pixel game"),
    "clean_motion_graphics",
    ["#1B1B3A", "#FF5277", "#FFD54A", "#F5F5FF"],
    ["pixel", "jetbrains"],
    "stars",
    "none",
    "A sixteen-color platform game: everything is square pixels on one coarse grid, no curves, no rotation, no blur, shade by dithering. Tiles, clouds, coins, a hero of about 16 by 16 pixels, a bar with hearts and points. Movement in whole pixels, two to four frames for walking, flashes when hit."
  ),
  look(
    "pocket-console",
    t("Pocket console"),
    "clean_motion_graphics",
    ["#C6D29A", "#3E5A33", "#5C7A44", "#1C2B1A"],
    ["pixel", "jetbrains"],
    "plain",
    "none",
    "An old handheld screen: only four shades of green, from pale to almost black, large pixels with a faint gap between them, simple sprites with dark outlines, text boxes with a border at the bottom. Things scroll by whole tiles, the screen flashes negative for a battle, sprites blink."
  ),
  look(
    "isometric",
    t("Tiny city"),
    "clean_motion_graphics",
    ["#DCE6FA", "#E8553D", "#3457C9", "#1B2340"],
    ["space", "inter"],
    "plain",
    "none",
    "A small world on a block, seen from above at a fixed angle with no perspective: cubes with a light top, a middle and a dark side, tiny streets, trees, people and machines, cutaways into rooms. Clean flat colors. Buildings grow out of the ground, cars follow the grid, the block turns by quarter steps."
  ),
  look(
    "low-poly",
    t("Low poly"),
    "cinematic_illustration",
    ["#F3D9C4", "#D9532C", "#2B6F77", "#2A2233"],
    ["manrope", "geist"],
    "plain",
    "none",
    "Bodies and landscapes made of large flat triangles, each in its own shade depending on how it faces the light, sharp and calm, with clear air between near and far. No lines, no textures. Triangles pop up one by one like growing crystals, light travels over the facets, the camera circles slowly."
  ),
  look(
    "wireframe",
    t("Wireframe"),
    "clean_motion_graphics",
    ["#05070D", "#00E08A", "#FF4F6D", "#E9FFF5"],
    ["orbitron", "jetbrains"],
    "grid",
    "none",
    "Early computer graphics: forms only as glowing thin lines of a mesh, terrain of squares, rotating solids whose back edges are dimmer, vector ships, small coordinates. Nothing is ever filled, black everywhere. Objects turn evenly in space and are drawn edge by edge, or explode into their lines."
  ),
  look(
    "hologram",
    t("Hologram"),
    "clean_motion_graphics",
    ["#041426", "#39C8FF", "#FFB347", "#DDF4FF"],
    ["orbitron", "geist"],
    "rings",
    "scanlines",
    "A projection in the air above a round emitter: translucent blue bodies with bright edges, fine horizontal lines through them, floating labels on thin leads, a cone of light from below, small flickers. One part is singled out in amber. Things are scanned in from below and turn slowly around their axis."
  ),
  look(
    "glitch",
    t("Glitch"),
    "clean_motion_graphics",
    ["#0C0C10", "#FF1F5A", "#12E2F0", "#F7F7FA"],
    ["archivo", "jetbrains"],
    "plain",
    "scanlines",
    "A broken signal: a clean strong picture that tears into horizontal slices, red and cyan copies pulled apart, blocks of wrong pixels, smeared rows, noise bars. It is calm most of the time and breaks only on the words that hurt. Errors come in bursts of a few frames, then it snaps back."
  ),
  look(
    "letters-art",
    t("Letters as pixels"),
    "clean_motion_graphics",
    ["#101014", "#FF9D2E", "#7CE0B8", "#EDEDED"],
    ["jetbrains", "jetbrains"],
    "plain",
    "none",
    "Pictures made only of typed characters on a fixed grid: dense signs like # and @ for the dark or bright parts, dots and commas for the light ones. No other shapes at all. A few characters in a second color. Characters churn until they settle into the picture, waves run through the rows."
  ),
  look(
    "old-desktop",
    t("Old desktop"),
    "clean_motion_graphics",
    ["#0B6463", "#F2D24B", "#C6C6C6", "#FFFFFF"],
    ["ibm", "ibm"],
    "plain",
    "none",
    "A computer of the nineties: grey windows (#C6C6C6) with raised edges, a dark blue title bar, tiny buttons, pixel icons, dialog boxes, progress bars, an hourglass. The story happens in windows that open, get dragged with a trail, stack up and freeze. A cursor does everything, with clicks."
  ),
  look(
    "soft-shapes",
    t("Soft shapes"),
    "paper_cutout",
    ["#EDE7FB", "#C2437E", "#4C5BD4", "#27203F"],
    ["manrope", "nunito"],
    "plain",
    "none",
    "Matt rounded volumes like soft rubber in a bright studio: spheres, pills, rings and simple objects with wide gentle gradients, a warm light from the upper left, blurred contact shadows, pastel walls. No outlines or texture. Things roll, balance, squash slightly and fall into place with weight."
  ),
  look(
    "flip-dots",
    t("Flip dots"),
    "clean_motion_graphics",
    ["#15161A", "#F2E63D", "#8D9098", "#FBFBF4"],
    ["archivo", "jetbrains"],
    "plain",
    "none",
    "A board of round discs, yellow on one side and black on the other: every picture is a coarse grid of dots that are either on or off, one size, visible seams between panels. Big silhouettes and numbers. Discs flip in waves across the board with a rattle, never all at once."
  ),
  look(
    "departure-board",
    t("Departure board"),
    "clean_motion_graphics",
    ["#17181B", "#F5B81F", "#E9E6DC", "#F4F1E8"],
    ["oswald", "ibm"],
    "plain",
    "none",
    "A split-flap board in an old station: rows of black cards with a line across the middle, white and yellow letters, little pictures spread over many cards. Lists, times, prices and names tell the story. Cards flutter through other letters before they stop, from left to right, and one row stays blinking."
  ),
  look(
    "cockpit",
    t("Cockpit display"),
    "clean_motion_graphics",
    ["#071413", "#FF8A1F", "#48E6B5", "#E6FFF7"],
    ["orbitron", "jetbrains"],
    "rings",
    "scanlines",
    "Instruments that watch the subject: a round radar with a sweeping beam, target brackets that lock on, scales, horizon lines, small numbers that keep counting, thin lines in green and one orange warning. The subject is a glowing outline in the middle. The beam finds things and they fade until the next turn."
  ),
  look(
    "chat-story",
    t("Chat story"),
    "clean_motion_graphics",
    ["#E8F0EA", "#0B7A55", "#2563C9", "#14201B"],
    ["dm", "inter"],
    "dots",
    "none",
    "Told as messages on a phone: rounded bubbles left and right, three dots while somebody types, pictures, voice notes with a wave, stickers and drawn reactions, times in small grey type. The thing itself can be one of the people writing. Bubbles spring in at the bottom and push the rest up."
  ),
  look(
    "heat-camera",
    t("Heat camera"),
    "cinematic_illustration",
    ["#0D0630", "#FF7A1A", "#FFE45C", "#FFF6E3"],
    ["archivo", "jetbrains"],
    "plain",
    "scanlines",
    "Seen by a thermal camera: no surfaces, only temperature. Bodies glow from violet over red and orange to yellow and white in the hottest core, the cold world is dark blue, borders are soft bands. A scale at the side and a small cross with a number. Heat spreads, leaves prints on things and slowly cools."
  ),
];
