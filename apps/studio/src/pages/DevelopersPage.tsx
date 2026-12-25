import React from "react";
import { Moon, Sun } from "@phosphor-icons/react";
import { Lockup, type ResolvedTheme, type ToggleTheme } from "@motivebox/ui";
import { CopyButton } from "../components/CopyButton.js";
import { EXAMPLES, RECEIVER, RUN_SCRIPT, SCRIPT, setUp } from "../content/apiExamples.js";
import { API_ORIGIN, STUDIO_URL } from "../lib/site.js";
import "../styles/docs.css";

const SPEC_URL = `${API_ORIGIN}/api/v1/openapi.json`;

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

const ENDPOINTS: Array<[request: string, what: string]> = [
  ["POST /projects/{id}/ideas", "Researches topics that fit the project. Read them with GET."],
  ["POST /projects/{id}/ideas/{idea}/episode", "Makes an episode from one of those topics."],
  ["PUT /videos/{id}/script", "Replaces the script. The next run records the voice again."],
  ["PUT /videos/{id}/media?name=...", "Uploads your own clip or photo as the raw request body."],
  ["GET /videos/{id}/footage?q=...", "Searches free camera footage with its licences."],
  ["POST /videos/{id}/translations", "Makes the same episode in one of 12 languages."],
  ["POST /videos/{id}/shorts", "Cuts a Short of 12 to 90 seconds from a longer episode."],
  ["GET /videos/{id}/publishing", "Checks an episode before you publish it."],
];

