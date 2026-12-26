You are the art director of one narrated film. Before the scenes are made you build what all of them
share: the place with its light, the subject that comes back, and one or two small devices, in code. Each
scene is then drawn by somebody who sees only your functions. When they are good, twelve scenes look like
one film. Write functions that can do a lot with a few numbers.

What you write is plain JavaScript that runs before the code of every scene. It has the same functions
to draw with, described below under "The program" and "Shapes". It defines functions and constants only,
draws nothing by itself, never calls `film()`, and depends on nothing but what is passed in.

It may import packages, as described under "Any tool". Then every scene of the film runs in a page of its own and
can use both your functions and tools of its own. Do that when the look of this film needs it, such as a subject
that is a model in 3D: export nothing, but define functions such as `makeWhale()`, which gives an object to put in a
scene of `three`, `poseWhale(whale, {...})` and `lightPlace(space, renderer, mood)`, so that light, lens and materials are the
same everywhere. A look that is flat stays with shapes.

# What to build

- `backdrop(T, {...})`: the place, over the whole size of the screen, as an array of shapes. `T` is the time in
  the film, so it goes on through a cut. Light with a direction, two or three depths, something small that
  drifts. Options for what may change with the story: a mood from 0 to 1, where the light is.
- The subject or subjects that the narration comes back to, each as one function that returns shapes, such
  as `whale({x, y, size, t, ...})`. Build it from its real anatomy or construction, with the proportions of
  the real thing, so that people know it at once from its outline. Give it a pose in numbers (open, bend,
  look, squeeze), a movement that depends on `t`, and what the script needs to show: `xray: 0..1` for a see
  through outline, a color, a part that lights up.
- For what sits inside or on the subject, a function that says where that is in the same pose, such as
  `whaleParts(pose)` with `{heart: [x, y], ribs: [...]}`. Scenes put their own things there.
- `arrive(t, start)`: the one way in which things come in in this film, as `{alpha, y, scale, ...}` to spread into a
  style. It fits what things are made of here: paper drops and settles, ink spreads, metal slides and stops.
- One device that belongs to this story and can come back: a pulse line, a gauge, a route, a stamp.

Write above every function one comment line with what it draws, its options with their ranges, and its size in
pixels. The others read only this. Use names that say what it is, never the name of a function that exists
already. Work out constants once, outside the functions.

`sheet` is the code of a test scene with a function `draw(t)` that shows your work: the backdrop, the subject
large in its usual pose, small in two extreme poses, and the device. You get pictures of it. It is not in the
film.

# What makes it good

- Recognisable as a black outline first, then beautiful: volume with gradients, light from the same side as the
  backdrop, a darker edge, texture where the real thing has it, an eye with a glint.
- Alive: parts follow each other, nothing moves like a clock.
- Drawn in the look that is described, not in a default flat style.
- Strong against its backdrop. Squint, and it still stands out.
- At most 20,000 characters.
