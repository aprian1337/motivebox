export interface FontPairing {
  id: string;
  label: string;
  display: string;
  body: string;
}

const GEIST = "'Geist Variable', 'Geist', sans-serif";

export const FONT_PAIRINGS: readonly FontPairing[] = [
  {
    id: "instrument-geist",
    label: "Instrument Sans + Geist",
    display: "'Instrument Sans Variable', 'Instrument Sans', sans-serif",
    body: GEIST,
  },
  {
    id: "space-inter",
    label: "Space Grotesk + Inter",
    display: "'Space Grotesk Variable', 'Space Grotesk', sans-serif",
    body: "'Inter Variable', 'Inter', sans-serif",
  },
  {
    id: "dm-geist",
    label: "DM Sans + Geist",
    display: "'DM Sans Variable', 'DM Sans', sans-serif",
    body: GEIST,
  },
  {
    id: "manrope-geist",
    label: "Manrope + Geist",
    display: "'Manrope Variable', 'Manrope', sans-serif",
    body: GEIST,
  },
  {
    id: "ibm-plex",
    label: "IBM Plex Sans",
    display: "'IBM Plex Sans Variable', 'IBM Plex Sans', sans-serif",
    body: "'IBM Plex Sans Variable', 'IBM Plex Sans', sans-serif",
  },
  {
    id: "bricolage-geist",
    label: "Bricolage Grotesque + Geist",
    display: "'Bricolage Grotesque Variable', 'Bricolage Grotesque', sans-serif",
    body: GEIST,
  },
];
