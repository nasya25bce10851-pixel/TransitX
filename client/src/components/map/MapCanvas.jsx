import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { useTheme } from '../../context/ThemeContext';
import { diffVehicleMarkerIds } from '../../utils/realtimeEngineCore';

export { diffVehicleMarkerIds };

function getVehicleBadgeColor(vehicle) {
  const s = vehicle.uiStatus || vehicle.status;
  if (s === 'critical') return '#DC2626';
  if (s === 'warning') return '#D97706';
  if (s === 'charging') return '#2563EB';
  if (s === 'offline') return '#64748B';
  return '#10B981';
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildVehicleMarkerIcon(vehicle, isSelected, theme) {
  const badgeBg = getVehicleBadgeColor(vehicle);
  const isSim = vehicle.gpsStatus === 'simulated' || vehicle.isSampleData;
  const heading =
    typeof vehicle.gps?.heading === 'number' && Number.isFinite(vehicle.gps.heading)
      ? Math.round(vehicle.gps.heading)
      : null;
  const speed =
    typeof vehicle.gps?.speed === 'number' && Number.isFinite(vehicle.gps.speed)
      ? Math.round(vehicle.gps.speed)
      : null;
  const safeId = escapeHtml(vehicle.id);

  const arrowHtml =
    heading !== null
      ? `<span style="display:inline-flex;align-items:center;justify-content:center;width:13px;height:13px;transform:rotate(${heading}deg);color:${
          isSelected ? '#FFFFFF' : badgeBg
        };font-size:10px;line-height:1;">&#9650;</span>`
      : `<span style="width:7px;height:7px;border-radius:9999px;background:${badgeBg};display:inline-block;"></span>`;

  return L.divIcon({
    className: 'transitx-vehicle-marker',
    html: `<div style="display:flex;align-items:center;gap:5px;padding:4px 8px;border-radius:8px;background:${
      isSelected ? '#2563EB' : theme === 'dark' ? '#111827' : '#FFFFFF'
    };color:${
      isSelected ? '#FFFFFF' : theme === 'dark' ? '#F1F5F9' : '#0F172A'
    };border:1.5px solid ${
      isSelected ? '#93C5FD' : badgeBg
    };font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,0.28);transform:translate(-50%,-50%);cursor:pointer;transition:transform 0.2s ease;">
      ${arrowHtml}
      <span>${safeId}</span>
      ${
        speed !== null
          ? `<span style="font-size:10px;opacity:0.85;font-weight:500;">${speed}km/h</span>`
          : ''
      }
      ${
        isSim
          ? `<span style="font-size:9px;opacity:0.7;font-weight:500;">SIM</span>`
          : ''
      }
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

export default function MapCanvas({
  routes = [],
  stops = [],
  vehicles = [],
  selectedVehicleId = null,
  selectedRouteId = null,
  selectedStopId = null,
  selectedTrail = [],
  onSelectVehicle,
  onSelectStop,
  center = [37.778, -122.419],
  zoom = 13,
  className = 'h-[460px] w-full',
  interactive = true,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const routeLayerRef = useRef(null);
  const stopLayerRef = useRef(null);
  const trailLayerRef = useRef(null);
  const vehicleLayerRef = useRef(null);
  const vehicleMarkersRef = useRef(new Map());
  const onSelectVehicleRef = useRef(onSelectVehicle);
  const onSelectStopRef = useRef(onSelectStop);

  onSelectVehicleRef.current = onSelectVehicle;
  onSelectStopRef.current = onSelectStop;

  const { theme } = useTheme();

  // Initialize Leaflet map + persistent layer groups
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      minZoom: 10,
      maxZoom: 18,
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: interactive,
      dragging: interactive,
    });

    if (interactive) {
      L.control.zoom({ position: 'bottomright' }).addTo(map);
    }

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    routeLayerRef.current = L.layerGroup().addTo(map);
    trailLayerRef.current = L.layerGroup().addTo(map);
    stopLayerRef.current = L.layerGroup().addTo(map);
    vehicleLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const handleResize = () => map.invalidateSize();
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      vehicleMarkersRef.current.clear();
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      trailLayerRef.current = null;
      stopLayerRef.current = null;
      vehicleLayerRef.current = null;
    };
  }, [interactive]);

  // Apply theme-matched tile filter class on Leaflet container
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (theme === 'dark') {
      el.classList.add('tx-osm-dark');
    } else {
      el.classList.remove('tx-osm-dark');
    }
  }, [theme]);

  // Render routes & stops without disturbing live vehicle marker instances
  useEffect(() => {
    const routeGroup = routeLayerRef.current;
    const stopGroup = stopLayerRef.current;
    if (!routeGroup || !stopGroup) return;

    routeGroup.clearLayers();
    stopGroup.clearLayers();

    routes.forEach((route) => {
      const coords =
        route.coordinates && route.coordinates.length > 0
          ? route.coordinates
          : (route.orderedStops || route.stops || []).map((s) =>
              s.coords ? s.coords : [s.latitude, s.longitude]
            );

      if (!coords || coords.length < 2) return;

      const isHighlighted = !selectedRouteId || selectedRouteId === route.id;
      L.polyline(coords, {
        color: route.color || '#3B82F6',
        weight: isHighlighted ? 4.5 : 2.5,
        opacity: isHighlighted ? 0.9 : 0.3,
        dashArray: route.visibility === 'private' ? '8 6' : undefined,
        interactive: false,
      }).addTo(routeGroup);

      // Route names are already shown in the side panel; keep lines non-interactive
      // so pointer movement during zooming cannot trigger transient labels.
    });

    const stopMap = new Map();
    stops.forEach((s) => {
      if (typeof s.latitude === 'number' && typeof s.longitude === 'number') {
        stopMap.set(s.id, {
          ...s,
          coords: [s.latitude, s.longitude],
          color: '#3B82F6',
        });
      }
    });

    routes.forEach((route) => {
      const isHighlighted = !selectedRouteId || selectedRouteId === route.id;
      if (!isHighlighted) return;
      const routeStops = route.orderedStops || route.stops || [];
      routeStops.forEach((s) => {
        const lat = s.coords ? s.coords[0] : s.latitude;
        const lng = s.coords ? s.coords[1] : s.longitude;
        if (typeof lat !== 'number' || typeof lng !== 'number') return;
        stopMap.set(s.id, {
          ...s,
          coords: [lat, lng],
          color: route.color || '#3B82F6',
          routeCode: route.code || route.id,
        });
      });
    });

    stopMap.forEach((stop) => {
      const isSelectedStop = selectedStopId === stop.id;
      const stopDot = L.circleMarker(stop.coords, {
        radius: isSelectedStop ? 7.5 : 5,
        color: isSelectedStop ? '#F59E0B' : stop.color,
        weight: isSelectedStop ? 3 : 2,
        fillColor: theme === 'dark' ? '#0B111E' : '#FFFFFF',
        fillOpacity: 1,
      }).addTo(stopGroup);

      // Keep map navigation visually clean during zoom/tile redraws.
      // Stop selection remains available through the marker click handler.


      stopDot.on('click', () => {
        if (onSelectStopRef.current) onSelectStopRef.current(stop);
      });
    });
  }, [routes, stops, selectedRouteId, selectedStopId, theme]);

  // Render Journey History trail for the selected vehicle
  useEffect(() => {
    const trailGroup = trailLayerRef.current;
    if (!trailGroup) return;
    trailGroup.clearLayers();

    if (!Array.isArray(selectedTrail) || selectedTrail.length < 2) return;
    const latLngs = selectedTrail
      .filter((pt) => typeof pt.latitude === 'number' && typeof pt.longitude === 'number')
      .map((pt) => [pt.latitude, pt.longitude]);

    if (latLngs.length >= 2) {
      L.polyline(latLngs, {
        color: '#F59E0B',
        weight: 3,
        opacity: 0.85,
        dashArray: '4 5',
      }).addTo(trailGroup);
    }
  }, [selectedTrail]);

  // Reconcile vehicle markers in-place (smooth setLatLng + cleanup of removed/filtered vehicles)
  useEffect(() => {
    const vehicleGroup = vehicleLayerRef.current;
    if (!vehicleGroup) return;

    const markersMap = vehicleMarkersRef.current;
    const validIds = new Set();

    vehicles.forEach((vehicle) => {
      const coords =
        vehicle.coords ||
        (vehicle.gps ? [vehicle.gps.latitude, vehicle.gps.longitude] : null);
      if (!coords) return;

      validIds.add(vehicle.id);
      const isSelected = vehicle.id === selectedVehicleId;
      const icon = buildVehicleMarkerIcon(vehicle, isSelected, theme);
      const existingMarker = markersMap.get(vehicle.id);

      if (existingMarker) {
        existingMarker.setLatLng(coords);
        existingMarker.setIcon(icon);
        existingMarker.setZIndexOffset(isSelected ? 500 : 0);
      } else {
        const marker = L.marker(coords, {
          icon,
          zIndexOffset: isSelected ? 500 : 0,
        }).addTo(vehicleGroup);

        marker.on('click', () => {
          if (onSelectVehicleRef.current) {
            onSelectVehicleRef.current(vehicle);
          }
        });
        markersMap.set(vehicle.id, marker);
      }
    });

    // Clean up stale or filtered-out vehicle markers to prevent memory/DOM leaks
    for (const [id, marker] of markersMap.entries()) {
      if (!validIds.has(id)) {
        vehicleGroup.removeLayer(marker);
        markersMap.delete(id);
      }
    }
  }, [vehicles, selectedVehicleId, theme]);

  // Pan map smoothly when selected vehicle ID explicitly changes
  const lastPannedVehicleRef = useRef(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedVehicleId || lastPannedVehicleRef.current === selectedVehicleId) return;
    const match = vehicles.find((v) => v.id === selectedVehicleId);
    const coords =
      match?.coords || (match?.gps ? [match.gps.latitude, match.gps.longitude] : null);
    if (coords) {
      lastPannedVehicleRef.current = selectedVehicleId;
      map.panTo(coords, { animate: true, duration: 0.45 });
    }
  }, [selectedVehicleId, vehicles]);

  // Pan map smoothly when selected stop changes (if no vehicle selected)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedStopId || selectedVehicleId) return;
    const match = stops.find((s) => s.id === selectedStopId);
    if (match && typeof match.latitude === 'number' && typeof match.longitude === 'number') {
      map.panTo([match.latitude, match.longitude], { animate: true, duration: 0.45 });
    }
  }, [selectedStopId, selectedVehicleId, stops]);

  return (
    <div
      ref={containerRef}
      className={`relative z-0 overflow-hidden ${className}`}
      aria-label="TransitX OpenStreetMap real-time transit map"
    />
  );
}
