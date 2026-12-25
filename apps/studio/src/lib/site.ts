/**
 * The address of the real Studio, set only when this build is the public site. The public site has no
 * server, so its own `/studio` is a demo. On a server this is empty and `/studio` is the real one.
 */
const REAL_STUDIO: string = (import.meta.env.VITE_STUDIO_URL ?? "").replace(/\/+$/, "");

export const isPublicSite = REAL_STUDIO !== "";
/** Where people sign in and make episodes. */
export const STUDIO_URL = `${REAL_STUDIO}/studio`;
/** The server that programs call. */
export const API_ORIGIN = REAL_STUDIO || window.location.origin;
/** The page that explains Motivebox. Only the public site has it. */
export const HOME_URL = isPublicSite ? "/" : "https://motivebox.aprian1337.dev/";
