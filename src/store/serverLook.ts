import type { SupabaseClient } from '@supabase/supabase-js';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { normalizeSite, type SiteSettings } from '@/domain/minisite';
import { resolveTheme, type ButtonKey, type CardKey, type FontKey, type PaletteKey, type TemplateKey } from '@/domain/shopTemplates';
import { supabase } from '@/lib/supabase';
import { rpcFailure, type OrdersFailure } from './serverOrders';
import { loadRules, type ServerRules } from './serverRules';
import { depositFunction } from './serverPayments';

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

export type SectionKey = 'featured' | 'collections' | 'reviews' | 'drop' | 'story' | 'hours';
export const SECTION_LABEL: Record<SectionKey, string> = {
  featured: 'Vedettes',
  collections: 'Collections',
  reviews: 'Avis des acheteurs',
  drop: 'Drop à venir',
  story: 'Notre histoire',
  hours: 'Horaires et zones de livraison',
};
/** US-33b : toutes les rubriques, dans l'ordre par défaut (P4). Les 3 premières existent depuis US-33. */
export const ALL_SECTIONS: SectionKey[] = ['featured', 'collections', 'drop', 'reviews', 'story', 'hours'];
export const DROP_TITLE_MAX = 40;
export const STORY_MAX = 280;
export const HOURS_MAX = 200;
export type CoverMode = 'photo' | 'mosaic';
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
  /* US-33b */
  template?: TemplateKey;
  palette?: PaletteKey;
  customAccent?: string;
  font?: FontKey;
  buttons?: ButtonKey;
  cards?: CardKey;
  coverMode: CoverMode;
  /** Recadrage vertical de la couverture : 0 = haut, 1 = bas. */
  coverFocus: number;
  /** Taille de la couverture : 1 à 2. */
  coverZoom: number;
  dropTitle: string;
  /** ISO. */
  dropAt?: string;
  storyText: string;
  storyPhoto?: string;
  hoursText: string;
  /** Images envoyées qui attendent la vérification YA YO. */
  pending?: { banner?: string; logo?: string; storyPhoto?: string };
  /** YA YO a refusé les dernières images. */
  rejectedAt?: string;
  /** Mini-site (éditeur « Mon site ») : couleur, police, mise en page, blocs de l'accueil. */
  site?: SiteSettings;
}
export const EMPTY_LOOK: LookDraft = {
  accent: 'orange',
  slogan: '',
  featured: [],
  sections: ALL_SECTIONS,
  hidden: ['drop', 'story', 'hours'],
  coverMode: 'photo',
  coverFocus: 0.5,
  coverZoom: 1,
  dropTitle: '',
  storyText: '',
  hoursText: '',
};

export interface MyLook {
  premiumUntil: string | null;
  active: boolean;
  /** Le mois offert a déjà servi. */
  trialUsed?: boolean;
  /** Boutique validée et dans une catégorie de lancement (Mode d'abord). */
  eligible?: boolean;
  /** Logo vérifié, visible des acheteurs. */
  logo?: string;
  look: LookDraft | null;
  /** Mini-site publié, et date de la publication. */
  sitePublishedAt?: string;
  /** Une version précédente peut être restaurée. */
  hasPreviousSite?: boolean;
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
  /* US-33b : sans template, c'est l'apparence US-33 (bannière + couleur). */
  template?: TemplateKey;
  palette?: PaletteKey;
  customAccent?: string;
  font?: FontKey;
  buttons?: ButtonKey;
  cards?: CardKey;
  coverMode: CoverMode;
  coverFocus: number;
  coverZoom: number;
  drop?: { title: string; at: string };
  story?: { text: string; photo?: string };
  hours?: string;
  followers?: number;
  /** Mini-site publié : remplace le template. */
  site?: SiteSettings;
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
  template?: TemplateKey | null;
  palette?: PaletteKey | null;
  custom_accent?: string | null;
  font?: FontKey | null;
  buttons?: ButtonKey | null;
  cards?: CardKey | null;
  cover_mode?: CoverMode | null;
  cover_focus?: number | null;
  cover_zoom?: number | null;
  drop_title?: string | null;
  drop_at?: string | null;
  story_text?: string | null;
  story_photo_path?: string | null;
  hours_text?: string | null;
  pending?: { banner_path?: string; logo_path?: string; story_photo_path?: string } | null;
  images_rejected_at?: string | null;
  followers?: number;
  site?: unknown;
  site_prev?: unknown;
  site_published_at?: string | null;
}

