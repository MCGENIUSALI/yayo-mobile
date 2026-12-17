import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useRef } from 'react';
import type { LivePoint } from '@/domain/liveTracking';
import { color } from '@/theme/tokens';

export interface LiveMapProps {
  shop: LivePoint;
  dropoff: LivePoint;
  courier: LivePoint | null;
  next: LivePoint;
}

// Icônes lucide (store, map-pin, bike) en SVG, pour les épingles Leaflet.
const svg = (stroke: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const STORE =
  '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2 2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/>';
const PIN = '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>';
const BIKE = '<circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>';

const pinIcon = (bg: string, body: string, size = 32, shadow = false) =>
  L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:999px;background:${bg};display:flex;align-items:center;justify-content:center;${
      shadow ? 'box-shadow:0 2px 8px rgba(0,0,0,.16);' : ''
    }">${body}</div>`,
  });

/** Version web (Vercel) de la carte en direct : Leaflet et les tuiles OpenStreetMap. */
export function LiveMap({ shop, dropoff, courier, next }: LiveMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const courierMarker = useRef<L.Marker | null>(null);
  const courierLine = useRef<L.Polyline | null>(null);
  const hasCourier = !!courier;

  useEffect(() => {
    const el = box.current;
    if (!el || map.current) return;
    const m = L.map(el, { zoomControl: false, attributionControl: true }).setView([shop.lat, shop.lng], 14);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    map.current = m;
    const t = setTimeout(() => m.invalidateSize(), 50);
    return () => {
      clearTimeout(t);
      m.remove();
      map.current = null;
      courierMarker.current = null;
      courierLine.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Boutique, client et trajet prévu.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const layers = [
      L.polyline([[shop.lat, shop.lng], [dropoff.lat, dropoff.lng]], { color: color.bg.accent, weight: 4, dashArray: '8 6' }),
      L.marker([shop.lat, shop.lng], { icon: pinIcon(color.bg.inverse, svg(color.icon.inverse, STORE)), title: 'Boutique' }),
      L.marker([dropoff.lat, dropoff.lng], { icon: pinIcon(color.bg.accent, svg(color.icon.inverse, PIN)), title: 'Point de livraison' }),
    ];
    layers.forEach((l) => l.addTo(m));
    return () => layers.forEach((l) => l.remove());
  }, [shop.lat, shop.lng, dropoff.lat, dropoff.lng]);

  // Livreur : la moto glisse vers chaque nouvelle position.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!courier) {
      courierMarker.current?.remove();
      courierLine.current?.remove();
      courierMarker.current = null;
      courierLine.current = null;
      return;
    }
    const at: L.LatLngTuple = [courier.lat, courier.lng];
    if (!courierMarker.current) {
      courierMarker.current = L.marker(at, { icon: pinIcon(color.bg.surface, svg(color.icon.accent, BIKE), 36, true), title: 'Livreur', zIndexOffset: 1000 }).addTo(m);
      courierLine.current = L.polyline([at, [next.lat, next.lng]], { color: color.bg.accent, weight: 4 }).addTo(m);
    } else {
      courierMarker.current.setLatLng(at);
      courierLine.current?.setLatLngs([at, [next.lat, next.lng]]);
    }
  }, [courier, next.lat, next.lng]);

  // Cadre l'ensemble au départ et quand le livreur apparaît.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const pts: L.LatLngTuple[] = [[shop.lat, shop.lng], [dropoff.lat, dropoff.lng], ...(courier ? [[courier.lat, courier.lng] as L.LatLngTuple] : [])];
    const t = setTimeout(() => m.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [40, 56], paddingBottomRight: [40, 32], maxZoom: 16 }), 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop.lat, shop.lng, dropoff.lat, dropoff.lng, hasCourier]);

  return <div ref={box} style={{ position: 'absolute', inset: 0, zIndex: 0 }} />;
}
