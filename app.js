window.onerror = function(msg, url, line) {
  const h = document.getElementById("hintText");
  if (h) { h.textContent = "Ошибка JS (стр. " + line + "): " + msg; h.style.color = "#f87171"; }
};

const R_EARTH = 6371000;
const toRad = (d) => d * Math.PI / 180;
const toDeg = (r) => (r * 180 / Math.PI + 360) % 360;

function calcDistance(lat1, lon1, lat2, lon2) {
  const f1 = toRad(lat1), f2 = toRad(lat2), df = toRad(lat2 - lat1), dl = toRad(lon2 - lon1);
  const a = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
  return 2 * R_EARTH * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function calcBearing(lat1, lon1, lat2, lon2) {
  const f1 = toRad(lat1), f2 = toRad(lat2), dl = toRad(lon2 - lon1);
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return toDeg(Math.atan2(y, x));
}

function destPoint(lat, lon, brngDeg, distMeters) {
  const d = distMeters / R_EARTH, t = toRad(brngDeg), f1 = toRad(lat), l1 = toRad(lon);
  const f2 = Math.asin(Math.sin(f1) * Math.cos(d) + Math.cos(f1) * Math.sin(d) * Math.cos(t));
  const l2 = l1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(f1), Math.cos(d) - Math.sin(f1) * Math.sin(f2));
  return { lat: f2 * 180 / Math.PI, lng: ((l2 * 180 / Math.PI + 540) % 360) - 180 };
}

function intersectBearings(p1, brng1, p2, brng2) {
  const f1 = toRad(p1.lat), l1 = toRad(p1.lng), f2 = toRad(p2.lat), l2 = toRad(p2.lng);
  const t13 = toRad(brng1), t23 = toRad(brng2), df = f2 - f1, dl = l2 - l1;
  const d12 = 2 * Math.asin(Math.sqrt(Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2));
  if (d12 === 0) return null;
  let ta = Math.acos((Math.sin(f2) - Math.sin(f1) * Math.cos(d12)) / (Math.sin(d12) * Math.cos(f1)));
  let tb = Math.acos((Math.sin(f1) - Math.sin(f2) * Math.cos(d12)) / (Math.sin(d12) * Math.cos(f2)));
  if (isNaN(ta) || isNaN(tb)) return null;
  const t12 = Math.sin(dl) > 0 ? ta : 2 * Math.PI - ta;
  const t21 = Math.sin(dl) > 0 ? 2 * Math.PI - tb : tb;
  const a1 = ((t13 - t12 + Math.PI) % (2 * Math.PI)) - Math.PI;
  const a2 = ((t21 - t23 + Math.PI) % (2 * Math.PI)) - Math.PI;
  if (Math.sin(a1) * Math.sin(a2) <= 0) return null;
  const a3 = Math.acos(-Math.cos(a1) * Math.cos(a2) + Math.sin(a1) * Math.sin(a2) * Math.cos(d12));
  const d13 = Math.atan2(Math.sin(d12) * Math.sin(a1) * Math.sin(a2), Math.cos(a2) + Math.cos(a1) * Math.cos(a3));
  const f3 = Math.asin(Math.sin(f1) * Math.cos(d13) + Math.cos(f1) * Math.sin(d13) * Math.cos(t13));
  const dl13 = Math.atan2(Math.sin(t13) * Math.sin(d13) * Math.cos(f1), Math.cos(d13) - Math.sin(f1) * Math.sin(f3));
  const res = { lat: f3 * 180 / Math.PI, lng: (((l1 + dl13) * 180 / Math.PI + 540) % 360) - 180 };
  return calcDistance(p1.lat, p1.lng, res.lat, res.lng) > 50000 ? null : res;
}