/** Une apparence US-33 n'a que 3 rubriques : les nouvelles arrivent masquées, à la fin. */
export function withAllSections(sections: SectionKey[] | undefined, hidden: SectionKey[] | undefined): { sections: SectionKey[]; hidden: SectionKey[] } {
  const known = (sections ?? []).filter((k, i, a) => ALL_SECTIONS.includes(k) && a.indexOf(k) === i);
  if (!known.length) return { sections: EMPTY_LOOK.sections, hidden: EMPTY_LOOK.hidden };
  const missing = ALL_SECTIONS.filter((k) => !known.includes(k));
  const h = new Set([...(hidden ?? []), ...missing]);
  return { sections: [...known, ...missing], hidden: ALL_SECTIONS.filter((k) => h.has(k)) };
}

export function toDraft(row: LookRow | null, url: (p: string | null) => string | undefined): LookDraft | null {
  if (!row) return null;
  const pending = row.pending ?? {};
  return {
    // Le vendeur retrouve ses dernières images, même en attente de vérification.
    banner: url(pending.banner_path ?? row.banner_path),
    logo: pending.logo_path ? url(pending.logo_path) : undefined,
    accent: row.accent,
    slogan: row.slogan ?? '',
    featured: row.featured ?? [],
    ...withAllSections(row.sections, row.hidden),
    visible: row.visible !== false,
    template: row.template ?? undefined,
    palette: row.palette ?? undefined,
    customAccent: row.custom_accent ?? undefined,
    font: row.font ?? undefined,
    buttons: row.buttons ?? undefined,
    cards: row.cards ?? undefined,
    coverMode: row.cover_mode ?? 'photo',
    coverFocus: row.cover_focus ?? 0.5,
    coverZoom: row.cover_zoom ?? 1,
    dropTitle: row.drop_title ?? '',
    dropAt: row.drop_at ?? undefined,
    storyText: row.story_text ?? '',
    storyPhoto: url(pending.story_photo_path ?? row.story_photo_path ?? null),
    hoursText: row.hours_text ?? '',
    pending: {
      banner: pending.banner_path ? url(pending.banner_path) : undefined,
      logo: pending.logo_path ? url(pending.logo_path) : undefined,
      storyPhoto: pending.story_photo_path ? url(pending.story_photo_path) : undefined,
    },
    rejectedAt: row.images_rejected_at ?? undefined,
    site: normalizeSite(row.site) ?? undefined,
  };
}

