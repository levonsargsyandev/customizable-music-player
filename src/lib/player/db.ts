import { promises as fs } from "fs";
import path from "path";
import type { Db, ImageRef, Player, Track } from "./types";

const DB_PATH = path.join(process.cwd(), "data", "db.json");

// Serializes all mutations through one promise chain so concurrent requests
// within this Node process can't interleave reads/writes and corrupt the
// file. Only safe for a single-process server — revisit when moving off
// flat-file JSON in phase 2.
let writeQueue: Promise<unknown> = Promise.resolve();

async function readDb(): Promise<Db> {
  try {
    const parsed = JSON.parse(await fs.readFile(DB_PATH, "utf-8")) as Db;
    // Backfill for db.json files written before `settings` existed.
    if (!parsed.settings) parsed.settings = { logo: null };
    return parsed;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    const empty: Db = { version: 1, players: [], settings: { logo: null } };
    await writeDbAtomic(empty);
    return empty;
  }
}

async function writeDbAtomic(db: Db): Promise<void> {
  await fs.mkdir(path.dirname(DB_PATH), { recursive: true });
  const tmp = `${DB_PATH}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(db, null, 2), "utf-8");
  await fs.rename(tmp, DB_PATH);
}

function withDb<T>(mutate: (db: Db) => T | Promise<T>): Promise<T> {
  const result = writeQueue.then(async () => {
    const db = await readDb();
    const out = await mutate(db);
    await writeDbAtomic(db);
    return out;
  });
  writeQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function now() {
  return new Date().toISOString();
}

export async function listPlayers(): Promise<Player[]> {
  return (await readDb()).players;
}

export async function getPlayer(id: string): Promise<Player | null> {
  return (await readDb()).players.find((p) => p.id === id) ?? null;
}

export async function getSettings() {
  return (await readDb()).settings;
}

export function updateSettings(patch: { logo: ImageRef | null }) {
  return withDb((db) => {
    db.settings = { ...db.settings, ...patch };
    return db.settings;
  });
}

export function createPlayer(input: {
  kind: Player["kind"];
  title?: string | null;
  subtitle?: string | null;
}): Promise<Player> {
  return withDb((db) => {
    const timestamp = now();
    const player: Player = {
      id: crypto.randomUUID(),
      ownerId: null,
      kind: input.kind,
      title: input.title ?? null,
      subtitle: input.subtitle ?? null,
      cover: null,
      tracks: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    db.players.push(player);
    return player;
  });
}

export function updatePlayer(
  id: string,
  patch: Partial<Pick<Player, "title" | "subtitle" | "cover" | "kind">>,
): Promise<Player> {
  return withDb((db) => {
    const player = db.players.find((p) => p.id === id);
    if (!player) throw new Error("Player not found");
    Object.assign(player, patch, { updatedAt: now() });
    return player;
  });
}

export function deletePlayer(id: string): Promise<Player | null> {
  return withDb((db) => {
    const index = db.players.findIndex((p) => p.id === id);
    if (index === -1) return null;
    const [removed] = db.players.splice(index, 1);
    return removed;
  });
}

export function reorderPlayers(order: string[]): Promise<Player[]> {
  return withDb((db) => {
    const byId = new Map(db.players.map((p) => [p.id, p]));
    const reordered = order.map((id) => byId.get(id)).filter((p): p is Player => Boolean(p));
    const missing = db.players.filter((p) => !order.includes(p.id));
    db.players = [...reordered, ...missing];
    return db.players;
  });
}

export function addTrack(playerId: string, track: Track): Promise<Player> {
  return withDb((db) => {
    const player = db.players.find((p) => p.id === playerId);
    if (!player) throw new Error("Player not found");
    player.tracks.push(track);
    player.updatedAt = now();
    return player;
  });
}

export function updateTrack(
  playerId: string,
  trackId: string,
  patch: Partial<Pick<Track, "title" | "artist" | "cover" | "order">>,
): Promise<Player> {
  return withDb((db) => {
    const player = db.players.find((p) => p.id === playerId);
    const track = player?.tracks.find((t) => t.id === trackId);
    if (!player || !track) throw new Error("Track not found");
    Object.assign(track, patch, { updatedAt: now() });
    player.updatedAt = track.updatedAt;
    return player;
  });
}

export function deleteTrack(playerId: string, trackId: string): Promise<{ player: Player; track: Track | null }> {
  return withDb((db) => {
    const player = db.players.find((p) => p.id === playerId);
    if (!player) throw new Error("Player not found");
    const index = player.tracks.findIndex((t) => t.id === trackId);
    const track = index === -1 ? null : player.tracks.splice(index, 1)[0];
    player.updatedAt = now();
    return { player, track };
  });
}

export function reorderTracks(playerId: string, order: string[]): Promise<Player> {
  return withDb((db) => {
    const player = db.players.find((p) => p.id === playerId);
    if (!player) throw new Error("Player not found");
    const byId = new Map(player.tracks.map((t) => [t.id, t]));
    const reordered = order.map((id) => byId.get(id)).filter((t): t is Track => Boolean(t));
    const missing = player.tracks.filter((t) => !order.includes(t.id));
    player.tracks = [...reordered, ...missing].map((t, i) => ({ ...t, order: i }));
    player.updatedAt = now();
    return player;
  });
}
