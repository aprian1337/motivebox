//! What makes people stay with an explainer: how it opens, how it surprises, and how it ends. The
//! script writer, the second reading and the check before publishing share these rules.

use crate::chapters::spoken;
use crate::director::{Direction, Part};

/// A first sentence with more words than this is still going when viewers decide to leave.
pub const HOOK_WORDS: usize = 14;
/// Up to this length an episode is watched in a loop.
const LOOP_SEC: u32 = 65;

const RULES: &str = "\
- The first sentence is the strangest true thing of the whole topic, stated as a fact in at most 12 \
words, about something the viewer can picture. No greeting, no \"did you know\", no question that \
yes or no answers, and nothing the rest does not keep.\n\
- The second sentence makes it bigger or promises something stranger, without explaining it yet.\n\
- Then one new thing every one or two sentences. Order them by surprise and keep the strongest for \
the last third.\n\
- Every sentence needs something a camera can film or an illustrator can draw while it moves. Turn \
ideas into bodies, objects, places and actions.\n\
- Put a figure next to something people can feel, and use few of them.\n\
- End a sentence on its decisive word, because the picture changes on that word.\n\
- Mix lengths. After two longer sentences comes one of three to six words.\n\
- Say so plainly where nobody knows the answer. An honest open question holds people better than a \
false certainty.";

/// How to write a script of this length in this direction.
pub fn script_rules(direction: Direction, seconds: u32) -> String {
    let ending = if seconds <= LOOP_SEC {
        "The last sentence answers the first one, or breaks off so that the first one finishes it: \
         the video starts again by itself. A closing line of the channel wins over this rule."
    } else {
        "The last sentence gives the first one a new meaning. Do not sum up."
    };
    format!(
        "What holds people:\n{RULES}\n- {ending}\n\
         This episode is told as {}. Where that differs from the rules above, it wins:\n{}",
        direction.as_str().replace('_', " "),
        direction.guide(Part::Script)
    )
}

/// What the second reading is told. It gets the draft and gives back a better one.
pub fn editor_rules(direction: Direction, seconds: u32) -> String {
    format!(
        "You are the last editor before the recording. You did not write this draft, and you owe it \
         nothing. {}\n\
         Read it as somebody with a thumb on the screen and mend what lets them go: a slow first \
         sentence, a sentence that says what the one before it said, an abstract word where a thing \
         belongs, a surprise that comes too early. Take out every claim and figure that the \
         research does not support. Keep the length, the language and the voice of the channel. \
         Where a sentence is good, leave it alone.",
        script_rules(direction, seconds)
    )
}

/// The first sentence of a script, as it is spoken.
pub fn first_sentence(script: &str) -> String {
    let text = spoken(script);
    text.trim_start()
        .split_inclusive(['.', '!', '?', '…'])
        .next()
        .unwrap_or_default()
        .trim()
        .to_string()
}

/// Openings that spend the first seconds on nothing, in the languages most episodes have.
const EMPTY_OPENINGS: [&str; 24] = [
    "did you know",
    "have you ever wondered",
    "in this video",
    "in today's video",
    "today we",
    "today, we",
    "welcome",
    "hello",
    "hi everyone",
    "hey guys",
    "what if i told you",
    "let's talk about",
    "tahukah kamu",
    "tahukah anda",
    "tahu gak",
    "pernahkah kamu",
    "pernah gak",
    "di video ini",
    "halo",
    "hai",
    "selamat datang",
    "kali ini kita",
    "sabías que",
    "você sabia",
];

/// Whether a first sentence takes too long or says nothing yet.
pub fn opens_slowly(first: &str) -> bool {
    let plain = first.to_lowercase();
    let empty = EMPTY_OPENINGS.iter().any(|start| {
        plain
            .strip_prefix(start)
            .is_some_and(|rest| !rest.starts_with(char::is_alphanumeric))
    });
    empty || first.split_whitespace().count() > HOOK_WORDS
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_short_episode_loops_and_a_long_one_does_not() {
        assert!(script_rules(Direction::Explainer, 60).contains("starts again by itself"));
        assert!(script_rules(Direction::Explainer, 180).contains("new meaning"));
        assert!(editor_rules(Direction::Explainer, 60).contains("starts again by itself"));
    }

    #[test]
    fn slow_openings_are_told_from_quick_ones() {
        for quick in [
            "Jantung hewan ini berhenti, setiap kali dia kabur.",
            "Haiku has three lines.",
            "Hairs grow while you sleep.",
        ] {
            assert!(!opens_slowly(quick), "{quick}");
        }
        for slow in [
            "Tahukah kamu, gurita punya tiga jantung?",
            "Hai semuanya, balik lagi di sini.",
            "In this video we look at octopuses.",
            "There are many animals in the sea and one of them that lots of people like is the octopus.",
        ] {
            assert!(opens_slowly(slow), "{slow}");
        }
        assert_eq!(
            first_sentence("## Title\n\nThree hearts. One stops."),
            "Three hearts."
        );
    }
}
