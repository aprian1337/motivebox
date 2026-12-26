# The video skill of Motivebox

One file for each way to direct an episode (`Direction` in `director.rs`). The mode is settled before the script
is written. After that every step of the AI reads its own section of that one file and nothing of the others, so ten modes
cost no more than one:

| Section | Read by |
| --- | --- |
| Script | the script writer and the editor that reads it again |
| Plan | the scene planner |
| World | who builds what the scenes share |
| Scene | who makes a scene, together with `craft.md`, which holds for all modes |
| Check | the same one, when it looks at the pictures of its scene |

A new mode is a new file with these five sections, a variant in `Direction`, a name and a line in Studio
(`directions.ts`) and an example in `scripts/dev/showcase/directions.mjs`.

## Sources

Written for Motivebox, from what its own videos taught us. The ideas in `craft.md` and `explainer.md` about motion, about one
stage for a whole explanation and about films that look like slides were informed by
[iart-ai/motion-skills](https://github.com/iart-ai/motion-skills), MIT License, Copyright (c) 2026 iart.ai:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
> documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
> rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
> persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice
> and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS
> PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
> MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
> HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
> ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The guides of [lemomo-ai/lemo-opuscar](https://github.com/lemomo-ai/lemo-opuscar) are CC BY-NC 4.0. Motivebox is sold, so
nothing here may be copied or adapted from them without a commercial licence from their owner.
