/**
 * Les 24 communes de Kinshasa (découpage administratif officiel de la ville-province)
 * et un point central approximatif pour chacune. YA YO ne livre qu'à Kinshasa pour
 * l'instant (décision du 2026-12-05). Même liste que la table public.communes du
 * serveur, qui la sert à l'app et au calcul de la livraison.
 */
export interface Commune {
  name: string;
  lat: number;
  lng: number;
}

export const CITY = 'Kinshasa';

export const KINSHASA_COMMUNES: Commune[] = [
  { name: 'Bandalungwa', lat: -4.3434, lng: 15.2853 },
  { name: 'Barumbu', lat: -4.3145, lng: 15.3262 },
  { name: 'Bumbu', lat: -4.372, lng: 15.291 },
  { name: 'Gombe', lat: -4.304, lng: 15.3 },
  { name: 'Kalamu', lat: -4.3445, lng: 15.3125 },
  { name: 'Kasa-Vubu', lat: -4.335, lng: 15.2985 },
  { name: 'Kimbanseke', lat: -4.43, lng: 15.395 },
  { name: 'Kinshasa', lat: -4.325, lng: 15.312 },
  { name: 'Kintambo', lat: -4.33, lng: 15.27 },
  { name: 'Kisenso', lat: -4.405, lng: 15.345 },
  { name: 'Lemba', lat: -4.38, lng: 15.32 },
  { name: 'Limete', lat: -4.355, lng: 15.345 },
  { name: 'Lingwala', lat: -4.322, lng: 15.298 },
  { name: 'Makala', lat: -4.375, lng: 15.305 },
  { name: 'Maluku', lat: -4.063, lng: 15.53 },
  { name: 'Masina', lat: -4.385, lng: 15.39 },
  { name: 'Matete', lat: -4.39, lng: 15.34 },
  { name: 'Mont-Ngafula', lat: -4.44, lng: 15.27 },
  { name: 'Ndjili', lat: -4.4, lng: 15.37 },
  { name: 'Ngaba', lat: -4.385, lng: 15.32 },
  { name: 'Ngaliema', lat: -4.36, lng: 15.24 },
  { name: 'Ngiri-Ngiri', lat: -4.355, lng: 15.297 },
  { name: 'Nsele', lat: -4.375, lng: 15.49 },
  { name: 'Selembao', lat: -4.39, lng: 15.285 },
];

export const communeNames = KINSHASA_COMMUNES.map((c) => c.name);

/** Point de départ de la carte : la commune, sinon le centre de Kinshasa. */
export function communeCenter(name?: string): { lat: number; lng: number } {
  const c = KINSHASA_COMMUNES.find((x) => x.name === name);
  return c ? { lat: c.lat, lng: c.lng } : { lat: -4.325, lng: 15.312 };
}

/** Limites larges de la ville-province (Maluku et Nsele compris). */
export const KINSHASA_BOUNDS = {
  south: -5.05,
  north: -3.95,
  west: 15.1,
  east: 16.6,
};

export function inKinshasa(lat: number, lng: number): boolean {
  const b = KINSHASA_BOUNDS;
  return lat >= b.south && lat <= b.north && lng >= b.west && lng <= b.east;
}
