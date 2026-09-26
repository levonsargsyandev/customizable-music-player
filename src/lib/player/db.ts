import "server-only";
import type { DocumentSnapshot } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import type { ImageRef, Player, Settings, Track } from "./types";

const PLAYERS_COLLECTION = "players";
const USERS_COLLECTION = "users_indyplayer";

function now() {
  return new Date().toISOString();
}

function playersRef() {
  return getAdminDb().collection(PLAYERS_COLLECTION);
}

function usersRef() {
  return getAdminDb().collection(USERS_COLLECTION);
}

function docToPlayer(doc: DocumentSnapshot): Player {
  const data = doc.data();
  if (!data) throw new Error("Player document has no data");
  return {
    id: doc.id,
    ownerId: data.ownerId ?? null,
    kind: data.kind,
    title: data.title ?? null,
    subtitle: data.subtitle ?? null,
    cover: data.cover ?? null,
    tracks: data.tracks ?? [],
    order: data.order ?? 0,
    downloadEnabled: data.downloadEnabled ?? false,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// Players — every function except getPlayerPublic takes the caller's uid and
// treats "exists but owned by someone else" the same as "doesn't exist", so
// a non-owner can't distinguish a missing player from one they don't own.
// ---------------------------------------------------------------------------

export async function listPlayers(uid: string): Promise<Player[]> {
  const snap = await playersRef().where("ownerId", "==", uid).get();
  return snap.docs.map(docToPlayer).sort((a, b) => a.order - b.order);
}

export async function getPlayer(id: string, uid: string): Promise<Player | null> {
  const doc = await playersRef().doc(id).get();
  if (!doc.exists) return null;
  const player = docToPlayer(doc);
  return player.ownerId === uid ? player : null;
}

// Used only by the public /embed/[playerId] route — no session, no
// ownership check. Anyone with the id can read the player; that's the
// point of an embeddable player.
export async function getPlayerPublic(id: string): Promise<Player | null> {
  const doc = await playersRef().doc(id).get();
  return doc.exists ? docToPlayer(doc) : null;
}

export async function createPlayer(
  uid: string,
  input: { kind: Player["kind"]; title?: string | null; subtitle?: string | null },
): Promise<Player> {
  const existingCount = (await playersRef().where("ownerId", "==", uid).count().get()).data().count;
  const timestamp = now();
  const id = crypto.randomUUID();
  const data: Omit<Player, "id"> = {
    ownerId: uid,
    kind: input.kind,
    title: input.title ?? null,
    subtitle: input.subtitle ?? null,
    cover: null,
    tracks: [],
    order: existingCount,
    downloadEnabled: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await playersRef().doc(id).set(data);
  return { id, ...data };
}

async function mutateOwnedPlayer<T>(
  id: string,
  uid: string,
  notFoundMessage: string,
  mutate: (player: Player) => { data: Record<string, unknown>; result: T },
): Promise<T> {
  return getAdminDb().runTransaction(async (tx) => {
    const ref = playersRef().doc(id);
    const doc = await tx.get(ref);
    if (!doc.exists) throw new Error(notFoundMessage);
    const player = docToPlayer(doc);
    if (player.ownerId !== uid) throw new Error(notFoundMessage);
    const { data, result } = mutate(player);
    tx.update(ref, data);
    return result;
  });
}

export function updatePlayer(
  id: string,
  uid: string,
  patch: Partial<Pick<Player, "title" | "subtitle" | "cover" | "kind" | "downloadEnabled">>,
): Promise<Player> {
  return mutateOwnedPlayer(id, uid, "Player not found", (player) => {
    const updatedAt = now();
    return { data: { ...patch, updatedAt }, result: { ...player, ...patch, updatedAt } };
  });
}

export async function deletePlayer(id: string, uid: string): Promise<Player | null> {
  const ref = playersRef().doc(id);
  const doc = await ref.get();
  if (!doc.exists) return null;
  const player = docToPlayer(doc);
  if (player.ownerId !== uid) return null;
  await ref.delete();
  return player;
}

export async function reorderPlayers(uid: string, order: string[]): Promise<Player[]> {
  const players = await listPlayers(uid);
  const ownedIds = new Set(players.map((p) => p.id));
  const reordered = order.filter((id) => ownedIds.has(id));
  const missing = players.map((p) => p.id).filter((id) => !order.includes(id));
  const finalOrder = [...reordered, ...missing];

  const batch = getAdminDb().batch();
  finalOrder.forEach((id, index) => {
    batch.update(playersRef().doc(id), { order: index });
  });
  await batch.commit();
  return listPlayers(uid);
}

export function addTrack(playerId: string, uid: string, track: Track): Promise<Player> {
  return mutateOwnedPlayer(playerId, uid, "Player not found", (player) => {
    const updatedAt = now();
    const tracks = [...player.tracks, track];
    return { data: { tracks, updatedAt }, result: { ...player, tracks, updatedAt } };
  });
}

export function updateTrack(
  playerId: string,
  trackId: string,
  uid: string,
  patch: Partial<Pick<Track, "title" | "artist" | "cover" | "order">>,
): Promise<Player> {
  return mutateOwnedPlayer(playerId, uid, "Track not found", (player) => {
    const index = player.tracks.findIndex((t) => t.id === trackId);
    if (index === -1) throw new Error("Track not found");
    const updatedAt = now();
    const tracks = player.tracks.map((t, i) => (i === index ? { ...t, ...patch, updatedAt } : t));
    return { data: { tracks, updatedAt }, result: { ...player, tracks, updatedAt } };
  });
}

export function deleteTrack(
  playerId: string,
  trackId: string,
  uid: string,
): Promise<{ player: Player; track: Track | null }> {
  return mutateOwnedPlayer(playerId, uid, "Player not found", (player) => {
    const index = player.tracks.findIndex((t) => t.id === trackId);
    const track = index === -1 ? null : player.tracks[index];
    const updatedAt = now();
    const tracks = index === -1 ? player.tracks : player.tracks.filter((_, i) => i !== index);
    return { data: { tracks, updatedAt }, result: { player: { ...player, tracks, updatedAt }, track } };
  });
}

export function reorderTracks(playerId: string, uid: string, order: string[]): Promise<Player> {
  return mutateOwnedPlayer(playerId, uid, "Player not found", (player) => {
    const byId = new Map(player.tracks.map((t) => [t.id, t]));
    const reordered = order.map((id) => byId.get(id)).filter((t): t is Track => Boolean(t));
    const missing = player.tracks.filter((t) => !order.includes(t.id));
    const updatedAt = now();
    const tracks = [...reordered, ...missing].map((t, i) => ({ ...t, order: i, updatedAt }));
    return { data: { tracks, updatedAt }, result: { ...player, tracks, updatedAt } };
  });
}

// No uid/ownership check — called from the public /embed route, which has
// no session at all. Deliberately doesn't touch `updatedAt`: a play isn't
// a content edit, and bumping it here would make every track look
// "recently edited" just from being listened to.
//
// Tracks live as a plain array on the player doc rather than their own
// subcollection, so this is a full read-modify-write of that array inside
// a transaction (same pattern every other track mutation above uses) —
// not a targeted per-element increment, since Firestore has no atomic
// update path into one element of an array field. Fine at this app's
// scale; would need revisiting under heavy concurrent play traffic on a
// single player.
export async function incrementTrackPlayCount(playerId: string, trackId: string): Promise<void> {
  const ref = playersRef().doc(playerId);
  await getAdminDb().runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    if (!doc.exists) return;
    const player = docToPlayer(doc);
    const index = player.tracks.findIndex((t) => t.id === trackId);
    if (index === -1) return;
    const tracks = player.tracks.map((t, i) => (i === index ? { ...t, playCount: (t.playCount ?? 0) + 1 } : t));
    tx.update(ref, { tracks });
  });
}

// ---------------------------------------------------------------------------
// Per-user settings (replaces the old single global Settings.logo)
// ---------------------------------------------------------------------------

export async function getSettings(uid: string): Promise<Settings> {
  const doc = await usersRef().doc(uid).get();
  return { logo: (doc.data()?.logo as ImageRef | undefined) ?? null };
}

export async function updateSettings(uid: string, patch: { logo: ImageRef | null }): Promise<Settings> {
  await usersRef().doc(uid).set({ logo: patch.logo, updatedAt: now() }, { merge: true });
  return { logo: patch.logo };
}

export async function ensureUserProfile(uid: string, profile: { email: string | null; displayName: string | null; photoURL: string | null }) {
  const ref = usersRef().doc(uid);
  const doc = await ref.get();
  if (doc.exists) {
    await ref.set({ ...profile, updatedAt: now() }, { merge: true });
  } else {
    await ref.set({ ...profile, logo: null, createdAt: now(), updatedAt: now() });
  }
}

// Used only by the public /embed/[playerId] route, to show that specific
// player's owner's logo — there is no visitor session to read "the current
// user's" settings from.
export async function getOwnerLogo(ownerId: string): Promise<ImageRef | null> {
  const doc = await usersRef().doc(ownerId).get();
  return (doc.data()?.logo as ImageRef | undefined) ?? null;
}

// ---------------------------------------------------------------------------
// Invite-only allowlist
// ---------------------------------------------------------------------------

const ALLOWED_EMAILS_COLLECTION = "allowed_emails";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function isEmailAllowed(email: string): Promise<boolean> {
  const doc = await getAdminDb().collection(ALLOWED_EMAILS_COLLECTION).doc(normalizeEmail(email)).get();
  return doc.exists;
}
