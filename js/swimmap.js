import { escapeHtml, fmtDuration } from './format.js';

/**
 * Build the optional open-water route playback section. Pool swims have no
 * route, so the caller filters them out before asking for the map.
 */
export function buildSwimMap({
  swims = [],
  dark = false,
  colors,
  mapId = 'swim-map',
  subtitle = 'Real elapsed time; the longest open-water swim sets the slider. A shorter swim stays at its finish.',
  longestLabel = 'longest swim',
  playback = true,
  title = 'Route playback',
} = {}) {
  const items = [];
  for (const [index, swim] of swims.entries()) {
    const route = Array.isArray(swim?.route) ? swim.route : [];
    const duration = Number(swim?.duration);
    if (route.length < 2 || !Number.isFinite(duration) || duration <= 0) continue;
    items.push({
      key: `s${index}`,
      label: String.fromCharCode(65 + index),
      name: String(swim?.activity?.name || ''),
      color: swim?.color || '#4DABF7',
      route,
      duration,
    });
  }
  if (!items.length) return { head: '', css: '', section: '', script: '' };

  const theme = colors || {
    border: '#222c38', panel2: '#0f151d', muted: '#8b949e', text: '#e6edf3',
  };
  const maxTime = Math.max(1, ...items.map((item) => item.duration));
  const sliderMax = Math.max(1, Math.round(maxTime));
  const readouts = items.map((item) => (
    `<span><i class="swim-map-dot" style="background:${item.color}"></i>
      ${item.label} · ${escapeHtml(item.name)}
      <b id="readout-${item.key}">0:00</b></span>`
  )).join('');
  const legendItems = [...new Map(items.map((item) => [
    `${item.color}:${item.name}`,
    item,
  ])).values()];
  const legend = legendItems.map((item) => (
    `<span><i class="swim-map-dot" style="background:${item.color}"></i>${escapeHtml(item.name)}</span>`
  )).join('');
  const playbackSection = `<div class="swim-playback">
      <div class="swim-playback-head"><strong id="playback-time">0:00</strong>
        <span class="muted">${escapeHtml(longestLabel)} ${escapeHtml(fmtDuration(maxTime))}</span></div>
      <input id="time-slider" type="range" min="0" max="${sliderMax}"
        step="1" value="0" aria-label="Real elapsed time">
      <div class="swim-readouts">${readouts}</div>
    </div>`;

  const section = `<section class="panel">
    <h2>${escapeHtml(title)}</h2>
    <p class="sub">${escapeHtml(subtitle)}</p>
    <div id="${escapeHtml(mapId)}" class="swim-map"></div>
    ${playback ? playbackSection : `<div class="swim-readouts swim-legend">${legend}</div>`}
  </section>`;

  const tileUrl = dark
    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
    : 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
  const tileAttribution = dark
    ? 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors, and the GIS user community'
    : 'Tiles &copy; Esri &mdash; Sources: Esri, HERE, Garmin, USGS, Intermap, INCREMENT P, NRCan, Esri Japan, METI, Esri China (Hong Kong), Esri Korea, Esri (Thailand), NGCC, &copy; OpenStreetMap contributors, and the GIS User Community';
  const data = items.map((item) => ({
    key: item.key,
    color: item.color,
    duration: item.duration,
    route: item.route,
  }));
  const script = `<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
(() => {
  const data = ${JSON.stringify(data)};
  const playback = ${JSON.stringify(playback)};
  const mapElement = document.getElementById(${JSON.stringify(mapId)});
  const slider = playback ? document.getElementById('time-slider') : null;
  if (!mapElement || (playback && !slider)) return;
  const clock = (seconds) => {
    const total = Math.max(0, Math.round(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    return hours
      ? hours + ':' + String(minutes).padStart(2, '0') + ':' + String(secs).padStart(2, '0')
      : minutes + ':' + String(secs).padStart(2, '0');
  };
  const positionAt = (route, seconds) => {
    if (seconds <= route[0].t) return route[0];
    if (seconds >= route[route.length - 1].t) return route[route.length - 1];
    let low = 0;
    let high = route.length - 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (route[middle].t < seconds) low = middle + 1;
      else high = middle;
    }
    const after = route[low];
    const before = route[low - 1];
    const span = after.t - before.t;
    const fraction = span > 0 ? (seconds - before.t) / span : 0;
    return {
      lat: before.lat + fraction * (after.lat - before.lat),
      lon: before.lon + fraction * (after.lon - before.lon),
    };
  };

  let markers = null;
  const baseLines = [];
  let selectionLayer = null;
  if (window.L) {
    const map = L.map(mapElement, { scrollWheelZoom: true });
    L.tileLayer(${JSON.stringify(tileUrl)}, {
      maxZoom: 18,
      attribution: ${JSON.stringify(tileAttribution)},
    }).addTo(map);
    for (const item of data) {
      baseLines.push(L.polyline(item.route.map((point) => [point.lat, point.lon]), {
        color: item.color,
        weight: 4,
        opacity: 0.9,
      }).addTo(map));
    }
    selectionLayer = L.layerGroup().addTo(map);
    const allPoints = data.flatMap((item) => item.route)
      .map((point) => [point.lat, point.lon]);
    map.fitBounds(L.latLngBounds(allPoints), { padding: [24, 24] });
    if (playback) {
      markers = data.map((item) => L.circleMarker(
        [item.route[0].lat, item.route[0].lon],
        { radius: 8, color: '#fff', weight: 2, fillColor: item.color, fillOpacity: 1 },
      ).addTo(map));
    }
  } else {
    mapElement.innerHTML =
      '<p class="map-error">Map unavailable: Leaflet/Esri basemap could not load (internet required).</p>';
  }

  const routeSlice = (route, start, end, key) => {
    const usable = route.filter((point) => Number.isFinite(point[key]));
    if (usable.length < 2) return null;
    const low = Math.max(start, usable[0][key]);
    const high = Math.min(end, usable[usable.length - 1][key]);
    if (!(high > low)) return null;
    const at = (value) => {
      if (value <= usable[0][key]) return usable[0];
      if (value >= usable[usable.length - 1][key]) return usable[usable.length - 1];
      let left = 0;
      let right = usable.length - 1;
      while (left < right) {
        const middle = Math.floor((left + right) / 2);
        if (usable[middle][key] < value) left = middle + 1;
        else right = middle;
      }
      const after = usable[left];
      const before = usable[left - 1];
      const span = after[key] - before[key];
      const fraction = span > 0 ? (value - before[key]) / span : 0;
      return {
        lat: before.lat + fraction * (after.lat - before.lat),
        lon: before.lon + fraction * (after.lon - before.lon),
      };
    };
    const points = [at(low)];
    for (const point of usable) {
      if (point[key] > low && point[key] < high) points.push(point);
    }
    points.push(at(high));
    return points;
  };

  const applySelection = (detail) => {
    if (!selectionLayer) return;
    selectionLayer.clearLayers();
    baseLines.forEach((line) => line.setStyle({ opacity: 0.9, weight: 4 }));
    if (!detail || !(detail.end > detail.start)) return;
    const key = detail.mode === 'distance' ? 'd' : 't';
    data.forEach((item, index) => {
      const points = routeSlice(item.route, detail.start, detail.end, key);
      if (!points || points.length < 2) return;
      const coords = points.map((point) => [point.lat, point.lon]);
      L.polyline(coords, {
        color: item.color, weight: 7, opacity: 1, lineCap: 'round',
      }).addTo(selectionLayer);
      for (const point of [coords[0], coords[coords.length - 1]]) {
        L.circleMarker(point, {
          radius: 5, color: '#fff', weight: 2,
          fillColor: item.color, fillOpacity: 1,
        }).addTo(selectionLayer);
      }
      baseLines[index]?.setStyle({ opacity: 0.22 });
    });
  };
  document.addEventListener('focus-selection', (event) => applySelection(event.detail));

  const update = () => {
    if (!playback) return;
    const seconds = Number(slider.value);
    document.getElementById('playback-time').textContent = clock(seconds);
    data.forEach((item, index) => {
      const at = Math.min(seconds, item.duration);
      document.getElementById('readout-' + item.key).textContent =
        clock(at) + (seconds >= item.duration ? ' · finished' : '');
      if (markers) {
        const point = positionAt(item.route, at);
        markers[index].setLatLng([point.lat, point.lon]);
      }
    });
    document.dispatchEvent(new CustomEvent('focus-playback', { detail: { seconds } }));
  };
  if (playback) {
    slider.addEventListener('input', update);
    update();
  }
})();
</script>`;

  const css = `
.swim-map { height:360px; overflow:hidden; border-radius:10px;
  border:1px solid ${theme.border}; background:${theme.panel2}; }
.swim-playback { display:flex; flex-direction:column; gap:8px; margin-top:12px; }
.swim-playback-head { display:flex; justify-content:space-between; gap:12px;
  color:${theme.muted}; font-size:11px; }
.swim-playback input[type="range"] { width:100%; accent-color:${items[0].color}; }
.swim-readouts { display:flex; gap:20px; flex-wrap:wrap; color:${theme.muted};
  font-size:11px; }
.swim-readouts b { color:${theme.text}; font-variant-numeric:tabular-nums; }
.swim-map-dot { display:inline-block; width:8px; height:8px; border-radius:50%;
  margin-right:5px; }
`;

  return {
    head: '<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">',
    css,
    section,
    script,
  };
}
