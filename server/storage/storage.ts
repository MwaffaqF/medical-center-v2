import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, put } from "@vercel/blob";
import { env } from "@/server/env";

/**
 * Image storage behind one interface (ported from Matjari). Keys are always
 * `clinics/{clinicId}/{kind}/{id}.webp`. Drivers:
 *   - vercel-blob: a public Vercel Blob store (production). Needs a connected store: BLOB_STORE_ID
 *     (Vercel's automatic sign-in, preferred) or BLOB_READ_WRITE_TOKEN (older connections).
 *   - local: files under .uploads/, served by the development-only /api/dev-uploads route.
 *   - memory: an in-process map (tests).
 */
export class StorageError extends Error {
  constructor(
    readonly code: "storage_not_configured" | "storage_failed",
    cause?: unknown,
  ) {
    super(code, { cause });
    this.name = "StorageError";
  }
}

export const STORAGE_KINDS = ["logo", "logo_dark", "cover", "gallery", "doctor"] as const;
export type StorageKind = (typeof STORAGE_KINDS)[number];

const memory = new Map<string, { body: Buffer; contentType: string }>();
export const LOCAL_UPLOAD_ROUTE = "/api/dev-uploads/";
const LOCAL_DIR = path.join(process.cwd(), ".uploads");
const MEMORY_ORIGIN = "https://memory.storage.test/";

/** Credentials for the Blob library: none passed when the store uses Vercel's automatic sign-in. */
function blobAuth(): { token?: string } {
  if (env.BLOB_STORE_ID) return {};
  if (env.BLOB_READ_WRITE_TOKEN) return { token: env.BLOB_READ_WRITE_TOKEN };
  throw new StorageError("storage_not_configured");
}

const KEY = /^clinics\/[A-Za-z0-9_-]+\/(logo|logo_dark|cover|gallery|doctor)\/[A-Za-z0-9_-]+\.webp$/;
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** The storage key of one image. Both ids must be plain ids (no slashes or dots). */
export function imageKey(clinicId: string, kind: StorageKind, id: string): string {
  if (!SAFE_ID.test(clinicId) || !SAFE_ID.test(id)) throw new Error("imageKey: invalid id");
  return `clinics/${clinicId}/${kind}/${id}.webp`;
}

function assertKey(key: string): void {
  if (!KEY.test(key)) throw new Error(`invalid storage key: ${key}`);
}

/** Whether `url` is one of this clinic's images in our storage (never a link to anywhere else). */
export function isClinicImageUrl(url: string, clinicId: string): boolean {
  const key = keyFromUrl(url);
  return key !== null && key.startsWith(`clinics/${clinicId}/`);
}

function keyFromUrl(url: string): string | null {
  let key: string | null = null;
  switch (env.STORAGE_DRIVER) {
    case "memory":
      key = url.startsWith(MEMORY_ORIGIN) ? url.slice(MEMORY_ORIGIN.length) : null;
      break;
    case "local":
      key = url.startsWith(LOCAL_UPLOAD_ROUTE) ? url.slice(LOCAL_UPLOAD_ROUTE.length) : null;
      break;
    case "vercel-blob":
      try {
        const parsed = new URL(url);
        if (parsed.protocol === "https:" && parsed.hostname.endsWith(".public.blob.vercel-storage.com") && !parsed.search) key = parsed.pathname.slice(1);
      } catch {
        key = null;
      }
  }
  return key && KEY.test(key) ? key : null;
}

export async function putObject(key: string, body: Buffer, contentType: string): Promise<{ url: string }> {
  assertKey(key);
  switch (env.STORAGE_DRIVER) {
    case "memory":
      memory.set(key, { body, contentType });
      return { url: `${MEMORY_ORIGIN}${key}` };
    case "local": {
      const file = path.join(LOCAL_DIR, key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, body);
      return { url: `${LOCAL_UPLOAD_ROUTE}${key}` };
    }
    case "vercel-blob": {
      const auth = blobAuth();
      try {
        const blob = await put(key, body, {
          access: "public",
          contentType,
          addRandomSuffix: false,
          allowOverwrite: false,
          cacheControlMaxAge: 60 * 60 * 24 * 365,
          ...auth,
        });
        return { url: blob.url };
      } catch (error) {
        throw new StorageError("storage_failed", error);
      }
    }
  }
}

/** Deletes one of our images. Anything that is not one of our image URLs is refused. */
export async function deleteObject(url: string): Promise<void> {
  const key = keyFromUrl(url);
  if (!key) throw new Error("deleteObject: not a platform image URL");
  switch (env.STORAGE_DRIVER) {
    case "memory":
      memory.delete(key);
      return;
    case "local":
      await rm(path.join(LOCAL_DIR, key), { force: true });
      return;
    case "vercel-blob":
      const auth = blobAuth();
      try {
        await del(url, auth);
      } catch (error) {
        throw new StorageError("storage_failed", error);
      }
  }
}

/** Deletes an image we no longer use. A failure only leaves a stray file, so it is logged, not raised. */
export async function deleteObjectQuietly(url: string | null | undefined): Promise<void> {
  if (!url) return;
  try {
    await deleteObject(url);
  } catch (error) {
    console.error("image cleanup failed", error);
  }
}

/** Reads a locally stored file (development route only). */
export async function readLocalObject(key: string): Promise<Buffer | null> {
  if (env.STORAGE_DRIVER !== "local" || !KEY.test(key)) return null;
  try {
    return await readFile(path.join(LOCAL_DIR, key));
  } catch {
    return null;
  }
}

/** Test helper: whether the memory driver holds a key. */
export function memoryHas(key: string): boolean {
  return memory.has(key);
}
