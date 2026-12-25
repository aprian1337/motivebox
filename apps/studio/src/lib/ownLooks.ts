import { useEffect, useSyncExternalStore } from "react";
import type { StyleTokens } from "@motivebox/contracts";
import { studioApi, type OwnLook } from "./api.js";

/** The looks a workspace made for itself, for every place that shows them. */
let looks: OwnLook[] | null = null;
let asked = false;
const listeners = new Set<() => void>();

function set(next: OwnLook[] | null) {
  looks = next;
  for (const tell of listeners) tell();
}
const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
  };
};

/** Null while they are not known, and where there is no server to keep them. */
export function useOwnLooks(): OwnLook[] | null {
  useEffect(() => {
    if (asked) return;
    asked = true;
    studioApi.listLooks().then(set, () => {
      asked = false;
    });
  }, []);
  return useSyncExternalStore(subscribe, () => looks);
}

/** For another workspace, which has looks of its own. */
export function forgetOwnLooks() {
  asked = false;
  set(null);
}

export async function saveOwnLook(name: string, style: StyleTokens) {
  const saved = await studioApi.saveLook(name, style);
  set([saved, ...(looks ?? [])]);
}

export async function deleteOwnLook(id: string) {
  await studioApi.deleteLook(id);
  set((looks ?? []).filter((look) => look.id !== id));
}
