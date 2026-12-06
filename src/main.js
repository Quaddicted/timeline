import { Timeline } from "vis-timeline";
import { DataSet } from "vis-data/peer";
import "vis-timeline/styles/vis-timeline-graph2d.css";
import "./style.css";

const API_URL = "https://www.quaddicted.com/api/v1/";
const BASE_QUERY = '+tags:"game=quake"';
const PAGE_SIZE = 500;
const FIELDS = "sha256,tags,description";
const FALLBACK_DATE = "1996-06-22";
const TIMELINE_MIN = "1990-01-01";
const TIMELINE_MAX = new Date(new Date().getFullYear() + 1, 0, 1);
const DAY_MS = 24 * 60 * 60 * 1000;
const LANE_WINDOW_MS = 7 * DAY_MS;
const IMAGE_PROXY =
  "https://images.quaddicted.com/128x,jpeg/https://www.quaddicted.com/files/quaddicted-images/by-sha256";
const PLACEHOLDER_IMAGE =
  `${IMAGE_PROXY}/cc/cc8005e4aa7df6b1f1a33c60a1060cf1e0e4314f5710dbbe6f21d72dcbd6b174/kinn_marcher.jpg`;
const URL_DEFAULTS = {
  q: "",
  items: "point",
  labels: "none",
  color: "type",
  colortag: "",
  thumbs: "0",
};
const PALETTE = [
  "#e6194b", "#3cb44b", "#ffe119", "#4363d8", "#f58231", "#911eb4",
  "#46f0f0", "#f032e6", "#bcf60c", "#fabebe", "#008080", "#9a6324",
];

const items = new DataSet([]);
const groups = new DataSet([]);
const timeline = new Timeline(
  document.getElementById("timeline"),
  items,
  groups,
  {
  stack: false,
  min: TIMELINE_MIN,
  minHeight: "400px",
  maxHeight: "calc(100vh - 240px)",
  verticalScroll: true,
  zoomMin: DAY_MS,
  orientation: { axis: "both", item: "bottom" },
  tooltip: { follow: true },
  itemsAlwaysDraggable: false,
  },
);

/**
 * Precompute a viewport-independent lane for every package: two
 * packages whose dates are closer than LANE_WINDOW_MS never share a
 * lane. Because lanes are fixed, panning never re-shuffles items.
 */
function assignLanes(pkgs) {
  const sorted = [...pkgs].sort(
    (a, b) =>
      new Date(a.date ?? FALLBACK_DATE) - new Date(b.date ?? FALLBACK_DATE),
  );
  const laneEnds = [];
  for (const pkg of sorted) {
    const start = new Date(pkg.date ?? FALLBACK_DATE).getTime();
    let lane = laneEnds.findIndex((end) => end <= start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(start);
    }
    laneEnds[lane] = start + LANE_WINDOW_MS;
    pkg.lane = lane;
  }
  groups.clear();
  groups.add(
    laneEnds.map((_, index) => ({ id: index, content: "", order: index })),
  );
}

const packages = [];
let windowFromUrl = null;
const statusEl = document.getElementById("status");
const filterInput = document.getElementById("filter-input");
const shapeSelect = document.getElementById("shape-select");
const labelSelect = document.getElementById("label-select");
const colorSelect = document.getElementById("color-select");
const colorCustom = document.getElementById("color-custom");
const thumbsToggle = document.getElementById("thumbs-toggle");
const legendEl = document.getElementById("legend");

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);

function parseTags(tagList) {
  const map = new Map();
  for (const tag of tagList ?? []) {
    const idx = tag.indexOf("=");
    if (idx < 1) continue;
    const key = tag.slice(0, idx);
    const value = tag.slice(idx + 1);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
  }
  return map;
}

function toPackage(entry) {
  const tags = parseTags(entry.tags);
  const first = (key) => tags.get(key)?.[0];
  const filenames = tags.get("filename") ?? [];
  return {
    sha256: entry.sha256,
    tags,
    description: entry.description,
    filenames,
    page: `https://www.quaddicted.com/db/v2/maps/${entry.sha256}`,
    title: first("title") ?? "Untitled",
    authors: tags.get("author") ?? [],
    date: first("release_date") ?? null,
    themes: tags.get("theme") ?? [],
    type: first("type"),
    gameMode: first("game_mode"),
    mapSize: first("map_size"),
  };
}

