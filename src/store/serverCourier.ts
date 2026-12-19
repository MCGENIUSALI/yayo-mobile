import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizePhone } from '@/domain/auth';
import {
  docsError,
  isMotorised,
  normalizePlate,
  profileError,
  type CourierDocs,
  type CourierProfile,
  type CourierSpace,
  type CourierStatus,
  type Transport,
} from '@/domain/courier';
import type { Photo } from '@/domain/seller';
import { supabase } from '@/lib/supabase';
import { isFailure, upload } from './serverSeller';

/**
 * Espace livreur en mode serveur (L1 à L3, L12, L14). La base garde le
 * dossier (table couriers) ; YA YO le valide depuis sa console. Le statut ne
 * vient jamais de l'app : pending → « en attente », approved → validé.
 */

export type CourierFailure = { ok: false; code: string; message: string };
export type CourierWrite = { ok: true } | CourierFailure;
const fail = (code: string, message: string): CourierFailure => ({
  ok: false,
  code,
  message,
});
const NETWORK = fail('NETWORK', 'Pas de connexion au serveur YA YO. Vérifie ton réseau puis réessaie.');
const SERVER = fail('SERVER', 'Le serveur YA YO n’a pas pu enregistrer. Réessaie dans un instant.');

function client(c?: SupabaseClient | null): SupabaseClient {
  const x = c ?? supabase;
  if (!x) throw new Error('Supabase non configuré');
  return x;
}

export interface CourierRow {
  user_id: string;
  transport: Transport;
  plate: string | null;
  zone: string;
  payout_phone: string;
  id_document_path: string | null;
  license_path: string | null;
  registration_path?: string | null;
  selfie_path?: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  online: boolean;
  rating: number | string | null;
  created_at: string;
}

const ZONE_SEP = ', ';

/** Statut de la base → étape de l'app. Refusé ou suspendu : pas de missions, le dossier reste « à l'étude ». */
export const courierStatus = (s: CourierRow['status']): CourierStatus => (s === 'approved' ? 'verified' : 'submitted');

export function toCourierSpace(row: CourierRow, signed: Record<string, string> = {}): CourierSpace {
  const doc = (path?: string | null): Photo | undefined => (path ? (signed[path] ?? path) : undefined);
  const docs: CourierDocs = {
    idDoc: doc(row.id_document_path),
    license: doc(row.license_path),
    registration: doc(row.registration_path),
    selfie: doc(row.selfie_path),
  };
  const rating = Number(row.rating ?? 0);
  const status = courierStatus(row.status);
  return {
    accountId: row.user_id,
    status,
    profile: {
      transport: row.transport,
      plate: row.plate ?? '',
      zones: row.zone
        .split(',')
        .map((z) => z.trim())
        .filter(Boolean),
      payoutPhone: row.payout_phone,
    },
    docs: Object.fromEntries(Object.entries(docs).filter(([, v]) => v !== undefined)) as CourierDocs,
    submittedAt: row.created_at,
    verifiedAt: status === 'verified' ? row.created_at : undefined,
    available: status === 'verified' && row.online,
    remittances: [],
    rating: rating > 0 ? rating : undefined,
  };
}