interface MyLookRow {
  premium_until: string | null;
  logo_path?: string | null;
  active: boolean;
  trial_used?: boolean;
  eligible?: boolean;
  look: LookRow | null;
}
const toMine = (db: SupabaseClient, r: MyLookRow): MyLook => ({
  logo: publicUrl(db, r.logo_path ?? null),
  premiumUntil: r.premium_until,
  active: r.active,
  trialUsed: r.trial_used,
  eligible: r.eligible,
  look: toDraft(r.look, (p) => publicUrl(db, p)),
  sitePublishedAt: r.look?.site_published_at ?? undefined,
  hasPreviousSite: !!r.look?.site_prev,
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
  const storyPhoto = d.storyPhoto ? await ensureUploaded(db, d.storyPhoto, 'histoire') : null;
  if (failed(storyPhoto)) return storyPhoto;
  const r = await rpc<MyLookRow>(db, 'publish_look', { p_look: lookPayload(d, { banner, logo, storyPhoto }) });
  if (!r.ok) return r;
  return { ok: true, value: toMine(db, r.value) };
}

/** Ce que reçoit publish_look (les images sont déjà des chemins Storage). */
export function lookPayload(d: LookDraft, files: { banner: string | null; logo: string | null; storyPhoto: string | null }) {
  return {
    banner_path: files.banner,
    logo_path: files.logo,
    story_photo_path: files.storyPhoto,
    accent: d.accent,
    slogan: d.slogan.trim(),
    featured: d.featured,
    sections: d.sections,
    hidden: d.hidden,
    template: d.template ?? null,
    palette: d.palette ?? null,
    // Une couleur devenue illisible avec la nouvelle palette n'est pas envoyée (la base la refuserait).
    custom_accent: d.customAccent && resolveTheme(d).accent === d.customAccent ? d.customAccent.toLowerCase() : null,
    font: d.font ?? null,
    buttons: d.buttons ?? null,
    cards: d.cards ?? null,
    cover_mode: d.coverMode,
    cover_focus: Math.round(d.coverFocus * 100) / 100,
    cover_zoom: Math.round(d.coverZoom * 100) / 100,
    drop_title: d.dropTitle.trim() || null,
    drop_at: d.dropAt ?? null,
    story_text: d.storyText.trim() || null,
    hours_text: d.hoursText.trim() || null,
  };
}

/** « Mon site » · Publier les changements : l'apparence (images, phrase, À propos), puis le mini-site. */
export async function publishSite(d: LookDraft, c?: SupabaseClient | null): Promise<Result<MyLook | null>> {
  const db = c ?? supabase;
  if (!db) return OFFLINE;
  if (!d.site) return { ok: false, code: 'NO_SITE', message: 'Choisis d’abord un modèle ou pars de zéro.' };
  const look = await publishLook(d, db);
  if (!look.ok) return look;
  let row: MyLookRow;
  try {
    const { data, error } = await db.rpc('publish_site', { p_site: d.site });
    // Fonction absente : la migration du mini-site n'est pas encore passée sur la base.
    if (error?.code === 'PGRST202') return { ok: false, code: 'SERVER_UPDATE', message: 'Le serveur YA YO doit être mis à jour pour publier le mini-site. Réessaie un peu plus tard.' };
    if (error) return rpcFailure(error);
    row = data as MyLookRow;
  } catch {
    return NETWORK;
  }
  loadedFor = toMine(db, row);
  return { ok: true, value: loadedFor };
}

/** « Ton site est à jour » · Version précédente → Restaurer. */
export async function restoreSite(c?: SupabaseClient | null): Promise<Result<MyLook | null>> {
  const db = c ?? supabase;
  if (!db) return OFFLINE;
  const r = await rpc<MyLookRow>(db, 'restore_site');
  if (!r.ok) return r;
  loadedFor = toMine(db, r.value);
  resetDraft(loadedFor.look);
  return { ok: true, value: loadedFor };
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
  // Mini-site publié (« Mon site ») : lu à part ; absent tant que la migration n'est pas passée.
  const site = await rpc<unknown>(db, 'shop_site', { p_shop: shopId });
  return lookFromRow({ ...r.value, site: site.ok ? site.value : undefined }, (p) => publicUrl(db, p));
}

export function lookFromRow(row: LookRow & { reviews?: ShopReview[] }, url: (p: string | null) => string | undefined): ShopLook {
  const all = withAllSections(row.sections, row.hidden);
  const hidden = new Set(all.hidden);
  const drop = row.drop_title && row.drop_at ? { title: row.drop_title, at: row.drop_at } : undefined;
  const story = row.story_text ? { text: row.story_text, photo: url(row.story_photo_path ?? null) } : undefined;
  const filled: Partial<Record<SectionKey, boolean>> = { drop: !!drop, story: !!story, hours: !!row.hours_text };
  return {
    banner: url(row.banner_path),
    accent: row.accent,
    slogan: row.slogan ?? undefined,
    featured: row.featured ?? [],
    sections: all.sections.filter((s) => !hidden.has(s) && filled[s] !== false),
    reviews: row.reviews ?? [],
    template: row.template ?? undefined,
    palette: row.palette ?? undefined,
    customAccent: row.custom_accent ?? undefined,
    font: row.font ?? undefined,
    buttons: row.buttons ?? undefined,
    cards: row.cards ?? undefined,
    coverMode: row.cover_mode ?? 'photo',
    coverFocus: row.cover_focus ?? 0.5,
    coverZoom: row.cover_zoom ?? 1,
    drop,
    story,
    hours: row.hours_text ?? undefined,
    followers: row.followers,
    site: normalizeSite(row.site) ?? undefined,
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
/** Choisir une mise en page ne change pas le style : couleur, police, coins, cartes et fond restent (PDF p. 29 et 38). */
export function pickTemplate(_d: LookDraft, template: TemplateKey): Partial<LookDraft> {
  return { template };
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
  // Relu au retour sur l'écran si un paiement ou une publication a vidé le cache (US-33d : Ma boutique après « Renouveler »).
  useFocusEffect(
    useCallback(() => {
      if (loadedFor) {
        const mine = loadedFor;
        setState((s) => (s.status === 'ready' && s.mine === mine ? s : { status: 'ready', mine }));
        return;
      }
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
    }, []),
  );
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
    const { data, error } = await db.functions.invoke(depositFunction(await loadRules()), { body: { premiumPaymentId: r.value } });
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
