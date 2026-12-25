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
  {
    id: "fraunces-geist",
    label: "Fraunces + Geist",
    display: "'Fraunces Variable', 'Fraunces', serif",
    body: GEIST,
  },
  {
    id: "playfair-inter",
    label: "Playfair Display + Inter",
    display: "'Playfair Display Variable', 'Playfair Display', serif",
    body: "'Inter Variable', 'Inter', sans-serif",
  },
  {
    id: "anton-inter",
    label: "Anton + Inter",
    display: "'Anton', sans-serif",
    body: "'Inter Variable', 'Inter', sans-serif",
  },
  {
    id: "oswald-inter",
    label: "Oswald + Inter",
    display: "'Oswald Variable', 'Oswald', sans-serif",
    body: "'Inter Variable', 'Inter', sans-serif",
  },
  {
    id: "archivo-geist",
    label: "Archivo + Geist",
    display: "'Archivo Variable', 'Archivo', sans-serif",
    body: GEIST,
  },
  {
    id: "syne-geist",
    label: "Syne + Geist",
    display: "'Syne Variable', 'Syne', sans-serif",
    body: GEIST,
  },
  {
    id: "baloo-nunito",
    label: "Baloo 2 + Nunito",
    display: "'Baloo 2 Variable', 'Baloo 2', sans-serif",
    body: "'Nunito Variable', 'Nunito', sans-serif",
  },
  {
    id: "jetbrains",
    label: "JetBrains Mono",
    display: "'JetBrains Mono Variable', 'JetBrains Mono', monospace",
    body: "'JetBrains Mono Variable', 'JetBrains Mono', monospace",
  },
  {
    id: "caveat-nunito",
    label: "Caveat + Nunito",
    display: "'Caveat Variable', 'Caveat', cursive",
    body: "'Nunito Variable', 'Nunito', sans-serif",
  },
];
