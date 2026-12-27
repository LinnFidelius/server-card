/*
 * Server Card – kompakte Home-Assistant-Karte für Hypervisor (z. B. Proxmox) und NAS
 * Erstellt mit Claude (Anthropic). MIT-Lizenz.
 */
const SC_VERSION = '1.2.4';

// Farben: Pastelltöne für Gäste/Linien, kräftige Töne für Zustände
const SC_PALETTE = ['#5B9BD5', '#C6E0B4', '#FFCCFF', '#FFE8A2', '#9AC1E4', '#CCCCFF', '#99CCCC', '#CCCC99',
  '#CCFFFF', '#FFCC99', '#F8CBAD', '#FFC20D', '#BCDFCE', '#D9DEF2', '#FFEFCC', '#FF9999', '#7CE0DE', '#EF8D4B'];
const SC_COL = { blue: '#5B9BD5', yellow: '#FFC20D', red: '#FF5B5B', green: '#99CC99', grey: '#8497B0', rest: '#EDEDED', orange: '#EF8D4B', ram: '#C6E0B4', temp: '#FF9999' };

const SC_DEFAULTS = {
  kind: 'hypervisor',
  name: '',
  icon: '',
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
  helpers: { history: '', network: '', guests: '', drives: '', storage: '' },
  thresholds: {
    ram_free_warn: 4, ram_free_crit: 2, cpu_warn: 75, cpu_crit: 90, storage_warn: 85, storage_crit: 95,
    guest_cpu_warn: 90, guest_ram_crit: 95, backup_max_age: 26, drive_temp_warn: 55,
  },
};

const SC_KIND = {
  hypervisor: { icon: 'mdi:server', name: 'Server', guests: 'Gäste' },
  nas: { icon: 'mdi:nas', name: 'NAS', guests: 'Gäste' },
};

// ---------- Hilfsfunktionen ----------
const scIsObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
// Fokussiertes Element auch innerhalb verschachtelter Shadow-DOMs
const scActive = () => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; };
// Pfade, die in v leer sind, in d aber einen Wert haben
const scEmptied = (v, d, pre = []) => Object.entries(d || {}).flatMap(([k, x]) => (scIsObj(x) ? scEmptied(v?.[k], x, [...pre, k])
  : x !== undefined && x !== null && x !== '' && (v?.[k] === undefined || v[k] === null || v[k] === '') ? [[...pre, k]] : []));
