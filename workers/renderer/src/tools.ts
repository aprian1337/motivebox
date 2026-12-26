import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { build, transform, type BuildFailure, type Loader, type Message } from "esbuild";
import { WORK_ROOT } from "./parts.js";

const run = promisify(execFile);

/** What npm keeps for the next time. `clearAbandonedWork` leaves it. */
const CACHE_DIR = path.join(WORK_ROOT, "motivebox-npm");
const INSTALL_MS = 120_000;
/** A page has to load it before each scene that uses it. */
const MAX_PACKED_BYTES = 12 * 1024 * 1024;
const MAX_IMPORTS = 60;

export interface ToolsRequest {
  code: string;
  /** The code that all scenes of the film share. */
  world: string;
  /** Packages that are used already, with the version they have to keep. */
  versions: Record<string, string>;
}

export interface PackedTools {
  /** Why the code cannot run, for whoever wrote it. */
  problems: string[];
  packages: Array<{ name: string; version: string; license: string }>;
  /** Sets `__tools`, which `page.ts` reads. Empty when nothing is imported. */
  code: string;
}

const refused = (...problems: string[]): PackedTools => ({ problems, packages: [], code: "" });

/** `three`, `three@0.180/examples/jsm/x.js` or `@scope/name/part` */
const NAME = /^((?:@[a-z0-9~-][\w.~-]*\/)?[a-z0-9~-][\w.~-]*)(?:@([\w.^~<>=+-]+))?(\/[\w./@~+-]+)?$/i;

/**
 * Licences under which a package may be part of a product that is sold, and of the films made with
 * it. Any other tool is welcome, so this is a list of terms and not of packages.
 */
const FREE_TERMS =
  /^(?:MIT(?:-0)?|ISC|0BSD|BSD(?:-[234]-Clause)?|Apache(?:-| License,? (?:Version )?)?2(?:\.0)?|Unlicen[cs]e|CC0-1\.0|CC-BY-[34]\.0|Zlib|WTFPL|BlueOak-1\.0\.0|MPL-2\.0|OFL-1\.1|Python-2\.0|Artistic-2\.0|BSL-1\.0|X11|Public Domain)$/i;

export function isFreeLicense(license: string): boolean {
  const terms = license.replace(/[()]/g, " ").trim();
  if (/\sOR\s/i.test(terms)) return terms.split(/\sOR\s/i).some(isFreeLicense);
  return terms.split(/\sAND\s/i).every((term) => FREE_TERMS.test(term.trim()));
}

const said = ({ text, location }: Message, where = "") =>
  `${text}${location ? ` (line ${location.line}${where})` : ""}`;

const failure = (err: unknown): Message[] =>
  Array.isArray((err as BuildFailure).errors)
    ? (err as BuildFailure).errors
    : [{ text: err instanceof Error ? err.message : String(err), location: null } as Message];

/** Everything that code imports, as it is written there. */
async function importsOf(code: string): Promise<string[]> {
  const found = new Set<string>();
  await build({
    stdin: { contents: code, loader: "js" },
    bundle: true,
    write: false,
    format: "esm",
    logLevel: "silent",
    plugins: [
      {
        name: "collect",
        setup: (made) =>
          made.onResolve({ filter: /.*/ }, ({ path: name, kind }) => {
            if (kind === "entry-point") return undefined;
            found.add(name);
            return { path: name, external: true };
          }),
      },
    ],
  });
  return [...found];
}

const AS_DATA: Record<string, Loader> = Object.fromEntries(
  Object.entries({
    dataurl: ["png", "jpg", "jpeg", "webp", "gif", "svg", "woff", "woff2", "ttf", "otf", "hdr"],
    binary: ["wasm", "glb", "bin", "exr", "ktx2"],
    text: ["glsl", "vert", "frag", "wgsl", "css", "csv", "obj", "txt"],
    json: ["geojson", "topojson", "gltf"],
  }).flatMap(([loader, endings]) => endings.map((ending) => [`.${ending}`, loader as Loader]))
);

/**
 * Fetches the npm packages that a scene imports and packs them into one script. Nothing of them runs
 * here: npm leaves out their install scripts, and the script only runs in the page of a scene.
 */
