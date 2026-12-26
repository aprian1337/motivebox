import React, {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { CHECK_MARK, paintedOn, useGrade, type CustomSceneProps } from "../CustomSceneLayer.js";
import { CustomSceneError } from "../errors.js";
import { factsOf } from "../facts.js";
import { Films } from "../films.js";
import type { FilmFrame } from "../paint.js";
import { inspectOpenScene } from "./inspectOpen.js";
import { CLOSED, OpenProgram } from "./OpenProgram.js";

/**
 * Says that a scene is shown as a picture of one moment. A page can only hold some sixteen WebGL
 * drawings, so a still gives its own back as soon as there is a picture of it.
 */
export const StillContext = React.createContext(false);

/** Drawing without a graphics card may take longer than the usual half a minute. */
const PATIENCE = { timeoutInMilliseconds: 110_000 };
const IDLE_MS = 1500;

/** A scene that brings its own tools. Its code runs in a page of its own, see `OpenProgram`. */
export const OpenSceneLayer: React.FC<CustomSceneProps> = ({
  scene,
  custom,
  styleTokens,
  words,
  assetUrls,
  world,
  before,
  onPicture,
  check = false,
  onError,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const still = useContext(StillContext);
  const holder = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLCanvasElement>(null);
  const grade = useGrade(scene);
  const facts = useMemo(
    () => factsOf(custom, scene, words, styleTokens, { width, height }),
    [custom, scene, words, styleTokens, width, height]
  );
  const options = { custom, facts, style: styleTokens, world, assetUrls, grade };
  const latest = useRef({ options, onError, onPicture });
  latest.current = { options, onError, onPicture };

  const [program, setProgram] = useState<OpenProgram | null>(null);
  /** Counts how often a page was needed again after it was given back. */
  const [again, setAgain] = useState(0);
  const shown = useRef<OpenProgram | null>(null);
  const firstPicture = useRef(() => {});
  const films = useRef<Array<Promise<ImageBitmap> | undefined>>([]);
  const fail = useCallback(
    (err: unknown) => {
      console.warn(`[custom scene ${scene.scene_id}]`, err);
      latest.current.onError();
    },
    [scene.scene_id]
  );

  // A signed link changes with every answer of the server, and the file behind it does not.
  const key = JSON.stringify([custom.code, custom.tools, world, facts, styleTokens, grade]);
  // Before anything else can finish, so that whoever waits for this picture really waits.
  useLayoutEffect(() => {
    const place = holder.current;
    if (!place) return;
    const waiting = delayRender("Setting up the scene", PATIENCE);
    // Until the first picture is there, which others may wait for.
    const done = () => continueRender(waiting);
    firstPicture.current = done;
    let gone = false;
    let made: OpenProgram | null = null;
    OpenProgram.start(place, latest.current.options)
      .then(
        (started) => {
          if (gone) return started.dispose();
          made = started;
          films.current = [];
          setProgram(started);
        },
        (err: unknown) => {
          if (!gone) fail(err);
          done();
        }
      );
    return () => {
      gone = true;
      done();
      // What is on the screen stays until the next one has drawn.
      if (made && shown.current !== made) made.dispose();
    };
  }, [key, again, fail]);
  useEffect(() => () => shown.current?.dispose(), []);

  const show = useCallback(
    async (at: number) => {
      if (!program) return;
      const pictures: Record<number, ImageBitmap> = {};
      const given = [...films.current.entries()];
      for (const [i, film] of given) if (film) pictures[i] = await film;
      const wanted = latest.current.onPicture;
      const drawn = await program.draw({
        t: at / fps,
        pictures,
        snapshot: wanted || still ? 1 : undefined,
      });
      // The page keeps what it got.
      for (const [i, film] of given) {
        if (films.current[i] === film) films.current[i] = undefined;
      }
      if (picture.current && drawn.painted) paintedOn.set(picture.current, drawn.painted);
      const first = shown.current !== program;
      if (first) shown.current?.dispose();
      shown.current = program;
      program.page.style.opacity = "1";
      if (drawn.picture) wanted?.(drawn.picture);
      if (still && drawn.whole && drawn.picture) keep.current(drawn.picture);
      // A browser does not draw a page that was hidden until now at once, and an export would see that.
      if (first && !wanted) await twoFrames();
    },
    [program, fps, still]
  );
  /** While one picture is drawn only the newest wish waits, so a slow scene drops frames. */
  const queue = useRef<{ next?: { run: () => void; drop: () => void } } | null>(null);
  const draw = useCallback(
    (at: number) => {
      const waiting = delayRender("Drawing the scene", PATIENCE);
      const drop = () => continueRender(waiting);
      const run = () => {
        const mine: NonNullable<typeof queue.current> = {};
        queue.current = mine;
        show(at)
          .catch((err: unknown) => {
            // A page that was closed for a newer one is no failure.
            if (!(err instanceof CustomSceneError && err.message === CLOSED)) fail(err);
          })
          .finally(() => {
            if (queue.current === mine) queue.current = null;
            mine.next?.run();
            drop();
            firstPicture.current();
          });
      };
      if (queue.current) {
        queue.current.next?.drop();
        queue.current.next = { run, drop };
      } else {
        run();
      }
    },
    [show, fail]
  );

  /** Shows the picture in place of the page. */
  const idle = useRef(0);
  const keep = useRef((_: ImageBitmap) => {});
  keep.current = (drawn) => {
    const canvas = picture.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    [canvas.width, canvas.height] = [Math.round(width / 2), Math.round(height / 2)];
    ctx.drawImage(drawn, 0, 0, canvas.width, canvas.height);
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => {
      shown.current?.dispose();
      shown.current = null;
      setProgram(null);
    }, IDLE_MS);
  };
  useEffect(() => () => window.clearTimeout(idle.current), []);

  const seen = useRef(frame);
  useLayoutEffect(() => {
    if (program) {
      window.clearTimeout(idle.current);
      draw(frame);
    } else if (seen.current !== frame && shown.current === null && picture.current?.width !== 2) {
      setAgain((n) => n + 1);
    }
    seen.current = frame;
  }, [program, draw, frame]);

  const now = useRef(frame);
  now.current = frame;
  const filmed = useCallback(
    (i: number, { image }: FilmFrame) => {
      films.current[i] = createImageBitmap(image as ImageBitmapSource);
      draw(now.current);
    },
    [draw]
  );

  useEffect(() => {
    if (!check) return;
    const waiting = delayRender("Checking the scene", PATIENCE);
    void inspectOpenScene(latest.current.options)
      .then((problems) => console.log(`${CHECK_MARK}${JSON.stringify(problems)}`))
      .finally(() => continueRender(waiting));
  }, [check]);

  return (
    <AbsoluteFill>
      <Films
        // A new page has none of the pictures yet.
        key={program?.id}
        uses={program?.films ?? []}
        {...{ scene, before, styleTokens, words, assetUrls, world }}
        onFrame={filmed}
      />
      <canvas
        ref={picture}
        data-custom-scene={scene.scene_id}
        width={2}
        height={2}
        style={{ width, height, position: "absolute" }}
      />
      <div ref={holder} style={{ width, height, position: "absolute" }} />
    </AbsoluteFill>
  );
};

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const twoFrames = () => nextFrame().then(nextFrame);
