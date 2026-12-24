import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { routeLines, type LivePoint } from '@/domain/liveTracking';
import { color, font } from '@/theme/tokens';

export interface LiveMapProps {
  shop: LivePoint;
  dropoff: LivePoint;
  courier: (LivePoint & { heading?: number | null }) | null;
  delivery: string;
  etaLabel?: string;
  dropoffLabel?: string;
  inset?: { top: number; bottom: number };
  recenter?: number;
}

// Icônes lucide (store, map-pin, bike) en SVG, pour les épingles Leaflet.
const svg = (stroke: string, body: string, size = 16) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const STORE =
  '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2 2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/>';
const PIN = '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>';
const BIKE = '<circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const pill = (bg: string, fg: string, text: string, weight: string) =>
  `<div style="white-space:nowrap;padding:4px 10px;border-radius:999px;background:${bg};color:${fg};font:12px/16px ${weight};box-shadow:0 1px 4px rgba(0,0,0,.12)">${esc(text)}</div>`;

const shopIcon = () =>
  L.divIcon({
    className: '',
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    html: `<div style="width:32px;height:32px;border-radius:999px;background:${color.bg.inverse};display:flex;align-items:center;justify-content:center">${svg(color.icon.inverse, STORE)}</div>`,
  });
const dropIcon = (label?: string) =>
  L.divIcon({
    className: '',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    html: `<div style="position:relative;width:40px;height:40px"><div style="width:40px;height:40px;border-radius:999px;background:${color.bg.accent};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.16)">${svg(color.icon.onAccent, PIN, 20)}</div>${
      label ? `<div style="position:absolute;left:50%;bottom:48px;transform:translateX(-50%)">${pill(color.bg.surface, color.text.primary, label, font.medium)}</div>` : ''
    }</div>`,
  });
const courierIcon = (heading: number | null | undefined, eta?: string) =>
  L.divIcon({
    className: '',
    iconSize: [64, 64],
    iconAnchor: [32, 32],
    html: `<div style="position:relative;width:64px;height:64px">
      <div style="position:absolute;inset:0;border-radius:999px;background:${color.bg.accent};opacity:.18"></div>
      ${
        heading === null || heading === undefined
          ? ''
          : `<div style="position:absolute;inset:0;transform:rotate(${heading}deg)"><div style="margin:0 auto;width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-bottom:9px solid ${color.bg.accent}"></div></div>`
      }
      <div style="position:absolute;left:10px;top:10px;width:44px;height:44px;box-sizing:border-box;border-radius:999px;border:2px solid ${color.border.accent};background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.16)">${svg(color.icon.accent, BIKE, 22)}</div>
      ${eta ? `<div style="position:absolute;left:58px;top:6px">${pill(color.bg.inverse, color.text.inverse, eta, font.semibold)}</div>` : ''}
    </div>`,
  });

/** Version web (Vercel) de la carte en direct : Leaflet et les tuiles OpenStreetMap. */
export function LiveMap({ shop, dropoff, courier, delivery, etaLabel, dropoffLabel, inset = { top: 56, bottom: 32 }, recenter = 0 }: LiveMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const courierMarker = useRef<L.Marker | null>(null);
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
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Boutique et point de livraison.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const layers = [
      L.marker([shop.lat, shop.lng], { icon: shopIcon(), title: 'Boutique' }),
      L.marker([dropoff.lat, dropoff.lng], { icon: dropIcon(dropoffLabel), title: 'Point de livraison' }),
    ];
    layers.forEach((l) => l.addTo(m));
    return () => layers.forEach((l) => l.remove());
  }, [shop.lat, shop.lng, dropoff.lat, dropoff.lng, dropoffLabel]);

  // Trajet : gris = fait, orange = à faire, pointillé = prévu (avant l'arrivée d'un livreur).
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const r = routeLines(shop, dropoff, courier, delivery);
    const pts = (p: LivePoint[]) => p.map((x) => [x.lat, x.lng] as L.LatLngTuple);
    const lines = [
      r.planned.length ? L.polyline(pts(r.planned), { color: color.bg.accent, weight: 4, dashArray: '8 6' }) : null,
      r.done.length ? L.polyline(pts(r.done), { color: color.icon.disabled, weight: 5 }) : null,
      r.todo.length ? L.polyline(pts(r.todo), { color: color.bg.accent, weight: 6 }) : null,
    ].filter((l): l is L.Polyline => !!l);
    lines.forEach((l) => l.addTo(m));
    return () => lines.forEach((l) => l.remove());
  }, [shop, dropoff, courier, delivery]);

  // Livreur : la moto glisse vers chaque nouvelle position.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!courier) {
      courierMarker.current?.remove();
      courierMarker.current = null;
      return;
    }
    const at: L.LatLngTuple = [courier.lat, courier.lng];
    const icon = courierIcon(courier.heading, etaLabel);
    if (!courierMarker.current) courierMarker.current = L.marker(at, { icon, title: 'Livreur', zIndexOffset: 1000 }).addTo(m);
    else courierMarker.current.setLatLng(at).setIcon(icon);
  }, [courier, etaLabel]);

  // Cadre l'ensemble au départ, quand le livreur apparaît et sur « Recentrer ».
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const pts: L.LatLngTuple[] = [[shop.lat, shop.lng], [dropoff.lat, dropoff.lng], ...(courier ? [[courier.lat, courier.lng] as L.LatLngTuple] : [])];
    const t = setTimeout(() => m.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [48, inset.top], paddingBottomRight: [48, inset.bottom], maxZoom: 16 }), 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop.lat, shop.lng, dropoff.lat, dropoff.lng, hasCourier, recenter, inset.top, inset.bottom]);

  return <div ref={box} style={{ position: 'absolute', inset: 0, zIndex: 0 }} />;
}
