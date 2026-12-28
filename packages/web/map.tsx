'use client';

import type { Map as LeafletMap, LayerGroup } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

export interface Marker { id: string; lat: number; lng: number; kind: 'truck' | 'mechanic' | 'busy'; label: string; alert?: boolean; onClick?: () => void }
export interface Line { id: string; path: [number, number][]; color: string }

const ICONS = {
  truck: '<path d="M3 6h11v9H3zM14 9h4l3 3v3h-7z" fill="currentColor"/><circle cx="7" cy="17" r="2" fill="currentColor"/><circle cx="17" cy="17" r="2" fill="currentColor"/>',
  mechanic: '<path d="M21 6.5a5 5 0 0 1-6.6 4.8L7.6 18a2 2 0 0 1-2.8-2.8l6.8-6.8A5 5 0 0 1 17.5 2l-3 3 .5 2.5 2.5.5z" fill="currentColor"/>',
};

/** Trucks and mechanics on a street map. The tile address is set per deployment. */
export function JobMap({ markers, lines = [], height = 420, follow = false }: { markers: Marker[]; lines?: Line[]; height?: number | string; follow?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<{ map: LeafletMap; layer: LayerGroup; fitted: boolean } | null>(null);
  const latest = useRef({ markers, lines });
  const fit = useRef(() => {});
  latest.current = { markers, lines };

  async function draw() {
    const L = (await import('leaflet')).default;
    if (!box.current) return;
    if (!map.current) {
      const created = L.map(box.current, { scrollWheelZoom: false }).setView([27.6, 76.4], 8);
      L.tileLayer(process.env.NEXT_PUBLIC_MAP_TILES || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: process.env.NEXT_PUBLIC_MAP_CREDIT || '© OpenStreetMap contributors', maxZoom: 19 }).addTo(created);
      map.current = { map: created, layer: L.layerGroup().addTo(created), fitted: false };
      const observer = new ResizeObserver(() => { created.invalidateSize(); fit.current(); });
      observer.observe(box.current);
      created.on('unload', () => observer.disconnect());
      // Once the person moves the map themselves, it stays where they put it.
      created.on('mousedown touchstart', () => { fit.current = () => {}; });
    }
    const m = map.current, { markers, lines } = latest.current;
    m.layer.clearLayers();
    for (const line of lines) L.polyline(line.path, { color: line.color, weight: 5, opacity: 0.8 }).addTo(m.layer);
    for (const k of markers) {
      const color = k.kind === 'truck' ? '#D92D20' : k.kind === 'busy' ? '#8A5300' : '#0B7A4B';
      const icon = L.divIcon({ className: '', iconSize: [38, 38], html: `<div class="map-pin${k.alert ? ' map-pin-alert' : ''}" style="background:${color}"><svg width="20" height="20" viewBox="0 0 24 24">${ICONS[k.kind === 'truck' ? 'truck' : 'mechanic']}</svg></div>` });
      const label = document.createElement('span');
      label.textContent = k.label; // names come from users, so never as HTML
      const marker = L.marker([k.lat, k.lng], { icon, title: k.label, zIndexOffset: k.kind === 'truck' ? 1000 : 0 }).bindTooltip(label).addTo(m.layer);
      if (k.onClick) marker.on('click', k.onClick);
    }
    const points = [...markers.map((k) => [k.lat, k.lng] as [number, number]), ...lines.flatMap((l) => l.path)];
    if (points.length && (follow || !m.fitted)) {
      fit.current = () => { m.map.fitBounds(L.latLngBounds(points), { padding: [44, 44], maxZoom: 14, animate: false }); };
      fit.current();
      m.fitted = true;
    }
  }

  const content = JSON.stringify([markers, lines]);
  useEffect(() => { void draw(); }, [content]);
  useEffect(() => () => { map.current?.map.remove(); map.current = null; }, []);
  return <div ref={box} className="map" style={{ height }} />;
}