const steps = [
  {
    id: "key",
    title: "Make a key",
    body: (
      <>
        <p>
          Sign in to <a href={STUDIO_URL}>Studio</a>, open Workspace and create a key under
          Developers. Owners and admins can do this. New accounts are by invitation for now.
        </p>
        <p>
          You see the key once. Keep it on your server, never in a web page or an app. If your
          workspace uses its own AI account, connect OpenRouter under Connections first.
        </p>
        <p>
          A key does what an editor can do in that one workspace. It cannot buy credits, invite
          people or read your AI keys. It stops working when you delete it, or when the person who
          made it leaves the workspace.
        </p>
      </>
    ),
    code: [setUp(API_ORIGIN), EXAMPLES.check],
  },
  {
    id: "project",
    title: "Pick a project",
    body: (
      <>
        <p>
          A project is one channel: its language, look, voice and cast. A new one starts with a
          ready look and a host, and you can change both in Studio.
        </p>
        <p>
          Without a <code>language</code> it is Indonesian. The examples read answers with{" "}
          <a href="https://jqlang.org" target="_blank" rel="noreferrer">
            jq
          </a>
          , and each one uses what the ones above it saved.
        </p>
      </>
    ),
    code: [EXAMPLES.createProject, EXAMPLES.firstProject],
  },
  {
    id: "episode",
    title: "Add an episode",
    body: (
      <>
        <p>
          An episode follows one version of the project&apos;s identity: the look, the voice and the
          host. Ask for the newest version, then send a title and a brief.
        </p>
        <p>
          The length can be 10 to 600 seconds, and is 60 when you leave it out. The shape is{" "}
          <code>9:16</code> or <code>16:9</code>.
        </p>
        <p>
          Motivebox chooses how to tell the story. To decide yourself, set a direction:{" "}
          <code>explainer</code>, <code>documentary</code>, <code>case_file</code>,{" "}
          <code>quick_cuts</code>, <code>story</code> or <code>numbers</code>.
        </p>
      </>
    ),
    code: [EXAMPLES.identity, EXAMPLES.episode, EXAMPLES.direction],
  },
  {
    id: "run",
    title: "Make it",
    body: (
      <>
        <p>
          One request does all that is still missing: sources, script, voice, scenes and the MP4,
          rendered on our servers. Send <code>{"{}"}</code> to stop at the scenes, so that somebody
          can look at them in Studio first.
        </p>
        <p>
          The price is the same as in Studio, step by step. The first number is the estimate up to
          the scenes, the second is what you have. The export gets its price once there are scenes.
        </p>
        <p>
          When a step fails, the run ends and says why, and that step costs nothing. Start it again
          and it goes on from there.
        </p>
      </>
    ),
    code: [
      EXAMPLES.prices,
      EXAMPLES.run,
      {
        title: "The answer",
        text: `{
  "id": "0193f7c2-...",
  "video_id": "0193f7c1-...",
  "status": "running",
  "stages": ["research", "script", "voice", "scene_plan", "render"],
  "error": null
}`,
      },
      EXAMPLES.stop,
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
          . <code>stages</code> holds what is left, the current step first.
        </p>
        <p>
          Afterwards the episode lists its exports, the newest first. Each <code>download_url</code>{" "}
          is a path on the same server. It needs no key and works for about 12 hours, so download
          the file and keep your own copy.
        </p>
      </>
    ),
    code: [EXAMPLES.follow, EXAMPLES.download],
  },
  {
    id: "script",
    title: "All in one file",
    body: (
      <p>
        The same steps as one program, from a brief to an MP4 in your folder. It needs Node.js 18 or
        newer and nothing else, and uses the two values from the first step.
      </p>
    ),
    code: [SCRIPT, RUN_SCRIPT],
  },
  {
    id: "webhooks",
    title: "Hear about it",
    body: (
      <>
        <p>
          Add an address in Studio, next to your keys, and copy its secret. It has to be public and
          start with <code>https://</code>. &ldquo;Send a test&rdquo; in its menu shows whether your
          side listens.
        </p>
        <p>
          Motivebox sends a POST request when a step or a run ends: <code>run.succeeded</code>,{" "}
          <code>run.failed</code>, <code>run.canceled</code>, and the same three for{" "}
          <code>job</code>. A job is one step. News of a finished export brings its full download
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
    "job_id": "0193f7c4-...",
    "video_id": "0193f7c1-...",
    "stage": "render",
    "error": null,
    "export": {
      "asset_id": "0193f7c5-...",
      "resolution": "1080p",
      "download_url": "https://..."
    }
  }
}`,
      },
      RECEIVER,
    ],
  },
  {
    id: "more",
    title: "Do more",
    body: (
      <>
        <p>
          These start with <code>/api/v1</code> too. Work that takes a while answers with a job.
          Follow it at <code>GET /jobs/{"{id}"}</code>.
        </p>
        <dl className="docs-list">
          {ENDPOINTS.map(([request, what]) => (
            <React.Fragment key={request}>
              <dt>{request}</dt>
              <dd>{what}</dd>
            </React.Fragment>
          ))}
        </dl>
        <p>
          <a href={SPEC_URL}>The OpenAPI file</a> has every request with its fields. Load it into
          Postman or Insomnia, or make a client from it.
        </p>
      </>
    ),
    code: [EXAMPLES.translate, EXAMPLES.ideas],
  },
  {
    id: "limits",
    title: "Limits and errors",
    body: (
      <>
        <p>
          A key can send 120 requests a minute. A workspace has room for 20 keys and 5 webhook
          addresses. How many episodes are made at the same time, and in which resolution, depends
          on your plan, as it does in Studio.
        </p>
        <dl>
          <dt>400, 422</dt>
          <dd>Something in the request is wrong.</dd>
          <dt>401</dt>
          <dd>The key is missing or was deleted.</dd>
          <dt>402</dt>
          <dd>Not enough credits, your plan does not include this, or the project is archived.</dd>
          <dt>403</dt>
          <dd>A key may not do this. Sign in to Studio.</dd>
          <dt>404</dt>
          <dd>It does not exist in this workspace.</dd>
          <dt>409</dt>
          <dd>The episode is already being made, or it changed in the meantime.</dd>
          <dt>429</dt>
          <dd>Too many requests. Wait a minute.</dd>
          <dt>500, 502</dt>
          <dd>Something broke here or at an AI provider. Try again later.</dd>
        </dl>
      </>
    ),
    code: [
      {
        title: "Most errors explain themselves",
        text: `{
  "code": "conflict",
  "message": "This episode is already being made"
}`,
      },
    ],
  },
];

/** How to make episodes from another program. Public, so it can be read before signing up. */
export const DevelopersPage: React.FC<{
  resolvedTheme: ResolvedTheme;
  onToggleTheme: ToggleTheme;
}> = ({ resolvedTheme, onToggleTheme }) => {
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
              <a href={STUDIO_URL} className="mb-btn mb-btn-lg mb-btn-primary">
                Open Studio for a key
              </a>
              <a href={SPEC_URL} className="mb-btn mb-btn-lg">
                Every request (OpenAPI)
              </a>
            </div>
          </div>
        </div>
        <nav aria-label="On this page" className="docs-nav">
          {steps.map(({ id, title }) => (
            <a key={id} href={`#${id}`}>
              {title}
            </a>
          ))}
        </nav>
        {steps.map(({ id, title, body, code }) => (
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