function scMerge(a, b) {
  const o = { ...a };
  for (const [k, v] of Object.entries(b || {})) o[k] = scIsObj(v) && scIsObj(a?.[k]) ? scMerge(a[k], v) : v;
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

class ServerCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._hist = {};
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
    this._c = scMerge(SC_DEFAULTS, config);
    this._c.kind = kind;
    this._c.name = config.name || SC_KIND[kind].name;
    this._c.icon = config.icon || SC_KIND[kind].icon;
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
    try { return localStorage.getItem(`${this._key}:${sec}`) === '1'; } catch (e) { return !!this[`_open_${sec}`]; }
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
  async _fetchHistory(ids, hours, raw) {
    const end = new Date();
    const start = new Date(end.getTime() - hours * 3600000);
    const r = await this._hass.callWS({
      type: 'history/history_during_period', start_time: start.toISOString(), end_time: end.toISOString(),
      entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false,
    });
    return ids.map((id) => (r?.[id] || []).map((e) => [((e.lu ?? e.lc) || 0) * 1000, raw ? e.s : parseFloat(e.s)])
      .filter((p) => raw || !isNaN(p[1])));
  }
  // liefert gecachte Daten und lädt bei Bedarf nach (maxAge in s)
  _histData(key, ids, hours, maxAge = 300) {
    const h = this._hist[key];
    const fresh = h && h.hours === hours && h.ids === ids.join() && Date.now() - h.ts < maxAge * 1000;
    if (!fresh && !(h && h.loading) && this._hass) {
      this._hist[key] = { ...(h || {}), loading: true };
      this._fetchHistory(ids, hours).then((data) => {
        this._hist[key] = { data, ts: Date.now(), hours, ids: ids.join(), loading: false };
        this._html = '';
        this._render();
        if (this._dlg) this._dlg.update();
      }).catch(() => { this._hist[key] = { ...(this._hist[key] || {}), loading: false, ts: Date.now(), hours, ids: ids.join() }; });
    }
    return h?.data && h.ids === ids.join() && h.hours === hours ? h.data : null;
  }

  // ---------- Rendern ----------
  _render() {
    if (!this._c || !this._hass) return;
    const c = this._c;
    let body = this._header();
    body += this._values();
    const msgInGuests = c.message.position === 'guests' && c.guests.items.length;
    if (c.message.entity && !msgInGuests) body += this._message();
    if (this._hasHistory()) body += this._section('history', this._historyTitle(), `${Number(c.history_hours) || 24} h`, () => this._historyCharts());
    if (c.network.items.some((x) => x.entity)) body += this._section('network', 'Netzwerk', this._networkInfo(), () => this._network());
    if (c.guests.items.length) body += this._section('guests', 'Gäste', this._guestsInfo(), () => this._guests());
    if (c.drives.items.length) body += this._section('drives', 'Laufwerke', this._drivesInfo(), () => this._drives());
    if (c.storage.items.length) body += this._section('storage', 'Speicher', this._storageInfo(), () => this._storage());
    if (body === this._html) return;
    this._html = body;
    if (!this._sc) {
      this.shadowRoot.innerHTML = `<style>${SC_CSS}</style><ha-card><div class="sc"></div></ha-card>`;
      this._sc = this.shadowRoot.querySelector('.sc');
    }
    scPatch(this._sc, body);
    this._prefetch();
  }

  // Verläufe vorab laden, damit beim Aufklappen nichts springt
  _prefetch() {
    if (this._prefetched) return;
    this._prefetched = true;
    setTimeout(() => {
      if (this._hasHistory()) this._historyCharts();
      if (this._c.network.items.some((x) => x.entity)) this._networkChart(Number(this._c.history_hours) || 24, this._width - 28, 'net');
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

  _header() {
    const c = this._c, h = c.host, t = c.thresholds;
    const parts = [];
    let online = true;
    if (h.status_entity) {
      const s = this._st(h.status_entity)?.state;
      const ok = h.online_state ? [h.online_state] : ['online', 'on', 'running', 'connected', 'home', 'true'];
      online = ok.includes(s);
      parts.push(online ? 'online' : 'offline');
    }
    const up = this._hours(h.uptime_entity);
    if (up !== null) parts.push(`${h.status_entity ? 'seit' : 'läuft seit'} ${this._dauer(up)}`);
    if (h.temperature_entity && !isNaN(this._num(h.temperature_entity))) parts.unshift(`${this._g1(this._num(h.temperature_entity))} °C`);
    const warn = [];
    if (h.backup_entity || h.backup_problem_entity) {
      const bH = this._hours(h.backup_entity);
      const bad = this._flagOn(h.backup_problem_entity) || (h.backup_entity && (bH === null || bH > t.backup_max_age));
      if (h.backup_entity) parts.push(`<span style="${bad ? `color:${SC_COL.red}` : ''}">Backup ${bH === null ? 'unbekannt' : `vor ${this._dauer(bH)}`}</span>`);
      if (bad) warn.push(this._icon('mdi:backup-restore', SC_COL.red));
    }
    if (h.update_entity && this._st(h.update_entity)?.state === 'on') parts.push(`<span style="color:${SC_COL.yellow}">Update verfügbar</span>`);
    const r = this._ram();
    if (!isNaN(r.free) && (h.ram_used_entity || h.ram_free_entity) && r.free < t.ram_free_warn) warn.push(this._icon('mdi:memory', r.free < t.ram_free_crit ? SC_COL.red : SC_COL.yellow));
    if (c.storage.items.some((s) => this._storagePct(s) >= t.storage_warn)) warn.push(this._icon('mdi:harddisk', SC_COL.yellow));
    if (c.drives.items.some((d) => this._driveProblem(d))) warn.push(this._icon('mdi:harddisk-remove', SC_COL.red));
    const chips = [];
    if (c.controls.fan_entity) chips.push(`<button class="chip" data-act="fan" title="Lüfter">${this._icon('mdi:fan', null, 18)}</button>`);
    if (c.controls.restart_entity || c.controls.shutdown_entity) chips.push(`<button class="chip" data-act="power" title="Energie">${this._icon('mdi:power', null, 18)}</button>`);
    return `<div class="kopf" data-hold="url">
      ${this._icon(c.icon, online ? SC_COL.blue : SC_COL.red, 26)}
      <div class="kt"><div class="kn">${scEsc(c.name)}</div><div class="ks">${parts.join(' · ')}</div></div>
      <div class="kw">${warn.join('')}${chips.join('')}</div></div>`;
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
      out += zeile('CPU', `<div style="width:${Math.min(cpu, 100)}%;background:${col}"></div>`, `${Math.round(cpu)} %`);
    }
    const r = this._ram();
    if (!isNaN(r.pct)) {
      let segs = '';
      if (!isNaN(r.tot) && c.guests.items.length) {
        let sum = 0;
        c.guests.items.forEach((g, i) => {
          if (!this._running(g)) return;
          const gr = this._guestRam(g); sum += gr.used;
          segs += `<div style="width:${gr.used / r.tot * 100}%;background:${this._guestColor(g, i)}"></div>`;
        });
        segs += `<div style="width:${Math.max(r.used - sum, 0) / r.tot * 100}%;background:${SC_COL.rest}"></div>`;
      } else {
        segs = `<div style="width:${Math.min(r.pct, 100)}%;background:${SC_COL.ram}"></div>`;
      }
      let wert;
      if (!isNaN(r.tot) && !isNaN(r.free)) {
        const [rc, ri] = r.free < t.ram_free_crit ? [SC_COL.red, 'mdi:alert-circle'] : r.free < t.ram_free_warn ? [SC_COL.yellow, 'mdi:alert'] : [SC_COL.green, 'mdi:check-circle'];
        wert = `${this._icon(ri, rc, 14, ';vertical-align:-2px')} ${this._fmt(r.free)} frei von ${this._g1(r.tot)} GB`;
      } else wert = `${Math.round(r.pct)} %`;
      out += zeile('RAM', segs, wert);
    }
    return `<div>${out}</div>`;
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
    const hours = Number(c.history_hours) || 24;
    const w = this._width - 28;
    const r = this._ram();
    let out = '';
    if (this._ramStack()) {
      const g = c.guests;
      const gids = g.items.map((x) => `sensor.${x.key}${g.suffixes.ram_percent}`);
      const ids = [h.cpu_entity, h.ram_used_entity, ...gids].filter(Boolean);
      const data = this._histData('host', ids, hours);
      if (!data) return this._lade(290);
      let i = 0;
      if (h.cpu_entity) {
        out += `<div class="ct">CPU</div>${scChart({ key: 'cpu', series: [{ name: 'CPU', color: SC_COL.blue, data: data[i++], unit: '%' }], hours, width: w, height: 100, axes: [{ min: 0, max: 100 }], values: false, legend: false, tip: this._tips?.cpu, fmt: (v) => this._fmt(v, 0) })}`;
      }
      const fu = this._gb(h.ram_used_entity) / (this._num(h.ram_used_entity) || 1);
      const used = data[i++].map(([x, y]) => [x, y * fu]);
      const guests = g.items.map((x, k) => {
        const mx = this._guestRam(x).mx;
        return { name: x.name || x.key, color: this._guestColor(x, k), unit: 'GB', stack: true, data: data[i + k].map(([t, p]) => [t, mx * p / 100]) };
      });
      // Rest = belegt − Summe Gäste, über gemeinsame Zeitfenster gerechnet
      const rest = { name: 'Host/Rest', color: SC_COL.rest, unit: 'GB', stack: true, data: used, minus: guests.length };
      out += `<div class="ct">RAM je Gast</div>${scChart({ key: 'ram', series: [...guests, rest], hours, width: w, height: 160, axes: [{ min: 0, max: Number(h.ram_chart_max) || Math.ceil(r.tot / 4) * 4, ref: r.tot }], values: false, legend: false, tip: this._tips?.ram, fmt: (v) => this._g1(v) })}`;
    } else if (this._hasValues()) {
      const ids = [h.cpu_entity, h.ram_percent_entity || h.ram_used_entity].filter(Boolean);
      const data = this._histData('host', ids, hours);
      if (!data) return this._lade(160);
      const series = [];
      let i = 0;
      if (h.cpu_entity) series.push({ name: 'CPU', color: SC_COL.blue, data: data[i++], unit: '%' });
      if (h.ram_percent_entity) series.push({ name: 'RAM', color: SC_COL.ram, data: data[i++], unit: '%' });
      else if (h.ram_used_entity && r.tot) {
        const f = this._gb(h.ram_used_entity) / (this._num(h.ram_used_entity) || 1);
        series.push({ name: 'RAM', color: SC_COL.ram, unit: '%', data: data[i++].map(([x, y]) => [x, y * f / r.tot * 100]) });
      }
      out += `<div class="ct">CPU & RAM</div>${scChart({ key: 'host', series, hours, width: w, height: 140, axes: [{ min: 0, max: 100 }], values: false, tip: this._tips?.host, fmt: (v) => this._fmt(v, 0) })}`;
    }
    if (h.temperature_entity) {
      const td = this._histData('temp', [h.temperature_entity], hours);
      out += `<div class="ct">Temperatur</div>${td ? scChart({ key: 'temp', series: [{ name: 'Temperatur', color: SC_COL.temp, data: td[0], unit: '°C' }], hours, width: w, height: 100, axes: [{ auto: true }], values: false, legend: false, tip: this._tips?.temp, fmt: (v) => this._g1(v) }) : this._lade(120)}`;
    }
    return out;
  }

  _message(rechts) {
    const s = this._st(this._c.message.entity);
    if (!s) return '';
    const mz = new Date(s.last_changed).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return `<div class="meld tap${rechts ? ' rechts' : ''}" data-act="message">${this._icon('mdi:text-box-outline', null, 14, ';vertical-align:-2px;margin-right:4px')}${mz} · ${scEsc(s.state)}</div>`;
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
    const c = this._c, n = c.network;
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
      rows += `<div class="nz"><span class="nw">${scEsc(it.name || this._st(it.entity)?.attributes?.friendly_name || it.entity)}</span>
        <div class="spark">${scSpark(d, col, Number(n.mini_hours) || 1, smax)}</div><span class="r nw">${isNaN(v) ? '–' : this._rate(v)}</span></div>`;
    });
    return `<div class="klein dim">Live · Minikurve ${Number(n.mini_hours) || 1} h</div>${rows}${this._networkChart(Number(c.history_hours) || 24, this._width - 28, 'net')}`;
  }

  _networkChart(hours, width, key) {
    const n = this._c.network;
    const items = n.items.filter((x) => x.entity);
    const ids = items.map((x) => x.entity);
    const data = this._histData(key, ids, hours);
    if (!data) return this._lade(180);
    const dual = n.dual_axis && items.length === 2;
    const series = items.map((it, i) => {
      const f = this._rateFactor(it.entity);
      return { name: it.name || it.entity, color: this._netColor(it, i), axis: dual ? i : 0, unit: n.unit, data: data[i].map(([x, y]) => [x, y * f]) };
    });
    const link = `<div class="link tap" data-act="hist:${scEsc(ids.join(','))}">Verlauf in Home Assistant öffnen ›</div>`;
    return `<div class="chart">${scChart({ key, series, hours, width, height: 150, axes: dual ? [{ min: 0 }, { min: 0 }] : [{ min: 0 }], values: false, tip: this._tips?.[key], fmt: (v) => this._g1(v) })}${key === 'net' ? link : ''}</div>`;
  }

  _section(sec, title, info, body) {
    const open = this._isOpen(sec);
    return `<div class="bk tap" data-act="toggle:${sec}">${this._icon(`mdi:chevron-${open ? 'down' : 'right'}`, null, 18)}<span class="bt">${title}</span><span class="bi">${info}</span></div>${open ? `<div class="bb">${body()}</div>` : ''}`;
  }

  _warnI() { return this._icon('mdi:alert', SC_COL.yellow, 16, ';vertical-align:-3px;margin-right:4px'); }

  _guestsInfo() {
    const g = this._c.guests;
    const an = g.items.filter((x) => this._running(x));
    const w = an.some((x) => this._n0(`sensor.${x.key}${g.suffixes.cpu}`) >= this._c.thresholds.guest_cpu_warn);
    return `${w ? this._warnI() : ''}${an.length} / ${g.items.length} laufen`;
  }

  _guests() {
    const c = this._c, g = c.guests, t = c.thresholds;
    const r = this._ram();
    const tot = isNaN(r.tot) ? 0 : r.tot;
    let top = '';
    if (tot) {
      const an = g.items.map((x, i) => ({ x, i })).filter(({ x }) => this._running(x)).map(({ x, i }) => ({ c: this._guestColor(x, i), mx: this._guestRam(x).mx }));
      const reserve = Number(g.reserve) || 0;
      const summe = an.reduce((s, x) => s + x.mx, 0) + reserve;
      const skala = Math.max(summe, tot) * 1.03;
      const w = (x) => x / skala * 100;
      const ueber = summe - tot;
      const segs = an.map((x) => `<div style="width:${w(x.mx)}%;background:${x.c}"></div>`).join('') + (reserve ? `<div style="width:${w(reserve)}%;background:${SC_COL.rest}"></div>` : '');
      const zone = ueber > 0 ? `<div class="ueber" style="left:${w(tot)}%"></div>` : '';
      top = `<div class="klein dim">Maximalbelegung der laufenden Gäste</div>
        <div class="maxbar">${segs}${zone}<div class="linie" style="left:${w(tot)}%"></div></div>
        ${c.message.entity && c.message.position === 'guests'
    ? `<div class="sumz"><span class="klein nw" style="opacity:.8">Max ${this._fmt(summe)} / ${this._g1(tot)} GB · ${ueber > 0 ? `<span style="color:${SC_COL.red}">überbucht ${this._fmt(ueber)} GB</span>` : `Puffer ${this._fmt(-ueber)} GB`}</span>${this._message(true)}</div>`
    : `<div class="klein" style="opacity:.8;margin:4px 0 8px">Summe max ${this._fmt(summe)} GB · RAM ${this._g1(tot)} GB · ${ueber > 0 ? `<span style="color:${SC_COL.red}">überbucht um ${this._fmt(ueber)} GB</span>` : `Puffer ${this._fmt(-ueber)} GB`}</div>`}`;
    }
    const head = '<div class="gz kopfz"><span></span><span></span><span class="c">CPU</span><span class="c">RAM</span><span class="r">GB</span><span class="r">seit</span></div>';
    const bar = (wd, col) => `<div class="mb"><div style="width:${Math.min(Math.max(wd, 0), 100)}%;background:${col}"></div></div>`;
    const rows = g.items.map((x, i) => {
      const col = this._guestColor(x, i);
      const an = this._running(x);
      const gr = this._guestRam(x);
      const cpu = this._n0(`sensor.${x.key}${g.suffixes.cpu}`);
      const up = this._hours(`sensor.${x.key}${g.suffixes.uptime}`);
      const label = `<span class="nw ell">${x.id !== undefined && x.id !== '' ? `<span class="dim">${scEsc(x.id)}</span> ` : ''}${scEsc(x.name || x.key)}</span>`;
      const rest = an
        ? `${bar(cpu, cpu >= t.guest_cpu_warn ? SC_COL.red : SC_COL.grey)}${bar(gr.p, col)}<span class="r nw" style="${gr.p >= t.guest_ram_crit ? `color:${SC_COL.red};font-weight:600` : ''}">${this._fmt(gr.used)}/${this._g1(gr.mx)}</span><span class="r dim">${this._dauer(up, true)}</span>`
        : '<span class="c" style="grid-column:span 3">aus</span><span class="r">–</span>';
      return `<div class="gz tap" data-act="guest:${i}" style="${an ? '' : 'opacity:.45'}"><span class="farbe" style="background:${col}"></span>${label}${rest}</div>`;
    }).join('');
    const fuss = g.footer ? `<div class="klein dim" style="margin-top:6px">${scEsc(g.footer)}</div>` : '';
    return top + head + rows + fuss;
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
      if (id.startsWith('binary_sensor.')) return this._flagOn(id) ? `<span class="c" style="color:${SC_COL.red};font-weight:600">${badText}</span>` : `<span class="c dim">${okText}</span>`;
      const v = this._num(id);
      if (isNaN(v)) return '<span class="c dim">–</span>';
      const bad = pct ? v < 10 : v > 0;
      return `<span class="c" style="${bad ? `color:${SC_COL.red};font-weight:600` : ''}">${pct ? `${Math.round(v)} %` : Math.round(v)}</span>`;
    };
    const head = '<div class="dz kopfz"><span></span><span>Status</span><span class="r">°C</span><span class="c">Sektoren</span><span class="c">Lebensd.</span></div>';
    const rows = items.map((d, i) => {
      const st = this._st(d.status_entity);
      const ok = !st || this._okStates().includes(String(st.state).toLowerCase());
      const temp = this._num(d.temperature_entity);
      return `<div class="dz tap" data-act="drive:${i}"><span class="nw ell">${scEsc(d.name || d.status_entity || d.temperature_entity)}</span>
        <span class="nw ell" style="${ok ? '' : `color:${SC_COL.red};font-weight:600`}">${st ? scEsc(this._stateText(d.status_entity)) : '–'}</span>
        <span class="r" style="${temp >= t.drive_temp_warn ? `color:${SC_COL.red};font-weight:600` : ''}">${isNaN(temp) ? '–' : Math.round(temp)}</span>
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
      return `<div class="sz tap" data-act="more:${scEsc(s.entity || s.used_entity)}"><span class="nw ell">${scEsc(s.name || s.entity)}</span><div class="mb"><div style="width:${Math.min(isNaN(p) ? 0 : p, 100)}%;background:${col}"></div></div><span class="r nw">${this._menge(this._gb(s.used_entity), this._gb(s.total_entity))}${isNaN(p) ? '–' : `${Math.round(p)} %`}</span></div>`;
    }).join('');
  }

  // ---------- Bedienung ----------
  _bind() {
    this._bound = true;
    const root = this.shadowRoot;
    this._tips = {};
    scBindCharts(root, this._tips, () => { this._html = ''; this._render(); });
    let timer = null, held = false;
    root.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('[data-hold]');
      held = false;
      if (!el) return;
      timer = setTimeout(() => { held = true; this._hold(el.dataset.hold); }, 500);
    });
    const stop = () => { clearTimeout(timer); timer = null; };
    root.addEventListener('pointerup', stop);
    root.addEventListener('pointercancel', stop);
    root.addEventListener('pointerleave', stop, true);
    root.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold]')) e.preventDefault(); });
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

  _openHistory(ids, hours) {
    const start = new Date(Date.now() - (hours || Number(this._c.history_hours) || 24) * 3600000).toISOString();
    if (this._dlg) this._dlg.close();
    this._navigate(`/history?entity_id=${encodeURIComponent(ids)}&start_date=${encodeURIComponent(start)}`);
  }

  _act(a) {
    const [k, v] = [a.split(':')[0], a.slice(a.indexOf(':') + 1)];
    if (k === 'toggle') this._toggle(v);
    else if (k === 'more') this._more(v);
    else if (k === 'hist') this._openHistory(v);
    else if (k === 'guest') this._dlgGuest(+v);
    else if (k === 'message') this._dlgMessage();
    else if (k === 'fan') this._dlgFan();
    else if (k === 'power') this._dlgPower();
    else if (k === 'drive') this._dlgDrive(v);
  }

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
      return `<button class="knopf${ask ? ' frage' : ''}${b.active ? ' aktiv' : ''}" data-act="${scEsc(b.key)}">${this._icon(b.icon, ask ? SC_COL.red : null, 22)}<span>${ask ? `${scEsc(b.label)}?` : scEsc(b.label)}</span></button>`;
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

  _chartDialog(title, defs, dual) {
    let hours = Number(this._c.history_hours) || 24;
    const ids = defs.map((d) => d.id);
    this._dialog({
      title,
      render: (dlg) => {
        const data = this._histData(`dlg:${ids.join()}`, ids, hours);
        const w = Math.max(dlg.width() - 8, 240);
        const tips = dlg.tips;
        const ranges = [6, 24, 72, 168].map((h) => `<button class="rz${h === hours ? ' aktiv' : ''}" data-act="h:${h}">${h < 48 ? `${h} h` : `${h / 24} T`}</button>`).join('');
        const chart = data
          ? scChart({ key: 'dlg', series: defs.map((d, i) => ({ ...d, axis: dual ? i : 0, data: data[i] })), hours, width: w, height: 200, axes: dual ? [{ auto: true }, { auto: true }] : [{ auto: true }], tip: tips.dlg, fmt: (x) => this._g1(x) })
          : this._lade(220);
        return `<div class="ranges">${ranges}</div>${chart}<div class="link tap" data-act="hist">Verlauf in Home Assistant öffnen ›</div>`;
      },
      act: (a, dlg) => {
        if (a.startsWith('h:')) { hours = +a.slice(2); delete dlg.tips.dlg; dlg.update(); }
        else if (a === 'hist') this._openHistory(ids.join(','), hours);
      },
    });
  }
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
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline points="${xy.join(' ')}" fill="none" stroke="${color}" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
}

// Diagramm als SVG; Reihen mit stack: true werden als gestapelte Flächen gezeichnet.
// Eine Reihe mit minus: n zeigt den Rest (eigener Wert − Summe der n Reihen davor).
function scChart({ key = 'c', series, hours, width, height, axes, fmt, values = true, legend = true, tip = null }) {
  const W = Math.max(Math.round(width), 200), H = height;
  const dual = axes.length > 1;
  const pl = 30, pr = dual ? 34 : 12, pt = 6, pb = 20;
  const end = Date.now(), start = end - hours * 3600000;
  const n = Math.max(Math.min(Math.round((W - pl - pr) / 3), 160), 20);
  const step = (end - start) / n;
  const times = Array.from({ length: n }, (_, b) => start + (b + 0.5) * step);
  const vals = series.map((s) => scBucket(s.data || [], start, end, n).map((p) => p[1]));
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
  const steps = [1, 2, 3, 4, 6, 12, 24, 48, 72, 168];
  const stepH = steps.find((s) => hours / s <= Math.max(3, Math.floor((W - pl - pr) / 60))) || 168;
  const first = new Date(start);
  first.setMinutes(0, 0, 0);
  for (let t = first.getTime() + 3600000; t <= end; t += 3600000) {
    const d = new Date(t);
    if (stepH < 24 ? d.getHours() % stepH : (d.getHours() !== 0 || Math.round((t - first.getTime()) / 86400000) % (stepH / 24))) continue;
    if (X(t) < pl + 12 || X(t) > W - pr - 12) continue;
    const lab = stepH >= 24 ? d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) : `${String(d.getHours()).padStart(2, '0')}:00`;
    g += `<line x1="${X(t)}" x2="${X(t)}" y1="${H - pb}" y2="${H - pb + 3}" class="gl"/><text x="${X(t)}" y="${H - 4}" text-anchor="middle">${lab}</text>`;
  }
  let areas = '', lines = '';
  series.forEach((s, si) => {
    const ai = s.axis || 0;
    if (s.stack) {
      const top = upper[si].map((v, b) => `${X(times[b]).toFixed(1)},${Y(v, ai).toFixed(1)}`);
      const bot = lower[si].map((v, b) => `${X(times[b]).toFixed(1)},${Y(v, ai).toFixed(1)}`).reverse();
      areas += `<polygon points="${top.join(' ')} ${bot.join(' ')}" fill="${s.color}" fill-opacity=".9"/>`;
      return;
    }
    let d = '', pen = false;
    vals[si].forEach((y, b) => {
      if (y === null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${X(times[b]).toFixed(1)},${Y(y, ai).toFixed(1)}`;
      pen = true;
    });
    lines += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>`;
  });
  if (ax[0].ref) g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(ax[0].ref, 0)}" y2="${Y(ax[0].ref, 0)}" class="ref"/>`;
  // Werte an der angetippten Stelle
  let tipHtml = '', tipLine = '';
  if (tip !== null && tip !== undefined && tip >= 0 && tip < n) {
    const x = X(times[tip]);
    tipLine = `<line x1="${x}" x2="${x}" y1="${pt}" y2="${H - pb}" class="tl"/>`;
    const d = new Date(times[tip]);
    const zeit = hours > 24 ? d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    let rows = series.map((s, si) => ({ s, v: vals[si][tip] })).filter((r) => r.v !== null && !isNaN(r.v) && (!r.s.stack || r.v >= 0.05));
    if (series.some((s) => s.stack)) rows.sort((a, b) => b.v - a.v);
    let sum = '';
    if (series.some((s) => s.stack)) sum = `<div class="tz"><span>Summe</span><b>${fmt(cum[tip])}${series[0].unit ? ` ${scEsc(series[0].unit)}` : ''}</b></div>`;
    rows = rows.map((r) => `<div class="tz"><span><i style="background:${r.s.color}"></i>${scEsc(r.s.name)}</span><b>${fmt(r.v)}${r.s.unit ? ` ${scEsc(r.s.unit)}` : ''}</b></div>`).join('');
    const pos = x > W / 2 ? `right:${W - x + 8}px` : `left:${x + 8}px`;
    tipHtml = `<div class="tip" style="${pos}"><div class="tt">${zeit}</div>${rows}${sum}</div>`;
  }
  const leg = legend ? `<div class="legende">${series.map((s, si) => {
    const last = vals[si].filter((v) => v !== null).pop();
    return `<span class="lg"><i style="background:${s.color}"></i>${scEsc(s.name)}${values && last !== undefined ? `: <b>${fmt(last)}${s.unit ? ` ${scEsc(s.unit)}` : ''}</b>` : ''}</span>`;
  }).join('')}</div>` : '';
  return `<div class="chwrap" data-ch="${scEsc(key)}" data-pl="${pl}" data-pr="${pr}" data-w="${W}" data-n="${n}"><svg class="ch" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}${areas}${lines}${tipLine}</svg>${tipHtml}</div>${leg}`;
}

