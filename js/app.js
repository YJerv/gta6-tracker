import { MAP_LISTS, POI_DONE_KEY, POI_FAV_KEY, POI_FILTER_KEY, SKILLS_FOUND_KEY, SKILLS_GROUPS_KEY, STEAL_FOUND_KEY, WEAPONS_FOUND_KEY, isTabEnabled, readFilters, readIdList, writeFilters, writeIdList } from "./config.js";
import { escapeHtml } from "./html.js";
import { categoryColor, clampView, filterPois, gameToLngLat, lngLatToTile, mapCenter, tileUrl, MAX_ZOOM, MIN_ZOOM, MAP_BOUNDS } from "./poi-map.js";
import { illustrationCredits, mapViewForCar, mapViewForPoints, renderMain, parseRoute, ROUTES, skillTotals, stealTotals } from "./render.js";
import {
  STORAGE_KEY,
  buildCatalog,
  completionReport,
  emptyProgress,
  exportBundle,
  importBundle,
  normaliseProgress,
  revealId,
  setAllStoryOpen,
  setCash,
  setSpoilersHidden,
  setStoryOpen,
  toggleId,
} from "./progress.js";

const DATA_FILES = [...new Set([
  "meta", "story", "money", "collectibles", "secrets", "skills", "gear", "online", "pois",
  ...Object.keys(MAP_LISTS).filter((name) => isTabEnabled(name)),
])];

let state = null;
let deferredPrompt = null;

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { progress: emptyProgress(), warning: null };
    const result = normaliseProgress(JSON.parse(raw));
    if (!result.ok) {
      return { progress: emptyProgress(), warning: "Saved progress could not be read. Ticks start from empty." };
    }
    return { progress: result.progress, warning: null };
  } catch {
    return {
      progress: emptyProgress(),
      warning: "This browser blocked saved progress. Export a backup once saving works.",
    };
  }
}

function saveProgress(progress) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    state.storageWarning = null;
  } catch {
    state.storageWarning = "This browser blocked local save. Export a backup before you leave.";
  }
}

function currentRoute() {
  return { ...parseRoute(location.hash), areaId: state?.areaId || "all" };
}

function announce(text) {
  const live = document.getElementById("live");
  if (!live) return;
  live.textContent = "";
  live.textContent = text;
}

function applyTabVisibility() {
  let enabledCount = 0;
  document.querySelectorAll("[data-tab]").forEach((button) => {
    const enabled = isTabEnabled(button.dataset.tab);
    button.hidden = !enabled;
    if (enabled) enabledCount += 1;
    if (!enabled) {
      button.classList.remove("is-active");
      button.removeAttribute("aria-current");
    }
  });
  const tabs = document.querySelector(".tabs");
  if (tabs) tabs.hidden = enabledCount < 2;
  document.body.classList.toggle("single-tab", enabledCount < 2);
}

function syncDockHeight() {
  const dock = document.querySelector(".dock");
  const topbar = document.querySelector(".topbar");
  if (dock) {
    document.documentElement.style.setProperty("--dock", `${Math.ceil(dock.getBoundingClientRect().height)}px`);
  }
  if (topbar) {
    document.documentElement.style.setProperty("--topbar", `${Math.ceil(topbar.getBoundingClientRect().height)}px`);
  }
}

function openEnabledRoute() {
  const route = parseRoute(location.hash);
  const hash = `#/${route.section}${route.sub ? `/${route.sub}` : ""}`;
  if (location.hash !== hash) location.replace(hash);
}

function viewProgress() {
  const goals = (state.skillsFound || []).filter((id) => !id.includes("#"));
  return { ...state.progress, weaponPins: state.weaponFound || [], skillGoals: goals };
}