function buildSectorPolygon(lat, lng, startDeg, endDeg, radiusM) {
  const pts = Array.of(L.latLng(lat, lng));
  let span = (endDeg - startDeg + 360) % 360;
  if (span === 0) span = 360;
  const steps = Math.max(10, Math.ceil(span / 4));
  for (let i = 0; i <= steps; i++) {
    const p = destPoint(lat, lng, (startDeg + (span * i) / steps) % 360, radiusM);
    pts.push(L.latLng(p.lat, p.lng));
  }
  pts.push(L.latLng(lat, lng));
  return pts;
}

const map = L.map("map", { zoomControl: false }).setView(L.latLng(56.6344, 47.8999), 12);
const uEsri = "https://server." + "arcgisonline." + "com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const uRef  = "https://server." + "arcgisonline." + "com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
const uOsm  = "https://tile." + "openstreetmap." + "org/{z}/{x}/{y}.png";

const layers = {
  hybrid: L.layerGroup(Array.of(L.tileLayer(uEsri, { maxZoom: 19 }), L.tileLayer(uRef, { maxZoom: 19 }))),
  dark: L.tileLayer(uOsm, { maxZoom: 19, className: "dark-tiles" }),
  light: L.tileLayer(uOsm, { maxZoom: 19 })
};
let currentLayer = layers.hybrid.addTo(map);
document.getElementById("mapTheme").onchange = (e) => {
  if (currentLayer) map.removeLayer(currentLayer);
  currentLayer = Reflect.get(layers, e.target.value).addTo(map);
};

let mogsState = {};
for (let i = 1; i <= 12; i++) Reflect.set(mogsState, i, { id: i, blue: null, green: null, sector: null, factSector: null });
let targets = new Array(), nextTargetId = 1, isDay = true, targetsMoving = false;
let currentRole = "cmd", clickMode = "greenMog";
let pendingGreenPt = null, tempTargetStart = null, tempTargetMarker = null, selectedTargetForAssign = null;

const unitsLayer = L.layerGroup().addTo(map);
const routesLayer = L.layerGroup().addTo(map);
const targetsLayer = L.layerGroup().addTo(map);
const vectorsLayer = L.layerGroup().addTo(map);
const triRaysLayer = L.layerGroup().addTo(map);
const hintText = document.getElementById("hintText");
const routeBanner = document.getElementById("routeBanner");

function getMyMogId() { return currentRole.startsWith("mog_") ? Number(currentRole.slice(4)) : null; }
let lastRouteKey = "";
async function updateRoadRoute(mog) {
  routesLayer.clearLayers();
  const myId = getMyMogId();
  if (!myId || myId !== mog.id || !mog.blue || !mog.green) {
    routeBanner.style.display = "none";
    lastRouteKey = "";
    return;
  }
  const distDirect = calcDistance(mog.blue.lat, mog.blue.lng, mog.green.lat, mog.green.lng);
  if (distDirect <= 50) {
    mog.blue = { lat: mog.green.lat, lng: mog.green.lng };
    mog.green = null;
    routeBanner.style.display = "block";
    routeBanner.style.background = "rgba(3, 105, 161, 0.95)";
    routeBanner.textContent = "✅ МОГ-" + mog.id + ": Вы прибыли на позицию (<= 50 м).";
    setTimeout(() => { if (!mog.green) routeBanner.style.display = "none"; }, 4000);
    broadcastState();
    renderAll();
    return;
  }
  routeBanner.style.display = "block";
  routeBanner.style.background = "rgba(20, 83, 45, 0.95)";
  const key = mog.blue.lat.toFixed(4) + "," + mog.blue.lng.toFixed(4) + "->" + mog.green.lat.toFixed(4) + "," + mog.green.lng.toFixed(4);
  if (key === lastRouteKey && window._cachedRouteCoords) {
    L.polyline(window._cachedRouteCoords, { color: "#4ade80", weight: 5, opacity: 0.85 }).addTo(routesLayer);
    return;
  }
  lastRouteKey = key;
  try {
    const u = "https://router." + "project-osrm." + "org/route/v1/driving/" + mog.blue.lng + "," + mog.blue.lat + ";" + mog.green.lng + "," + mog.green.lat + "?overview=full&geometries=geojson";
    const data = await (await fetch(u)).json();
    if (data.routes && data.routes.length > 0) {
      const r = Reflect.get(data.routes, 0);
      window._cachedRouteCoords = r.geometry.coordinates.map((c) => L.latLng(Reflect.get(c, 1), Reflect.get(c, 0)));
      L.polyline(window._cachedRouteCoords, { color: "#4ade80", weight: 5, opacity: 0.9 }).addTo(routesLayer);
      routeBanner.textContent = "🚙 МАРШ МОГ-" + mog.id + ": " + (r.distance / 1000).toFixed(1) + " км • ~" + Math.max(1, Math.round(r.duration / 60)) + " мин (" + Math.round(distDirect) + " м)";
      return;
    }
  } catch (e) {}
  window._cachedRouteCoords = Array.of(L.latLng(mog.blue.lat, mog.blue.lng), L.latLng(mog.green.lat, mog.green.lng));
  L.polyline(window._cachedRouteCoords, { color: "#4ade80", weight: 4, dashArray: "8,8" }).addTo(routesLayer);
  routeBanner.textContent = "🚙 МАРШ МОГ-" + mog.id + ": направление • " + Math.round(distDirect) + " м";
}