// Tippen/Ziehen im Diagramm zeigt die Werte an dieser Stelle; Tipp außerhalb blendet sie aus
function scBindCharts(root, tips, rerender) {
  let drag = false;
  const set = (e) => {
    const wrap = e.target.closest?.('.chwrap');
    if (!wrap) return false;
    const svg = wrap.querySelector('svg');
    const r = svg.getBoundingClientRect();
    const pl = +wrap.dataset.pl, pr = +wrap.dataset.pr, w = +wrap.dataset.w, n = +wrap.dataset.n;
    const x = (e.clientX - r.left) * (w / (r.width || w));
    const idx = Math.max(0, Math.min(n - 1, Math.floor((x - pl) / (w - pl - pr) * n)));
    if (tips[wrap.dataset.ch] !== idx) {
      Object.keys(tips).forEach((k) => { if (k !== wrap.dataset.ch) delete tips[k]; });
      tips[wrap.dataset.ch] = idx;
      rerender();
    }
    return true;
  };
  root.addEventListener('pointerdown', (e) => {
    if (set(e)) { drag = true; return; }
    if (Object.keys(tips).length) { Object.keys(tips).forEach((k) => delete tips[k]); rerender(); }
  });
  root.addEventListener('pointermove', (e) => { if (drag || e.pointerType === 'mouse') set(e); });
  const up = () => { drag = false; };
  root.addEventListener('pointerup', up);
  root.addEventListener('pointercancel', up);
}

