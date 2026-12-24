// Runs inside the renderer's container: asks it for a short video and checks what comes back.
// VIDEO_SECONDS=60 makes a longer one, to measure a small server.
//   docker compose ... exec -T motivebox-renderer node - < scripts/dev/render-in-container.cjs
const { createHmac } = require("node:crypto");
const { readFileSync } = require("node:fs");
const http = require("node:http");

const narration = "01950100-0000-7000-8000-000000000003";
const scenes = Math.max(1, Math.round(Number(process.env.VIDEO_SECONDS ?? 2) / 5));
const length = Number(process.env.VIDEO_SECONDS ?? 2) * 1000 / scenes;
const document = {
  schema_version: "1.0",
  video_id: "01950100-0000-7000-8000-000000000001",
  identity_version_id: "01950100-0000-7000-8000-000000000002",
  canvas: { width: 1080, height: 1920, fps: 30 },
  style_tokens: {
    preset: "editorial_2d",
    surface_color: "#0E1015",
    brand_accent: "#2850E8",
    highlight_accent: "#E88B28",
    text_primary: "#F4F5F7",
    font_display: "Plus Jakarta Sans",
    font_body: "Inter",
  },
  audio: { narration_asset_id: narration, bgm_duck_db: -22, target_lufs: -14 },
  captions: { style: "word_highlight_pill", safe_bottom_px: 300, words: Array.from({ length: Math.floor((scenes * length) / 400) }, (_, i) => ({ word: `word${i}`, start_ms: i * 400, end_ms: i * 400 + 380 })) },
  scenes: Array.from({ length: scenes }, (_, i) => ({
    scene_id: `sc_${i + 1}`,
    template: i % 2 ? "outro_cta" : "hook_title_card",
    start_ms: i * length,
    duration_ms: length,
    narration_segment: "Does the package work on this server?",
    visual_prompt: "Backdrop",
    camera_motion: "slow_push_in",
    transition_out: i % 2 ? "cut" : "soft_wipe_left",
  })),
};

let bytes = 0;
const here = "http://127.0.0.1:5000";
http
  .createServer(async (req, res) => {
    if (req.method === "GET") return res.end(readFileSync("/app/assets/audio/bgm/editorial-warm.mp3"));
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    res.setHeader("content-type", "application/json");
    res.end('{"active":true}');
    if (req.method === "PUT") bytes = body.length;
    if (req.url === "/done") {
      const news = JSON.parse(body);
      console.log(news.status, news.error_message ?? "", bytes, "bytes in", news.render_duration_ms, "ms");
      const peak = (file) => {
        try {
          return `${Math.round(readFileSync(`/sys/fs/cgroup/${file}`) / 1e6)} MB`;
        } catch {
          return "unknown";
        }
      };
      console.log("most memory", peak("memory.peak"), "most swap", peak("memory.swap.peak"));
      process.exit(news.status === "succeeded" && bytes > 10_000 ? 0 : 1);
    }
  })
  .listen(5000, "127.0.0.1", async () => {
    const body = JSON.stringify({
      job_id: "01950100-0000-7000-8000-000000000005",
      video_id: document.video_id,
      output_asset_id: "01950100-0000-7000-8000-000000000006",
      scene_document: document,
      asset_urls: { [narration]: `${here}/narration.mp3` },
      output_upload_url: `${here}/final.mp4`,
      callback_url: `${here}/done`,
    });
    const signature = createHmac("sha256", process.env.RENDERER_HMAC_SECRET).update(body).digest("hex");
    const resp = await fetch("http://127.0.0.1:4001/render", {
      method: "POST",
      headers: { "x-motivebox-signature": `sha256=${signature}` },
      body,
    });
    console.log(resp.status, await resp.text());
    if (resp.status !== 202) process.exit(1);
  });
setTimeout(() => process.exit(1), 1_500_000);
