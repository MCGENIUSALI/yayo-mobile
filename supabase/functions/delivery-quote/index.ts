// C2b · Devis de livraison à la distance, un par vendeur du panier.
// Distance et durée de trajet : OpenRouteService (gratuit, choix du 2026-12-01),
// clé dans le secret ORS_API_KEY, jamais dans l'app. ORS ne connaît pas le trafic
// en temps réel : la durée est celle d'un trajet normal, et le multiplicateur des
// heures de pointe (réglage) couvre les embouteillages. Le prix est calculé par la
// base (delivery_price) et relu au paiement (place_checkout) : l'app ne calcule rien.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { admin, cors, json, projectKey, UUID } from '../_shared/pawapay.ts';

const ORS = 'https://api.openrouteservice.org';

/** Adresse texte → [longitude, latitude], limitée à Kinshasa (seule ville couverte). */
async function geocode(key: string, text: string): Promise<[number, number] | null> {
  const u = new URL(`${ORS}/geocode/search`);
  u.searchParams.set('api_key', key);
  u.searchParams.set('text', text);
  u.searchParams.set('boundary.country', 'CD');
  u.searchParams.set('boundary.rect.min_lat', '-5.1');
  u.searchParams.set('boundary.rect.max_lat', '-3.9');
  u.searchParams.set('boundary.rect.min_lon', '15.0');
  u.searchParams.set('boundary.rect.max_lon', '16.7');
  u.searchParams.set('size', '1');
  const r = await fetch(u).catch(() => null);
  if (!r || !r.ok) throw new Error(`geocode ${r?.status ?? 'réseau'}`);
  const body = await r.json();
  const c = body?.features?.[0]?.geometry?.coordinates;
  return Array.isArray(c) && c.length === 2 ? [Number(c[0]), Number(c[1])] : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ code: 'METHOD', message: 'POST attendu.' }, 405);

  const asUser = createClient(Deno.env.get('SUPABASE_URL')!, projectKey('publishable'), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: who } = await asUser.auth.getUser();
  if (!who?.user) return json({ code: 'NOT_SIGNED_IN', message: 'Connecte-toi pour calculer la livraison.' }, 401);

  const body = await req.json().catch(() => ({}));
  const addressId = body?.addressId;
  const shopIds: unknown = body?.shopIds;
  if (typeof addressId !== 'string' || !UUID.test(addressId) || !Array.isArray(shopIds) || shopIds.length === 0 || shopIds.length > 10 || !shopIds.every((s) => typeof s === 'string' && UUID.test(s))) {
    return json({ code: 'BAD_REQUEST', message: 'Adresse ou boutiques manquantes.' }, 400);
  }
  const key = Deno.env.get('ORS_API_KEY');
  if (!key) return json({ code: 'DISTANCE_CLOSED', message: 'Le calcul à la distance n’est pas encore ouvert.' }, 503);

  const db = admin();
  const { data: addr } = await db.from('addresses').select('id, user_id, street, commune, city, lat, lng').eq('id', addressId).maybeSingle();
  if (!addr || addr.user_id !== who.user.id) return json({ code: 'NO_ADDRESS', message: 'Choisis une adresse de livraison.' }, 404);
  const ids = [...new Set(shopIds as string[])];
  const { data: shops } = await db.from('shops').select('id, pickup_address, commune, city, status, lat, lng').in('id', ids);
  if (!shops || shops.length !== ids.length || shops.some((s) => s.status !== 'approved')) return json({ code: 'UNAVAILABLE', message: 'Une boutique de ton panier n’est plus disponible.' }, 404);

  const place = (parts: (string | null | undefined)[]) => [...parts.filter(Boolean), 'RD Congo'].join(', ');
  // Centre de chaque commune (table communes) : repli sûr quand le géocodage ne trouve rien.
  const { data: communes } = await db.from('communes').select('name, lat, lng');
  const centre = (commune?: string | null): [number, number] | null => {
    const c = communes?.find((x) => x.name.toLowerCase() === (commune ?? '').trim().toLowerCase());
    return c ? [Number(c.lng), Number(c.lat)] : null;
  };
  const pinned = (p: { lat?: number | null; lng?: number | null }): [number, number] | null => (p.lat != null && p.lng != null ? [Number(p.lng), Number(p.lat)] : null);
  let durations: (number | null)[][];
  let distances: (number | null)[][];
  try {
    // Le point placé sur la carte (C2b) d'abord, puis la rue, puis le centre de la commune.
    const to = pinned(addr)
      ?? await geocode(key, place([addr.street, addr.commune, addr.city])).catch(() => null)
      ?? centre(addr.commune);
    if (!to) return json({ code: 'NO_ROUTE', message: 'Adresse introuvable pour le livreur. Vérifie la rue et la commune.' }, 422);
    const from: [number, number][] = [];
    for (const s of shops) {
      const p = pinned(s)
        ?? (s.pickup_address ? await geocode(key, place([s.pickup_address, s.commune, s.city])).catch(() => null) : null)
        ?? centre(s.commune);
      if (!p) return json({ code: 'NO_ROUTE', message: 'Adresse d’une boutique introuvable. Réessaie plus tard.' }, 422);
      from.push(p);
    }
    const r = await fetch(`${ORS}/v2/matrix/driving-car`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: key },
      body: JSON.stringify({ locations: [...from, to], sources: from.map((_, i) => i), destinations: [from.length], metrics: ['distance', 'duration'], units: 'km' }),
    });
    // Hors route (point dans une parcelle) ou service saturé : l'app passe alors au devis estimé (estimate_delivery_quotes).
    if (!r.ok) throw new Error(`matrix ${r.status} ${await r.text().catch(() => '')}`);
    const m = await r.json();
    durations = m.durations;
    distances = m.distances;
  } catch (e) {
    console.error('delivery-quote', e instanceof Error ? e.message : e);
    return json({ code: 'DISTANCE_UNAVAILABLE', message: 'Impossible de calculer la livraison pour l’instant. Réessaie.' }, 502);
  }

  const quotes = [];
  for (const [i, s] of shops.entries()) {
    const km = distances?.[i]?.[0];
    const seconds = durations?.[i]?.[0];
    if (km == null || seconds == null) return json({ code: 'NO_ROUTE', message: 'Adresse introuvable pour le livreur. Vérifie la rue et la commune.' }, 422);
    const minutes = Math.ceil(seconds / 60);
    const { data: q, error } = await db.rpc('save_delivery_quote', { p_buyer: who.user.id, p_address: addr.id, p_shop: s.id, p_km: km, p_minutes: minutes });
    if (error || !q) return json({ code: 'QUOTE_FAILED', message: error?.message ?? 'Devis impossible.' }, 500);
    quotes.push({ id: q.id, shopId: s.id, km: Number(q.distance_km), minutes: q.minutes, fee: q.fee, detail: q.detail, expiresAt: q.expires_at });
  }
  return json({ quotes });
});