async function fetchPage(query, start) {
  const url = `${API_URL}?q=${encodeURIComponent(query)}&fl=${FIELDS}&rows=${PAGE_SIZE}&start=${start}&sort=${encodeURIComponent("release_date_dt ASC")}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`API error ${response.status}`);
  return response.json();
}

async function fetchPackages(filterText, onProgress) {
  const query = filterText.trim()
    ? `${BASE_QUERY} ${filterText.trim()}`
    : BASE_QUERY;
  const result = [];
  for (let start = 0; ; start += PAGE_SIZE) {
    const page = await fetchPage(query, start);
    if (!Array.isArray(page)) break;
    result.push(...page);
    onProgress(result.length);
    if (page.length < PAGE_SIZE) break;
  }
  return result.map(toPackage);
}

function authorLine(authors) {
  if (authors.length === 0) return "Unknown";
  if (authors.length > 3) return "Various";
  return authors.join(", ");
}

function colorFor(value) {
  const hash = [...value].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0);
  return PALETTE[hash % PALETTE.length];
}

function colorValueOf(pkg, mode) {
  if (mode === "type") return pkg.type;
  if (mode === "game_mode") return pkg.gameMode;
  if (mode.startsWith("custom:")) {
    const spec = mode.slice("custom:".length);
    const eq = spec.indexOf("=");
    if (eq === -1) return pkg.tags.get(spec)?.[0];
    const key = spec.slice(0, eq);
    const value = spec.slice(eq + 1);
    return pkg.tags.get(key)?.includes(value) ? `${key}=${value}` : null;
  }
  return null;
}

function legendTitle(mode) {
  if (mode === "type") return "type";
  if (mode === "game_mode") return "game_mode";
  return mode.slice("custom:".length);
}

function labelText(pkg) {
  if (labelSelect.value === "filename") {
    return pkg.filenames.join(", ");
  }
  if (labelSelect.value === "title-author") {
    return `${escapeHtml(pkg.title)} <span class="pkg-authors">by ${escapeHtml(authorLine(pkg.authors))}</span>`;
  }
  return "";
}

function packageImage(pkg) {
  if (pkg.filenames.length === 1) {
    const stem = pkg.filenames[0].replace(/\.zip$/i, "");
    return `${IMAGE_PROXY}/${pkg.sha256.slice(0, 2)}/${pkg.sha256}/${stem}.jpg`;
  }
  console.log(
    `package ${pkg.sha256} has ${pkg.filenames.length} filename tags:`,
    pkg.filenames,
  );
  return PLACEHOLDER_IMAGE;
}

function itemContent(pkg, shape, thumbs) {
  const text = labelText(pkg);
  const textSpan = text ? `<span class="pkg-label">${text}</span>` : "";
  if (shape === "point") return textSpan;
  if (thumbs) {
    return `<div class="thumb-content"><span class="thumb-slot"><img class="thumb" loading="lazy" src="${packageImage(pkg)}" alt="${escapeHtml(pkg.title)}" width="96" height="64"></span>${textSpan}</div>`;
  }
  return `<span class="thumb-slot"></span>${textSpan}`;
}

function tooltipHtml(pkg) {
  const row = (label, value) =>
    value ? `<tr><th>${label}</th><td>${escapeHtml(value)}</td></tr>` : "";
  const fileRow = pkg.filenames.length
    ? row(pkg.filenames.length > 1 ? "AKA" : "Filename", pkg.filenames.join(", "))
    : "";
  const themes = pkg.themes.join(", ");
  return `<table class="tooltip-table">
    <tr><th>Title</th><td>${escapeHtml(pkg.title)}</td></tr>
    ${row("Author(s)", authorLine(pkg.authors))}
    ${fileRow}
    ${row("Release date", pkg.date ?? "unknown")}
    ${row("Type", pkg.type)}
    ${row("Game mode", pkg.gameMode)}
    ${row("Map size", pkg.mapSize)}
    ${row("Themes", themes)}
  </table>${pkg.description ? `<p class="tooltip-desc">${escapeHtml(pkg.description)}</p>` : ""}`;
}

function readStateFromUrl() {
  const params = new URLSearchParams(location.search);
  windowFromUrl = params.get("start") && params.get("end")
    ? { start: params.get("start"), end: params.get("end") }
    : null;
  filterInput.value = params.get("q") ?? "";
  shapeSelect.value = params.get("items") ?? "point";
  labelSelect.value = params.get("labels") ?? "none";
  colorSelect.value = params.get("color") ?? "type";
  colorCustom.value = params.get("colortag") ?? "";
  colorCustom.hidden = colorSelect.value !== "custom";
  thumbsToggle.checked = params.get("thumbs") === "1";
  syncThumbControl();
}

function writeStateToUrl() {
  const params = new URLSearchParams();
  const values = {
    q: filterInput.value.trim(),
    items: shapeSelect.value,
    labels: labelSelect.value,
    color: colorSelect.value,
    colortag: colorCustom.value.trim(),
    thumbs: thumbsToggle.checked ? "1" : "0",
  };
  for (const [key, value] of Object.entries(values)) {
    if (value && value !== URL_DEFAULTS[key]) params.set(key, value);
  }
  const { start, end } = timeline.getWindow();
  params.set("start", start.toISOString());
  params.set("end", end.toISOString());
  const search = params.toString();
  history.replaceState(null, "", search ? `?${search}` : location.pathname);
}

function render({ keepView = true } = {}) {
  const view = keepView
    ? { start: timeline.getWindow().start, end: timeline.getWindow().end }
    : null;
  const colorMode =
    colorSelect.value === "custom"
      ? `custom:${colorCustom.value.trim()}`
      : colorSelect.value;
  const shape = shapeSelect.value;
  const thumbs = thumbsToggle.checked;
  const counts = new Map();

  const data = packages.map((pkg) => {
    const colorValue = colorValueOf(pkg, colorMode);
    if (colorValue != null) counts.set(colorValue, (counts.get(colorValue) ?? 0) + 1);
    return {
      id: pkg.sha256,
      type: shape,
      group: pkg.lane,
      start: pkg.date ?? FALLBACK_DATE,
      content: itemContent(pkg, shape, thumbs),
      title: tooltipHtml(pkg),
      className: pkg.date ? null : "unknown-date",
      style: colorValue
        ? shape === "point"
          ? `border-color:${colorFor(colorValue)}`
          : `background-color:${colorFor(colorValue)};border-color:${colorFor(colorValue)}`
        : shape === "point"
          ? "border-color:#999"
          : "background-color:#999;border-color:#999",
    };
  });

  items.update(data);

  legendEl.innerHTML = "";
  if (colorMode) {
    const title = document.createElement("strong");
    title.textContent = `${legendTitle(colorMode)}: `;
    legendEl.append(title);
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const shown = new Set(sorted.slice(0, 10).map(([v]) => v));
    let ellipsis = false;
    for (const [value, count] of sorted) {
      const chip = document.createElement("span");
      chip.className = "legend-chip";
      if (!shown.has(value)) {
        if (ellipsis) continue;
        ellipsis = true;
        chip.textContent = "…";
        legendEl.append(chip);
        continue;
      }
      chip.style.backgroundColor = colorFor(value);
      chip.textContent = `${value} (${count})`;
      legendEl.append(chip);
    }
    if (!counts.size) {
      legendEl.append("no packages have this tag");
    }
  }

  if (view) {
    timeline.setWindow(view.start, view.end, { animation: false });
  } else {
    timeline.setOptions({ max: TIMELINE_MAX });
    if (windowFromUrl) {
      const minTime = new Date(TIMELINE_MIN).getTime();
      const maxTime = TIMELINE_MAX.getTime();
      const clamp = (value) =>
        Math.min(Math.max(new Date(value).getTime(), minTime), maxTime);
      timeline.setWindow(clamp(windowFromUrl.start), clamp(windowFromUrl.end), {
        animation: false,
      });
      windowFromUrl = null;
    } else {
      timeline.fit();
    }
  }

  writeStateToUrl();
}

async function load() {
  statusEl.textContent = "loading…";
  const initial = packages.length === 0;
  packages.length = 0;
  try {
    const result = await fetchPackages(filterInput.value, (n) => {
      statusEl.textContent = `loading… ${n} packages`;
    });
    packages.push(...result);
    statusEl.textContent = `${packages.length} packages`;
    assignLanes(packages);
    items.clear();
    render({ keepView: !initial });
  } catch (err) {
    statusEl.textContent = `error: ${err.message}`;
  }
}

timeline.on("click", (props) => {
  const pkg = packages.find((p) => p.sha256 === props.item);
  if (pkg?.page) window.open(pkg.page, "_blank", "noopener");
});

let urlUpdateTimer = null;
timeline.on("rangechange", () => {
  clearTimeout(urlUpdateTimer);
  urlUpdateTimer = setTimeout(writeStateToUrl, 300);
});

document.getElementById("filter-form").addEventListener("submit", (e) => {
  e.preventDefault();
  load();
});

function syncThumbControl() {
  if (shapeSelect.value !== "box") thumbsToggle.checked = false;
  thumbsToggle.disabled = shapeSelect.value !== "box";
}

for (const el of [shapeSelect, labelSelect, colorSelect, colorCustom]) {
  el.addEventListener("change", () => {
    colorCustom.hidden = colorSelect.value !== "custom";
    syncThumbControl();
    render();
  });
}
thumbsToggle.addEventListener("change", () => render());

readStateFromUrl();
load();
