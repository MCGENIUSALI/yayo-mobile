import { describe, expect, it } from '@jest/globals';
import { liveEta, liveLabel, metersBetween, nextStop, parseLiveMap, routeLines, shouldShare, type LiveMapData } from '../liveTracking';

const T = new Date('2026-12-17T12:00:00.000Z').getTime();
const iso = (msAgo: number) => new Date(T - msAgo).toISOString();
const gombe = { lat: -4.3044, lng: 15.3133 };

describe('suivi du livreur en direct', () => {
  it('pastille : en direct, puis dernière position', () => {
    expect(liveLabel(iso(5_000), T)).toEqual({ fresh: true, label: 'En direct · il y a 5 s' });
    expect(liveLabel(iso(90_000), T)).toEqual({ fresh: true, label: 'En direct · il y a 2 min' });
    expect(liveLabel(iso(3 * 60_000), T)).toEqual({ fresh: false, label: 'Dernière position il y a 3 min' });
    expect(liveLabel(iso(2 * 3600_000), T).label).toBe('Dernière position il y a plus d’une heure');
  });

  it('envoi toutes les 10 s ou tous les 30 m', () => {
    expect(shouldShare(null, T, gombe)).toBe(true);
    const last = { at: T, point: gombe };
    expect(shouldShare(last, T + 4_000, { lat: gombe.lat + 0.0001, lng: gombe.lng })).toBe(false); // ~11 m
    expect(shouldShare(last, T + 4_000, { lat: gombe.lat + 0.0005, lng: gombe.lng })).toBe(true); // ~55 m
    expect(shouldShare(last, T + 10_000, gombe)).toBe(true);
  });

  it('distance', () => {
    expect(Math.round(metersBetween(gombe, { lat: gombe.lat + 0.009, lng: gombe.lng }))).toBe(1001);
  });

  it('lit la réponse du serveur et le prochain arrêt', () => {
    const map = parseLiveMap({
      courier_id: 'c1',
      shop: { lat: '-4.30440', lng: '15.31330' },
      dropoff: { lat: -4.33, lng: 15.29 },
      courier: { lat: -4.31, lng: 15.3, heading: 90, speed_kmh: null, updated_at: iso(0) },
    });
    expect(map?.courier).toEqual({ lat: -4.31, lng: 15.3, heading: 90, speedKmh: null, updatedAt: iso(0) });
    expect(map && nextStop(map, 'picking_up')).toEqual({ lat: -4.3044, lng: 15.3133 });
    expect(map && nextStop(map, 'delivering')).toEqual({ lat: -4.33, lng: 15.29 });
    expect(parseLiveMap({ shop: null })).toBeNull();
    expect(parseLiveMap({ shop: gombe, dropoff: gombe, courier: null })?.courier).toBeNull();
  });

  it('temps d’arrivée estimé (D2 v2)', () => {
    const map: LiveMapData = {
      courierId: 'c1',
      shop: gombe,
      dropoff: { lat: gombe.lat - 0.018, lng: gombe.lng }, // ~2 km au sud
      courier: { lat: gombe.lat - 0.009, lng: gombe.lng, heading: 180, speedKmh: 20, updatedAt: iso(0) },
      plate: 'KN 4821',
      transport: 'Moto',
    };
    // En livraison : ~1 km à vol d'oiseau, 1,35 km par les rues, 20 km/h → 4 min.
    expect(liveEta(map, 'delivering', T)).toEqual({ minutes: 4, km: 1.4, arrival: new Date(T + 4 * 60_000) });
    // Avant la collecte : passe par la boutique, + 5 min chez le vendeur.
    expect(liveEta(map, 'picking_up', T)?.minutes).toBe(17);
    expect(liveEta({ ...map, transport: 'À pied' }, 'delivering', T)?.minutes).toBe(16);
    expect(liveEta({ ...map, courier: null }, 'delivering', T)).toBeNull();
    expect(liveEta(map, 'delivered', T)).toBeNull();
  });

  it('trajet gris (fait) et orange (à faire)', () => {
    const a = { lat: 1, lng: 1 };
    const b = { lat: 2, lng: 2 };
    const c = { lat: 1.5, lng: 1.5 };
    expect(routeLines(a, b, null, 'unassigned')).toEqual({ done: [], todo: [], planned: [a, b] });
    expect(routeLines(a, b, c, 'delivering')).toEqual({ done: [a, c], todo: [c, b], planned: [] });
    expect(routeLines(a, b, c, 'picking_up')).toEqual({ done: [], todo: [c, a, b], planned: [] });
  });
});