function syncChrome(route) {
  const report = completionReport(state.catalog, viewProgress());
  document.getElementById("view-title").textContent = ROUTES[route.section].title;
  document.title = `${ROUTES[route.section].title} · GTA VI Tracker`;
  const percent = document.getElementById("header-percent");
  const unit = document.getElementById("header-unit");
  if (route.section === "steal" && state.data.steal) {
    const count = stealTotals(state.data.steal.items, state.stealFound);
    percent.textContent = `${count.done}/${count.total}`;
    if (unit) unit.textContent = "spots";
  } else if (route.section === "skills" && state.data.skills) {
    const count = skillTotals(state.data.skills.items, state.skillsFound);
    percent.textContent = `${count.done}/${count.total}`;
    if (unit) unit.textContent = "goals";
  } else if (route.section === "all" && state.data.pois) {
    percent.textContent = `${state.poiDone.length}/${state.data.pois.items.length}`;
    if (unit) unit.textContent = "places";
  } else {
    percent.textContent = `${report.percent}%`;
    if (unit) unit.textContent = "done";
  }
  document.querySelectorAll("[data-tab]").forEach((button) => {
    const on = button.dataset.tab === route.section;
    button.classList.toggle("is-active", on);
    if (on) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  const hidden = state.progress.spoilersHidden;
  for (const id of ["spoiler-toggle", "sheet-spoiler"]) {
    const button = document.getElementById(id);
    button.setAttribute("aria-pressed", hidden ? "true" : "false");
    button.textContent = hidden ? "Spoilers hidden" : "Spoilers shown";
  }
  if (state.lastSection !== route.section) {
    state.lastSection = route.section;
    document.querySelector(".tabs .is-active")?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }
}

function fillExport() {
  const result = exportBundle(state.progress);
  if (!result.ok) return;
  const box = document.getElementById("export-text");
  if (box && document.activeElement !== box) box.value = JSON.stringify(result.bundle, null, 2);
  const dates = Object.values(state.data).map((file) => file.lastUpdated).sort();
  document.getElementById("data-stamp").textContent = `Content files last updated ${dates.at(-1)}.`;
}

let glideToken = 0;
let ignoreClicksUntil = 0;

function listSpec(section) {
  return MAP_LISTS[section] || null;
}

function listRows(spec) {
  const file = state.data[spec.id];
  if (!file) return [];
  if (spec.id === "steal" || spec.id === "skills") return file.items || [];
  return Array.isArray(file[spec.id]) ? file[spec.id] : [];
}

function render() {
  glideToken += 1;
  const route = currentRoute();
  const switched = Boolean(state.lastSection) && state.lastSection !== route.section;
  if (switched && MAP_LISTS[state.lastSection]) {
    state.scroll[state.lastSection] = window.scrollY;
    state.mapViews[state.lastSection] = { ...state.mapView };
  }
  if (switched) state.mapOpen = false;
  if (switched && MAP_LISTS[route.section]) {
    state.mapView = { ...(state.mapViews[route.section] || { x: 0, y: 0, scale: 1 }) };
    state.pendingScroll = state.scroll[route.section] || 0;
  }
  const spec = listSpec(route.section);
  const filters = spec ? state.filters[spec.id] : null;
  const main = document.getElementById("main");
  main.innerHTML = renderMain({
    data: state.data,
    catalog: state.catalog,
    progress: viewProgress(),
    route,
    storageWarning: state.storageWarning,
    canInstall: Boolean(deferredPrompt),
    cashError: state.cashError,
    listUi: filters ? { ...filters, selected: state.picked[spec.id], spot: state.spot?.[spec.id] || null } : null,
    stealFound: state.stealFound,
    skillsFound: state.skillsFound,
    skillGroups: state.skillGroups,
    poiUi: state.poiUi,
    poiId: state.poiId,
    carsUi: route.section === "cars" && filters ? { ...filters, selected: state.picked.cars } : null,
  });
  if (spec && state.picked[spec.id]) {
    const pins = [...main.querySelectorAll("[data-pin]")];
    const row = main.querySelector(`[data-open="${CSS.escape(state.picked[spec.id])}"]`);
    const onlyPin = pins.length === 1 && pins[0].dataset.pin === state.picked[spec.id];
    const noPin = pins.length === 0 && row;
    const kept = Boolean(row) && (onlyPin || noPin);
    if (!kept) {
      state.picked[spec.id] = null;
      state.mapView = { x: 0, y: 0, scale: 1 };
      render();
      return;
    }
  }
  applyMapTransform(state.mapView, { instant: true });
  main.dataset.ready = "true";
  main.dataset.section = route.section;
  if (route.sub) main.dataset.currentSub = route.sub;
  else delete main.dataset.currentSub;
  syncChrome(route);
  if (state.sheetOpen) fillExport();
  const about = document.getElementById("about-credits");
  document.body.classList.toggle("map-open", Boolean(state.mapOpen));
  syncDockHeight();
  if (about) about.textContent = illustrationCredits(state.data.story).join("\n\n");
  paintAllMap();
  if (state.pendingScroll != null) {
    const top = state.pendingScroll;
    state.pendingScroll = null;
    requestAnimationFrame(() => window.scrollTo(0, top));
  }
  if (state.restoreFocus) {
    const selector = state.restoreFocus;
    state.restoreFocus = null;
    document.querySelector(selector)?.focus();
  }
}

function commit(progress) {
  state.progress = progress;
  saveProgress(progress);
  render();
}

function openSheet() {
  state.sheetOpen = true;
  state.resetArmed = false;
  document.body.classList.add("sheet-open");
  const sheet = document.getElementById("sheet");
  sheet.hidden = false;
  document.getElementById("reset-btn").textContent = "Reset progress on this device";
  document.getElementById("import-message").textContent = "";
  fillExport();
  document.getElementById("close-sheet").focus();
}

function closeSheet() {
  if (!state?.sheetOpen) return;
  state.sheetOpen = false;
  state.resetArmed = false;
  document.body.classList.remove("sheet-open");
  document.getElementById("sheet").hidden = true;
  document.getElementById("settings-open").focus();
}

function splitTick(value) {
  const index = value.indexOf(":");
  return [value.slice(0, index), value.slice(index + 1)];
}

function downloadExport() {
  const result = exportBundle(state.progress);
  if (!result.ok) return;
  const blob = new Blob([JSON.stringify(result.bundle, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "gta6-tracker-progress.json";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function copyExport() {
  const text = document.getElementById("export-text").value;
  const message = document.getElementById("import-message");
  try {
    await navigator.clipboard.writeText(text);
    message.textContent = "Export copied.";
  } catch {
    const box = document.getElementById("export-text");
    box.focus();
    box.select();
    message.textContent = "Select the export box and copy it.";
  }
}

function importText() {
  const message = document.getElementById("import-message");
  let parsed;
  try {
    parsed = JSON.parse(document.getElementById("import-text").value);
  } catch {
    message.textContent = "That is not valid JSON.";
    return;
  }
  const result = importBundle(parsed);
  if (!result.ok) {
    message.textContent = result.error;
    return;
  }
  state.cashError = null;
  commit(result.progress);
  message.textContent = "Progress imported.";
}

function resetProgress() {
  const button = document.getElementById("reset-btn");
  if (!state.resetArmed) {
    state.resetArmed = true;
    button.textContent = "Tap again to erase ticks";
    return;
  }
  state.resetArmed = false;
  state.cashError = null;
  commit(emptyProgress());
  button.textContent = "Reset progress on this device";
  document.getElementById("import-message").textContent = "Progress reset on this device.";
}

async function installApp() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  try {
    await deferredPrompt.userChoice;
  } catch {
    /* The browser dismissed the prompt. */
  }
  deferredPrompt = null;
  render();
}

function onClick(event) {
  const target = event.target;
  if (!(target instanceof Element) || !state) return;
  if (Date.now() < ignoreClicksUntil) return;

  if (target.closest("[data-close-sheet], #close-sheet")) {
    closeSheet();
    return;
  }
  const tab = target.closest("[data-tab]");
  if (tab) {
    location.hash = `#/${tab.dataset.tab}`;
    return;
  }
  const sub = target.closest("[data-sub]");
  if (sub && sub.dataset.sub) {
    const route = parseRoute(location.hash);
    location.hash = `#/${route.section}/${sub.dataset.sub}`;
    return;
  }
  if (target.closest("[data-clear]")) {
    showAllPins();
    return;
  }
  const cluster = target.closest("[data-cluster]");
  if (cluster) {
    zoomStealCluster(cluster.dataset.cluster.split(",").filter(Boolean));
    return;
  }
  const spot = target.closest("[data-spot]");
  if (spot) {
    const section = currentRoute().section === "skills" ? "skills" : "steal";
    focusBoard(section, spot.dataset.item, spot.dataset.spot);
    return;
  }
  const poiFilters = target.closest("[data-poi-filters]");
  if (poiFilters) {
    state.poiUi.open = poiFilters.getAttribute("aria-expanded") !== "true";
    render();
    return;
  }
  const poiCats = target.closest("[data-poi-cats]");
  if (poiCats) {
    state.poiUi.hidden = poiCats.dataset.poiCats === "none"
      ? (state.data.pois?.categories || []).map((category) => category.key)
      : [];
    writePoiFilters();
    render();
    return;
  }
  const allZoom = target.closest("[data-all-zoom]");
  if (allZoom) {
    const stage = document.querySelector("[data-all-stage]");
    const rect = stage?.getBoundingClientRect();
    zoomAll(allZoom.dataset.allZoom === "in" ? 1 : -1, rect ? rect.left + rect.width / 2 : undefined, rect ? rect.top + rect.height / 2 : undefined);
    return;
  }
  const poiJump = target.closest("[data-poi-zoom]");
  if (poiJump) {
    const [lng, lat] = poiJump.dataset.poiZoom.split(",").map(Number);
    zoomAllTo(lng, lat, (state.poiView?.zoom || 9) + 2);
    return;
  }
  const poi = target.closest("[data-poi]");
  if (poi) {
    state.poiId = state.poiId === poi.dataset.poi ? null : poi.dataset.poi;
    paintAllMap();
    return;
  }
  if (target.closest("[data-map-open]")) {
    setMapOpen(true);
    return;
  }
  if (target.closest("[data-map-close]")) {
    setMapOpen(false);
    return;
  }
  const skillGroup = target.closest("[data-skill-group]");
  if (skillGroup) {
    const name = skillGroup.dataset.skillGroup;
    const closed = state.skillGroups.includes(name);
    state.skillGroups = closed
      ? state.skillGroups.filter((item) => item !== name)
      : state.skillGroups.concat(name);
    writeIdList(localStorage, SKILLS_GROUPS_KEY, state.skillGroups);
    state.restoreFocus = `[data-skill-group="${CSS.escape(name)}"]`;
    render();
    announce(closed ? "Shown." : "Hidden.");
    return;
  }
  const blockToggle = target.closest("[data-block-toggle]");
  if (blockToggle) {
    const open = blockToggle.getAttribute("aria-expanded") !== "true";
    blockToggle.setAttribute("aria-expanded", open ? "true" : "false");
    blockToggle.querySelector(".chevron")?.classList.toggle("is-open", open);
    const body = blockToggle.parentElement?.querySelector(".block-body");
    if (body) body.hidden = !open;
    return;
  }
  const pinOpen = target.closest("[data-pin], [data-open]");
  if (pinOpen && !(pinOpen instanceof HTMLSelectElement)) {
    const spec = listSpec(currentRoute().section);
    if (spec?.id === "steal" || spec?.id === "skills") focusBoard(spec.id, pinOpen.dataset.open || pinOpen.dataset.pin, null);
    else focusPin(pinOpen.dataset.pin || pinOpen.dataset.open);
    return;
  }
  const zoom = target.closest("[data-map-zoom]");
  if (zoom) {
    const delta = zoom.dataset.mapZoom === "in" ? 0.4 : -0.4;
    state.mapView.scale += delta;
    clampMap();
    applyMapTransform();
    return;
  }
  const area = target.closest("[data-area]");
  if (area) {
    state.areaId = area.dataset.area;
    render();
    return;
  }
  const goto = target.closest("[data-goto]");
  if (goto) {
    if (location.hash === goto.dataset.goto) render();
    else location.hash = goto.dataset.goto;
    return;
  }
  const tick = target.closest("[data-tick]");
  if (tick) {
    const [list, id] = splitTick(tick.dataset.tick);
    if (list === "steal") {
      const has = state.stealFound.includes(id);
      state.stealFound = has ? state.stealFound.filter((item) => item !== id) : state.stealFound.concat(id);
      writeIdList(localStorage, STEAL_FOUND_KEY, state.stealFound);
      render();
      announce(has ? "Cleared." : "Ticked.");
      return;
    }
    if (list === "poiDone" || list === "poiFav") {
      const bucket = list === "poiDone" ? "poiDone" : "poiFav";
      const key = list === "poiDone" ? POI_DONE_KEY : POI_FAV_KEY;
      const has = state[bucket].includes(id);
      state[bucket] = has ? state[bucket].filter((item) => item !== id) : state[bucket].concat(id);
      writeIdList(localStorage, key, state[bucket]);
      paintAllMap();
      syncChrome(currentRoute());
      announce(has ? "Cleared." : "Ticked.");
      return;
    }
    if (list === "skills") {
      const has = state.skillsFound.includes(id);
      state.skillsFound = has ? state.skillsFound.filter((item) => item !== id) : state.skillsFound.concat(id);
      writeIdList(localStorage, SKILLS_FOUND_KEY, state.skillsFound);
      render();
      announce(has ? "Cleared." : "Ticked.");
      return;
    }
    if (list === "weaponPins") {
      const has = state.weaponFound.includes(id);
      state.weaponFound = has ? state.weaponFound.filter((item) => item !== id) : state.weaponFound.concat(id);
      writeIdList(localStorage, WEAPONS_FOUND_KEY, state.weaponFound);
      render();
      announce(has ? "Cleared." : "Ticked.");
      return;
    }
    const result = toggleId(state.progress, list, id);
    if (result.ok) {
      state.cashError = null;
      commit(result.progress);
      announce(result.on ? "Ticked." : "Cleared.");
    }
    return;
  }
  const reveal = target.closest("[data-reveal]");
  if (reveal) {
    commit(revealId(state.progress, reveal.dataset.reveal));
    announce("Shown.");
    return;
  }
  const missionToggle = target.closest("[data-mission-toggle]");
  if (missionToggle) {
    const id = missionToggle.dataset.missionToggle;
    const open = missionToggle.getAttribute("aria-expanded") !== "true";
    state.restoreFocus = `[data-mission-toggle="${id}"]`;
    commit(setStoryOpen(state.progress, "missions", id, open));
    return;
  }
  const chapterToggle = target.closest("[data-chapter-toggle]");
  if (chapterToggle) {
    const id = chapterToggle.dataset.chapterToggle;
    const open = chapterToggle.getAttribute("aria-expanded") !== "true";
    state.restoreFocus = `[data-chapter-toggle="${id}"]`;
    commit(setStoryOpen(state.progress, "chapters", id, open));
    return;
  }
  const fold = target.closest("[data-story-fold]");
  if (fold) {
    commit(setAllStoryOpen(state.progress, state.catalog, fold.dataset.storyFold === "expand"));
    return;
  }
  if (target.closest("#spoiler-toggle, #sheet-spoiler")) {
    commit(setSpoilersHidden(state.progress, !state.progress.spoilersHidden));
    return;
  }
  if (target.closest("#settings-open")) {
    openSheet();
    return;
  }
  if (target.closest("[data-install]")) {
    installApp();
    return;
  }
  if (target.closest("#download-export")) {
    downloadExport();
    return;
  }
  if (target.closest("#copy-export")) {
    copyExport();
    return;
  }
  if (target.closest("#import-btn")) {
    importText();
    return;
  }
  if (target.closest("#reset-btn")) {
    resetProgress();
  }
}

function onFilter(event) {
  const node = event.target;
  if (!(node instanceof Element) || !state) return;
  if (node instanceof HTMLInputElement && node.dataset.poiSearch != null) {
    state.poiUi.q = node.value;
    writePoiFilters();
    paintAllMap();
    return;
  }
  if (node instanceof HTMLInputElement && node.dataset.poiCat) {
    const hidden = new Set(state.poiUi.hidden);
    if (node.checked) hidden.delete(node.dataset.poiCat);
    else hidden.add(node.dataset.poiCat);
    state.poiUi.hidden = [...hidden];
    writePoiFilters();
    paintAllMap();
    return;
  }
  if (node instanceof HTMLInputElement && node.dataset.poiFlag) {
    state.poiUi[node.dataset.poiFlag] = node.checked;
    writePoiFilters();
    paintAllMap();
    return;
  }
  const select = node instanceof HTMLSelectElement ? node : node.closest("select");
  const kind = select && select.dataset.filter;
  if (!kind) return;
  const spec = listSpec(currentRoute().section) || MAP_LISTS.cars;
  const filters = state.filters[spec.id];
  if (!filters || filters[kind] === select.value) return;
  filters[kind] = select.value;
  writeFilters(localStorage, state.filters);
  ignoreClicksUntil = Date.now() + 500;
  render();
}

function onSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || form.id !== "cash-form" || !state) return;
  event.preventDefault();
  const data = new FormData(form);
  const result = setCash(state.progress, { cash: data.get("cash"), note: data.get("note") });
  if (!result.ok) {
    state.cashError = result.error;
    render();
    return;
  }
  state.cashError = null;
  commit(result.progress);
  announce("Cash saved.");
}

const mapPointers = new Map();
let mapPinch = null;

function mapFrame() {
  const stage = document.querySelector("[data-map-stage]");
  const layer = document.querySelector("[data-map-layer]");
  if (!stage || !layer || !stage.clientWidth) return null;
  return {
    stageW: stage.clientWidth,
    stageH: stage.clientHeight,
    ratio: Number(layer.dataset.mapRatio) || 1,
  };
}

function stealItems() {
  return state.data.steal?.items || [];
}

function stealSpot(id) {
  for (const item of stealItems()) {
    const spot = item.locations.find((place) => place.id === id);
    if (spot) return spot;
  }
  return null;
}

function focusBoard(section, itemId, spotId, { animate = true } = {}) {
  const from = { ...state.mapView };
  state.picked[section] = itemId;
  if (!state.spot) state.spot = {};
  state.spot[section] = spotId || null;
  render();
  const item = (state.data[section]?.items || []).find((entry) => entry.id === itemId);
  const points = !item ? [] : (spotId ? item.locations.filter((place) => place.id === spotId) : item.locations);
  const frame = mapFrame();
  if (!points.length || !frame || state.picked[section] !== itemId) {
    if (!points.length) {
      const home = { x: 0, y: 0, scale: 1 };
      if (animate) glideMap(from, home);
      else {
        state.mapView = home;
        applyMapTransform(home, { instant: true });
      }
    }
    return;
  }
  const to = points.length === 1 ? mapViewForCar(points[0], frame) : mapViewForPoints(points, frame);
  if (animate) {
    glideMap(from, to);
    document.querySelector("[data-map-stage]")?.scrollIntoView({ block: "start", behavior: "smooth" });
  } else {
    state.mapView = to;
    applyMapTransform(to, { instant: true });
  }
}

function focusSteal(itemId, spotId, options) {
  focusBoard("steal", itemId, spotId, options);
}

function zoomStealCluster(ids) {
  const points = ids.map((id) => stealSpot(id)).filter(Boolean);
  const frame = mapFrame();
  if (!points.length || !frame) return;
  const from = { ...state.mapView };
  const to = points.length === 1 ? mapViewForCar(points[0], frame) : mapViewForPoints(points, frame);
  glideMap(from, to);
}

function focusPin(id, { animate = true } = {}) {
  const spec = listSpec(currentRoute().section);
  if (!spec) return;
  const from = { ...state.mapView };
  state.picked[spec.id] = id;
  render();
  const car = listRows(spec).find((item) => item.id === id);
  const frame = mapFrame();
  if (!car || car.mapX == null || car.mapY == null || !frame || state.picked[spec.id] !== id) return;
  const to = mapViewForCar(car, frame);
  if (animate) {
    glideMap(from, to);
    document.querySelector("[data-map-stage]")?.scrollIntoView({ block: "start", behavior: "smooth" });
  } else {
    state.mapView = to;
    applyMapTransform(to, { instant: true });
  }
}

function showAllPins({ animate = true } = {}) {
  const spec = listSpec(currentRoute().section);
  const from = { ...state.mapView };
  if (spec) {
    state.picked[spec.id] = null;
    if (state.spot) state.spot[spec.id] = null;
  }
  const to = { x: 0, y: 0, scale: 1 };
  render();
  if (animate) glideMap(from, to);
  else {
    state.mapView = to;
    clampMap();
    applyMapTransform(state.mapView, { instant: true });
  }
}

function boardView(section) {
  const item = (state.data[section]?.items || []).find((entry) => entry.id === state.picked[section]);
  const frame = mapFrame();
  if (!item || !frame) return null;
  const spotId = state.spot?.[section];
  const points = spotId ? item.locations.filter((place) => place.id === spotId) : item.locations;
  if (!points.length) return { x: 0, y: 0, scale: 1 };
  return points.length === 1 ? mapViewForCar(points[0], frame) : mapViewForPoints(points, frame);
}

function refitMap() {
  if (!state) return;
  const spec = listSpec(currentRoute().section);
  if ((spec?.id === "steal" || spec?.id === "skills") && state.picked[spec.id]) {
    const view = boardView(spec.id);
    if (view) {
      state.mapView = view;
      applyMapTransform(view, { instant: true });
      return;
    }
  }
  const picked = spec ? state.picked[spec.id] : null;
  const car = picked ? listRows(spec).find((item) => item.id === picked) : null;
  const frame = mapFrame();
  if (car && car.mapX != null && car.mapY != null && frame) {
    state.mapView = mapViewForCar(car, frame);
    applyMapTransform(state.mapView, { instant: true });
    return;
  }
  clampMap();
  applyMapTransform(state.mapView, { instant: true });
}

function setMapOpen(open) {
  state.mapOpen = open;
  document.body.classList.toggle("map-open", open);
  requestAnimationFrame(() => {
    refitMap();
    paintAllMap();
  });
}

function glideMap(from, to) {
  const token = ++glideToken;
  state.mapView = { ...to };
  applyMapTransform(from, { instant: true });
  requestAnimationFrame(() => {
    if (token !== glideToken || !state) return;
    applyMapTransform(state.mapView);
  });
}

function clampMap() {
  const stage = document.querySelector("[data-map-stage]");
  const layer = document.querySelector("[data-map-layer]");
  if (!stage || !layer || !state?.mapView) return;
  const view = state.mapView;
  const baseW = stage.clientWidth;
  const ratio = Number(layer.dataset.mapRatio) || 1;
  const baseH = baseW * ratio;
  const fit = Math.min(1, stage.clientHeight / baseH);
  view.scale = Math.min(4, Math.max(fit, view.scale));
  const minX = Math.min(0, stage.clientWidth - baseW * view.scale);
  const minY = Math.min(0, stage.clientHeight - baseH * view.scale);
  view.x = Math.min(0, Math.max(minX, view.x));
  view.y = Math.min(0, Math.max(minY, view.y));
}

function applyMapTransform(view, options) {
  const layer = document.querySelector("[data-map-layer]");
  const stage = document.querySelector("[data-map-stage]");
  const current = view || state?.mapView;
  if (!layer || !stage || !current) return;
  const pins = [...document.querySelectorAll("button[data-map-x]")];
  if (options?.instant) {
    layer.style.transition = "none";
    for (const pin of pins) pin.style.transition = "none";
  }
  const { x, y, scale } = current;
  layer.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  const baseW = stage.clientWidth;
  const ratio = Number(layer.dataset.mapRatio) || 1;
  const baseH = baseW * ratio;
  for (const pin of pins) {
    const px = (Number(pin.dataset.mapX) / 100) * baseW * scale + x;
    const py = (Number(pin.dataset.mapY) / 100) * baseH * scale + y;
    pin.style.left = `${px}px`;
    pin.style.top = `${py}px`;
  }
  if (options?.instant) {
    layer.getBoundingClientRect();
    layer.style.transition = "";
    for (const pin of pins) pin.style.transition = "";
  }
}

function emptyPoiUi() {
  return { q: "", hidden: [], hideDone: false, favOnly: false, open: false };
}

function readPoiUi(storage) {
  try {
    const raw = JSON.parse(storage.getItem(POI_FILTER_KEY) || "null");
    if (!raw || typeof raw !== "object") return emptyPoiUi();
    return {
      q: typeof raw.q === "string" ? raw.q.slice(0, 80) : "",
      hidden: Array.isArray(raw.hidden) ? raw.hidden.filter((key) => typeof key === "string" && key.length > 0 && key.length < 80) : [],
      hideDone: Boolean(raw.hideDone),
      favOnly: Boolean(raw.favOnly),
      open: false,
    };
  } catch {
    return emptyPoiUi();
  }
}

function writePoiFilters() {
  try {
    const { q, hidden, hideDone, favOnly } = state.poiUi;
    localStorage.setItem(POI_FILTER_KEY, JSON.stringify({ q, hidden, hideDone, favOnly }));
  } catch {
    /* The filter still applies for this visit. */
  }
}

function ensurePoiView() {
  if (!state.poiView) state.poiView = mapCenter(9);
}

function screenToLngLat(clientX, clientY, rect) {
  const view = state.poiView;
  const tx = view.tx + (clientX - rect.left - rect.width / 2) / 256;
  const ty = view.ty + (clientY - rect.top - rect.height / 2) / 256;
  const n = 2 ** view.zoom;
  const lng = (tx / n) * 360 - 180;
  const mercator = Math.PI * (1 - (2 * ty) / n);
  const lat = Math.atan(Math.sinh(mercator)) * 180 / Math.PI;
  return { lng, lat };
}

function zoomAllTo(lng, lat, zoom) {
  const stage = document.querySelector("[data-all-stage]");
  if (!stage || !Number.isFinite(lng) || !Number.isFinite(lat)) return;
  const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
  const tile = lngLatToTile(lng, lat, nextZoom);
  state.poiView = clampView({ zoom: nextZoom, tx: tile.tx, ty: tile.ty }, stage.clientWidth, stage.clientHeight);
  paintAllMap();
}

function zoomAll(delta, clientX, clientY) {
  const stage = document.querySelector("[data-all-stage]");
  if (!stage) return;
  ensurePoiView();
  const rect = stage.getBoundingClientRect();
  const before = screenToLngLat(clientX ?? rect.left + rect.width / 2, clientY ?? rect.top + rect.height / 2, rect);
  const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, state.poiView.zoom + delta));
  if (nextZoom === state.poiView.zoom) return;
  const tile = lngLatToTile(before.lng, before.lat, nextZoom);
  const dx = ((clientX ?? rect.left + rect.width / 2) - rect.left - rect.width / 2) / 256;
  const dy = ((clientY ?? rect.top + rect.height / 2) - rect.top - rect.height / 2) / 256;
  state.poiView = clampView({ zoom: nextZoom, tx: tile.tx - dx, ty: tile.ty - dy }, rect.width, rect.height);
  paintAllMap();
}

function paintAllMap() {
  const stage = document.querySelector("[data-all-stage]");
  const tiles = document.querySelector("[data-all-tiles]");
  const pins = document.querySelector("[data-all-pins]");
  const card = document.querySelector("[data-poi-card]");
  if (!stage || !tiles || !pins || !card || !state?.data.pois) return;
  ensurePoiView();
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  state.poiView = clampView(state.poiView, width, height);
  const view = state.poiView;
  const originX = width / 2 - view.tx * 256;
  const originY = height / 2 - view.ty * 256;
  const nw = lngLatToTile(MAP_BOUNDS.minLng, MAP_BOUNDS.maxLat, view.zoom);
  const se = lngLatToTile(MAP_BOUNDS.maxLng, MAP_BOUNDS.minLat, view.zoom);
  const minX = Math.floor(Math.min(nw.tx, se.tx));
  const maxX = Math.floor(Math.max(nw.tx, se.tx));
  const minY = Math.floor(Math.min(nw.ty, se.ty));
  const maxY = Math.floor(Math.max(nw.ty, se.ty));
  const x0 = Math.max(minX, Math.floor((0 - originX) / 256));
  const x1 = Math.min(maxX, Math.floor((width - originX) / 256));
  const y0 = Math.max(minY, Math.floor((0 - originY) / 256));
  const y1 = Math.min(maxY, Math.floor((height - originY) / 256));
  const status = document.querySelector("[data-all-status]");
  let tileHtml = "";
  let tileCount = 0;
  for (let x = x0; x <= x1; x += 1) {
    for (let y = y0; y <= y1; y += 1) {
      tileCount += 1;
      const left = originX + x * 256;
      const top = originY + y * 256;
      tileHtml += `<img class="all-map-tile" alt="" src="${escapeHtml(tileUrl(view.zoom, x, y))}" style="left:${left}px;top:${top}px" data-all-tile>`;
    }
  }
  tiles.innerHTML = tileHtml;
  if (status) {
    status.hidden = tileCount === 0;
    if (tileCount) {
      const images = [...tiles.querySelectorAll("img")];
      const finish = () => {
        if (images.some((image) => image.complete && image.naturalWidth > 0)) status.hidden = true;
        else if (images.every((image) => image.complete)) {
          status.hidden = false;
          status.textContent = "Map tiles could not be loaded. The places are still shown.";
        }
      };
      for (const image of images) image.addEventListener("load", finish);
      for (const image of images) image.addEventListener("error", finish);
      finish();
    }
  }
  const shown = filterPois(state.data.pois.items, state.poiUi, state.poiDone, state.poiFav);
  const placed = [];
  for (const item of shown) {
    const geo = gameToLngLat(item.x, item.y);
    const tile = lngLatToTile(geo.lng, geo.lat, view.zoom);
    const sx = originX + tile.tx * 256;
    const sy = originY + tile.ty * 256;
    if (sx < -24 || sy < -24 || sx > width + 24 || sy > height + 24) continue;
    placed.push({ item, sx, sy, geo });
  }
  let pinHtml = "";
  const draw = placed.length > 240 ? clusterPois(placed) : placed.map((entry) => ({ ...entry, count: 1 }));
  for (const entry of draw) {
    if (entry.count > 1) {
      pinHtml += `<button type="button" class="poi-marker poi-cluster" data-poi-zoom="${entry.geo.lng},${entry.geo.lat}" style="left:${entry.sx}px;top:${entry.sy}px" aria-label="${entry.count} places"><span>${entry.count}</span></button>`;
      continue;
    }
    const item = entry.item;
    const done = state.poiDone.includes(item.id);
    const fav = state.poiFav.includes(item.id);
    const selected = state.poiId === item.id ? " is-selected" : "";
    const letter = item.category.slice(0, 1).toUpperCase();
    pinHtml += `<button type="button" class="poi-marker${done ? " is-done" : ""}${fav ? " is-fav" : ""}${selected}" data-poi="${escapeHtml(item.id)}" style="left:${entry.sx}px;top:${entry.sy}px;--poi:${escapeHtml(categoryColor(item.categoryKey))}" aria-label="${escapeHtml(item.name)}, ${escapeHtml(item.category)}"><span>${escapeHtml(letter)}</span></button>`;
  }
  pins.innerHTML = pinHtml;
  const selected = state.poiId ? state.data.pois.items.find((item) => item.id === state.poiId) : null;
  if (!selected) {
    card.hidden = true;
    card.innerHTML = "";
    return;
  }
  const category = (state.data.pois.categories || []).find((entry) => entry.key === selected.categoryKey);
  const description = selected.description || category?.description || "";
  const done = state.poiDone.includes(selected.id);
  const fav = state.poiFav.includes(selected.id);
  card.hidden = false;
  card.innerHTML = `<p class="kicker">${escapeHtml(selected.category)}</p>
    <h3>${escapeHtml(selected.name)}</h3>
    ${description ? `<p>${escapeHtml(description)}</p>` : ""}
    <p class="source"><a href="${escapeHtml(state.data.pois.source)}" target="_blank" rel="noopener noreferrer">GTAVIMap by jeanropke</a></p>
    <div class="poi-card-actions">
      <button type="button" class="car-found" data-tick="poiDone:${escapeHtml(selected.id)}" aria-pressed="${done ? "true" : "false"}"><span class="tick-box"></span><span>${done ? "Complete" : "Mark complete"}</span></button>
      <button type="button" class="car-found poi-fav-btn" data-tick="poiFav:${escapeHtml(selected.id)}" aria-pressed="${fav ? "true" : "false"}"><span class="tick-box"></span><span>${fav ? "Favourite" : "Add favourite"}</span></button>
    </div>`;
}

function clusterPois(placed) {
  const cell = 64;
  const groups = new Map();
  for (const entry of placed) {
    const key = `${Math.floor(entry.sx / cell)}:${Math.floor(entry.sy / cell)}`;
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  const draw = [];
  for (const group of groups.values()) {
    if (group.length === 1) {
      draw.push({ ...group[0], count: 1 });
      continue;
    }
    const sx = group.reduce((sum, entry) => sum + entry.sx, 0) / group.length;
    const sy = group.reduce((sum, entry) => sum + entry.sy, 0) / group.length;
    const lng = group.reduce((sum, entry) => sum + entry.geo.lng, 0) / group.length;
    const lat = group.reduce((sum, entry) => sum + entry.geo.lat, 0) / group.length;
    draw.push({ sx, sy, geo: { lng, lat }, count: group.length });
  }
  return draw;
}

function onMapPointerDown(event) {
  const stage = event.target.closest("[data-map-stage]");
  if (!stage || !state) return;
  if (event.target.closest("[data-map-zoom], [data-pin], [data-clear], [data-map-open], [data-map-close]")) return;
  stage.classList.add("is-panning");
  stage.setPointerCapture(event.pointerId);
  mapPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (mapPointers.size === 2) {
    const [first, second] = [...mapPointers.values()];
    mapPinch = {
      distance: Math.hypot(first.x - second.x, first.y - second.y) || 1,
      scale: state.mapView.scale,
    };
  }
}

function onMapPointerMove(event) {
  if (!mapPointers.has(event.pointerId) || !state) return;
  const previous = mapPointers.get(event.pointerId);
  const next = { x: event.clientX, y: event.clientY };
  mapPointers.set(event.pointerId, next);
  if (mapPointers.size >= 2 && mapPinch) {
    const [first, second] = [...mapPointers.values()];
    const distance = Math.hypot(first.x - second.x, first.y - second.y) || 1;
    state.mapView.scale = mapPinch.scale * (distance / mapPinch.distance);
    state.mapView.x += next.x - previous.x;
    state.mapView.y += next.y - previous.y;
  } else if (mapPointers.size === 1) {
    state.mapView.x += next.x - previous.x;
    state.mapView.y += next.y - previous.y;
  }
  clampMap();
  applyMapTransform();
}

const allPointers = new Map();
let allPinch = null;

function onAllPointerDown(event) {
  const stage = event.target.closest("[data-all-stage]");
  if (!stage || !state) return;
  if (event.target.closest("button, a, input, label, .poi-filters, .poi-card")) return;
  ensurePoiView();
  stage.setPointerCapture(event.pointerId);
  allPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (allPointers.size === 2) {
    const [first, second] = [...allPointers.values()];
    allPinch = {
      distance: Math.hypot(first.x - second.x, first.y - second.y) || 1,
      zoom: state.poiView.zoom,
    };
  }
}

function onAllPointerMove(event) {
  if (!allPointers.has(event.pointerId) || !state?.poiView) return;
  const previous = allPointers.get(event.pointerId);
  const next = { x: event.clientX, y: event.clientY };
  allPointers.set(event.pointerId, next);
  if (allPointers.size >= 2 && allPinch) {
    const [first, second] = [...allPointers.values()];
    const distance = Math.hypot(first.x - second.x, first.y - second.y) || 1;
    state.poiView.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, allPinch.zoom + Math.log2(distance / allPinch.distance)));
  } else if (allPointers.size === 1) {
    state.poiView.tx -= (next.x - previous.x) / 256;
    state.poiView.ty -= (next.y - previous.y) / 256;
  }
  const stage = document.querySelector("[data-all-stage]");
  if (stage) state.poiView = clampView(state.poiView, stage.clientWidth, stage.clientHeight);
  paintAllMap();
}

