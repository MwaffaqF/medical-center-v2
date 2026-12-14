import { readLocalObject } from "@/server/storage/storage";

/** Serves locally stored images in development only (STORAGE_DRIVER=local). 404 everywhere else. */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  const body = await readLocalObject(key.join("/"));
  if (!body) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