function renderUnitsAndSectors() {
  unitsLayer.clearLayers();
  const detectR = isDay ? 4000 : 1000, myId = getMyMogId();
  Object.values(mogsState).forEach((m) => {
    if (!m.blue && !m.green) return;
    const showDet = (currentRole === "cmd" || myId === m.id);
    const activePos = m.green || m.blue;
    if (showDet && activePos) {
      const cPos = L.latLng(activePos.lat, activePos.lng);
      L.circle(cPos, { radius: detectR, color: "#38bdf8", weight: 1.2, dashArray: "8,8", fillOpacity: 0.01, interactive: false }).addTo(unitsLayer);
      L.circle(cPos, { radius: 1000, color: "#94a3b8", weight: 1.5, dashArray: "5,6", fillOpacity: 0.01, interactive: false }).addTo(unitsLayer);
      if (m.blue && m.factSector && m.factSector.anchorLat !== undefined) {
        if (calcDistance(m.blue.lat, m.blue.lng, m.factSector.anchorLat, m.factSector.anchorLng) > 100) {
          m.factSector = null;
          m.factSectorClearedTs = Date.now();
          if (myId === m.id) {
            hintText.textContent = "🛡 Сектор позиции «на месте» сброшен (смещение > 100 м).";
            setTimeout(() => broadcastState(), 50);
          }
        }
      }
      const effSector = (m.green && m.sector) ? m.sector : (m.factSector || m.sector);
      if (effSector && effSector.from !== null && effSector.to !== null) {
        const allowPoly = buildSectorPolygon(activePos.lat, activePos.lng, Number(effSector.to), Number(effSector.from), 1000);
        L.polygon(allowPoly, { color: "#22c55e", weight: 2.5, fillColor: "#22c55e", fillOpacity: 0.24, interactive: false }).addTo(unitsLayer);
      } else {
        L.circle(cPos, { radius: 1000, color: "#22c55e", weight: 2, fillColor: "#22c55e", fillOpacity: 0.16, interactive: false }).addTo(unitsLayer);
      }
    }
    if (m.blue) {
      const bm = L.circleMarker(L.latLng(m.blue.lat, m.blue.lng), { radius: 9, color: "#fff", weight: 2, fillColor: "#0284c7", fillOpacity: 1 }).addTo(unitsLayer);
      bm.bindTooltip("МОГ-" + m.id + " (ФАКТ)", { permanent: true, direction: "top", offset: L.point(0, -6), className: "mog-lbl-blue" });
      bm.on("click", (ev) => { L.DomEvent.stopPropagation(ev); handleMogClick(m.id); });
    }
    if (m.green) {
      const gm = L.circleMarker(L.latLng(m.green.lat, m.green.lng), { radius: 9, color: "#fff", weight: 2, fillColor: "#16a34a", fillOpacity: 1 }).addTo(unitsLayer);
      gm.bindTooltip("МОГ-" + m.id + " (ПЛАН)", { permanent: true, direction: "bottom", offset: L.point(0, 8), className: "mog-lbl-green" });
      gm.on("click", (ev) => { L.DomEvent.stopPropagation(ev); handleMogClick(m.id); });
      if (m.blue) L.polyline(Array.of(L.latLng(m.blue.lat, m.blue.lng), L.latLng(m.green.lat, m.green.lng)), { color: "#4ade80", weight: 1.5, dashArray: "4,6", opacity: 0.7 }).addTo(unitsLayer);
    }
  });
  const myMog = myId ? Reflect.get(mogsState, myId) : null;
  if (myMog) updateRoadRoute(myMog);
  else { routesLayer.clearLayers(); routeBanner.style.display = "none"; }
}
let pendingFactMogId = null;
function handleMogClick(mogId) {
  if (currentRole === "cmd" && clickMode !== "assign") {
    const m = Reflect.get(mogsState, mogId);
    if (m && m.blue) {
      pendingFactMogId = mogId;
      pendingGreenPt = null;
      const curSec = m.factSector || m.sector;
      document.getElementById("sectorModalTitle").textContent = "МОГ-" + mogId + " (ФАКТ): сектор запрета (1000 м)";
      document.getElementById("secFrom").value = curSec ? curSec.from : "";
      document.getElementById("secTo").value = curSec ? curSec.to : "";
      document.getElementById("sectorModal").style.display = "block";
    }
    return;
  }
  if (currentRole !== "cmd" || clickMode !== "assign") return;
  if (!selectedTargetForAssign) { hintText.textContent = "Сначала нажмите на ЦЕЛЬ, затем на МОГ!"; return; }
  const tgt = targets.find((t) => t.id === selectedTargetForAssign);
  if (tgt) {
    tgt.assignedMogId = (tgt.assignedMogId === mogId) ? null : mogId;
    hintText.textContent = tgt.assignedMogId ? "✅ ЦУ: Ц-" + tgt.id + " -> МОГ-" + mogId : "ЦУ снято";
  }
  selectedTargetForAssign = null; setClickMode("greenMog"); broadcastState(); renderAll();
}