function onAllPointerEnd(event) {
  if (!allPointers.has(event.pointerId)) return;
  allPointers.delete(event.pointerId);
  if (allPointers.size < 2) allPinch = null;
}

function onAllWheel(event) {
  if (!event.target.closest?.("[data-all-stage]")) return;
  if (event.target.closest(".poi-filters, .poi-card")) return;
  event.preventDefault();
  zoomAll(event.deltaY > 0 ? -1 : 1, event.clientX, event.clientY);
}

function onMapPointerEnd(event) {
  if (!mapPointers.has(event.pointerId)) return;
  mapPointers.delete(event.pointerId);
  if (mapPointers.size < 2) mapPinch = null;
  if (mapPointers.size === 0) document.querySelector("[data-map-stage]")?.classList.remove("is-panning");
}

function bind() {
  document.addEventListener("pointerdown", onMapPointerDown);
  document.addEventListener("pointermove", onMapPointerMove);
  document.addEventListener("pointerup", onMapPointerEnd);
  document.addEventListener("pointercancel", onMapPointerEnd);
  document.addEventListener("pointerdown", onAllPointerDown);
  document.addEventListener("pointermove", onAllPointerMove);
  document.addEventListener("pointerup", onAllPointerEnd);
  document.addEventListener("pointercancel", onAllPointerEnd);
  document.addEventListener("wheel", onAllWheel, { passive: false });
  window.addEventListener("hashchange", () => {
    if (state) render();
  });
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    if (state) render();
  });
  document.body.addEventListener("click", onClick);
  document.body.addEventListener("change", onFilter);
  document.body.addEventListener("input", onFilter);
  document.body.addEventListener("submit", onSubmit);
  window.addEventListener("resize", () => {
    syncDockHeight();
    paintAllMap();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (state?.mapOpen) setMapOpen(false);
    else closeSheet();
  });
  document.getElementById("import-file").addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    document.getElementById("import-text").value = await file.text();
  });
}

