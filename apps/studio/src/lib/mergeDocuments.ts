import type { SceneDocumentV1 } from "@motivebox/contracts";

/** JSON with stable key order and without empty values, so equal content compares equal. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return Object.fromEntries(
        Object.entries(v)
          .filter(([, item]) => item !== null && item !== undefined)
          .sort(([a], [b]) => a.localeCompare(b))
      );
    }
    return v;
  });
}

export function sameDocument(a: SceneDocumentV1, b: SceneDocumentV1): boolean {
  return a === b || canonical(a) === canonical(b);
}

function withoutArtwork(doc: SceneDocumentV1): SceneDocumentV1 {
  const scenes = doc.scenes.map((scene) => ({ ...scene, motion_elements: undefined }));
  return { ...doc, scenes: scenes as unknown as SceneDocumentV1["scenes"] };
}

/**
 * Combines unsaved local edits with a newer server copy. When only generated artwork changed on the
 * server, local edits win everywhere else. When the scenes themselves were planned again, the
 * new plan replaces the document and Undo brings the old one back.
 */
export function mergeDocuments(
  base: SceneDocumentV1,
  mine: SceneDocumentV1,
  theirs: SceneDocumentV1
): SceneDocumentV1 {
  if (!sameDocument(withoutArtwork(base), withoutArtwork(theirs))) return theirs;
  const find = (doc: SceneDocumentV1, id: string) => doc.scenes.find((s) => s.scene_id === id);
  const scenes = mine.scenes.map((scene) => {
    const before = find(base, scene.scene_id)?.motion_elements ?? [];
    const after = find(theirs, scene.scene_id)?.motion_elements;
    return after && canonical(before) !== canonical(after)
      ? { ...scene, motion_elements: after }
      : scene;
  });
  return { ...mine, scenes: scenes as SceneDocumentV1["scenes"] };
}
