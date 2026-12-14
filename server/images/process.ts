import "server-only";
import sharp, { type Metadata } from "sharp";
import type { StorageKind } from "@/server/storage/storage";

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Refuse decompression bombs: 40 megapixels is far above any phone photo. */
const LIMIT_INPUT_PIXELS = 40_000_000;

export class ImageError extends Error {
  constructor(readonly code: "image_too_large" | "image_invalid" | "image_too_small") {
    super(code);
    this.name = "ImageError";
  }
}

const ACCEPTED = new Set(["jpeg", "png", "webp", "gif", "avif", "heif"]);

/** Largest box each kind is fitted into (never cropped, never enlarged). */
const BOX: Record<StorageKind, [number, number]> = {
  logo: [800, 400],
  logo_dark: [800, 400],
  cover: [1920, 1080],
  gallery: [1600, 1600],
  doctor: [800, 800],
};

/**
 * Checks an uploaded image and re-encodes it to WebP: turned upright, metadata (such as GPS
 * location) removed, transparency kept for logos.
 */
export async function processImage(input: Buffer, kind: StorageKind): Promise<{ data: Buffer; width: number; height: number }> {
  if (input.byteLength > MAX_UPLOAD_BYTES) throw new ImageError("image_too_large");
  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: false }).metadata(); // header only; size checked below
  } catch {
    throw new ImageError("image_invalid");
  }
  if (!meta.format || !ACCEPTED.has(meta.format)) throw new ImageError("image_invalid");
  if ((meta.width ?? 0) < 64 || (meta.height ?? 0) < 64) throw new ImageError("image_too_small");
  if ((meta.width ?? 0) * (meta.height ?? 0) > LIMIT_INPUT_PIXELS) throw new ImageError("image_too_large");

  const [width, height] = BOX[kind];
  // Doctor photos are cropped square (shown round), keeping the face area; the rest only shrink.
  const pipeline = sharp(input, { failOn: "error", limitInputPixels: LIMIT_INPUT_PIXELS })
    .rotate()
    .resize(width, height, kind === "doctor" ? { fit: "cover", position: "attention", withoutEnlargement: true } : { fit: "inside", withoutEnlargement: true });
  try {
    const { data, info } = await pipeline.webp({ quality: kind === "logo" || kind === "logo_dark" ? 90 : 82 }).toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    throw new ImageError("image_invalid");
  }
}
