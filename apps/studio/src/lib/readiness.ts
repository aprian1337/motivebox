import type { Finding, Readiness } from "./api.js";

type Kind = Finding["kind"];

/** Where a finding is put right. */
export type Fix = "scene" | "draw" | "footage" | "script" | "research";

export interface Advice {
  title: string;
  why: string;
  fix?: Fix;
  /** What the button of the fix says. */
  action?: string;
}

const SUBJECTS: Record<NonNullable<Finding["subject"]>, string> = {
  health: "health",
  money: "money",
  law: "law",
  politics: "politics",
  violence: "violence",
  self_harm: "suicide or self-harm",
  drugs: "drugs",
  adult: "sex",
};

/** Subjects that many advertisers stay away from, however well they are told. */
const FEWER_ADS = new Set(["politics", "violence", "self_harm", "drugs", "adult"]);

const share = (finding: Finding) => `${finding.percent ?? 0}%`;
const inScenes = (count: number) => `${count} ${count === 1 ? "scene" : "scenes"}`;

export function adviceFor(finding: Finding): Advice {
  const { scene_ids, other, quotes } = finding;
  const them = other ? `“${other.title}”` : "another episode";
  switch (finding.kind) {
    case "same_words":
      return {
        title: `${share(finding)} of the words are also in ${them}`,
        why: "YouTube does not pay for videos that repeat each other. Tell this one in its own words, or publish only one of the two.",
        fix: "script",
        action: "Change the script",
      };
    case "same_opening":
      return {
        title: `It opens like ${them}`,
        why: "Viewers who saw the other one leave in the first seconds. Another opening line is enough.",
        fix: "script",
        action: "Change the opening",
      };
    case "same_shape":
      return {
        title: `It is built like ${them}`,
        why: "The same kinds of scenes come in the same order. A drawn scene or another layout here and there breaks the template.",
        fix: "draw",
        action: "Draw a scene",
      };
    case "reused_shots":
      return {
        title: `${share(finding)} of it are shots that ${them} shows too`,
        why: "The same footage in many videos looks mass-produced. Swap a few of these shots.",
        fix: "footage",
        action: "Swap the shots",
      };
    case "repeated_shot":
      return {
        title: `One shot comes back ${scene_ids.length} times`,
        why: "Once more can be a choice. More often looks as if the pictures ran out.",
        fix: "footage",
        action: "Swap the shots",
      };
    case "silent_footage":
      return {
        title: `Footage without a word in ${inScenes(scene_ids.length)}`,
        why: "Borrowed footage counts as yours when you explain or show something with it. Say something here, put a headline on it, or cut it shorter.",
        fix: "scene",
        action: "Open the scene",
      };
    case "mostly_footage":
      return {
        title: `${share(finding)} of it is footage, with nothing drawn`,
        why: "A reviewer looks for what you added. One or two drawn scenes that explain the point make it clearly yours.",
        fix: "draw",
        action: "Draw a scene",
      };
    case "held_picture":
      return {
        title: `One picture stays for more than 12 seconds in ${inScenes(scene_ids.length)}`,
        why: "YouTube names slideshows with little story as a reason to turn a channel down. Split the scene or add a shot.",
        fix: "footage",
        action: "Add a shot",
      };
    case "no_licence":
      return {
        title: `No licence on file for ${inScenes(scene_ids.length)}`,
        why: "Nobody can prove that you may use this. Take a clip from the free library, which keeps the proof.",
        fix: "footage",
        action: "Replace it",
      };
    case "own_media":
      return {
        title: `Your own files in ${inScenes(scene_ids.length)}`,
        why: "Only you know whose they are. They have to be made by you, or bought with the right to earn from them.",
      };
    case "no_sources":
      return {
        title: "Nothing says where the facts come from",
        why: "Sources keep mistakes out, and viewers can check them under the video.",
        fix: "research",
        action: "Find sources",
      };
    case "unchecked_figures":
      return {
        title: `${quotes.length === 1 ? "A figure" : "Figures"} the sources do not mention: ${quotes.join(", ")}`,
        why: "It may still be right. Look it up, or leave it out.",
        fix: "script",
        action: "Look at the script",
      };
    case "sensitive": {
      const subject = finding.subject ?? "health";
      return {
        title: `This is about ${SUBJECTS[subject]}`,
        why: FEWER_ADS.has(subject)
          ? "Many advertisers stay away from this subject, so such videos earn less or nothing. Keep pictures and words calm, and give context."
          : "YouTube looks closer at this subject. Keep to what the sources say, and say when someone needs real advice.",
      };
    }
    case "expert_claim":
      return {
        title: `The narrator speaks as an expert${quotes[0] ? `: “${quotes[0]}”` : ""}`,
        why: "YouTube keeps channels out where an AI voice poses as a doctor, a lawyer or an adviser. Say what experts found instead.",
        fix: "script",
        action: "Change the script",
      };
    case "near_ad_breaks":
      return {
        title: "Just short of 8 minutes",
        why: "From 8 minutes on you can place ad breaks inside the video. Only worth it if there is more to tell.",
        fix: "script",
        action: "Open the script",
      };
  }
}

export interface Area {
  name: string;
  /** What it means when nothing was found. */
  clear: string;
  findings: Finding[];
}

const KINDS: Array<{ name: string; kinds: Kind[]; needsScenes?: boolean }> = [
  { name: "Its own story", kinds: ["same_words", "same_opening", "same_shape"] },
  {
    name: "Pictures",
    kinds: [
      "reused_shots",
      "repeated_shot",
      "silent_footage",
      "mostly_footage",
      "held_picture",
      "near_ad_breaks",
    ],
    needsScenes: true,
  },
  { name: "Rights", kinds: ["no_licence", "own_media"], needsScenes: true },
  { name: "Facts", kinds: ["no_sources", "unchecked_figures", "expert_claim"] },
  { name: "Subject", kinds: ["sensitive"] },
];

/** The findings sorted by what they are about. Areas without one say what is fine. */
export function areasOf(readiness: Readiness): Area[] {
  const { compared_with: others, source_count: sources, has_scenes } = readiness;
  const clear: Record<string, string> = {
    "Its own story":
      others === 0
        ? "This is the only episode here, so there is nothing to compare it with yet."
        : `Different from the ${others === 1 ? "other episode" : `${others} other episodes`} in this project.`,
    Pictures: "Every shot has something to say, and none is overused.",
    Rights: "There is a licence or an origin on file for everything on screen.",
    Facts:
      sources === 0
        ? "There is no script yet to check."
        : "Every figure in the script is in the sources that were found.",
    Subject: "Nothing here that YouTube treats with extra care.",
  };
  return KINDS.filter(({ needsScenes }) => has_scenes || !needsScenes).map(({ name, kinds }) => ({
    name,
    clear: clear[name],
    findings: readiness.findings.filter((finding) => kinds.includes(finding.kind)),
  }));
}

/** What is left to do, in one line. */
export function summaryOf({ findings }: Readiness): string {
  const open = findings.filter((f) => !f.accepted);
  const fix = open.filter((f) => f.level === "fix").length;
  const look = open.filter((f) => f.level === "look").length;
  const parts = [fix > 0 ? `${fix} to change` : "", look > 0 ? `${look} to look at` : ""].filter(
    Boolean
  );
  return parts.length > 0 ? parts.join(", ") : "Nothing left to change";
}