/** Le dossier livreur du compte, ou null s'il n'a jamais été envoyé (L1 reste alors un brouillon sur le téléphone). */
export async function loadCourierSpace(accountId: string, c?: SupabaseClient | null): Promise<CourierSpace | null> {
  const db = client(c);
  // « * » : lit aussi la carte grise et le selfie quand la migration 20261215000000 est appliquée.
  const { data, error } = await db.from('couriers').select('*').eq('user_id', accountId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as CourierRow;
  const paths = [row.id_document_path, row.license_path, row.registration_path, row.selfie_path].filter((p): p is string => !!p);
  const signed: Record<string, string> = {};
  if (paths.length) {
    const { data: urls } = await db.storage.from('private').createSignedUrls(paths, 3600);
    for (const u of urls ?? []) if (u.path && u.signedUrl) signed[u.path] = u.signedUrl;
  }
  return toCourierSpace(row, signed);
}

function profileColumns(p: CourierProfile) {
  return {
    transport: p.transport,
    plate: isMotorised(p.transport) ? normalizePlate(p.plate) : null,
    zone: p.zones.join(ZONE_SEP),
    payout_phone: normalizePhone(p.payoutPhone)!,
  };
}

/** L1 / L14 · Profil et véhicule d'un dossier déjà envoyé. */
export async function saveCourierProfile(accountId: string, profile: CourierProfile, c?: SupabaseClient | null): Promise<CourierWrite> {
  const err = profileError(profile);
  if (err) return fail('INVALID_PROFILE', err);
  try {
    const { error } = await client(c).from('couriers').update(profileColumns(profile)).eq('user_id', accountId);
    return error ? SERVER : { ok: true };
  } catch {
    return NETWORK;
  }
}

const sent = (photo: Photo | undefined, before: Photo | undefined) => photo !== undefined && photo === before;

/**
 * L2 · Pièces envoyées dans le dossier privé du compte, puis dossier créé (ou
 * mis à jour) : il part dans la file de validation de YA YO.
 */
export async function submitCourierDocs(
  accountId: string,
  profile: CourierProfile,
  docs: CourierDocs,
  before: CourierDocs = {},
  exists = false,
  c?: SupabaseClient | null,
): Promise<CourierWrite> {
  const err = profileError(profile) ?? docsError(profile.transport, docs);
  if (err) return fail('INVALID_DOCS', err);
  const db = client(c);
  const t = Date.now().toString(36);
  const paths: Record<string, string | null> = {};
  const files: [keyof CourierDocs, string, string][] = [
    ['idDoc', 'id_document_path', 'piece'],
    ['license', 'license_path', 'permis'],
    ['registration', 'registration_path', 'carte-grise'],
    ['selfie', 'selfie_path', 'selfie'],
  ];
  try {
    const current = exists ? (((await db.from('couriers').select('*').eq('user_id', accountId).maybeSingle()).data ?? {}) as Partial<CourierRow>) : {};
    for (const [key, column, name] of files) {
      const photo = docs[key];
      if (!photo) continue;
      // Une pièce déjà envoyée (lien signé) garde son fichier.
      const kept = (current as Record<string, string | null | undefined>)[column];
      if (sent(photo, before[key]) && kept) {
        paths[column] = kept;
        continue;
      }
      const up = await upload(db, 'private', `${accountId}/courier/${name}-${t}`, photo);
      if (isFailure(up)) return up;
      paths[column] = up;
    }
    const core = {
      ...profileColumns(profile),
      id_document_path: paths.id_document_path ?? null,
      license_path: paths.license_path ?? null,
    };
    const write = exists ? await db.from('couriers').update(core).eq('user_id', accountId) : await db.from('couriers').insert({ user_id: accountId, ...core });
    if (write.error) return SERVER;
    // Carte grise et selfie : colonnes ajoutées par la migration 20261215000000.
    const extra = {
      registration_path: paths.registration_path ?? null,
      selfie_path: paths.selfie_path ?? null,
    };
    if (extra.registration_path || extra.selfie_path) await db.from('couriers').update(extra).eq('user_id', accountId);
    return { ok: true };
  } catch {
    return NETWORK;
  }
}

/** L4 / L12 · Disponible : en ligne, les commandes prêtes qui attendent sont proposées tout de suite. */
export async function setCourierOnline(accountId: string, online: boolean, c?: SupabaseClient | null): Promise<CourierWrite> {
  const db = client(c);
  try {
    const { error } = await db.rpc('courier_set_online', { p_online: online });
    if (!error) return { ok: true };
    if (error.code === 'P0001' && error.hint && error.message) return fail(error.hint, error.message);
    // Base pas encore à jour (fonction absente) : la colonne suffit, la tâche planifiée propose les missions.
    if (error.code === 'PGRST202' || /courier_set_online/.test(error.message ?? '')) {
      const r = await db.from('couriers').update({ online }).eq('user_id', accountId);
      return r.error ? SERVER : { ok: true };
    }
    return SERVER;
  } catch {
    return NETWORK;
  }
}

/** L9 · Photo du lieu, gardée dans le dossier privé du livreur (YA YO la voit). */
export async function uploadIncidentPhoto(accountId: string, orderUuid: string, photo: Photo, c?: SupabaseClient | null): Promise<string | CourierFailure> {
  const up = await upload(client(c), 'private', `${accountId}/incidents/${orderUuid}-${Date.now().toString(36)}`, photo);
  return up;
}
