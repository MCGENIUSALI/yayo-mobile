import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { rpcFailure, type OrdersFailure } from './serverOrders';

/**
 * Console YA YO (migration 20261208000000_admin_console.sql) : valider boutiques,
 * livreurs et images Premium. La base refuse tout compte qui n'est pas admin.
 */

const OFFLINE: OrdersFailure = { ok: false, code: 'NO_SERVER', message: 'La console demande le serveur YA YO.' };
const NETWORK: OrdersFailure = { ok: false, code: 'NETWORK', message: 'Pas de connexion au serveur YA YO. Vérifie ton réseau puis réessaie.' };
type Result<T> = { ok: true; value: T } | OrdersFailure;

export interface QueueShop {
  id: string;
  name: string;
  handle: string;
  category: string;
  commune: string;
  owner: string;
  phone: string | null;
  email: string | null;
  submitted_at: string | null;
  id_document_path: string | null;
  selfie_path: string | null;
  created_at: string;
}
export interface QueueCourier {
  user_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  transport: string;
  plate: string | null;
  zone: string;
  id_document_path: string | null;
  license_path: string | null;
  created_at: string;
}
export interface QueueLook {
  shop_id: string;
  shop_name: string;
  pending: Record<string, string>;
  published_at: string | null;
}
export interface ReviewQueue {
  shops: QueueShop[];
  couriers: QueueCourier[];
  looks: QueueLook[];
}
export type Decision = 'approved' | 'rejected' | 'suspended';

async function call<T>(c: SupabaseClient | null | undefined, fn: string, args: Record<string, unknown> = {}): Promise<Result<T>> {
  const db = c ?? supabase;
  if (!db) return OFFLINE;
  try {
    const { data, error } = await db.rpc(fn, args);
    if (error) return rpcFailure(error);
    return { ok: true, value: data as T };
  } catch {
    return NETWORK;
  }
}

export const loadReviewQueue = (c?: SupabaseClient | null) => call<ReviewQueue>(c, 'admin_review_queue');
export const decideShop = (shopId: string, status: Decision, note?: string, c?: SupabaseClient | null) =>
  call<null>(c, 'admin_decide_shop', { p_shop: shopId, p_status: status, p_note: note?.trim() || null });
export const decideCourier = (userId: string, status: Decision, c?: SupabaseClient | null) => call<null>(c, 'admin_decide_courier', { p_user: userId, p_status: status });
export const reviewLook = (shopId: string, approve: boolean, c?: SupabaseClient | null) => call<null>(c, 'admin_review_look', { p_shop: shopId, p_approve: approve });

/** Liens temporaires (1 h) vers les pièces du dossier : seuls les admins peuvent les lire. */
export async function signedDocs(paths: (string | null | undefined)[], c?: SupabaseClient | null): Promise<Record<string, string>> {
  const db = c ?? supabase;
  const list = paths.filter((p): p is string => !!p);
  if (!db || list.length === 0) return {};
  try {
    const { data } = await db.storage.from('private').createSignedUrls(list, 3600);
    const out: Record<string, string> = {};
    for (const s of data ?? []) if (s.path && s.signedUrl) out[s.path] = s.signedUrl;
    return out;
  } catch {
    return {};
  }
}

/** Images Premium en attente : elles vivent dans le stockage public « media ». */
export function mediaUrl(path: string, c?: SupabaseClient | null): string {
  const db = c ?? supabase;
  return db ? db.storage.from('media').getPublicUrl(path).data.publicUrl : '';
}
