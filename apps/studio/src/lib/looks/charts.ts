import { t } from "../i18n.js";
import { looksOf } from "./make.js";

const look = looksOf("charts");

export const CHARTS = [
  look(
    "patent-drawing",
    t("Patent drawing"),
    "editorial_2d",
    ["#F6F3EA", "#A3341F", "#4C6172", "#1A1A1A"],
    ["typewriter", "typewriter"],
    "plain",
    "paper",
    'The drawing of an invention from 1900: thin exact black lines, parts shown from the side and exploded along an axis, hatching on cut surfaces, numbers with curved leader lines, "Fig. 1" below, a border and a signature. No color but one red part. Parts move apart in order and go back together to show how it works.'
  ),
  look(
    "transit-map",
    t("Transit map"),
    "clean_motion_graphics",
    ["#FFFFFF", "#DC2B2B", "#1660B8", "#1A1F2B"],
    ["dm", "dm"],
    "plain",
    "none",
    "Everything is a map of lines: thick colored routes that only run straight or at 45 degrees with rounded corners, white station dots, rings where lines meet, short names beside them. Causes, days and organs are stations. Trains of light run along the routes, the camera follows one and changes at the crossing."
  ),
  look(
    "explorer-map",
    t("Explorer's map"),
    "editorial_2d",
    ["#E9D3A3", "#9E2F1E", "#2E6470", "#33200F"],
    ["cinzel", "cormorant"],
    "plain",
    "paper",
    "A hand-drawn chart of an unknown sea: coasts with fine water lines, mountains and trees as tiny drawings, a compass rose, ships, sea monsters, a scale bar, folded and stained parchment. Ideas become islands and regions with names. A dashed route grows across it, fog lifts from parts nobody knew."
  ),
  look(
    "star-chart",
    t("Star chart"),
    "editorial_2d",
    ["#0E1A35", "#F0C869", "#7FB6E6", "#F3EFDF"],
    ["cinzel", "cormorant"],
    "rings",
    "none",
    "An old map of the sky: circles with degrees around the edge, gold stars in different sizes, thin lines that join them into figures, the figures themselves as faint engravings behind. Everything told becomes a constellation. Stars light up in order, lines connect them, the whole disc turns slowly."
  ),
  look(
    "anatomy-plate",
    t("Anatomy plate"),
    "editorial_2d",
    ["#F2E6CF", "#B2372F", "#2F6485", "#2B1D16"],
    ["cormorant", "inter"],
    "plain",
    "paper",
    "A colored plate from an old medical atlas: organs, bones and muscles with careful soft volume, red and blue vessels, layers opened like flaps, small italic letters with thin lines. Exact proportions, dignified and never bloody. Layers fold back one by one, blood moves through the vessels, one part swells."
  ),
  look(
    "pictograms",
    t("Counting figures"),
    "clean_motion_graphics",
    ["#EFE9DB", "#C93A27", "#2B5F75", "#1C1B19"],
    ["archivo", "archivo"],
    "plain",
    "none",
    "Numbers shown by rows of identical simple figures: one person, cow, house or ship stands for a certain amount, more of it means more figures and never a bigger one. Flat black, red and blue on cream, strictly lined up. Rows march in, some change color, fall away or walk over to another row."
  ),
  look(
    "weather-map",
    t("Weather map"),
    "clean_motion_graphics",
    ["#CFE6EE", "#D23A2E", "#1D5FA8", "#13293B"],
    ["archivo", "inter"],
    "plain",
    "none",
    "A weather chart for any subject: land and sea in two quiet tones, curved lines of equal pressure with small numbers, blue fronts with triangles and red ones with half circles, big H and L, arrows of wind, spirals. Feelings and markets have weather too. Fronts travel over the map, lines bend, storms spin up."
  ),
  look(
    "cutaway-house",
    t("Cutaway"),
    "editorial_2d",
    ["#F3E7D3", "#C64B2C", "#2D6A7C", "#26201C"],
    ["bricolage", "geist"],
    "plain",
    "none",
    "A building, ship, body or machine sliced open so that all rooms show at once: thick cut walls, every room with its own light and color, dozens of small people at work, pipes, stairs and lifts that connect them. Seen straight from the front. The camera wanders from room to room, things travel through the pipes."
  ),
  look(
    "safety-card",
    t("Safety card"),
    "clean_motion_graphics",
    ["#EAF3F6", "#D6402B", "#1E6FA8", "#1A2A36"],
    ["ibm", "ibm"],
    "plain",
    "none",
    "The card in the seat pocket: calm simplified people with even outlines and flat pale colors, numbered panels with round corners, big arrows, a red cross for wrong and a green check (#1E8A5A) for right. No words needed, a little dry humor. Panels follow each other, the action loops, the arrow shows it first."
  ),
];