function registerSw() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js").catch(() => {
    /* Offline install is optional if this host blocks the worker. */
  });
}

async function boot() {
  applyTabVisibility();
  openEnabledRoute();
  bind();
  try {
    const data = {};
    await Promise.all(DATA_FILES.map(async (name) => {
      const response = await fetch(`./data/${name}.json`);
      if (!response.ok) throw new Error(`Could not load ${name}`);
      data[name] = await response.json();
    }));
    const loaded = loadProgress();
    state = {
      data,
      catalog: buildCatalog(data),
      progress: loaded.progress,
      storageWarning: loaded.warning,
      areaId: "all",
      filters: readFilters(localStorage),
      weaponFound: readIdList(localStorage, WEAPONS_FOUND_KEY),
      stealFound: readIdList(localStorage, STEAL_FOUND_KEY),
      skillsFound: readIdList(localStorage, SKILLS_FOUND_KEY),
      skillGroups: readIdList(localStorage, SKILLS_GROUPS_KEY),
      poiDone: readIdList(localStorage, POI_DONE_KEY),
      poiFav: readIdList(localStorage, POI_FAV_KEY),
      poiUi: readPoiUi(localStorage),
      poiId: null,
      poiView: null,
      picked: { cars: null, weapons: null, steal: null, skills: null },
      spot: { steal: null, skills: null },
      scroll: { cars: 0, weapons: 0, steal: 0, skills: 0 },
      mapViews: {
        cars: { x: 0, y: 0, scale: 1 },
        weapons: { x: 0, y: 0, scale: 1 },
        steal: { x: 0, y: 0, scale: 1 },
        skills: { x: 0, y: 0, scale: 1 },
      },
      mapView: { x: 0, y: 0, scale: 1 },
      mapOpen: false,
      cashError: null,
      sheetOpen: false,
      resetArmed: false,
      lastSection: null,
    };
    render();
    registerSw();
  } catch {
    const main = document.getElementById("main");
    main.innerHTML = '<p class="banner">Could not load the tracker data. Check the connection and reload.</p>';
    main.dataset.ready = "error";
  }
}

boot();
