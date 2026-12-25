/**
 * The code in the developer guide. `scripts/dev/e2e-developers.mjs` runs every example in this order
 * against a real server, in one shell, so keep them runnable. Nothing here may import anything.
 */
export type Example = { title: string; text: string };

export const setUp = (base: string): Example => ({
  title: "Set up your terminal",
  text: `export MOTIVEBOX_URL="${base}"
export MOTIVEBOX_KEY="mbx_..."`,
});

const AUTH = `-H "Authorization: Bearer $MOTIVEBOX_KEY"`;
const JSON_AUTH = `${AUTH} \\
  -H "Content-Type: application/json"`;

export const EXAMPLES = {
  check: {
    title: "Check that it works",
    text: `curl "$MOTIVEBOX_URL/api/v1/projects" \\
  ${AUTH}`,
  },
  createProject: {
    title: "Make a project",
    text: `PROJECT_ID=$(curl -s "$MOTIVEBOX_URL/api/v1/projects" \\
  ${JSON_AUTH} \\
  -d '{
    "name": "Body basics",
    "about": "Short answers to everyday questions about the body",
    "language": "en"
  }' | jq -r .id)`,
  },
  firstProject: {
    title: "Or use one you have",
    text: `PROJECT_ID=$(curl -s "$MOTIVEBOX_URL/api/v1/projects" \\
  ${AUTH} | jq -r '.[0].id')`,
  },
  identity: {
    title: "Which identity to use",
    text: `IDENTITY_ID=$(curl -s "$MOTIVEBOX_URL/api/v1/projects/$PROJECT_ID/identity/latest" \\
  ${AUTH} | jq -r .id)`,
  },
  episode: {
    title: "Create the episode",
    text: `VIDEO_ID=$(curl -s "$MOTIVEBOX_URL/api/v1/videos" \\
  ${JSON_AUTH} \\
  -d '{
    "project_id": "'$PROJECT_ID'",
    "identity_version_id": "'$IDENTITY_ID'",
    "title": "Why muscles feel sore",
    "topic_brief": "Why does it hurt two days later?",
    "target_duration_sec": 45,
    "aspect_ratio": "9:16"
  }' | jq -r .id)`,
  },
  direction: {
    title: "Choose how it is told",
    text: `curl -X PATCH "$MOTIVEBOX_URL/api/v1/videos/$VIDEO_ID" \\
  ${JSON_AUTH} \\
  -d '{ "direction": "documentary" }'`,
  },
  prices: {
    title: "See the price first",
    text: `curl -s "$MOTIVEBOX_URL/api/v1/videos/$VIDEO_ID/prices" \\
  ${AUTH} | jq .whole_episode.credits

curl -s "$MOTIVEBOX_URL/api/v1/billing" \\
  ${AUTH} | jq .wallet.balance`,
  },
  run: {
    title: "Start a run",
    text: `curl "$MOTIVEBOX_URL/api/v1/videos/$VIDEO_ID/runs" \\
  ${JSON_AUTH} \\
  -d '{ "until": "export" }'`,
  },
  follow: {
    title: "Wait until it is done",
    text: `while true; do
  STATUS=$(curl -s "$MOTIVEBOX_URL/api/v1/videos/$VIDEO_ID/runs/latest" \\
    ${AUTH} | jq -r .status)
  echo "$STATUS"
  [ "$STATUS" = "running" ] || break
  sleep 5
done`,
  },
  download: {
    title: "Download the newest export",
    text: `FILE=$(curl -s "$MOTIVEBOX_URL/api/v1/videos/$VIDEO_ID/production" \\
  ${AUTH} | jq -r '.exports[0].download_url')

curl -o episode.mp4 "$MOTIVEBOX_URL$FILE"`,
  },
  translate: {
    title: "The same episode in Spanish",
    text: `SPANISH_ID=$(curl -s "$MOTIVEBOX_URL/api/v1/videos/$VIDEO_ID/translations" \\
  ${JSON_AUTH} \\
  -d '{ "language": "es" }' | jq -r .video.id)`,
  },
  ideas: {
    title: "Look for topics",
    text: `curl "$MOTIVEBOX_URL/api/v1/projects/$PROJECT_ID/ideas" \\
  ${JSON_AUTH} \\
  -d '{ "wish": "questions people ask after a workout" }'`,
  },
  stop: {
    title: "Stop a run",
    text: `curl -X DELETE "$MOTIVEBOX_URL/api/v1/videos/$VIDEO_ID/runs/latest" \\
  ${AUTH}`,
  },
} satisfies Record<string, Example>;

