import React, { useEffect, useState } from "react";
import { Moon, Sun } from "@phosphor-icons/react";
import { Lockup, type ResolvedTheme } from "@motivebox/ui";
import { CopyButton } from "../components/CopyButton.js";
import { studioApi } from "../lib/api.js";
import "../styles/docs.css";

const Code: React.FC<{ title: string; children: string }> = ({ title, children }) => (
  <figure className="docs-code">
    <figcaption>
      {title}
      <CopyButton text={children} label={`Copy: ${title}`} className="docs-copy" />
    </figcaption>
    {/* Long lines scroll, so the keyboard has to reach them. */}
    <pre tabIndex={0}>
      <code>{children}</code>
    </pre>
  </figure>
);

const steps = (base: string) => [
  {
    id: "key",
    title: "Make a key",
    body: (
      <>
        <p>
          Open Workspace in Studio, go to Developers and create a key. You see it once. Keep it on
          your server, never in a web page or an app.
        </p>
        <p>
          A key does what an editor can do in that one workspace. It cannot buy credits, invite
          people or read your AI keys. It stops working when you delete it, or when the person who
          made it leaves the workspace.
        </p>
      </>
    ),
    code: [
      {
        title: "Check that it works",
        text: `export MOTIVEBOX_KEY="mbx_..."

curl ${base}/api/v1/projects \\
  -H "Authorization: Bearer $MOTIVEBOX_KEY"`,
      },
    ],
  },
  {
    id: "episode",
    title: "Add an episode",
    body: (
      <>
        <p>
          An episode belongs to a project and follows one version of its identity: the look, the
          voice and the host. Ask for the newest version, then send a title and a brief.
        </p>
        <p>The length can be 10 seconds to 10 minutes. The shape is 9:16 or 16:9.</p>
      </>
    ),
    code: [
      {
        title: "Which identity to use",
        text: `curl ${base}/api/v1/projects/$PROJECT_ID/identity/latest \\
  -H "Authorization: Bearer $MOTIVEBOX_KEY"`,
      },
      {
        title: "Create the episode",
        text: `curl ${base}/api/v1/videos \\
  -H "Authorization: Bearer $MOTIVEBOX_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "project_id": "'$PROJECT_ID'",
    "identity_version_id": "'$IDENTITY_ID'",
    "title": "Why muscles feel sore",
    "topic_brief": "Why does it hurt two days later?",
    "target_duration_sec": 45,
    "aspect_ratio": "9:16"
  }'`,
      },
    ],
  },
  {
    id: "run",
    title: "Make it",
    body: (
      <>
        <p>
          One request does all that is still missing: sources, script, voice, scenes and the MP4,
          rendered on our servers. Leave out <code>until</code> to stop at the scenes, so that
          somebody can look at them in Studio first.
        </p>
        <p>
          The price is the same as in Studio, step by step. When a step fails, the run ends and says
          why. Start it again and it goes on from there.
        </p>
      </>
    ),
    code: [
      {
        title: "Start a run",
        text: `curl ${base}/api/v1/videos/$VIDEO_ID/runs \\
  -H "Authorization: Bearer $MOTIVEBOX_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "until": "export" }'`,
      },
      {
        title: "The answer",
        text: `{
  "id": "0193f7c2-...",
  "status": "running",
  "stages": ["research", "script", "voice", "scene_plan", "render"],
  "error": null
}`,
      },
    ],
  },
  {
    id: "result",
    title: "Get the video",
    body: (
      <>
        <p>
          Ask how the run is doing every few seconds, or let a webhook tell you. The status is{" "}
          <code>running</code>, <code>succeeded</code>, <code>failed</code> or <code>canceled</code>
          .
        </p>
        <p>
          Afterwards the episode lists its exports, each with a <code>download_url</code>. The
          address works for a short while, so download the file and keep your own copy.
        </p>
      </>
    ),
    code: [
      {
        title: "Follow the run, then fetch the exports",
        text: `curl ${base}/api/v1/videos/$VIDEO_ID/runs/latest \\
  -H "Authorization: Bearer $MOTIVEBOX_KEY"

curl ${base}/api/v1/videos/$VIDEO_ID/production \\
  -H "Authorization: Bearer $MOTIVEBOX_KEY"`,
      },
    ],
  },
  {
    id: "webhooks",
    title: "Hear about it",
    body: (
      <>
        <p>
          Add an address in Studio, next to your keys. Motivebox sends a POST request when a step or
          a run ends: <code>run.succeeded</code>, <code>run.failed</code>, <code>run.canceled</code>
          , and the same three for <code>job</code>. News of a finished export brings its download
          address.
        </p>
        <p>
          Every request is signed. Check the signature before you trust one, and answer with any 2xx
          status within ten seconds. Otherwise we try again six times over about 33 hours. The same
          message can arrive twice, always with the same <code>webhook-id</code>.
        </p>
        <p>
          The signature follows{" "}
          <a href="https://www.standardwebhooks.com" target="_blank" rel="noreferrer">
            Standard Webhooks
          </a>
          , which has libraries for most languages.
        </p>
      </>
    ),
    code: [
      {
        title: "What arrives",
        text: `{
  "type": "job.succeeded",
  "timestamp": "2027-01-12T08:30:00Z",
  "data": {
    "stage": "render",
    "video_id": "0193f7c1-...",
    "export": { "resolution": "1080p", "download_url": "https://..." }
  }
}`,
      },
      {
        title: "Check a signature in Node.js",
        text: `import { createHmac, timingSafeEqual } from "node:crypto";

export function isGenuine(headers, rawBody, secret) {
  const sentAt = Number(headers["webhook-timestamp"]);
  if (Math.abs(Date.now() / 1000 - sentAt) > 300) return false;
  const signed = \`\${headers["webhook-id"]}.\${sentAt}.\${rawBody}\`;
  const key = Buffer.from(secret.slice(6), "base64");
  const ours = createHmac("sha256", key).update(signed).digest();
  const [, sent] = headers["webhook-signature"].split(",");
  const theirs = Buffer.from(sent, "base64");
  return ours.length === theirs.length && timingSafeEqual(ours, theirs);
}`,
      },
    ],
  },
  {
    id: "limits",
    title: "Limits and errors",
    body: (
      <>
        <p>
          A key can send 120 requests a minute. How many episodes are made at the same time, and in
          which resolution, depends on your plan, as it does in Studio.
        </p>
        <dl>
          <dt>400, 422</dt>
          <dd>Something in the request is wrong.</dd>
          <dt>401</dt>
          <dd>The key is missing or was deleted.</dd>
          <dt>402</dt>
          <dd>Not enough credits, or your plan does not include this.</dd>
          <dt>403</dt>
          <dd>A key may not do this. Sign in to Studio.</dd>
          <dt>404</dt>
          <dd>It does not exist in this workspace.</dd>
          <dt>409</dt>
          <dd>The episode is already being made, or it changed in the meantime.</dd>
          <dt>429</dt>
          <dd>Too many requests. Wait a minute.</dd>
        </dl>
      </>
    ),
    code: [
      {
        title: "Most errors explain themselves",
        text: `{
  "code": "conflict",
  "message": "this episode is already being made"
}`,
      },
    ],
  },
];

