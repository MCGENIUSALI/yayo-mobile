import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { rpcFailure, type OrdersFailure } from './serverOrders';
import type { ServerRules } from './serverRules';

/**
 * US-33 · Apparence Premium de la boutique (migration 20261204000000_premium_look.sql).
 * Le cadre est fixé par YA YO : 6 couleurs, slogan de 60 caractères, 3 vedettes,
 * « Tous les produits » toujours en dernier. La base vérifie tout à la
 * publication ; l'app garde le brouillon entre SV21, SV22 et SV23.
 */

export type AccentKey = 'orange' | 'blue' | 'green' | 'red' | 'violet' | 'black';
/** Les 6 couleurs YA YO du Figma (SV21). */
export const ACCENTS: { key: AccentKey; label: string; hex: string }[] = [
  { key: 'orange', label: 'Orange', hex: '#fb7800' },
  { key: 'blue', label: 'Bleu', hex: '#1f7ae0' },
  { key: 'green', label: 'Vert', hex: '#00957a' },
  { key: 'red', label: 'Rouge', hex: '#e5372f' },
  { key: 'violet', label: 'Violet', hex: '#7c3aed' },
  { key: 'black', label: 'Noir', hex: '#0a0a0b' },
];
export const accentHex = (k: string | undefined) => ACCENTS.find((a) => a.key === k)?.hex ?? ACCENTS[0]!.hex;

export type SectionKey = 'featured' | 'collections' | 'reviews';
export const SECTION_LABEL: Record<SectionKey, string> = { featured: 'Vedettes', collections: 'Collections', reviews: 'Avis clients' };
export const SLOGAN_MAX = 60;
export const FEATURED_MAX = 3;

/** Brouillon édité dans SV21–SV22 : images en URI locale tant qu'elles ne sont pas envoyées. */
export interface LookDraft {
  banner?: string;
  logo?: string;
  accent: AccentKey;
  slogan: string;
  featured: string[];
  sections: SectionKey[];
  hidden: SectionKey[];
  /** false : apparence standard (réglages gardés). */
  visible?: boolean;
}
export const EMPTY_LOOK: LookDraft = { accent: 'orange', slogan: '', featured: [], sections: ['featured', 'collections', 'reviews'], hidden: [] };

export interface MyLook {
  premiumUntil: string | null;
  active: boolean;
  /** Le mois offert a déjà servi. */
  trialUsed?: boolean;
  /** Boutique validée et dans une catégorie de lancement (Mode d'abord). */
  eligible?: boolean;
  look: LookDraft | null;
}

export interface ShopReview {
  rating: number;
  comment: string | null;
  at: string;
}
export interface ShopLook {
  banner?: string;
  accent: AccentKey;
  slogan?: string;
  featured: string[];
  /** Sections visibles, dans l'ordre choisi ; « Tous les produits » vient après. */
  sections: SectionKey[];
  reviews: ShopReview[];
}

/** Offre visible des vendeurs quand YA YO l'ouvre (premium_enabled) ; une boutique déjà Premium garde l'accès. */
export const premiumOpen = (rules: ServerRules | null) => rules?.premium_enabled === true;
/** Prix fixé par YA YO, ou null (« Prix à fixer ») : on ne l'invente pas. */
export function premiumPrice(rules: ServerRules | null): { month: number | null; year: number | null } {
  const n = (v: unknown) => (typeof v === 'number' && v > 0 ? v : null);
  return { month: n(rules?.premium_price_usd_month), year: n(rules?.premium_price_usd_year) };
}

type Result<T> = { ok: true; value: T } | OrdersFailure;
const OFFLINE: OrdersFailure = { ok: false, code: 'NO_SERVER', message: 'L’apparence Premium demande le serveur YA YO.' };
const NETWORK: OrdersFailure = { ok: false, code: 'NETWORK', message: 'Pas de connexion au serveur YA YO. Vérifie ton réseau puis réessaie.' };
const UPLOAD: OrdersFailure = { ok: false, code: 'UPLOAD', message: 'L’image n’a pas pu être envoyée. Vérifie ton réseau puis réessaie.' };

async function rpc<T>(db: SupabaseClient | null, fn: string, args: Record<string, unknown> = {}): Promise<Result<T>> {
  if (!db) return OFFLINE;
  try {
    const { data, error } = await db.rpc(fn, args);
    if (error) return rpcFailure(error);
    return { ok: true, value: data as T };
  } catch {
    return NETWORK;
  }
}

const MEDIA_MARK = '/storage/v1/object/public/media/';
const pathOf = (url: string | undefined) => {
  if (!url) return null;
  const i = url.indexOf(MEDIA_MARK);
  return i >= 0 ? decodeURIComponent(url.slice(i + MEDIA_MARK.length).split('?')[0]!) : null;
};
const publicUrl = (db: SupabaseClient, path: string | null | undefined) => (path ? db.storage.from('media').getPublicUrl(path).data.publicUrl : undefined);

