const map = L.map('map', { zoomControl: true });

L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> contributors &copy; <a href="https://carto.com/">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 20
}).addTo(map);

map.setView([22.3511148, 78.6677428], 5);



// Initial view (India)
map.setView([22.3511148, 78.6677428], 5);

// Layers & State
let pathCoords = [];             // [{lat, lng, t}, ...]
let polyline = L.polyline([], { color: '#6ee7ff', weight: 4 }).addTo(map);
let startMarker = null, currentMarker = null;
const checkpointLayer = L.layerGroup().addTo(map);

let startTime = null, elapsedTimer = null, totalMeters = 0;
let watchId = null; // geolocation watch ID

// UI elements
const gpsDot = document.getElementById('gpsDot');
const statDistance = document.getElementById('statDistance');
const statSpeed = document.getElementById('statSpeed');
const statPoints = document.getElementById('statPoints');
const statTime = document.getElementById('statTime');

const btnStart = document.getElementById('btnStart');
const btnPause = document.getElementById('btnPause');
const btnStop = document.getElementById('btnStop');
const btnCheckpoint = document.getElementById('btnCheckpoint');
const btnClear = document.getElementById('btnClear');
const btnExport = document.getElementById('btnExport');

// ------------------ Utilities ------------------
function fmtTime(ms){
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(s / 3600)).padStart(2,'0');
  const m = String(Math.floor((s % 3600) / 60)).padStart(2,'0');
  const ss = String(s % 60).padStart(2,'0');
  return `${h}:${m}:${ss}`;
}
function haversine(lat1, lon1, lat2, lon2){
  const R = 6371000; // meters
  const toRad = x => x * Math.PI / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1))*Math.cos(toRad(lat2))*Math.sin(dLon/2)**2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}
function updateStats(){
  const km = totalMeters / 1000;
  statDistance.textContent = km.toFixed(2) + ' km';
  statPoints.textContent = String(pathCoords.length);
  if(startTime){
    const elapsed = Date.now() - startTime;
    statTime.textContent = fmtTime(elapsed);
    const hours = Math.max(1e-6, elapsed / 3600000);
    statSpeed.textContent = (km / hours).toFixed(1) + ' km/h';
  }
}
function setGpsStatus(ok){
  gpsDot.classList.toggle('ok', !!ok);
}

// ------------------ Geolocation ------------------
function onLocation(pos){
  const { latitude: lat, longitude: lng, accuracy } = pos.coords;
  const t = Date.now();

  // Ignore very inaccurate points (>100m) to reduce jumps
  if (accuracy && accuracy > 100) return;

  pathCoords.push({lat, lng, t});
  polyline.addLatLng([lat, lng]);

  if(!startMarker){
    startMarker = L.marker([lat, lng], { title: 'Start' }).addTo(map);
  }
  if(!currentMarker){
    currentMarker = L.marker([lat, lng]).addTo(map);
  } else {
    currentMarker.setLatLng([lat, lng]);
  }

  // Distance accumulation
  const n = pathCoords.length;
  if(n > 1){
    const a = pathCoords[n-2], b = pathCoords[n-1];
    totalMeters += haversine(a.lat, a.lng, b.lat, b.lng);
  }
  map.setView([lat, lng], Math.max(map.getZoom(), 15));
  setGpsStatus(true);
  updateStats();
}
function onLocationError(err){
  console.warn('Geolocation error', err);
  setGpsStatus(false);
  if(err.code === 1){
    alert('Location permission denied. Please allow access and try again.');
  }
}

function startTracking(){
  if (watchId !== null) return; // already tracking
  startTime = startTime ?? Date.now();
  elapsedTimer = elapsedTimer || setInterval(updateStats, 1000);
  watchId = navigator.geolocation.watchPosition(onLocation, onLocationError, {
    enableHighAccuracy: true,
    maximumAge: 1000,
    timeout: 10000
  });
}
function pauseTracking(){
  if (watchId === null) return;
  navigator.geolocation.clearWatch(watchId);
  watchId = null;
  setGpsStatus(false);
}
function stopTracking(){
  pauseTracking();
  // Optionally: send to backend here
  // fetch('/api/track', { method:'POST', body: JSON.stringify(exportGeoJSON()) })
}

// ------------------ Checkpoints & Clear ------------------
function addCheckpoint(){
  if(!pathCoords.length) return;
  const last = pathCoords[pathCoords.length - 1];
  L.marker([last.lat, last.lng], { title: 'Checkpoint' }).addTo(checkpointLayer);
}
function clearAll(){
  pauseTracking();
  pathCoords = [];
  totalMeters = 0;
  startTime = null;
  if (elapsedTimer) { clearInterval(elapsedTimer); elapsedTimer = null; }
  polyline.setLatLngs([]);
  checkpointLayer.clearLayers();
  if (startMarker) { map.removeLayer(startMarker); startMarker = null; }
  if (currentMarker) { map.removeLayer(currentMarker); currentMarker = null; }
  updateStats();
}

// ------------------ Export ------------------
function exportGeoJSON(){
  const line = pathCoords.map(p => [p.lng, p.lat]); // GeoJSON uses [lng, lat]
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { startedAt: startTime, totalMeters },
        geometry: { type: 'LineString', coordinates: line }
      }
    ]
  };
}
function downloadGeoJSON(){
  const data = exportGeoJSON();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `track-${new Date().toISOString()}.geojson`;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

// ------------------ Wire up UI ------------------
btnStart.addEventListener('click', startTracking);
btnPause.addEventListener('click', pauseTracking);
btnStop.addEventListener('click', stopTracking);
btnCheckpoint.addEventListener('click', addCheckpoint);
btnClear.addEventListener('click', clearAll);
btnExport.addEventListener('click', downloadGeoJSON);

// Check environment
if (!('geolocation' in navigator)) {
  alert('Geolocation is not supported in this browser.');
}
// Ask for location permission & zoom to user immediately
window.addEventListener('load', () => {
  if ('geolocation' in navigator) {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        map.setView([latitude, longitude], 16); // zoom in
        L.marker([latitude, longitude], { title: 'You are here' }).addTo(map);
        setGpsStatus(true);
      },
      (err) => {
        console.warn('Initial location fetch failed:', err);
        alert('Please allow location access to use the app.');
      },
      {
        enableHighAccuracy: true,
        timeout: 10000
      }
    );
  } else {
    alert('Geolocation is not supported in your browser.');
  }
});
