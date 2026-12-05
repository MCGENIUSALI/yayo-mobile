import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useRef } from 'react';

export interface LatLng {
  lat: number;
  lng: number;
}

/**
 * Version web (Vercel) de la carte C2b : Leaflet et les tuiles OpenStreetMap.
 * La carte bouge sous l'épingle fixée au centre (dessinée par l'écran).
 */
export function MapPicker({ initial, focus, onMove }: { initial: LatLng; focus?: LatLng; onMove: (c: LatLng) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const move = useRef(onMove);
  useEffect(() => {
    move.current = onMove;
  }, [onMove]);

  useEffect(() => {
    const el = box.current;
    if (!el || map.current) return;
    const m = L.map(el, {
      zoomControl: false,
      attributionControl: true,
    }).setView([initial.lat, initial.lng], 17);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(m);
    m.on('moveend', () => {
      const c = m.getCenter();
      move.current({ lat: c.lat, lng: c.lng });
    });
    map.current = m;
    // The screen lays out after mount: let Leaflet measure again.
    const t = setTimeout(() => m.invalidateSize(), 50);
    return () => {
      clearTimeout(t);
      m.remove();
      map.current = null;
    };
    // The start point is read once; `focus` moves the map afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (focus) map.current?.flyTo([focus.lat, focus.lng], 17, { duration: 0.4 });
  }, [focus]);

  return <div ref={box} style={{ position: 'absolute', inset: 0, zIndex: 0 }} />;
}