function renderTargetsAndVectors() {
  targetsLayer.clearLayers(); vectorsLayer.clearLayers();
  const listEl = document.getElementById("infoList"), myId = getMyMogId();
  let html = "";
  targets.forEach((t) => {
    const isSel = (selectedTargetForAssign === t.id), tPos = L.latLng(t.lat, t.lng);
    const tm = L.circleMarker(tPos, { radius: isSel ? 11 : 8, color: isSel ? "#fff" : "#ffd23f", weight: 2.5, fillColor: "#dc2626", fillOpacity: 1 }).addTo(targetsLayer);
    tm.bindTooltip(t.assignedMogId ? ("Ц-" + t.id + " -> М" + t.assignedMogId) : ("ЦЕЛЬ-" + t.id), { permanent: true, direction: "bottom", offset: L.point(0, 10), className: "vec-lbl-red" });
    tm.on("click", (ev) => { L.DomEvent.stopPropagation(ev); selectedTargetForAssign = (selectedTargetForAssign === t.id) ? null : t.id; updateClearTargetsBtn(); hintText.textContent = selectedTargetForAssign ? ("Выбрана ЦЕЛЬ-" + t.id + ". Нажмите «Удалить» или кликните снова.") : "Выделение снято."; renderTargetsAndVectors(); });
    const tip = destPoint(t.lat, t.lng, t.heading, 650);
    L.polyline(Array.of(tPos, L.latLng(tip.lat, tip.lng)), { color: "#ffd23f", weight: 3 }).addTo(targetsLayer);
    Object.values(mogsState).forEach((m) => {
      const pos = m.blue || m.green;
      if (!pos || (myId && myId !== m.id)) return;
      const az = Math.round(calcBearing(pos.lat, pos.lng, t.lat, t.lng));
      const dist = Math.round(calcDistance(pos.lat, pos.lng, t.lat, t.lng));
      const isAsg = (t.assignedMogId === m.id);
      L.polyline(Array.of(L.latLng(pos.lat, pos.lng), tPos), { color: isAsg ? "#ef4444" : "#38bdf8", weight: isAsg ? 3.5 : 2, dashArray: "7,7", opacity: 0.95 }).addTo(vectorsLayer);
      L.marker(L.latLng((pos.lat + t.lat) / 2, (pos.lng + t.lng) / 2), { interactive: false, icon: L.divIcon({ className: "", html: '<span class="' + (isAsg ? 'vec-lbl-red' : 'vec-lbl') + '">М' + m.id + '→Ц' + t.id + ': ' + String(az).padStart(3, "0") + '° (' + dist + 'м)</span>' }) }).addTo(vectorsLayer);
      const det = isDay ? 4000 : 1000;
      html += '<div class="card ' + (isAsg ? 'assigned' : (dist <= det ? 'zone-detect' : '')) + '"><div style="font-weight:800; color:' + (isAsg ? '#f87171' : '#38bdf8') + ';">МОГ-' + m.id + ' → Ц-' + t.id + (isAsg ? ' 🎯 ВАША ЦЕЛЬ' : '') + '</div><div class="card-big">Аз: ' + String(az).padStart(3, "0") + '°</div><div class="card-sub">Дальность: ' + dist + ' м</div></div>';
    });
  });
  listEl.innerHTML = html || '<div style="font-size:12px; color:#64748b; grid-column:1/-1;">Нет активных целей или позиций МОГ.</div>';
}

