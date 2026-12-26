import type { CustomScene, SceneTools, World } from "@motivebox/contracts";

/** The same rule as `is_open` in `custom_scene.rs`. */
const OPEN = /^\s*(import\b|export\s+default\b)|\bimport\s*\(/m;

/**
 * Whether a scene needs a browser page of its own, because it brings its own tools. All other
 * scenes return shapes and run in the small sandbox.
 */
export const isOpenScene = (
  custom: Pick<CustomScene, "code">,
  world?: Pick<World, "code"> | null
): boolean => OPEN.test(custom.code) || OPEN.test(world?.code ?? "");

/** The packages of an open scene. Those of the scene hold those of the world too. */
export const toolsOf = (
  custom: Pick<CustomScene, "tools">,
  world?: Pick<World, "tools"> | null
): SceneTools | undefined => custom.tools ?? world?.tools ?? undefined;
