/**
 * Shrinks a photo in the browser before upload (phones take 12 MP photos; Vercel accepts up to 4.5 MB).
 * Returns a JPEG (a PNG with `keepTransparency`, for logos) no larger than `maxEdge` on its longest side; small files pass through unchanged.
 * HEIC and other formats the browser cannot decode are returned as-is (the server rejects them).
 */
export async function downsizeImage(file: File, maxEdge = 2000, keepTransparency = false): Promise<Blob> {
  if (file.size < 600 * 1024 && /^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file;
  }
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, keepTransparency ? "image/png" : "image/jpeg", 0.9));
  return blob ?? file;
}
