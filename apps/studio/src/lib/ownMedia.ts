import { useCallback, useEffect, useRef, useState } from "react";
import { studioApi, type JobRecord, type OwnMedia } from "./api.js";
import { t } from "./i18n.js";

const MB = 1024 * 1024;
const MAX_CLIP_MB = 95;
/** Sharp at 1080 by 1920 with room for a camera move. */
const PHOTO_PX = 2560;

export const MEDIA_TYPES = "video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp";

/** A file on its way. */
export interface Upload {
  id: number;
  name: string;
  /** From 0 to 100. */
  sent: number;
  error: string | null;
}

/** Where a single file goes once it is ready. */
export interface MediaTarget {
  sceneId: string;
  shot: number;
}

/**
 * Makes a photo light and upright. Drawing it again also leaves out what the camera wrote into the
 * file, such as the place where it was taken.
 */
async function preparePhoto(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error(t("This browser cannot open the photo. Save it as JPEG first."));
  });
  const scale = Math.min(1, PHOTO_PX / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  // A PNG can be see-through, which JPEG would paint black.
  const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.9));
  if (!blob) throw new Error(t("The photo is too large for this browser."));
  return blob;
}

async function prepare(file: File): Promise<Blob> {
  if (file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name)) {
    return preparePhoto(file);
  }
  if (file.size > MAX_CLIP_MB * MB) {
    throw new Error(
      t("It is {round} MB, the most is {MAXCLIPMB} MB. Cut it shorter or save it in 1080p.", {
        round: Math.round(file.size / MB),
        MAXCLIPMB: MAX_CLIP_MB,
      })
    );
  }
  return file;
}

/** The clips and photos of a project, and the ones that are being uploaded. */
export function useOwnMedia(
  projectId: string | null,
  track: (job: JobRecord, sceneId: string | null) => void
) {
  const [media, setMedia] = useState<OwnMedia[] | null>(null);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const counter = useRef(0);
  const project = useRef(projectId);
  project.current = projectId;

  useEffect(() => {
    setMedia(null);
    setUploads([]);
  }, [projectId]);

  const reload = useCallback(async () => {
    const id = project.current;
    if (!id) return;
    const next = await studioApi.listMedia(id);
    if (project.current === id) setMedia(next);
  }, []);

  const patch = useCallback(
    (id: number, change: Partial<Upload> | null) =>
      setUploads((prev) =>
        prev.flatMap((u) => (u.id !== id ? [u] : change ? [{ ...u, ...change }] : []))
      ),
    []
  );

  /** One after another, so that a slow connection finishes something. Returns the photos. */
  const add = useCallback(
    async (videoId: string, files: File[], target: MediaTarget | null) => {
      const from = project.current;
      const queued = files.map((file) => ({ file, id: ++counter.current }));
      setUploads((prev) => [
        ...prev.filter((u) => !u.error),
        ...queued.map(({ file, id }) => ({ id, name: file.name, sent: 0, error: null })),
      ]);
      const photos: OwnMedia[] = [];
      for (const { file, id } of queued) {
        try {
          const added = await studioApi.addMedia(
            videoId,
            await prepare(file),
            { name: file.name, ...(target ? { scene_id: target.sceneId, shot: target.shot } : {}) },
            (sent) => patch(id, { sent })
          );
          if (added.job) track(added.job, target?.sceneId ?? null);
          if (project.current !== from) continue;
          if (added.media) {
            const photo = added.media;
            photos.push(photo);
            setMedia((prev) => [photo, ...(prev ?? [])]);
          }
          patch(id, null);
        } catch (err) {
          patch(id, { error: err instanceof Error ? err.message : String(err) });
        }
      }
      return photos;
    },
    [patch, track]
  );

  const remove = useCallback(async (assetId: string) => {
    const id = project.current;
    if (!id) return;
    await studioApi.deleteMedia(id, assetId);
    setMedia((prev) => prev?.filter((m) => m.id !== assetId) ?? null);
  }, []);

  return {
    media,
    uploads,
    reload,
    add,
    remove,
    dismiss: (id: number) => patch(id, null),
  };
}
