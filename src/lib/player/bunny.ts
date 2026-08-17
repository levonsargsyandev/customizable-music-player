import "server-only";

const ZONE = process.env.BUNNY_STORAGE_ZONE;
const REGION = process.env.BUNNY_STORAGE_REGION;
const ACCESS_KEY = process.env.BUNNY_STORAGE_ACCESS_KEY;
const PULL_ZONE_HOSTNAME = process.env.BUNNY_PULL_ZONE_HOSTNAME;

// A separate, dedicated zone for direct browser->Bunny uploads (see
// tracks/upload-url route) — kept apart from the main zone above so a
// leaked upload credential only threatens transient pre-transcode uploads,
// never the permanent library.
const UPLOAD_ZONE = process.env.BUNNY_UPLOAD_ZONE;
const UPLOAD_REGION = process.env.BUNNY_UPLOAD_REGION;
const UPLOAD_ACCESS_KEY = process.env.BUNNY_UPLOAD_ACCESS_KEY;

function storageUrl(key: string): string {
  if (!ZONE || !ACCESS_KEY) {
    throw new Error("Missing Bunny env vars: BUNNY_STORAGE_ZONE, BUNNY_STORAGE_ACCESS_KEY");
  }
  const host = REGION ? `${REGION}.storage.bunnycdn.com` : "storage.bunnycdn.com";
  return `https://${host}/${ZONE}/${key}`;
}

function stagingKey(uid: string, uploadId: string, ext: string): string {
  return `pending/${uid}/${uploadId}${ext}`;
}

function stagingUrl(key: string): string {
  if (!UPLOAD_ZONE || !UPLOAD_ACCESS_KEY) {
    throw new Error("Missing Bunny env vars: BUNNY_UPLOAD_ZONE, BUNNY_UPLOAD_ACCESS_KEY");
  }
  const host = UPLOAD_REGION ? `${UPLOAD_REGION}.storage.bunnycdn.com` : "storage.bunnycdn.com";
  return `https://${host}/${UPLOAD_ZONE}/${key}`;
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

// Only call from an authenticated route — hands back the staging zone's
// real AccessKey for the browser to PUT directly to Bunny with, bypassing
// Vercel's function body size limit entirely for the big transfer.
export function createStagingUploadTarget(uid: string, ext: string): { uploadId: string; uploadUrl: string; accessKey: string } {
  if (!UPLOAD_ACCESS_KEY) {
    throw new Error("Missing Bunny env var: BUNNY_UPLOAD_ACCESS_KEY");
  }
  const uploadId = crypto.randomUUID();
  return { uploadId, uploadUrl: stagingUrl(stagingKey(uid, uploadId, ext)), accessKey: UPLOAD_ACCESS_KEY };
}

export async function fetchStaging(uid: string, uploadId: string, ext: string): Promise<Buffer> {
  const res = await withRetry(() =>
    fetch(stagingUrl(stagingKey(uid, uploadId, ext)), { headers: { AccessKey: UPLOAD_ACCESS_KEY! } }),
  );
  if (!res.ok) {
    throw new Error(`Staging fetch failed for ${uploadId}: ${res.status} ${await res.text().catch(() => "")}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

export async function deleteStaging(uid: string, uploadId: string, ext: string): Promise<void> {
  const res = await withRetry(() =>
    fetch(stagingUrl(stagingKey(uid, uploadId, ext)), { method: "DELETE", headers: { AccessKey: UPLOAD_ACCESS_KEY! } }),
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Staging delete failed for ${uploadId}: ${res.status} ${await res.text().catch(() => "")}`);
  }
}