interface LookRow {
  banner_path: string | null;
  accent: AccentKey;
  slogan: string | null;
  featured: string[];
  sections: SectionKey[];
  hidden?: SectionKey[];
  visible?: boolean;
}

export function toDraft(row: LookRow | null, url: (p: string | null) => string | undefined): LookDraft | null {
  if (!row) return null;
  return {
    banner: url(row.banner_path),
    accent: row.accent,
    slogan: row.slogan ?? '',
    featured: row.featured ?? [],
    sections: row.sections?.length === 3 ? row.sections : EMPTY_LOOK.sections,
    hidden: row.hidden ?? [],
    visible: row.visible !== false,
  };
}

interface MyLookRow {
  premium_until: string | null;
  active: boolean;
  trial_used?: boolean;
  eligible?: boolean;
  look: LookRow | null;
}
const toMine = (db: SupabaseClient, r: MyLookRow): MyLook => ({
  premiumUntil: r.premium_until,
  active: r.active,
  trialUsed: r.trial_used,
  eligible: r.eligible,
  look: toDraft(r.look, (p) => publicUrl(db, p)),
});

/** SV19 · Essayer Premium : premier mois offert (une fois). */
export async function startPremiumTrial(c?: SupabaseClient | null): Promise<Result<MyLook>> {
  const db = c ?? supabase;
  const r = await rpc<MyLookRow>(db, 'start_premium_trial');
  if (!r.ok || !db) return r.ok ? OFFLINE : r;
  loadedFor = toMine(db, r.value);
  resetDraft(loadedFor.look);
  return { ok: true, value: loadedFor };
}

export async function loadMyLook(c?: SupabaseClient | null): Promise<Result<MyLook | null>> {
  const db = c ?? supabase;
  const r = await rpc<MyLookRow | null>(db, 'my_look');
  if (!r.ok || !r.value || !db) return r.ok ? { ok: true, value: null } : r;
  return { ok: true, value: toMine(db, r.value) };
}

/** Une image déjà sur YA YO garde son chemin ; une image choisie sur le téléphone est envoyée dans le dossier du vendeur. */
async function ensureUploaded(db: SupabaseClient, uri: string | undefined, name: string): Promise<string | null | OrdersFailure> {
  if (!uri) return null;
  const known = pathOf(uri);
  if (known) return known;
  try {
    const { data } = await db.auth.getUser();
    const me = data.user?.id;
    if (!me) return { ok: false, code: 'NOT_SIGNED_IN', message: 'Connecte-toi pour publier.' };
    const body = await (await fetch(uri)).arrayBuffer();
    const png = uri.split('?')[0]!.toLowerCase().endsWith('.png');
    const path = `${me}/${name}-${Date.now().toString(36)}.${png ? 'png' : 'jpg'}`;
    const { error } = await db.storage.from('media').upload(path, body, { contentType: png ? 'image/png' : 'image/jpeg', upsert: true });
    return error ? UPLOAD : path;
  } catch {
    return UPLOAD;
  }
}
const failed = (x: unknown): x is OrdersFailure => typeof x === 'object' && x !== null && (x as { ok?: boolean }).ok === false;

/** SV23 · Publier les changements. */
export async function publishLook(d: LookDraft, c?: SupabaseClient | null): Promise<Result<MyLook | null>> {
  const db = c ?? supabase;
  if (!db) return OFFLINE;
  const banner = await ensureUploaded(db, d.banner, 'banner');
  if (failed(banner)) return banner;
  const logo = d.logo ? await ensureUploaded(db, d.logo, 'logo') : null;
  if (failed(logo)) return logo;
  const r = await rpc<MyLookRow>(db, 'publish_look', {
    p_look: { banner_path: banner, logo_path: logo, accent: d.accent, slogan: d.slogan.trim(), featured: d.featured, sections: d.sections, hidden: d.hidden },
  });
  if (!r.ok) return r;
  return { ok: true, value: toMine(db, r.value) };
}

/** Ma boutique · Revenir à l'apparence standard. */
export async function hideLook(c?: SupabaseClient | null): Promise<Result<null>> {
  const r = await rpc<unknown>(c ?? supabase, 'hide_look');
  if (!r.ok) return r;
  loadedFor = null;
  return { ok: true, value: null };
}

/** B5b : null si la boutique n'est pas Premium (page standard). */
export async function loadShopLook(shopId: string, c?: SupabaseClient | null): Promise<ShopLook | null> {
  const db = c ?? supabase;
  const r = await rpc<(LookRow & { reviews: ShopReview[] }) | null>(db, 'shop_look', { p_shop: shopId });
  if (!r.ok || !r.value || !db) return null;
  return lookFromRow(r.value, (p) => publicUrl(db, p));
}

