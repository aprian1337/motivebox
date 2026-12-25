import type { Finding, Readiness } from "./api.js";
import { t } from "./i18n.js";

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
  self_harm: t("suicide or self-harm"),
  drugs: "drugs",
  adult: "sex",
};

/** Subjects that many advertisers stay away from, however well they are told. */
const FEWER_ADS = new Set(["politics", "violence", "self_harm", "drugs", "adult"]);

const share = (finding: Finding) => `${finding.percent ?? 0}%`;
const inScenes = (count: number) => `${count} ${count === 1 ? t("scene") : t("scenes")}`;

export function adviceFor(finding: Finding): Advice {
  const { scene_ids, other, quotes } = finding;
  const them = other ? `“${other.title}”` : t("another episode");
  switch (finding.kind) {
    case "same_words":
      return {
        title: t("{finding} of the words are also in {them}", { finding: share(finding), them }),
        why: t(
          "YouTube does not pay for videos that repeat each other. Tell this one in its own words, or publish only one of the two."
        ),
        fix: "script",
        action: t("Change the script"),
      };
    case "same_opening":
      return {
        title: t("It opens like {them}", { them }),
        why: t(
          "Viewers who saw the other one leave in the first seconds. Another opening line is enough."
        ),
        fix: "script",
        action: t("Change the opening"),
      };
    case "slow_opening":
      return {
        title: t("The first sentence takes its time"),
        why: t(
          "People decide in the first seconds. Start with the strangest true thing, in at most 14 words and without a greeting. Now it says: “{quote}”",
          { quote: quotes[0] ?? "" }
        ),
        fix: "script",
        action: t("Change the opening"),
      };
    case "still_opening":
      return {
        title: t("Nothing changes in the first seconds"),
        why: t(
          "Cut the first scene shorter, give it a second shot, or let the picture react on its strongest word."
        ),
        fix: "scene",
        action: t("Open the scene"),
      };
    case "same_shape":
      return {
        title: t("It is built like {them}", { them }),
        why: t(
          "The same kinds of scenes come in the same order. A drawn scene or another layout here and there breaks the template."
        ),
        fix: "draw",
        action: t("Draw a scene"),
      };
    case "reused_shots":
      return {
        title: t("{finding} of it are shots that {them} shows too", {
          finding: share(finding),
          them,
        }),
        why: t("The same footage in many videos looks mass-produced. Swap a few of these shots."),
        fix: "footage",
        action: t("Swap the shots"),
      };
    case "repeated_shot":
      return {
        title: t("One shot comes back {sceneids} times", { sceneids: scene_ids.length }),
        why: t("Once more can be a choice. More often looks as if the pictures ran out."),
        fix: "footage",
        action: t("Swap the shots"),
      };
    case "silent_footage":
      return {
        title: t("Footage without a word in {sceneids}", { sceneids: inScenes(scene_ids.length) }),
        why: t(
          "Borrowed footage counts as yours when you explain or show something with it. Say something here, put a headline on it, or cut it shorter."
        ),
        fix: "scene",
        action: t("Open the scene"),
      };
    case "mostly_footage":
      return {
        title: t("{finding} of it is footage, with nothing drawn", { finding: share(finding) }),
        why: t(
          "A reviewer looks for what you added. One or two drawn scenes that explain the point make it clearly yours."
        ),
        fix: "draw",
        action: t("Draw a scene"),
      };
    case "held_picture":
      return {
        title: t("One picture stays for more than 12 seconds in {sceneids}", {
          sceneids: inScenes(scene_ids.length),
        }),
        why: t(
          "YouTube names slideshows with little story as a reason to turn a channel down. Split the scene or add a shot."
        ),
        fix: "footage",
        action: t("Add a shot"),
      };
    case "no_licence":
      return {
        title: t("No licence on file for {sceneids}", { sceneids: inScenes(scene_ids.length) }),
        why: t(
          "Nobody can prove that you may use this. Take a clip from the free library, which keeps the proof."
        ),
        fix: "footage",
        action: t("Replace it"),
      };
    case "own_media":
      return {
        title: t("Your own files in {sceneids}", { sceneids: inScenes(scene_ids.length) }),
        why: t(
          "Only you know whose they are. They have to be made by you, or bought with the right to earn from them."
        ),
      };
    case "no_sources":
      return {
        title: t("Nothing says where the facts come from"),
        why: t("Sources keep mistakes out, and viewers can check them under the video."),
        fix: "research",
        action: t("Find sources"),
      };
    case "unchecked_figures":
      return {
        title: t("{v} the sources do not mention: {join}", {
          v: quotes.length === 1 ? t("A figure") : t("Figures"),
          join: quotes.join(", "),
        }),
        why: t("It may still be right. Look it up, or leave it out."),
        fix: "script",
        action: t("Look at the script"),
      };
    case "sensitive": {
      const subject = finding.subject ?? "health";
      return {
        title: t("This is about {v}", { v: SUBJECTS[subject] }),
        why: FEWER_ADS.has(subject)
          ? t(
              "Many advertisers stay away from this subject, so such videos earn less or nothing. Keep pictures and words calm, and give context."
            )
          : t(
              "YouTube looks closer at this subject. Keep to what the sources say, and say when someone needs real advice."
            ),
      };
    }
    case "expert_claim":
      return {
        title: t("The narrator speaks as an expert{v}", { v: quotes[0] ? `: “${quotes[0]}”` : "" }),
        why: t(
          "YouTube keeps channels out where an AI voice poses as a doctor, a lawyer or an adviser. Say what experts found instead."
        ),
        fix: "script",
        action: t("Change the script"),
      };
    case "near_ad_breaks":
      return {
        title: t("Just short of 8 minutes"),
        why: t(
          "From 8 minutes on you can place ad breaks inside the video. Only worth it if there is more to tell."
        ),
        fix: "script",
        action: t("Open the script"),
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
  { name: t("The first seconds"), kinds: ["slow_opening", "still_opening"] },
  { name: t("Its own story"), kinds: ["same_words", "same_opening", "same_shape"] },
  {
    name: t("Pictures"),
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
  { name: t("Rights"), kinds: ["no_licence", "own_media"], needsScenes: true },
  { name: t("Facts"), kinds: ["no_sources", "unchecked_figures", "expert_claim"] },
  { name: t("Subject"), kinds: ["sensitive"] },
];

/** The findings sorted by what they are about. Areas without one say what is fine. */
export function areasOf(readiness: Readiness): Area[] {
  const { compared_with: others, source_count: sources, has_scenes } = readiness;
  const clear: Record<string, string> = {
    [t("The first seconds")]: t("It opens quickly, and something happens early."),
    [t("Its own story")]:
      others === 0
        ? t("This is the only episode here, so there is nothing to compare it with yet.")
        : t("Different from the {v} in this project.", {
            v: others === 1 ? t("other episode") : t("{others} other episodes", { others }),
          }),
    [t("Pictures")]: t("Every shot has something to say, and none is overused."),
    [t("Rights")]: t("There is a licence or an origin on file for everything on screen."),
    [t("Facts")]:
      sources === 0
        ? t("There is no script yet to check.")
        : t("Every figure in the script is in the sources that were found."),
    [t("Subject")]: t("Nothing here that YouTube treats with extra care."),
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
  const parts = [
    fix > 0 ? t("{fix} to change", { fix }) : "",
    look > 0 ? t("{look} to look at", { look }) : "",
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : t("Nothing left to change");
}
