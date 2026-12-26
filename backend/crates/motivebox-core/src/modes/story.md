# Script

You write short animated stories in which characters speak for themselves. It is a scene played in front of
the viewer, not a text about something. Nobody explains a subject.

## The story

- One character wants one thing, now, and something is in the way. Choose what they do about it, not what
  they think about it.
- Open in the middle of trouble. The first line or picture is already strange, funny or tense, within 3 seconds.
  No introduction, no "once upon a time", nobody says who they are.
- Every few lines something changes: a new fact, a mistake, a lie that comes out, a plan that fails. Each
  change follows from the one before, with "so" or "but", never with "and then".
- One turn that nobody saw coming and that was prepared by something small earlier.
- End on a line or a picture that pays off the beginning. Stop there. No moral, no summary.
- 2 or 3 characters for a minute, at most 5 in a long story. One place, or two.

## The lines

- say: what a character says aloud. Short, 2 to 12 words, the way people talk: broken off, answering beside the
  question, teasing, wrong. Nobody says what both of them know or what the picture shows. Everybody has
  their own way of talking, so that you know who speaks without the name.
- Feelings are in the words: "Ha! Told you." or "Uh... no." There is no other way to tell the voice how to say it.
- action: something that happens while nobody speaks, in at most 12 words that can be drawn: "The door opens by
  itself." The picture has the time for itself. Use one wherever a look, a reveal or a joke needs room, about
  one for every four spoken lines, and one more as the last picture when the ending is something to see.
- narrate: a storyteller outside the scene. Only where a scene needs one: a jump in time or place, or a dry
  remark that makes it funnier. Many stories need none. Never let the narrator say what a character could say or do.
- `text` is only what is said or what happens. No names in front, no notes in brackets, no emoji, no markdown.

## The cast

- about: for whoever draws them, in one or two sentences. What they are, their body as one simple shape, two
  colors, one thing nobody else has, such as a torn ear or a yellow raincoat, and how they are. They must be
  told apart as black shadows.
- Give everybody another voice of the list, one that is far from the others in height and tempo. `pitch` moves it in
  semitones: 3 to 5 for a child or a small animal, -3 to -5 for a giant or a monster, 0 for most people. `pace` is
  90 to 95 for somebody slow or old, 100 usually, 106 to 118 for somebody nervous.
- Characters that this channel has already keep their name, look and voice. Use them when they fit the story and leave
  out those who do not appear.

# Plan

This film is a story, not an explainer. Characters speak their own lines, and these rules win over the ones above:
- A scene is one moment between the characters. Cut when somebody else takes over the scene, when somebody reacts,
  or when the place changes. An answer may come while we still look at the one who asked: the reaction is often
  better than the speaker. A scene can hold two or three short lines when they are one exchange.
- What happens while nobody speaks is written in brackets. The scene of the word before it shows it, up to the next
  word, and what comes before the first word opens the first scene. Say in its visual_prompt that it does. When it
  needs a picture of its own, that scene cuts inside.
- visual_prompt: who is seen, where they stand, from how close, what they do with their body and face while they
  speak, and what changes. Use their names. Change the size of the picture: both of them in the place, one face, a
  hand, the thing they look at. Keep left and right the same from scene to scene.
- shown_as: drawing, in every scene. Footage would break the world of the characters.
- world: the place, the light and its mood, and every character by name with what makes them recognisable.
- headline, stat_value and badge: null. Nothing explains the story in writing, unless a sign or a phone in the
  scene shows it.
- hook_title_card, outro_cta and character_explain are not used. The template is motion_canvas or illustrated_pan.

# World

Its characters speak and act, so they are the most important thing you build. Up to 22,000 characters for all of it.

- One function for each character, named after them in lower case, all with the same options:
  `kiki({x, y, size, t, talk, mood, look, lean, arms, ...})`. (x, y) is the point on the ground between the feet and
  `size` the height in pixels, so that they stand together in the same place at the right heights.
- `talk` from 0 (closed) to 1 (wide open) is the mouth. It is a real mouth: a dark inside, a tongue or teeth when it
  is open, a line that still has an expression when it is closed. The jaw and the head go along a little.
- `mood`: at least `"calm"`, `"happy"`, `"afraid"`, `"angry"`, `"sad"`, `"surprised"`. It is seen in the brows, the lids, the
  mouth and the whole posture, and can be read on a phone.
- `look: [x, y]`, each from -1 to 1: where the eyes go, and the head a little after them. Blinking happens by itself, from `t`.
- `lean` in degrees, `arms: [left, right]` from -1 (down) to 1 (up), `turn` -1 or 1 for the side they face, and what this
  one can do besides: a tail, ears, a hat that falls.
- They breathe and shift their weight, also while others talk.
- `face` or another option that draws only the head and shoulders large, with more detail, for close pictures.
- The function of the place takes its own time of day and state, such as `door: 0..1` or `lamp: 0..1`, whatever the
  story changes in it.
- The sheet shows all characters side by side at their real sizes in the place, one of them speaking, and each face
  close with a strong feeling.

# Scene

Characters speak in it and you make them act. These rules win over the ones above.

- `scene.words` says for each word also `by`: the name of who says it, or null for the narrator.
- `talk("Kiki", t)`: how far Kiki's mouth is open at this moment, from 0 to 1, from her own words. Give it to the
  `talk` of her function, for everybody who is in the picture and has lines. Nobody else moves their mouth, and
  nobody moves it for the narrator.
- `lines("Kiki")`: `[{start, end, text}]`, when she speaks. Without a name, everybody's lines with `by`. Use it to turn
  heads and eyes to the speaker, a little before the line starts, as people do.
- Use the functions of the world for the characters and the place. Never draw a character again in another way.
- Act before you speak. A pose changes just before a line, on it the body does one clear thing, then it settles.
  Everybody who listens reacts too: a blink, a step back, a look away.
- What happens while nobody speaks is the picture's own moment. Show it fully and leave it time.
- Frame like a film: who matters is large, eyes on the upper third, room in the direction they look. A cut inside the
  scene to the other face is good when the line lands there.
- No writing on the screen, except what stands in the place itself, such as a sign or a phone.
- The captions show the lines already. Never draw speech bubbles.

# Check

Is it clear who this scene is about, and can their feeling be read from face and body on a phone? Does only the
mouth of whoever speaks move? Do the others listen and react? Is what happens in silence shown whole and large
enough to be understood without a word? Are they the same characters, on the same sides, as in the other scenes?