export function lookFromRow(row: LookRow & { reviews?: ShopReview[] }, url: (p: string | null) => string | undefined): ShopLook {
  const hidden = new Set(row.hidden ?? []);
  return {
    banner: url(row.banner_path),
    accent: row.accent,
    slogan: row.slogan ?? undefined,
    featured: row.featured ?? [],
    sections: (row.sections ?? EMPTY_LOOK.sections).filter((s) => !hidden.has(s)),
    reviews: row.reviews ?? [],
  };
}

/* ---------- Brouillon partagé entre SV21, SV22 et SV23 ---------- */

let draft: LookDraft = EMPTY_LOOK;
export const getDraft = () => draft;
export const setDraft = (patch: Partial<LookDraft>) => {
  draft = { ...draft, ...patch };
  return draft;
};
export const resetDraft = (d: LookDraft | null) => {
  draft = d ?? EMPTY_LOOK;
  return draft;
};

/** SV22 : ajoute ou retire une vedette (3 au plus). */
export function toggleFeatured(list: string[], id: string): string[] {
  if (list.includes(id)) return list.filter((x) => x !== id);
  return list.length >= FEATURED_MAX ? list : [...list, id];
}
/** SV22 : déplace une section d'un cran (« Tous les produits » reste en dernier, hors liste). */
export function moveSection(list: SectionKey[], key: SectionKey, by: -1 | 1): SectionKey[] {
  const i = list.indexOf(key);
  const j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

/* ---------- Hook des écrans vendeur ---------- */

let loadedFor: MyLook | null = null;
export const forgetMyLook = () => {
  loadedFor = null;
};

export type MyLookState = { status: 'loading' } | { status: 'ready'; mine: MyLook } | { status: 'error'; message: string };

/** SV21–SV23 : lit Premium et l'apparence publiée une fois, puis garde le brouillon. */
export function useLookDraft(): [MyLookState, LookDraft, (patch: Partial<LookDraft>) => void] {
  const [state, setState] = useState<MyLookState>(loadedFor ? { status: 'ready', mine: loadedFor } : { status: 'loading' });
  const [d, setD] = useState<LookDraft>(getDraft());
  useEffect(() => {
    if (loadedFor) return;
    let live = true;
    void loadMyLook().then((r) => {
      if (!live) return;
      if (!r.ok) return setState({ status: 'error', message: r.message });
      const mine = r.value ?? { premiumUntil: null, active: false, look: null };
      loadedFor = mine;
      setD(resetDraft(mine.look));
      setState({ status: 'ready', mine });
    });
    return () => {
      live = false;
    };
  }, []);
  return [state, d, (patch) => setD(setDraft(patch))];
}

/* ---------- SV20 · Payer l'abonnement ---------- */

export type PremiumPlan = 'month' | 'year';
export type PremiumPayState = 'pending' | 'succeeded' | 'failed';

/** Crée le paiement (prix relu par la base) puis envoie la demande Mobile Money. */
export async function payPremium(plan: PremiumPlan, msisdn: string, c?: SupabaseClient | null): Promise<Result<string>> {
  const db = c ?? supabase;
  const r = await rpc<string>(db, 'start_premium_payment', { p_plan: plan, p_msisdn: msisdn });
  if (!r.ok || !db) return r.ok ? OFFLINE : r;
  try {
    const { data, error } = await db.functions.invoke('pawapay-deposit', { body: { premiumPaymentId: r.value } });
    const body = (data ?? (await (error as { context?: Response } | null)?.context?.json?.().catch(() => null))) as
      | { ok?: boolean; code?: string; message?: string }
      | null;
    if (body?.ok) return { ok: true, value: r.value };
    if (body?.code && body.message) return { ok: false, code: body.code, message: body.message };
    return { ok: false, code: 'PROVIDER_ERROR', message: 'Le paiement n’a pas pu être lancé. Réessaie dans un instant.' };
  } catch {
    return NETWORK;
  }
}

export async function premiumPayment(id: string, c?: SupabaseClient | null): Promise<Result<{ status: PremiumPayState; failure: string | null; until: string | null } | null>> {
  return rpc(c ?? supabase, 'my_premium_payment', { p_payment: id });
}

/** Échec pawaPay → message pour le vendeur. */
export function premiumFailure(code: string | null): string {
  if (code === 'INSUFFICIENT_BALANCE' || code === 'insufficient_funds') return 'Solde insuffisant sur ce compte Mobile Money.';
  if (code === 'PAYMENT_NOT_APPROVED') return 'Le paiement n’a pas été validé sur ton téléphone.';
  return 'Le paiement n’a pas abouti. Réessaie ou change de numéro.';
}
