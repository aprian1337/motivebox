import type { IdeaBoard, TopicIdea } from "./api.js";

type Ratings = Record<TopicIdea["factors"][number]["kind"], [rating: number, reason: string]>;

const sample = (
  n: number,
  { ratings, ...idea }: Omit<TopicIdea, "factors" | "support"> & { ratings: Ratings },
): IdeaBoard["ideas"][number] => ({
  id: `demo-idea-${n}`,
  job_id: null,
  status: "open",
  video_id: null,
  created_at: "2026-12-24T00:00:00Z",
  idea: {
    ...idea,
    // Each of them has sources from two sites.
    support: "some",
    factors: Object.entries(ratings).map(([kind, [rating, reason]]) => ({
      kind: kind as keyof Ratings,
      rating,
      reason,
    })),
  },
});

const source = (url: string, title: string) => ({
  url,
  title,
  domain: new URL(url).hostname.replace(/^www\./, ""),
  snippet: "",
});

/** Ideas for the demo channel. Every fact was read on the page it links to. */
export const SAMPLE_IDEAS: IdeaBoard = {
  search: null,
  ideas: [
    sample(1, {
      title: "Why the years speed up as you age",
      question:
        "Why does a year feel shorter at forty than it did at ten, and can you slow it down?",
      cover_line: "Where did this year go?",
      hook: "Your brain may file fewer moments every year. That could be why December came so fast.",
      angle:
        "Most videos stop at arithmetic. Show what brain scans found, then what to do about it.",
      fit: "A question about the body that everyone has felt.",
      potential: 70,
      level: "strong",
      ratings: {
        curiosity: [4, "Everyone has said it out loud, and few know why."],
        feeling: [3, "It touches how little time feels left, and offers a way out."],
        usefulness: [2, "One thing to try: more firsts, fewer copies of the same week."],
        demand: [3, "Science magazines and news sites keep explaining it."],
        timing: [2, "The end of a year makes people think about it."],
        room: [2, "Much covered, but rarely with the brain scans."],
      },
      ad_risk: "low",
      ad_note: "An everyday subject that upsets nobody.",
      length_sec: 60,
      shots: [
        "Calendar pages flying past",
        "A child staring at an ant",
        "Brain activity switching",
      ],
      facts: [
        {
          text: "In scans of 577 people aged 18 to 88 who watched the same film, older brains switched between states less often.",
          source: 0,
        },
        {
          text: "The authors think that this may be why time feels faster. It is not proven.",
          source: 0,
        },
        {
          text: "The brain judges time partly by how much happened, so routine weeks shrink.",
          source: 1,
        },
      ],
      sources: [
        source(
          "https://www.livescience.com/health/neuroscience/new-study-reveals-why-time-seems-to-move-faster-the-older-we-get",
          "New study reveals why time seems to move faster the older we get",
        ),
        source(
          "https://www.rnz.co.nz/life/wellbeing/time-seems-to-speed-up-as-we-age-can-it-be-slowed-down",
          "Time seems to speed up as we age. Can it be slowed down?",
        ),
      ],
    }),
    sample(2, {
      title: "Why you fall right before you sleep",
      question: "What is the sudden jolt that wakes you just as you drift off?",
      cover_line: "You were not falling",
      hook: "Seven in ten people fall out of bed without leaving it.",
      angle: "Say plainly that nobody knows for sure, then race the two best theories.",
      fit: "Something the body does to viewers this very night.",
      potential: 69,
      level: "strong",
      ratings: {
        curiosity: [4, "It happened to most viewers and nobody explained it."],
        feeling: [3, "A small fright that turns into relief."],
        usefulness: [2, "It tells people that it is normal and what may set it off."],
        demand: [4, "News, health and science sites all answer this question."],
        timing: [1, "Nothing new, it works in any month."],
        room: [1, "Many videos exist. The race between theories is the new part."],
      },
      ad_risk: "low",
      ad_note: "Harmless, as long as it does not promise a cure.",
      length_sec: 45,
      shots: ["A sleeper jolting awake", "A primate on a branch", "Muscles letting go one by one"],
      facts: [
        { text: "About 70% of people have it at least once.", source: 0 },
        { text: "Around 10% may have it regularly.", source: 1 },
        {
          text: "There is no agreed cause. The fall from a tree is a theory without proof.",
          source: 1,
        },
        { text: "Stress, caffeine and hard exercise may set it off.", source: 0 },
      ],
      sources: [
        source("https://www.mcgill.ca/oss/article/did-you-know/hypnic-jerks", "Hypnic jerks"),
        source(
          "https://www.popsci.com/science/why-do-legs-jerk-when-falling-asleep",
          "What causes you to jolt awake right before falling asleep?",
        ),
      ],
    }),
    sample(3, {
      title: "The doctor who cracked one hand for 50 years",
      question: "Does cracking your knuckles ruin your joints?",
      cover_line: "One hand. 50 years.",
      hook: "A doctor cracked the knuckles of his left hand every day for fifty years, and never the right.",
      angle: "Tell it as a detective story about one stubborn man, not as a health tip.",
      fit: "A body myth with a character in it.",
      potential: 67,
      level: "strong",
      ratings: {
        curiosity: [4, "Two hands, one question, half a century. People stay for the result."],
        feeling: [2, "Amusing more than moving."],
        usefulness: [3, "It settles an argument that families still have."],
        demand: [3, "The myth has its own articles on many science sites."],
        timing: [1, "The study is from 1998, so nothing presses."],
        room: [2, "The myth is worn, the man is not."],
      },
      ad_risk: "low",
      ad_note: "Light and harmless.",
      length_sec: 60,
      shots: ["Two hands side by side", "A tally that reaches 36,500", "A bubble in a joint"],
      facts: [
        {
          text: "Donald Unger cracked his left knuckles at least twice a day, at least 36,500 times.",
          source: 0,
        },
        { text: "He found no arthritis in either hand. The study was not blinded.", source: 0 },
        { text: "The sound most likely comes from a gas bubble in the joint fluid.", source: 1 },
      ],
      sources: [
        source("https://www.scientificamerican.com/article/crack-research/", "Crack research"),
        source(
          "https://theconversation.com/mondays-medical-myth-cracking-your-knuckles-causes-arthritis-2749",
          "Medical myth: cracking your knuckles causes arthritis",
        ),
      ],
    }),
    sample(4, {
      title: "Why your foot falls asleep",
      question: "What happens inside a leg that goes numb and then tingles?",
      cover_line: "Your nerves ran out of power",
      hook: "The tingle is not your foot going numb. It is your foot coming back.",
      angle: "Follow one nerve that loses its power supply and gets it back.",
      fit: "Viewers can feel the answer by sitting on their foot.",
      potential: 54,
      level: "fair",
      ratings: {
        curiosity: [3, "A familiar feeling with a surprising order of events."],
        feeling: [1, "Interesting, but nobody sends it to a friend at midnight."],
        usefulness: [3, "It says when tingling is normal and when to see a doctor."],
        demand: [3, "Clinics and science magazines answer it for the public."],
        timing: [0, "There is no reason to make it now."],
        room: [2, "Most explanations stop at blood and skip the nerve."],
      },
      ad_risk: "medium",
      ad_note: "It touches on medical advice, so keep to what the sources say.",
      length_sec: 45,
      shots: [
        "Someone sitting on their foot",
        "A nerve losing its charge",
        "Signals firing at random",
      ],
      facts: [
        {
          text: "Pressure cuts off blood, so the nerve gets too little oxygen and glucose and stops firing.",
          source: 0,
        },
        {
          text: "When blood returns the nerve fires without a reason. That is the tingle.",
          source: 0,
        },
        { text: "It fades within a couple of minutes after you move.", source: 1 },
      ],
      sources: [
        source(
          "https://www.the-scientist.com/what-causes-the-pins-and-needles-sensation-73518",
          "What causes the pins and needles sensation?",
        ),
        source(
          "https://health.clevelandclinic.org/worry-pins-needles",
          "When to worry about pins and needles",
        ),
      ],
    }),
  ],
};
