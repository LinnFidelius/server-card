/*
 * Server Card – kompakte Home-Assistant-Karte für Hypervisor (z. B. Proxmox), NAS und Netzwerk
 * Erstellt mit Claude (Anthropic). MIT-Lizenz.
 */
const SC_VERSION = '1.5.1';

// Farben: Pastelltöne für Gäste/Linien, kräftige Töne für Zustände
const SC_PALETTE = ['#5B9BD5', '#C6E0B4', '#FFCCFF', '#FFE8A2', '#9AC1E4', '#CCCCFF', '#99CCCC', '#CCCC99',
  '#CCFFFF', '#FFCC99', '#F8CBAD', '#FFC20D', '#BCDFCE', '#D9DEF2', '#FFEFCC', '#FF9999', '#7CE0DE', '#EF8D4B'];
const SC_COL = { blue: '#5B9BD5', yellow: '#FFC20D', red: '#FF5B5B', green: '#99CC99', grey: '#8497B0', rest: 'var(--rest)', orange: '#EF8D4B', ram: '#C6E0B4', temp: '#FF9999' };

const SC_DEFAULTS = {
  kind: 'hypervisor',
  name: '',
  icon: '',
  icon_style: '3d-frei',
  show_icons: true,
  url: '',
  history_hours: 24,
  show_history: true,
  state_storage: 'browser',
  host: {
    status_entity: '', online_state: '', uptime_entity: '', temperature_entity: '', update_entity: '',
    backup_entity: '', backup_problem_entity: '',
    cpu_entity: '', ram_used_entity: '', ram_free_entity: '', ram_total_entity: '', ram_percent_entity: '', ram_total: 0, ram_chart_max: 0,
  },
  message: { entity: '', hours: 168, position: 'values' },
  controls: { fan_entity: '', restart_entity: '', shutdown_entity: '' },
  network: { unit: 'Mbit/s', dual_axis: true, mini_hours: 1, items: [] },
  guests: {
    reserve: 0, footer: '', running_state: 'running',
    suffixes: {
      status: '_status', cpu: '_cpu_auslastung', ram_percent: '_arbeitsspeicher_auslastung_2',
      ram_max: '_maximale_arbeitsspeicher_auslastung', uptime: '_betriebszeit',
      start: '_starten', stop: '_stoppen', shutdown: '_herunterfahren', restart: '_neu_starten',
    },
    items: [],
  },
  drives: { ok_states: 'normal, initialized, ok, healthy', items: [] },
  storage: { items: [] },
  watcher: { entity: '', name: 'RAM-Wächter' }, // Wächter, der bei knappem RAM Gäste stufenweise stoppt
  devices: { items: [] }, // Netzwerkgeräte (Switch, Access Points)
  wifi: { items: [] },
  helpers: { card: '', history: '', network: '', guests: '', drives: '', storage: '', watcher: '', devices: '', wifi: '' },
  thresholds: {
    ram_free_warn: 4, ram_free_crit: 2, cpu_warn: 75, cpu_crit: 90, storage_warn: 85, storage_crit: 95,
    guest_cpu_warn: 90, guest_ram_warn: 90, guest_ram_crit: 95, backup_max_age: 26, drive_temp_warn: 55,
  },
};

const SC_KIND = {
  hypervisor: { icon: 'shi:server', mdi: 'mdi:server', name: 'Server', guests: 'Gäste' },
  nas: { icon: 'shi:nas', mdi: 'mdi:nas', name: 'NAS', guests: 'Gäste' },
  gateway: { icon: 'shi:router', mdi: 'mdi:router-network', name: 'Netzwerk', guests: 'Gäste' },
};

// ---------- Hilfsfunktionen ----------
const scIsObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
function scMerge(a, b) {
  const o = { ...a };
  for (const [k, v] of Object.entries(b || {})) if (v !== undefined) o[k] = scIsObj(v) && scIsObj(a?.[k]) ? scMerge(a[k], v) : v;
  return o;
}
const scGet = (o, p) => p.reduce((x, k) => (x == null ? x : x[k]), o);
function scSet(o, p, v) {
  const c = { ...(o || {}) };
  if (p.length === 1) c[p[0]] = v; else c[p[0]] = scSet(c[p[0]], p.slice(1), v);
  return c;
}
const scEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Größen in GB (Werte wie in HA, GiB werden als GB beschriftet)
const SC_GB = { b: 1 / 1073741824, kb: 1 / 1048576, kib: 1 / 1048576, mb: 1 / 1024, mib: 1 / 1024, gb: 1, gib: 1, tb: 1024, tib: 1024 };
// Datenraten in bit/s
const SC_RATE = {
  'bit/s': 1, 'kbit/s': 1e3, 'mbit/s': 1e6, 'gbit/s': 1e9,
  'b/s': 8, 'kb/s': 8e3, 'kib/s': 8192, 'mb/s': 8e6, 'mib/s': 8388608, 'gb/s': 8e9,
};
const SC_RATE_UNITS = ['kbit/s', 'Mbit/s', 'Gbit/s', 'kB/s', 'MB/s'];

// ---------- Gemeinsame Bausteine (gleicher Code wie bei Room Climate Card) ----------
// Anzeigename mit selbst gesetztem Umbruch: | trennt die Zeile, mitten im Wort mit Bindestrich
const scShy = (t) => t.replace(/([a-zäöüß]{3,})(zimmer|raum|keller|abgang|schrank|küche|haus|garten|boden|flur)/g, '$1&shy;$2');
const scLabel = (t) => scShy(scEsc(t)).split('|').map((p) => p.trim()).reduce((o, p, i, a) => (i === 0 ? p : `${o}${/[A-Za-zÄÖÜäöüß]$/.test(a[i - 1]) && /^[a-zäöüß]/.test(p) ? '-' : ''}<br>${p}`), '');
const scPlain = (t) => String(t || '').replace(/(.)?\s*\|\s*(.)?/g, (m, a, b) => `${a || ''}${a && b && /[A-Za-zÄÖÜäöüß]/.test(a) && /[a-zäöüß]/.test(b) ? '' : ' '}${b || ''}`).trim();
// Symbolformen der Smart-Home-Icons; „Linie“ sind die einfarbigen Symbole (shi:) von Home Assistant
const SC_STYLES = [['3d-frei', '3D'], ['3d', '3D Sockel'], ['2d-frei', '2D'], ['2d', '2D Sockel'], ['icon-frei', 'Icon'], ['icon', 'Icon Sockel'], ['linie', 'Linie']];
const scStyle = (v, d = '3d-frei') => (SC_STYLES.some(([k]) => k === v) ? v : d);
// Zeitmarken auf runden Stunden bzw. Tagen
function scTimes(x0, x1) {
  const H = 3600000, h = (x1 - x0) / H, st = [1 / 12, 0.25, 0.5, 1, 2, 4, 6, 12, 24, 48, 96, 168, 336, 720, 1440, 4320].find((x) => h / x <= 6.5) || 8760;
  const d = new Date(x0), out = []; d.setHours(0, 0, 0, 0);
  for (let i = 0; i < 5000; i++) {
    const t = st < 24 ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, Math.round(i * st * 60)) : new Date(d.getFullYear(), d.getMonth(), d.getDate() + i * st / 24);
    if (t > x1) break;
    if (t >= x0) out.push(t);
  }
  return out;
}
// Eine Berührung, die scrollt (oder ein laufendes Scrollen anhält), öffnet nichts
const scCalm = (host, root) => {
  let start = null, moved = false, scrolled = 0;
  const onScroll = () => { scrolled = Date.now(); if (start) moved = true; };
  const nodes = [];
  for (let n = host; n; n = n.parentNode || n.host) nodes.push(n);
  nodes.push(window);
  nodes.forEach((n) => n.addEventListener('scroll', onScroll, { passive: true }));
  root.addEventListener('scroll', (e) => { if (!e.target.classList?.contains('wheel')) onScroll(); }, { capture: true, passive: true });
  root.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY }; moved = Date.now() - scrolled < 250; }, true);
  root.addEventListener('pointermove', (e) => { if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) moved = true; }, true);
  root.addEventListener('pointercancel', () => { moved = true; }, true);
  root.addEventListener('click', (e) => {
    const block = moved && e.detail !== 0;
    start = null;
    moved = false;
    if (block) { e.stopPropagation(); e.preventDefault(); }
  }, true);
};

// Symbol als HTML: farbiges Bild der Smart-Home-Icons in der gewählten Form, „Linie“ und Home-Assistant-Symbole als ha-icon
function scSymHtml(icon, style, cls, size = 22) {
  if (String(icon).startsWith('shi:')) {
    const n = icon.slice(4);
    if (style !== 'linie' && window.shiBild) {
      const alt = style === 'icon' ? 'icon-frei' : '';
      const u = window.shiBild(n, style) || (alt && window.shiBild(n, alt)) || window.shiBild(n, '3d-frei');
      if (u) return `<img class="${cls}" src="${u}" alt="" draggable="false">`;
    }
    const has = window.customIcons?.shi || window.shiBild;
    return `<span class="${cls} ln"><ha-icon icon="${has ? scEsc(icon) : 'mdi:server'}" style="--mdc-icon-size:${size}px"></ha-icon></span>`;
  }
  return `<span class="${cls} ln"><ha-icon icon="${scEsc(icon)}" style="--mdc-icon-size:${size}px"></ha-icon></span>`;
}

// Klapp-Dreieck, in allen Karten gleich: rechts, Spitze oben = offen
const scTri = (open) => `<svg class="tri" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="${open ? 'M7 14l5-5 5 5z' : 'M7 10l5 5 5-5z'}" fill="currentColor"/></svg>`;
// Farbe für Balken und Linien: im hellen Design kräftiger
let scHell = false;
const scInkCache = new Map();
const scInk = (c) => {
  if (!scHell || !/^#[0-9a-f]{6}$/i.test(c)) return c;
  if (!scInkCache.has(c)) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
    const h = !d ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4, sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    scInkCache.set(c, `hsl(${Math.round(h * 60)} ${Math.round(sat * (l > 0.8 ? 55 : 100))}% ${Math.round((l > 0.6 ? 0.58 + (l - 0.6) * 0.4 : l) * 100)}%)`);
  }
  return scInkCache.get(c);
};
const scDe = (v) => Number(v).toLocaleString('de-DE');
const scName = (x, d) => scLabel(x.short || x.name || d || '');

class ServerCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    scCalm(this, this.shadowRoot);
    this._hist = {};
    this._z = {};
    this._width = 360;
    this._html = '';
  }

  static getConfigElement() { return document.createElement('server-card-editor'); }

  static getStubConfig(hass) {
    // Proxmox-Host anhand typischer Sensoren vorschlagen
    const st = hass?.states || {};
    const host = Object.keys(st).find((e) => /^sensor\..+_cpu_auslastung$/.test(e) && st[e.replace('_cpu_auslastung', '_maximale_arbeitsspeicher_auslastung')] && st[e.replace('_cpu_auslastung', '_status')]?.state === 'online');
    if (host) {
      const p = host.slice(7, -'_cpu_auslastung'.length);
      return {
        kind: 'hypervisor', name: 'Server',
        host: {
          status_entity: `sensor.${p}_status`, uptime_entity: `sensor.${p}_betriebszeit`, cpu_entity: host,
          ram_used_entity: `sensor.${p}_arbeitsspeicher_auslastung`, ram_total_entity: `sensor.${p}_maximale_arbeitsspeicher_auslastung`,
        },
      };
    }
    return { kind: 'hypervisor', name: 'Server' };
  }

  setConfig(config) {
    if (!config) throw new Error('Keine Konfiguration');
    const kind = SC_KIND[config.kind] ? config.kind : 'hypervisor';
    const alt = this._c?.history_hours;
    this._c = scMerge(SC_DEFAULTS, config);
    if (alt !== this._c.history_hours) this._z = {};
    this._c.kind = kind;
    this._c.name = config.name || SC_KIND[kind].name;
    this._c.icon = config.icon || SC_KIND[kind].icon;
    this._c.icon_style = scStyle(this._c.icon_style);
    this._key = `server-card:${this._c.name}`;
    this._html = '';
    this._render();
  }

  set hass(h) {
    this._hass = h;
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = null; this._render(); if (this._dlg) this._dlg.update(); });
  }

  get hass() { return this._hass; }

  getCardSize() { return 4; }
  getGridOptions() { return { columns: 12, min_columns: 6, rows: 'auto' }; }

  connectedCallback() {
    if (!this._ro) {
      this._ro = new ResizeObserver((e) => {
        const w = Math.round(e[0].contentRect.width);
        if (w && Math.abs(w - this._width) > 4) { this._width = w; this._html = ''; this._render(); }
      });
    }
    this._ro.observe(this);
    this._timer = setInterval(() => this._render(), 60000);
    if (!this._bound) this._bind();
  }

  disconnectedCallback() {
    if (this._ro) this._ro.disconnect();
    clearInterval(this._timer);
    if (this._dlg) this._dlg.close();
  }

  // ---------- Zustandswerte ----------
  _st(id) { return id ? this._hass?.states?.[id] : undefined; }
  _num(id) { const s = this._st(id); const v = s ? parseFloat(s.state) : NaN; return v; }
  _n0(id) { const v = this._num(id); return isNaN(v) ? 0 : v; }
  _gb(id) {
    const s = this._st(id); const v = s ? parseFloat(s.state) : NaN;
    if (isNaN(v)) return NaN;
    const u = String(s.attributes?.unit_of_measurement || 'GB').toLowerCase();
    return v * (SC_GB[u] ?? 1);
  }
  _rateFactor(id) {
    const u = String(this._st(id)?.attributes?.unit_of_measurement || this._c.network.unit).toLowerCase();
    const to = SC_RATE[String(this._c.network.unit).toLowerCase()] || 1e6;
    return (SC_RATE[u] || to) / to;
  }
  // Stunden seit Zeitstempel oder Dauer in Stunden
  _hours(id) {
    const s = this._st(id);
    if (!s || ['unknown', 'unavailable', ''].includes(s.state)) return null;
    const raw = s.state;
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) { const d = new Date(raw); return isNaN(d) ? null : (Date.now() - d) / 3600000; }
    const v = parseFloat(raw);
    if (isNaN(v)) return null;
    const u = String(s.attributes?.unit_of_measurement || 's').toLowerCase();
    const f = { s: 1 / 3600, min: 1 / 60, h: 1, d: 24 }[u] ?? 1 / 3600;
    return v * f;
  }
  _fmt(x, d = 1) {
    const lang = this._hass?.locale?.language || this._hass?.language || 'de';
    try { return Number(x).toLocaleString(lang, { minimumFractionDigits: d, maximumFractionDigits: d }); } catch (e) { return Number(x).toFixed(d); }
  }
  _g1(x) { return Math.abs(x - Math.round(x)) < 0.05 ? this._fmt(x, 0) : this._fmt(x, 1); }
  _dauer(h, kurz) {
    if (h === null || h === undefined) return '–';
    if (kurz) return h < 48 ? `${Math.round(h)} h` : `${Math.floor(h / 24)} T`;
    return h < 48 ? `${Math.round(h)} h` : `${Math.floor(h / 24)} Tagen`;
  }
  _stateText(id) {
    const s = this._st(id);
    if (!s) return '–';
    if (/^\d{4}-\d{2}-\d{2}T/.test(s.state)) {
      const d = new Date(s.state);
      if (!isNaN(d)) return `${d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} (vor ${this._dauer((Date.now() - d) / 3600000)})`;
    }
    try { if (this._hass.formatEntityState) return this._hass.formatEntityState(s); } catch (e) { /* weiter */ }
    return s.state;
  }

  // ---------- Auf-/Zuklappen ----------
  _isOpen(sec) {
    const h = this._c.helpers?.[sec];
    if (this._c.state_storage === 'helper' && h) return this._st(h)?.state === 'on';
    const def = sec === 'card'; // die Karte selbst ist anfangs offen, die Bereiche sind zu
    try { const v = localStorage.getItem(`${this._key}:${sec}`); return v === null ? def : v === '1'; } catch (e) { return this[`_open_${sec}`] ?? def; }
  }
  _toggle(sec) {
    const h = this._c.helpers?.[sec];
    if (this._c.state_storage === 'helper' && h) {
      this._hass.callService(h.split('.')[0] === 'input_boolean' ? 'input_boolean' : 'homeassistant', 'toggle', { entity_id: h });
      return;
    }
    const nv = !this._isOpen(sec);
    try { localStorage.setItem(`${this._key}:${sec}`, nv ? '1' : '0'); } catch (e) { this[`_open_${sec}`] = nv; }
    this._html = '';
    this._render();
  }

  // ---------- Verlauf aus der HA-Historie ----------
  async _fetchHistory(ids, hours, raw, from, to) {
    const end = new Date(to || Date.now());
    const start = from ? new Date(from) : new Date(end.getTime() - hours * 3600000);
    // Der genaue Verlauf reicht meist nur 10 Tage zurück, davor bzw. für lange Zeiträume gibt es Stundenmittel
    if (!raw && (end - start > 8 * 86400000 || start < Date.now() - 9 * 86400000)) {
      try {
        const q = await this._hass.callWS({ type: 'recorder/statistics_during_period', start_time: start.toISOString(), end_time: end.toISOString(), statistic_ids: ids, period: end - start > 120 * 86400000 ? 'day' : 'hour', types: ['mean'] });
        const l = ids.map((id) => (q?.[id] || []).filter((e) => Number.isFinite(e.mean)).map((e) => [new Date(e.start).getTime(), e.mean]));
        if (l.some((x) => x.length)) return l;
      } catch (e) { /* dann der normale Verlauf */ }
    }
    const r = await this._hass.callWS({
      type: 'history/history_during_period', start_time: start.toISOString(), end_time: end.toISOString(),
      entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false,
    });
    return ids.map((id) => (r?.[id] || []).map((e) => [((e.lu ?? e.lc) || 0) * 1000, raw ? e.s : parseFloat(e.s)])
      .filter((p) => raw || !isNaN(p[1])));
  }
  // liefert gecachte Daten und lädt bei Bedarf nach (maxAge in s)
  _histData(key, ids, hours, maxAge = 300, from, to) {
    const h = this._hist[key];
    const fresh = h && h.hours === hours && h.ids === ids.join() && Date.now() - h.ts < maxAge * 1000;
    if (!fresh && !(h && h.loading) && this._hass) {
      this._hist[key] = { ...(h || {}), loading: true };
      this._fetchHistory(ids, hours, false, from, to).then((data) => {
        this._hist[key] = { data, ts: Date.now(), hours, ids: ids.join(), loading: false };
        this._html = '';
        this._render();
        if (this._dlg) this._dlg.update();
      }).catch(() => { const a = this._hist[key]; this._hist[key] = { data: a?.hours === hours && a.ids === ids.join() && a.data ? a.data : ids.map(() => []), loading: false, ts: Date.now(), hours, ids: ids.join() }; });
    }
    return h?.data && h.ids === ids.join() && h.hours === hours ? h.data : null;
  }

  // ---------- Zeitraum und Ausschnitt der Verläufe ----------
  _zs(k) { return (this._z[k] = this._z[k] || scZ(Number(this._c.history_hours) || 24)); }
  // Daten des ganzen Zeitraums; im Ausschnitt eines langen Zeitraums (nur Stundenmittel) lädt die Karte feinere Werte nach
  _zData(z, key, ids) {
    const [a, b] = scVoll(z);
    const voll = this._histData(key, ids, z.h || `${z.from}-${z.to}`, 300, z.h ? undefined : z.from, z.h ? undefined : b);
    if (!voll || !z.v || !z.ruhe || b - a <= 8 * 86400000) return voll;
    const fein = this._histData(`${key}:fein`, ids, z.v.join('-'), 1e9, z.v[0], z.v[1]);
    return fein ? voll.map((x, i) => (fein[i]?.length ? fein[i] : x)) : voll;
  }
  _zLabel(z) { return z.h ? { 720: '1 Monat', 168: '7 Tage' }[z.h] || `${this._g1(z.h)} h` : 'Frei'; }
  _zWahl(k, z) {
    return `<div class="pz"><button class="pc tap${z.h ? '' : ' an'}" data-act="zf:${k}" aria-pressed="${!z.h}">Frei</button>${[[720, '1 Monat'], [168, '7 Tage'], [24, '1 Tag'], [1, '1 Std.']].map(([h, t]) => `<button class="pc tap${h === z.h ? ' an' : ''}" data-act="zh:${k}:${h}" aria-pressed="${h === z.h}">${t}</button>`).join('')}</div>`;
  }
  // Eine feste Zeile unter dem Diagramm: Hinweis, freier Zeitraum oder Ausschnitt mit Slider
  _zFuss(k, z) {
    if (z.v) {
      const [a, b] = z.v, V = scVoll(z), n = Math.max(V[1] - V[0], 1), w = Math.min((b - a) / n, 1), p = n > b - a ? Math.max(0, Math.min(1, (a - V[0]) / (n - (b - a)))) : 0;
      return `<div class="zz"><button class="zx tap" data-act="zx:${k}" aria-label="Zoom aufheben"><span>${scSpanne(a, b)}</span><b>×</b></button><div class="zsl" data-z="${k}" role="slider" tabindex="0" aria-label="Ausschnitt verschieben" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}" aria-valuetext="${scSpanne(a, b)}"><i style="width:max(36px,${(w * 100).toFixed(2)}%);left:calc((100% - max(36px,${(w * 100).toFixed(2)}%)) * ${p.toFixed(4)})"></i></div></div>`;
    }
    if (!z.h) return `<div class="zz"><button class="tb" data-act="zp:${k}" aria-label="Zeitraum zurück">‹</button><span class="zm">${scSpanne(z.from, z.to)}</span><button class="tb" data-act="zn:${k}" aria-label="Zeitraum vor"${scShift(z, 1).from > Date.now() ? ' disabled' : ''}>›</button></div>`;
    return `<div class="zz"><span class="zm">${window.matchMedia?.('(pointer:coarse)').matches ? 'Mit zwei Fingern zoomen' : 'Mit Strg + Mausrad zoomen'}</span></div>`;
  }
  // Knöpfe der Verläufe (Karte und Pop-up); true = erledigt
  _zAct(act, get, tips, pick, draw) {
    const [a, k, v] = act.split(':');
    if (!/^z[hfxpnl]$/.test(a)) return false;
    const z = get(k);
    if (a === 'zf') { pick(z.h ? null : { from: z.from, to: z.to }, (from, to) => { Object.assign(z, { h: 0, from, to, v: null }); delete tips[k]; draw(); }); return true; }
    if (a === 'zl') { const i = Number(v), n = Number(act.split(':')[3]); if (z.aus.has(i)) z.aus.delete(i); else if (z.aus.size < n - 1) z.aus.add(i); } else {
      if (a === 'zh') Object.assign(z, { h: Number(v), v: null });
      else if (a === 'zx') z.v = null;
      else Object.assign(z, scShift(z, a === 'zn' ? 1 : -1), { v: null });
      delete tips[k];
    }
    draw();
    return true;
  }

  // ---------- Rendern ----------
  _render() {
    if (!this._c || !this._hass) return;
    const c = this._c;
    scHell = !this._dark();
    const auf = this._isOpen('card');
    let body = this._header(auf);
    if (auf) body += this._body();
    if (body === this._html) return;
    this._html = body;
    if (!this._sc) {
      this.shadowRoot.innerHTML = `<style>${SC_CSS}</style><ha-card><div class="sc"></div></ha-card>`;
      this._sc = this.shadowRoot.querySelector('.sc');
    }
    this._sc.classList.toggle('dark', this._dark());
    scPatch(this._sc, body);
    this._prefetch();
  }

  _dark() { return this._hass?.themes?.darkMode !== false; }

  _body() {
    const c = this._c;
    let body = this._values();
    const msgInGuests = c.message.position === 'guests' && c.guests.items.length;
    if (c.message.entity && !msgInGuests) body += this._message();
    if (this._hasHistory()) body += this._section('history', this._historyTitle(), this._zLabel(this._zs('host')), () => `${this._zWahl('host', this._zs('host'))}<div>${this._historyCharts()}</div>${this._zFuss('host', this._zs('host'))}`);
    if (c.network.items.some((x) => x.entity)) body += this._section('network', c.kind === 'gateway' ? 'Internet' : 'Netzwerk', this._networkInfo(), () => this._network());
    if (c.guests.items.length) body += this._section('guests', this._wd() ? `Gäste & ${scEsc(c.watcher.name || 'RAM-Wächter')}` : 'Gäste', this._guestsInfo(), () => this._guests());
    else if (this._st(c.watcher.entity)) body += this._section('watcher', scEsc(c.watcher.name || 'RAM-Wächter'), this._watcherInfo(), () => this._watcher());
    if (c.wifi.items.length) body += this._section('wifi', 'WLAN', this._wifiInfo(), () => this._wifi());
    if (c.devices.items.length) body += this._section('devices', 'Geräte', this._devicesInfo(), () => this._devices());
    if (c.drives.items.length) body += this._section('drives', 'Laufwerke', this._drivesInfo(), () => this._drives());
    if (c.storage.items.length) body += this._section('storage', 'Speicher', this._storageInfo(), () => this._storage());
    return body;
  }

  // Verläufe vorab laden, damit beim Aufklappen nichts springt
  _prefetch() {
    if (this._prefetched) return;
    this._prefetched = true;
    setTimeout(() => {
      if (!this._hass) return;
      if (this._hasHistory()) this._historyCharts();
      if (this._c.network.items.some((x) => x.entity)) this._networkChart();
    }, 1500);
  }

  _icon(i, col, size = 20, extra = '') {
    return `<ha-icon icon="${scEsc(i)}" style="${col ? `color:${col};` : ''}--mdc-icon-size:${size}px${extra}"></ha-icon>`;
  }

  _ram() {
    const h = this._c.host;
    let tot = this._gb(h.ram_total_entity);
    if (isNaN(tot) || !tot) tot = Number(h.ram_total) || NaN;
    let used = this._gb(h.ram_used_entity);
    if (isNaN(used) && !isNaN(tot)) {
      const free = this._gb(h.ram_free_entity);
      if (!isNaN(free)) used = tot - free;
      else if (!isNaN(this._num(h.ram_percent_entity))) used = tot * this._num(h.ram_percent_entity) / 100;
    }
    const pct = !isNaN(used) && tot ? used / tot * 100 : this._num(h.ram_percent_entity);
    return { tot, used, free: tot - used, pct };
  }

  _running(g) { return this._st(`sensor.${g.key}${this._c.guests.suffixes.status}`)?.state === this._c.guests.running_state; }
  _guestRam(g) {
    const s = this._c.guests.suffixes;
    const mx = this._gb(`sensor.${g.key}${s.ram_max}`);
    const p = this._n0(`sensor.${g.key}${s.ram_percent}`);
    return { mx: isNaN(mx) ? 0 : mx, p, used: (isNaN(mx) ? 0 : mx) * p / 100 };
  }
  _guestColor(g, i) { return g.color || SC_PALETTE[i % SC_PALETTE.length]; }

  _storagePct(s) {
    let p = this._num(s.entity);
    if (isNaN(p)) {
      const u = this._gb(s.used_entity), t = this._gb(s.total_entity);
      p = !isNaN(u) && t ? u / t * 100 : NaN;
    }
    return p;
  }

  _okStates() { return String(this._c.drives.ok_states || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean); }
  _flagOn(id) { const s = this._st(id); return !!s && (s.state === 'on' || s.state === 'true'); }
  _driveProblem(d) {
    const t = this._c.thresholds;
    const st = this._st(d.status_entity);
    if (st && !['unknown', 'unavailable'].includes(st.state) && !this._okStates().includes(String(st.state).toLowerCase())) return true;
    if (d.sectors_entity && (d.sectors_entity.startsWith('binary_sensor.') ? this._flagOn(d.sectors_entity) : this._n0(d.sectors_entity) > 0)) return true;
    if (d.life_entity && (d.life_entity.startsWith('binary_sensor.') ? this._flagOn(d.life_entity) : (!isNaN(this._num(d.life_entity)) && this._num(d.life_entity) < 10))) return true;
    return this._num(d.temperature_entity) >= t.drive_temp_warn;
  }

  _header(auf) {
    const c = this._c, h = c.host, t = c.thresholds;
    const parts = [];
    let online = true;
    if (h.status_entity) {
      const s = this._st(h.status_entity)?.state;
      const ok = h.online_state ? [h.online_state] : ['online', 'on', 'running', 'connected', 'home', 'true'];
      online = ok.includes(s);
      parts.push(online ? 'online' : '<span class="rot">offline</span>');
    }
    if (h.temperature_entity && !isNaN(this._num(h.temperature_entity))) parts.unshift(`${this._g1(this._num(h.temperature_entity))} °C`);
    const up = this._hours(h.uptime_entity);
    if (up !== null) parts.push(`seit ${this._dauer(up, true)}`);
    const warn = [];
    if (h.backup_entity || h.backup_problem_entity) {
      const bH = this._hours(h.backup_entity);
      const bad = this._flagOn(h.backup_problem_entity) || (h.backup_entity && (bH === null || bH > t.backup_max_age));
      if (h.backup_entity) parts.push(`<span class="${bad ? 'rot' : ''}">Backup ${bH === null ? 'unbekannt' : `vor ${this._dauer(bH)}`}</span>`);
      if (bad) warn.push(this._icon('mdi:backup-restore', 'var(--rot)'));
    }
    if (h.update_entity && this._st(h.update_entity)?.state === 'on') parts.push('<span class="gelb">Update</span>');
    const r = this._ram();
    if (!isNaN(r.free) && (h.ram_used_entity || h.ram_free_entity) && r.free < t.ram_free_warn) warn.push(this._icon('mdi:memory', r.free < t.ram_free_crit ? 'var(--rot)' : 'var(--gelb)'));
    if (c.storage.items.some((s) => this._storagePct(s) >= t.storage_warn)) warn.push(this._icon('mdi:harddisk', 'var(--gelb)'));
    if (c.drives.items.some((d) => this._driveProblem(d))) warn.push(this._icon('mdi:harddisk-remove', 'var(--rot)'));
    const chips = [];
    if (c.controls.fan_entity) chips.push(`<button class="chip" data-act="fan" title="Lüfter" aria-label="Lüfter">${this._icon('mdi:fan', null, 18)}</button>`);
    if (c.controls.restart_entity || c.controls.shutdown_entity) chips.push(`<button class="chip" data-act="power" title="Energie" aria-label="Energie">${this._icon('mdi:power', null, 18)}</button>`);
    // ohne Smart-Home-Icons bleibt das bisherige Symbol von Home Assistant
    const ic = String(c.icon).startsWith('shi:') && !window.shiBild && !window.customIcons?.shi ? SC_KIND[c.kind].mdi : c.icon;
    const sym = c.show_icons !== false ? `<span class="ksym${online ? '' : ' off'}">${scSymHtml(ic, c.icon_style, 'hsym', 28)}</span>` : '';
    return `<div class="kopf tap" data-act="toggle:card" data-hold="url" role="button" tabindex="0" aria-expanded="${auf}">
      ${sym}<div class="kt"><div class="kn"><span class="ell">${scEsc(c.name)}</span>${warn.join('')}</div>${parts.length ? `<div class="ks ell">${parts.join(' · ')}</div>` : ''}</div>
      ${chips.length ? `<div class="kw">${chips.join('')}</div>` : ''}${scTri(auf)}</div>`;
  }

  _hasValues() { const h = this._c.host; return !!(h.cpu_entity || h.ram_used_entity || h.ram_free_entity || h.ram_percent_entity); }

  _values() {
    if (!this._hasValues()) return '';
    const c = this._c, h = c.host, t = c.thresholds;
    const zeile = (label, balken, wert) => `<div class="wz"><span class="dim">${label}</span><div class="bar">${balken}</div><span class="r nw">${wert}</span></div>`;
    let out = '';
    if (h.cpu_entity) {
      const cpu = this._n0(h.cpu_entity);
      const col = cpu >= t.cpu_crit ? SC_COL.red : cpu >= t.cpu_warn ? SC_COL.yellow : SC_COL.blue;
      out += zeile('CPU', `<div style="width:${Math.min(cpu, 100)}%;background:${scInk(col)}"></div>`, `${Math.round(cpu)} %`);
    }
    const r = this._ram();
    if (!isNaN(r.pct)) {
      let segs = '';
      if (!isNaN(r.tot) && c.guests.items.length) {
        let sum = 0;
        c.guests.items.forEach((g, i) => {
          if (!this._running(g)) return;
          const gr = this._guestRam(g); sum += gr.used;
          segs += `<div style="width:${gr.used / r.tot * 100}%;background:${scInk(this._guestColor(g, i))}"></div>`;
        });
        segs += `<div style="width:${Math.max(r.used - sum, 0) / r.tot * 100}%;background:${SC_COL.rest}"></div>`;
      } else {
        segs = `<div style="width:${Math.min(r.pct, 100)}%;background:${scInk(SC_COL.ram)}"></div>`;
      }
      let wert;
      if (!isNaN(r.tot) && !isNaN(r.free)) {
        const [rc, ri] = r.free < t.ram_free_crit ? ['var(--rot)', 'mdi:alert-circle'] : r.free < t.ram_free_warn ? ['var(--gelb)', 'mdi:alert'] : ['var(--gruen)', 'mdi:check-circle'];
        wert = `${this._icon(ri, rc, 14, ';vertical-align:-2px')} ${this._fmt(r.free)} frei von ${this._g1(r.tot)} GB`;
      } else wert = `${Math.round(r.pct)} %`;
      out += zeile('RAM', segs, wert);
    }
    return `<div class="vals">${out}</div>`;
  }

  _hasHistory() { return this._c.show_history !== false && (this._hasValues() || !!this._c.host.temperature_entity); }

  _historyTitle() {
    const h = this._c.host;
    const p = [];
    if (h.cpu_entity) p.push('CPU');
    if (h.ram_used_entity || h.ram_free_entity || h.ram_percent_entity) p.push('RAM');
    if (h.temperature_entity) p.push('Temperatur');
    return `Verlauf ${p.length > 1 ? `${p.slice(0, -1).join(', ')} & ${p[p.length - 1]}` : p.join('')}`;
  }

  _lade(hgt) { return `<div class="lade" style="min-height:${hgt}px">Verlauf wird geladen …</div>`; }

  _ramStack() {
    // RAM je Gast als gestapelte Fläche (GB), Rest = Host
    const c = this._c, h = c.host, g = c.guests;
    const r = this._ram();
    return !!(g.items.length && h.ram_used_entity && r.tot);
  }

  _historyCharts() {
    const c = this._c, h = c.host;
    const z = this._zs('host'), Z = scCur(z, 'host', this._tips?.host);
    const w = this._width - 28;
    const r = this._ram();
    let out = '';
    if (this._ramStack()) {
      const g = c.guests;
      const gids = g.items.map((x) => `sensor.${x.key}${g.suffixes.ram_percent}`);
      const ids = [h.cpu_entity, h.ram_used_entity, ...gids].filter(Boolean);
      const data = this._zData(z, 'host', ids);
      if (!data) return this._lade(h.cpu_entity ? 308 : 184);
      let i = 0;
      if (h.cpu_entity) {
        out += `<div class="ct">CPU</div>${scChart({ key: 'cpu', series: [{ name: 'CPU', color: SC_COL.blue, data: data[i++], unit: '%' }], ...Z, width: w, height: 100, axes: [{ min: 0, max: 100 }], values: false, legend: false, fmt: (v) => this._fmt(v, 0) })}`;
      }
      const fu = this._gb(h.ram_used_entity) / (this._num(h.ram_used_entity) || 1);
      const used = data[i++].map(([x, y]) => [x, y * fu]);
      const guests = g.items.map((x, k) => {
        const mx = this._guestRam(x).mx;
        return { name: x.name || x.key, color: this._guestColor(x, k), unit: 'GB', stack: true, data: data[i + k].map(([t, p]) => [t, mx * p / 100]) };
      });
      // Rest = belegt − Summe Gäste, über gemeinsame Zeitfenster gerechnet
      const rest = { name: 'Host/Rest', color: SC_COL.rest, unit: 'GB', stack: true, data: used, minus: guests.length };
      out += `<div class="ct">RAM je Gast</div>${scChart({ key: 'ram', series: [...guests, rest], ...Z, width: w, height: 160, axes: [{ min: 0, max: Number(h.ram_chart_max) || Math.ceil(r.tot / 4) * 4, ref: r.tot }], values: false, legend: false, fmt: (v) => this._g1(v) })}`;
    } else if (this._hasValues()) {
      const ids = [h.cpu_entity, h.ram_percent_entity || h.ram_used_entity].filter(Boolean);
      const data = this._zData(z, 'host', ids);
      if (!data) return this._lade(186);
      const series = [];
      let i = 0;
      if (h.cpu_entity) series.push({ name: 'CPU', color: SC_COL.blue, data: data[i++], unit: '%' });
      if (h.ram_percent_entity) series.push({ name: 'RAM', color: SC_COL.ram, data: data[i++], unit: '%' });
      else if (h.ram_used_entity && r.tot) {
        const f = this._gb(h.ram_used_entity) / (this._num(h.ram_used_entity) || 1);
        series.push({ name: 'RAM', color: SC_COL.ram, unit: '%', data: data[i++].map(([x, y]) => [x, y * f / r.tot * 100]) });
      }
      out += `<div class="ct">CPU & RAM</div>${scChart({ key: 'host', series, ...Z, width: w, height: 140, axes: [{ min: 0, max: 100 }], values: false, fmt: (v) => this._fmt(v, 0) })}`;
    }
    if (h.temperature_entity) {
      const td = this._zData(z, 'temp', [h.temperature_entity]);
      out += `<div class="ct">Temperatur</div>${td ? scChart({ key: 'temp', series: [{ name: 'Temperatur', color: SC_COL.temp, data: td[0], unit: '°C' }], ...Z, width: w, height: 100, axes: [{ auto: true }], values: false, legend: false, fmt: (v) => this._g1(v) }) : this._lade(120)}`;
    }
    return out;
  }

  _message() {
    const s = this._st(this._c.message.entity);
    if (!s) return '';
    const mz = new Date(s.last_changed).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return `<div class="meld tap" data-act="message">${this._icon('mdi:text-box-outline', null, 14, ';vertical-align:-2px;margin-right:4px')}${mz} · ${scEsc(s.state)}</div>`;
  }

  _rate(v) {
    const a = Math.abs(v);
    return `${a >= 100 ? this._fmt(v, 0) : a >= 10 ? this._fmt(v, 1) : this._fmt(v, 2)} ${scEsc(this._c.network.unit)}`;
  }

  _netColor(it, i) { return it.color || [SC_COL.blue, SC_COL.ram, '#FFCCFF', SC_COL.grey][i % 4]; }

  _networkInfo() {
    const n = this._c.network;
    const items = n.items.filter((x) => x.entity);
    const parts = items.map((it, i) => {
      const v = this._num(it.entity) * this._rateFactor(it.entity);
      const sym = it.symbol ?? (items.length === 2 ? ['↓', '↑'][i] : `${it.name || ''}`);
      const a = Math.abs(v);
      return `${scEsc(sym)} ${isNaN(v) ? '–' : a >= 100 ? this._fmt(v, 0) : a >= 10 ? this._fmt(v, 1) : this._fmt(v, 2)}`;
    });
    return `${parts.join(' · ')} ${scEsc(n.unit)}`;
  }

  _network() {
    const n = this._c.network;
    const ids = n.items.map((x) => x.entity).filter(Boolean);
    const mini = this._histData('mini', ids, Number(n.mini_hours) || 1, 60);
    // gemeinsamer Maßstab, damit die Kurven vergleichbar sind
    let smax = 0;
    if (mini) n.items.forEach((it) => { if (!it.entity) return; const f = this._rateFactor(it.entity); (mini[ids.indexOf(it.entity)] || []).forEach(([, y]) => { smax = Math.max(smax, y * f); }); });
    let rows = '';
    n.items.forEach((it, i) => {
      if (!it.entity) return;
      const f = this._rateFactor(it.entity);
      const v = this._num(it.entity) * f;
      const col = this._netColor(it, i);
      const d = mini ? (mini[ids.indexOf(it.entity)] || []).map(([x, y]) => [x, y * f]) : [];
      rows += `<div class="nz"><span class="nm">${scName(it, this._st(it.entity)?.attributes?.friendly_name || it.entity)}</span>
        <div class="spark">${scSpark(d, col, Number(n.mini_hours) || 1, smax)}</div><span class="r nw">${isNaN(v) ? '–' : this._rate(v)}</span></div>`;
    });
    return `<div class="klein dim">Live · Minikurve ${Number(n.mini_hours) || 1} h</div>${rows}${this._networkChart()}`;
  }

  _networkChart() {
    const n = this._c.network, z = this._zs('net');
    const items = n.items.filter((x) => x.entity);
    const ids = items.map((x) => x.entity);
    const data = this._zData(z, 'net', ids);
    const dual = n.dual_axis && items.length === 2;
    const series = !data ? [] : items.map((it, i) => {
      const f = this._rateFactor(it.entity);
      return { name: it.name || it.entity, color: this._netColor(it, i), axis: dual ? i : 0, unit: n.unit, data: data[i].map(([x, y]) => [x, y * f]) };
    });
    return `<div class="chart">${this._zWahl('net', z)}<div>${data ? scChart({ key: 'net', series, ...scCur(z, 'net', this._tips?.net), width: this._width - 28, height: 150, axes: dual ? [{ min: 0 }, { min: 0 }] : [{ min: 0 }], values: false, fmt: (v) => this._g1(v) }) : this._lade(180)}</div>${this._zFuss('net', z)}
      <div class="link tap" data-act="hist:net:${scEsc(ids.join(','))}">Verlauf in Home Assistant öffnen ›</div></div>`;
  }

  _section(sec, title, info, body) {
    const open = this._isOpen(sec);
    return `<div class="bk tap" data-act="toggle:${sec}" role="button" tabindex="0" aria-expanded="${open}"><span class="bt">${title}</span><span class="bi">${info}</span>${scTri(open)}</div>${open ? `<div class="bb">${body()}</div>` : ''}`;
  }

  _warnI() { return this._icon('mdi:alert', 'var(--gelb)', 16, ';vertical-align:-3px;margin-right:4px'); }

  _guestsInfo() {
    const g = this._c.guests, wd = this._wd();
    if (wd?.tot) return '<span class="rot">Wächter meldet sich nicht</span>';
    if (wd && wd.off.length + wd.sperr.length) return this._watcherInfo();
    const an = g.items.filter((x) => this._running(x));
    const w = an.some((x) => this._n0(`sensor.${x.key}${g.suffixes.cpu}`) >= this._c.thresholds.guest_cpu_warn);
    return `${w ? this._warnI() : ''}${an.length} / ${g.items.length} laufen`;
  }

  // Stufen des Wächters den Gästen zuordnen: eigene Angabe, Nummer oder gleicher Name (ohne Zusatz in Klammern)
  _stages(wd) {
    const norm = (t) => String(t || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9äöüß]/g, '');
    const map = new Map(), rest = [], items = this._c.guests.items;
    (wd?.st || []).forEach((x, i) => {
      const e = { ...x, nr: i + 1 };
      let k = items.findIndex((g) => g.stage === x.name);
      if (k < 0 && x.id !== undefined) k = items.findIndex((g) => !g.stage && String(g.id) === String(x.id));
      if (k < 0) k = items.findIndex((g) => !g.stage && [g.name, g.short, g.key].some((n) => n && norm(n) === norm(x.name)));
      if (k < 0 || map.has(k)) rest.push(e); else map.set(k, e);
    });
    return { map, rest };
  }

  _guests() {
    const c = this._c, g = c.guests, t = c.thresholds, wd = this._wd(), { map, rest } = this._stages(wd);
    const r = this._ram(), tot = isNaN(r.tot) ? 0 : r.tot;
    const all = g.items.map((x, i) => ({ x, i, c: this._guestColor(x, i), an: this._running(x), ...this._guestRam(x), st: map.get(i) }));
    const an = all.filter((x) => x.an), host = isNaN(r.used) ? NaN : Math.max(r.used - an.reduce((a, x) => a + x.used, 0), 0);
    const pause = (x) => x && (x.status === 'gestoppt' || x.status === 'gesperrt');
    let top = '';
    if (tot) {
      // Anteil des Hosts: was er gerade wirklich belegt, ohne Messwert die eingetragene Reserve
      const reserve = isNaN(host) ? Number(g.reserve) || 0 : host, summe = an.reduce((a, x) => a + x.mx, 0) + reserve, ueber = summe - tot;
      const skala = Math.max(summe, tot) * 1.03, w = (x) => x / skala * 100;
      const balken = (key, extra, zone) => `<div class="maxbar">${an.map((x) => `<div style="width:${w(x[key])}%;background:${scInk(x.c)}"></div>`).join('')}<div style="width:${w(extra)}%;background:${SC_COL.rest}"></div>${zone > 0 ? `<div class="ueber" style="left:${w(tot)}%;width:${w(zone)}%"></div>` : ''}<div class="linie" style="left:${w(tot)}%"></div></div>`;
      const luft = wd && !wd.tot ? wd.frei - wd.min : NaN;
      if (!isNaN(r.used)) {
        top += `<div class="mz"><span class="dim">Jetzt genutzt</span><span>${this._fmt(r.used)} GB · ${isNaN(luft) ? `${this._fmt(r.free)} GB frei` : luft > 0 ? `noch <b>${this._fmt(luft)} GB</b> bis zum Stopp` : '<span class="rot">unter der Stopp-Grenze</span>'}</span></div>${balken('used', host, 0)}`;
      }
      top += `<div class="mz"><span class="dim">Wenn alle ihr Limit nutzen</span><span>${this._fmt(summe)} GB · ${ueber > 0 ? `<span class="rot">${this._fmt(ueber)} GB überbucht</span>` : `${this._fmt(-ueber)} GB Puffer`}</span></div>${balken('mx', reserve, ueber)}`;
    }
    const skala = Math.max(...an.map((x) => x.mx), host || 0, 1);
    const nr = (x) => (wd ? `<span class="${x ? `wdn${pause(x) ? ' an' : ''}` : ''}">${x ? x.nr : ''}</span>` : '');
    const bar = (pct, col, blass = 0) => `<div class="mb${blass ? ' offen' : ''}">${blass ? `<i style="width:${Math.min(blass, 100)}%;background:${scInk(col)}"></i>` : ''}<div style="width:${Math.min(Math.max(pct, 0), 100)}%;background:${scInk(col)}"></div></div>`;
    const kl = `gz${wd ? '' : ' ohne'}${this._width < 440 ? ' eng' : ''}`;
    const warum = (x) => (x.status === 'gesperrt' ? '<span class="rot">zweimal gestoppt, startet morgen</span>' : `<span class="gelb">pausiert${x.seit ? ` seit ${new Date(x.seit).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}` : ''}${Number(x.ab_gb) ? ` · startet ab ${this._g1(Number(x.ab_gb))} GB frei` : ''}</span>`);
    const head = `<div class="${kl} kopfz">${wd ? '<span></span>' : ''}<span></span><span></span><span>CPU</span><span>RAM</span><span class="r">GB</span><span class="r">frei</span></div>`;
    const rows = all.filter((x) => x.an || pause(x.st)).map((x) => {
      const cpu = this._n0(`sensor.${x.x.key}${g.suffixes.cpu}`), crit = x.p >= t.guest_ram_crit;
      const label = `<span class="nm" lang="de">${scName(x.x, x.x.key)}${x.x.id !== undefined && x.x.id !== '' ? ` <span class="gid">${scEsc(x.x.id)}</span>` : ''}</span>`;
      return `<div class="${kl} tap" data-act="guest:${x.i}" role="button" tabindex="0">${nr(x.an && pause(x.st) ? { ...x.st, status: 'laeuft' } : x.st)}<span class="farbe" style="background:${scInk(x.c)}"></span>${label}${x.an
        ? `${bar(cpu, cpu >= t.guest_cpu_warn ? SC_COL.red : SC_COL.grey)}${bar(x.used / skala * 100, x.c, x.mx / skala * 100)}<span class="r nw"${crit ? ' style="color:var(--rot);font-weight:600"' : ''}>${this._fmt(x.used)}/${this._g1(x.mx)}</span><span class="r nw ${crit ? 'rot' : x.p >= t.guest_ram_warn ? 'gelb' : 'dim'}">${this._fmt(Math.max(x.mx - x.used, 0))}</span>`
        : `<span class="r" style="grid-column:span 4">${warum(x.st)}</span>`}</div>`;
    }).join('');
    const hz = isNaN(host) || !an.length ? '' : `<div class="${kl}">${wd ? '<span></span>' : ''}<span class="farbe" style="background:${SC_COL.rest}"></span><span class="nm dim">Host / Rest</span><span></span>${bar(host / skala * 100, SC_COL.rest)}<span class="r nw">${this._fmt(host)}</span><span></span></div>`;
    // Stufen ohne passenden Gast nicht verschlucken
    const T = { laeuft: 'läuft', aus: 'von Hand aus' };
    const lose = rest.map((x) => `<div class="${kl}">${nr(x)}<span></span><span class="nm">${scEsc(x.name)}</span><span class="r dim" style="grid-column:span 4">${pause(x) ? warum(x) : T[x.status] || scEsc(x.status)}</span></div>`).join('');
    const aus = all.filter((x) => !x.an && !pause(x.st));
    const ausz = aus.length ? `<div class="ausz"><span class="dim">Aus:</span>${aus.map((x) => `<button class="tap" data-act="guest:${x.i}">${scEsc(scPlain(x.x.short) || x.x.name || x.x.key)}</button>`).join('')}</div>` : '';
    const alt = wd ? (wd.age === null ? 'noch nie geprüft' : `geprüft ${wd.age < 1.5 ? 'gerade eben' : `vor ${Math.round(wd.age)} min`}`) : '';
    const info = wd ? `<div class="sumz"><span class="klein dim"><span class="wdn">1</span> stoppt zuerst, unter ${this._fmt(wd.min)} GB frei</span><span class="klein dim r">${alt}</span></div>` : '';
    const msg = c.message.entity && c.message.position === 'guests' ? this._message() : '';
    return `${top}${head}${rows}${hz}${lose}${ausz}${info}${msg}${g.footer ? `<div class="klein dim" style="margin-top:6px">${scEsc(g.footer)}</div>` : ''}`;
  }

  // ---------- RAM-Wächter ----------
  // Sensor mit Attributen: geprueft, frei_gb, schwelle_gb, version, stufen: [{ name, ab_gb, status: laeuft|gestoppt|gesperrt|aus, seit }]
  _wd() {
    const s = this._st(this._c.watcher.entity), a = s?.attributes || {};
    if (!s) return null;
    const st = Array.isArray(a.stufen) ? a.stufen : [];
    const age = a.geprueft ? (Date.now() - new Date(a.geprueft)) / 60000 : null;
    return { a, st, age, tot: age === null || age > 5, off: st.filter((x) => x.status === 'gestoppt'), sperr: st.filter((x) => x.status === 'gesperrt'), frei: Number(a.frei_gb) || 0, min: Number(a.schwelle_gb) || 0 };
  }
  _watcherInfo() {
    const w = this._wd();
    if (w.tot) return '<span class="rot">meldet sich nicht</span>';
    const n = w.off.length + w.sperr.length;
    return n ? `<span class="gelb">${n} ${n === 1 ? 'Gast' : 'Gäste'} pausiert</span>` : 'alles läuft';
  }
  _watcher() {
    if (!this._wd().st.length) return '<div class="hinweis">Der RAM-Wächter hat noch nichts gemeldet.</div>';
    const w = this._wd(), zeit = (d) => new Date(d).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    // Skala bis zum höchsten Wert, ab dem ein Gast wieder startet; Striche = Startwerte der Stufen
    const max = Math.max(w.min * 2, ...w.st.map((x) => Number(x.ab_gb) || 0), 1) * 1.15, p = (v) => Math.min(100, v / max * 100);
    const col = w.frei < w.min ? SC_COL.red : w.off.length ? SC_COL.yellow : SC_COL.green;
    const top = `<div class="wdt"><span><b class="wdz">${this._fmt(w.frei)}</b> GB frei</span><span class="dim">stoppt unter ${this._fmt(w.min)} GB</span></div>
      <div class="wdb"><div style="width:${p(w.frei)}%;background:${scInk(col)}"></div><i style="left:${p(w.min)}%"></i></div>`;
    const T = { laeuft: ['läuft', ''], gestoppt: ['pausiert', 'gelb'], gesperrt: ['bis morgen aus', 'rot'], aus: ['von Hand aus', 'dim'] };
    const rows = w.st.map((x, i) => { const [t, k] = T[x.status] || [x.status, 'dim'];
      const n = x.status === 'gestoppt' ? `startet ab ${this._g1(Number(x.ab_gb))} GB frei` : x.status === 'gesperrt' ? 'zweimal gestoppt, startet am Folgetag' : '';
      return `<div class="wdr"><span class="wdn">${i + 1}</span><span class="nm">${scEsc(x.name)}${n ? `<small class="dim">${n}</small>` : ''}</span><span class="r nw ${k}">${t}${x.seit && x.status === 'gestoppt' ? ` seit ${zeit(x.seit)}` : ''}</span></div>`; }).join('');
    return `${top}<div class="klein dim" style="margin-top:10px">Reihenfolge beim Pausieren</div>${rows}
      <div class="klein dim" style="margin-top:6px">${w.age === null ? 'noch nie geprüft' : `geprüft ${w.age < 1.5 ? 'gerade eben' : `vor ${Math.round(w.age)} min`}`}${w.a.version ? ` · Skript ${scEsc(w.a.version)}` : ''}</div>`;
  }

  // ---------- Netzwerk ----------
  _wifiN(x) { const v = this._num(x.clients_entity); return isNaN(v) ? 0 : v; }
  _wifiInfo() { const n = this._c.wifi.items.reduce((a, x) => a + this._wifiN(x), 0); return `${this._fmt(n, 0)} ${n === 1 ? 'Gerät' : 'Geräte'}`; }
  _wifi() {
    const L = this._c.wifi.items, max = Math.max(1, ...L.map((x) => this._wifiN(x)));
    return L.map((x, i) => `<div class="sz wf tap" data-act="more:${scEsc(x.clients_entity || '')}"><span class="nm">${scName(x)}</span><div class="mb"><div style="width:${this._wifiN(x) / max * 100}%;background:${scInk(x.color || SC_PALETTE[i % SC_PALETTE.length])}"></div></div><span class="r">${this._fmt(this._wifiN(x), 0)}</span></div>`).join('');
  }
  _devOn(d) { const s = this._st(d.status_entity)?.state; return ['online', 'on', 'connected', 'home', 'verbunden', 'running'].includes(String(s).toLowerCase()); }
  _devicesInfo() { const L = this._c.devices.items, off = L.filter((d) => !this._devOn(d)).length; return off ? `<span class="rot">${off} offline</span>` : `${L.length} online`; }
  _devices() {
    const L = this._c.devices.items, cell = (id, u = ' %') => { const v = this._num(id); return isNaN(v) ? '–' : `${Math.round(v)}${u}`; };
    return `<div class="nvz kopfz"><span></span><span class="r">CPU</span><span class="r">RAM</span><span class="r">seit</span></div>${L.map((d) => { const on = this._devOn(d);
      return `<div class="nvz tap" data-act="more:${scEsc(d.status_entity || '')}"><span class="nm">${scName(d)}${this._st(d.update_entity)?.state === 'on' ? ' <span class="gelb klein">Update</span>' : ''}</span>${on ? `<span class="r">${cell(d.cpu_entity)}</span><span class="r">${cell(d.ram_entity)}</span><span class="r dim">${this._dauer(this._hours(d.uptime_entity), true)}</span>` : '<span class="r rot" style="grid-column:span 3">offline</span>'}</div>`; }).join('')}`;
  }

  _drivesInfo() {
    const items = this._c.drives.items;
    const bad = items.filter((d) => this._driveProblem(d)).length;
    const temps = items.map((d) => this._num(d.temperature_entity)).filter((v) => !isNaN(v));
    const mx = temps.length ? ` · max ${Math.round(Math.max(...temps))} °C` : '';
    return bad ? `${this._warnI()}${bad} auffällig${mx}` : `${items.length} ok${mx}`;
  }

  _drives() {
    const t = this._c.thresholds;
    const items = this._c.drives.items;
    const flag = (id, okText, badText, pct) => {
      if (!id) return '<span class="c dim">–</span>';
      if (id.startsWith('binary_sensor.')) return this._flagOn(id) ? `<span class="c" style="color:var(--rot);font-weight:600">${badText}</span>` : `<span class="c dim">${okText}</span>`;
      const v = this._num(id);
      if (isNaN(v)) return '<span class="c dim">–</span>';
      const bad = pct ? v < 10 : v > 0;
      return `<span class="c" style="${bad ? 'color:var(--rot);font-weight:600' : ''}">${pct ? `${Math.round(v)} %` : Math.round(v)}</span>`;
    };
    const head = '<div class="dz kopfz"><span></span><span>Status</span><span class="r">°C</span><span class="c">Sektoren</span><span class="c">Lebensd.</span></div>';
    const rows = items.map((d, i) => {
      const st = this._st(d.status_entity);
      const ok = !st || this._okStates().includes(String(st.state).toLowerCase());
      const temp = this._num(d.temperature_entity);
      return `<div class="dz tap" data-act="drive:${i}"><span class="nm">${scName(d, d.status_entity || d.temperature_entity)}</span>
        <span class="nw ell" style="${ok ? '' : 'color:var(--rot);font-weight:600'}">${st ? scEsc(this._stateText(d.status_entity)) : '–'}</span>
        <span class="r" style="${temp >= t.drive_temp_warn ? 'color:var(--rot);font-weight:600' : ''}">${isNaN(temp) ? '–' : Math.round(temp)}</span>
        ${flag(d.sectors_entity, 'ok', 'zu viele', false)}${flag(d.life_entity, 'ok', 'niedrig', true)}</div>`;
    }).join('');
    const alle = items.some((d) => d.temperature_entity) ? '<div class="link tap" data-act="drive:all">Temperaturverlauf aller Laufwerke ›</div>' : '';
    return head + rows + alle;
  }

  _storageInfo() {
    const items = this._c.storage.items;
    const voll = items.filter((s) => this._storagePct(s) >= this._c.thresholds.storage_warn).length;
    return voll ? `${this._warnI()}${voll} fast voll` : `${items.length} Speicher ok`;
  }

  _menge(b, g) {
    if (isNaN(b) || isNaN(g)) return '';
    return g >= 1000 ? `${this._fmt(b / 1024)} / ${this._fmt(g / 1024)} TB · ` : `${Math.round(b)} / ${Math.round(g)} GB · `;
  }

  _storage() {
    const t = this._c.thresholds;
    return this._c.storage.items.map((s) => {
      const p = this._storagePct(s);
      const col = p >= t.storage_crit ? SC_COL.red : p >= t.storage_warn ? SC_COL.yellow : SC_COL.blue;
      return `<div class="sz tap" data-act="more:${scEsc(s.entity || s.used_entity)}"><span class="nm">${scName(s, s.entity)}</span><div class="mb"><div style="width:${Math.min(isNaN(p) ? 0 : p, 100)}%;background:${scInk(col)}"></div></div><span class="r nw">${this._menge(this._gb(s.used_entity), this._gb(s.total_entity))}${isNaN(p) ? '–' : `${Math.round(p)} %`}</span></div>`;
    }).join('');
  }

  // ---------- Bedienung ----------
  _bind() {
    this._bound = true;
    const root = this.shadowRoot;
    this._tips = {};
    scBindCharts(root, { z: (k) => this._zs(k), tips: this._tips, draw: () => this._neu() });
    let timer = null, held = false, mv = null;
    root.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('.chip') ? null : e.target.closest('[data-hold]');
      held = false;
      if (!el) return;
      const x0 = e.clientX, y0 = e.clientY;
      mv = (ev) => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) stop(); };
      root.addEventListener('pointermove', mv);
      timer = setTimeout(() => { held = true; this._hold(el.dataset.hold); }, 500);
    });
    const stop = () => { clearTimeout(timer); timer = null; if (mv) root.removeEventListener('pointermove', mv); mv = null; };
    root.addEventListener('pointerup', stop);
    root.addEventListener('pointercancel', stop);
    root.addEventListener('pointerleave', stop, true);
    root.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold]')) e.preventDefault(); });
    root.addEventListener('keydown', (e) => { const el = e.target.closest?.('[role=button][data-act]'); if (el && el === e.target && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this._act(el.dataset.act); } });
    root.addEventListener('click', (e) => {
      if (held) { held = false; e.stopPropagation(); return; }
      const el = e.target.closest('[data-act]');
      if (!el) return;
      e.stopPropagation();
      this._act(el.dataset.act);
    });
  }

  _hold(what) {
    if (what !== 'url') return;
    if (this._c.url) window.open(this._c.url, '_blank', 'noopener');
    else if (this._c.host.status_entity) this._more(this._c.host.status_entity);
  }

  _more(id) {
    if (!id) return;
    this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: id }, bubbles: true, composed: true }));
  }

  _navigate(path) {
    history.pushState(null, '', path);
    window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
  }

  _openHistory(ids, hours, from, to) {
    const start = new Date(from || Date.now() - (hours || Number(this._c.history_hours) || 24) * 3600000).toISOString();
    if (this._dlg) this._dlg.close();
    this._navigate(`/history?entity_id=${encodeURIComponent(ids)}&start_date=${encodeURIComponent(start)}${to ? `&end_date=${encodeURIComponent(new Date(to).toISOString())}` : ''}`);
  }

  _act(a) {
    const [k, v] = [a.split(':')[0], a.slice(a.indexOf(':') + 1)];
    if (k === 'toggle') this._toggle(v);
    else if (k === 'more') this._more(v);
    else if (this._zAct(a, (x) => this._zs(x), this._tips, (cur, done) => this._pick(cur, done), () => this._neu())) return;
    else if (k === 'hist') { const [x, y] = scSicht(this._zs('net')); this._openHistory(v.slice(4), 0, x, y); }
    else if (k === 'guest') this._dlgGuest(+v);
    else if (k === 'message') this._dlgMessage();
    else if (k === 'fan') this._dlgFan();
    else if (k === 'power') this._dlgPower();
    else if (k === 'drive') this._dlgDrive(v);
  }

  _neu() { this._html = ''; this._render(); }
  // Kalender für den freien Zeitraum direkt über der Karte
  _pick(cur, done) { this._dialog({ title: '', nur: true, render: () => '', act: () => {} }).pick(cur, done); }

  _dialog(spec) {
    if (this._dlg) this._dlg.close();
    const d = document.createElement('server-card-dialog');
    d.card = this;
    d.spec = spec;
    d.onclose = () => { if (this._dlg === d) this._dlg = null; };
    document.body.appendChild(d);
    this._dlg = d;
    return d;
  }

  _press(id) { this._hass.callService('button', 'press', { entity_id: id }); }

  // Schaltflächen mit Rückfrage (zweiter Tipp bestätigt)
  _btns(list, confirm) {
    return `<div class="knopfe" style="grid-template-columns:repeat(${Math.min(list.length, 4)},1fr)">${list.map((b) => {
      const ask = confirm === b.key;
      return `<button class="knopf${ask ? ' frage' : ''}${b.active ? ' aktiv' : ''}" data-act="${scEsc(b.key)}">${this._icon(b.icon, ask ? 'var(--rot)' : null, 22)}<span>${ask ? `${scEsc(b.label)}?` : scEsc(b.label)}</span></button>`;
    }).join('')}</div>${confirm ? '<div class="hinweis">Zum Bestätigen noch einmal tippen</div>' : ''}`;
  }

  _dlgGuest(i) {
    const g = this._c.guests, s = g.suffixes;
    const x = g.items[i];
    if (!x) return;
    const titel = `${x.id ?? ''} ${x.name || x.key}`.trim();
    let confirm = null;
    const ent = (suf) => `sensor.${x.key}${suf}`;
    const btn = (suf) => `button.${x.key}${suf}`;
    const vm = x.kind === 'vm' || (x.kind !== 'ct' && !!this._st(btn(s.shutdown)));
    const list = [
      { key: s.start, label: 'Starten', icon: 'mdi:play', ask: false },
      ...(vm ? [{ key: s.shutdown, label: 'Herunterfahren', icon: 'mdi:power', ask: true }] : []),
      { key: s.restart, label: 'Neustart', icon: 'mdi:restart', ask: true },
      { key: s.stop, label: vm ? 'Stoppen (hart)' : 'Stoppen', icon: 'mdi:stop', ask: true },
    ].filter((b) => this._st(btn(b.key)));
    this._dialog({
      title: titel,
      render: () => {
        const z = (label, id) => (this._st(id) ? `<div class="ez tap" data-act="more:${id}"><span>${label}</span><span>${scEsc(this._stateText(id))}</span></div>` : '');
        return `${z('Status', ent(s.status))}${z('CPU', ent(s.cpu))}${z('RAM', ent(s.ram_percent))}${z('RAM max.', ent(s.ram_max))}${z('Gestartet', ent(s.uptime))}
          ${list.length ? this._btns(list, confirm) : '<div class="hinweis">Keine Schaltflächen gefunden</div>'}`;
      },
      act: (a, dlg) => {
        if (a.startsWith('more:')) { this._more(a.slice(5)); return; }
        const b = list.find((y) => y.key === a);
        if (!b) return;
        if (b.ask && confirm !== a) { confirm = a; dlg.update(); return; }
        confirm = null;
        this._press(btn(a));
        dlg.close();
      },
    });
  }

  _dlgMessage() {
    const id = this._c.message.entity;
    const hours = Number(this._c.message.hours) || 168;
    let rows = null;
    this._fetchHistory([id], hours, true).then(([d]) => { rows = d.sort((x, y) => y[0] - x[0]); if (this._dlg) this._dlg.update(); }).catch(() => { rows = []; });
    this._dialog({
      title: this._st(id)?.attributes?.friendly_name || 'Meldungen',
      render: () => {
        if (!rows) return '<div class="lade">Wird geladen …</div>';
        const seen = new Set();
        const list = rows.filter(([ts, s]) => !['unknown', 'unavailable', ''].includes(s) && !seen.has(`${ts}`) && seen.add(`${ts}`));
        if (!list.length) return '<div class="hinweis">Keine Einträge</div>';
        return `<div class="log">${list.map(([ts, s]) => `<div class="lz"><span class="dim nw">${new Date(ts).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span><span>${scEsc(s)}</span></div>`).join('')}</div>`;
      },
      act: () => {},
    });
  }

  _dlgFan() {
    const id = this._c.controls.fan_entity;
    let confirm = null;
    const icons = ['mdi:fan-speed-1', 'mdi:fan-speed-2', 'mdi:fan-speed-3', 'mdi:fan-plus', 'mdi:fan-alert'];
    const label = (o) => {
      const s = this._st(id);
      try { if (this._hass.formatEntityState && s) return this._hass.formatEntityState(s, o); } catch (e) { /* weiter */ }
      return o;
    };
    this._dialog({
      title: 'Lüfter',
      render: () => {
        const s = this._st(id);
        if (!s) return '<div class="hinweis">Entität nicht gefunden</div>';
        const opts = s.attributes?.options || [];
        return this._btns(opts.map((o, i) => ({ key: o, label: label(o), icon: icons[Math.min(i, icons.length - 1)], active: s.state === o })), confirm);
      },
      act: (a, dlg) => {
        const s = this._st(id);
        if (!s || s.state === a) return;
        if (confirm !== a) { confirm = a; dlg.update(); return; }
        confirm = null;
        this._hass.callService(id.split('.')[0] === 'input_select' ? 'input_select' : 'select', 'select_option', { entity_id: id, option: a });
        dlg.update();
      },
    });
  }

  _dlgPower() {
    const c = this._c.controls;
    let confirm = null;
    const list = [
      ...(c.restart_entity ? [{ key: c.restart_entity, label: 'Neustart', icon: 'mdi:restart' }] : []),
      ...(c.shutdown_entity ? [{ key: c.shutdown_entity, label: 'Ausschalten', icon: 'mdi:power' }] : []),
    ];
    this._dialog({
      title: `${this._c.name}: Energie`,
      render: () => this._btns(list, confirm),
      act: (a, dlg) => {
        if (confirm !== a) { confirm = a; dlg.update(); return; }
        const dom = a.split('.')[0];
        if (dom === 'button') this._press(a);
        else if (dom === 'script') this._hass.callService('script', 'turn_on', { entity_id: a });
        else this._hass.callService('homeassistant', 'turn_off', { entity_id: a });
        dlg.close();
      },
    });
  }

  _dlgDrive(v) {
    const items = this._c.drives.items;
    const sel = v === 'all' ? items.filter((d) => d.temperature_entity) : [items[+v]].filter((d) => d && d.temperature_entity);
    if (!sel.length) { if (items[+v]) this._more(items[+v].status_entity); return; }
    this._chartDialog(v === 'all' ? 'Temperatur aller Laufwerke' : `${sel[0].name || sel[0].temperature_entity}: Temperatur`,
      sel.map((d, i) => ({ id: d.temperature_entity, name: d.name || d.temperature_entity, color: SC_PALETTE[i % SC_PALETTE.length], unit: '°C' })), false);
  }

  // Verlauf im Pop-up: gleiche Zeitauswahl und gleicher Zoom wie in der Karte
  _chartDialog(title, defs, dual) {
    const z = scZ(Number(this._c.history_hours) || 24), ids = defs.map((d) => d.id);
    this._dialog({
      title, z,
      render: (dlg) => {
        const data = this._zData(z, `dlg:${ids.join()}`, ids);
        const leer = data && !data.some((x) => x.length);
        const chart = !data ? '<div class="cb leer">Verlauf wird geladen …</div>' : leer ? '<div class="cb leer">Keine Verlaufsdaten in diesem Zeitraum.</div>'
          : `<div class="cb">${scChart({ key: 'dlg', series: defs.map((d, i) => ({ ...d, axis: dual ? i : 0, data: data[i] })), ...scCur(z, 'dlg', dlg.tips.dlg), width: Math.max(dlg.width(), 240), height: 210, axes: dual ? [{ auto: true }, { auto: true }] : [{ auto: true }], fmt: (x) => this._g1(x) })}</div>`;
        return `${this._zWahl('dlg', z)}${chart}${this._zFuss('dlg', z)}<button class="mi tap" data-act="hist">Verlauf in Home Assistant öffnen</button>`;
      },
      act: (a, dlg) => {
        if (this._zAct(a, () => z, dlg.tips, (cur, done) => dlg.pick(cur, done), () => dlg.update())) return;
        if (a === 'hist') { const [x, y] = scSicht(z); this._openHistory(ids.join(','), 0, x, y); }
      },
    });
  }
}

