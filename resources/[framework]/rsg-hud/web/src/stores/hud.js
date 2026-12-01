import { writable, get } from 'svelte/store';

export const RESOURCE = typeof GetParentResourceName === 'function' ? GetParentResourceName() : 'rsg-hud';

export const nuiPost = (name, data = {}) =>
  fetch(`https://${RESOURCE}/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(data),
  }).catch(() => {});

export const safeStorage = {
  get(key) {
    try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* unavailable */ }
  },
};

export const RING_DEFAULTS = { good: '#ede8dc', warn: '#d9a441', bad: '#d94b43' };
export const PALETTES = {
  default: RING_DEFAULTS,
  redgreen: { good: '#56b4e9', warn: '#f0e442', bad: '#d55e00' },
  blueyellow: { good: '#009e73', warn: '#f4a6c8', bad: '#cc3311' },
};
export const DEFAULT_COLORS = { normal: '#efeae0', low: '#d94b43', active: '#d94b43' };
export const CARDINAL_DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const HEX_RE = /^#[0-9a-f]{6}$/i;

export const FALLBACK_ELEMENT_LAYOUT = {
  health:          { xVh: 7.04,  yVh: 25.83, sizeVh: 3.33 },
  stamina:         { xVh: 11.91, yVh: 28.99, sizeVh: 3.33 },
  deadeye:         { xVh: 17.60, yVh: 30.10, sizeVh: 3.33 },
  hunger:          { xVh: 24.26, yVh: 28.56, sizeVh: 3.33 },
  thirst:          { xVh: 28.89, yVh: 25.07, sizeVh: 3.33 },
  cleanliness:     { xVh: 31.88, yVh: 20.10, sizeVh: 3.33 },
  stress:          { xVh: 32.79, yVh: 14.37, sizeVh: 3.33 },
  temp:            { xVh: 31.49, yVh: 8.72,  sizeVh: 3.33 },
  'horse-health':  { xVh: 5.00,  yVh: 29.91, sizeVh: 3.33 },
  'horse-stamina': { xVh: 10.90, yVh: 33.32, sizeVh: 3.33 },
  'horse-hunger':  { xVh: 28.56, yVh: 31.15, sizeVh: 3.33 },
  'horse-thirst':  { xVh: 33.46, yVh: 26.42, sizeVh: 3.33 },
  'horse-clean':   { xVh: 36.44, yVh: 20.30, sizeVh: 3.33 },
  'horse-bond':    { xVh: 37.15, yVh: 13.53, sizeVh: 3.33 },
  mail:            { xVh: 35.80, yVh: 4.00,  sizeVh: 3.33 },
  outlaw:          { xVh: 40.00, yVh: 4.00,  sizeVh: 3.33 },
  voice:           { xVh: 44.20, yVh: 4.00,  sizeVh: 3.33 },
  wellfed:         { xVh: 36.20, yVh: 8.40,  sizeVh: 3.33 },
  horseinjury:     { xVh: 40.20, yVh: 8.40,  sizeVh: 3.33 },
  ammo:            { xVh: 45.50, yVh: 8.40,  sizeVh: 2.41 },
  weapon:          { xVh: 52.50, yVh: 8.40,  sizeVh: 2.41 },
  'wagon-health':  { xVh: 42.20, yVh: 13.40, sizeVh: 3.33 },
  'vehicle-info':  { xVh: 53.00, yVh: 13.40, sizeVh: 2.41 },
  clock:           { rightVh: 2.20, topVh: 28.20, sizeVh: 2.41 },
};

export const viewportStore = writable({ w: window.innerWidth, h: window.innerHeight });
export const localesStore = writable({});
export const hiddenStore = writable({});
export const displayStore = writable({
  hudOn: true,
  features: {},
  showPct: false,
  alwaysShow: false,
  voiceAlways: true,
  money: true,
  opacity: 100,
  compassOpacity: 100,
  scale: 100,
  widescreenMode: 'auto',
  hudShape: 'square',
  mapFoot: 'map',
  mapMount: 'map',
  colors: {},
  palette: 'default',
  ringWarn: 50,
  ringBad: 30,
});

export const presetMetaStore = writable({
  size: 'medium',
  align: 'bottom-left',
  orientation: 'horizontal',
  offsetX: 0,
  offsetY: 0,
});

export const configStore = writable({
  iconColors: {},
  voiceEnabled: false,
  deadeyeEnabled: true,
  bondEnabled: true,
  horseNeedsEnabled: true,
  vehicleEnabled: true,
  vehicleSpeedUnit: 'mph',
  badges: {},
  horseInjuredBelow: 25,
  clock24h: false,
  localTimeFormat: 'auto',
  ringCriticalAt: 15,
  hudElements: {},
  minimapAnchor: { widescreenShiftVh: 2.0 },
  defaultElementLayout: {},
  compassStyle: { width: 300, top: 86, pxPerDeg: 2.6 },
  alwaysShowMoney: true,
  allowMap: true,
  allowColors: true,
  allowFeatures: true,
  featuresAvail: {},
  limits: { minOpacity: 30, minScale: 70, maxScale: 140 },
});

export const hudState = writable({
  show: false,
  editMode: false,
  mapMode: 'map',
  health: 100, healthCore: 100, healthBoosted: false,
  stamina: 100, staminaCore: 100, staminaBoosted: false,
  hunger: 100, thirst: 100, cleanliness: 100, stress: 0,
  temp: '0°C', tempStatus: false,
  onHorse: false, nearHorse: false,
  horsehealth: 100, horsehealthCore: 100, horsehealthBoosted: false,
  horsestamina: 100, horsestaminaCore: 100, horsestaminaBoosted: false,
  horseclean: 100, horsebond: 0, horsehunger: null, horsethirst: null,
  talking: false, youhavemail: false, outlawstatus: 0,
  deadeye: 100, wellfed: false,
  inVehicle: false, mountType: 'none', mountName: '', vehHasInventory: false, vehHealth: 100, vehSpeed: 0, vehAltitude: 0, vehSeat: -1, vehSeats: 1, vehSeatList: [],
  vehMenuOpen: false, vehLightsOn: false, vehBraked: false, vehLocked: false, vehHasDoors: false, vehHasLights: false, vehDoors: [],
  heading: 0,
  rawHeading: null,
  playerId: null, jobLabel: '', jobGrade: '', jobDuty: false, gangLabel: '', gangGrade: '',
  combat: { armed: false, hasAmmo: false, clip: 0, reserve: 0, condition: null },
  localClockText: '--:--',
  localTzLabel: '',
});

export const moneyStore = writable({
  cash: 0,
  bloodmoney: 0,
  bank: 0,
  amount: 0,
  minus: false,
  showCash: false,
  showBloodmoney: false,
  showBank: false,
  showUpdate: false,
  alwaysShow: true,
  hudVisible: false,
});

export const customLayoutsStore = writable({
  standard: { positions: {}, sizes: {} },
  widescreen: { positions: {}, sizes: {} },
});

export const settingsMenuStore = writable({
  open: false,
  preset: {
    size: 'medium',
    align: 'bottom-left',
    orientation: 'horizontal',
    offsetX: 0,
    offsetY: 0,
    hidden: {},
    display: { ...get(displayStore) },
  },
});

export function isWidescreenActive(disp = get(displayStore), vp = get(viewportStore)) {
  if (disp.widescreenMode === 'on') return true;
  if (disp.widescreenMode === 'off') return false;
  return (vp.w / Math.max(1, vp.h)) >= 2.05;
}

export function activeLayoutSlot(disp = get(displayStore), vp = get(viewportStore)) {
  return isWidescreenActive(disp, vp) ? 'widescreen' : 'standard';
}

export function narrowScaleFactor(vp = get(viewportStore)) {
  const ratio = vp.w / Math.max(1, vp.h);
  return ratio < 1.77 ? Math.max(0.72, ratio / (16 / 9)) : 1.0;
}

export function hexToRgbTuple(hex) {
  if (typeof hex !== 'string' || !HEX_RE.test(hex)) return null;
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

export function applyDisplayVars(d) {
  displayStore.update(cur => {
    const next = { ...cur, ...(d || {}) };
    if (!next.colors || Array.isArray(next.colors)) next.colors = {};
    if (!next.features || Array.isArray(next.features)) next.features = {};
    return next;
  });

  const disp = get(displayStore);
  const vp = get(viewportStore);
  const cfg = get(configStore);

  ['ui-container', 'money-container'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hud-off', disp.hudOn === false);
  });

  const ui = document.getElementById('ui-container');
  const playerHud = document.getElementById('playerHud');
  const compassEl = document.getElementById('top-compass');
  const money = document.getElementById('money-container');

  const op = Math.max(0.1, Math.min(1, (Number(disp.opacity) || 100) / 100));
  const bgRgb = hexToRgbTuple(disp.colors['bg.normal']);
  const textCol = disp.colors['text.normal'];
  const shiftVh = typeof cfg.minimapAnchor?.widescreenShiftVh === 'number' ? cfg.minimapAnchor.widescreenShiftVh : 2.0;

  const root = document.documentElement;
  if (root) {
    root.removeAttribute('data-hud-shape');
    root.style.removeProperty('--hud-radius');
    if (bgRgb) root.style.setProperty('--hud-bg-rgb', bgRgb);
    else root.style.removeProperty('--hud-bg-rgb');
    if (textCol) root.style.setProperty('--hud-text-color', textCol);
    else root.style.removeProperty('--hud-text-color');
    const palRoot = PALETTES[disp.palette] || RING_DEFAULTS;
    Object.keys(RING_DEFAULTS).forEach(k => {
      const v = disp.colors['ring.' + k] || (palRoot !== RING_DEFAULTS ? palRoot[k] : null);
      if (v) root.style.setProperty('--ring-' + k, v);
      else root.style.removeProperty('--ring-' + k);
    });
  }

  if (ui) {
    ui.style.opacity = op;
    if (playerHud) playerHud.style.opacity = op;
    if (bgRgb) ui.style.setProperty('--hud-bg-rgb', bgRgb);
    else ui.style.removeProperty('--hud-bg-rgb');
    if (textCol) ui.style.setProperty('--hud-text-color', textCol);
    else ui.style.removeProperty('--hud-text-color');

    const effectiveScale = ((Number(disp.scale) || 100) / 100) * narrowScaleFactor(vp);
    ui.style.setProperty('--hud-scale', effectiveScale.toFixed(4));
    const wsShiftPx = isWidescreenActive(disp, vp) ? (shiftVh * (vp.h / 100)) : 0;
    ui.style.setProperty('--ws-shift-x', wsShiftPx.toFixed(1) + 'px');

    const compassOp = Math.max(0, Math.min(1, (Number(disp.compassOpacity ?? 100)) / 100));
    ui.style.setProperty('--compass-opacity', compassOp.toFixed(2));
    if (compassEl) compassEl.style.opacity = compassOp.toFixed(2);

    const compassCol = disp.colors['compass.normal'];
    if (compassCol) {
      ui.style.setProperty('--compass-color', compassCol);
      if (compassEl) compassEl.style.setProperty('--compass-color', compassCol);
    } else {
      ui.style.removeProperty('--compass-color');
      if (compassEl) compassEl.style.removeProperty('--compass-color');
    }

    const pal = PALETTES[disp.palette] || RING_DEFAULTS;
    Object.keys(RING_DEFAULTS).forEach(k => {
      const v = disp.colors['ring.' + k] || (pal !== RING_DEFAULTS ? pal[k] : null);
      if (v) ui.style.setProperty('--ring-' + k, v);
      else ui.style.removeProperty('--ring-' + k);
    });
  }

  if (money) {
    money.style.opacity = op;
    money.classList.toggle('money-off', !disp.money);
    if (bgRgb) money.style.setProperty('--hud-bg-rgb', bgRgb);
    else money.style.removeProperty('--hud-bg-rgb');
    if (textCol) money.style.setProperty('--hud-text-color', textCol);
    else money.style.removeProperty('--hud-text-color');
  }
}

export function applyPresetClasses(p) {
  if (!p) return;
  presetMetaStore.set({
    size: p.size || 'medium',
    align: p.align || 'bottom-left',
    orientation: p.orientation || 'horizontal',
    offsetX: Number(p.offsetX) || 0,
    offsetY: Number(p.offsetY) || 0,
  });
  const ui = document.getElementById('ui-container');
  if (!ui) return;
  [...ui.classList].filter(c => /^(hud-size|hud-pos|hud-orient)-/.test(c)).forEach(c => ui.classList.remove(c));
  ui.classList.add(`hud-size-${p.size || 'medium'}`, `hud-pos-${p.align || 'bottom-left'}`, `hud-orient-${p.orientation || 'horizontal'}`);
  ui.style.setProperty('--hud-offset-x', (Number(p.offsetX) || 0) + 'px');
  ui.style.setProperty('--hud-offset-y', (Number(p.offsetY) || 0) + 'px');
}

export function setHiddenList(list) {
  const next = {};
  Object.entries(list || {}).forEach(([k, v]) => { if (v) next[k] = true; });
  hiddenStore.set(next);
}

export function clampPct(v) {
  return Math.max(0, Math.min(100, Math.round(parseFloat(v) || 0)));
}

export function coreClip(v) {
  const p = Math.max(0, Math.min(100, Number(v) || 0));
  return `inset(${(100 - p).toFixed(1)}% 0 0 0)`;
}

const TEXT_CHIP_KEYS = new Set(['clock', 'playerid', 'job', 'gang', 'money', 'vehicle_info', 'compass']);

export function iconColor(key, alert, disp = {}, cfg = {}) {
  const o = (disp?.colors || {})[key + (alert ? '.alert' : '.normal')];
  if (o) return o;
  if (!alert && TEXT_CHIP_KEYS.has(key) && disp?.colors?.['text.normal']) {
    return disp.colors['text.normal'];
  }
  const c = (cfg?.iconColors || {})[key] || {};
  return alert ? (c.low || c.active || c.hasmail || DEFAULT_COLORS.low) : (c.normal || DEFAULT_COLORS.normal);
}

export function ringClass(v, invert, boosted, disp = {}) {
  if (boosted) return 'stat-boost';
  const n = parseFloat(v) || 0;
  const bad = Number(disp?.ringBad) || 30;
  const warn = Number(disp?.ringWarn) || 50;
  if (invert) {
    return n >= (100 - bad) ? 'stat-bad' : n >= (100 - warn) ? 'stat-warn' : 'stat-good';
  }
  return n <= bad ? 'stat-bad' : n <= warn ? 'stat-warn' : 'stat-good';
}

export function coreStateClass(ringVal, coreVal, invert, boosted, disp = {}, cfg = {}) {
  if (boosted) return 'state-boosted';
  const r = parseFloat(ringVal) || 0;
  const c = parseFloat(coreVal) || 0;
  const bad = Number(disp?.ringBad) || 30;
  const crit = Number(cfg?.ringCriticalAt) || 15;
  if (invert) {
    if (r >= (100 - crit)) return 'state-critical';
    if (r >= (100 - bad)) return 'state-low';
    return '';
  }
  if (r <= crit || c <= crit) return 'state-critical';
  if (r <= bad || c <= bad) return 'state-low';
  return '';
}

export function elemStyleStr(key, disp, cfg, layouts, vp) {
  const def = cfg.defaultElementLayout?.[key] || FALLBACK_ELEMENT_LAYOUT[key] || { xVh: 10, yVh: 10, sizeVh: 3.33 };
  const slot = layouts[activeLayoutSlot(disp, vp)] || { positions: {}, sizes: {} };
  const pos = slot.positions[key];
  const xVh = (pos && typeof pos.xVh === 'number') ? pos.xVh : def.xVh;
  const yVh = (pos && typeof pos.yVh === 'number') ? pos.yVh : def.yVh;
  const pxPerVh = vp.h / 100;
  const scale = ((Number(disp.scale) || 100) / 100) * narrowScaleFactor(vp);
  const customSizeVh = slot.sizes[key];
  const sizeVh = (typeof customSizeVh === 'number') ? customSizeVh : (def.sizeVh * scale);
  const sizePx = (sizeVh * pxPerVh).toFixed(1) + 'px';

  let s = `--el-x:${(xVh * pxPerVh).toFixed(1)}px;--el-y:${(yVh * pxPerVh).toFixed(1)}px;`;
  const colorKey = key.replace(/-/g, '_');
  const ringCol = (disp.colors && disp.colors[colorKey + '.normal']) || (cfg.iconColors?.[colorKey]?.normal);
  if (ringCol) s += `--el-ring-color:${ringCol};`;
  if (key !== 'ammo' && key !== 'weapon' && key !== 'vehicle-info') {
    s += `width:${sizePx};height:${sizePx};flex:0 0 ${sizePx};--core-size:${sizePx};--need-size:${sizePx};`;
  }
  return s;
}

export function topRightStyleStr(key, disp, layouts, vp, extra = '') {
  const slot = layouts[activeLayoutSlot(disp, vp)] || { positions: {} };
  const pos = slot.positions[key];
  const pxPerVh = vp.h / 100;
  let s = extra;
  if (pos && typeof pos.rightVh === 'number' && typeof pos.topVh === 'number') {
    s += `right:${(pos.rightVh * pxPerVh).toFixed(1)}px;top:${(pos.topVh * pxPerVh).toFixed(1)}px;left:auto;bottom:auto;`;
  }
  return s;
}

export function updateLocalClockNow() {
  const cfg = get(configStore);
  try {
    const now = new Date();
    const opts = Intl.DateTimeFormat().resolvedOptions();
    const tz = opts.timeZone || '';
    let hour12;
    if (cfg.localTimeFormat === '12h') hour12 = true;
    else if (cfg.localTimeFormat === '24h') hour12 = false;
    else if (typeof opts.hour12 === 'boolean') hour12 = opts.hour12;
    else hour12 = !cfg.clock24h;

    const text = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hour12 }).format(now);
    let tzLabel = '';
    if (tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta') tzLabel = 'IST';
    else {
      const parts = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(now);
      tzLabel = parts.find(p => p.type === 'timeZoneName')?.value || '';
    }
    hudState.update(s => ({ ...s, localClockText: text, localTzLabel: tzLabel }));
  } catch {
    const now = new Date();
    const text = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    hudState.update(s => ({ ...s, localClockText: text, localTzLabel: '' }));
  }
}

export const LAYOUT_STORAGE_KEY = 'hudCustomLayouts_v3';
export const MIGRATION_FLAG_KEY = 'hudMigrationV3Done';
const STYLE_PROPS = ['position', 'left', 'top', 'right', 'bottom', 'width', 'height', 'transform', 'transformOrigin', 'display', 'flex', 'alignSelf'];

export class HUDDragSystem {
  constructor() {
    this.mode = null;
    this.el = null;
    this.editMode = false;
    this.dragOffset = { x: 0, y: 0 };
    this.snapshot = null;

    this.runOneTimeMigration();
    this.loadLayouts();
  }

  onMouseUp = () => {
    if (this.mode) this.stop();
  };

  onWindowResize = () => {
    this.applySaved();
  };

  init() {
    document.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('mouseup', this.onMouseUp);
    document.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('resize', this.onWindowResize);
    this.applySaved();
  }

  destroy() {
    document.removeEventListener('mousedown', this.onMouseDown);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('resize', this.onWindowResize);
  }

  runOneTimeMigration() {
    try {
      if (localStorage.getItem(MIGRATION_FLAG_KEY) === 'true') return;
      const oldPos = localStorage.getItem('hudPositions');
      const oldSizes = localStorage.getItem('hudSizes');
      if (oldPos !== null && localStorage.getItem('hudPositions_backup_pre_v3') === null) {
        localStorage.setItem('hudPositions_backup_pre_v3', oldPos);
      }
      if (oldSizes !== null && localStorage.getItem('hudSizes_backup_pre_v3') === null) {
        localStorage.setItem('hudSizes_backup_pre_v3', oldSizes);
      }
      localStorage.removeItem('hudPositions');
      localStorage.removeItem('hudSizes');
      localStorage.removeItem('hudLayoutVersion');
      if (localStorage.getItem(LAYOUT_STORAGE_KEY) === null) {
        localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify({
          standard: { positions: {}, sizes: {} },
          widescreen: { positions: {}, sizes: {} },
        }));
      }
      localStorage.setItem(MIGRATION_FLAG_KEY, 'true');
    } catch { /* storage unavailable */ }
  }

  loadLayouts() {
    const saved = safeStorage.get(LAYOUT_STORAGE_KEY);
    customLayoutsStore.set({
      standard: {
        positions: (saved?.standard?.positions && typeof saved.standard.positions === 'object') ? { ...saved.standard.positions } : {},
        sizes: (saved?.standard?.sizes && typeof saved.standard.sizes === 'object') ? { ...saved.standard.sizes } : {},
      },
      widescreen: {
        positions: (saved?.widescreen?.positions && typeof saved.widescreen.positions === 'object') ? { ...saved.widescreen.positions } : {},
        sizes: (saved?.widescreen?.sizes && typeof saved.widescreen.sizes === 'object') ? { ...saved.widescreen.sizes } : {},
      },
    });
  }

  persistLayouts() {
    safeStorage.set(LAYOUT_STORAGE_KEY, get(customLayoutsStore));
  }

  find(name) { return document.querySelector(`[data-element="${name}"]`); }

  pinMoney(el, rightPx, topPx) {
    el.style.position = 'absolute';
    el.style.right = rightPx + 'px';
    el.style.top = topPx + 'px';
    el.style.left = 'auto';
    el.style.bottom = 'auto';
  }

  applySaved() {
    const slot = get(customLayoutsStore)[activeLayoutSlot()];
    const pxPerVh = Math.max(1, window.innerHeight / 100);
    const money = this.find('money');
    if (money) {
      STYLE_PROPS.forEach(p => { money.style[p] = ''; });
      const mPos = slot.positions.money;
      if (mPos && typeof mPos.rightVh === 'number' && typeof mPos.topVh === 'number') {
        const w = money.offsetWidth || 120;
        const h = money.offsetHeight || 40;
        const rPx = Math.max(0, Math.min(mPos.rightVh * pxPerVh, window.innerWidth - w));
        const tPx = Math.max(0, Math.min(mPos.topVh * pxPerVh, window.innerHeight - h));
        this.pinMoney(money, rPx, tPx);
      }
      const mSize = slot.sizes.money;
      if (typeof mSize === 'number') this.applySize(money, mSize * pxPerVh);
    }
  }

  toggleEditMode(enabled) {
    this.editMode = enabled;
    hudState.update(s => ({ ...s, editMode: enabled }));
    if (enabled) {
      const disp = get(displayStore);
      this.snapshot = {
        layouts: JSON.parse(JSON.stringify(get(customLayoutsStore))),
        widescreenMode: disp.widescreenMode,
        hudShape: disp.hudShape || 'square',
        opacity: disp.opacity,
        compassOpacity: disp.compassOpacity,
        colors: { ...(disp.colors || {}) },
      };
    } else {
      this.stop();
    }
    document.querySelectorAll('.draggable-element').forEach(el => {
      el.classList.toggle('edit-mode', enabled);
      if (!enabled) el.classList.remove('dragging', 'resizing');
    });
  }

  saveEdits() {
    this.stop();
    this.persistLayouts();
    this.snapshot = null;
    this.toggleEditMode(false);
    const disp = get(displayStore);
    nuiPost('saveEditMode', {
      widescreenMode: disp.widescreenMode,
      hudShape: disp.hudShape || 'square',
      opacity: disp.opacity,
      compassOpacity: disp.compassOpacity,
      colors: disp.colors,
    });
  }

  cancelEdits() {
    this.stop();
    if (this.snapshot) {
      customLayoutsStore.set(this.snapshot.layouts);
      displayStore.update(d => ({
        ...d,
        widescreenMode: this.snapshot.widescreenMode,
        hudShape: this.snapshot.hudShape,
        opacity: this.snapshot.opacity,
        compassOpacity: this.snapshot.compassOpacity,
        colors: { ...this.snapshot.colors },
      }));
      applyDisplayVars(get(displayStore));
      this.applySaved();
      this.snapshot = null;
    }
    this.toggleEditMode(false);
    nuiPost('disableEditMode');
  }

  onMouseDown = (e) => {
    if (!this.editMode || e.button !== 0) return;
    if (e.target.closest('#edit-bar')) return;
    if (e.target.classList.contains('resize-handle')) {
      e.preventDefault();
      this.startResize(e.target.parentElement, e);
      return;
    }
    const target = e.target.closest('.stat-row, .mini-badge, .meta-chip, #top-compass, #money-container');
    if (target) {
      e.preventDefault();
      this.startDrag(target, e);
    }
  };

  startDrag(el, e) {
    const rect = el.getBoundingClientRect();
    this.mode = 'drag';
    this.el = el;
    this.dragOffset = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    el.classList.add('dragging');
    if (el.id === 'money-container') {
      this.pinMoney(el, window.innerWidth - rect.right, rect.top);
    } else {
      el.style.position = 'fixed';
      el.style.left = rect.left + 'px';
      el.style.top = rect.top + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      el.style.transform = 'none';
    }
  }

  startResize(el, e) {
    this.mode = 'resize';
    this.el = el;
    this.startMouse = { x: e.clientX, y: e.clientY };
    this.startWidth = el.getBoundingClientRect().width;
    el.classList.add('resizing');
    document.body.style.cursor = 'nw-resize';
  }

  onMouseMove = (e) => {
    if (!this.el) return;
    e.preventDefault();
    if (this.mode === 'drag') {
      const rect = this.el.getBoundingClientRect();
      const grid = 2;
      const maxX = window.innerWidth - rect.width;
      const maxY = window.innerHeight - rect.height;
      const x = Math.max(0, Math.min(Math.round((e.clientX - this.dragOffset.x) / grid) * grid, maxX));
      const y = Math.max(0, Math.min(Math.round((e.clientY - this.dragOffset.y) / grid) * grid, maxY));
      if (this.el.id === 'money-container') {
        this.el.style.right = (window.innerWidth - (x + rect.width)) + 'px';
        this.el.style.top = y + 'px';
      } else {
        this.el.style.left = x + 'px';
        this.el.style.top = y + 'px';
      }
    } else if (this.mode === 'resize') {
      const delta = Math.max(e.clientX - this.startMouse.x, e.clientY - this.startMouse.y);
      const max = this.el.id === 'top-compass' ? window.innerWidth * 0.7 : Math.min(window.innerWidth, window.innerHeight) * 0.25;
      const min = this.el.id === 'top-compass' ? 180 : 18;
      this.applySize(this.el, Math.min(Math.max(min, this.startWidth + delta), max));
    }
  };

  onKeyDown = (e) => {
    if (!this.editMode) return;
    if (e.key === 'Escape') {
      if (this.mode) this.stop();
      else this.cancelEdits();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      this.saveEdits();
    }
  };

  applySize(el, size) {
    el.style.width = size + 'px';
    if (el.id === 'top-compass') {
      el.style.maxWidth = 'none';
      return;
    }
    if (el.classList.contains('stat-circle') || el.classList.contains('voice-inline')) {
      el.style.height = size + 'px';
      el.style.flex = `0 0 ${size}px`;
      el.style.setProperty('--core-size', size + 'px');
      el.style.setProperty('--need-size', size + 'px');
      return;
    }
    if (el.classList.contains('stat-row') || el.classList.contains('meta-chip')) return;
    el.style.height = size + 'px';
    el.style.transform = `scale(${size / 60})`;
    el.style.transformOrigin = 'center center';
    if (!el.classList.contains('mini-badge')) el.style.display = 'inline-block';
  }

  stop = () => {
    const el = this.el;
    if (el) {
      const name = el.getAttribute('data-element');
      const activeKey = activeLayoutSlot();
      const pxPerVh = Math.max(1, window.innerHeight / 100);
      customLayoutsStore.update(all => {
        const slot = {
          positions: { ...all[activeKey].positions },
          sizes: { ...all[activeKey].sizes },
        };
        if (this.mode === 'drag' && name) {
          const rect = el.getBoundingClientRect();
          if (name === 'money' || name === 'clock' || name === 'playerid' || name === 'job' || name === 'gang') {
            slot.positions[name] = {
              rightVh: Number(((window.innerWidth - rect.right) / pxPerVh).toFixed(3)),
              topVh: Number((rect.top / pxPerVh).toFixed(3)),
            };
            STYLE_PROPS.forEach(p => { el.style[p] = ''; });
          } else if (name === 'compass') {
            const cx = rect.left + rect.width / 2;
            slot.positions.compass = {
              offsetXVh: Number(((cx - window.innerWidth / 2) / pxPerVh).toFixed(3)),
              topVh: Number((rect.top / pxPerVh).toFixed(3)),
            };
            STYLE_PROPS.forEach(p => { el.style[p] = ''; });
          } else {
            const cx = rect.left + rect.width / 2;
            const cyFromBottom = window.innerHeight - (rect.top + rect.height / 2);
            slot.positions[name] = {
              xVh: Number((cx / pxPerVh).toFixed(3)),
              yVh: Number((cyFromBottom / pxPerVh).toFixed(3)),
            };
            STYLE_PROPS.forEach(p => { el.style[p] = ''; });
          }
        } else if (this.mode === 'resize' && name) {
          slot.sizes[name] = Number((el.getBoundingClientRect().width / pxPerVh).toFixed(3));
        }
        return { ...all, [activeKey]: slot };
      });
      el.classList.remove('dragging', 'resizing');
    }
    this.mode = null;
    this.el = null;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  };

  clearStatLayout() {
    this.stop();
    const activeKey = activeLayoutSlot();
    customLayoutsStore.update(all => {
      const slot = {
        positions: { ...all[activeKey].positions },
        sizes: { ...all[activeKey].sizes },
      };
      document.querySelectorAll('#ui-container .draggable-element').forEach(el => {
        STYLE_PROPS.forEach(p => { el.style[p] = ''; });
        el.classList.remove('dragging', 'resizing');
        const name = el.getAttribute('data-element');
        if (name) { delete slot.positions[name]; delete slot.sizes[name]; }
      });
      return { ...all, [activeKey]: slot };
    });
    this.persistLayouts();
  }

  resetToDefaults() {
    this.stop();
    const activeKey = activeLayoutSlot();
    customLayoutsStore.update(all => ({ ...all, [activeKey]: { positions: {}, sizes: {} } }));
    document.querySelectorAll('.draggable-element').forEach(el => {
      STYLE_PROPS.forEach(p => { el.style[p] = ''; });
      el.classList.remove('dragging', 'resizing');
    });
    this.persistLayouts();
  }
}

export const hudDrag = new HUDDragSystem();