/** From a brief to an MP4 in one file. Needs Node.js 18 or newer and nothing else. */
export const SCRIPT: Example = {
  title: "make-episode.mjs",
  text: `import { writeFile } from "node:fs/promises";

const { MOTIVEBOX_URL, MOTIVEBOX_KEY } = process.env;
const [title, brief] = process.argv.slice(2);

async function api(method, path, body) {
  const answer = await fetch(\`\${MOTIVEBOX_URL}/api/v1\${path}\`, {
    method,
    headers: {
      authorization: \`Bearer \${MOTIVEBOX_KEY}\`,
      "content-type": "application/json",
    },
    body: body && JSON.stringify(body),
  });
  if (!answer.ok) throw new Error(\`\${answer.status} \${await answer.text()}\`);
  return answer.json();
}

const [project] = await api("GET", "/projects");
if (!project) throw new Error("Make a project first");
const identity = await api("GET", \`/projects/\${project.id}/identity/latest\`);
const video = await api("POST", "/videos", {
  project_id: project.id,
  identity_version_id: identity.id,
  title,
  topic_brief: brief,
  target_duration_sec: 45,
});

let run = await api("POST", \`/videos/\${video.id}/runs\`, { until: "export" });
while (run.status === "running") {
  console.log("Now:", run.stages[0]);
  await new Promise((resolve) => setTimeout(resolve, 5000));
  run = await api("GET", \`/videos/\${video.id}/runs/latest\`);
}
if (run.status !== "succeeded") throw new Error(run.error ?? run.status);

const { exports } = await api("GET", \`/videos/\${video.id}/production\`);
const file = await fetch(MOTIVEBOX_URL + exports[0].download_url);
await writeFile("episode.mp4", Buffer.from(await file.arrayBuffer()));
console.log("Saved episode.mp4");`,
};

export const RUN_SCRIPT: Example = {
  title: "Run it",
  text: `node make-episode.mjs "Why we yawn" "Why is yawning contagious?"`,
};

/** A whole receiver. Checks the signature before it reads the news. */
export const RECEIVER: Example = {
  title: "receive.mjs",
  text: `import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const secret = process.env.MOTIVEBOX_WEBHOOK_SECRET; // whsec_...

function isGenuine(headers, rawBody) {
  const sentAt = Number(headers["webhook-timestamp"]);
  // Also refuses a missing time.
  if (!(Math.abs(Date.now() / 1000 - sentAt) < 300)) return false;
  const signed = \`\${headers["webhook-id"]}.\${sentAt}.\${rawBody}\`;
  const key = Buffer.from(secret.slice(6), "base64");
  const ours = createHmac("sha256", key).update(signed).digest();
  const [, sent = ""] = (headers["webhook-signature"] ?? "").split(",");
  const theirs = Buffer.from(sent, "base64");
  return ours.length === theirs.length && timingSafeEqual(ours, theirs);
}

createServer(async (request, response) => {
  let body = "";
  request.setEncoding("utf8");
  for await (const part of request) body += part;
  if (!isGenuine(request.headers, body)) return response.writeHead(400).end();
  response.end("ok");
  const { type, data } = JSON.parse(body);
  console.log(type, data.export?.download_url ?? "");
}).listen(process.env.PORT ?? 3000);`,
};