// ---------- Zeitraum und Zoom ----------
// z: h = Stunden bis jetzt (0 = frei, dann from/to), v = Ausschnitt [von, bis] oder null, aus = ausgeblendete Linien
const SC_MIN = 900000; // kleinster Ausschnitt 15 Minuten
const scZ = (h) => ({ h, from: 0, to: 0, v: null, aus: new Set(), ruhe: true });
const scVoll = (z) => { const n = Math.floor(Date.now() / 5000) * 5000; return z.h ? [n - z.h * 3600000, n] : [z.from, Math.max(Math.min(z.to, n), z.from + 60000)]; };
const scSicht = (z) => z.v || scVoll(z);
// Zeitfenster und Anzeige für scChart; tip = { ch, t } gilt als Linie in allen Diagrammen der Gruppe
const scCur = (z, k, tip) => { const [a, b] = scSicht(z); return { z: k, from: a, end: b, aus: z.aus, tip }; };
function scSpanne(a, b) {
  const x = new Date(a), y = new Date(b), d = (t) => t.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }), u = (t) => t.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (scFull(a, b)) return d(x) === d(y) ? d(x) : `${d(x)} – ${d(y)}`;
  return d(x) === d(y) ? `${d(x)} ${u(x)} – ${u(y)}` : `${d(x)} ${u(x)} – ${d(y)} ${u(y)}`;
}
function scZoom(z, a, n) {
  const [v0, v1] = scVoll(z), N = v1 - v0;
  n = Math.max(Math.min(SC_MIN, N), n);
  if (n >= N * 0.97) { z.v = null; return; }
  a = Math.round(Math.max(v0, Math.min(v1 - n, a)) / 1000) * 1000;
  z.v = [a, a + Math.round(n / 1000) * 1000];
}

