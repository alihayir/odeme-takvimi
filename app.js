'use strict';
/*
 * Ödeme Takvimi — iPhone ana ekran uygulaması (PWA).
 * Pil dostu: arka planda hiçbir şey çalışmaz. Veri yalnızca uygulama açılınca
 * (ve en fazla dakikada bir, ön plana gelince) sunucudan alınır.
 */
(() => {
  const CFG = window.TAKVIM_CONFIG || {};
  const DEMO = new URLSearchParams(location.search).has('demo');
  const COLORS = ['#5b4bff', '#a3338f', '#e5484d', '#f76b15', '#f5b400', '#1f9d6b', '#12a594', '#0090ff', '#d6409f', '#6b7280'];
  const DAY_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7, 10, 14];
  const LS_URL = 'tk_url', LS_TOKEN = 'tk_token', LS_SCALE = 'tk_scale', LS_MODE = 'tk_mode', LS_THEME = 'tk_theme';
  const SCALE_MIN = 80, SCALE_MAX = 130, SCALE_STEP = 5; // yüzde
  const MODES = [['auto', 'Otomatik'], ['light', 'Gündüz'], ['dark', 'Gece']];
  // [kimlik, ad, kısa açıklama, önizleme: arka plan, kart, vurgu]
  const THEMES = [
    ['klasik', 'Klasik', 'Şu anki görünüm', '#f2f2f7', '#ffffff', 'linear-gradient(135deg,#a855f7,#4338ca)'],
    ['aurora', 'Aurora', 'Renkli, cam efektli', 'radial-gradient(circle at 20% 15%,#c4b5fd,transparent 55%),radial-gradient(circle at 85% 30%,#e9d5ff,transparent 50%),#eef0fb', 'rgba(255,255,255,.75)', 'linear-gradient(135deg,#5b4bff,#7a5cf5,#a585f0)'],
    ['neon', 'Neon', 'Koyu, limon yeşili vurgu', '#0b0d12', '#171a22', '#c6f432'],
    ['minimal', 'Minimal', 'Sade siyah-beyaz', '#ffffff', '#ffffff', '#0a0a0a'],
  ];

  // Tema, gece/gündüz ve boyut bu cihazda saklanır; uygulaması index.html'deki tkLook()'ta.
  // Boyut, kök yazı büyüklüğünü değiştirir (tüm ölçüler rem cinsinden olduğu için hepsi orantılı büyür/küçülür).
  const look = () => (window.tkLook ? window.tkLook() : null);
  const currentScale = () => parseFloat(localStorage.getItem(LS_SCALE)) || 1;
  const scalePct = () => Math.min(SCALE_MAX, Math.max(SCALE_MIN, Math.round((currentScale() * 100) / SCALE_STEP) * SCALE_STEP));
  function applyScale(s) { localStorage.setItem(LS_SCALE, String(s)); look(); }
  const currentMode = () => localStorage.getItem(LS_MODE) || 'auto';
  const currentTheme = () => localStorage.getItem(LS_THEME) || 'klasik';

  const $app = document.getElementById('app');
  const $tabbar = document.getElementById('tabbar');
  const $toast = document.getElementById('toast');

  let state = null;
  let tab = 'payments';
  let busy = false;
  let lastLoad = 0;
  let remDraft = null; // ayarlar ekranındaki hatırlatma taslağı
  let subDraft = null; // abonelikler ekranındaki hatırlatma taslağı

  // ------------------------------------------------------------ yardımcılar
  const ICON = {
    refresh: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    bell: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/></svg>',
    chev: '<svg class="chev" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    warn: '<svg viewBox="0 0 24 24"><path d="M12 3 2 20h20L12 3zM12 10v4.5M12 17.5v.01"/></svg>',
    leaf: '<svg viewBox="0 0 24 24"><path d="M5 19c0-8 5-13 15-14-1 10-6 15-14 15M5 19l7-7"/></svg>',
    scan: '<svg viewBox="0 0 24 24"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16"/></svg>',
    card: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 9.5h19"/></svg>',
  };

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (n) => nf.format(Number(n) || 0);
  const utc = (ymd) => new Date(ymd + 'T00:00:00Z');
  const fShort = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const fDay = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', weekday: 'long', timeZone: 'UTC' });
  const fDayShort = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', weekday: 'short', timeZone: 'UTC' });
  const fTime = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const shortDate = (ymd) => fShort.format(utc(ymd));
  const longDate = (ymd) => fDay.format(utc(ymd));
  const midDate = (ymd) => fDayShort.format(utc(ymd));
  const addDays = (ymd, n) => { const d = utc(ymd); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
  const localToday = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

  function parseAmount(raw) {
    let s = String(raw || '').replace(/[^\d.,-]/g, '');
    if (!s) return NaN;
    const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    let int = s, dec = '';
    if (last >= 0 && s.length - last - 1 <= 2) { int = s.slice(0, last); dec = s.slice(last + 1); }
    return parseFloat(int.replace(/[.,]/g, '') + (dec ? '.' + dec : ''));
  }

  function inkOn(hex) {
    const n = parseInt(String(hex).slice(1), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? '#1a1a1a' : '#ffffff';
  }

  const initials = (name) => String(name).split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toLocaleUpperCase('tr-TR');
  // Logo: bankanın alan adından (elle girilmişse o, yoksa gönderen adresinin @ sonrası) favicon.
  const senderDomain = (b) => String((b.senders || [])[0] || '').split('@').pop().trim().toLowerCase();
  const logoDomain = (b) => b.logoDomain || senderDomain(b);
  const badge = (b) => {
    const d = logoDomain(b);
    const style = `--c:${esc(b.color)};--ci:${inkOn(b.color)}`;
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) return `<span class="badge" style="${style}"><i>${esc(initials(b.name))}</i></span>`;
    return `<span class="badge logo" style="${style}"><img src="https://www.google.com/s2/favicons?domain=${esc(d)}&amp;sz=128" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('nologo')"><i>${esc(initials(b.name))}</i></span>`;
  };
  // Alarm adında birden fazla banka denk gelince kullanılan kısa ad (sunucudaki shortNameOf_ ile aynı kural).
  const autoShort = (name) => {
    name = String(name || '').trim();
    if (/^[A-ZÇĞİÖŞÜ0-9]{2,4}$/.test(name)) return name;
    const ini = name.split(/\s+/).flatMap((w) => w.replace(/([a-zçğıöşü])([A-ZÇĞİÖŞÜ])/g, '$1 $2').split(' ')).filter(Boolean)
      .map((w) => w[0]).join('').slice(0, 3);
    return (ini.length > 1 ? ini : ini + 'B').toLocaleUpperCase('tr-TR');
  };
  const bankOf = (st) => state.banks.find((b) => b.id === st.bankId) || { name: st.bankName || 'Banka', color: '#6b7280' };

  // Abonelikler: her ay "day" gününde çekilir; kısa aylarda ayın son günü (sunucudaki nextCharge_ ile aynı kural).
  const chargeIn = (day, y, m) => new Date(Date.UTC(y, m - 1, Math.min(day, new Date(Date.UTC(y, m, 0)).getUTCDate()))).toISOString().slice(0, 10);
  const nextCharge = (sub, ymd) => {
    const [y, m] = ymd.split('-').map(Number), c = chargeIn(sub.day, y, m);
    return c >= ymd ? c : chargeIn(sub.day, y + (m === 12 ? 1 : 0), m === 12 ? 1 : m + 1);
  };
  // Bilinen servislerin logosu kendiliğinden gelsin.
  const SUB_LOGOS = [[/youtube/, 'youtube.com'], [/gemini|google one/, 'gemini.google.com'], [/claude|anthropic/, 'claude.ai'],
    [/chatgpt|openai/, 'openai.com'], [/netflix/, 'netflix.com'], [/spotify/, 'spotify.com'], [/disney/, 'disneyplus.com'],
    [/prime|amazon/, 'primevideo.com'], [/icloud|apple/, 'apple.com'], [/exxen/, 'exxen.com'], [/microsoft|office|xbox/, 'microsoft.com'],
    [/playstation|psn/, 'playstation.com'], [/duolingo/, 'duolingo.com'], [/canva/, 'canva.com'], [/github/, 'github.com']];
  const guessDomain = (name) => (SUB_LOGOS.find(([re]) => re.test(String(name).toLocaleLowerCase('tr-TR'))) || [])[1] || '';
  const subLook = (s) => {
    const bank = state.banks.find((b) => b.id === s.bankId);
    const color = bank ? bank.color : COLORS[[...String(s.name)].reduce((t, c) => t + c.charCodeAt(0), 0) % COLORS.length];
    return { name: s.name, color, senders: [], logoDomain: s.logoDomain || guessDomain(s.name), bank };
  };

  let toastTimer;
  function toast(msg, opts = {}) {
    clearTimeout(toastTimer);
    $toast.className = 'toast' + (opts.error ? ' error' : '');
    $toast.innerHTML = `<span>${esc(msg)}</span>${opts.action ? `<button type="button">${esc(opts.action)}</button>` : ''}`;
    if (opts.action) $toast.querySelector('button').onclick = () => { $toast.classList.remove('show'); opts.onAction(); };
    requestAnimationFrame(() => $toast.classList.add('show'));
    toastTimer = setTimeout(() => $toast.classList.remove('show'), opts.action ? 5000 : 2600);
  }

  // ------------------------------------------------------------ bağlantı
  const conn = {
    url: () => localStorage.getItem(LS_URL) || CFG.apiUrl || '',
    token: () => localStorage.getItem(LS_TOKEN) || '',
    save(url, token) { if (url) localStorage.setItem(LS_URL, url.trim()); localStorage.setItem(LS_TOKEN, token.trim().toUpperCase()); },
    clear() { localStorage.removeItem(LS_TOKEN); localStorage.removeItem(LS_URL); },
  };
  const connected = () => DEMO || (conn.url() && conn.token());

  async function api(action, data = {}) {
    if (DEMO) return demo.call(action, data);
    const res = await fetch(conn.url(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...data, action, token: conn.token() }),
    });
    const j = await res.json();
    if (!j.ok) { const e = new Error(j.error === 'unauthorized' ? 'Uygulama anahtarı geçersiz' : j.error || 'Hata'); e.code = j.error; throw e; }
    return j;
  }

  async function load() {
    if (busy || !connected()) return;
    busy = true; render();
    try {
      state = await api('state');
      lastLoad = Date.now();
    } catch (e) {
      if (e.code === 'unauthorized') { localStorage.removeItem(LS_TOKEN); state = null; }
      toast(e.message || 'Bağlanılamadı', { error: true });
    } finally {
      busy = false; render();
    }
  }

  async function mutate(action, data, okMsg) {
    const res = await api(action, data);
    state = res; lastLoad = Date.now();
    render();
    if (okMsg) toast(okMsg);
    return res;
  }

  // ------------------------------------------------------------ görünümler
  function header(title, eyebrow, right = '') {
    return `<header class="hdr"><div class="hdr-row"><div><p class="eyebrow">${esc(eyebrow)}</p><h1>${esc(title)}</h1></div>${right}</div></header>`;
  }
  const refreshBtn = () => `<button class="icon-btn ${busy ? 'spin' : ''}" data-act="refresh" aria-label="Yenile">${ICON.refresh}</button>`;

  function render() {
    $tabbar.hidden = !connected() || !state;
    $tabbar.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    if (!connected()) { $app.innerHTML = viewConnect(); return; }
    if (!state) { $app.innerHTML = viewSkeleton(); return; }
    $app.innerHTML = tab === 'banks' ? viewBanks() : tab === 'settings' ? viewSettings() : tab === 'subs' ? viewSubs() : viewPayments();
  }

  function viewSkeleton() {
    return header('Ödemeler', 'Yükleniyor…', refreshBtn()) +
      `<main class="content"><div class="sk hero-sk"></div><div class="sk card-sk"></div><div class="sk card-sk"></div></main>`;
  }

  function viewConnect() {
    const url = conn.url();
    return `<main class="connect">
      <img class="logo" src="icons/icon-192.png" alt="">
      <h1>Ödeme Takvimi</h1>
      <p>Kredi kartı ekstrelerin Gmail'den okunur, son ödeme gününden önce alarm kurulur.</p>
      <form data-form="connect">
        <div class="group">
          <label class="row stack"><span>Uygulama anahtarı</span>
            <input name="token" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label>
        </div>
        <details ${url ? '' : 'open'}><summary>API adresi</summary>
          <div class="group"><label class="row stack"><span>Apps Script web uygulaması adresi</span>
            <input name="url" type="url" inputmode="url" value="${esc(url)}" placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="off" spellcheck="false" required></label></div>
        </details>
        <button class="btn primary wide" type="submit">Bağlan</button>
      </form>
      <a class="link" href="?demo">Örnek verilerle göz at</a>
    </main>`;
  }

  function reminderTimes(st) {
    return (state.settings.reminders || [])
      .map((r) => ({ date: addDays(st.dueDate, -r.daysBefore), time: r.time }))
      .map((r) => ({ ...r, past: r.date < state.today }))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }

  function warnings() {
    const out = [];
    state.banks.filter((b) => b.status && b.status.code === 'missing').forEach((b) => {
      out.push(`<div class="banner">${ICON.warn}<div><strong>${esc(b.name)}: son ekstre bulunamadı</strong>Mail gelmemiş olabilir ya da etiketler eşleşmiyor. Bankalar'dan kontrol edebilir veya elle ekleyebilirsin.</div></div>`);
    });
    const recentErr = (state.log || []).find((l) => l.level === 'error' && Date.now() - l.t < 3 * 864e5);
    if (recentErr) out.push(`<div class="banner">${ICON.warn}<div><strong>Okunamayan bir mail var</strong>${esc(recentErr.msg)}</div></div>`);
    return out.join('');
  }

  function viewPayments() {
    const today = state.today;
    const open = state.statements.filter((s) => !s.paid).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const paid = state.statements.filter((s) => s.paid).sort((a, b) => b.dueDate.localeCompare(a.dueDate)).slice(0, 12);
    const total = open.reduce((t, s) => t + Number(s.amount || 0), 0);
    const next = open.find((s) => s.dueDate >= today);
    const rel = (d) => (d < 0 ? `${-d} gün gecikti` : d === 0 ? 'bugün' : d === 1 ? 'yarın' : `${d} gün sonra`);

    const hero = open.length
      ? `<section class="hero"><p>Ödenecek toplam</p><div class="hero-amt">${money(total)}<span> TL</span></div>
          <p class="hero-sub">${open.length} ödeme${next ? ' · en yakını ' + rel(diffDays(today, next.dueDate)) : ''}</p></section>`
      : `<section class="hero calm"><p>Her şey yolunda</p><div class="hero-amt small">Bekleyen ödeme yok</div>
          <p class="hero-sub">Yeni ekstre geldiğinde burada görünecek.</p></section>`;

    return header('Ödemeler', longDate(today), refreshBtn()) + `<main class="content">
      ${warnings()}
      ${hero}
      ${open.length ? `<h2 class="sec">Yaklaşan</h2><div class="stack">${open.map(cardPayment).join('')}</div>` : ''}
      <button class="btn ghost wide" data-act="add-statement">${ICON.plus} Elle ödeme ekle</button>
      ${paid.length ? `<h2 class="sec">Ödenenler</h2><div class="group">${paid.map(rowPaid).join('')}</div>` : ''}
    </main>`;
  }

  function cardPayment(s) {
    const b = bankOf(s), d = diffDays(state.today, s.dueDate);
    const tone = d <= 0 ? 'danger' : d <= 3 ? 'warn' : '';
    const chip = d < 0 ? 'Gecikti' : d === 0 ? 'Bugün' : d === 1 ? 'Yarın' : `${d} gün`;
    const rems = reminderTimes(s).map((r) => `<span class="${r.past ? 'past' : ''}">${shortDate(r.date)} ${r.time}</span>`).join('');
    return `<article class="pay" style="--c:${esc(b.color)}">
      <div class="pay-top">${badge(b)}
        <div class="pay-bank"><strong>${esc(b.name)}</strong><small>Son ödeme · ${midDate(s.dueDate)}</small></div>
        <span class="chip ${tone}">${chip}</span></div>
      <div class="pay-amt">${money(s.amount)}<span> TL</span></div>
      ${rems ? `<div class="pay-rem">${ICON.bell}${rems}</div>` : ''}
      <div class="pay-actions">
        <button class="btn primary" data-act="paid" data-id="${esc(s.id)}">${ICON.check} Ödendi</button>
        <button class="btn soft" data-act="edit-statement" data-id="${esc(s.id)}">Düzenle</button>
      </div>
    </article>`;
  }

  function rowPaid(s) {
    const b = bankOf(s);
    return `<button class="row row-item" data-act="edit-statement" data-id="${esc(s.id)}">${badge(b)}
      <span class="grow"><strong>${esc(b.name)}</strong><small>Son ödeme ${shortDate(s.dueDate)} · ödendi</small></span>
      <span class="amt">${money(s.amount)} TL</span>${ICON.chev}</button>`;
  }

  // ------------------------------------------------------------ abonelikler
  const subRem = () => state.settings.subReminder || { daysBefore: 1, time: '20:00' };
  const subDayText = (n) => (n === 0 ? 'Aynı gün' : `${n} gün önce`);

  function viewSubs() {
    const today = state.today, subs = state.subs || [];
    if (!subDraft) subDraft = { ...subRem() };
    const dirty = subDraft.daysBefore !== subRem().daysBefore || subDraft.time !== subRem().time;
    const list = subs.map((s) => ({ s, next: nextCharge(s, today) })).sort((a, b) => a.next.localeCompare(b.next) || a.s.name.localeCompare(b.s.name, 'tr'));
    const soon = list.filter((x) => diffDays(today, x.next) <= 7), later = list.filter((x) => diffDays(today, x.next) > 7);
    const total = subs.reduce((t, s) => t + (Number(s.amount) || 0), 0);
    const opts = [0, 1, 2, 3, 4, 5, 6, 7].concat([0, 1, 2, 3, 4, 5, 6, 7].includes(subDraft.daysBefore) ? [] : [subDraft.daysBefore])
      .map((n) => `<option value="${n}" ${n === subDraft.daysBefore ? 'selected' : ''}>${subDayText(n)}</option>`).join('');

    return header('Abonelikler', subs.length ? `${subs.length} abonelik` : 'Her ay karttan çekilenler',
      `<button class="icon-btn" data-act="add-sub" aria-label="Abonelik ekle">${ICON.plus}</button>`) + `<main class="content">
      ${subs.length ? '' : `<div class="empty">Henüz abonelik yok.<br>YouTube, Gemini, Claude gibi her ay karttan çekilen ödemeleri ekle; çekimden önce limit açmayı hatırlatayım.</div>`}
      ${soon.length ? `<h2 class="sec">Yaklaşan</h2><div class="stack">${soon.map(cardSub).join('')}</div>` : ''}
      ${later.length ? `<h2 class="sec">Sonra</h2><div class="group">${later.map(rowSub).join('')}</div>` : ''}
      ${total ? `<div class="group"><div class="row"><span>Aylık toplam</span><span class="val">${money(total)} TL</span></div></div>
        <p class="hint" style="margin-top:0">Abonelikler kart ekstrene yansıdığı için Ödemeler'deki toplama eklenmez.</p>` : ''}
      <button class="btn ghost wide" data-act="add-sub">${ICON.plus} Abonelik ekle</button>

      <div class="group-title">Hatırlatma</div>
      <div class="group"><div class="rem-row">
        <select data-subrem="daysBefore" aria-label="Gün">${opts}</select>
        <input type="time" data-subrem="time" value="${esc(subDraft.time)}" aria-label="Saat">
      </div></div>
      <div class="pay-actions" style="margin-top:0"><button class="btn primary" data-act="subrem-save" ${dirty ? '' : 'disabled'}>Kaydet</button></div>
      <p class="hint" style="margin-top:0">Çekimden bu kadar önce, bu saatte alarm çalar. Ekstre alarmlarından ayrı kurulur; bunun için Kestirme otomasyonunun günde iki kez (ör. 10:00 ve 10:01) çalışması gerekir. "Limiti açtım" dediğin ayın alarmı kurulmaz.</p>
    </main>`;
  }

  function subWhen(s, next) {
    const d = diffDays(state.today, next);
    return d === 0 ? 'Bugün' : d === 1 ? 'Yarın' : `${d} gün`;
  }

  function cardSub({ s, next }) {
    const L = subLook(s), done = (s.done || []).includes(next), r = subRem();
    const remDate = addDays(next, -r.daysBefore);
    const d = diffDays(state.today, next);
    return `<article class="pay" style="--c:${esc(L.color)}">
      <div class="pay-top">${badge(L)}
        <div class="pay-bank"><strong>${esc(s.name)}</strong><small>Çekim · ${midDate(next)}</small></div>
        <span class="chip ${done ? 'ok' : d <= 1 ? 'warn' : ''}">${done ? 'Limit açıldı' : subWhen(s, next)}</span></div>
      ${s.amount != null ? `<div class="pay-amt">${money(s.amount)}<span> TL</span></div>` : ''}
      <div class="pay-rem">${done ? '' : `${ICON.bell}<span class="${remDate < state.today ? 'past' : ''}">${shortDate(remDate)} ${esc(r.time)}</span>`}
        ${L.bank ? `${ICON.card}<span>${esc(L.bank.name)}</span>` : ''}</div>
      <div class="pay-actions">
        ${done
          ? `<button class="btn soft" data-act="sub-done" data-id="${esc(s.id)}" data-date="${next}" data-v="0">Geri al</button>`
          : `<button class="btn primary" data-act="sub-done" data-id="${esc(s.id)}" data-date="${next}" data-v="1">${ICON.check} Limiti açtım</button>`}
        <button class="btn soft" data-act="edit-sub" data-id="${esc(s.id)}">Düzenle</button>
      </div>
    </article>`;
  }

  function rowSub({ s, next }) {
    const L = subLook(s);
    return `<button class="row row-item" data-act="edit-sub" data-id="${esc(s.id)}">${badge(L)}
      <span class="grow"><strong>${esc(s.name)}</strong><small>Her ayın ${s.day}. günü · ${shortDate(next)}${L.bank ? ' · ' + esc(L.bank.name) : ''}</small></span>
      ${s.amount != null ? `<span class="amt">${money(s.amount)} TL</span>` : ''}${ICON.chev}</button>`;
  }

  function subSheet(sub) {
    const isNew = !sub;
    const s = sub || { name: '', day: +state.today.slice(8, 10), amount: null, bankId: '', logoDomain: '' };
    const days = Array.from({ length: 31 }, (_, i) => i + 1).map((d) => `<option value="${d}" ${d === s.day ? 'selected' : ''}>${d}</option>`).join('');
    const banks = `<option value="">Seçilmedi</option>` + state.banks.map((b) => `<option value="${esc(b.id)}" ${b.id === s.bankId ? 'selected' : ''}>${esc(b.name)}</option>`).join('');
    openSheet(isNew ? 'Abonelik ekle' : s.name, `<form>
        <div class="group">
          <label class="row"><span>Ad</span><input name="name" value="${esc(s.name)}" placeholder="ör. YouTube Premium" required></label>
          <label class="row"><span>Her ayın</span><select name="day">${days}</select></label>
          <label class="row"><span>Tutar (TL)</span><input name="amount" inputmode="decimal" placeholder="isteğe bağlı" value="${s.amount == null ? '' : esc(money(s.amount))}"></label>
          <label class="row"><span>Kart</span><select name="bankId">${banks}</select></label>
        </div>
        <p class="hint">Aynı servisi birden fazla ekleyebilirsin; alarmda ayırt etmek için adını farklı yaz (ör. Claude (iş), Claude (kişisel)). Dövizle çekilen aboneliklerde yaklaşık TL yaz ya da boş bırak. Ayın 29–31'i seçilirse kısa aylarda ayın son günü sayılır.</p>
        <div class="group"><label class="row stack"><span>Logo için web sitesi <em>· isteğe bağlı</em></span><input name="logoDomain" value="${esc(s.logoDomain || '')}" placeholder="${esc(guessDomain(s.name) || 'ornek.com')}" inputmode="url" autocapitalize="off" spellcheck="false"></label></div>
      </form>`, {
      onSave: async (f) => {
        const raw = f.amount.value.trim(), amount = raw ? parseAmount(raw) : null;
        if (raw && !isFinite(amount)) throw new Error('Geçerli bir tutar gir');
        if (!f.name.value.trim()) throw new Error('Abonelik adı gerekli');
        await mutate('saveSub', { sub: { id: sub?.id, name: f.name.value, day: +f.day.value, amount, bankId: f.bankId.value, logoDomain: f.logoDomain.value } }, 'Abonelik kaydedildi');
      },
      onDelete: isNew ? null : async () => { await mutate('deleteSub', { id: sub.id }, 'Abonelik silindi'); },
      deleteText: 'Aboneliği sil',
    });
  }

  function viewBanks() {
    const tone ={ done: 'ok', scanning: 'accent', missing: 'warn', off: '', idle: '' };
    const rows = state.banks.map((b) => `<button class="row row-item" data-act="edit-bank" data-id="${esc(b.id)}">${badge(b)}
        <span class="grow"><strong>${esc(b.name)}</strong><small>Kesim aralığı ${b.windowStart}–${b.windowEnd} · ${esc((b.senders || []).join(', '))}</small></span>
        ${b.status && b.status.text ? `<span class="chip ${tone[b.status.code] || ''}">${esc(chipText(b.status))}</span>` : ''}${ICON.chev}</button>`).join('');
    return header('Bankalar', `${state.banks.length} banka`, `<button class="icon-btn" data-act="add-bank" aria-label="Banka ekle">${ICON.plus}</button>`) +
      `<main class="content">
        ${state.banks.length ? `<div class="group">${rows}</div>` : `<div class="empty">Henüz banka yok.</div>`}
        <p class="hint">Her banka için mail yalnızca hesap kesim aralığındaki günlerde, 15 dakikada bir aranır. O ayın ekstresi bulununca tarama durur. Sağdaki tarih, bir sonraki taramanın başlayacağı gündür.</p>
        <button class="btn ghost wide" data-act="add-bank">${ICON.plus} Banka ekle</button>
      </main>`;
  }

  function chipText(st) {
    return { done: 'Alındı', scanning: 'Taranıyor', missing: 'Bulunamadı', off: 'Kapalı' }[st.code] || st.text.replace('Sonraki tarama ', '');
  }

  function dayLabel(n) { return n === 0 ? 'Son gün' : `${n} gün önce`; }

  function viewSettings() {
    if (!remDraft) remDraft = JSON.parse(JSON.stringify(state.settings.reminders || []));
    const dirty = JSON.stringify(remDraft) !== JSON.stringify(state.settings.reminders || []);
    const opts = (sel) => DAY_OPTIONS.concat(DAY_OPTIONS.includes(sel) ? [] : [sel]).sort((a, b) => a - b)
      .map((n) => `<option value="${n}" ${n === sel ? 'selected' : ''}>${dayLabel(n)}</option>`).join('');
    const rems = remDraft.map((r, i) => `<div class="rem-row">
        <select data-rem="daysBefore" data-i="${i}" aria-label="Gün">${opts(r.daysBefore)}</select>
        <input type="time" data-rem="time" data-i="${i}" value="${esc(r.time)}" aria-label="Saat">
        <button class="del" data-act="rem-del" data-i="${i}" aria-label="Sil" ${remDraft.length < 2 ? 'disabled' : ''}>${ICON.x}</button></div>`).join('');
    const m = state.meta || {};
    const logs = (state.log || []).slice(0, 8).map((l) => `<div class="log-item"><span class="dot ${l.level === 'error' ? 'error' : ''}"></span>
        <div>${esc(l.msg)}<small>${fTime.format(new Date(l.t))}</small></div></div>`).join('');
    let host = '';
    try { host = DEMO ? 'Demo modu' : new URL(conn.url()).host; } catch (e) { host = conn.url(); }

    return header('Ayarlar', 'Hatırlatma ve tarama') + `<main class="content">
      <div class="group-title">Hatırlatmalar</div>
      <div class="group">${rems}</div>
      <div class="pay-actions" style="margin-top:0">
        <button class="btn primary" data-act="rem-save" ${dirty ? '' : 'disabled'}>Kaydet</button>
        <button class="btn soft" data-act="rem-add" ${remDraft.length >= 6 ? 'disabled' : ''}>${ICON.plus} Ekle</button>
      </div>
      <p class="hint" style="margin-top:0">Alarmları iPhone'daki Kestirme otomasyonu her gün, çalacağı günün sabahı kurar. Otomasyonun saati, en erken hatırlatma saatinden önce olmalı.</p>

      <div class="group-title">Görünüm</div>
      <div class="group">
        <div class="row"><span>Mod</span>
          <div class="seg" role="group" aria-label="Gece/gündüz modu">${MODES.map(([v, n]) =>
            `<button data-act="mode" data-v="${v}" aria-pressed="${currentMode() === v}">${n}</button>`).join('')}</div></div>
      </div>
      <div class="themes">${THEMES.map(([v, n, d, bg, card, acc]) => `<button class="theme-tile" data-act="theme" data-v="${v}" aria-pressed="${currentTheme() === v}">
          <span class="tt-prev" style="background:${bg}"><i style="background:${acc}"></i><b style="background:${card}"></b><b style="background:${card}"></b></span>
          <strong>${n}</strong><small>${d}</small></button>`).join('')}</div>

      <div class="group-title">Boyut</div>
      <div class="group">
        <div class="scale-row">
          <span class="a-small" aria-hidden="true">A</span>
          <input type="range" min="${SCALE_MIN}" max="${SCALE_MAX}" step="${SCALE_STEP}" value="${scalePct()}" data-scale-range aria-label="Görünüm boyutu">
          <span class="a-big" aria-hidden="true">A</span>
        </div>
        <div class="row"><span>Boyut</span><span class="val"><b id="scale-val">%${scalePct()}</b>${scalePct() !== 100 ? ' · <button class="link" data-act="scale-reset">%100\'e dön</button>' : ''}</span></div>
      </div>
      <p class="hint" style="margin-top:0">Kaydırıcıyı bırakınca tüm uygulama bu boyuta geçer.</p>

      <div class="group-title">Tarama</div>
      <div class="group">
        <div class="row"><span>Son tarama</span><span class="val">${m.lastScanAt ? fTime.format(new Date(m.lastScanAt)) : '—'}</span></div>
        <div class="row"><span>Durum</span><span class="val">${m.scanActive ? 'Aktif · 15 dakikada bir' : 'Beklemede'}</span></div>
      </div>
      <button class="btn soft wide" data-act="scan">${ICON.scan} Şimdi tara (son 40 gün)</button>

      ${logs ? `<div class="group-title">Son olaylar</div><div class="group">${logs}</div>` : ''}

      <div class="group-title">Bağlantı</div>
      <div class="group">
        <div class="row"><span>Sunucu</span><span class="val">${esc(host)}</span></div>
        <button class="row" data-act="disconnect" style="color:var(--danger)">${DEMO ? 'Demodan çık' : 'Bağlantıyı kaldır'}</button>
      </div>

      <div class="group"><div class="note">${ICON.leaf}<div>Tüm tarama Google sunucularında yapılır. Telefonun yalnızca bu uygulamayı açtığında ve sabah alarm kurarken bir kez bağlanır.</div></div></div>
    </main>`;
  }

  // ------------------------------------------------------------ alt sayfa
  function openSheet(title, bodyHtml, { onSave, saveText = 'Kaydet', onDelete, deleteText = 'Sil' } = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrap';
    wrap.innerHTML = `<div class="sheet-backdrop"></div>
      <section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <header class="sheet-hdr"><button class="link" data-x type="button">Vazgeç</button><h2>${esc(title)}</h2>
          <button class="link strong" data-save type="button">${esc(saveText)}</button></header>
        <div class="sheet-body">${bodyHtml}${onDelete ? `<button class="btn danger-text wide" data-del type="button">${esc(deleteText)}</button>` : ''}</div>
      </section>`;
    document.body.appendChild(wrap);
    document.body.style.overflow = 'hidden';
    const close = () => {
      wrap.classList.remove('open');
      document.body.style.overflow = '';
      setTimeout(() => wrap.remove(), 300);
    };
    const run = async (fn, btn) => {
      btn.disabled = true;
      try { await fn(wrap.querySelector('form')); close(); }
      catch (e) { toast(e.message || 'Kaydedilemedi', { error: true }); }
      finally { btn.disabled = false; }
    };
    wrap.querySelector('.sheet-backdrop').onclick = close;
    wrap.querySelector('[data-x]').onclick = close;
    wrap.querySelector('[data-save]').onclick = (e) => run(onSave, e.currentTarget);
    if (onDelete) wrap.querySelector('[data-del]').onclick = (e) => { if (confirm('Silinsin mi?')) run(onDelete, e.currentTarget); };
    wrap.querySelector('form')?.addEventListener('submit', (e) => { e.preventDefault(); run(onSave, wrap.querySelector('[data-save]')); });
    requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
    wrap.addEventListener('click', (e) => {
      const sw = e.target.closest('.swatch');
      if (!sw) return;
      wrap.querySelectorAll('.swatch').forEach((x) => x.setAttribute('aria-pressed', String(x === sw)));
      wrap.querySelector('input[name=color]').value = sw.dataset.color;
    });
    return wrap;
  }

  function statementSheet(st) {
    const isNew = !st;
    const s = st || { bankId: state.banks[0]?.id, amount: '', dueDate: addDays(state.today, 10), paid: false };
    const banks = state.banks.map((b) => `<option value="${esc(b.id)}" ${b.id === s.bankId ? 'selected' : ''}>${esc(b.name)}</option>`).join('');
    const source = { mail: 'mailden okundu', pdf: 'PDF ekinden okundu', manual: 'elle eklendi' }[s.source] || '';
    openSheet(isNew ? 'Ödeme ekle' : 'Ödeme', `<form>
        <div class="group">
          <label class="row"><span>Banka</span><select name="bankId">${banks}</select></label>
          <label class="row"><span>Tutar (TL)</span><input name="amount" inputmode="decimal" placeholder="0,00" value="${s.amount === '' ? '' : esc(money(s.amount))}"></label>
          <label class="row"><span>Son ödeme</span><input name="dueDate" type="date" value="${esc(s.dueDate)}"></label>
          <label class="row"><span>Ödendi</span><input name="paid" type="checkbox" class="switch" ${s.paid ? 'checked' : ''}></label>
        </div>
        ${!isNew && source ? `<p class="hint" style="margin-top:6px">${esc(source)}${s.receivedAt ? ' · ' + esc(shortDate(s.receivedAt)) : ''}</p>` : ''}
      </form>`, {
      onSave: async (f) => {
        const amount = parseAmount(f.amount.value);
        if (!isFinite(amount)) throw new Error('Geçerli bir tutar gir');
        await mutate('saveStatement', { statement: { id: st?.id, bankId: f.bankId.value, amount, dueDate: f.dueDate.value, paid: f.paid.checked } }, 'Kaydedildi');
      },
      onDelete: isNew ? null : async () => { await mutate('deleteStatement', { id: st.id }, 'Silindi'); },
      deleteText: 'Kaydı sil',
    });
  }

  function bankSheet(bank) {
    const isNew = !bank;
    const b = bank || { name: '', color: COLORS[0], senders: [], windowStart: 25, windowEnd: 28, amountLabels: ['Ekstre borcu'], dueLabels: ['Son ödeme tarihi'], keyword: 'ekstre', active: true };
    const days = (sel) => Array.from({ length: 31 }, (_, i) => i + 1).map((d) => `<option ${d === +sel ? 'selected' : ''}>${d}</option>`).join('');
    const swatches = COLORS.concat(COLORS.includes(b.color) ? [] : [b.color])
      .map((c) => `<button type="button" class="swatch" style="--c:${c}" data-color="${c}" aria-pressed="${c === b.color}" aria-label="${c}"></button>`).join('');
    openSheet(isNew ? 'Banka ekle' : b.name, `<form>
        <div class="group">
          <label class="row"><span>Banka adı</span><input name="name" value="${esc(b.name)}" placeholder="ör. Yapı Kredi" required></label>
          <label class="row"><span>Kısa ad</span><input name="shortName" value="${esc(b.shortName || '')}" placeholder="${esc(b.name ? autoShort(b.name) : 'YK')}" maxlength="5" autocapitalize="characters" spellcheck="false"></label>
        </div>
        <p class="hint">Aynı saatte birden fazla bankanın alarmı denk gelirse alarm adında bu kısa ad kullanılır (ör. "VB 21.529,07 · EB 46.045,59"). Boş bırakırsan otomatik oluşur.</p>
        <div class="group-title">Renk</div>
        <div class="group"><div class="swatches">${swatches}</div><input type="hidden" name="color" value="${esc(b.color)}"></div>

        <div class="group-title">Mail</div>
        <div class="group">
          <label class="row stack"><span>Gönderen adres(ler)i</span><input name="senders" value="${esc((b.senders || []).join(', '))}" placeholder="ekstre@banka.com.tr" inputmode="email" autocapitalize="off" spellcheck="false"></label>
          <label class="row stack"><span>Anahtar kelime <em>· isteğe bağlı</em></span><input name="keyword" value="${esc(b.keyword || '')}" placeholder="ekstre" autocapitalize="off"></label>
        </div>
        <p class="hint">Birden çok adresi virgülle ayır. Anahtar kelime yazarsan sadece konusunda ya da metninde bu kelime geçen mailler işlenir.</p>

        <div class="group-title">Logo</div>
        <div class="group"><label class="row stack"><span>Logo için web sitesi <em>· isteğe bağlı</em></span><input name="logoDomain" value="${esc(b.logoDomain || '')}" placeholder="${esc(senderDomain(b) || 'banka.com.tr')}" inputmode="url" autocapitalize="off" spellcheck="false"></label></div>
        <p class="hint">Boş bırakırsan logo, gönderen adresindeki alan adından alınır. Logo yanlış çıkarsa bankanın web sitesini yaz (ör. garantibbva.com.tr).</p>

        <div class="group-title">Hesap kesim aralığı</div>
        <div class="group">
          <label class="row"><span>Başlangıç günü</span><select name="windowStart">${days(b.windowStart)}</select></label>
          <label class="row"><span>Bitiş günü</span><select name="windowEnd">${days(b.windowEnd)}</select></label>
        </div>
        <p class="hint">Mail sadece her ayın bu günleri arasında aranır. Bitiş, başlangıçtan küçükse sonraki aya taşar (ör. 30–2).</p>

        <div class="group-title">Mailde aranacak yazılar</div>
        <div class="group">
          <label class="row stack"><span>Borç tutarının etiketi</span><input name="amountLabels" value="${esc((b.amountLabels || []).join(', '))}" placeholder="Ekstre borcu"></label>
          <label class="row stack"><span>Son ödeme tarihinin etiketi</span><input name="dueLabels" value="${esc((b.dueLabels || []).join(', '))}" placeholder="Son ödeme tarihi"></label>
        </div>
        <p class="hint">Mailde ya da PDF'te tutarın / tarihin hemen önünde yazan ifade. Büyük-küçük harf ve Türkçe karakter fark etmez.</p>

        <div class="group"><label class="row"><span>Aktif</span><input name="active" type="checkbox" class="switch" ${b.active !== false ? 'checked' : ''}></label></div>
      </form>`, {
      onSave: async (f) => {
        await mutate('saveBank', {
          bank: {
            id: bank?.id, name: f.name.value, color: f.color.value, senders: f.senders.value, keyword: f.keyword.value, logoDomain: f.logoDomain.value, shortName: f.shortName.value,
            windowStart: +f.windowStart.value, windowEnd: +f.windowEnd.value,
            amountLabels: f.amountLabels.value, dueLabels: f.dueLabels.value, active: f.active.checked,
          },
        }, 'Banka kaydedildi');
      },
      onDelete: isNew ? null : async () => { await mutate('deleteBank', { id: bank.id }, 'Banka silindi'); },
      deleteText: 'Bankayı sil',
    });
  }

  // ------------------------------------------------------------ olaylar
  document.addEventListener('click', async (e) => {
    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) {
      tab = tabBtn.dataset.tab;
      if (tab === 'settings') remDraft = null;
      if (tab === 'subs') subDraft = null;
      render(); window.scrollTo(0, 0);
      return;
    }
    const t = e.target.closest('[data-act]');
    if (!t || t.disabled) return;
    const id = t.dataset.id;
    try {
      switch (t.dataset.act) {
        case 'refresh': await load(); break;
        case 'paid':
          t.disabled = true;
          await mutate('setPaid', { id, paid: true });
          toast('Ödendi olarak işaretlendi', { action: 'Geri al', onAction: () => mutate('setPaid', { id, paid: false }).catch((err) => toast(err.message, { error: true })) });
          break;
        case 'edit-statement': statementSheet(state.statements.find((s) => s.id === id)); break;
        case 'add-statement':
          if (!state.banks.length) { toast('Önce bir banka ekle'); break; }
          statementSheet(null); break;
        case 'edit-bank': bankSheet(state.banks.find((b) => b.id === id)); break;
        case 'add-bank': bankSheet(null); break;
        case 'add-sub': subSheet(null); break;
        case 'edit-sub': subSheet(state.subs.find((s) => s.id === id)); break;
        case 'sub-done': {
          const done = t.dataset.v === '1', date = t.dataset.date;
          t.disabled = true;
          await mutate('setSubDone', { id, date, done });
          if (done) toast('Bu ayın alarmı kurulmayacak', { action: 'Geri al', onAction: () => mutate('setSubDone', { id, date, done: false }).catch((err) => toast(err.message, { error: true })) });
          break;
        }
        case 'subrem-save':
          t.disabled = true;
          await mutate('saveSettings', { settings: { subReminder: subDraft } }, 'Hatırlatma kaydedildi');
          subDraft = null; render();
          break;
        case 'scale-reset':
          applyScale(1);
          render();
          break;
        case 'mode':
          localStorage.setItem(LS_MODE, t.dataset.v); look(); render();
          break;
        case 'theme':
          localStorage.setItem(LS_THEME, t.dataset.v); look(); render();
          break;
        case 'rem-add': remDraft.push({ daysBefore: 3, time: '09:00' }); render(); break;
        case 'rem-del': remDraft.splice(+t.dataset.i, 1); render(); break;
        case 'rem-save':
          t.disabled = true;
          await mutate('saveSettings', { settings: { reminders: remDraft } }, 'Hatırlatmalar kaydedildi');
          remDraft = null; render();
          break;
        case 'scan': {
          t.disabled = true; t.textContent = 'Taranıyor…';
          const r = await mutate('scanNow', {});
          toast(r.scan && r.scan.added ? `${r.scan.added} yeni ekstre bulundu` : 'Yeni ekstre yok');
          break;
        }
        case 'disconnect':
          if (DEMO) { location.href = location.pathname; break; }
          if (!confirm('Bu cihazdaki bağlantı bilgisi silinsin mi?')) break;
          conn.clear(); state = null; render();
          break;
      }
    } catch (err) {
      toast(err.message || 'Bir hata oldu', { error: true });
      render();
    }
  });

  // Boyut kaydırıcısı: sürüklerken sadece yüzde yazısı değişir (parmağın altındaki çubuk oynamasın),
  // bırakınca uygulanır ve kaydedilir.
  document.addEventListener('input', (e) => {
    if (!e.target.matches('[data-scale-range]')) return;
    const v = document.getElementById('scale-val');
    if (v) v.textContent = '%' + e.target.value;
  });

  document.addEventListener('change', (e) => {
    if (e.target.matches('[data-scale-range]')) {
      applyScale(+e.target.value / 100);
      render();
      return;
    }
    const se = e.target.closest('[data-subrem]');
    if (se && subDraft) {
      // Ekstre hatırlatmalarındaki gibi: ekranı yeniden çizmeden (iPhone saat seçicisi kapanmasın).
      if (se.dataset.subrem === 'daysBefore') subDraft.daysBefore = +se.value;
      else if (/^\d{2}:\d{2}$/.test(se.value)) subDraft.time = se.value;
      const btn = document.querySelector('[data-act="subrem-save"]');
      if (btn) btn.disabled = subDraft.daysBefore === subRem().daysBefore && subDraft.time === subRem().time;
      return;
    }
    const el = e.target.closest('[data-rem]');
    if (!el || !remDraft) return;
    const r = remDraft[+el.dataset.i];
    // iPhone saat tekerleği çevrilirken de 'change' gönderir; burada ekranı yeniden çizersek
    // seçici kapanır. Bu yüzden sadece taslağı güncelliyoruz, ekran yeniden çizilmiyor.
    if (el.dataset.rem === 'daysBefore') r.daysBefore = +el.value;
    else if (/^\d{2}:\d{2}$/.test(el.value)) r.time = el.value;
    // Kaydet düğmesini ekranı yeniden çizmeden güncelle.
    const save = document.querySelector('[data-act="rem-save"]');
    if (save) save.disabled = JSON.stringify(remDraft) === JSON.stringify(state.settings.reminders || []);
  });

  document.addEventListener('submit', async (e) => {
    if (e.target.dataset.form !== 'connect') return;
    e.preventDefault();
    const f = e.target;
    const url = f.url.value.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { toast('API adresi script.google.com ile başlamalı', { error: true }); return; }
    conn.save(url, f.token.value);
    state = null;
    await load();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && connected() && Date.now() - lastLoad > 60000) load();
  });

  // ------------------------------------------------------------ demo verisi
  const demo = (() => {
    const today = localToday();
    const db = {
      settings: { reminders: [{ daysBefore: 1, time: '09:00' }, { daysBefore: 0, time: '09:00' }], subReminder: { daysBefore: 1, time: '20:00' } },
      subs: [
        { id: 'sub-yt', name: 'YouTube Premium', day: +addDays(today, 1).slice(8), amount: 79.99, bankId: 'garanti', done: [] },
        { id: 'sub-c1', name: 'Claude (iş)', day: +addDays(today, 5).slice(8), amount: null, bankId: 'enpara', done: [] },
        { id: 'sub-c2', name: 'Claude (kişisel)', day: +addDays(today, 12).slice(8), amount: 900, bankId: 'enpara', done: [] },
        { id: 'sub-gm', name: 'Gemini', day: +addDays(today, 20).slice(8), amount: 719.99, bankId: '', done: [] },
      ],
      banks: [
        { id: 'garanti', name: 'Garanti BBVA', color: '#1f9d6b', senders: ['dekont@garantibbva.com.tr'], windowStart: 28, windowEnd: 30, amountLabels: ['Dönem Borcunuz'], dueLabels: ['Son Ödeme Tarihi'], keyword: 'ekstre', active: true },
        { id: 'vakifbank', name: 'VakıfBank', color: '#f5b400', senders: ['kkm.ekstre@vakifbank.com.tr'], windowStart: 27, windowEnd: 29, amountLabels: ['Toplam Borç Bakiyesi'], dueLabels: ['Son Ödeme Tarihi'], keyword: '', active: true },
        { id: 'enpara', name: 'Enpara', color: '#a3338f', senders: ['enpara@enpara.com'], windowStart: 26, windowEnd: 28, amountLabels: ['Ekstre borcu'], dueLabels: ['Son ödeme tarihi'], keyword: 'ekstre', active: true },
      ],
      statements: [
        { id: 'enpara-1', bankId: 'enpara', amount: 46045.59, dueDate: addDays(today, 3), receivedAt: addDays(today, -6), source: 'mail', paid: false },
        { id: 'vakif-1', bankId: 'vakifbank', amount: 21529.07, dueDate: addDays(today, 3), receivedAt: addDays(today, -6), source: 'mail', paid: false },
        { id: 'garanti-1', bankId: 'garanti', amount: 3641.48, dueDate: addDays(today, 4), receivedAt: addDays(today, -6), source: 'pdf', paid: false },
        { id: 'enpara-0', bankId: 'enpara', amount: 38210.4, dueDate: addDays(today, -27), receivedAt: addDays(today, -37), source: 'mail', paid: true },
        { id: 'garanti-0', bankId: 'garanti', amount: 5120.0, dueDate: addDays(today, -26), receivedAt: addDays(today, -36), source: 'pdf', paid: true },
      ],
      log: [
        { t: Date.now() - 6 * 864e5, level: 'ok', msg: 'Garanti BBVA: 3.641,48 TL, son ödeme ' + shortDate(addDays(today, 4)) },
        { t: Date.now() - 6 * 864e5 - 3e6, level: 'ok', msg: 'VakıfBank: 21.529,07 TL, son ödeme ' + shortDate(addDays(today, 3)) },
        { t: Date.now() - 6 * 864e5 - 9e6, level: 'ok', msg: 'Enpara: 46.045,59 TL, son ödeme ' + shortDate(addDays(today, 3)) },
      ],
    };
    const snapshot = () => JSON.parse(JSON.stringify({
      ok: true, today, settings: db.settings, statements: db.statements, log: db.log, subs: db.subs,
      banks: db.banks.map((b) => ({ ...b, status: b.active ? { code: 'idle', text: 'Sonraki tarama ' + b.windowStart + ' ' + fShort.format(utc(today)).split(' ')[1] } : { code: 'off', text: 'Kapalı' } })),
      meta: { lastScanAt: Date.now() - 6 * 864e5, scanActive: false },
    }));
    const wait = () => new Promise((r) => setTimeout(r, 250));
    return {
      async call(action, d) {
        await wait();
        if (action === 'setPaid') db.statements.find((s) => s.id === d.id).paid = d.paid;
        if (action === 'saveSettings' && d.settings.reminders) db.settings.reminders = d.settings.reminders.slice().sort((a, b) => b.daysBefore - a.daysBefore);
        if (action === 'saveSettings' && d.settings.subReminder) db.settings.subReminder = { ...d.settings.subReminder };
        if (action === 'saveSub') {
          const s = d.sub, ex = db.subs.find((x) => x.id === s.id);
          if (!String(s.name).trim()) throw new Error('Abonelik adı gerekli');
          if (ex) Object.assign(ex, s); else db.subs.push({ ...s, id: 'sub-' + Date.now(), done: [] });
        }
        if (action === 'deleteSub') db.subs = db.subs.filter((s) => s.id !== d.id);
        if (action === 'setSubDone') {
          const s = db.subs.find((x) => x.id === d.id);
          s.done = s.done.filter((x) => x !== d.date).concat(d.done ? [d.date] : []);
        }
        if (action === 'deleteStatement') db.statements = db.statements.filter((s) => s.id !== d.id);
        if (action === 'deleteBank') db.banks = db.banks.filter((b) => b.id !== d.id);
        if (action === 'saveStatement') {
          const s = d.statement, ex = db.statements.find((x) => x.id === s.id);
          if (ex) Object.assign(ex, s); else db.statements.push({ ...s, id: 'm' + Date.now(), source: 'manual', receivedAt: today });
        }
        if (action === 'saveBank') {
          const b = d.bank, toList = (v) => String(v).split(',').map((x) => x.trim()).filter(Boolean);
          const clean = { ...b, senders: toList(b.senders), amountLabels: toList(b.amountLabels), dueLabels: toList(b.dueLabels) };
          if (!clean.name.trim()) throw new Error('Banka adı gerekli');
          const i = db.banks.findIndex((x) => x.id === b.id);
          if (i >= 0) db.banks[i] = clean; else db.banks.push({ ...clean, id: 'b' + Date.now() });
        }
        const s = snapshot();
        if (action === 'scanNow') s.scan = { added: 0, scanned: db.banks.map((b) => b.name) };
        return s;
      },
    };
  })();

  // ------------------------------------------------------------ başlat
  render();
  load();
})();
