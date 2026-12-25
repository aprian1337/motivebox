/** A jump over more letters than this in one step means the path is lost. */
const LONGEST_JUMP = 4;
/** The language comes first in the text and takes about this many letters. */
const OPENING = 6;
const ENDING = 8;

/**
 * Follows the voice through the text: which letter is spoken in each step of the sound. The model
 * weighs every letter for every step, and speech only moves forward.
 */
export function followText(weights: Float32Array, steps: number, letters: number): number[] {
  const score = new Float64Array(steps * letters).fill(-Infinity);
  const from = new Int32Array(steps * letters);
  const weight = (step: number, letter: number) =>
    Math.log(weights[step * letters + letter] + 1e-5);
  for (let letter = 0; letter < Math.min(OPENING, letters); letter += 1) {
    score[letter] = weight(0, letter);
  }
  for (let step = 1; step < steps; step += 1) {
    for (let letter = 0; letter < letters; letter += 1) {
      let best = letter;
      for (let before = letter - 1; before >= Math.max(0, letter - LONGEST_JUMP); before -= 1) {
        if (score[(step - 1) * letters + before] > score[(step - 1) * letters + best])
          best = before;
      }
      score[step * letters + letter] = score[(step - 1) * letters + best] + weight(step, letter);
      from[step * letters + letter] = best;
    }
  }
  let at = letters - 1;
  for (let letter = letters - 1; letter >= Math.max(0, letters - ENDING); letter -= 1) {
    if (score[(steps - 1) * letters + letter] > score[(steps - 1) * letters + at]) at = letter;
  }
  const path = new Array<number>(steps);
  for (let step = steps - 1; step >= 0; step -= 1) {
    path[step] = at;
    at = from[step * letters + at];
  }
  return path;
}

/** The step in which each word starts. */
export function wordSteps(path: number[], starts: number[]): number[] {
  let step = 0;
  return starts.map((start) => {
    while (step < path.length && path[step] < start) step += 1;
    return step;
  });
}