// HTML in einen Knoten übernehmen, ohne unveränderte Elemente neu anzulegen (verhindert Springen)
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
    scMorph(x, y);
  });
  for (let i = an.length - 1; i >= bn.length; i--) an[i].remove();
}

// ---------- Pop-up ----------
class ServerCardDialog extends HTMLElement {
  connectedCallback() {
    if (this._ready) return;
    this._ready = true;
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `<style>${SC_CSS}${SC_DLG_CSS}</style><div class="hg"></div><div class="box" role="dialog" aria-modal="true">
      <div class="dk"><span class="dt"></span><button class="zu" title="Schließen"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="inhalt"></div></div>`;
    this.shadowRoot.querySelector('.dt').textContent = this.spec.title || '';
    this.shadowRoot.querySelector('.hg').addEventListener('click', () => this.close());
    this.shadowRoot.querySelector('.zu').addEventListener('click', () => this.close());
    this._esc = (e) => { if (e.key === 'Escape') this.close(); };
    window.addEventListener('keydown', this._esc);
    this.shadowRoot.querySelector('.inhalt').addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]');
      if (el) this.spec.act(el.dataset.act, this);
    });
    this.tips = {};
    scBindCharts(this.shadowRoot, this.tips, () => { this._html = ''; this.update(); });
    this._html = '';
    this.update();
  }

  width() { return this.shadowRoot?.querySelector('.inhalt')?.clientWidth || 320; }

  update() {
    if (!this._ready) return;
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
  .sc { display:flex; flex-direction:column; color:var(--primary-text-color); font-size:12px; }
  .tap { cursor:pointer; -webkit-tap-highlight-color:transparent; }
  .dim { opacity:.6; } .r { text-align:right; } .c { text-align:center; } .nw { white-space:nowrap; }
  .ell { overflow:hidden; text-overflow:ellipsis; min-width:0; }
  .klein { font-size:11px; margin:2px 0 4px; }
  .kopf { display:flex; align-items:center; gap:10px; user-select:none; -webkit-user-select:none; }
  .kt { flex:1; min-width:0; } .kn { font-size:15px; font-weight:500; }
  .ks { font-size:12px; opacity:.75; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .kw { display:flex; gap:4px; align-items:center; }
  .chip { background:none; border:1px solid var(--divider-color); border-radius:50%; width:32px; height:32px; padding:0;
    display:flex; align-items:center; justify-content:center; color:var(--primary-text-color); cursor:pointer; }
  .wz { display:grid; grid-template-columns:34px 1fr 124px; gap:8px; align-items:center; margin-top:6px; }
  .bar { display:flex; height:8px; border-radius:4px; overflow:hidden; background:var(--divider-color); }
  .mb { height:6px; border-radius:3px; overflow:hidden; background:var(--divider-color); }
  .mb > div { height:6px; }
  .meld { font-size:11px; opacity:.6; margin-top:6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .nz { display:grid; grid-template-columns:72px 1fr 92px; gap:8px; align-items:center; margin-top:6px; }
  .spark svg { width:100%; height:18px; display:block; }
  .bk { display:flex; align-items:center; gap:6px; padding:8px 0 4px; margin-top:8px; border-top:1px solid var(--divider-color); }
  .bt { flex:1; font-size:13px; font-weight:500; } .bi { font-size:12px; opacity:.75; }
  .maxbar { position:relative; display:flex; height:12px; border-radius:3px; background:var(--divider-color); }
  .ueber { position:absolute; right:0; top:0; bottom:0; background:repeating-linear-gradient(45deg,rgba(255,91,91,.45) 0 4px,transparent 4px 8px); }
  .linie { position:absolute; top:-3px; bottom:-3px; width:2px; background:var(--primary-text-color); }
  .gz { display:grid; grid-template-columns:10px 1fr 34px 34px 62px 34px; gap:6px; align-items:center; padding:4px 0; }
  .kopfz { font-size:11px; opacity:.6; padding:0; }
  .farbe { width:10px; height:10px; border-radius:2px; }
  .dz { display:grid; grid-template-columns:1fr 1fr 34px 58px 58px; gap:6px; align-items:center; padding:4px 0; }
  .sz { display:grid; grid-template-columns:100px 1fr 130px; gap:8px; align-items:center; margin-top:6px; }
  .link { font-size:12px; color:var(--primary-color); margin-top:6px; }
  .lade, .hinweis { font-size:12px; opacity:.6; padding:8px 0; text-align:center; }
  .chart { margin-top:8px; }
  svg.ch { display:block; overflow:visible; }
  svg.ch text { font-size:10px; fill:var(--secondary-text-color); }
  svg.ch .gl { stroke:var(--divider-color); stroke-dasharray:3 3; }
  .legende { display:flex; flex-wrap:wrap; gap:4px 12px; justify-content:center; font-size:11px; margin-top:4px; }
  .ct { font-size:11px; opacity:.7; margin:8px 0 2px; }
  .chwrap { position:relative; touch-action:pan-y; cursor:crosshair; }
  svg.ch .ref { stroke:var(--primary-text-color); stroke-width:1.5; stroke-dasharray:6 3; opacity:.7; }
  svg.ch .tl { stroke:var(--primary-text-color); stroke-width:1; opacity:.8; }
  .tip { position:absolute; top:2px; z-index:2; background:var(--ha-card-background, var(--card-background-color, #1c1c1c)); border:1px solid var(--divider-color);
    border-radius:8px; padding:4px 8px; font-size:11px; pointer-events:none; box-shadow:0 2px 8px rgba(0,0,0,.35); min-width:110px; }
  .tt { opacity:.7; margin-bottom:2px; }
  .tz { display:flex; justify-content:space-between; gap:10px; white-space:nowrap; }
  .tz i { display:inline-block; width:8px; height:8px; border-radius:2px; margin-right:4px; }
  .sumz { display:flex; align-items:center; gap:8px; margin:4px 0 8px; }
  .sumz > .klein { flex:none; margin:0; }
  .meld.rechts { margin:0; flex:1; min-width:0; text-align:right; }
  .lg i { display:inline-block; width:9px; height:9px; border-radius:50%; margin-right:4px; vertical-align:-1px; }
`;

const SC_DLG_CSS = `
  :host { position:fixed; inset:0; z-index:9999; display:flex; align-items:center; justify-content:center; font-family:var(--paper-font-body1_-_font-family, inherit); }
  .hg { position:absolute; inset:0; background:rgba(0,0,0,.5); }
  .box { position:relative; width:min(480px, calc(100vw - 24px)); max-height:calc(100vh - 48px); overflow:auto; box-sizing:border-box;
    background:var(--ha-card-background, var(--card-background-color, #1c1c1c)); color:var(--primary-text-color);
    border-radius:var(--ha-dialog-border-radius, 24px); padding:16px 20px 20px; box-shadow:0 8px 32px rgba(0,0,0,.4); font-size:13px; }
  .dk { display:flex; align-items:center; gap:8px; margin-bottom:8px; }
  .dt { flex:1; font-size:18px; font-weight:500; }
  .zu { background:none; border:none; color:var(--primary-text-color); cursor:pointer; padding:6px; }
  .ez { display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid var(--divider-color); }
  .knopfe { display:grid; gap:8px; margin-top:16px; }
  .knopf { background:none; border:1px solid var(--divider-color); border-radius:12px; padding:10px 4px; color:var(--primary-text-color);
    display:flex; flex-direction:column; align-items:center; gap:4px; cursor:pointer; font-size:12px; font-family:inherit; }
  .knopf.aktiv { background:${SC_COL.blue}; border-color:${SC_COL.blue}; color:#000; }
  .knopf.frage { border-color:${SC_COL.red}; color:${SC_COL.red}; font-weight:600; }
  .log { max-height:60vh; overflow:auto; }
  .lz { display:grid; grid-template-columns:96px 1fr; gap:8px; padding:6px 0; border-bottom:1px solid var(--divider-color); }
  .ranges { display:flex; gap:6px; justify-content:center; margin-bottom:8px; }
  .rz { background:none; border:1px solid var(--divider-color); border-radius:12px; padding:4px 10px; color:var(--primary-text-color); cursor:pointer; font-family:inherit; }
  .rz.aktiv { background:${SC_COL.blue}; border-color:${SC_COL.blue}; color:#000; }
`;

// ---------- Editor ----------
const scE = (domain) => ({ entity: domain ? { domain } : {} });
const scNum = (min, max, step, unit) => ({ number: { min, max, step, mode: 'box', ...(unit ? { unit_of_measurement: unit } : {}) } });

const SC_SCHEMA = [
  { name: 'kind', selector: { select: { mode: 'dropdown', options: [{ value: 'hypervisor', label: 'Hypervisor (z. B. Proxmox)' }, { value: 'nas', label: 'NAS' }] } } },
  { type: 'grid', name: '', schema: [{ name: 'name', selector: { text: {} } }, { name: 'icon', selector: { icon: {} } }] },
  { name: 'url', selector: { text: {} } },
  { type: 'grid', name: '', schema: [
    { name: 'history_hours', selector: scNum(1, 720, 1, 'h') },
    { name: 'show_history', selector: { boolean: {} } },
    { name: 'state_storage', selector: { select: { mode: 'dropdown', options: [{ value: 'browser', label: 'Nur in diesem Browser' }, { value: 'helper', label: 'In Helfern (geräteübergreifend)' }] } } },
  ] },
  { type: 'expandable', name: 'host', title: 'Kopfzeile', icon: 'mdi:server', schema: [
    { name: 'status_entity', selector: scE() },
    { name: 'online_state', selector: { text: {} } },
    { name: 'uptime_entity', selector: scE('sensor') },
    { name: 'temperature_entity', selector: scE('sensor') },
    { name: 'update_entity', selector: scE('update') },
    { name: 'backup_entity', selector: scE('sensor') },
    { name: 'backup_problem_entity', selector: scE('binary_sensor') },
  ] },
  { type: 'expandable', name: 'host', title: 'CPU und RAM', icon: 'mdi:memory', schema: [
    { name: 'cpu_entity', selector: scE('sensor') },
    { name: 'ram_used_entity', selector: scE('sensor') },
    { name: 'ram_free_entity', selector: scE('sensor') },
    { name: 'ram_total_entity', selector: scE('sensor') },
    { name: 'ram_total', selector: scNum(0, 4096, 0.5, 'GB') },
    { name: 'ram_percent_entity', selector: scE('sensor') },
    { name: 'ram_chart_max', selector: scNum(0, 4096, 1, 'GB') },
  ] },
  { type: 'expandable', name: 'message', title: 'Meldungszeile', icon: 'mdi:text-box-outline', schema: [
    { name: 'entity', selector: scE() },
    { name: 'hours', selector: scNum(1, 2160, 1, 'h') },
    { name: 'position', selector: { select: { mode: 'dropdown', options: [{ value: 'values', label: 'Unter CPU/RAM' }, { value: 'guests', label: 'Im Bereich Gäste (rechts neben der Summe)' }] } } },
  ] },
  { type: 'expandable', name: 'controls', title: 'Lüfter und Energie', icon: 'mdi:fan', schema: [
    { name: 'fan_entity', selector: { entity: { domain: ['select', 'input_select'] } } },
    { name: 'restart_entity', selector: { entity: { domain: ['button', 'script'] } } },
    { name: 'shutdown_entity', selector: { entity: { domain: ['button', 'script', 'switch'] } } },
  ] },
  { type: 'expandable', name: 'guests', title: 'Gäste: Einstellungen', icon: 'mdi:cube-outline', schema: [
    { name: 'reserve', selector: scNum(0, 256, 0.5, 'GB') },
    { name: 'footer', selector: { text: {} } },
    { name: 'running_state', selector: { text: {} } },
    { type: 'expandable', name: 'suffixes', title: 'Endungen der Entitäten', schema: [
      { type: 'grid', name: '', schema: ['status', 'cpu', 'ram_percent', 'ram_max', 'uptime', 'start', 'stop', 'shutdown', 'restart'].map((n) => ({ name: n, selector: { text: {} } })) },
    ] },
  ] },
  { type: 'expandable', name: 'network', title: 'Netzwerk: Einstellungen', icon: 'mdi:swap-vertical', schema: [
    { type: 'grid', name: '', schema: [
      { name: 'unit', selector: { select: { mode: 'dropdown', options: SC_RATE_UNITS } } },
      { name: 'mini_hours', selector: scNum(1, 24, 1, 'h') },
    ] },
    { name: 'dual_axis', selector: { boolean: {} } },
  ] },
  { type: 'expandable', name: 'drives', title: 'Laufwerke: Einstellungen', icon: 'mdi:harddisk', schema: [
    { name: 'ok_states', selector: { text: {} } },
  ] },
  { type: 'expandable', name: 'helpers', title: 'Helfer zum Auf-/Zuklappen', icon: 'mdi:toggle-switch-outline', schema: [
    ...['history', 'network', 'guests', 'drives', 'storage'].map((n) => ({ name: n, selector: scE('input_boolean') })),
  ] },
  { type: 'expandable', name: 'thresholds', title: 'Schwellwerte', icon: 'mdi:alert-outline', schema: [
    { type: 'grid', name: '', schema: [
      { name: 'ram_free_warn', selector: scNum(0, 512, 0.5, 'GB') },
      { name: 'ram_free_crit', selector: scNum(0, 512, 0.5, 'GB') },
      { name: 'cpu_warn', selector: scNum(0, 100, 1, '%') },
      { name: 'cpu_crit', selector: scNum(0, 100, 1, '%') },
      { name: 'storage_warn', selector: scNum(0, 100, 1, '%') },
      { name: 'storage_crit', selector: scNum(0, 100, 1, '%') },
      { name: 'guest_cpu_warn', selector: scNum(0, 100, 1, '%') },
      { name: 'guest_ram_crit', selector: scNum(0, 100, 1, '%') },
      { name: 'backup_max_age', selector: scNum(1, 720, 1, 'h') },
      { name: 'drive_temp_warn', selector: scNum(20, 100, 1, '°C') },
    ] },
  ] },
];

const SC_LABELS = {
  kind: 'Typ', name: 'Titel', icon: 'Symbol', url: 'Weboberfläche (langes Drücken auf die Kopfzeile)',
  history_hours: 'Zeitraum Verlauf', show_history: 'CPU/RAM-Verlauf aufklappbar', state_storage: 'Auf-/Zu-Zustand speichern',
  status_entity: 'Status', online_state: 'Zustand für „online“ (leer = automatisch)', uptime_entity: 'Laufzeit oder letzter Start',
  temperature_entity: 'Temperatur', update_entity: 'Update-Entität', backup_entity: 'Letztes Backup (Zeitstempel)', backup_problem_entity: 'Backup-Problem (Binärsensor)',
  cpu_entity: 'CPU-Auslastung (%)', ram_used_entity: 'RAM belegt', ram_free_entity: 'RAM frei (falls kein „belegt“)',
  ram_total_entity: 'RAM gesamt', ram_total: 'RAM gesamt (fester Wert)', ram_percent_entity: 'RAM-Auslastung (%) für den Verlauf', ram_chart_max: 'RAM-Verlauf: Achse bis (0 = automatisch)',
  entity: 'Entität', hours: 'Zeitraum Pop-up', position: 'Position',
  fan_entity: 'Lüftermodus (Auswahl)', restart_entity: 'Neustart', shutdown_entity: 'Ausschalten',
  reserve: 'Reserve für den Host', footer: 'Fußzeile (z. B. Abschaltreihenfolge)', running_state: 'Zustand „läuft“',
  status: 'Status', cpu: 'CPU', ram_percent: 'RAM %', ram_max: 'RAM max.', uptime: 'Laufzeit', start: 'Starten', stop: 'Stoppen', shutdown: 'Herunterfahren', restart: 'Neustart',
  unit: 'Anzeigeeinheit', mini_hours: 'Minikurve', dual_axis: 'Getrennte y-Achsen (bei zwei Linien)',
  ok_states: 'Zustände „in Ordnung“ (kommagetrennt)',
  history: 'Verlauf CPU/RAM', network: 'Netzwerk-Verlauf', guests: 'Gäste', drives: 'Laufwerke', storage: 'Speicher',
  ram_free_warn: 'RAM frei: Warnung unter', ram_free_crit: 'RAM frei: kritisch unter', cpu_warn: 'CPU: Warnung ab', cpu_crit: 'CPU: kritisch ab',
  storage_warn: 'Speicher: Warnung ab', storage_crit: 'Speicher: kritisch ab', guest_cpu_warn: 'Gast-CPU: Warnung ab', guest_ram_crit: 'Gast-RAM: rot ab',
  backup_max_age: 'Backup: Warnung nach', drive_temp_warn: 'Laufwerk: Warnung ab',
  key: 'Kennung (Teil der Entitäts-ID)', id: 'Nummer (z. B. VM-ID)', color: 'Farbe (#RRGGBB, leer = automatisch)', kind_g: 'Art',
  used_entity: 'Belegt', total_entity: 'Gesamt', status_d: 'Status', temperature_d: 'Temperatur', sectors_entity: 'Fehlerhafte Sektoren', life_entity: 'Restlebensdauer',
  name_i: 'Name', symbol: 'Kürzel in der Kurzinfo (z. B. ↓)',
};

const SC_LISTS = [
  {
    path: ['guests', 'items'], title: 'Gäste', add: '+ Gast hinzufügen', find: true,
    hint: 'Gäste in der gewünschten Reihenfolge. Die Entitäten ergeben sich aus Kennung + Endung, z. B. sensor.<Kennung>_status.',
    schema: [
      { type: 'grid', name: '', schema: [{ name: 'key', selector: { text: {} } }, { name: 'id', selector: { text: {} } }] },
      { type: 'grid', name: '', schema: [{ name: 'name', selector: { text: {} } }, { name: 'color', selector: { text: {} } }] },
      { name: 'kind', selector: { select: { mode: 'dropdown', options: [{ value: 'auto', label: 'automatisch' }, { value: 'vm', label: 'VM' }, { value: 'ct', label: 'Container' }] } } },
    ],
    item: () => ({ key: '', name: '' }),
    head: (x) => [`${x.id ? `${x.id} ` : ''}${x.name || x.key || 'Neuer Gast'}`, x.key ? `sensor.${x.key}…` : ''],
  },
  {
    path: ['network', 'items'], title: 'Netzwerk', add: '+ Linie hinzufügen',
    hint: 'z. B. Download und Upload. Die Einheit wird anhand der Entität umgerechnet.',
    schema: [{ name: 'entity', selector: scE('sensor') }, { type: 'grid', name: '', schema: [{ name: 'name', selector: { text: {} } }, { name: 'symbol', selector: { text: {} } }, { name: 'color', selector: { text: {} } }] }],
    item: () => ({ entity: '', name: '' }),
    head: (x) => [x.name || x.entity || 'Neue Linie', x.entity || ''],
  },
  {
    path: ['drives', 'items'], title: 'Laufwerke', add: '+ Laufwerk hinzufügen',
    hint: 'Sektoren und Lebensdauer dürfen Binärsensoren (an = Problem) oder Zahlen sein.',
    schema: [
      { name: 'name', selector: { text: {} } },
      { name: 'status_entity', selector: scE('sensor') },
      { name: 'temperature_entity', selector: scE('sensor') },
      { name: 'sectors_entity', selector: scE() },
      { name: 'life_entity', selector: scE() },
    ],
    item: () => ({ name: '' }),
    head: (x) => [x.name || x.status_entity || 'Neues Laufwerk', x.temperature_entity || x.status_entity || ''],
  },
  {
    path: ['storage', 'items'], title: 'Speicher', add: '+ Speicher hinzufügen',
    hint: 'Prozent-Entität oder belegt + gesamt; mit belegt + gesamt werden zusätzlich die absoluten Werte gezeigt.',
    schema: [
      { name: 'name', selector: { text: {} } },
      { name: 'entity', selector: scE('sensor') },
      { type: 'grid', name: '', schema: [{ name: 'used_entity', selector: scE('sensor') }, { name: 'total_entity', selector: scE('sensor') }] },
    ],
    item: () => ({ name: '' }),
    head: (x) => [x.name || x.entity || 'Neuer Speicher', x.entity || x.used_entity || ''],
  },
];

class ServerCardEditor extends HTMLElement {
  constructor() { super(); this._config = {}; this._built = false; this._lens = {}; this._openIdx = {}; }

  setConfig(config) {
    this._config = JSON.parse(JSON.stringify(config || {}));
    if (!this._built) this._build(); else this._refresh();
  }

  set hass(hass) {
    this._hass = hass;
    this.querySelectorAll('ha-form').forEach((f) => { f.hass = hass; });
  }

  async _loadHa() {
    if (customElements.get('ha-form') && customElements.get('ha-entity-picker')) return;
    try {
      const helpers = await window.loadCardHelpers();
      const card = await helpers.createCardElement({ type: 'entities', entities: [] });
      await card.constructor.getConfigElement();
    } catch (e) { /* ignorieren */ }
  }

  _label(s) { return SC_LABELS[s.name] || s.title || s.name; }

  async _build() {
    this._built = true;
    await this._loadHa();
    this.innerHTML = `<style>
        .sc-panel { margin-top:8px; display:block; }
        .sc-item { margin:6px 0; border:1px solid var(--divider-color, #555); border-radius:10px; }
        .sc-row { display:flex; align-items:center; gap:6px; padding:6px 8px; }
        .sc-title { flex:1; min-width:0; cursor:pointer; }
        .sc-name { font-size:14px; color:var(--primary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .sc-ent { font-size:12px; color:var(--secondary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .sc-row button { background:none; border:1px solid var(--divider-color, #555); color:var(--primary-text-color); border-radius:6px; width:34px; height:32px; font-size:15px; cursor:pointer; flex:none; }
        .sc-item.open .sc-edit { transform:rotate(180deg); }
        .sc-detail { display:none; padding:0 8px 8px; } .sc-item.open .sc-detail { display:block; }
        .sc-btns { display:flex; justify-content:flex-end; margin:8px 0 0; }
        .sc-btns button, .sc-add { background:none; border:1px solid var(--divider-color, #555); color:var(--primary-text-color); border-radius:6px; padding:4px 12px; font-size:14px; cursor:pointer; }
        .sc-add { margin:8px 0 4px; padding:8px 12px; width:100%; }
        .sc-hint { font-size:12px; color:var(--secondary-text-color); margin:4px 0 8px; }
        .sc-inner { padding:0 4px 8px; }
      </style>
      <div class="sc-main"></div>
      ${SC_LISTS.map((l, li) => `<ha-expansion-panel class="sc-panel" data-li="${li}" outlined>
        <div class="sc-inner"><div class="sc-hint">${l.hint}</div><div class="sc-list"></div>
        ${l.find ? '<button class="sc-add sc-find">Gäste automatisch suchen</button>' : ''}
        <button class="sc-add sc-new">${l.add}</button></div></ha-expansion-panel>`).join('')}
      <div class="sc-hint" style="display:flex;justify-content:space-between;margin-top:12px"><a href="https://github.com/LinnFidelius/server-card/issues/new/choose" target="_blank" rel="noopener" style="color:inherit">Fehler melden oder Wunsch äußern</a><span>Server Card ${SC_VERSION}</span></div>`;
    const main = document.createElement('ha-form');
    main.hass = this._hass;
    main.schema = SC_SCHEMA;
    main.computeLabel = (s) => this._label(s);
    main.addEventListener('value-changed', (e) => {
      e.stopPropagation();
      this._holdEmpty(e.detail.value);
      let v = { ...e.detail.value, type: this._config.type };
      SC_LISTS.forEach((l) => { v = scSet(v, l.path, scGet(this._config, l.path) || []); });
      this._config = v;
      this._fire();
    });
    this._main = main;
    this.querySelector('.sc-main').appendChild(main);
    this.querySelectorAll('.sc-panel').forEach((panel) => {
      const li = +panel.dataset.li, l = SC_LISTS[li];
      panel.querySelector('.sc-new').addEventListener('click', () => {
        const list = [...(scGet(this._config, l.path) || []), l.item()];
        this._config = scSet(this._config, l.path, list);
        this._openIdx[li] = list.length - 1;
        this._renderList(li);
        this._fire();
      });
      const find = panel.querySelector('.sc-find');
      if (find) find.addEventListener('click', () => this._findGuests(li));
    });
    this._refresh();
  }

  // Gäste anhand der Endungen in den Zuständen suchen
  _findGuests(li) {
    const l = SC_LISTS[li];
    const suf = scMerge(SC_DEFAULTS.guests.suffixes, this._config.guests?.suffixes || {});
    const st = this._hass?.states || {};
    const list = [...(scGet(this._config, l.path) || [])];
    const known = new Set(list.map((x) => x.key));
    const re = new RegExp(`^sensor\\.(.+)${suf.status.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
    const found = Object.keys(st).map((e) => e.match(re)?.[1]).filter((k) => k && !known.has(k)
      && st[`sensor.${k}${suf.cpu}`] && st[`sensor.${k}${suf.ram_max}`] && st[`sensor.${k}${suf.status}`]?.state !== 'online');
    found.sort().forEach((k) => {
      const fn = st[`sensor.${k}${suf.status}`]?.attributes?.friendly_name || k;
      list.push({ key: k, name: fn.replace(/\s*Status$/i, '') });
    });
    this._config = scSet(this._config, l.path, list);
    this._renderList(li);
    this._fire();
  }

  _panelHeader(li) {
    const p = this.querySelector(`.sc-panel[data-li="${li}"]`);
    if (p) p.header = `${SC_LISTS[li].title} (${(scGet(this._config, SC_LISTS[li].path) || []).length})`;
  }

  // Leert man ein Feld, bleibt es leer, solange der Cursor darin steht; erst beim Verlassen erscheint wieder der Standardwert
  _holdEmpty(v) {
    const at = (o, q) => q.reduce((x, k) => x?.[k], o);
    const neu = scEmptied(v, this._main.data);
    this._empty = [...(this._empty || []).filter((q) => [undefined, null, ''].includes(at(v, q))), ...neu];
    if (!neu.length) return;
    const el = scActive();
    clearInterval(this._emptyT);
    this._emptyT = setInterval(() => {
      if (this.isConnected && scActive() === el && this._empty.length) return;
      clearInterval(this._emptyT); this._empty = []; this._mainData();
    }, 200);
  }

  _mainData() {
    const d = JSON.parse(JSON.stringify(scMerge(SC_DEFAULTS, this._config)));
    (this._empty || []).forEach((q) => { const par = q.slice(0, -1).reduce((o, k) => o?.[k], d); if (par) delete par[q[q.length - 1]]; });
    this._main.data = d;
  }

  _refresh() {
    if (!this._main) return;
    this._mainData();
    SC_LISTS.forEach((l, li) => {
      const list = scGet(this._config, l.path) || [];
      if (list.length !== this._lens[li]) this._renderList(li);
      else this.querySelectorAll(`.sc-panel[data-li="${li}"] .sc-item`).forEach((it, i) => {
        it.querySelector('ha-form').data = list[i];
        if (it._setHead) it._setHead(list[i]);
      });
      this._panelHeader(li);
    });
  }

  _renderList(li) {
    const l = SC_LISTS[li];
    const box = this.querySelector(`.sc-panel[data-li="${li}"] .sc-list`);
    if (!box) return;
    const list = scGet(this._config, l.path) || [];
    this._lens[li] = list.length;
    box.innerHTML = '';
    list.forEach((x, i) => {
      const item = document.createElement('div');
      item.className = `sc-item${this._openIdx[li] === i ? ' open' : ''}`;
      item.innerHTML = `<div class="sc-row"><div class="sc-title"><div class="sc-name"></div><div class="sc-ent"></div></div>
          <button data-a="up" title="nach oben">&#8593;</button><button data-a="down" title="nach unten">&#8595;</button>
          <button data-a="edit" class="sc-edit" title="bearbeiten">&#9662;</button></div>
        <div class="sc-detail"><div class="sc-btns"><button data-a="del">&#10005; Entfernen</button></div></div>`;
      const setHead = (c) => { const [a, b] = l.head(c || {}); item.querySelector('.sc-name').textContent = a; item.querySelector('.sc-ent').textContent = b; };
      setHead(x);
      item._setHead = setHead;
      const toggle = () => item.classList.toggle('open');
      item.querySelector('.sc-title').addEventListener('click', toggle);
      item.querySelectorAll('button').forEach((b) => b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (b.dataset.a === 'edit') toggle(); else this._move(li, i, b.dataset.a);
      }));
      const f = document.createElement('ha-form');
      f.hass = this._hass;
      f.schema = l.schema;
      f.data = x;
      f.computeLabel = (s) => (s.name === 'kind' ? SC_LABELS.kind_g : s.name === 'name' ? SC_LABELS.name_i
        : s.name === 'status_entity' ? SC_LABELS.status_d : s.name === 'temperature_entity' ? SC_LABELS.temperature_d : this._label(s));
      f.addEventListener('value-changed', (e) => {
        e.stopPropagation();
        const nl = [...(scGet(this._config, l.path) || [])];
        nl[i] = e.detail.value;
        this._config = scSet(this._config, l.path, nl);
        setHead(nl[i]);
        this._fire();
      });
      item.querySelector('.sc-detail').insertBefore(f, item.querySelector('.sc-btns'));
      box.appendChild(item);
    });
    this._openIdx[li] = null;
    this._panelHeader(li);
  }

  _move(li, i, a) {
    const l = SC_LISTS[li];
    const nl = [...(scGet(this._config, l.path) || [])];
    let open = i;
    if (a === 'del') { nl.splice(i, 1); open = null; }
    if (a === 'up' && i > 0) { [nl[i - 1], nl[i]] = [nl[i], nl[i - 1]]; open = i - 1; }
    if (a === 'down' && i < nl.length - 1) { [nl[i + 1], nl[i]] = [nl[i], nl[i + 1]]; open = i + 1; }
    this._config = scSet(this._config, l.path, nl);
    this._openIdx[li] = open;
    this._renderList(li);
    this._fire();
  }

  _fire() {
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: scClean(this._config) }, bubbles: true, composed: true }));
  }
}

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
      return val.map((x) => (scIsObj(x) ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== '' && v !== undefined && v !== null && v !== 'auto')) : x));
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
  window.customCards.push({ type: 'server-card', name: 'Server', description: 'Kompakte Übersicht für Hypervisor (z. B. Proxmox) und NAS', preview: false });
}
console.info(`%c SERVER-CARD %c ${SC_VERSION} `, 'background:#5B9BD5;color:#000;font-weight:bold', 'background:#C6E0B4;color:#000');
