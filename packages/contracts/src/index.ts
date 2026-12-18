import { Ajv } from "ajv";
import addFormats from "ajv-formats";
import sceneDocumentV1Schema from "../generated/scene-document.v1.schema.json" with { type: "json" };
import type { SceneDocumentV1 } from "./scene-dsl.js";

export type { paths as ApiPaths, components as ApiComponents, operations as ApiOperations } from "./api.js";
export * from "./scene-dsl.js";

const ajv = new Ajv({ allErrors: true, strict: false });
const registerFormats =
  typeof addFormats === "function"
    ? addFormats
    : (addFormats as unknown as { default: (instance: Ajv) => void }).default;
registerFormats(ajv);
ajv.addFormat("int8", { type: "number", validate: (n: number) => Number.isInteger(n) && n >= -128 && n <= 127 });
ajv.addFormat("uint16", { type: "number", validate: (n: number) => Number.isInteger(n) && n >= 0 && n <= 65535 });
ajv.addFormat("uint32", { type: "number", validate: (n: number) => Number.isInteger(n) && n >= 0 && n <= 4294967295 });

const compiledValidator = ajv.compile<SceneDocumentV1>(sceneDocumentV1Schema);

export interface SceneValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validates an arbitrary JSON payload against the Rust-generated SceneDocumentV1 JSON Schema
 * plus uniqueness and timeline invariants required by the Remotion renderer.
 */
export function validateSceneDocumentV1(data: unknown): SceneValidationResult {
  const valid = compiledValidator(data);
  const errors = (compiledValidator.errors ?? []).map(
    (err) => `${err.instancePath || "/"}: ${err.message ?? "invalid value"}`
  );
  if (!valid) {
    return { valid: false, errors };
  }

  const doc = data as SceneDocumentV1;
  const seenIds = new Set<string>();
  let prevEndMs = 0;

  for (const scene of doc.scenes) {
    if (seenIds.has(scene.scene_id)) {
      errors.push(`/scenes: duplicate scene_id '${scene.scene_id}'`);
    }
    seenIds.add(scene.scene_id);
    if (scene.start_ms < prevEndMs) {
      errors.push(`/scenes/${scene.scene_id}: start_ms ${scene.start_ms} overlaps previous end ${prevEndMs}`);
    }
    prevEndMs = scene.start_ms + scene.duration_ms;
  }

  return { valid: errors.length === 0, errors };
}
