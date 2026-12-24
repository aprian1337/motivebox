/**
 * Lets a few pieces of heavy work run at once, in the order they asked. An export asks again for
 * every part, so a short one or an uploaded clip does not wait until a long one is finished.
 */
export class Turns {
  private free: number;
  private waiting: Array<() => void> = [];

  constructor(count: number) {
    this.free = count;
  }

  async take<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (this.free > 0) this.free -= 1;
    else await new Promise<void>((resolve) => this.waiting.push(resolve));
    try {
      signal?.throwIfAborted();
      return await work();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.free += 1;
    }
  }
}
