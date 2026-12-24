// Runs inside the renderer's container: asks it for a short video and checks what comes back.
//   docker compose ... exec -T motivebox-renderer node - < scripts/dev/render-in-container.cjs
const { createHmac } = require("node:crypto");
const { readFileSync } = require("node:fs");
const http = require("node:http");

const narration = "01950100-0000-7000-8000-000000000003";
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
  captions: { style: "word_highlight_pill", safe_bottom_px: 300, words: [] },
  scenes: [
    {
      scene_id: "sc_01",
      template: "hook_title_card",
      start_ms: 0,
      duration_ms: 2000,
      narration_segment: "Does the package work?",
      visual_prompt: "Backdrop",
      camera_motion: "slow_push_in",
      transition_out: "cut",
    },
  ],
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
setTimeout(() => process.exit(1), 240_000);