// ---------- Diagramme ----------
function scNice(v) {
  if (!(v > 0)) return 1;
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
}

// Messwerte in gleich breite Zeitfenster mitteln (Treppenfunktion, Lücken mit letztem Wert)
function scBucket(data, start, end, n) {
  const step = (end - start) / n;
  const out = [];
  let j = 0, last = null;
  while (j < data.length && data[j][0] < start) { last = data[j][1]; j++; }
  for (let b = 0; b < n; b++) {
    const t1 = start + (b + 1) * step;
    let sum = 0, cnt = 0;
    while (j < data.length && data[j][0] < t1) { sum += data[j][1]; cnt++; last = data[j][1]; j++; }
    out.push([start + (b + 0.5) * step, cnt ? sum / cnt : last]);
  }
  return out;
}

function scSpark(data, color, hours, max) {
  const w = 100, h = 18;
  const end = Date.now(), start = end - hours * 3600000;
  const pts = scBucket(data || [], start, end, 40).filter((p) => p[1] !== null);
  if (pts.length < 2) return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"></svg>`;
  const mx = Math.max(max || 0, ...pts.map((p) => p[1]), 0.0001);
  const xy = pts.map(([x, y]) => `${((x - start) / (end - start) * w).toFixed(1)},${(h - 1 - y / mx * (h - 2)).toFixed(1)}`);
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline points="${xy.join(' ')}" fill="none" style="stroke:${scInk(color)}" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
}

