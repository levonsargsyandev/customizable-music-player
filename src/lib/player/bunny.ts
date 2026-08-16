import "server-only";

const ZONE = process.env.BUNNY_STORAGE_ZONE;
const REGION = process.env.BUNNY_STORAGE_REGION;
const ACCESS_KEY = process.env.BUNNY_STORAGE_ACCESS_KEY;
const PULL_ZONE_HOSTNAME = process.env.BUNNY_PULL_ZONE_HOSTNAME;

function storageUrl(key: string): string {
  if (!ZONE || !ACCESS_KEY) {
    throw new Error("Missing Bunny env vars: BUNNY_STORAGE_ZONE, BUNNY_STORAGE_ACCESS_KEY");
  }
  const host = REGION ? `${REGION}.storage.bunnycdn.com` : "storage.bunnycdn.com";
  return `https://${host}/${ZONE}/${key}`;
}

export function publicUrl(key: string): string {
  if (!PULL_ZONE_HOSTNAME) {
    throw new Error("Missing Bunny env var: BUNNY_PULL_ZONE_HOSTNAME");
  }
  return `https://${PULL_ZONE_HOSTNAME}/${key}`;
}

async function withRetry(fn: () => Promise<Response>): Promise<Response> {
  const delaysMs = [250, 750];
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fn();
    } catch (err) {
      if (attempt >= delaysMs.length) throw err;
      await new Promise((r) => setTimeout(r, delaysMs[attempt]));
      continue;
    }
    if (res.status < 500) return res;
    if (attempt >= delaysMs.length) return res;
    await new Promise((r) => setTimeout(r, delaysMs[attempt]));
  }
}

export async function bunnyPut(key: string, body: Buffer): Promise<void> {
  const res = await withRetry(() =>
    fetch(storageUrl(key), {
      method: "PUT",
      headers: { AccessKey: ACCESS_KEY!, "Content-Type": "application/octet-stream" },
      body: new Uint8Array(body),
    }),
  );
  if (!res.ok) {
    throw new Error(`Bunny upload failed for ${key}: ${res.status} ${await res.text().catch(() => "")}`);
  }
}

// A trailing "/" on `key` recursively deletes everything under that prefix.
export async function bunnyDelete(key: string): Promise<void> {
  const res = await withRetry(() => fetch(storageUrl(key), { method: "DELETE", headers: { AccessKey: ACCESS_KEY! } }));
  if (!res.ok && res.status !== 404) {
    throw new Error(`Bunny delete failed for ${key}: ${res.status} ${await res.text().catch(() => "")}`);
  }
}