function renderAll() { renderUnitsAndSectors(); renderTargetsAndVectors(); }

document.getElementById("roleSelect").onchange = (e) => {
  currentRole = e.target.value;
  const isCmd = (currentRole === "cmd");
  document.querySelectorAll(".cmd-only").forEach((el) => el.style.display = isCmd ? "inline-block" : "none");
  document.querySelectorAll(".mog-only").forEach((el) => el.style.display = isCmd ? "none" : "inline-block");
  if (isCmd) setClickMode("greenMog");
  else {
    setClickMode("simMoveMog");
    const m = Reflect.get(mogsState, getMyMogId());
    if (m && (m.blue || m.green)) map.panTo(L.latLng((m.blue || m.green).lat, (m.blue || m.green).lng));
  }
  renderAll();
  for (let i = 1; i <= 12; i++) {
    const m = Reflect.get(mogsState, i);
    if (!m || !m.blue) continue;

    if (currentRole === "cmd" && typeof mogsLayer !== "undefined") {
      const hitCircle = L.circleMarker([m.blue.lat, m.blue.lng], {
        radius: 20, color: "#38bdf8", weight: 1, opacity: 0.35, fillColor: "#38bdf8", fillOpacity: 0.08
      }).addTo(mogsLayer);
      const onFactClick = (ev) => {
        L.DomEvent.stopPropagation(ev);
        if (clickMode === "assign" && selectedTargetForAssign) {
          const tg = targets.find((t) => t.id === selectedTargetForAssign);
          if (tg) {
            if (typeof saveHistory === "function") saveHistory();
            tg.assignedMogId = i;
            selectedTargetForAssign = null;
            if (typeof updateClearTargetsBtn === "function") updateClearTargetsBtn();
            hintText.textContent = "🎯 Цель Ц-" + tg.id + " назначена МОГ-" + i + ".";
            broadcastState();
            renderAll();
          }
          return;
        }
        