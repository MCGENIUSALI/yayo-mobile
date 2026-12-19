/**
 * Suivi du livreur en direct (D2, L5, L6). Règles notées dans la section US-06 du Figma :
 * - le téléphone du livreur envoie sa position toutes les ~10 s ou tous les 30 m ;
 * - sans nouvelle position depuis 2 min, la pastille passe à « Dernière position il y a N min ».
 */

export interface LivePoint {
  lat: number;
  lng: number;
}

export interface CourierFix extends LivePoint {
  heading: number | null;
  speedKmh: number | null;
  updatedAt: string;
}

/** Ce que la carte D2 affiche (fonction order_live_map). */
export interface LiveMapData {
  /** Livreur de la mission en cours, sinon null. */
  courierId: string | null;
  shop: LivePoint;
  dropoff: LivePoint;
  courier: CourierFix | null;
  /** D2 v2 : plaque et véhicule du livreur pendant la mission. */
  plate: string | null;
  transport: string | null;
}

/** Envoi : pas plus souvent que toutes les 10 s, ou dès 30 m parcourus. */
export const SHARE_EVERY_MS = 10_000;
export const SHARE_EVERY_M = 30;
/** Au-delà, la position n'est plus « en direct ». */
export const STALE_AFTER_MS = 2 * 60_000;

/** Distance à vol d'oiseau en mètres. */
export function metersBetween(a: LivePoint, b: LivePoint): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Faut-il envoyer cette nouvelle position ? */
export function shouldShare(last: { at: number; point: LivePoint } | null, now: number, point: LivePoint): boolean {
  if (!last) return true;
  return now - last.at >= SHARE_EVERY_MS || metersBetween(last.point, point) >= SHARE_EVERY_M;
}

/** Texte de la pastille D2 : « En direct · il y a 5 s » ou « Dernière position il y a 3 min ». */
export function liveLabel(updatedAt: string, now = Date.now()): { fresh: boolean; label: string } {
  const age = Math.max(0, now - new Date(updatedAt).getTime());
  if (age < STALE_AFTER_MS) {
    const s = Math.round(age / 1000);
    return { fresh: true, label: s < 60 ? `En direct · il y a ${s} s` : `En direct · il y a ${Math.round(s / 60)} min` };
  }
  const min = Math.round(age / 60_000);
  return { fresh: false, label: min < 60 ? `Dernière position il y a ${min} min` : 'Dernière position il y a plus d’une heure' };
}

/** Prochain arrêt du livreur : la boutique avant la collecte, le client ensuite. */
export function nextStop(map: LiveMapData, delivery: string): LivePoint {
  return delivery === 'picking_up' ? map.shop : map.dropoff;
}

/** Lecture de la réponse de order_live_map (nombres envoyés en texte par Postgres). */
export function parseLiveMap(raw: unknown): LiveMapData | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const pt = (v: unknown): LivePoint | null => {
    if (!v || typeof v !== 'object') return null;
    const o = v as Record<string, unknown>;
    const lat = Number(o.lat);
    const lng = Number(o.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  };
  const shop = pt(r.shop);
  const dropoff = pt(r.dropoff);
  if (!shop || !dropoff) return null;
  return {
    courierId: typeof r.courier_id === 'string' ? r.courier_id : null,
    shop,
    dropoff,
    courier: parseFix(r.courier),
    plate: typeof r.plate === 'string' && r.plate.trim() ? r.plate.trim() : null,
    transport: typeof r.transport === 'string' ? r.transport : null,
  };
}

/** Une ligne de courier_positions (Realtime) ou l'objet courier de order_live_map. */
export function parseFix(v: unknown): CourierFix | null {
  const p = (() => {
    if (!v || typeof v !== 'object') return null;
    const o = v as Record<string, unknown>;
    const lat = Number(o.lat);
    const lng = Number(o.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { o, lat, lng } : null;
  })();
  if (!p || typeof p.o.updated_at !== 'string') return null;
  const num = (x: unknown) => (x === null || x === undefined || !Number.isFinite(Number(x)) ? null : Number(x));
  return { lat: p.lat, lng: p.lng, heading: num(p.o.heading), speedKmh: num(p.o.speed_kmh), updatedAt: p.o.updated_at };
}

/** Vitesse moyenne dans Kinshasa, par véhicule (km/h). Pas de trafic en direct : c'est une estimation. */
export const CITY_SPEED_KMH: Record<string, number> = { Moto: 20, Voiture: 15, Vélo: 12, 'À pied': 5 };
/** Les rues font un détour par rapport à la ligne droite (même coefficient que le prix au km). */
export const ROAD_FACTOR = 1.35;
/** Temps passé chez le vendeur pour récupérer le colis. */
export const PICKUP_STOP_MIN = 5;

export interface LiveEta {
  minutes: number;
  km: number;
  arrival: Date;
}

/**
 * « Arrive dans 8 min · encore 2,4 km » (D2 v2) : distance restante par les rues
 * (estimée), avant la collecte en passant par la boutique.
 */
export function liveEta(map: LiveMapData, delivery: string, now = Date.now()): LiveEta | null {
  const c = map.courier;
  if (!c || (delivery !== 'picking_up' && delivery !== 'delivering')) return null;
  const meters = delivery === 'picking_up' ? metersBetween(c, map.shop) + metersBetween(map.shop, map.dropoff) : metersBetween(c, map.dropoff);
  const km = (meters / 1000) * ROAD_FACTOR;
  const speed = CITY_SPEED_KMH[map.transport ?? ''] ?? CITY_SPEED_KMH.Moto!;
  const minutes = Math.max(1, Math.round((km / speed) * 60 + (delivery === 'picking_up' ? PICKUP_STOP_MIN : 0)));
  return { minutes, km: Math.round(km * 10) / 10, arrival: new Date(now + minutes * 60_000) };
}

/** Trajet : gris = déjà parcouru, orange = reste à faire (lignes droites : pas d'itinéraire par les rues). */
export function routeLines(shop: LivePoint, dropoff: LivePoint, courier: LivePoint | null, delivery: string) {
  if (!courier) return { done: [] as LivePoint[], todo: [] as LivePoint[], planned: [shop, dropoff] };
  if (delivery === 'delivering') return { done: [shop, courier], todo: [courier, dropoff], planned: [] as LivePoint[] };
  return { done: [] as LivePoint[], todo: [courier, shop, dropoff], planned: [] as LivePoint[] };
}

