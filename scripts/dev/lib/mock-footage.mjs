// Stand-ins for Pexels, Pixabay, Wikimedia Commons and NASA. The clips are drawn by FFmpeg when they are first
// asked for. Put MP4 files in MOCK_FOOTAGE_DIR to find those on Pexels instead, by the words in their names.
import { execFile } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, readdirSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const dir = mkdtempSync(path.join(os.tmpdir(), "motivebox-footage-"));
const own = process.env.MOCK_FOOTAGE_DIR;
const files = own ? readdirSync(own).filter((name) => name.endsWith(".mp4")).sort() : [];
const lengths = new Map();
const seconds = async (name) => {
  if (!lengths.has(name)) {
    const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "csv=p=0", path.join(own, name)]);
    lengths.set(name, stdout.trim().split(/[\s,]+/).map(Number));
  }
  return lengths.get(name);
};
const COLORS = ["0x0b3954:0xbfd7ea", "0x3a0ca3:0xf72585", "0x1b4332:0x95d5b2", "0x7f4f24:0xe6ccb2", "0x03071e:0xffba08", "0x22223b:0xc9ada7"];
const making = new Map();

/** The path of a clip or its still, made once. */
function file(name) {
  const at = path.join(dir, name);
  if (!making.has(name)) {
    making.set(name, (async () => {
      const [, shape, n, photo, kind] = /^(tall|wide)-(\d+)(-photo)?\.(mp4|jpg|webm)$/.exec(name);
      const source = files.length ? path.join(own, files[n % files.length]) : null;
      if (kind === "jpg") {
        await run("ffmpeg", ["-v", "error", "-y", "-ss", "1", "-i", await file(`${shape}-${n}.mp4`), "-frames:v", "1", ...(photo ? [] : ["-vf", "scale=360:-2"]), at]);
      } else if (kind === "webm") {
        await run("ffmpeg", ["-v", "error", "-y", "-i", await file(`${shape}-${n}.mp4`), "-t", "3", "-vf", "scale=960:-2", "-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "8", at]);
      } else if (source) {
        return source;
      } else {
        const size = shape === "tall" ? "1080x1920" : "1920x1080";
        const [c0, c1] = COLORS[n % COLORS.length].split(":");
        await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `gradients=s=${size}:c0=${c0}:c1=${c1}:d=${3 + (n % 6)}:speed=0.02:r=30`, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-movflags", "+faststart", at]);
      }
      return at;
    })());
  }
  return making.get(name);
}

const TITLES = ["waves at dusk", "city street at night", "hands holding a cup", "forest from above", "runner in the rain", "clock on a wall"];
const found = (query, offset) => (own || /nothing/.test(query) ? [] : TITLES.map((_, i) => i + offset));

const PEOPLE = ["Ana Reyes", "Tomas Lind", "Mei Sato"];

/** The terms that files on Commons come with. Only some of them let a creator earn money. */
const TERMS = [
  { License: "cc0", LicenseShortName: "CC0", LicenseUrl: "http://creativecommons.org/publicdomain/zero/1.0/deed.en" },
  { License: "cc-by-sa-4.0", LicenseShortName: "CC BY-SA 4.0", LicenseUrl: "https://creativecommons.org/licenses/by-sa/4.0" },
  { License: "cc-by-4.0", LicenseShortName: "CC BY 4.0", LicenseUrl: "https://creativecommons.org/licenses/by/4.0" },
  { License: "pd", LicenseShortName: "Public domain" },
  { LicenseShortName: "See the description" },
  { License: "cc-by-4.0", LicenseShortName: "CC BY 4.0", LicenseUrl: "https://creativecommons.org/licenses/by/4.0", Restrictions: "personality" },
];

/** Answers for the libraries. Returns false for anything else. */
export async function answerFootage(req, res, url) {
  const json = (status, value) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
  const here = `http://${req.headers.host}/_footage`;
  const [, first] = url.pathname.split("/");
  if (first === "_footage") {
    const name = path.basename(url.pathname);
    // Pexels has sent downloads through another address before.
    if (name.startsWith("moved-")) return res.writeHead(302, { location: `/_footage/${name.slice(6)}` }).end();
    // Wikimedia puts the width of a small version in front.
    const plain = name.replace(/^\d+px-/, "");
    if (!/^(tall|wide)-\d+(-photo)?\.(mp4|jpg|webm)$/.test(plain)) return json(404, {});
    const at = await file(plain);
    const { size } = statSync(at);
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Number(range[2]) : size - 1;
    res.writeHead(range ? 206 : 200, {
      "content-type": name.endsWith("jpg") ? "image/jpeg" : name.endsWith("webm") ? "video/webm" : "video/mp4",
      "content-length": end - start + 1,
      "accept-ranges": "bytes",
      ...(range ? { "content-range": `bytes ${start}-${end}/${size}` } : {}),
    });
    return existsSync(at) && createReadStream(at, { start, end }).pipe(res);
  }
  if (first === "pexels") {
    if (!req.headers.authorization || /wrong/.test(req.headers.authorization)) return json(401, { error: "no key" });
    if (own && url.pathname.startsWith("/pexels/v1/videos/")) {
      const one = async (n) => {
        const [width, height, duration] = await seconds(files[n]);
        return {
          id: 200 + n, width, height, duration: Math.floor(duration), full_res: null, tags: [],
          url: `https://www.pexels.com/video/${files[n].slice(0, -4)}-${200 + n}/`,
          image: `${here}/wide-${n}.jpg`, user: { id: 1, name: PEOPLE[n % 3], url: "https://www.pexels.com/@stand-in" },
          video_files: [{ id: 1, quality: "hd", file_type: "video/mp4", width, height, fps: 30, link: `${here}/wide-${n}.mp4` }],
          video_pictures: [],
        };
      };
      if (!url.pathname.endsWith("/search")) return json(200, await one(Number(url.pathname.split("/").at(-1)) - 200));
      const words = url.searchParams.get("query").toLowerCase().split(/\W+/).filter((w) => w.length > 2);
      const score = (name) => words.filter((w) => name.split(/[-.]/).some((part) => part.startsWith(w.slice(0, 5)))).length;
      const hits = Number(url.searchParams.get("page") ?? 1) > 1 ? [] : files.map((name, n) => ({ n, hits: score(name) })).filter((f) => f.hits > 0);
      hits.sort((a, b) => b.hits - a.hits);
      return json(200, { page: 1, per_page: 24, videos: await Promise.all(hits.map(({ n }) => one(n))) });
    }
    const video = (id) => {
      const tall = id < 200;
      const [width, height] = tall ? [1080, 1920] : [1920, 1080];
      const name = `${tall ? "tall" : "wide"}-${id % 100}`;
      return {
        id, width, height, duration: 3 + (id % 6), full_res: null, tags: [],
        url: `https://www.pexels.com/video/${TITLES[id % 6].replaceAll(" ", "-")}-${id}/`,
        image: `${here}/${name}.jpg`,
        user: { id: 1, name: PEOPLE[id % 3], url: "https://www.pexels.com/@stand-in" },
        video_files: [{ id: 1, quality: "hd", file_type: "video/mp4", width, height, fps: 30, link: `${here}/moved-${name}.mp4` }],
        video_pictures: [],
      };
    };
    if (url.pathname === "/pexels/v1/videos/search") {
      const offset = url.searchParams.get("orientation") === "landscape" ? 200 : 100;
      const page = Number(url.searchParams.get("page") ?? 1);
      return json(200, { page, per_page: 24, videos: found(url.searchParams.get("query"), offset + (page - 1) * 6).map(video) });
    }
    const photo = (id) => {
      const [width, height] = id < 200 ? [4000, 6000] : [6000, 4000];
      const at = `${here}/${id < 200 ? "tall" : "wide"}-${id % 100}-photo.jpg`;
      return {
        id, width, height, url: `https://www.pexels.com/photo/${TITLES[id % 6].replaceAll(" ", "-")}-${id}/`,
        photographer: PEOPLE[id % 3], photographer_url: "https://www.pexels.com/@stand-in", photographer_id: 1,
        avg_color: "#978E82", alt: `A photo of ${TITLES[id % 6]}`, liked: false,
        src: { original: at, large2x: at, large: at, medium: at, small: at, portrait: at, landscape: at, tiny: at },
      };
    };
    if (url.pathname === "/pexels/v1/search") {
      const offset = url.searchParams.get("orientation") === "landscape" ? 200 : 100;
      const page = Number(url.searchParams.get("page") ?? 1);
      return json(200, { page, per_page: 24, photos: found(url.searchParams.get("query"), offset + (page - 1) * 6).map(photo) });
    }
    const id = Number(url.pathname.split("/").at(-1));
    if (url.pathname.startsWith("/pexels/v1/photos/")) return id >= 100 && id < 300 ? json(200, photo(id)) : json(404, { error: "Not Found" });
    return id >= 100 && id < 300 ? json(200, video(id)) : json(404, { error: "Not Found" });
  }
  if (first === "pixabay") {
    if (!url.searchParams.get("key")) return res.writeHead(400).end("[ERROR 400] Invalid or missing API key");
    const id = url.searchParams.get("id");
    const page = Number(url.searchParams.get("page") ?? 1);
    const ids = id ? [Number(id)] : found(url.searchParams.get("q"), 500 + (page - 1) * 6);
    if (url.pathname === "/pixabay/api/") {
      const hits = ids.map((n) => {
        const at = `${here}/wide-${n % 100}-photo.jpg`;
        return {
          id: n, pageURL: `https://pixabay.com/photos/id-${n}/`, type: "photo", tags: TITLES[n % 6].split(" ").join(", "),
          previewURL: at, webformatURL: at, largeImageURL: at, imageWidth: 6000, imageHeight: 4000, user_id: 7, user: "standin",
        };
      });
      return json(200, { total: hits.length, totalHits: hits.length, hits });
    }
    const hits = ids.map((n) => {
      const size = (width, height) => ({ url: `${here}/wide-${n % 100}.mp4`, width, height, size: 1, thumbnail: `${here}/wide-${n % 100}.jpg` });
      return {
        id: n, pageURL: `https://pixabay.com/videos/id-${n}/`, type: "film", tags: TITLES[n % 6].split(" ").join(", "), duration: 3 + (n % 6),
        videos: { large: { url: "", width: 0, height: 0, size: 0, thumbnail: "" }, medium: size(1920, 1080), small: size(1280, 720), tiny: size(960, 540) },
        user_id: 7, user: "standin",
      };
    });
    return json(200, { total: hits.length, totalHits: hits.length, hits });
  }
  if (first === "commons") {
    if (!/^Motivebox\//.test(req.headers["user-agent"] ?? "")) return json(403, { error: "say who you are" });
    const photo = (url.searchParams.get("gsrsearch") ?? "").includes("filetype:bitmap");
    const ids = url.searchParams.has("pageids")
      ? [Number(url.searchParams.get("pageids"))]
      : found(url.searchParams.get("gsrsearch"), (photo ? 1200 : 900) + Math.floor(Number(url.searchParams.get("gsroffset")) / 50) * 6);
    const pages = ids.map((n, i) => {
      const still = n >= 1200;
      const kind = still ? "jpg" : "webm";
      const name = `wide-${n % 100}${still ? "-photo" : ""}.${kind}`;
      const title = `File:${TITLES[n % 6]} ${n}.${kind}`;
      const page = `https://commons.wikimedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`;
      const words = { ...TERMS[n % 6], Artist: `<a href="//commons.wikimedia.org/wiki/User:Stand-in">${PEOPLE[n % 3]}</a>` };
      return {
        pageid: n, ns: 6, title, index: i + 1,
        videoinfo: [{
          url: `${here}/${name}`, descriptionurl: page, size: 1,
          thumburl: `${here}/500px-${name.replace(".webm", ".jpg")}`,
          mime: still ? "image/jpeg" : "video/webm", width: still ? 6000 : 1920, height: still ? 4000 : 1080,
          ...(still ? {} : { duration: 3 }),
          extmetadata: Object.fromEntries(Object.entries(words).map(([key, value]) => [key, { value, source: "commons-desc-page" }])),
          derivatives: still ? [] : [{ src: `${here}/${name}`, type: 'video/webm; codecs="vp8"', transcodekey: "1080p.vp9.webm", width: 1920, height: 1080 }],
        }],
      };
    });
    // The real one answers in the order of the ids.
    return json(200, ids.length ? { batchcomplete: true, query: { pages: pages.reverse() } } : { batchcomplete: true });
  }
  if (first === "nasa") {
    const one = url.searchParams.get("nasa_id");
    const ids = one ? [Number(one.slice(3))] : found(url.searchParams.get("q"), (Number(url.searchParams.get("page") ?? 1) - 1) * 6);
    const items = ids.map((n) => {
      const link = (rel, width, height) => ({ href: `${here}/wide-${n % 100}-photo.jpg`, rel, render: "image", width, height });
      return {
        href: `${here}/collection.json`,
        data: [{ center: "JPL", nasa_id: `PIA${String(n).padStart(5, "0")}`, media_type: "image", title: n % 6 === 1 ? "Crew portrait" : `The Moon ${n}`, description: "A stand-in.", secondary_creator: "NASA/JPL" }],
        links: [link("canonical", 6000, 4000), link("alternate", 1920, 1280), link("preview", 640, 427)],
      };
    });
    return json(200, { collection: { version: "1.1", href: "", items, metadata: { total_hits: items.length } } });
  }
  return false;
}