/** How to make episodes from another program. Public, so it can be read before signing up. */
export const DevelopersPage: React.FC<{
  resolvedTheme: ResolvedTheme;
  onToggleTheme: () => void;
}> = ({ resolvedTheme, onToggleTheme }) => {
  // The demo site has no server behind it, and then there is nothing to call at this address.
  const [live, setLive] = useState(false);
  useEffect(() => {
    studioApi.health().then(
      () => setLive(true),
      () => undefined
    );
  }, []);
  const parts = steps(live ? window.location.origin : "https://studio.example.com");
  return (
    <div className="docs">
      <header className="docs-head">
        <a href="/" aria-label="Motivebox home">
          <Lockup product="API" />
        </a>
        <button
          type="button"
          className="mb-icon-btn"
          aria-label={resolvedTheme === "dark" ? "Use light theme" : "Use dark theme"}
          onClick={onToggleTheme}
        >
          {resolvedTheme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </header>
      <main>
        <div className="docs-intro">
          <h1>Send a brief. Get an episode.</h1>
          <div>
            <p>
              Everything Studio does for an episode, your own program can ask for as well. It uses
              the same workspace, the same look and the same credits.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a href="/studio" className="mb-btn mb-btn-lg mb-btn-primary">
                Open Studio for a key
              </a>
              {live ? (
                <a href="/api/v1/openapi.json" className="mb-btn mb-btn-lg">
                  Every request (OpenAPI)
                </a>
              ) : null}
            </div>
          </div>
        </div>
        <nav aria-label="On this page" className="docs-nav">
          {parts.map(({ id, title }) => (
            <a key={id} href={`#${id}`}>
              {title}
            </a>
          ))}
        </nav>
        {parts.map(({ id, title, body, code }) => (
          <section key={id} id={id} aria-labelledby={`${id}-title`} className="docs-part">
            <div className="docs-text">
              <h2 id={`${id}-title`}>{title}</h2>
              {body}
            </div>
            <div className="grid min-w-0 content-start gap-4">
              {code.map((block) => (
                <Code key={block.title} title={block.title}>
                  {block.text}
                </Code>
              ))}
            </div>
          </section>
        ))}
      </main>
    </div>
  );
};