// Diagramm als SVG; Reihen mit stack: true werden als gestapelte Flächen gezeichnet.
// Eine Reihe mit minus: n zeigt den Rest (eigener Wert − Summe der n Reihen davor).
function scChart({ key = 'c', series, hours, width, height, axes, fmt, values = true, legend = true, tip = null, z = '', from, end = Date.now(), aus = new Set() }) {
  const W = Math.max(Math.round(width), 200), H = height;
  const dual = axes.length > 1;
  const pl = 30, pr = dual ? 34 : 12, pt = 6, pb = 20;
  const start = from ?? end - hours * 3600000;
  const n = Math.max(Math.min(Math.round((W - pl - pr) / 3), 160), 20);
  const step = (end - start) / n;
  const times = Array.from({ length: n }, (_, b) => start + (b + 0.5) * step);
  const weg = (si) => legend && aus.has(si);
  const vals = series.map((s, si) => (weg(si) ? new Array(n).fill(null) : scBucket(s.data || [], start, end, n).map((p) => p[1])));
  series.forEach((s, si) => {
    if (!s.minus) return;
    vals[si] = vals[si].map((v, b) => {
      if (v === null) return null;
      let sum = 0;
      for (let k = si - s.minus; k < si; k++) sum += vals[k][b] || 0;
      return Math.max(v - sum, 0);
    });
  });
  // Stapel: untere und obere Kante je Reihe
  const lower = [], upper = [];
  const cum = new Array(n).fill(0);
  series.forEach((s, si) => {
    if (!s.stack) return;
    lower[si] = cum.slice();
    for (let b = 0; b < n; b++) cum[b] += vals[si][b] || 0;
    upper[si] = cum.slice();
  });
  const ax = axes.map((a, ai) => {
    const vs = [];
    series.forEach((s, si) => { if ((s.axis || 0) === ai) (s.stack ? upper[si] : vals[si]).forEach((v) => { if (v !== null && !isNaN(v)) vs.push(v); }); });
    if (a.auto && vs.length) {
      const mn = Math.min(...vs), mxv = Math.max(...vs);
      const pad = Math.max((mxv - mn) * 0.2, 1);
      const st = scNice((mxv - mn + 2 * pad) / 4);
      const lo = Math.floor((mn - pad) / st) * st;
      return { lo, hi: lo + st * 4 };
    }
    const lo = a.min ?? Math.min(0, ...vs);
    const hi = a.max ?? scNice(Math.max(...vs, lo + 1) * 1.05);
    return { lo, hi, ref: a.ref };
  });
  const X = (t) => pl + (t - start) / (end - start) * (W - pl - pr);
  const Y = (v, ai) => pt + (1 - (v - ax[ai].lo) / ((ax[ai].hi - ax[ai].lo) || 1)) * (H - pt - pb);
  let g = '';
  for (let k = 0; k <= 4; k++) {
    const y = pt + k / 4 * (H - pt - pb);
    g += `<line x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}" class="gl"/>`;
    g += `<text x="${pl - 4}" y="${y + 3}" text-anchor="end">${fmt(ax[0].hi - k / 4 * (ax[0].hi - ax[0].lo))}</text>`;
    if (dual) g += `<text x="${W - pr + 4}" y="${y + 3}">${fmt(ax[1].hi - k / 4 * (ax[1].hi - ax[1].lo))}</text>`;
  }
  let lx = -99;
  scTimes(start, end).forEach((d) => {
    const x = X(d.getTime());
    if (x < pl + 12 || x > W - pr - 12 || x - lx < 38) return;
    lx = x;
    const tag = d.getHours() === 0 && d.getMinutes() === 0;
    const lab = tag ? d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) : d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    g += `<line x1="${x}" x2="${x}" y1="${H - pb}" y2="${H - pb + 3}" class="gl"/><text x="${x}" y="${H - 4}" text-anchor="middle"${tag ? ' class="ad"' : ''}>${lab}</text>`;
  });
  let areas = '', lines = '';
  series.forEach((s, si) => {
    const ai = s.axis || 0;
    if (s.stack) {
      const top = upper[si].map((v, b) => `${X(times[b]).toFixed(1)},${Y(v, ai).toFixed(1)}`);
      const bot = lower[si].map((v, b) => `${X(times[b]).toFixed(1)},${Y(v, ai).toFixed(1)}`).reverse();
      areas += `<polygon points="${top.join(' ')} ${bot.join(' ')}" style="fill:${scInk(s.color)}" fill-opacity=".9"/>`;
      return;
    }
    let d = '', pen = false;
    vals[si].forEach((y, b) => {
      if (y === null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${X(times[b]).toFixed(1)},${Y(y, ai).toFixed(1)}`;
      pen = true;
    });
    lines += `<path d="${d}" fill="none" style="stroke:${scInk(s.color)}" stroke-width="1.3" stroke-linejoin="round"/>`;
  });
  if (ax[0].ref) g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(ax[0].ref, 0)}" y2="${Y(ax[0].ref, 0)}" class="ref"/>`;
  // Werte an der angetippten Stelle
  let tipHtml = '', tipLine = '';
  const ti = tip ? Math.floor((tip.t - start) / step) : -1;
  if (ti >= 0 && ti < n) {
    const x = X(times[ti]);
    tipLine = `<line x1="${x}" x2="${x}" y1="${pt}" y2="${H - pb}" class="tl"/>`;
  }
  if (tipLine && tip.ch === key) {
    const x = X(times[ti]), d = new Date(times[ti]);
    const zeit = end - start > 86400000 || Date.now() - d > 86400000 ? d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    let rows = series.map((s, si) => ({ s, v: vals[si][ti] })).filter((r) => r.v !== null && !isNaN(r.v) && (!r.s.stack || r.v >= 0.05));
    if (series.some((s) => s.stack)) rows.sort((a, b) => b.v - a.v);
    let sum = '';
    if (series.some((s) => s.stack)) sum = `<div class="tz"><span>Summe</span><b>${fmt(cum[ti])}${series[0].unit ? ` ${scEsc(series[0].unit)}` : ''}</b></div>`;
    rows = rows.map((r) => `<div class="tz"><span><i style="background:${scInk(r.s.color)}"></i>${scEsc(r.s.name)}</span><b>${fmt(r.v)}${r.s.unit ? ` ${scEsc(r.s.unit)}` : ''}</b></div>`).join('');
    const pos = x > W / 2 ? `right:${W - x + 8}px` : `left:${x + 8}px`;
    tipHtml = `<div class="tip" style="${pos}"><div class="tt">${zeit}</div>${rows}${sum}</div>`;
  }
  const leg = legend ? `<div class="legende">${series.map((s, si) => {
    const last = vals[si].filter((v) => v !== null).pop();
    const txt = `<i style="background:${scInk(s.color)}"></i>${scEsc(s.name)}${values && last !== undefined ? `: <b>${fmt(last)}${s.unit ? ` ${scEsc(s.unit)}` : ''}</b>` : ''}`;
    return series.length > 1 && z ? `<button class="lg tap${weg(si) ? ' weg' : ''}" data-act="zl:${z}:${si}:${series.length}" aria-pressed="${!weg(si)}">${txt}</button>` : `<span class="lg">${txt}</span>`;
  }).join('')}</div>` : '';
  return `<div class="chwrap" data-ch="${scEsc(key)}" data-z="${z}" data-a="${start}" data-b="${end}" data-pl="${pl}" data-pr="${pr}" data-w="${W}" data-n="${n}"><svg class="ch" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}${areas}${lines}${tipLine}</svg>${tipHtml}</div>${leg}`;
}

// Tippen/Ziehen zeigt die Werte an dieser Stelle, zwei Finger bzw. Strg + Mausrad zoomen, der Slider verschiebt den Ausschnitt.
// c: { z(k) = Zeitraum der Gruppe, tips, draw() }
function scBindCharts(root, c) {
  const F = new Map(), tips = c.tips;
  let pz = null, drag = null, sl = null;
  const wrapOf = (e) => e.target.closest?.('.chwrap');
  // Anteil 0–1 innerhalb der Zeichenfläche
  const anteil = (w, x) => {
    const r = w.querySelector('svg').getBoundingClientRect(), W = +w.dataset.w, pl = +w.dataset.pl;
    return Math.max(0, Math.min(1, ((x - r.left) * W / (r.width || W) - pl) / (W - pl - w.dataset.pr)));
  };
  const zoom = (k, a, n) => {
    const z = c.z(k);
    scZoom(z, a, n);
    delete tips[k];
    z.ruhe = false; // feinere Werte erst laden, wenn der Ausschnitt steht
    clearTimeout(z.tm);
    z.tm = setTimeout(() => { z.ruhe = true; c.draw(); }, 250);
    c.draw();
  };
  const zeig = (w, x) => {
    const { z, ch } = w.dataset, a = +w.dataset.a, b = +w.dataset.b, n = +w.dataset.n;
    const i = Math.min(n - 1, Math.floor(anteil(w, x) * n)), t = a + (i + 0.5) * (b - a) / n;
    if (tips[z]?.ch === ch && tips[z].t === t) return;
    Object.keys(tips).forEach((k) => delete tips[k]);
    tips[z] = { ch, t };
    c.draw();
  };
  const weg = () => { if (Object.keys(tips).length) { Object.keys(tips).forEach((k) => delete tips[k]); c.draw(); } };
  const schieb = (k, a) => { const v = c.z(k).v; if (v) zoom(k, a, v[1] - v[0]); };
  root.addEventListener('pointerdown', (e) => {
    const s = e.target.closest?.('.zsl'), w = wrapOf(e);
    if (s && e.button === 0) {
      const z = c.z(s.dataset.z), V = scVoll(z), r = s.getBoundingClientRect(), t = s.firstElementChild.getBoundingClientRect(), n = z.v[1] - z.v[0];
      sl = { k: s.dataset.z, id: e.pointerId, x: e.clientX, a: z.v[0], f: (V[1] - V[0] - n) / Math.max(1, r.width - t.width), moved: false };
      // neben den Griff getippt: springt beim Loslassen dorthin, Scrollen verstellt so nichts
      if (e.clientX < t.left || e.clientX > t.right) sl.ziel = V[0] + (e.clientX - r.left - t.width / 2) * sl.f;
      try { s.setPointerCapture(e.pointerId); } catch (x) { /* ohne Fang weiter */ }
      return;
    }
    if (!w) { weg(); return; }
    if (e.pointerType === 'touch') {
      F.set(e.pointerId, e.clientX);
      if (F.size === 2) {
        const [x, y] = [...F.values()], [a, b] = scSicht(c.z(w.dataset.z));
        drag = null;
        pz = { w, k: w.dataset.z, n: b - a, d: Math.max(30, Math.abs(x - y)), t: a + anteil(w, (x + y) / 2) * (b - a) };
        return;
      }
    }
    drag = w;
    zeig(w, e.clientX);
  });
  root.addEventListener('pointermove', (e) => {
    if (sl && e.pointerId === sl.id) {
      const d = e.clientX - sl.x;
      if (Math.abs(d) > 4) sl.moved = true;
      if (sl.moved) schieb(sl.k, sl.a + d * sl.f);
      return;
    }
    if (F.has(e.pointerId)) F.set(e.pointerId, e.clientX);
    if (pz) {
      if (F.size < 2) return;
      const [x, y] = [...F.values()], V = scVoll(c.z(pz.k));
      const n = Math.max(Math.min(SC_MIN, V[1] - V[0]), Math.min(V[1] - V[0], pz.n * pz.d / Math.max(30, Math.abs(x - y))));
      zoom(pz.k, pz.t - anteil(pz.w, (x + y) / 2) * n, n);
      return;
    }
    const w = drag || (e.pointerType === 'mouse' && wrapOf(e));
    if (w && w.isConnected) zeig(w, e.clientX);
  });
  const up = (e) => {
    F.delete(e.pointerId);
    if (sl && e.pointerId === sl.id) { if (e.type === 'pointerup' && !sl.moved && sl.ziel !== undefined) schieb(sl.k, sl.ziel); sl = null; }
    if (!F.size) pz = null; // der übrige Finger liest nach dem Zoomen nichts ab
    drag = null;
  };
  root.addEventListener('pointerup', up);
  root.addEventListener('pointercancel', up);
  root.addEventListener('wheel', (e) => {
    const w = e.ctrlKey && wrapOf(e);
    if (!w) return;
    e.preventDefault();
    const k = w.dataset.z, [a, b] = scSicht(c.z(k)), V = scVoll(c.z(k)), p = anteil(w, e.clientX);
    const n = Math.max(Math.min(SC_MIN, V[1] - V[0]), Math.min(V[1] - V[0], (b - a) * Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.006)));
    zoom(k, a + p * (b - a) - p * n, n);
  }, { passive: false });
  root.addEventListener('keydown', (e) => {
    const s = e.target.closest?.('.zsl'), v = s && c.z(s.dataset.z).v;
    if (!v || !/^Arrow(Left|Right)$/.test(e.key)) return;
    e.preventDefault();
    schieb(s.dataset.z, v[0] + (e.key === 'ArrowLeft' ? -1 : 1) * (v[1] - v[0]) / 4);
  });
}

// Bereichsweises Aktualisieren ohne Neuaufbau, damit nichts flackert oder springt
function scPatch(el, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  scMorph(el, t.content);
}
function scMorph(a, b) {
  const an = [...a.childNodes], bn = [...b.childNodes];
  bn.forEach((y, i) => {
    const x = an[i];
    if (!x) { a.appendChild(y); return; }
    if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) { a.replaceChild(y, x); return; }
    if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
    for (const at of [...x.attributes]) if (!y.hasAttribute(at.name)) x.removeAttribute(at.name);
    for (const at of [...y.attributes]) if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value);
    // Eingaben: Zustand als Eigenschaft übernehmen (Attribute allein ändern ein benutztes Feld nicht), Feld mit Fokus nicht überschreiben
    if (x.nodeName === 'INPUT') {
      if (x.type === 'checkbox') x.checked = y.hasAttribute('checked');
      else if (x.getRootNode().activeElement !== x && x.value !== (y.getAttribute('value') ?? '')) x.value = y.getAttribute('value') ?? '';
    }
    if (x.hasAttribute('data-keep')) return; // Inhalt wird per Skript gefüllt (Sensorauswahl, Scrollrad)
    scMorph(x, y);
  });
  for (let i = an.length - 1; i >= bn.length; i--) an[i].remove();
}

// Ganze Tage (0:00 bis 23:59) und Verschieben eines Zeitraums um seine eigene Länge
const scFull = (from, to) => { const a = new Date(from), b = new Date(to); return a.getHours() + a.getMinutes() === 0 && b.getHours() === 23 && b.getMinutes() === 59; };
function scShift({ from, to }, dir) {
  if (!scFull(from, to)) { const l = to - from; return { from: from + dir * l, to: to + dir * l }; }
  const a = new Date(from), b = new Date(to), last = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate();
  // voller Monat springt um einen Monat, sonst um die Zahl der Tage
  if (a.getDate() === 1 && b.getDate() === last && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
    return { from: new Date(a.getFullYear(), a.getMonth() + dir, 1).getTime(), to: new Date(a.getFullYear(), a.getMonth() + dir + 1, 0, 23, 59).getTime() };
  }
  const n = Math.round((to - from) / 86400000) * dir;
  return { from: new Date(a.getFullYear(), a.getMonth(), a.getDate() + n).getTime(), to: new Date(b.getFullYear(), b.getMonth(), b.getDate() + n, 23, 59).getTime() };
}
// Scrollrad, endlos: die Werte stehen mehrfach hintereinander, in Ruhe springt es unsichtbar zurück in die Mitte
function scWheel(el, n, label, onChange) {
  const IH = 32, C = 9, mid = Math.floor(C / 2) * n;
  el.innerHTML = Array.from({ length: n * C }, (_, i) => `<button tabindex="-1" data-n="${i}">${label(i % n)}</button>`).join('');
  let cur = -1, tm;
  const mark = (i) => { el.querySelector('.sel')?.classList.remove('sel'); el.children[i]?.classList.add('sel'); };
  const go = (d) => el.scrollTo({ top: (Math.round(el.scrollTop / IH) + d) * IH, behavior: 'smooth' });
  el.addEventListener('scroll', () => {
    const i = Math.round(el.scrollTop / IH);
    mark(i);
    if (i % n !== cur) { cur = i % n; onChange(cur); }
    clearTimeout(tm);
    tm = setTimeout(() => { const j = mid + (Math.round(el.scrollTop / IH) % n); if (Math.abs(j - i) >= n) el.scrollTop = j * IH; }, 160);
  });
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) el.scrollTo({ top: Number(b.dataset.n) * IH, behavior: 'smooth' }); });
  el.addEventListener('keydown', (e) => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); go(d); } });
  return (v) => { cur = v; el.scrollTop = (mid + v) * IH; mark(mid + v); };
}