export async function packTools(
  { code, world, versions }: ToolsRequest,
  workDir: string,
  signal?: AbortSignal
): Promise<PackedTools> {
  const syntax: string[] = [];
  for (const [text, where] of [
    [code, ""],
    [world, " of the world"],
  ]) {
    await transform(text, { loader: "js", target: "es2022", logLevel: "silent" }).catch((err) =>
      syntax.push(...failure(err).map((problem) => said(problem, where)))
    );
  }
  if (syntax.length > 0) return refused(...syntax.slice(0, 6));

  const imports = [...new Set([...(await importsOf(code)), ...(await importsOf(world))])];
  if (imports.length === 0) return refused();
  if (imports.length > MAX_IMPORTS) return refused(`at most ${MAX_IMPORTS} different imports`);
  const dependencies: Record<string, string> = {};
  const paths: string[] = [];
  for (const each of imports) {
    const [, name, version, part = ""] = NAME.exec(each) ?? [];
    if (!name || part.includes("..")) {
      return refused(
        `"${each}" cannot be imported. Import npm packages by their name, such as "three" or "three/addons/geometries/RoundedBoxGeometry.js".`
      );
    }
    dependencies[name] = versions[name] ?? version ?? dependencies[name] ?? "latest";
    paths.push(name + part);
  }

  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(
    path.join(workDir, "package.json"),
    JSON.stringify({ name: "scene", private: true, dependencies })
  );
  try {
    const options = ["--ignore-scripts", "--omit=dev", "--no-audit", "--no-fund", "--loglevel=error"];
    await run("npm", ["install", ...options, "--cache", CACHE_DIR], {
      cwd: workDir,
      timeout: INSTALL_MS,
      signal,
      // Not the secret that this program signs with.
      env: Object.fromEntries(
        Object.entries(process.env).filter(([name]) =>
          /^(PATH|HOME|.*_proxy|NODE_EXTRA_CA_CERTS|npm_config_.*)$/i.test(name)
        )
      ),
    });
  } catch (err) {
    signal?.throwIfAborted();
    const words = String((err as { stderr?: string }).stderr ?? err);
    console.warn("[renderer] npm install failed:", words.slice(0, 2000));
    const missing = /(?:404\s+(?:Not Found|'?)|No matching version found for)[^\n]*/.exec(words)?.[0];
    if (missing) return refused(`npm does not know one of the packages: ${missing.slice(0, 300)}`);
    return refused(
      "The packages could not be fetched. Import fewer or other ones, or make the scene without any."
    );
  }

  const entry = [
    ...paths.map((name, i) => `import * as m${i} from ${JSON.stringify(name)};`),
    `globalThis.__tools = { ${imports.map((name, i) => `${JSON.stringify(name)}: m${i}`).join(", ")} };`,
  ].join("\n");
  let packed;
  try {
    packed = await build({
      stdin: { contents: entry, resolveDir: workDir, loader: "js" },
      absWorkingDir: workDir,
      bundle: true,
      minify: true,
      write: false,
      metafile: true,
      platform: "browser",
      format: "iife",
      target: "es2022",
      logLevel: "silent",
      loader: AS_DATA,
      define: { "process.env.NODE_ENV": '"production"', global: "globalThis" },
    });
  } catch (err) {
    return refused(
      ...failure(err)
        .slice(0, 4)
        .map(({ text }) => `The packages do not work in a browser: ${text.slice(0, 300)}`)
    );
  }
  const [file] = packed.outputFiles;
  if (file.contents.byteLength > MAX_PACKED_BYTES) {
    const size = Math.round(file.contents.byteLength / 1024 / 1024);
    return refused(`The packages are ${size} MB together. Use smaller ones: at most 12 MB.`);
  }

  // Only what really ended up in the script counts.
  const homes = new Set(
    Object.keys(packed.metafile.inputs).flatMap(
      (input) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(input)?.[1] ?? []
    )
  );
  const packages: PackedTools["packages"] = [];
  for (const home of [...homes].sort()) {
    const about = JSON.parse(await readFile(path.join(workDir, home, "package.json"), "utf8")) as {
      name: string;
      version: string;
      license?: string | { type?: string };
      licenses?: Array<{ type?: string }>;
    };
    const { license = about.licenses?.map((each) => each.type).join(" OR ") } = about;
    packages.push({
      name: about.name,
      version: about.version,
      license: (typeof license === "string" ? license : license?.type) || "none given",
    });
  }
  const closed = packages.filter(({ license }) => !isFreeLicense(license));
  if (closed.length > 0) {
    return refused(
      ...closed
        .slice(0, 4)
        .map(
          ({ name, license }) =>
            `The licence of "${name}" (${license.slice(0, 80)}) does not allow it in a film that is sold. Use another package that does the same, or write it yourself.`
        )
    );
  }
  return { problems: [], packages, code: file.text };
}