// ---------- Pop-up ----------
class ServerCardDialog extends HTMLElement {
  connectedCallback() {
    if (this._ready) return;
    this._ready = true;
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `<style>${SC_CSS}${SC_DLG_CSS}</style><div class="hg"></div><div class="box sc${this.card._dark() ? ' dark' : ''}" role="dialog" aria-modal="true">
      <div class="dk"><span class="dt"></span><button class="zu" title="Schließen" aria-label="Schließen"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="inhalt"></div></div>`;
    this.shadowRoot.querySelector('.dt').textContent = this.spec.title || '';
    this.shadowRoot.querySelector('.hg').addEventListener('click', () => this.close());
    this.shadowRoot.querySelector('.zu').addEventListener('click', () => this.close());
    this._esc = (e) => { if (e.key !== 'Escape') return; const f = this.shadowRoot.querySelector('.zf'); if (f) f.remove(); if (!f || this.spec.nur) this.close(); };
    window.addEventListener('keydown', this._esc);
    this.shadowRoot.querySelector('.inhalt').addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]');
      if (el) this.spec.act(el.dataset.act, this);
    });
    this.tips = {};
    if (this.spec.nur) this.classList.add('nur');
    if (this.spec.z) scBindCharts(this.shadowRoot, { z: () => this.spec.z, tips: this.tips, draw: () => this.update() });
    this._html = '';
    this.update();
  }

  // Freier Zeitraum wie in Home Assistant: Schnellauswahl, ein Kalender (Beginn und Ende antippen), Uhrzeiten nur bei Bedarf
  pick(cur, done) {
    this.shadowRoot.querySelector('.zf')?.remove();
    const el = document.createElement('div'), $ = (q) => el.querySelector(q), lang = 'de-DE';
    const two = (n) => String(n).padStart(2, '0'), D = (y, m, d) => new Date(y, m, d).getTime(), day = (t) => { const d = new Date(t); return D(d.getFullYear(), d.getMonth(), d.getDate()); };
    const now = new Date(), Y = now.getFullYear(), M = now.getMonth(), T = now.getDate(), wd = (now.getDay() + 6) % 7, today = D(Y, M, T);
    const quick = [['Heute', today, today], ['Gestern', D(Y, M, T - 1), D(Y, M, T - 1)], ['Diese Woche', D(Y, M, T - wd), D(Y, M, T - wd + 6)], ['Letzte Woche', D(Y, M, T - wd - 7), D(Y, M, T - wd - 1)], ['Dieser Monat', D(Y, M, 1), D(Y, M + 1, 0)], ['Letzter Monat', D(Y, M - 1, 1), D(Y, M, 0)]];
    let a = cur ? day(cur.from) : today, b = cur ? day(cur.to) : today, half = false, side = '';
    const t = { from: cur ? [new Date(cur.from).getHours(), new Date(cur.from).getMinutes()] : [0, 0], to: cur ? [new Date(cur.to).getHours(), new Date(cur.to).getMinutes()] : [23, 59] };
    let m = new Date(new Date(b > today ? today : b).getFullYear(), new Date(b > today ? today : b).getMonth(), 1);
    const weg = () => { el.remove(); if (this.spec.nur) this.close(); };
    el.className = 'zf';
    el.innerHTML = `<div class="zh"></div><div class="zb" role="dialog" aria-label="Zeitraum wählen"><div class="zq">${quick.map(([n], i) => `<button data-q="${i}">${n}</button>`).join('')}</div><div class="zk"></div><div class="zt"></div>
      <div class="za"><button data-x>Abbrechen</button><button class="zo">Auswählen</button></div>
      <div class="zr" hidden><div class="zw"><div class="wh" data-w="h" tabindex="0" aria-label="Stunde"></div><b>:</b><div class="wh" data-w="m" tabindex="0" aria-label="Minute"></div></div><button data-ok>Fertig</button></div></div>`;
    const at = (d, [h, min]) => { const x = new Date(d); return new Date(x.getFullYear(), x.getMonth(), x.getDate(), h, min).getTime(); };
    const ok = () => at(a, t.from) < at(b, t.to) && at(a, t.from) < Date.now();
    const draw = () => {
      const pad = (m.getDay() + 6) % 7;
      let k = `<div class="zn"><button data-mv="-1" aria-label="Monat zurück">‹</button><span>${m.toLocaleDateString(lang, { month: 'long', year: 'numeric' })}</span><button data-mv="1" aria-label="Monat vor"${D(m.getFullYear(), m.getMonth() + 1, 1) > today ? ' disabled' : ''}>›</button></div><div class="zg">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((x) => `<i>${x}</i>`).join('')}`;
      for (let i = 0; i < 42; i++) {
        const d = D(m.getFullYear(), m.getMonth(), 1 - pad + i), c = [];
        if (new Date(d).getMonth() !== m.getMonth()) c.push('aus');
        if (d >= a && d <= b) c.push('in'); if (d === a) c.push('von'); if (d === b) c.push('bis'); if (d === today) c.push('heute');
        k += `<button data-d="${d}" class="${c.join(' ')}"${d > today ? ' disabled' : ''}><span>${new Date(d).getDate()}</span></button>`;
      }
      scPatch($('.zk'), `${k}</div>`);
      const f = (d) => new Date(d).toLocaleDateString(lang, { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit' });
      scPatch($('.zt'), [['from', 'Von', a], ['to', 'Bis', b]].map(([s, n, d]) => `<button data-side="${s}" class="${side === s ? 'an' : ''}"><small>${n} ${f(d)}</small><b>${two(t[s][0])}:${two(t[s][1])}</b></button>`).join(''));
      $('.zo').disabled = !ok();
    };
    const wheels = {};
    el.addEventListener('click', (e) => {
      const x = e.target.closest('button');
      if (e.target.classList.contains('zh') || x?.hasAttribute('data-x')) { weg(); return; }
      if (side && !e.target.closest('.zr') && !x?.dataset.side) { side = ''; $('.zr').hidden = true; draw(); }
      if (!x) return;
      if (x.dataset.q) { const [, f, l] = quick[Number(x.dataset.q)]; weg(); done(f, at(l, [23, 59])); }
      else if (x.dataset.mv) { m = new Date(m.getFullYear(), m.getMonth() + Number(x.dataset.mv), 1); draw(); }
      else if (x.dataset.d) {
        const d = Number(x.dataset.d);
        if (half) { if (d < a) { b = a; a = d; } else b = d; half = false; } else { a = b = d; half = true; }
        draw();
      } else if (x.dataset.side) {
        side = side === x.dataset.side ? '' : x.dataset.side;
        $('.zr').hidden = !side; draw();
        if (side) { wheels.h(t[side][0]); wheels.m(t[side][1]); }
      } else if (x.hasAttribute('data-ok')) { side = ''; $('.zr').hidden = true; draw(); }
      else if (x.classList.contains('zo') && ok()) { weg(); done(at(a, t.from), at(b, t.to)); }
    });
    this.shadowRoot.appendChild(el);
    wheels.h = scWheel($('[data-w=h]'), 24, two, (n) => { if (side) { t[side][0] = n; draw(); } });
    wheels.m = scWheel($('[data-w=m]'), 60, two, (n) => { if (side) { t[side][1] = n; draw(); } });
    draw();
  }

  width() { return this.shadowRoot?.querySelector('.inhalt')?.clientWidth || 320; }

  update() {
    if (!this._ready) return;
    scHell = !this.card._dark();
    const html = this.spec.render(this);
    if (html !== this._html) { this._html = html; scPatch(this.shadowRoot.querySelector('.inhalt'), html); }
  }

  close() {
    window.removeEventListener('keydown', this._esc);
    this.remove();
    if (this.onclose) this.onclose();
  }
}

const SC_CSS = `
  :host { display:block; }
  ha-card { padding:12px 14px; }
  .sc { --rest:#A9A9A9; --rot:#C62F2F; --gelb:#8A6200; --gruen:#4C8A4C; --link:#2F6FA8; --acc:#5B9BD5; --soft:var(--secondary-background-color, #EDEDED);
    display:flex; flex-direction:column; color:var(--primary-text-color); font-size:12px; font-variant-numeric:tabular-nums; }
  .sc.dark { --rest:#EDEDED; --rot:#FF5B5B; --gelb:#FFC20D; --gruen:#99CC99; --link:#9AC1E4; }
  .rot { color:var(--rot); } .gelb { color:var(--gelb); }
  .tap { cursor:pointer; -webkit-tap-highlight-color:transparent; user-select:none; -webkit-user-select:none; }
  .tri { flex:none; color:var(--secondary-text-color); }
  .dim { color:var(--secondary-text-color); } .r { text-align:right; } .c { text-align:center; } .nw { white-space:nowrap; }
  .ell { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; }
  .nm { display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; overflow-wrap:anywhere; min-width:0; line-height:1.2; }
  .klein { font-size:11px; margin:2px 0 4px; }
  .kopf { display:flex; align-items:center; gap:10px; box-sizing:border-box; min-height:52px; padding:5px 8px 5px 7px; border-radius:14px; background:var(--soft); }
  .kopf:focus-visible, .bk:focus-visible { outline:2px solid var(--acc); outline-offset:1px; }
  .ksym { display:flex; flex:none; width:42px; height:42px; align-items:center; justify-content:center; }
  .ksym .hsym { width:42px; height:42px; object-fit:contain; } .ksym .ln { display:flex; align-items:center; justify-content:center; color:var(--acc); } .ksym.off { opacity:.45; } .ksym.off .ln { color:var(--rot); opacity:1; }
  .kt { flex:1; min-width:0; } .kt:first-child { padding-left:5px; } .kn { display:flex; align-items:center; gap:5px; font-size:16px; font-weight:600; line-height:1.25; } .kn ha-icon { flex:none; --mdc-icon-size:18px !important; }
  .ks { font-size:12px; color:var(--secondary-text-color); }
  .kw { display:flex; gap:4px; align-items:center; flex:none; } .kopf .tri { margin-left:-4px; }
  .chip { background:none; border:1px solid var(--divider-color); border-radius:50%; width:34px; height:34px; padding:0; position:relative;
    display:flex; align-items:center; justify-content:center; color:var(--primary-text-color); cursor:pointer; }
  .chip::after { content:""; position:absolute; inset:-6px -2px; }
  .wz { display:grid; grid-template-columns:34px 1fr 134px; gap:8px; align-items:center; margin-top:8px; }
  .vals { padding-bottom:6px; }
  .bar { display:flex; height:8px; border-radius:4px; overflow:hidden; background:var(--divider-color); }
  .mb { position:relative; height:8px; border-radius:4px; overflow:hidden; background:var(--divider-color); }
  .mb > div { position:relative; height:8px; border-radius:4px; } .mb.offen { background:none; } .mb > i { position:absolute; inset:0 auto 0 0; border-radius:4px; opacity:.28; }
  .meld { font-size:11px; color:var(--secondary-text-color); margin-top:4px; padding:7px 0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .nz { display:grid; grid-template-columns:72px 1fr 92px; gap:8px; align-items:center; margin-top:6px; }
  .spark svg { width:100%; height:18px; display:block; }
  .bk { display:flex; align-items:center; gap:6px; min-height:40px; padding-right:8px; margin-top:4px; border-top:1px solid var(--divider-color); } .kopf + .bk { border-top:0; }
  .bt { flex:1; font-size:13px; font-weight:600; } .bi { font-size:12px; color:var(--secondary-text-color); } .bb { padding-bottom:6px; }
  .maxbar { position:relative; display:flex; height:12px; border-radius:3px; background:var(--divider-color); }
  .ueber { position:absolute; top:0; bottom:0; background:repeating-linear-gradient(45deg,rgba(255,91,91,.45) 0 4px,transparent 4px 8px); }
  .linie { position:absolute; top:-3px; bottom:-3px; width:2px; background:var(--primary-text-color); }
  .gz { display:grid; grid-template-columns:18px 10px minmax(0,1fr) var(--cw,30px) var(--rw,minmax(50px,26%)) 46px 26px; gap:6px; align-items:center; min-height:30px; } .gz.ohne { grid-template-columns:10px minmax(0,1fr) var(--cw,30px) var(--rw,minmax(50px,26%)) 46px 26px; }
  .gz.eng { --cw:24px; --rw:54px; } .gz .nm { hyphens:auto; -webkit-hyphens:auto; }
  .gid { white-space:nowrap; overflow-wrap:normal; font-size:11px; color:var(--secondary-text-color); opacity:.75; }
  .mz { display:flex; justify-content:space-between; gap:8px; margin:2px 0 5px; } .mz b { font-weight:600; } .mz > :last-child { text-align:right; } .maxbar { margin-bottom:10px; overflow:visible; }
  .ausz { display:flex; flex-wrap:wrap; align-items:center; gap:0 12px; margin-top:4px; } .ausz button { background:none; border:0; padding:0; min-height:32px; font:inherit; color:var(--secondary-text-color); }
  .gz.kopfz, .dz.kopfz { font-size:11px; color:var(--secondary-text-color); min-height:18px; }
  .farbe { width:10px; height:10px; border-radius:2px; }
  .dz { display:grid; grid-template-columns:1fr 1fr 34px 58px 58px; gap:6px; align-items:center; min-height:32px; }
  .sz { display:grid; grid-template-columns:100px 1fr 130px; gap:8px; align-items:center; min-height:32px; }
  .link { font-size:12px; color:var(--link); padding:9px 0; }
  .lade, .hinweis { font-size:12px; opacity:.6; padding:8px 0; text-align:center; }
  .chart { margin-top:8px; }
  svg.ch { display:block; overflow:visible; pointer-events:none; }
  svg.ch text { font-size:10px; fill:var(--secondary-text-color); } svg.ch .ad { font-weight:700; fill:var(--primary-text-color); }
  svg.ch .gl { stroke:var(--divider-color); stroke-dasharray:3 3; }
  .wdt { display:flex; justify-content:space-between; align-items:baseline; gap:8px; } .wdz { font-size:18px; font-weight:600; }
  .wdb { position:relative; height:10px; border-radius:5px; background:var(--divider-color); margin-top:6px; } .wdb > div { height:10px; border-radius:5px; } .wdb i { position:absolute; top:-3px; bottom:-3px; width:2px; margin-left:-1px; background:var(--primary-text-color); }
  .wdr { display:grid; grid-template-columns:20px 1fr auto; gap:8px; align-items:center; min-height:34px; } .wdr small { display:block; font-size:11px; } .wdn { width:18px; height:18px; border-radius:50%; background:var(--soft); display:inline-grid; place-items:center; font-size:11px; color:var(--primary-text-color); } .wdn.an { background:#FFC20D; color:#000; }
  .nvz { display:grid; grid-template-columns:1fr 44px 44px 44px; gap:8px; align-items:center; min-height:36px; } .nvz.kopfz { min-height:18px; font-size:11px; color:var(--secondary-text-color); } .nvz .klein { margin:0; }
  .sz.wf { grid-template-columns:minmax(100px,38%) 1fr 34px; min-height:36px; }
  .legende { display:flex; flex-wrap:wrap; gap:4px 12px; justify-content:center; font-size:11px; margin-top:4px; }
  .ct { font-size:11px; color:var(--secondary-text-color); margin:8px 0 2px; }
  .chwrap { position:relative; touch-action:pan-y; cursor:crosshair; }
  svg.ch .ref { stroke:var(--primary-text-color); stroke-width:1.5; stroke-dasharray:6 3; opacity:.7; }
  svg.ch .tl { stroke:var(--primary-text-color); stroke-width:1; opacity:.8; }
  .tip { position:absolute; top:2px; z-index:2; background:var(--ha-card-background, var(--card-background-color, #1c1c1c)); border:1px solid var(--divider-color);
    border-radius:8px; padding:4px 8px; font-size:11px; pointer-events:none; box-shadow:0 2px 8px rgba(0,0,0,.35); min-width:110px; }
  .tt { opacity:.7; margin-bottom:2px; }
  .tz { display:flex; justify-content:space-between; gap:10px; white-space:nowrap; }
  .tz i { display:inline-block; width:8px; height:8px; border-radius:2px; margin-right:4px; }
  .sumz { display:flex; align-items:center; justify-content:space-between; gap:8px; margin:4px 0; }
  .sumz > .klein { margin:0; }
  .pz { display:flex; gap:6px; margin:2px 0 4px; }
  .pc { flex:1; background:none; border:1px solid var(--divider-color); color:var(--primary-text-color); border-radius:16px; padding:4px; font:inherit; font-size:12px; min-height:30px; position:relative; white-space:nowrap; } .pc::after { content:""; position:absolute; inset:-5px 0; }
  .pc.an { border-color:var(--acc); background:var(--acc); color:#000; font-weight:500; }
  .zz { display:flex; align-items:center; gap:10px; height:32px; margin-top:2px; } .zm { flex:1; text-align:center; font-size:11px; color:var(--secondary-text-color); }
  .zx { flex:none; display:flex; align-items:center; width:182px; height:26px; box-sizing:border-box; padding:0 9px; border:0; border-radius:13px; background:var(--acc); color:#000; font:inherit; font-size:11px; position:relative; white-space:nowrap; } .zx::after { content:""; position:absolute; inset:-7px 0; } .zx span { flex:1; text-align:left; } .zx b { font-size:15px; font-weight:500; }
  .zsl { position:relative; flex:1; height:32px; cursor:grab; touch-action:pan-y; } .zsl::before { content:""; position:absolute; inset:13px 0; border-radius:3px; background:var(--divider-color); } .zsl i { position:absolute; top:10px; height:12px; border-radius:6px; background:var(--acc); pointer-events:none; } .zsl:focus-visible { outline:2px solid var(--acc); border-radius:6px; }
  .tb { flex:none; width:40px; height:32px; padding:0; border:0; background:none; color:inherit; font-size:22px; line-height:1; cursor:pointer; } .tb:disabled { opacity:.25; }
  .lg { background:none; border:0; padding:0; font:inherit; color:inherit; } button.lg { min-height:30px; padding:0 4px; } .lg.weg { opacity:.4; text-decoration:line-through; }
  .lg i { display:inline-block; width:9px; height:9px; border-radius:50%; margin-right:4px; vertical-align:-1px; }
`;

const SC_DLG_CSS = `
  :host { position:fixed; inset:0; z-index:9999; display:flex; align-items:center; justify-content:center; font-family:var(--paper-font-body1_-_font-family, Roboto, sans-serif); --acc:#5B9BD5; }
  :host(.nur) > .hg, :host(.nur) > .box { display:none; }
  .hg { position:absolute; inset:0; background:rgba(0,0,0,.5); }
  .box { position:relative; background:var(--card-background-color, #fff); color:var(--primary-text-color); border-radius:16px; width:min(94vw, 460px); max-height:88vh; overflow:auto; padding:12px 14px 14px; box-sizing:border-box; font-size:13px; }
  .dk { display:flex; align-items:center; gap:8px; margin-bottom:8px; } .dt { flex:1; font-size:16px; font-weight:500; }
  .zu { background:none; border:none; color:var(--primary-text-color); cursor:pointer; width:36px; height:36px; display:flex; align-items:center; justify-content:center; padding:0; }
  .cb { min-height:262px; } .cb.leer { display:flex; align-items:center; justify-content:center; opacity:.6; }
  .zf { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; } .zh { position:absolute; inset:0; background:rgba(0,0,0,.45); }
  .zb { position:relative; width:min(92vw, 350px); max-height:94vh; overflow:auto; box-sizing:border-box; padding:14px; border-radius:16px; background:var(--card-background-color, #fff); color:var(--primary-text-color); box-shadow:0 10px 30px #0008; font-size:14px; }
  .zb button { font:inherit; color:inherit; background:none; border:0; padding:0; cursor:pointer; } .zb button:disabled { opacity:.25; cursor:default; } [hidden] { display:none !important; }
  .zq { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; } .zq button { height:32px; border-radius:16px; border:1px solid var(--divider-color); font-size:12.5px; white-space:nowrap; }
  .zn { display:flex; align-items:center; margin-top:8px; } .zn span { flex:1; text-align:center; font-weight:600; } .zn button { width:44px; height:40px; font-size:24px; line-height:1; }
  .zg { display:grid; grid-template-columns:repeat(7,1fr); gap:2px 0; text-align:center; } .zg i { font-style:normal; font-size:11px; color:var(--secondary-text-color); } .zg button { height:36px; font-variant-numeric:tabular-nums; } .zg span { display:flex; align-items:center; justify-content:center; width:36px; height:36px; margin:0 auto; border-radius:50%; box-sizing:border-box; }
  .zg .aus { opacity:.4; } .zg .heute span { border:1px solid var(--secondary-text-color); }
  .zg .in { background:color-mix(in srgb,var(--acc) 25%,transparent); } .zg .von { border-radius:18px 0 0 18px; } .zg .bis { border-radius:0 18px 18px 0; } .zg .von.bis { border-radius:18px; background:none; } .zg .von span, .zg .bis span { background:var(--acc); color:#000; font-weight:600; border:0; }
  .zt { display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-top:10px; } .zt button { display:flex; align-items:center; justify-content:space-between; padding:7px 9px; border-radius:10px; background:var(--secondary-background-color, #EDEDED); font-variant-numeric:tabular-nums; } .zt small { font-size:11px; text-align:left; line-height:1.3; opacity:.8; } .zt b { font-size:15px; } .zt .an { box-shadow:inset 0 0 0 2px var(--acc); }
  .za { display:flex; justify-content:flex-end; gap:8px; margin-top:12px; } .za button { height:40px; padding:0 16px; border-radius:20px; } .za .zo { background:var(--acc); color:#000; font-weight:600; }
  .zr { position:absolute; left:50%; bottom:122px; transform:translateX(-50%); width:200px; padding:10px; border-radius:16px; background:var(--card-background-color, #fff); box-shadow:0 8px 26px #000a, 0 0 0 1px var(--divider-color); } .zr>button { width:100%; height:36px; margin-top:8px; border-radius:10px; background:var(--acc); color:#000; font-weight:600; }
  .zw { position:relative; display:flex; justify-content:center; align-items:center; gap:8px; } .zw::before { content:""; position:absolute; inset:32px 8px; border-radius:10px; background:var(--acc); opacity:.25; pointer-events:none; }
  .wh { width:64px; height:96px; overflow-y:auto; overscroll-behavior:contain; scroll-snap-type:y mandatory; scrollbar-width:none; outline-offset:-2px; } .wh::-webkit-scrollbar { display:none; } .wh::before, .wh::after { content:""; display:block; height:32px; }
  .zb .wh button { display:block; width:100%; height:32px; scroll-snap-align:center; font-size:16px; opacity:.5; font-variant-numeric:tabular-nums; } .zb .wh .sel { opacity:1; font-size:19px; font-weight:700; }
  .mi { width:100%; margin-top:8px; background:none; border:1px solid var(--divider-color); color:var(--primary-text-color); border-radius:8px; padding:8px; font-size:13px; cursor:pointer; }
  .ez { display:flex; justify-content:space-between; align-items:center; min-height:38px; border-bottom:1px solid var(--divider-color); }
  .knopfe { display:grid; gap:8px; margin-top:16px; }
  .knopf { background:none; border:1px solid var(--divider-color); border-radius:12px; padding:10px 4px; color:var(--primary-text-color);
    display:flex; flex-direction:column; align-items:center; gap:4px; cursor:pointer; font-size:12px; font-family:inherit; }
  .knopf.aktiv { background:${SC_COL.blue}; border-color:${SC_COL.blue}; color:#000; }
  .knopf.frage { border-color:var(--rot); color:var(--rot); font-weight:600; }
  .log { max-height:60vh; overflow:auto; }
  .lz { display:grid; grid-template-columns:96px 1fr; gap:8px; padding:6px 0; border-bottom:1px solid var(--divider-color); }
`;

// ---------- Editor (Aufbau wie bei Shutter Card und Room Climate Card: Reiter, Gruppen, Auswahlknöpfe, Schalter) ----------
const scE = (domain) => ({ entity: domain ? { domain } : {} });
const SC_COLORS = [['#5B9BD5', 'Blau'], ['#9AC1E4', 'Hellblau'], ['#CCFFFF', 'Eisblau'], ['#7CE0DE', 'Türkis'], ['#99CCCC', 'Petrol'], ['#C6E0B4', 'Hellgrün'], ['#BCDFCE', 'Mint'], ['#CCCC99', 'Oliv'], ['#FFE8A2', 'Hellgelb'],
  ['#FFC20D', 'Gelb'], ['#FFEFCC', 'Creme'], ['#FFCC99', 'Apricot'], ['#F8CBAD', 'Lachs'], ['#EF8D4B', 'Orange'], ['#FF9999', 'Hellrot'], ['#FFCCFF', 'Rosa'], ['#CCCCFF', 'Flieder'], ['#D9DEF2', 'Graublau']];
const scHex = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v.toUpperCase() : '');
// Pastellton zum Farbton
const scHue = (h) => { const f = (n) => { const k = (n + h / 30) % 12, l = 0.78, a = 0.75 * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return `#${f(0)}${f(8)}${f(4)}`.toUpperCase(); };

// Entitätsfelder je Stelle, Auswahl mit der Suche von Home Assistant
const SC_FORMS = {
  status: { path: ['host'], f: [['status_entity', 'Status', scE()], ['uptime_entity', 'Laufzeit oder letzter Start', scE('sensor')], ['temperature_entity', 'Temperatur', scE('sensor')], ['update_entity', 'Update', scE('update')], ['backup_entity', 'Letztes Backup (Zeitstempel)', scE('sensor')], ['backup_problem_entity', 'Backup-Problem (Binärsensor)', scE('binary_sensor')]] },
  werte: { path: ['host'], f: [['cpu_entity', 'CPU-Auslastung (%)', scE('sensor')], ['ram_used_entity', 'RAM belegt', scE('sensor')], ['ram_free_entity', 'RAM frei (falls kein „belegt“)', scE('sensor')], ['ram_total_entity', 'RAM gesamt', scE('sensor')], ['ram_percent_entity', 'RAM-Auslastung (%) für den Verlauf', scE('sensor')]] },
  message: { path: ['message'], f: [['entity', 'Entität', scE()]] },
  controls: { path: ['controls'], f: [['fan_entity', 'Lüftermodus (Auswahl)', scE(['select', 'input_select'])], ['restart_entity', 'Neustart', scE(['button', 'script'])], ['shutdown_entity', 'Ausschalten', scE(['button', 'script', 'switch'])]] },
  helpers: { path: ['helpers'], f: [['card', 'Ganze Karte'], ['history', 'Verlauf CPU/RAM'], ['network', 'Netzwerk'], ['guests', 'Gäste'], ['drives', 'Laufwerke'], ['storage', 'Speicher'], ['watcher', 'RAM-Wächter'], ['wifi', 'WLAN'], ['devices', 'Netzwerkgeräte']].map(([n, t]) => [n, t, scE('input_boolean')]) },
  watcher: { path: ['watcher'], f: [['entity', 'Sensor des RAM-Wächters', scE('sensor')]] },
};
const SC_LISTS = {
  guests: { title: 'Gäste', one: 'Gast', neu: 'Neuer Gast', color: true, f: [] },
  network: { title: 'Netzwerk', one: 'Linie', neu: 'Neue Linie', color: true, f: [['entity', 'Entität', scE('sensor')]] },
  drives: { title: 'Laufwerke', one: 'Laufwerk', neu: 'Neues Laufwerk', f: [['status_entity', 'Status', scE('sensor')], ['temperature_entity', 'Temperatur', scE('sensor')], ['sectors_entity', 'Fehlerhafte Sektoren', scE()], ['life_entity', 'Restlebensdauer', scE()]] },
  wifi: { title: 'WLAN', one: 'WLAN', neu: 'Neues WLAN', color: true, f: [['clients_entity', 'Verbundene Geräte (Anzahl)', scE('sensor')]] },
  devices: { title: 'Netzwerkgeräte', one: 'Gerät', neu: 'Neues Gerät', f: [['status_entity', 'Zustand', scE()], ['cpu_entity', 'CPU-Auslastung (%)', scE('sensor')], ['ram_entity', 'Speicherauslastung (%)', scE('sensor')], ['uptime_entity', 'Laufzeit oder letzter Start', scE('sensor')], ['update_entity', 'Update', scE('update')]] },
  storage: { title: 'Speicher', one: 'Speicher', neu: 'Neuer Speicher', f: [['entity', 'Belegung in Prozent', scE('sensor')], ['used_entity', 'Belegt', scE('sensor')], ['total_entity', 'Gesamt', scE('sensor')]] },
};
const SC_SUFFIX = { status: 'Status', cpu: 'CPU', ram_percent: 'RAM %', ram_max: 'RAM max.', uptime: 'Laufzeit', start: 'Starten', stop: 'Stoppen', shutdown: 'Herunterfahren', restart: 'Neustart' };
const SC_LIMITS = [
  ['RAM', [['ram_free_warn', 'frei: gelb unter GB', 0.5], ['ram_free_crit', 'frei: rot unter GB', 0.5]]],
  ['CPU', [['cpu_warn', 'gelb ab %'], ['cpu_crit', 'rot ab %']]],
  ['Speicher', [['storage_warn', 'gelb ab %'], ['storage_crit', 'rot ab %']]],
  ['Gäste', [['guest_cpu_warn', 'CPU: rot ab %'], ['guest_ram_warn', 'RAM: gelb ab %'], ['guest_ram_crit', 'RAM: rot ab %']]],
  ['Backup und Laufwerke', [['backup_max_age', 'Backup: rot nach h'], ['drive_temp_warn', 'Laufwerk: rot ab °C']]],
];

class ServerCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    scCalm(this, this.shadowRoot);
    this._config = {}; this._tab = 'lists'; this._open = {}; this._fold = ''; this._symTab = '';
    this._grp = new Set(['karte', 'verlauf', 'limits']); this._infos = new Set();
  }

  setConfig(config) {
    const j = JSON.stringify(config || {});
    if (j === this._last) return; // eigenes Echo nicht neu zeichnen, sonst verliert ein Eingabefeld den Fokus
    this._config = JSON.parse(j);
    if (!this._seen) { this._seen = true; if (!Object.keys(SC_LISTS).some((k) => this._items(k).length)) this._tab = 'base'; }
    this._render();
  }

  set hass(h) {
    const first = !this._hass;
    this._hass = h;
    this.shadowRoot.querySelectorAll('ha-form').forEach((f) => { f.hass = h; });
    if (first) { this._loadHa(); this._loadLines(); this._render(); }
  }

  async _loadHa() {
    if (customElements.get('ha-form') && customElements.get('ha-entity-picker')) return;
    try {
      const helpers = await window.loadCardHelpers();
      const card = await helpers.createCardElement({ type: 'entities', entities: [] });
      await card.constructor.getConfigElement();
      this._render();
    } catch (e) { /* ignorieren */ }
  }
  // Namen der Liniensymbole (shi:) aus den Smart-Home-Icons
  async _loadLines() {
    try {
      const l = await window.customIcons?.shi?.getIconList?.();
      if (Array.isArray(l) && l.length) { this._lines = l.map((x) => x.name).sort(); if (this._fold === 'sym') this._render(); }
    } catch (e) { /* ohne Liste die Namen der Bilder nehmen */ }
  }

  get _c() { return scMerge(SC_DEFAULTS, this._config); }
  _items(k) { return Array.isArray(this._config[k]?.items) ? this._config[k].items : []; }

  // ---------- Bausteine ----------
  _chips(attr, current, options, wrap) {
    return `<div class="chips${wrap ? ' wrap' : ''}">${options.map(([v, t]) => `<button ${attr} data-v="${scEsc(v)}" class="${String(current) === String(v) ? 'sel' : ''}" aria-pressed="${String(current) === String(v)}">${t}</button>`).join('')}</div>`;
  }
  _switch(attr, on, label) { return `<label class="sw"><span>${label}</span><input type="checkbox" ${attr} ${on ? 'checked' : ''}><b></b></label>`; }
  _num(path, label, step = 1, ph = '') {
    const v = scGet(this._c, path.split('.'));
    return `<label class="num"><span>${label}</span><input type="number" inputmode="decimal" step="${step}" min="0" data-num="${path}" value="${v === 0 && ph ? '' : v ?? ''}" placeholder="${ph}"></label>`;
  }
  // Textfeld mit X zum Leeren; der Standardwert steht als Platzhalter
  _text(attr, value, ph = '') {
    return `<div class="tf"><input type="text" ${attr} value="${scEsc(value ?? '')}" placeholder="${scEsc(ph || ' ')}"><button class="clr" data-clr aria-label="Leeren">&times;</button></div>`;
  }
  _path(path, ph) { const p = path.split('.'); return this._text(`data-text="${path}"`, scGet(this._config, p), ph ?? scGet(SC_DEFAULTS, p)); }
  _info(key) { return `<button class="info" data-info="${key}" aria-label="Erklärung" aria-expanded="${this._infos.has(key)}">i</button>`; }
  _help(key, html) { return this._infos.has(key) ? `<p class="help">${html}</p>` : ''; }
  _group(key, title, summary, body) {
    const open = this._grp.has(key);
    return `<div class="card grp"><button class="gh" data-grp="${key}" aria-expanded="${open}"><span><strong>${title}</strong><small>${scEsc(summary)}</small></span>${scTri(open)}</button>${open ? `<div class="gb">${body()}</div>` : ''}</div>`;
  }
  _foldBox(key, label, inner, right = '') {
    const open = this._fold === key;
    return `<button class="fold" data-fold="${key}" aria-expanded="${open}"><span>${label}</span>${right}${scTri(open)}</button>${open ? `<div class="foldin">${inner()}</div>` : ''}`;
  }
  _form(key) { return `<div class="haf" data-form="${key}" data-keep></div>`; }
  _count(path, keys) { const o = scGet(this._config, path) || {}; const n = keys.filter((k) => o[k]).length; return n ? `${n} von ${keys.length} eingestellt` : 'nicht eingestellt'; }

  // ---------- Symbol ----------
  _names(style) {
    if (!window.shiBilder) return [];
    if (style === 'linie') return this._lines || [...new Set([...window.shiBilder('3d-frei'), ...window.shiBilder('icon-frei')])].sort();
    return window.shiBilder(style);
  }
  _symImg(name, st) {
    if (st === 'linie') return `<ha-icon icon="shi:${scEsc(name)}" style="--mdc-icon-size:26px"></ha-icon>`;
    const u = window.shiBild ? (window.shiBild(name, st) || window.shiBild(name, '3d-frei')) : '';
    return u ? `<img src="${u}" alt="">` : '';
  }
  _picker() {
    const icon = String(this._config.icon || ''), card = scStyle(this._c.icon_style), tab = this._symTab || card;
    return `<div class="stabs">${SC_STYLES.map(([v, t]) => `<button data-symtab="${v}" class="${tab === v ? 'sel' : ''}">${t}</button>`).join('')}</div>
      <div class="syms"><button data-pick="" data-st="${tab}" class="auto${icon || tab !== card ? '' : ' sel'}">Standard</button>${this._names(tab).map((n) => `<button data-pick="shi:${n}" data-st="${tab}" class="${icon === `shi:${n}` && tab === card ? 'sel' : ''}" title="${n}">${this._symImg(n, tab)}</button>`).join('')}</div>
      ${window.shiBild ? '' : '<p>Für die Bildsymbole die Smart-Home-Icons (ab 1.6.0) über den Marketplace installieren.</p>'}
      <em>Oder Symbol aus Home Assistant, z. B. mdi:server</em>${this._text('data-pick-text', icon.startsWith('shi:') ? '' : icon, 'mdi:…')}`;
  }

  // ---------- Farbe eines Eintrags ----------
  _color(k, i, x) {
    const col = scHex(x.color), key = `col-${k}-${i}`;
    const name = col ? (SC_COLORS.find(([h]) => h === col)?.[1] || 'eigene') : 'automatisch';
    const a = `data-k="${k}" data-i="${i}"`;
    return this._foldBox(key, `Farbe: ${name}`, () => `<div class="swatches">${SC_COLORS.map(([h, n]) => `<button data-color="${h}" ${a} style="background:${h}" class="${col === h ? 'on' : ''}" title="${n}" aria-label="${n}"></button>`).join('')}</div>
      <button class="add" data-color="" ${a}>Automatisch</button>
      <em>Frei wählen</em><div class="range"><input class="hue" type="range" min="0" max="100" value="12" data-hue ${a} aria-label="Farbton"></div>
      <div class="hex"><s style="background:${col || '#8884'}"></s><input type="text" data-hex ${a} value="${col}" maxlength="7" placeholder="#RRGGBB" aria-label="Farbcode"></div>`,
    `<s style="background:${col || (k === 'guests' ? SC_PALETTE[i % SC_PALETTE.length] : [SC_COL.blue, SC_COL.ram, '#FFCCFF', SC_COL.grey][i % 4])}"></s>`);
  }

  // ---------- Listen ----------
  _itemTitle(k, x) { return scPlain(x.name || x.key || x.entity || x.status_entity || x.temperature_entity || x.used_entity || x.clients_entity || SC_LISTS[k].neu); }
  _undoBar(k) {
    const u = this._undo;
    return u && u.k === k ? `<div class="undo"><span>${scEsc(u.label)} entfernt</span><button data-undo>Rückgängig</button></div>` : '';
  }
  _list(k) {
    const L = SC_LISTS[k];
    const rows = this._items(k).map((x, i) => {
      const open = this._open[k] === i, a = `data-k="${k}" data-i="${i}"`;
      const sub = k === 'guests' ? (x.key ? `sensor.${x.key}…` : 'Kennung fehlt') : (x.entity || x.temperature_entity || x.status_entity || x.used_entity || x.clients_entity || 'Entität fehlt');
      const body = open ? `<div class="body">
        ${k === 'guests' ? `<em>Kennung (Teil der Entitäts-ID) ${this._info(`key${i}`)}</em>${this._help(`key${i}`, 'Die Entitäten ergeben sich aus Kennung und Endung, z. B. sensor.&lt;Kennung&gt;_status. Die Endungen lassen sich unten ändern.')}${this._text(`data-item="key" ${a}`, x.key)}
        <em>Nummer (z. B. VM-ID)</em>${this._text(`data-item="id" ${a}`, x.id)}` : ''}
        <em>Name</em>${this._text(`data-item="name" ${a}`, x.name, k === 'guests' ? x.key : '')}
        <em>Kurzname in der Karte ${this._info(`short${k}${i}`)}</em>${this._help(`short${k}${i}`, 'Steht nur in der Zeile der Karte, Pop-ups und Diagramme zeigen den Namen. Ein senkrechter Strich | setzt den Zeilenumbruch selbst: Medien|server ergibt Medien- und server, Kleiner|Speicher zwei Zeilen ohne Bindestrich.')}${this._text(`data-item="short" ${a}`, x.short, scPlain(this._itemTitle(k, x)))}
        ${k === 'network' ? `<em>Kürzel in der Kurzinfo (z. B. ↓)</em>${this._text(`data-item="symbol" ${a}`, x.symbol, this._items(k).length === 2 ? ['↓', '↑'][i] : x.name)}` : ''}
        ${k === 'guests' ? `<em>Art</em>${this._chips(`data-itemv="kind" ${a}`, x.kind || '', [['', 'Automatisch'], ['vm', 'VM'], ['ct', 'Container']])}${this._stageChips(a, x)}` : ''}
        ${L.f.length ? this._form(`${k}:${i}`) : ''}${L.color ? this._color(k, i, x) : ''}
        <div class="acts"><button data-del ${a} class="del">${L.one} entfernen</button></div></div>` : '';
      return `<div class="card${open ? ' open' : ''}" data-row="${i}" data-k="${k}"><div class="line"><button class="grip" aria-label="Verschieben">&#8801;</button>
        <button class="main" data-openrow="${k}" data-i="${i}" aria-expanded="${open}"><span>${scEsc(`${x.id ? `${x.id} ` : ''}${this._itemTitle(k, x)}`)}<small>${scEsc(sub)}</small></span>${scTri(open)}</button></div>${body}</div>`;
    }).join('');
    return `${this._undoBar(k)}<div class="list">${rows || `<p>Noch nichts eingetragen, der Bereich ${L.title} erscheint dann nicht.</p>`}</div>
      ${k === 'guests' ? `<button class="add" data-find>Gäste automatisch suchen</button>${this._msg ? `<p class="msg">${scEsc(this._msg)}</p>` : ''}` : ''}<button class="add" data-new="${k}">${L.one} hinzufügen</button>`;
  }
  // Zuordnung zur Stufe des RAM-Wächters, nötig wenn die Namen abweichen
  _stageChips(a, x) {
    const st = this._hass?.states?.[this._c.watcher.entity]?.attributes?.stufen;
    if (!Array.isArray(st) || !st.length) return '';
    return `<em>Stufe beim RAM-Wächter</em>${this._chips(`data-itemv="stage" ${a}`, x.stage || '', [['', 'Automatisch'], ...st.map((s, i) => [s.name, `${i + 1} ${scEsc(s.name)}`])], true)}`;
  }
  _tabLists() {
    const c = this._c, n = (k) => { const l = this._items(k).length; return l ? `${l} ${l === 1 ? 'Eintrag' : 'Einträge'}` : 'nicht genutzt'; };
    return this._group('guests', 'Gäste', n('guests'), () => `${this._list('guests')}
        <div class="sect"></div>${this._num('guests.reserve', 'Reserve für den Host in GB (nur ohne Messwert)', 0.5)}
        <em>Fußzeile (z. B. Abschaltreihenfolge)</em>${this._path('guests.footer')}
        <em>Zustand „läuft“</em>${this._path('guests.running_state')}
        ${this._foldBox('suf', 'Endungen der Entitäten', () => `<div class="grid2">${Object.entries(SC_SUFFIX).map(([k, t]) => `<div><em>${t}</em>${this._path(`guests.suffixes.${k}`)}</div>`).join('')}</div>`)}`)
      + this._group('network', 'Netzwerk', n('network'), () => `${this._list('network')}
        <em>Einheit</em>${this._chips('data-cfg="network.unit"', c.network.unit, SC_RATE_UNITS.map((u) => [u, u]), true)}
        ${this._num('network.mini_hours', 'Minikurve in Stunden')}
        ${this._switch('data-bool="network.dual_axis"', c.network.dual_axis, 'Getrennte y-Achsen bei zwei Linien')}`)
      + this._group('watcher', 'RAM-Wächter', this._count(['watcher'], ['entity']), () => `${this._form('watcher')}<p>Zeigt, was ein Wächter bei knappem RAM pausiert hat. Welche Attribute der Sensor braucht, steht in der Anleitung auf GitHub.</p><em>Titel</em>${this._path('watcher.name')}`)
      + this._group('wifi', 'WLAN', n('wifi'), () => this._list('wifi'))
      + this._group('devices', 'Netzwerkgeräte', n('devices'), () => this._list('devices'))
      + this._group('drives', 'Laufwerke', n('drives'), () => `${this._list('drives')}
        <em>Zustände „in Ordnung“ ${this._info('okst')}</em>${this._help('okst', 'Mit Komma getrennt. Sektoren und Lebensdauer dürfen Binärsensoren (an = Problem) oder Zahlen sein.')}${this._path('drives.ok_states')}`)
      + this._group('storage', 'Speicher', n('storage'), () => `${this._list('storage')}<p>Prozent oder belegt und gesamt; mit belegt und gesamt stehen auch die Mengen in der Karte.</p>`);
  }

  // ---------- Übrige Reiter ----------
  _tabBase() {
    const c = this._c, keys = (k) => SC_FORMS[k].f.map(([n]) => n);
    return this._group('karte', 'Karte', `${{ nas: 'NAS', gateway: 'Netzwerk' }[c.kind] || 'Hypervisor'}, ${this._config.name || SC_KIND[c.kind]?.name || ''}`, () => `<em>Typ</em>${this._chips('data-cfg="kind"', c.kind, [['hypervisor', 'Hypervisor'], ['nas', 'NAS'], ['gateway', 'Netzwerk']])}
        <em>Titel</em>${this._path('name', SC_KIND[c.kind]?.name)}
        <em>Weboberfläche (langes Drücken auf die Kopfzeile)</em>${this._path('url', 'https://…')}`)
      + this._group('status', 'Kopfzeile', this._count(['host'], keys('status')), () => `${this._form('status')}<em>Zustand für „online“</em>${this._path('host.online_state', 'automatisch')}`)
      + this._group('werte', 'CPU und RAM', this._count(['host'], keys('werte')), () => `${this._form('werte')}<div class="grid2">${this._num('host.ram_total', 'RAM gesamt fest in GB', 0.5, 'aus Entität')}${this._num('host.ram_chart_max', 'Verlauf: Achse bis GB', 1, 'automatisch')}</div>`)
      + this._group('message', 'Meldungszeile', this._count(['message'], ['entity']), () => `${this._form('message')}<em>Position</em>${this._chips('data-cfg="message.position"', c.message.position, [['values', 'Unter CPU/RAM'], ['guests', 'Bei den Gästen']])}${this._num('message.hours', 'Zeitraum im Pop-up in Stunden')}`)
      + this._group('controls', 'Lüfter und Energie', this._count(['controls'], keys('controls')), () => this._form('controls'));
  }
  _tabLimits() {
    return SC_LIMITS.map(([t, l]) => `<div class="card pad"><strong>${t}</strong><div class="grid2">${l.map(([k, n, st]) => this._num(`thresholds.${k}`, n, st || 1)).join('')}</div></div>`).join('');
  }
  _tabView() {
    const c = this._c, st = scStyle(c.icon_style), icon = this._config.icon || SC_KIND[c.kind]?.icon || 'shi:server';
    return this._group('verlauf', 'Verlauf', `${scDe(c.history_hours)} h${c.show_history ? '' : ', CPU und RAM aus'}`, () => `<em>Zeitraum in der Karte</em>${this._chips('data-cfg="history_hours" data-n', c.history_hours, [[720, '1 Monat'], [168, '7 Tage'], [24, '1 Tag'], [1, '1 Std.']])}
        ${this._num('history_hours', 'oder frei in Stunden')}
        ${this._switch('data-bool="show_history"', c.show_history, 'Bereich Verlauf für CPU und RAM')}`)
      + this._group('symbol', 'Symbol', c.show_icons ? SC_STYLES.find(([v]) => v === st)[1] : 'aus', () => `${this._switch('data-bool="show_icons"', c.show_icons, 'Symbol in der Kopfzeile')}
        ${c.show_icons ? this._foldBox('sym', 'Symbol wählen', () => this._picker(), `<span class="mini">${scSymHtml(icon, st, 'pv-sym', 24)}</span>`) : ''}`)
      + this._group('klappen', 'Auf- und Zuklappen', c.state_storage === 'helper' ? 'in Helfern' : 'je Gerät', () => `<em>Zustand merken ${this._info('klapp')}</em>${this._help('klapp', '<b>Je Gerät:</b> jedes Gerät merkt sich seine eigene Ansicht.<br><b>In Helfern:</b> der Zustand steht in input_boolean-Helfern und gilt auf allen Geräten. Bereiche ohne Helfer merkt sich weiter das Gerät.')}
        ${this._chips('data-cfg="state_storage"', c.state_storage, [['browser', 'Je Gerät'], ['helper', 'In Helfern']])}${c.state_storage === 'helper' ? this._form('helpers') : ''}`);
  }

  _render() {
    if (!this._hass) return;
    const tabs = [['base', 'Allgemein'], ['lists', 'Bereiche'], ['limits', 'Warnungen'], ['view', 'Anzeige']];
    const body = { base: () => this._tabBase(), lists: () => this._tabLists(), limits: () => this._tabLimits(), view: () => this._tabView() }[this._tab]();
    // Abgleich statt Neuaufbau: Höhe, Scrollstand und Fokus bleiben, nichts springt
    if (!this._root) {
      this.shadowRoot.innerHTML = `<style>${SC_EDIT_CSS}</style><div class="root"></div>`;
      this._root = this.shadowRoot.querySelector('.root');
      this._bind();
    }
    scPatch(this._root, `<div class="tabs">${tabs.map(([k, t]) => `<button data-tab="${k}" class="${this._tab === k ? 'sel' : ''}">${t}</button>`).join('')}</div>
      <div class="inh">${body}</div><div class="foot"><a href="https://github.com/LinnFidelius/server-card/issues/new/choose" target="_blank" rel="noopener">Fehler melden oder Wunsch äußern</a><span>Server Card ${SC_VERSION}</span></div>`);
    this._forms();
  }

  // Entitätsfelder von Home Assistant; bleiben erhalten, solange dieselbe Stelle offen ist
  _forms() {
    this.shadowRoot.querySelectorAll('.haf').forEach((el) => {
      const key = el.dataset.form, [k, i] = key.split(':'), item = i !== undefined;
      const def = item ? SC_LISTS[k].f : SC_FORMS[k].f, path = item ? null : SC_FORMS[k].path;
      const src = (item ? this._items(k)[Number(i)] : scGet(this._config, path)) || {};
      const data = Object.fromEntries(def.map(([n]) => [n, src[n]]).filter(([, v]) => v));
      let f = el.firstElementChild;
      if (!f || f._key !== key) {
        el.innerHTML = '';
        f = document.createElement('ha-form');
        f._key = key;
        f.schema = def.map(([name, , selector]) => ({ name, selector }));
        f.computeLabel = (x) => def.find(([n]) => n === x.name)?.[1] || x.name;
        f.addEventListener('value-changed', (e) => {
          e.stopPropagation();
          const v = e.detail.value || {};
          f.data = Object.fromEntries(def.map(([n]) => [n, v[n]]).filter(([, y]) => y));
          if (item) this._item(k, Number(i), Object.fromEntries(def.map(([n]) => [n, v[n]])));
          else { def.forEach(([n]) => { this._config = scSet(this._config, [...path, n], v[n] || undefined); }); this._fire(); this._render(); }
        });
        el.appendChild(f);
      }
      f.hass = this._hass;
      if (JSON.stringify(f.data) !== JSON.stringify(data)) f.data = data;
    });
  }

  // ---------- Ändern ----------
  _set(path, v) { this._config = scSet(this._config, path.split('.'), v === '' ? undefined : v); this._fire(); this._render(); }
  _setItems(k, l) { this._config = scSet(this._config, [k, 'items'], l); this._fire(); this._render(); }
  _item(k, i, ch) {
    const l = [...this._items(k)], x = { ...(l[i] || {}), ...ch };
    Object.keys(x).forEach((n) => { if (x[n] === '' || x[n] === undefined || x[n] === null) delete x[n]; });
    l[i] = x; this._setItems(k, l);
  }

  // Ereignisse einmal am Editor anmelden (die Elemente bleiben beim Abgleich erhalten)
  _bind() {
    const hs = {};
    const q = (sel, ev, fn) => { (hs[ev] = hs[ev] || []).push([sel, fn]); };
    const flip = (s, k) => { if (s.has(k)) s.delete(k); else s.add(k); this._render(); };
    const at = (el) => [el.dataset.k, Number(el.dataset.i)];
    q('[data-tab]', 'click', (el) => { this._tab = el.dataset.tab; this._fold = ''; this._undo = null; this._msg = ''; this._render(); });
    q('[data-grp]', 'click', (el) => flip(this._grp, el.dataset.grp));
    q('[data-info]', 'click', (el) => flip(this._infos, el.dataset.info));
    q('[data-fold]', 'click', (el) => { this._fold = this._fold === el.dataset.fold ? '' : el.dataset.fold; this._render(); });
    q('[data-clr]', 'click', (el) => { const inp = el.previousElementSibling; if (inp.value) { inp.value = ''; inp.dispatchEvent(new Event('change', { bubbles: true })); } });
    q('[data-cfg]', 'click', (el) => this._set(el.dataset.cfg, el.hasAttribute('data-n') ? Number(el.dataset.v) : el.dataset.v));
    q('[data-text]', 'change', (el) => this._set(el.dataset.text, el.value.trim()));
    q('[data-bool]', 'change', (el) => this._set(el.dataset.bool, el.checked));
    q('[data-num]', 'change', (el) => { const v = parseFloat(String(el.value).replace(',', '.')); this._set(el.dataset.num, Number.isFinite(v) ? v : undefined); if (!Number.isFinite(v)) el.value = el.getAttribute('value'); });
    q('[data-openrow]', 'click', (el) => { const k = el.dataset.openrow, i = Number(el.dataset.i); this._open[k] = this._open[k] === i ? -1 : i; this._fold = ''; this._render(); });
    q('[data-item]', 'change', (el) => this._item(...at(el), { [el.dataset.item]: el.value.trim() }));
    q('[data-itemv]', 'click', (el) => this._item(...at(el), { [el.dataset.itemv]: el.dataset.v }));
    // Farben
    q('[data-color]', 'click', (el) => this._item(...at(el), { color: el.dataset.color }));
    q('[data-hue]', 'input', (el) => { const c = scHue(el.value * 3.6), b = el.closest('.foldin'); b.querySelector('.hex s').style.background = c; b.querySelector('[data-hex]').value = c; });
    q('[data-hue]', 'change', (el) => this._item(...at(el), { color: scHue(el.value * 3.6) }));
    q('[data-hex]', 'change', (el) => { const v = el.value.trim().replace(/^#?/, '#'); if (!el.value.trim() || scHex(v)) this._item(...at(el), { color: el.value.trim() ? scHex(v) : '' }); else el.value = el.getAttribute('value'); });
    // Symbol
    q('[data-symtab]', 'click', (el) => { this._symTab = el.dataset.symtab; this._render(); });
    q('[data-pick]', 'click', (el) => { this._config = { ...this._config, icon_style: el.dataset.st }; this._set('icon', el.dataset.pick); });
    q('[data-pick-text]', 'change', (el) => this._set('icon', el.value.trim()));
    // Listen
    q('[data-del]', 'click', (el) => {
      const [k, i] = at(el), l = [...this._items(k)], item = l.splice(i, 1)[0];
      this._undo = { k, i, item, label: this._itemTitle(k, item || {}) }; this._open[k] = -1; this._setItems(k, l);
    });
    q('[data-undo]', 'click', () => { const u = this._undo; if (!u) return; const l = [...this._items(u.k)]; l.splice(Math.min(u.i, l.length), 0, u.item); this._undo = null; this._setItems(u.k, l); });
    q('[data-new]', 'click', (el) => { const k = el.dataset.new, l = [...this._items(k), {}]; this._open[k] = l.length - 1; this._setItems(k, l); });
    q('[data-find]', 'click', () => this._findGuests());
    q('.grip', 'pointerdown', (el, e) => this._drag(el, e));
    Object.entries(hs).forEach(([ev, list]) => this.shadowRoot.addEventListener(ev, (e) => {
      const t = e.composedPath()[0];
      if (!t?.closest) return;
      list.forEach(([sel, fn]) => { const el = t.closest(sel); if (el && this._root?.contains(el)) fn(el, e); });
    }));
  }

  // Verschieben per Griff (wie bei Shutter Card)
  _drag(grip, ev) {
    ev.preventDefault();
    const row = grip.closest('[data-row]'), list = row.parentElement, k = row.dataset.k;
    grip.setPointerCapture?.(ev.pointerId);
    row.classList.add('drag');
    const move = (e) => {
      const before = [...list.children].find((el) => el !== row && e.clientY < el.getBoundingClientRect().top + el.offsetHeight / 2);
      if (before !== row.nextElementSibling) {
        const rest = [...list.children].filter((el) => el !== row);
        const at = before ? rest.indexOf(before) : rest.length;
        rest.slice(0, at).forEach((el) => list.insertBefore(el, row));
        rest.slice(at).reverse().forEach((el) => list.insertBefore(el, row.nextElementSibling));
      }
    };
    const end = () => {
      grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', end); grip.removeEventListener('pointercancel', end);
      const order = [...list.children].map((el) => Number(el.dataset.row)), old = this._items(k);
      row.classList.remove('drag');
      if (order.every((v, i) => v === i)) return;
      this._open[k] = -1; this._setItems(k, order.map((i) => old[i]));
    };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  }

  // Gäste anhand der Endungen in den Zuständen suchen
  _findGuests() {
    const suf = this._c.guests.suffixes, st = this._hass?.states || {}, list = [...this._items('guests')];
    const known = new Set(list.map((x) => x.key));
    const re = new RegExp(`^sensor\\.(.+)${suf.status.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
    const found = Object.keys(st).map((e) => e.match(re)?.[1]).filter((k) => k && !known.has(k)
      && st[`sensor.${k}${suf.cpu}`] && st[`sensor.${k}${suf.ram_max}`] && st[`sensor.${k}${suf.status}`]?.state !== 'online');
    this._msg = found.length ? `${found.length} ${found.length === 1 ? 'Gast' : 'Gäste'} übernommen.` : 'Keine weiteren Gäste gefunden.';
    if (!found.length) { this._render(); return; }
    found.sort().forEach((k) => list.push({ key: k, name: (st[`sensor.${k}${suf.status}`]?.attributes?.friendly_name || k).replace(/\s*Status$/i, '') }));
    this._setItems('guests', list);
  }

  _fire() {
    const out = scClean(this._config);
    this._last = JSON.stringify(out);
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: out }, bubbles: true, composed: true }));
  }
}

const SC_EDIT_CSS = `
:host{display:block;font-size:14px;color:var(--primary-text-color);--acc:#5B9BD5;--soft:rgba(128,128,128,.14)}
button{font:inherit;color:inherit;border:0;background:var(--soft);border-radius:12px;padding:8px 10px;cursor:pointer}
button.sel{background:var(--acc);color:#000;font-weight:600}
.tabs{display:grid;grid-template-columns:repeat(4,1fr);gap:3px;padding:3px;background:var(--soft);border-radius:16px;margin-bottom:10px}
.tabs button{background:none;padding:8px 2px;font-size:13px}.tabs button.sel{background:var(--acc)}
p{font-size:12px;color:var(--secondary-text-color);margin:8px 2px}
em{display:block;font-style:normal;font-size:12px;color:var(--secondary-text-color);margin:10px 0 4px}
.list{display:flex;flex-direction:column;gap:6px}
.card{background:var(--soft);border-radius:16px;overflow:hidden}.card.pad{padding:10px 12px;margin-bottom:8px}.card.drag{background:color-mix(in srgb,var(--acc) 35%,transparent);box-shadow:0 6px 16px #0006}
.grp{margin-bottom:8px}.gh{width:100%;display:flex;align-items:center;gap:10px;background:none;text-align:left;padding:12px;border-radius:0}.gh span{flex:1;min-width:0;display:flex;flex-direction:column}.gh strong{font-size:14px}.gb{padding:0 12px 12px}.gb>em:first-child{margin-top:0}
.info{width:22px;height:22px;min-width:0;padding:0;border-radius:50%;margin-left:6px;font:italic 700 13px serif;display:inline-flex;align-items:center;justify-content:center;vertical-align:middle}.help{background:var(--soft);border-radius:12px;padding:10px;line-height:1.6;color:var(--primary-text-color)}
.line{display:flex;align-items:stretch}.fo1{flex:1;padding:9px 10px 9px 0}.grip{background:none;font-size:22px;padding:0 8px;touch-action:none;cursor:grab;color:var(--secondary-text-color)}
.main{flex:1;min-width:0;display:flex;align-items:center;gap:10px;background:none;text-align:left;padding:6px 10px 6px 0}
.main>span:not(.mini):not(.tone){flex:1;min-width:0;display:flex;flex-direction:column}small{font-size:11px;color:var(--secondary-text-color);display:flex;align-items:center;gap:4px}
.star{color:#FFC20D;display:inline-flex}
.mini{width:32px;height:32px;flex:none;display:flex;align-items:center;justify-content:center;color:var(--acc)}.mini img{width:32px;height:32px;object-fit:contain}.mini .ln{display:flex}
.body{padding:0 12px 12px}
.chips{display:flex;gap:4px}.chips button{flex:1;padding:8px 2px;font-size:13px;min-width:0}.chips.wrap{flex-wrap:wrap}.chips.wrap button{flex:none;padding:8px 12px}.chips button:disabled{opacity:.4;cursor:default}.pick{margin-top:6px}
.sw{display:flex;align-items:center;gap:10px;padding:10px 0 2px;cursor:pointer}.sw span{flex:1}.sw input{position:absolute;opacity:0;width:0;height:0}
.sw b{width:38px;height:22px;border-radius:22px;background:#80808066;position:relative;flex:none}.sw b::after{content:"";position:absolute;left:3px;top:3px;width:16px;height:16px;border-radius:16px;background:#fff;transition:left .15s}
.sw input:checked+b{background:var(--acc)}.sw input:checked+b::after{left:19px}.sw input:focus-visible+b{outline:2px solid var(--acc);outline-offset:2px}
.sub{margin:-2px 0 4px 22px;padding-left:10px;border-left:2px solid var(--soft)}.sub .sw{padding-top:4px;font-size:13px}
input[type=text],input[type=number]{box-sizing:border-box;width:100%;font:inherit;color:var(--primary-text-color);background:var(--soft);border:1px solid var(--divider-color);border-radius:10px;padding:8px}
.tf{position:relative}.tf input{padding-right:36px}.clr{position:absolute;right:4px;top:50%;transform:translateY(-50%);width:28px;height:28px;padding:0;border-radius:50%;background:none;font-size:20px;line-height:1;color:var(--secondary-text-color)}.tf input:placeholder-shown+.clr{display:none}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:6px 10px}.num span{display:block;font-size:12px;color:var(--secondary-text-color);margin:6px 0 3px}
.fold{width:100%;display:flex;align-items:center;gap:10px;margin-top:10px;text-align:left}.fold>span:first-child{flex:1}.fold s{width:22px;height:22px;border-radius:7px;flex:none}.fold .mini{width:26px;height:26px}.fold .mini img{width:26px;height:26px}
.foldin{padding:4px 0 2px}
.stabs{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}.stabs button{flex:1 0 auto;padding:6px 8px;font-size:12px;border-radius:10px}
.syms{display:grid;grid-template-columns:repeat(auto-fill,minmax(44px,1fr));gap:4px;max-height:236px;overflow-y:auto;overscroll-behavior:contain;margin-top:6px;color:var(--acc)}.syms button{padding:4px;height:44px;display:flex;align-items:center;justify-content:center;min-width:0}.syms img{width:34px;height:34px;object-fit:contain}.syms .auto{font-size:11px}.syms button.sel{box-shadow:0 0 0 2px var(--primary-text-color)}
.add{width:100%;margin-top:8px}.acts{display:grid;grid-template-columns:1fr;gap:4px;margin-top:12px}.del{color:var(--error-color,#c33)}
.undo{display:flex;align-items:center;gap:10px;padding:8px 8px 8px 14px;margin-bottom:8px;border-radius:14px;background:var(--soft);font-size:13px}.undo span{flex:1}.undo button{background:var(--acc);color:#000;font-weight:600}
.msg{color:var(--primary-text-color)}
.foot{display:flex;justify-content:space-between;gap:8px;margin-top:14px;font-size:12px;color:var(--secondary-text-color)}.foot a{color:inherit}
.swatches{display:grid;grid-template-columns:repeat(9,1fr);gap:4px;margin-top:8px}.swatches button{height:28px;min-width:0;padding:0;border-radius:7px}.swatches button.on{box-shadow:0 0 0 3px var(--primary-text-color)}
.range{margin:4px 0}.range input{width:100%;margin:6px 0}.range input.hue{-webkit-appearance:none;appearance:none;height:18px;border-radius:9px;background:linear-gradient(90deg,#f88,#ff8,#8f8,#8ff,#88f,#f8f,#f88)}.hue::-webkit-slider-thumb{-webkit-appearance:none;width:10px;height:26px;border-radius:5px;background:#fff;box-shadow:0 1px 5px #000a}
.hex{display:flex;gap:8px;align-items:center;margin-top:8px}.hex s{width:36px;height:36px;border-radius:10px;flex:none}
.farbe{width:14px;height:14px;border-radius:4px;flex:none}.gb .card{background:var(--soft)}.haf{margin-top:8px}.sect{margin-top:10px}
`;

// Nur Werte speichern, die von den Standardwerten abweichen
function scClean(cfg) {
  const strip = (val, def) => {
    if (scIsObj(val)) {
      const o = {};
      for (const [k, v] of Object.entries(val)) {
        const s = strip(v, scIsObj(def) ? def[k] : undefined);
        if (s !== undefined) o[k] = s;
      }
      return Object.keys(o).length ? o : undefined;
    }
    if (Array.isArray(val)) {
      if (!val.length) return undefined;
      return val.map((x) => (scIsObj(x) ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== '' && v !== undefined && v !== null && v !== 'auto' && v !== false)) : x));
    }
    if (val === undefined || val === '' || val === null) return undefined;
    if (def !== undefined && JSON.stringify(val) === JSON.stringify(def)) return undefined;
    return val;
  };
  const out = { type: cfg.type || 'custom:server-card' };
  for (const [k, v] of Object.entries(cfg)) {
    if (k === 'type') continue;
    if (k === 'kind') { out.kind = v || 'hypervisor'; continue; }
    const s = strip(v, SC_DEFAULTS[k]);
    if (s !== undefined) out[k] = s;
  }
  return out;
}

if (!customElements.get('server-card')) customElements.define('server-card', ServerCard);
if (!customElements.get('server-card-editor')) customElements.define('server-card-editor', ServerCardEditor);
if (!customElements.get('server-card-dialog')) customElements.define('server-card-dialog', ServerCardDialog);
window.customCards = window.customCards || [];
if (!window.customCards.find((c) => c.type === 'server-card')) {
  window.customCards.push({ type: 'server-card', name: 'Server', description: 'Kompakte Übersicht für Hypervisor (z. B. Proxmox), NAS und Netzwerk', preview: false });
}
console.info(`%c SERVER-CARD %c ${SC_VERSION} `, 'background:#5B9BD5;color:#000;font-weight:bold', 'background:#C6E0B4;color:#000');
