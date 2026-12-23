import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import * as config from './config.js';

const { SUPABASE_URL, SUPABASE_ANON_KEY, APP_NAME, TRAINER_NAME } = config;
// Optional settings: older config.js files may not have them.
const ROUND_TO_KG = Number(config.ROUND_TO_KG) > 0 ? Number(config.ROUND_TO_KG) : 2.5;
// Plates in the gym, heaviest first, and the bars to choose from.
const PLATES_KG = (Array.isArray(config.PLATES_KG) && config.PLATES_KG.length ? config.PLATES_KG : [20, 15, 10, 5, 2.5, 1.25])
  .map(Number).filter((n) => n > 0).sort((a, b) => b - a);
const BARS_KG = [20, 15];
const LATE_CANCEL_HOURS = Number(config.LATE_CANCEL_HOURS) >= 0 && config.LATE_CANCEL_HOURS != null ? Number(config.LATE_CANCEL_HOURS) : 24;

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

const $app = document.getElementById('app');
const configured = !SUPABASE_URL.includes('YOUR-PROJECT') && !SUPABASE_ANON_KEY.startsWith('YOUR-');
const sb = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

const state = {
  session: null,
  isTrainer: false,
  me: null,            // client row when a client is signed in
  clients: [],         // trainer: all clients
  selectedId: null,    // trainer: client being viewed
  view: 'client',      // trainer: 'client', 'library', 'notices', 'calendar' or 'community'
  library: [],         // exercise library (both roles)
  lifting: true,       // false until the database has the lifting tables
  notices: null,       // notice board posts; null until/unless the table exists
  health: null,        // client: their health form ({} = not filled in); null until the table exists
  healthByClient: null, // trainer: client id -> { birthday, screening… }
  editHealth: false,   // client: updating their health form
  community: null,     // Team wins: client { member } / trainer { members }; null until the tables exist
  sessions: null,      // booked sessions; null until/unless the table exists
  cal: { month: null, day: null }, // calendar position (first of month, 'YYYY-MM-DD')
  activeWorkout: null, // client: id of the workout open in "Start workout" mode
  activeProgram: null, // client: id of the program overview being shown
  myPrograms: null,    // client: their programs (null when the database has none yet)
  tab: 'workouts',
  chatChannel: null,
  inboxChannel: null,
  unread: new Set(),   // trainer: client ids with unseen messages
};
const ui = {};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

// Builds DOM elements. Text is always inserted as text, never as HTML.
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

// replaceChildren() would print null as text, so drop empty slots first.
const fill = (el, ...nodes) => { el.replaceChildren(...nodes.flat(Infinity).filter((n) => n != null && n !== false)); return el; };
const mount = (...nodes) => fill($app, ...nodes);
// Client pages also get the page bar along the bottom.
const mountClient = (...nodes) => mount(...nodes, clientNav());
const field = (label, input, hint) =>
  h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input, hint ? h('span', { class: 'muted small' }, hint) : null);

function toast(message, isError = false) {
  // One message at a time: a new one replaces any still showing.
  document.querySelectorAll('.toast').forEach((old) => old.remove());
  const t = h('div', { class: 'toast' + (isError ? ' error' : ''), role: 'status' }, message);
  document.body.append(t);
  setTimeout(() => t.remove(), isError ? 6000 : 3500);
}

function today() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
const formatDate = (iso) =>
  new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const formatDateTime = (ts) =>
  new Date(ts).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const goalsBox = (label, text) => h('div', { class: 'goals' }, h('p', { class: 'eyebrow' }, label), h('p', {}, text));
const firstName = (name) => (name || '').trim().split(/\s+/)[0] || 'there';
// "Amy", "Amy and Lily", "Amy, Lily and Jo".
const listText = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] || '');
const clientName = (id) => state.clients.find((c) => c.id === id)?.full_name || 'a client';

// altSubmitLabel adds a second, outlined submit button; onSubmit is then
// called with 'alt' when that one was pressed and 'primary' otherwise.
function openDialog({ title, fields, submitLabel = 'Save', altSubmitLabel, cancelLabel = 'Cancel', onSubmit, extra, wide, danger }) {
  const dlg = h('dialog', { class: 'dialog' + (wide ? ' wide' : '') });
  const err = h('p', { class: 'error', role: 'alert' });
  const save = h('button', { type: 'submit', class: danger ? 'btn danger' : 'btn primary', 'data-action': 'primary' }, submitLabel);
  const alt = altSubmitLabel ? h('button', { type: 'submit', class: 'btn', 'data-action': 'alt' }, altSubmitLabel) : null;
  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      const action = e.submitter?.dataset.action || 'primary';
      save.disabled = true;
      if (alt) alt.disabled = true;
      err.textContent = '';
      try {
        const problem = await onSubmit(action);
        if (problem) err.textContent = problem;
        else dlg.close();
      } catch (x) {
        err.textContent = x.message || String(x);
      } finally {
        save.disabled = false;
        if (alt) alt.disabled = false;
      }
    },
  },
    h('h2', {}, title),
    fields,
    err,
    h('div', { class: 'dialog-actions' },
      extra || h('span'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => dlg.close() }, cancelLabel),
        alt,
        save)));
  dlg.append(form);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

function tabs(items, onChange) {
  return h('div', { class: 'tabs', role: 'tablist' },
    items.map(([key, label]) =>
      h('button', {
        class: 'tab' + (state.tab === key ? ' active' : ''),
        role: 'tab',
        'aria-selected': String(state.tab === key),
        onclick: () => { if (state.tab !== key) { state.tab = key; onChange(); } },
      }, label)));
}

// The client's pages, always along the bottom of the screen. Leaving a
// workout this way keeps what they've entered (it's saved on the device).
function clientNav() {
  const items = [
    ['home', 'home', 'Home', unseenNotices()],
    ['calendar', 'calendar', 'Calendar'],
    ['program', 'dumbbell', 'Program'],
    ['progress', 'chart', 'Progress'],
    ['chat', 'chat', 'Chat'],
  ];
  const inside = state.activeWorkout || state.activeProgram;
  return h('nav', { class: 'bottom-nav', role: 'tablist', 'aria-label': 'Pages' },
    items.map(([key, iconName, label, dot]) => {
      const active = !inside && state.tab === key;
      return h('button', {
        class: 'bottom-tab' + (active ? ' active' : ''),
        role: 'tab',
        'aria-selected': String(active),
        onclick: () => {
          state.tab = key;
          const leavePage = state.leavePage;
          state.leavePage = null;
          if (leavePage) return leavePage();
          state.activeWorkout = null;
          state.activeProgram = null;
          renderClientApp();
        },
      }, icon(iconName), h('span', {}, label), dot ? h('span', { class: 'dot', title: 'New post' }) : null);
    }));
}

function header() {
  return h('header', { class: 'topbar' },
    h('div', { class: 'brand' }, h('img', { src: 'icon.svg', alt: '', width: '28', height: '28' }), APP_NAME),
    h('div', { class: 'topbar-right' },
      h('span', { class: 'muted small hide-narrow' }, state.session.user.email),
      h('button', { class: 'btn ghost small', onclick: async () => { await flushPendingSaves(); sb.auth.signOut(); } }, 'Sign out')));
}

function closeChat() {
  if (state.chatChannel) { sb.removeChannel(state.chatChannel); state.chatChannel = null; }
}
function cleanupChannels() {
  closeChat();
  if (state.inboxChannel) { sb.removeChannel(state.inboxChannel); state.inboxChannel = null; }
}

// ---------------------------------------------------------------------------
// Sign in / routing
// ---------------------------------------------------------------------------

function friendlyAuthError(error) {
  const msg = error?.message || '';
  if (/database error|not been invited/i.test(msg)) return "That email isn't registered yet. Ask your trainer to add you, then try again.";
  if (/rate limit|too many|seconds/i.test(msg)) return 'Too many sign-in emails were requested. Please wait a few minutes and try again.';
  return msg || 'Something went wrong. Please try again.';
}

function renderSetupNeeded() {
  mount(h('main', { class: 'center' }, h('div', { class: 'card narrow' },
    h('h1', {}, `${APP_NAME} needs setting up`),
    h('p', {}, 'Add your Supabase project URL and key to config.js. The README explains each step.'))));
}

// Sign in without a password: we email a link AND a code. The code matters
// on iPhones, where an app saved to the home screen has its own sign-in,
// separate from Safari (where email links open).
function renderLogin() {
  // Remember who's mid-sign-in for an hour, in case the phone reloads the
  // page while they switch to their email.
  let pending = null;
  try {
    const saved = JSON.parse(localStorage.getItem('empt:login-email') || 'null');
    if (saved && Date.now() - saved.at < 3600e3) pending = saved.email;
  } catch { /* no storage: start fresh */ }
  const remember_ = (address) => {
    try {
      if (address) localStorage.setItem('empt:login-email', JSON.stringify({ email: address, at: Date.now() }));
      else localStorage.removeItem('empt:login-email');
    } catch { /* ignore */ }
  };
  const brand = () => [
    h('div', { class: 'login-brand brand' }, h('img', { src: 'icon.svg', alt: '', width: '32', height: '32' }), APP_NAME),
    h('p', { class: 'eyebrow' }, 'Personal training'),
  ];

  async function send(address, status, btn) {
    btn.disabled = true;
    status.className = 'muted';
    status.textContent = 'Sending…';
    const { error } = await sb.auth.signInWithOtp({
      email: address,
      options: { emailRedirectTo: location.origin + location.pathname },
    });
    btn.disabled = false;
    if (error) {
      status.className = 'error';
      status.textContent = friendlyAuthError(error);
      return false;
    }
    status.textContent = '';
    return true;
  }

  function askEmail() {
    const email = h('input', { type: 'email', id: 'email', required: true, placeholder: 'you@example.com', autocomplete: 'email', value: pending || '' });
    const status = h('p', { class: 'muted', 'aria-live': 'polite' });
    const btn = h('button', { type: 'submit', class: 'btn primary block' }, 'Email me a sign-in code');
    mount(h('main', { class: 'center' }, h('form', {
      class: 'narrow login',
      onsubmit: async (e) => {
        e.preventDefault();
        const address = email.value.trim().toLowerCase();
        if (await send(address, status, btn)) { pending = address; remember_(address); askCode(); }
      },
    },
      brand(),
      h('h1', { class: 'display' }, 'Your training, ', h('em', {}, 'personalised'), '.'),
      h('p', { class: 'lead' }, `Sign in to see your workouts and chat with ${TRAINER_NAME}. No password needed.`),
      field('Email', email),
      btn,
      status,
      h('p', { class: 'muted small login-foot' }, h('a', { href: 'privacy.html' }, 'How your information is looked after')))));
  }

  function askCode() {
    const code = h('input', {
      id: 'code', required: true, inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '14',
      placeholder: '123456', class: 'code-input', 'aria-describedby': 'code-help',
    });
    const status = h('p', { class: 'muted', 'aria-live': 'polite' });
    const btn = h('button', { type: 'submit', class: 'btn primary block' }, 'Sign in');
    const resend = h('button', {
      type: 'button', class: 'btn ghost small',
      onclick: async () => { if (await send(pending, status, resend)) { status.className = 'muted'; status.textContent = 'A new code is on its way.'; } },
    }, 'Send a new code');
    mount(h('main', { class: 'center' }, h('form', {
      class: 'narrow login',
      onsubmit: async (e) => {
        e.preventDefault();
        // Codes are pasted or typed with spaces sometimes: keep just the digits.
        const token = code.value.replace(/\D/g, '');
        if (token.length < 6 || token.length > 10) {
          status.className = 'error';
          status.textContent = 'The code is the 6-digit number in the email.';
          return;
        }
        btn.disabled = true;
        status.className = 'muted';
        status.textContent = 'Checking…';
        const { error } = await sb.auth.verifyOtp({ email: pending, token, type: 'email' });
        btn.disabled = false;
        if (error) {
          status.className = 'error';
          status.textContent = /expired|invalid/i.test(error.message)
            ? 'That code didn’t work. Check the numbers, or send a new code (each one only lasts a little while).'
            : friendlyAuthError(error);
          return;
        }
        remember_(null);
        status.textContent = 'Signed in!';
      },
    },
      brand(),
      h('h1', { class: 'display' }, 'Check your ', h('em', {}, 'email')),
      h('p', { class: 'lead' }, `We’ve sent a sign-in email to ${pending}.`),
      h('p', { id: 'code-help', class: 'muted small' }, 'Type the code from the email here. (Or tap the link in the email, if you’re on the same device and not using the app from your home screen.)'),
      field('Sign-in code', code),
      btn,
      status,
      h('div', { class: 'row-between login-more' },
        h('button', { type: 'button', class: 'btn ghost small', onclick: () => { pending = null; remember_(null); askEmail(); } }, 'Use a different email'),
        resend))));
    code.focus();
  }

  if (pending) askCode(); else askEmail();
}

function renderNotLinked() {
  mount(header(), h('main', { class: 'center' }, h('div', { class: 'card narrow' },
    h('h1', {}, 'Almost there'),
    h('p', {}, `You're signed in as ${state.session.user.email}, but that email isn't linked to a client profile. Ask ${TRAINER_NAME} to check the email they added for you.`))));
}

function renderError(error) {
  mount(h('main', { class: 'center' }, h('div', { class: 'card narrow' },
    h('h1', {}, 'Something went wrong'),
    h('p', { class: 'error' }, error.message || String(error)),
    h('button', { class: 'btn ghost', onclick: () => location.reload() }, 'Try again'),
    ' ',
    h('button', { class: 'btn ghost', onclick: () => sb.auth.signOut() }, 'Sign out'))));
}

async function route(session) {
  cleanupChannels();
  state.session = session;
  state.selectedId = null;
  state.view = 'client';
  state.activeWorkout = null;
  state.unread.clear();
  state.tab = 'workouts';
  if (!session) return renderLogin();

  mount(h('main', { class: 'center' }, h('p', { class: 'muted' }, 'Loading…')));
  const { data: isTrainer, error } = await sb.rpc('is_trainer');
  if (error) return renderError(error);
  state.isTrainer = !!isTrainer;
  if (state.isTrainer) return startTrainer();

  const { data: me, error: meError } = await sb.from('clients').select('*').maybeSingle();
  if (meError) return renderError(meError);
  if (!me) return renderNotLinked();
  state.me = me;
  state.tab = 'home';
  markSeen();
  await Promise.all([loadLibrary(), loadNotices(), loadSessions(me.id), loadPrograms(me.id).then((p) => { state.myPrograms = p; }), loadCommunity(), loadMyHealth()]);
  renderClientApp();
}

// Tell the trainer when this client last opened the app (at most every 10 min).
let lastMarked = 0;
function markSeen() {
  if (!state.me || Date.now() - lastMarked < 6e5) return;
  lastMarked = Date.now();
  sb.rpc('mark_seen').then(() => {}, () => {});
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') markSeen(); });

// ---------------------------------------------------------------------------
// Trainer
// ---------------------------------------------------------------------------

async function loadClients() {
  const [{ data, error }, pay, logins] = await Promise.all([
    sb.from('clients').select('*').order('full_name'),
    // How each client pays. Stored with the private consult notes, so only
    // the trainer can ever read it. null = that column isn't in the database yet.
    sb.from('client_notes').select('client_id,payment_method,health_seen_at'),
    // Extra logins (e.g. a parent's email). null = that table isn't there yet.
    sb.from('client_logins').select('client_id,email'),
  ]);
  if (error) { toast(error.message, true); return; }
  state.clients = data;
  state.payMethods = pay.error ? null : new Map(pay.data.map((r) => [r.client_id, r.payment_method]));
  state.extraLogins = logins.error ? null : new Map(logins.data.map((r) => [r.client_id, r.email]));
  state.healthSeen = pay.error ? new Map() : new Map(pay.data.map((r) => [r.client_id, r.health_seen_at]));
}

// How a client pays (trainer only). Keys are stored; labels can change.
const PAY_METHODS = [
  ['ezidebit', 'Ezidebit'],
  ['stripe', 'Stripe (in the app)'],
  ['transfer', 'Bank transfer'],
  ['other', 'Other'],
];
const payLabel = (clientId) => {
  const key = state.payMethods?.get(clientId);
  return key ? `Pays by ${PAY_METHODS.find(([k]) => k === key)?.[1] || key}` : null;
};

async function startTrainer() {
  await Promise.all([loadClients(), loadLibrary(), loadNotices(), loadSessions(), loadCommunity(), loadHealthSummary()]);
  await Promise.all([loadOverview(), loadExerciseRequests()]);
  state.view = 'today';
  // Hear about new client messages anywhere in the app.
  state.inboxChannel = sb.channel(`inbox-${Date.now()}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: m }) => {
      if (m.sender !== 'client') return;
      // A client cancelling a session posts a chat message (see cancel_session).
      const cancelled = m.body.startsWith("I've cancelled my session");
      if (cancelled && state.sessions) {
        loadSessions().then(() => {
          renderClientList();
          if (state.view === 'calendar' || (state.view === 'client' && state.tab === 'sessions')) renderPanel();
        });
      }
      state.overview?.lastMsg.set(m.client_id, m);
      if (state.selectedId === m.client_id && state.tab === 'chat') { renderClientList(); return; }
      state.unread.add(m.client_id);
      renderClientList();
      toast(cancelled ? `${clientName(m.client_id)} cancelled a session. See their chat for details.` : `New message from ${clientName(m.client_id)}`);
    })
    .subscribe();
  renderTrainerApp();
}

function renderTrainerApp() {
  ui.list = h('nav', { class: 'client-list', 'aria-label': 'Clients' });
  ui.panel = h('section', { class: 'panel' });
  ui.layout = h('div', { class: 'layout' },
    h('aside', { class: 'sidebar' },
      ui.libNav = h('nav', { class: 'client-list sidebar-nav', 'aria-label': 'Library' }),
      h('div', { class: 'sidebar-head' },
        h('h2', { class: 'eyebrow' }, 'Clients'),
        h('button', { class: 'btn primary small', onclick: () => openClientDialog() }, '+ New client')),
      h('div', { class: 'client-tools' },
        h('input', {
          type: 'search', placeholder: 'Search clients', 'aria-label': 'Search clients', value: state.clientQuery || '',
          oninput: (e) => { state.clientQuery = e.target.value; renderClientList(); },
        }),
        ui.clientFilter = h('select', {
          'aria-label': 'Show clients',
          onchange: (e) => { remember('client-filter', e.target.value); renderClientList(); },
        })),
      ui.list),
    ui.panel);
  ui.trainerNav = h('nav', { class: 'bottom-nav trainer-nav', 'aria-label': 'Pages' });
  mount(header(), ui.layout, ui.trainerNav);
  renderClientList();
  renderPanel();
}

// Phones: the trainer's pages along the bottom of the screen (on a computer
// they're in the sidebar).
function renderTrainerNav() {
  if (!ui.trainerNav) return;
  const go = (view) => { flushPendingSaves(); state.view = view; state.selectedId = null; renderClientList(); renderPanel(); window.scrollTo(0, 0); };
  const items = [
    ['today', 'sun', 'Today'],
    ['client', 'people', 'Clients', state.unread?.size > 0],
    state.sessions ? ['calendar', 'calendar', 'Calendar'] : null,
    state.lifting ? ['library', 'dumbbell', 'Exercises'] : null,
    state.community ? ['community', 'trophy', 'Team wins'] : state.notices ? ['notices', 'megaphone', 'Notices'] : null,
  ].filter(Boolean);
  fill(ui.trainerNav, items.map(([view, iconName, label, dot]) => {
    const active = state.view === view;
    return h('button', { class: 'bottom-tab' + (active ? ' active' : ''), 'aria-current': active ? 'page' : null, onclick: () => go(view) },
      icon(iconName), h('span', {}, label), dot ? h('span', { class: 'dot', title: 'Unread messages' }) : null);
  }));
}

function renderClientList() {
  ui.layout.classList.toggle('has-selection', !!state.selectedId || state.view !== 'client');
  renderTrainerNav();
  const navItem = (view, iconName, title, detail, active = state.view === view) => h('button', {
    class: 'client-item nav-item' + (active ? ' active' : ''),
    onclick: () => { flushPendingSaves(); state.view = view; state.selectedId = null; renderClientList(); renderPanel(); },
  }, h('span', { class: 'nav-icon' }, icon(iconName)),
    h('span', { class: 'nav-text' }, h('span', { class: 'client-name' }, title), h('span', { class: 'muted small' }, detail)));
  const needing = state.overview ? state.clients.filter((c) => clientAttention(c, clientSummary(c)).length).length : 0;
  fill(ui.libNav,
    navItem('today', 'sun', 'Today', needing ? `${plural(needing, 'client')} need${needing === 1 ? 's' : ''} you` : 'All caught up', state.view === 'today'),
    state.lifting ? navItem('library', 'dumbbell', 'Exercise library', state.exRequests?.length ? `${plural(state.exRequests.length, 'new exercise')} to check` : plural(state.library.length, 'exercise')) : null,
    state.sessions ? navItem('calendar', 'calendar', 'Calendar', upcomingLabel(state.sessions)) : null,
    state.notices ? navItem('notices', 'megaphone', 'Notice board', plural(state.notices.length, 'post')) : null,
    state.community ? navItem('community', 'trophy', 'Team wins', `${state.community.members.size} sharing`) : null);
  ui.libNav.hidden = !ui.libNav.children.length;
  if (!state.clients.length) {
    ui.list.replaceChildren(h('p', { class: 'muted pad' }, 'No clients yet. Tap "+ New client" to start their consult notes.'));
    return;
  }
  // Which clients show (remembered on this device). A search looks through everyone.
  const q = (state.clientQuery || '').trim().toLowerCase();
  const all = state.clients.map((c) => {
    const s = clientSummary(c);
    return { c, s, attention: clientAttention(c, s) };
  });
  const FILTERS = [
    ['active', 'Active', (r) => clientStage(r.c) === 'active'],
    ['attention', 'Needs you', (r) => r.attention.length > 0],
    ['new', 'Not opened yet', (r) => clientStage(r.c) === 'new'],
    ['none', 'No app login', (r) => clientStage(r.c) === 'none'],
    ['all', 'All clients', () => true],
  ];
  let filter = remember('client-filter') || 'active';
  if (!FILTERS.some(([k]) => k === filter)) filter = 'active';
  if (ui.clientFilter) fill(ui.clientFilter, FILTERS.map(([k, label, test]) => h('option', { value: k, selected: k === filter || null }, `${label} (${all.filter(test).length})`)));
  const test = FILTERS.find(([k]) => k === filter)[2];
  const rows = all.filter((r) => (q ? r.c.full_name.toLowerCase().includes(q) || (r.c.email || '').toLowerCase().includes(q) : test(r)));
  if (filter === 'attention' && !q) rows.sort((a, b) => b.attention.length - a.attention.length || a.c.full_name.localeCompare(b.c.full_name));
  ui.list.replaceChildren(...(rows.length ? rows.map(({ c, s, attention }) =>
    h('button', {
      class: 'client-item' + (c.id === state.selectedId ? ' active' : ''),
      onclick: () => selectClient(c.id),
    },
      h('span', { class: 'client-name' }, c.full_name, state.unread.has(c.id) ? h('span', { class: 'dot', title: 'New message' }) : null),
      h('span', { class: 'muted small' }, clientStatus(c, s)),
      clientFlags(c, s, attention))) : [h('p', { class: 'muted pad' }, q ? `No clients match "${state.clientQuery}".` : filter === 'attention' ? 'Nobody needs you right now.' : 'No clients here.')]));
}

// active: has opened the app · new: has a login but hasn't opened it · none: no login.
function clientStage(c) {
  if (!c.email) return 'none';
  return c.last_seen_at === null ? 'new' : 'active';
}

// Small terracotta notes under a client's name.
function clientFlags(c, s, attention) {
  const flags = [
    s?.nextBirthday === today() ? 'Birthday today' : null,
    ...(attention || []).map(([label]) => (label.startsWith('Health check') ? 'Health check' : label)),
  ].filter(Boolean);
  return flags.length ? h('span', { class: 'client-flags' }, flags.join(' · ')) : null;
}

function selectClient(id) {
  const c = state.clients.find((x) => x.id === id);
  state.view = 'client';
  state.selectedId = id;
  state.tab = state.unread.has(id) ? 'chat' : c?.email ? 'workouts' : 'notes';
  renderClientList();
  renderPanel();
}

// Autosaving fields register a flush function here, so switching client,
// tab or page never loses what was just typed.
const pendingSaves = new Set();
function flushPendingSaves() {
  return Promise.all([...pendingSaves].map((flush) => flush()));
}
window.addEventListener('beforeunload', (e) => {
  if (!pendingSaves.size) return;
  flushPendingSaves();
  e.preventDefault();
});

function autosaver(save, statusEl) {
  let timer = null;
  let running = Promise.resolve();
  const flush = () => {
    if (!timer) return running;
    clearTimeout(timer);
    timer = null;
    pendingSaves.delete(flush);
    statusEl.textContent = 'Saving…';
    running = running.then(save).then(
      () => { statusEl.textContent = `Saved ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`; },
      (err) => { statusEl.textContent = 'Not saved'; toast(`Couldn't save: ${err.message}`, true); });
    return running;
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(flush, 800);
    pendingSaves.add(flush);
    statusEl.textContent = 'Editing…';
  };
  return { schedule, flush };
}

function renderPanel() {
  closeChat();
  flushPendingSaves();
  ui.panel.classList.toggle('panel-wide', state.view === 'today' || state.view === 'calendar');
  if (state.view === 'library') return renderLibraryPanel();
  if (state.view === 'notices') return renderNoticesPanel();
  if (state.view === 'calendar') return renderCalendarPanel();
  if (state.view === 'community') return renderCommunityPanel();
  if (state.view === 'today') return renderTodayPanel();
  const c = state.clients.find((x) => x.id === state.selectedId);
  if (!c) {
    ui.panel.replaceChildren(h('div', { class: 'empty' }, h('p', { class: 'muted' }, 'Choose a client to see their notes, workouts and chat.')));
    return;
  }
  const hasAccount = !!c.email;
  const tabList = [['notes', 'Consult notes'], ['workouts', 'Workouts']];
  if (state.sessions) tabList.splice(2, 0, ['sessions', 'Sessions']);
  if (state.lifting) tabList.push(['lifts', 'Lifts']);
  if (hasAccount) tabList.push(['chat', 'Chat']);
  if (!tabList.some(([key]) => key === state.tab)) state.tab = 'notes';
  if (state.tab === 'chat' && state.unread.delete(c.id)) renderClientList();

  const body = h('div', { class: 'tab-body' });
  fill(ui.panel,
    h('div', { class: 'panel-head' },
      h('button', {
        class: 'btn ghost small back',
        onclick: () => { flushPendingSaves(); state.selectedId = null; renderClientList(); renderPanel(); },
      }, '← Clients'),
      h('div', { class: 'panel-title' },
        h('h2', {}, c.full_name),
        h('p', { class: 'muted small' }, [c.email || 'No account yet', state.extraLogins?.get(c.id) ? `also ${state.extraLogins.get(c.id)}` : null, seenText(c), payLabel(c.id)].filter(Boolean).join(' · ')),
        clientStreakLine(c),
        clientSummaryLine(c)),
      h('button', { class: 'btn ghost small', onclick: () => openClientDialog(c) }, 'Edit client')),
    hasAccount ? null : h('div', { class: 'callout' },
      h('div', {},
        h('p', { class: 'eyebrow' }, 'No account yet'),
        h('p', {}, `When you're ready, add ${firstName(c.full_name)}'s email to create their account. They can then sign in to see their workouts and goals.`)),
      h('button', { class: 'btn primary small', onclick: () => openClientDialog(c, { focusEmail: true }) }, 'Add email')),
    tabs(tabList, renderPanel),
    body);

  if (state.tab === 'notes') renderConsultNotes(body, c);
  else if (state.tab === 'workouts') renderTrainerWorkouts(body, c);
  else if (state.tab === 'lifts') renderLifts(body, c, { asTrainer: true });
  else if (state.tab === 'sessions') renderSessions(body, { client: c, asTrainer: true });
  else renderChat(body, c.id, 'trainer');
}

function openClientDialog(c, { focusEmail = false } = {}) {
  const name = h('input', { required: true, maxlength: '100', value: c?.full_name || '', autocomplete: 'off' });
  const email = h('input', { type: 'email', value: c?.email || '', autocomplete: 'off', placeholder: 'Add now or later' });
  const currentExtra = c ? state.extraLogins?.get(c.id) || '' : '';
  const extraEmail = state.extraLogins ? h('input', { type: 'email', value: currentExtra, autocomplete: 'off', placeholder: 'e.g. a parent’s email' }) : null;
  const currentPay = c ? state.payMethods?.get(c.id) || '' : '';
  const currentBirthday = c ? state.healthByClient?.get(c.id)?.birthday || '' : '';
  const birthday = state.healthByClient ? h('input', { type: 'date', value: currentBirthday, min: '1900-01-01', max: today() }) : null;
  const pay = state.payMethods ? h('select', {},
    h('option', { value: '' }, 'Not set'),
    PAY_METHODS.map(([key, label]) => h('option', { value: key, selected: currentPay === key || null }, label))) : null;
  // Team wins: off for this client means they're never asked and never see it.
  const period = h('input', { type: 'checkbox', checked: c ? c.show_period !== false || null : true });
  const noWins = state.community ? h('input', { type: 'checkbox', checked: c?.no_team_wins || null }) : null;
  let dlg;
  const extra = c ? h('button', {
    type: 'button',
    class: 'btn danger',
    onclick: async () => {
      if (!confirm(`Delete ${c.full_name}? This also deletes their consult notes, workouts and chat history.`)) return;
      const { error } = await sb.from('clients').delete().eq('id', c.id);
      if (error) return toast(error.message, true);
      dlg.close();
      state.selectedId = null;
      await loadClients();
      renderClientList();
      renderPanel();
      toast('Client deleted');
    },
  }, 'Delete client') : null;

  const emailHint = c?.email
    ? 'This is the email they sign in with. Clearing it removes their access.'
    : "Adding an email creates their account. Then send them the app link so they can sign in.";

  dlg = openDialog({
    title: c ? 'Edit client' : 'New client',
    fields: [
      field('Full name', name),
      field('Email (optional)', email, emailHint),
      extraEmail ? field('Second login (optional)', extraEmail, 'Someone else who can sign in to this account, e.g. a parent. They see and can do everything the client can, including their chat with you.') : null,
      pay ? field('How they pay (only you see this)', pay) : null,
      birthday ? field('Birthday (optional)', birthday, 'Shows on your calendar. Clients add or change it in their health form.') : null,
      h('div', { class: 'field' },
        h('label', { class: 'check' }, period, h('span', {}, 'Show “On my period” in their check-in')),
        h('span', { class: 'muted small' }, 'Untick for clients it doesn’t apply to.')),
      noWins ? h('div', { class: 'field' },
        h('label', { class: 'check' }, noWins, h('span', {}, 'Leave out of Team wins')),
        h('span', { class: 'muted small' }, 'They’re never asked about it and don’t see it, and nothing of theirs is shared. Good for kids.')) : null,
    ],
    extra,
    onSubmit: async () => {
      const row = { full_name: name.value.trim(), email: email.value.trim().toLowerCase() || null };
      if (noWins) row.no_team_wins = noWins.checked;
      row.show_period = period.checked;
      const query = c
        ? sb.from('clients').update(row).eq('id', c.id).select().single()
        : sb.from('clients').insert(row).select().single();
      const { data, error } = await query;
      if (error) return error.code === '23505' ? 'A client with that email already exists.' : error.message;
      const extraValue = extraEmail ? extraEmail.value.trim().toLowerCase() : currentExtra;
      if (extraEmail && extraValue !== currentExtra) {
        if (extraValue && extraValue === row.email) return 'The second login needs a different email.';
        if (currentExtra) {
          const { error: delErr } = await sb.from('client_logins').delete().eq('email', currentExtra);
          if (delErr) toast(`Saved, but the second login didn't change: ${delErr.message}`, true);
        }
        if (extraValue) {
          const taken = state.clients.some((k) => (k.email || '').toLowerCase() === extraValue);
          const { error: insErr } = taken ? { error: { message: 'another client already uses that email' } } : await sb.from('client_logins').insert({ email: extraValue, client_id: data.id });
          if (insErr) toast(`Saved, but the second login didn't save: ${insErr.code === '23505' ? 'that email is already a login for another client' : insErr.message}`, true);
        }
      }
      const payValue = pay?.value || null;
      if (pay && payValue !== (state.payMethods.get(data.id) || null)) {
        const { error: payError } = await sb.from('client_notes').upsert({ client_id: data.id, payment_method: payValue });
        if (payError) toast(`Saved, but the payment method didn't save: ${payError.message}`, true);
      }
      if (birthday && birthday.value !== currentBirthday) {
        const { error: bError } = await sb.from('client_health').upsert({ client_id: data.id, birthday: birthday.value || null });
        if (bError) toast(`Saved, but the birthday didn't save: ${bError.message}`, true);
        else await loadHealthSummary();
      }
      await loadClients();
      state.view = 'client';
      state.selectedId = data.id;
      if (!c) state.tab = 'notes';
      renderClientList();
      renderPanel();
      if (!c) toast(`${row.full_name} added. Start your consult notes.`);
      else if (!c.email && row.email) toast(`Account created. Send ${firstName(row.full_name)} the app link to sign in.`);
      else toast('Client updated');
    },
  });
  if (focusEmail) email.focus();
}

// ---------------------------------------------------------------------------
// Client health form: filled in on first sign-in (birthday, pre-exercise
// screening, injuries and medical, goals and lifestyle, emergency contact).
// Only the client and the trainer can read it (enforced by the database).
// ---------------------------------------------------------------------------

// Stage 1 of the Adult Pre-Exercise Screening System (APSS), the Australian
// standard (ESSA, Fitness Australia, Sports Medicine Australia). Keys are
// stored; check the wording against the current ESSA form.
const SCREENING = [
  ['heart', 'Has a doctor ever told you that you have a heart condition, or have you ever had a stroke?'],
  ['chest_pain', 'Do you ever have unexplained pain or discomfort in your chest, at rest or during exercise?'],
  ['dizzy', 'Do you ever feel faint, dizzy or lose your balance during exercise?'],
  ['asthma', 'Have you had an asthma attack that needed immediate medical attention in the last 12 months?'],
  ['diabetes', 'If you have diabetes (type 1 or 2), have you had trouble controlling your blood sugar in the last 3 months?'],
  ['joints', 'Do you have a diagnosed muscle, bone, tendon, ligament or joint problem that you’ve been told could be made worse by exercise?'],
  ['other', 'Do you have any other medical condition that may make it dangerous for you to exercise?'],
];
const PREGNANCY = [
  ['', 'Doesn’t apply / prefer not to say'],
  ['no', 'No'],
  ['pregnant', 'Yes, I’m pregnant'],
  ['postnatal', 'I’ve had a baby in the last 12 months'],
];
// [key, label, placeholder, section]
const HEALTH_TEXT = [
  ['injuries', 'Injuries, surgeries or ongoing pain', 'e.g. Left knee ACL reconstruction in 2022, lower back gets tight', 'medical'],
  ['medical', 'Medical conditions, medications or allergies', 'e.g. Asthma (Ventolin before training), allergic to bees', 'medical'],
  ['goals', 'What would you like to achieve?', 'In your own words', 'goals'],
  ['training_history', 'Your training so far', 'e.g. Gym on and off for 2 years, ran a half marathon last year', 'goals'],
  ['lifestyle', 'Work, sleep and stress', 'e.g. Rotating night shifts, about 6 hours’ sleep, busy at work', 'goals'],
  ['availability', 'When can you usually train?', 'e.g. Mon and Wed before 7 am, weekends', 'goals'],
];
const screeningYes = (hr) => SCREENING.filter(([k]) => hr?.screening?.[k] === true);
const healthFlag = (hr) => (hr?.screening_flag ?? null) ?? screeningYes(hr).length > 0;
// The trainer said "Okay, got it" after the client last changed their form.
const healthSeen = (clientId, hr) => {
  const seen = state.healthSeen?.get(clientId);
  return !!seen && new Date(seen) >= new Date(hr?.updated_at || hr?.completed_at || 0);
};

// A client's health-check warning, shown until the trainer says they've seen it.
function openHealthCheck(c, onDone = () => {}) {
  const hr = state.healthByClient?.get(c.id);
  const yes = screeningYes(hr);
  openDialog({
    title: `${firstName(c.full_name)}’s health check`,
    submitLabel: 'Okay, got it',
    cancelLabel: 'Not now',
    fields: [
      h('p', {}, yes.length ? `${firstName(c.full_name)} answered yes to:` : `${firstName(c.full_name)}’s health form needs a check.`),
      yes.length ? h('ul', {}, yes.map(([, q]) => h('li', {}, q))) : null,
      h('p', { class: 'muted small' }, 'APSS: they should get clearance from their GP or an allied health professional before training. Once you tap Okay, this stops showing as a reminder. It comes back only if they change their health form.'),
    ],
    extra: h('button', { type: 'button', class: 'btn ghost small', onclick: (e) => { e.target.closest('dialog').close(); state.view = 'client'; state.selectedId = c.id; state.tab = 'notes'; renderClientList(); renderPanel(); } }, 'See their health form'),
    onSubmit: async () => {
      const at = new Date().toISOString();
      const { error } = await sb.from('client_notes').upsert({ client_id: c.id, health_seen_at: at });
      if (error) return error.message;
      state.healthSeen?.set(c.id, at);
      renderClientList();
      onDone();
    },
  });
}

// Is `key` (YYYY-MM-DD) their birthday? 29 February birthdays are
// celebrated on 28 February in other years.
function isBirthdayOn(birthday, key) {
  if (!birthday || !key) return false;
  const [, m, d] = birthday.split('-').map(Number);
  const [y, km, kd] = key.split('-').map(Number);
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return km === m && kd === (m === 2 && d === 29 && !leap ? 28 : d);
}
function ageOn(birthday, key) {
  const [by, bm, bd] = birthday.split('-').map(Number);
  const [y, m, d] = key.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}
// The age they turn on their birthday `key` (handles 29 February in other years).
const turnsOn = (birthday, key) => ageOn(birthday, key) + (ageOn(birthday, key) === ageOn(birthday, addDays(key, -1)) ? 1 : 0);
// Clients (trainer view) with a birthday on a given day.
const birthdaysOn = (key) => (state.healthByClient
  ? state.clients.filter((c) => isBirthdayOn(state.healthByClient.get(c.id)?.birthday, key))
  : []);

// Client: their own form. state.health is null when the database doesn't
// have the table yet (the form is skipped), {} when not filled in.
async function loadMyHealth() {
  const { data, error } = await sb.from('client_health').select('*').eq('client_id', state.me.id).maybeSingle();
  if (error) {
    if (!isMissingTable(error)) toast(error.message, true);
    state.health = null;
    return;
  }
  state.health = data || {};
}

// Trainer: birthdays and screening flags for every client.
async function loadHealthSummary() {
  const { data, error } = await sb.from('client_health').select('client_id,birthday,screening,screening_flag,completed_at,updated_at');
  if (error) {
    if (!isMissingTable(error)) toast(error.message, true);
    state.healthByClient = null;
    return;
  }
  state.healthByClient = new Map(data.map((r) => [r.client_id, r]));
}

function renderHealthForm({ first }) {
  closeChat();
  const hr = state.health || {};
  const err = h('p', { class: 'error', role: 'alert' });
  const birthday = h('input', { type: 'date', required: true, value: hr.birthday || '', min: '1900-01-01', max: today() });
  const flagNote = h('div', { class: 'callout health-flag', hidden: true, role: 'status' },
    h('p', {}, `Thanks for letting ${TRAINER_NAME} know. Before you start training, please check with your GP (or another health professional) that exercise is OK for you, and tell ${TRAINER_NAME} what they say. You can still use the app.`));
  const radios = new Map();
  const showFlag = () => { flagNote.hidden = ![...radios.values()].some((r) => r.yes.checked); };
  const question = ([key, text], i) => {
    const cur = hr.screening?.[key];
    const yes = h('input', { type: 'radio', name: `screen-${key}`, value: 'yes', required: true, checked: cur === true || null, onchange: showFlag });
    const no = h('input', { type: 'radio', name: `screen-${key}`, value: 'no', checked: cur === false || null, onchange: showFlag });
    radios.set(key, { yes, no });
    return h('fieldset', { class: 'screen-q' },
      h('legend', {}, h('span', { class: 'screen-n' }, `${i + 1}.`), text),
      h('div', { class: 'yn-row' },
        h('label', { class: 'yn' }, yes, 'Yes'),
        h('label', { class: 'yn' }, no, 'No')));
  };
  const texts = Object.fromEntries(HEALTH_TEXT.map(([key, , placeholder]) =>
    [key, h('textarea', { rows: '3', maxlength: '3000', placeholder, value: hr[key] || '' })]));
  const textFields = (section) => HEALTH_TEXT.filter((t) => t[3] === section).map(([key, label]) => field(label, texts[key]));
  const pregnancy = h('select', {}, PREGNANCY.map(([v, label]) => h('option', { value: v, selected: (hr.pregnancy || '') === v || null }, label)));
  const eName = h('input', { required: true, maxlength: '200', value: hr.emergency_name || '', autocomplete: 'off' });
  const eRelation = h('input', { maxlength: '100', value: hr.emergency_relation || '', placeholder: 'e.g. Partner, Mum', autocomplete: 'off' });
  const ePhone = h('input', { type: 'tel', required: true, maxlength: '50', value: hr.emergency_phone || '', autocomplete: 'off' });
  const consent = h('input', { type: 'checkbox', required: true, checked: hr.completed_at ? true : null });
  const save = h('button', { type: 'submit', class: 'btn primary' }, first ? 'Save and continue' : 'Save changes');
  const back = () => { state.editHealth = false; renderClientApp(); };

  const form = h('form', {
    class: 'stack health-form',
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      if (birthday.value > today()) { err.textContent = 'Check your birthday: it’s in the future.'; return; }
      const screening = Object.fromEntries([...radios].map(([key, r]) => [key, r.yes.checked]));
      const row = {
        client_id: state.me.id,
        birthday: birthday.value,
        screening,
        pregnancy: pregnancy.value,
        ...Object.fromEntries(Object.entries(texts).map(([key, el]) => [key, el.value.trim()])),
        emergency_name: eName.value.trim(),
        emergency_relation: eRelation.value.trim(),
        emergency_phone: ePhone.value.trim(),
        completed_at: hr.completed_at || new Date().toISOString(),
      };
      save.disabled = true;
      const { error } = await sb.from('client_health').upsert(row);
      save.disabled = false;
      if (error) { err.textContent = error.message; return; }
      state.health = { ...hr, ...row };
      state.editHealth = false;
      toast(screeningYes(row).length
        ? `Saved. Please check with your GP before training, and let ${TRAINER_NAME} know what they say.`
        : first ? `Thanks! ${TRAINER_NAME} has your details.` : 'Your details are updated.');
      renderClientApp();
    },
  },
    h('section', { class: 'card' },
      h('p', { class: 'eyebrow' }, '1 · About you'),
      field('Your birthday', birthday)),
    h('section', { class: 'card' },
      h('p', { class: 'eyebrow' }, '2 · Health check'),
      h('p', { class: 'muted small' }, 'The standard Australian pre-exercise screening questions. Please answer every one.'),
      SCREENING.map(question),
      flagNote),
    h('section', { class: 'card' },
      h('p', { class: 'eyebrow' }, '3 · Injuries and medical'),
      textFields('medical'),
      field('Are you pregnant, or have you had a baby in the last 12 months?', pregnancy)),
    h('section', { class: 'card' },
      h('p', { class: 'eyebrow' }, '4 · Goals and lifestyle'),
      textFields('goals')),
    h('section', { class: 'card' },
      h('p', { class: 'eyebrow' }, '5 · Emergency contact'),
      field('Name', eName),
      field('Relationship (optional)', eRelation),
      field('Phone', ePhone)),
    h('label', { class: 'consent' }, consent,
      `The information I’ve given is true to the best of my knowledge, and I’ll tell ${TRAINER_NAME} if anything changes.`),
    err,
    h('div', { class: 'row-end actions' },
      first ? null : h('button', { type: 'button', class: 'btn ghost', onclick: back }, 'Cancel'),
      save));
  mount(header(), h('main', { class: 'client-main health-page' },
    first ? null : h('button', { class: 'btn ghost small back-link', onclick: back }, '← Back'),
    h('h1', {}, first ? ['Welcome, ', h('em', {}, firstName(state.me.full_name))] : 'Your health details'),
    h('p', { class: 'lead' }, first
      ? `Before you start, ${TRAINER_NAME} needs a few details so your training is safe and suits you. It takes about 5 minutes.`
      : `Keep these up to date so ${TRAINER_NAME} can plan around them.`),
    h('p', { class: 'muted small' }, `Only you and ${TRAINER_NAME} can see your answers. `, h('a', { href: 'privacy.html' }, 'How your information is looked after')),
    form));
  showFlag();
}

// Home: a birthday message on their birthday.
function birthdayCard() {
  return h('section', { class: 'card birthday-card' },
    h('p', { class: 'eyebrow' }, `From ${TRAINER_NAME}`),
    h('h2', {}, 'Happy birthday, ', h('em', {}, firstName(state.me.full_name)), '!'),
    h('p', {}, 'Wishing you a brilliant year ahead. Enjoy your day, and have the cake!'));
}

// Trainer: the client's answers, at the top of their Consult notes.
function healthCard(c, hr) {
  const first = firstName(c.full_name);
  const bday = hr?.birthday ? `${formatDate(hr.birthday)} (age ${ageOn(hr.birthday, today())})` : null;
  if (!hr?.completed_at) {
    return h('section', { class: 'card health-card' },
      h('p', { class: 'eyebrow' }, 'Health form · private'),
      h('h4', {}, 'Not filled in yet'),
      h('p', { class: 'muted small' }, c.email
        ? `${first} will be asked to fill it in next time they sign in.`
        : `${first} will fill it in when they first sign in, once you’ve added their email.`),
      h('p', { class: 'small' }, bday ? `Birthday: ${bday}` : 'Add their birthday in Edit client to see it on your calendar.'));
  }
  const yes = screeningYes(hr);
  const row = (label, value) => [h('dt', {}, label), h('dd', {}, value || '—')];
  const phone = hr.emergency_phone ? h('a', { href: `tel:${hr.emergency_phone.replace(/[^\d+]/g, '')}` }, hr.emergency_phone) : null;
  return h('section', { class: 'card health-card' },
    h('div', { class: 'row-between' },
      h('p', { class: 'eyebrow' }, 'Health form · private'),
      h('span', { class: 'muted small' }, `Filled in ${formatDate(dayKey(new Date(hr.completed_at)))}`)),
    h('h4', {}, `From ${first}`),
    yes.length
      ? h('div', { class: 'callout health-flag' }, h('div', {},
          h('p', { class: 'eyebrow' }, `Screening: yes to ${yes.length} question${yes.length === 1 ? '' : 's'}`),
          h('ul', {}, yes.map(([, q]) => h('li', {}, q))),
          h('p', { class: 'small' }, 'APSS: they should get clearance from their GP or an allied health professional before training.'),
          healthSeen(c.id, hr)
            ? h('p', { class: 'muted small' }, `You marked this as seen on ${formatDate(dayKey(new Date(state.healthSeen.get(c.id))))}.`)
            : h('button', { type: 'button', class: 'btn small', onclick: () => openHealthCheck(c, () => renderPanel()) }, 'Okay, got it')))
      : h('p', { class: 'small' }, `Screening: no to all ${SCREENING.length} questions.`),
    h('dl', { class: 'health-list' },
      row('Birthday', bday),
      HEALTH_TEXT.map(([key, label]) => row(label, hr[key])),
      row('Pregnancy', hr.pregnancy ? PREGNANCY.find(([v]) => v === hr.pregnancy)?.[1] : null),
      row('Emergency contact', hr.emergency_name ? [hr.emergency_name, hr.emergency_relation ? ` (${hr.emergency_relation})` : '', phone ? ' · ' : '', phone] : null)));
}

// Plain-text version for "Copy notes".
function healthText(hr) {
  if (!hr?.completed_at) return hr?.birthday ? `## Health form\nNot filled in yet. Birthday: ${hr.birthday}` : '## Health form\nNot filled in yet.';
  const yes = screeningYes(hr);
  return [
    '## Health form (from the client)',
    `Screening (APSS): ${yes.length ? `YES to: ${yes.map(([, q]) => q).join(' / ')}` : 'no to all questions'}`,
    `Age: ${hr.birthday ? ageOn(hr.birthday, today()) : 'unknown'}`,
    ...HEALTH_TEXT.map(([key, label]) => `${label}: ${hr[key] || '(none)'}`),
    `Pregnancy: ${PREGNANCY.find(([v]) => v === (hr.pregnancy || ''))?.[1]}`,
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Trainer: private consult notes
// ---------------------------------------------------------------------------

const NOTE_FIELDS = [
  ['injuries', 'Injuries and conditions', 'e.g. L knee ACL repair 2022, no deep lunges yet. Asthma, carries inhaler.'],
  ['goals', 'Goals (in their words)', 'e.g. 10k in May, feel stronger, lift the kids without back pain'],
  ['lifestyle', 'Training history and lifestyle', 'e.g. Ran at uni, gym on and off. Desk job. Free Mon/Wed eve + Sat am'],
  ['other', 'Other notes', 'Anything else worth remembering'],
];

async function renderConsultNotes(body, c) {
  body.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  const [{ data, error }, healthRes] = await Promise.all([
    sb.from('client_notes').select('*').eq('client_id', c.id).maybeSingle(),
    state.healthByClient ? sb.from('client_health').select('*').eq('client_id', c.id).maybeSingle() : { data: undefined },
  ]);
  if (!body.isConnected) return;
  if (healthRes.error) toast(healthRes.error.message, true);
  const health = state.healthByClient ? healthRes.data || {} : null;
  if (error) { body.replaceChildren(h('p', { class: 'error' }, error.message)); return; }
  const notes = data || {};
  const first = firstName(c.full_name);

  // Private notes: only the trainer can read these (enforced by the database).
  const status = h('span', { class: 'muted small', 'aria-live': 'polite' });
  const inputs = {};
  const saveNotes = autosaver(async () => {
    const row = { client_id: c.id, consult_date: inputs.consult_date.value || null };
    for (const [key] of NOTE_FIELDS) row[key] = inputs[key].value;
    const { error: saveError } = await sb.from('client_notes').upsert(row);
    if (saveError) throw saveError;
  }, status);
  const autosave = { oninput: saveNotes.schedule, onblur: saveNotes.flush };
  inputs.consult_date = h('input', { type: 'date', value: notes.consult_date || (data ? '' : today()), ...autosave });
  for (const [key, , placeholder] of NOTE_FIELDS) {
    inputs[key] = h('textarea', { rows: '4', value: notes[key] || '', placeholder, ...autosave });
  }

  // Goals the client sees on their own page.
  const sharedStatus = h('span', { class: 'muted small', 'aria-live': 'polite' });
  const goals = h('textarea', { rows: '4', value: c.goals || '', placeholder: 'e.g. Run your first 10k in May, feeling strong and pain-free.' });
  const saveGoals = autosaver(async () => {
    const value = goals.value.trim();
    const { error: saveError } = await sb.from('clients').update({ goals: value }).eq('id', c.id);
    if (saveError) throw saveError;
    c.goals = value;
  }, sharedStatus);
  goals.addEventListener('input', saveGoals.schedule);
  goals.addEventListener('blur', saveGoals.flush);

  const copyNotes = async () => {
    const text = [
      `Client: ${c.full_name}`,
      `Consult date: ${inputs.consult_date.value ? formatDate(inputs.consult_date.value) : 'not set'}`,
      ...NOTE_FIELDS.map(([key, label]) => `## ${label}\n${inputs[key].value.trim() || '(none)'}`),
      `## Goals shown to ${first}\n${goals.value.trim() || '(none yet)'}`,
      health ? healthText(health) : null,
    ].filter(Boolean).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      toast('Notes copied. Paste them into a chat with Claude to plan workouts or polish the goals.');
    } catch {
      toast("Couldn't copy automatically. Select the text and copy it instead.", true);
    }
  };

  fill(body, h('div', { class: 'stack' },
    health ? healthCard(c, health) : null,
    h('section', { class: 'card notes-card' },
      h('div', { class: 'row-between' }, h('p', { class: 'eyebrow' }, 'Private · only you see this'), status),
      h('h4', {}, 'Initial consult'),
      h('p', { class: 'muted small' }, 'Quick notes are fine. They save as you type.'),
      field('Consult date', inputs.consult_date),
      NOTE_FIELDS.map(([key, label]) => field(label, inputs[key])),
      h('div', { class: 'row-end' }, h('button', { class: 'btn small', onclick: copyNotes }, 'Copy notes'))),
    h('section', { class: 'card shared-card' },
      h('div', { class: 'row-between' }, h('p', { class: 'eyebrow' }, `Visible to ${first}`), sharedStatus),
      h('h4', {}, 'Their goals'),
      h('p', { class: 'muted small' }, `This appears at the top of ${first}'s page as "Your goals". Rewrite the key points from your notes in a friendly, encouraging way.`),
      field('Goals', goals))));
}

// The trainer's view of a client's streak: seals, a high five, and rest weeks.
function trainerStreakCard(c, workouts, excused, refresh) {
  const stats = streakStats(workouts, excused);
  const name = firstName(c.full_name);
  const highFive = c.email ? h('button', { class: 'btn small', onclick: () => openHighFive(c, stats) }, 'Send a high five') : null;
  let restWeeks = null;
  if (excused) {
    // This week, the 7 before (to forgive a past week) and 4 ahead (to plan a holiday).
    const starts = Array.from({ length: 12 }, (_, i) => addDays(stats.weekStart, 7 * (4 - i)));
    const byStart = new Map(stats.weeks.map((w) => [w.start, w]));
    restWeeks = h('details', { class: 'rest-weeks' },
      h('summary', {}, `Rest weeks${excused.size ? ` (${excused.size})` : ''}`),
      h('p', { class: 'muted small' }, `Holiday, illness or a deload? A rest week pauses ${name}'s streak instead of breaking it. ${name} sees it marked "Rest".`),
      h('ul', { class: 'rest-list' }, starts.map((start) => {
        const w = byStart.get(start);
        const isRest = excused.has(start);
        const when = start > stats.weekStart ? 'Coming up' : start === stats.weekStart ? 'This week' : w?.planned ? `${w.done} of ${w.planned} done` : 'Nothing planned';
        return h('li', { class: isRest ? 'is-rest' : null },
          h('span', {}, h('b', {}, `Week of ${shortDay(start)}`), h('span', { class: 'muted small' }, isRest ? `${when} · rest week` : when)),
          h('button', {
            class: 'btn ghost small',
            onclick: async () => {
              const q = sb.from('excused_weeks');
              const { error } = isRest
                ? await q.delete().eq('client_id', c.id).eq('week_start', start)
                : await q.insert({ client_id: c.id, week_start: start });
              if (error) return toast(error.message, true);
              toast(isRest ? 'Rest week removed.' : `Rest week added. ${name}'s streak is safe.`);
              refresh();
            },
          }, isRest ? 'Undo' : 'Make rest week'));
      })));
  }
  // One line by default; seals and rest weeks are a tap away.
  return h('section', { class: 'card streak-card' },
    h('div', { class: 'row-between' },
      h('p', { class: 'streak-line' },
        stats.streak ? [h('b', {}, String(stats.streak)), ` ${stats.streak === 1 ? 'week' : 'weeks'} in a row`] : 'No current streak',
        stats.best ? ` · best ${stats.best}` : '',
        stats.justSealed ? h('span', { class: 'badge' }, `Rexy just grew: ${rexyStage(stats.streak)?.name}`) : null),
      highFive),
    h('div', { class: 'streak-more' },
      h('details', {},
        h('summary', {}, 'Rexy'),
        sealRow(stats),
        h('p', { class: 'muted small' }, nextSealText(stats).replace('your', 'the'))),
      restWeeks));
}

// A quick message of encouragement, sent into the client's chat.
function openHighFive(c, stats) {
  const name = firstName(c.full_name);
  const text = stats.justSealed
    ? `High five, ${name}! ${stats.streak} weeks in a row and your Rexy just grew into ${rexyStage(stats.streak)?.name}. T-rexcellent!`
    : stats.streak > 1
      ? `High five, ${name}! ${stats.streak} weeks in a row. Keep it going!`
      : `High five, ${name}! Great work this week.`;
  const message = h('textarea', { rows: '3', maxlength: '4000', required: true }, text);
  openDialog({
    title: `High five for ${name}`,
    fields: field('Message', message, 'Sent in your chat with them. Change it however you like.'),
    submitLabel: 'Send',
    onSubmit: async () => {
      const body = message.value.trim();
      if (!body) return 'Write a message first.';
      const { error } = await sb.from('messages').insert({ client_id: c.id, sender: 'trainer', body: `🙌 ${body}` });
      if (error) return error.message;
      toast(`High five sent to ${name}.`);
      return null;
    },
  });
}

// ---------------------------------------------------------------------------
// Trainer: overview data for every client (Today page, client list, summaries)
// ---------------------------------------------------------------------------

// Loads what the Today page and client list need in one go. Anything the
// database doesn't have yet is simply treated as empty.
async function loadOverview() {
  const quiet = (res) => (res.error ? (isMissingTable(res.error) ? [] : (toast(res.error.message, true), [])) : res.data);
  const [wRes, eRes, mRes, fRes, pbRes, prRes] = await Promise.all([
    sb.from('workouts').select('*').neq('added_by', 'import'),
    sb.from('excused_weeks').select('client_id,week_start'),
    sb.from('messages').select('client_id,sender,body,created_at').order('created_at', { ascending: false }).limit(1000),
    sb.from('workout_feedback').select('*'),
    sb.from('client_maxes').select('client_id,exercise_id,reps,weight_kg,tested_on,source,created_at').eq('source', 'logged').order('created_at', { ascending: false }).limit(200),
    sb.from('programs').select('client_id,title,status,ongoing,updated_at').in('status', ['scheduled', 'offered']),
  ]);
  if (wRes.error) { toast(wRes.error.message, true); state.overview = null; return; }
  const excused = new Map();
  for (const r of quiet(eRes)) {
    if (!excused.has(r.client_id)) excused.set(r.client_id, new Set());
    excused.get(r.client_id).add(r.week_start);
  }
  // Newest message per client: if it's theirs, they're waiting for a reply.
  const lastMsg = new Map();
  for (const m of [...quiet(mRes)].sort((a, b) => b.created_at.localeCompare(a.created_at))) if (!lastMsg.has(m.client_id)) lastMsg.set(m.client_id, m);
  state.overview = {
    workouts: wRes.data,
    excused,
    lastMsg,
    feedback: new Map(quiet(fRes).map((f) => [f.workout_id, f])),
    pbs: quiet(pbRes),
    messages: quiet(mRes),
    programs: quiet(prRes),
  };
}

// The trainer's activity feed (like Trainerize's "Recent activities"):
// everything clients have done lately, newest first.
const FEED_DAYS = 14;
const MILESTONES = [1, 10, 25, 50, 75, 100, 150, 200];
function activityFeed() {
  const o = state.overview;
  if (!o) return [];
  const since = new Date(Date.now() - FEED_DAYS * 864e5).toISOString();
  const byId = new Map(state.clients.map((c) => [c.id, c]));
  const exName = (id) => state.library.find((x) => x.id === id)?.name || 'a lift';
  const ord = (n) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
  const items = [];
  // Finished workouts, with effort, check-in, new bests and milestones.
  const done = o.workouts.filter((w) => w.completed_at && !w.is_draft && byId.has(w.client_id)).sort((a, b) => a.completed_at.localeCompare(b.completed_at));
  const count = new Map();
  const usedPbs = new Set();
  for (const w of done) {
    const n = (count.get(w.client_id) || 0) + 1;
    count.set(w.client_id, n);
    if (w.completed_at < since) continue;
    const fb = o.feedback.get(w.id);
    const t = new Date(w.completed_at).getTime();
    const pbs = o.pbs.filter((m) => m.client_id === w.client_id && Math.abs(new Date(m.created_at).getTime() - t) < 6 * 36e5);
    pbs.forEach((m) => usedPbs.add(m));
    const milestone = MILESTONES.includes(n) ? (n === 1 ? '1st workout ever!' : `${ord(n)} workout!`) : null;
    items.push({
      at: w.completed_at, c: byId.get(w.client_id), tab: 'workouts', kind: 'done', workoutId: w.id,
      text: [w.added_by === 'client' ? ' did an extra workout: ' : ' finished ', h('b', {}, w.title)],
      badges: [milestone, pbs.length ? (pbs.length > 1 ? `${pbs.length} PBs` : 'PB') : null, fb?.comment ? 'Comment' : null].filter(Boolean),
      meta: [
        fb?.effort ? `Effort ${fb.effort}/10` : null,
        pbs.length ? `${plural(pbs.length, 'new best')}: ${pbs.map((m) => `${exName(m.exercise_id)} ${m.reps}RM ${kg(m.weight_kg)}`).join(', ')}` : null,
        fb?.factors?.length ? fb.factors.map(factorLabel).join(', ') : null,
      ].filter(Boolean).join(' · '),
      quote: fb?.comment || null,
    });
  }
  // New bests not tied to a finished workout (e.g. logged and saved for later).
  for (const m of o.pbs) {
    if (usedPbs.has(m) || m.created_at < since || !byId.has(m.client_id)) continue;
    items.push({ at: m.created_at, c: byId.get(m.client_id), tab: 'lifts', kind: 'best', text: [' set a new ', h('b', {}, `${m.reps}RM`)], meta: `${exName(m.exercise_id)} ${kg(m.weight_kg)}` });
  }
  // Messages from clients (the latest one each day per client).
  const seen = new Set();
  for (const m of o.messages || []) {
    if (m.sender !== 'client' || m.created_at < since || !byId.has(m.client_id)) continue;
    const key = `${m.client_id}:${dayKey(new Date(m.created_at))}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ at: m.created_at, c: byId.get(m.client_id), tab: 'chat', kind: 'message', text: [' sent you a message'], quote: m.body });
  }
  // Sessions the client cancelled.
  for (const x of state.sessions || []) {
    if (x.status !== 'cancelled' || x.cancelled_by !== 'client' || !x.cancelled_at || x.cancelled_at < since || !byId.has(x.client_id)) continue;
    items.push({
      at: x.cancelled_at, c: byId.get(x.client_id), tab: 'sessions', kind: 'cancel',
      text: [' cancelled the session on ', h('b', {}, new Date(x.starts_at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }))],
      quote: x.cancel_reason || null,
    });
  }
  // Health forms filled in.
  for (const [id, hr] of state.healthByClient || []) {
    if (!hr.completed_at || hr.completed_at < since || !byId.has(id)) continue;
    items.push({ at: hr.completed_at, c: byId.get(id), tab: 'notes', kind: 'health', text: [' filled in the health form'], meta: hr.screening_flag ? 'Answered yes to a screening question: GP clearance needed before training' : null, warn: !!hr.screening_flag });
  }
  // Programs a client has put on their calendar.
  for (const pr of o.programs || []) {
    if (pr.status !== 'scheduled' || !pr.updated_at || pr.updated_at < since || !byId.has(pr.client_id)) continue;
    items.push({ at: pr.updated_at, c: byId.get(pr.client_id), tab: 'workouts', kind: 'program', text: [' started ', h('b', {}, pr.title)] });
  }
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

// "Today 6:12 am", "Yesterday 5:01 pm", "Mon 23 Nov".
function feedWhen(iso) {
  const d = new Date(iso);
  const k = dayKey(d);
  const t = today();
  if (k === t) return `Today ${timeText(d)}`;
  if (k === addDays(t, -1)) return `Yesterday ${timeText(d)}`;
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

function renderActivityFeed(open) {
  const items = activityFeed();
  let shown = 25;
  const list = h('ol', { class: 'feed-list' });
  const more = h('button', { type: 'button', class: 'btn ghost small feed-more', onclick: () => { shown += 25; draw(); } }, 'Show more');
  function draw() {
    fill(list, items.slice(0, shown).map((a) => h('li', {},
      h('button', { type: 'button', class: 'feed-item' + (a.warn ? ' warn' : ''), onclick: () => open(a.c, a.tab, a.workoutId) },
        h('span', { class: 'feed-avatar', 'aria-hidden': 'true' }, initials(a.c.full_name)),
        h('span', { class: 'feed-body' },
          h('span', { class: 'feed-text' }, h('b', {}, a.c.full_name), ...a.text, (a.badges || []).map((b) => h('span', { class: 'feed-badge' + (b === 'Comment' ? ' soft' : '') }, b))),
          a.meta ? h('span', { class: 'feed-meta' }, a.meta) : null,
          a.quote ? h('span', { class: 'feed-quote' }, `“${a.quote.length > 140 ? `${a.quote.slice(0, 140)}…` : a.quote}”`) : null,
          h('span', { class: 'feed-when' }, feedWhen(a.at)))))));
    more.hidden = items.length <= shown;
  }
  draw();
  return h('aside', { class: 'feed', 'aria-label': 'Recent activity' },
    h('h3', { class: 'feed-title' }, 'Recent activity'),
    items.length ? list : h('p', { class: 'muted small' }, `Nothing in the last ${FEED_DAYS} days yet. Finished workouts, new bests, messages and more show up here.`),
    more);
}

// Everything worth knowing about one client at a glance.
function clientSummary(c) {
  const o = state.overview;
  if (!o) return null;
  const todayK = today();
  const weekStart = mondayKey(todayK);
  const all = o.workouts.filter((w) => w.client_id === c.id);
  const ws = all.filter((w) => !w.is_draft);
  const byDate = (a, b) => (a.workout_date || '').localeCompare(b.workout_date || '');
  const last = ws.filter((w) => w.completed_at).sort((a, b) => b.completed_at.localeCompare(a.completed_at))[0] || null;
  const lastPlanned = ws.map((w) => w.workout_date).filter(Boolean).sort().at(-1) || null;
  const hr = state.healthByClient?.get(c.id);
  let nextBirthday = null;
  for (let d = 0; hr?.birthday && d <= 31 && !nextBirthday; d++) if (isBirthdayOn(hr.birthday, addDays(todayK, d))) nextBirthday = addDays(todayK, d);
  return {
    stats: ws.length ? streakStats(ws, o.excused.get(c.id) || new Set(), todayK) : null,
    last,
    lastFb: last ? o.feedback.get(last.id) || null : null,
    next: ws.filter((w) => !w.completed_at && w.workout_date && w.workout_date >= todayK).sort(byDate)[0] || null,
    nextSession: (state.sessions || []).filter((x) => x.client_id === c.id && x.status === 'booked' && new Date(x.starts_at) > new Date())
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0] || null,
    missed: ws.filter((w) => !w.completed_at && w.workout_date && w.workout_date < todayK && w.workout_date >= weekStart),
    // A program sent to them that they haven't started yet.
    offered: o.programs.find((p) => p.client_id === c.id && p.status === 'offered') || null,
    // Clients with an account but nothing planned for the coming week (an
    // ongoing program has no dated workouts, and a sent one is on its way).
    needsProgram: !!c.email && !o.programs.some((p) => p.client_id === c.id && (p.ongoing || p.status === 'offered'))
      && (!lastPlanned || lastPlanned < addDays(todayK, 6)),
    lastPlanned,
    drafts: all.length - ws.length,
    awaitingReply: state.unread.has(c.id) || o.lastMsg.get(c.id)?.sender === 'client',
    health: !!(hr?.completed_at && healthFlag(hr) && !healthSeen(c.id, hr)),
    birthday: hr?.birthday || null,
    nextBirthday,
  };
}

// Things that need the trainer, most urgent first: [label, tab to open].
function clientAttention(c, s) {
  if (!s) return [];
  return [
    s.awaitingReply ? ['Awaiting your reply', 'chat'] : null,
    s.health ? ['Health check: needs GP clearance', 'health'] : null,
    s.missed.length ? [`Missed ${plural(s.missed.length, 'workout')} this week`, 'workouts'] : null,
    s.needsProgram ? [s.lastPlanned ? `Plan ends ${dayShort(s.lastPlanned)}` : 'Needs a program', 'workouts'] : null,
    s.drafts ? [`${plural(s.drafts, 'draft')} to publish`, 'workouts'] : null,
  ].filter(Boolean);
}

// One short line under a client's name in the list.
// "Last opened today 6:12 am" / "Hasn't opened the app yet" (null before the column exists).
function seenText(c) {
  if (!c.email || c.last_seen_at === undefined) return null;
  if (!c.last_seen_at) return 'Hasn’t opened the app yet';
  const w = feedWhen(c.last_seen_at);
  return `Last opened ${/^(Today|Yesterday)/.test(w) ? w.charAt(0).toLowerCase() + w.slice(1) : w}`;
}

function clientStatus(c, s) {
  if (!c.email) return ['No account yet', payLabel(c.id)].filter(Boolean).join(' · ');
  if (c.last_seen_at === null) return ['Hasn’t opened the app yet', payLabel(c.id)].filter(Boolean).join(' · ');
  if (!s) return [c.email, payLabel(c.id)].filter(Boolean).join(' · ');
  // "today"/"tomorrow" read better in lower case mid-sentence.
  const rel = (k) => { const t = dayShort(k); return t === 'Today' || t === 'Tomorrow' ? t.toLowerCase() : t; };
  const parts = [];
  if (s.stats?.streak) parts.push(`${s.stats.streak}-wk streak`);
  if (s.nextSession) parts.push(`session ${rel(dayKey(new Date(s.nextSession.starts_at)))}`);
  else if (s.next) parts.push(`next workout ${rel(s.next.workout_date)}`);
  else if (s.last) parts.push(`last workout ${rel(dayKey(new Date(s.last.completed_at)))}`);
  if (s.offered) parts.push(`${s.offered.title} sent, not started`);
  if (payLabel(c.id)) parts.push(payLabel(c.id));
  const line = parts.join(' · ') || 'Nothing logged yet';
  return line.charAt(0).toUpperCase() + line.slice(1);
}

// "2 of 3 done this week", "This week done", "Rest week", "Nothing planned this week".
function streakWeekText(st) {
  const w = st.thisWeek;
  if (w.excused && !w.hit) return 'Rest week';
  if (!w.planned) return 'Nothing planned this week';
  if (w.hit) return 'This week done ✓';
  return `${w.done} of ${w.planned} done this week`;
}

// The client's streak at the top of their page, always shown.
function clientStreakLine(c) {
  const st = clientSummary(c)?.stats;
  if (!c.email && !st) return null;
  const atRisk = st && st.streak > 0 && !st.thisWeek.hit && !st.thisWeek.excused && st.thisWeek.planned > 0;
  return h('div', { class: 'client-streak' + (atRisk ? ' at-risk' : '') },
    h('span', { class: 'cs-num' }, h('b', {}, String(st?.streak || 0)), '-week streak'),
    h('span', { class: 'cs-detail' }, [
      st ? streakWeekText(st) : 'No workouts yet',
      st?.best ? `Best ${plural(st.best, 'week')}` : null,
      atRisk ? 'Streak at risk' : null,
    ].filter(Boolean).join(' · ')));
}

// The line under a client's name at the top of their page.
function clientSummaryLine(c) {
  const s = clientSummary(c);
  if (!s) return null;
  const parts = [
    s.last ? `Last workout ${dayShort(dayKey(new Date(s.last.completed_at)))}${s.lastFb?.effort ? ` (effort ${s.lastFb.effort})` : ''}` : null,
    s.nextSession ? `Next session ${dayShort(dayKey(new Date(s.nextSession.starts_at)))} ${timeText(new Date(s.nextSession.starts_at))}` : null,
    s.nextBirthday ? (s.nextBirthday === today() ? `Birthday today (${turnsOn(s.birthday, s.nextBirthday)})` : `Turns ${turnsOn(s.birthday, s.nextBirthday)} on ${dayShort(s.nextBirthday)}`) : null,
  ].filter(Boolean);
  return parts.length ? h('p', { class: 'client-summary' }, parts.join(' · ')) : null;
}

// ---------------------------------------------------------------------------
// Trainer: Today (the page you land on)
// ---------------------------------------------------------------------------

async function renderTodayPanel() {
  ui.panel.replaceChildren(h('p', { class: 'muted pad' }, 'Loading…'));
  await Promise.all([loadOverview(), state.sessions ? loadSessions() : null]);
  if (state.view !== 'today') return;
  renderClientList();
  const todayK = today();
  const hour = new Date().getHours();
  const goTo = (c, tab, workoutId = null) => { flushPendingSaves(); state.view = 'client'; state.selectedId = c.id; state.tab = tab; state.focusWorkout = workoutId; renderClientList(); renderPanel(); };
  // A finished workout in the activity feed opens in its own window; its
  // "<name>'s page" button goes to it on their Workouts tab.
  const open = (c, tab, workoutId = null) => {
    if (tab === 'health') return openHealthCheck(c, () => renderPanel());
    const w = workoutId && state.overview?.workouts.find((x) => x.id === workoutId);
    if (w) return openWorkoutViewer(w, c, { onOpenClient: () => goTo(c, 'workouts', workoutId) });
    return goTo(c, tab);
  };
  const clients = state.clients;
  const summaries = new Map(clients.map((c) => [c.id, clientSummary(c)]));
  const live = state.lifting ? await unfinishedLiveSession() : null;
  if (state.view !== 'today') return;

  // Today: sessions and birthdays.
  const sessionsToday = (state.sessions || []).filter((x) => x.status === 'booked' && dayKey(new Date(x.starts_at)) === todayK)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const bdays = birthdaysOn(todayK);
  const todayRows = [
    ...sessionsToday.map((x) => {
      const c = clients.find((k) => k.id === x.client_id);
      return homeRow({
        kind: 'person', when: timeText(new Date(x.starts_at)),
        title: c?.full_name || 'Client', meta: [`${x.duration_min} min`, x.location].filter(Boolean).join(' · '),
        onclick: () => (c ? goTo(c, 'workouts') : null), // straight to their workouts, ready to log
      });
    }),
    ...bdays.map((c) => homeRow({
      kind: 'cake', title: `${firstName(c.full_name)}’s birthday`, meta: `Turns ${turnsOn(state.healthByClient.get(c.id).birthday, todayK)} today`,
      onclick: () => open(c, c.email ? 'chat' : 'notes'),
    })),
  ];

  // Needs attention: one row per client, with every reason.
  const attention = clients
    .map((c) => ({ c, items: clientAttention(c, summaries.get(c.id)) }))
    .filter((x) => x.items.length)
    .sort((a, b) => b.items.length - a.items.length || a.c.full_name.localeCompare(b.c.full_name));

  // Find a client (e.g. to log a session you're doing with them).
  const results = h('ul', { class: 'home-list find-results', hidden: true });
  const find = h('input', {
    type: 'search', class: 'find-client', placeholder: 'Find a client', 'aria-label': 'Find a client', autocomplete: 'off',
    oninput: () => {
      const q = find.value.trim().toLowerCase();
      const hits = q ? clients.filter((c) => c.full_name.toLowerCase().split(/\s+/).some((part) => part.startsWith(q)) || c.full_name.toLowerCase().includes(q)).slice(0, 6) : [];
      results.hidden = !q;
      fill(results, hits.length
        ? hits.map((c) => homeRow({ kind: 'person', title: c.full_name, meta: clientStatus(c, summaries.get(c.id)), onclick: () => goTo(c, 'workouts') }))
        : h('li', { class: 'muted small find-none' }, 'No client by that name.'));
    },
    onkeydown: (e) => { if (e.key === 'Enter') results.querySelector('.home-row')?.click(); },
  });

  // The next 7 days at a glance; a day opens the calendar on it.
  const openDay = (k) => { state.cal.day = k; const d = dateOf(k); state.cal.month = new Date(d.getFullYear(), d.getMonth(), 1); state.view = 'calendar'; renderClientList(); renderPanel(); window.scrollTo(0, 0); };
  const week = state.sessions ? Array.from({ length: 7 }, (_, i) => addDays(todayK, i)).map((k) => {
    const n = state.sessions.filter((x) => x.status === 'booked' && dayKey(new Date(x.starts_at)) === k).length;
    const d = dateOf(k);
    return h('button', {
      type: 'button', class: 'week-day' + (k === todayK ? ' today' : ''), onclick: () => openDay(k),
      'aria-label': `${d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}: ${n ? plural(n, 'session') : 'no sessions'}`,
    },
      h('span', { class: 'week-dow' }, d.toLocaleDateString(undefined, { weekday: 'short' })),
      h('b', {}, String(d.getDate())),
      h('span', { class: 'week-count' + (n ? '' : ' none') }, n ? String(n) : '\u00a0'));
  }) : null;

  // Phones: Activity and Needs you share one spot, with a switch.
  const pane = state.homePane || 'activity';
  const layout = h('div', { class: 'today-layout', 'data-pane': pane });
  const switchBtn = (key, label) => h('button', {
    type: 'button', role: 'tab', class: 'switch-btn', 'data-key': key, 'aria-selected': String(pane === key),
    onclick: () => { state.homePane = key; layout.dataset.pane = key; layout.querySelectorAll('.switch-btn').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.key === key))); },
  }, label);

  // Everyone's streak, longest first; a streak still to save this week is flagged.
  const streakRows = clients.filter((c) => c.email || summaries.get(c.id)?.stats)
    .map((c) => ({ c, st: summaries.get(c.id)?.stats || null }))
    .sort((a, b) => (b.st?.streak || 0) - (a.st?.streak || 0) || a.c.full_name.localeCompare(b.c.full_name));
  const streaksSection = homeSection('Streaks', null, 'trophy',
    streakRows.length
      ? h('ul', { class: 'home-list streak-list' }, streakRows.map(({ c, st }) => {
          const atRisk = st && st.streak > 0 && !st.thisWeek.hit && !st.thisWeek.excused && st.thisWeek.planned > 0;
          return homeRow({
            when: st?.streak ? `${st.streak} wk` : '–',
            title: c.full_name,
            meta: [st ? streakWeekText(st) : 'No workouts yet', st?.best > (st?.streak || 0) ? `best ${st.best}` : null, atRisk ? 'streak at risk' : null].filter(Boolean).join(' · '),
            onclick: () => goTo(c, 'workouts'),
          });
        }))
      : h('p', { class: 'muted small' }, 'No streaks yet.'));

  fill(ui.panel,
    h('div', { class: 'panel-head' },
      h('div', { class: 'panel-title' },
        h('h2', {}, `Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, `, h('em', {}, TRAINER_NAME)),
        h('p', { class: 'muted small' }, dateOf(todayK).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })))),
    fill(layout,
    h('div', { class: 'home today-panel' },
      state.lifting ? h('div', { class: 'log-start' },
        live ? h('div', { class: 'callout live-continue' },
          h('div', {},
            h('p', { class: 'eyebrow' }, 'Session not finished'),
            h('p', {}, h('b', {}, live.c.full_name), ` · ${live.w.title}`)),
          h('button', { class: 'btn primary small', onclick: () => startLiveSession(live.c, live.w) }, 'Continue')) : null,
        h('button', { class: 'btn primary block', onclick: () => openClientChooser({ onPick: (c) => startLiveSession(c) }) }, '+ Log a session')) : null,
      h('div', { class: 'find-wrap' }, find, results),
      homeSection('Today', state.sessions ? h('button', { class: 'btn ghost small', onclick: () => openDay(todayK) }, 'Calendar') : null, 'sun',
        todayRows.length ? h('ul', { class: 'home-list' }, todayRows) : h('p', { class: 'muted small' }, 'No sessions or birthdays today.'),
        week ? h('div', { class: 'week-ahead', 'aria-label': 'Next 7 days' }, week) : null),
      h('div', { class: 'home-switch', role: 'tablist', 'aria-label': 'Show' },
        switchBtn('activity', 'Activity'),
        switchBtn('attention', `Needs you${attention.length ? ` (${attention.length})` : ''}`),
        switchBtn('streaks', 'Streaks')),
      h('div', { class: 'attention-pane' },
      homeSection(`Needs attention${attention.length ? ` (${attention.length})` : ''}`, null, 'alert',
        attention.length
          ? h('ul', { class: 'home-list' }, attention.map(({ c, items }) => homeRow({
              title: c.full_name, meta: items.map(([label]) => label).join(' · '), onclick: () => open(c, items[0][1]),
            })))
          : h('p', { class: 'muted small' }, 'All caught up. Nobody needs anything from you right now.'))),
      h('div', { class: 'streaks-pane' }, streaksSection)),
    renderActivityFeed(open)));
}

// ---------------------------------------------------------------------------
// Trainer: workouts tab (grouped, compact rows that open)
// ---------------------------------------------------------------------------

function trainerWorkoutRow(w, c, ctx, refresh, open = false) {
  const todayK = today();
  const fb = ctx.feedback?.find((f) => f.workout_id === w.id);
  const missed = !w.is_draft && !w.completed_at && w.workout_date && w.workout_date < todayK;
  const status = w.is_draft ? 'Draft' : w.completed_at ? `✓ Done${fb?.effort ? ` · effort ${fb.effort}` : ''}` : missed ? 'Missed' : w.workout_date === todayK ? 'Today' : 'Planned';
  const meta = [w.added_by === 'client' ? `Added by ${firstName(c.full_name)}` : null, plural((Array.isArray(w.exercises) ? w.exercises : []).length, 'exercise'), w.program_week ? `Week ${w.program_week}` : null, fb?.comment || fb?.factors?.length ? 'Has notes' : null].filter(Boolean).join(' · ');
  const quick = (label, fn, primary = false) => h('button', {
    class: `btn small${primary ? ' primary' : ''}`,
    onclick: (e) => { e.preventDefault(); e.stopPropagation(); fn(); },
  }, label);
  const quickAction = w.is_draft
    ? quick('Publish', async () => {
        const { error } = await sb.from('workouts').update({ is_draft: false }).eq('id', w.id);
        if (error) return toast(error.message, true);
        toast(`Published. ${firstName(c.full_name)} can see it now.`);
        refresh();
      }, true)
    : w.completed_at ? quick('View', () => openWorkoutViewer(w, c))
    : state.lifting ? quick('Log', () => openLogDialog(w, { clientId: c.id, ...ctx, asTrainer: true, onSaved: refresh })) : null;
  const card = workoutCard(w, {
    onChange: refresh,
    trainerFor: c,
    inRow: true,
    ...ctx,
    actions: [
      ...(w.is_draft || !state.lifting ? [] : [['Log', () => openLogDialog(w, { clientId: c.id, ...ctx, asTrainer: true, onSaved: refresh })]]),
      ['Edit', () => openWorkoutEditor(c, w, refresh)],
      ['Duplicate', () => openWorkoutEditor(c, { ...w, id: undefined, title: `${w.title} (copy)`, workout_date: today(), completed_at: null, is_draft: true }, refresh)],
      ...(w.is_draft ? [] : [['Unpublish', async () => {
        const { error } = await sb.from('workouts').update({ is_draft: true }).eq('id', w.id);
        if (error) return toast(error.message, true);
        toast(`Moved back to drafts. ${firstName(c.full_name)} can't see it now.`);
        refresh();
      }]]),
      ['Delete', async () => {
        if (!confirm(`Delete "${w.title}"?`)) return;
        const { error } = await sb.from('workouts').delete().eq('id', w.id);
        if (error) return toast(error.message, true);
        toast('Workout deleted');
        refresh();
      }],
    ],
  });
  return h('details', { class: 'tw' + (w.is_draft ? ' is-draft' : w.completed_at ? ' is-done' : missed ? ' is-missed' : ''), 'data-workout': w.id, open: open || null },
    h('summary', {},
      h('span', { class: 'tw-when' }, w.workout_date ? dayShort(w.workout_date) : 'Any day'),
      h('span', { class: 'tw-what' }, h('b', {}, w.title), h('span', { class: 'muted small' }, meta)),
      h('span', { class: 'tw-status' }, status),
      quickAction),
    h('div', { class: 'tw-body' }, card));
}

// The trainer's window for one finished workout (like Trainerize's): what the
// client did, set by set, with new bests marked, and the comments down the
// side. Replies go to the client's chat, tagged with the workout.
async function openWorkoutViewer(w, c, { onOpenClient } = {}) {
  const who = firstName(c.full_name);
  const main = h('div', { class: 'wv-main' }, h('p', { class: 'muted' }, 'Loading…'));
  const side = h('aside', { class: 'wv-side', 'aria-label': 'Comments' });
  const dlg = h('dialog', { class: 'dialog workout-view', 'aria-label': w.title },
    h('header', { class: 'wv-head' },
      h('div', {},
        h('p', { class: 'eyebrow' }, [w.completed_at ? formatDate(dayKey(new Date(w.completed_at))) : w.workout_date ? formatDate(w.workout_date) : 'Any day', c.full_name].join(' · ')),
        h('h2', {}, w.title),
        h('p', { class: 'muted small' }, [
          w.completed_at ? `✓ Done ${timeText(new Date(w.completed_at))}` : 'Not done yet',
          w.program_week ? `Week ${w.program_week}` : null,
          w.added_by === 'client' ? `Added by ${who}` : null,
        ].filter(Boolean).join(' · '))),
      h('div', { class: 'wv-head-actions' },
        onOpenClient ? h('button', { type: 'button', class: 'btn small', onclick: () => { dlg.close(); onOpenClient(); } }, `${who}’s page`) : null,
        h('button', { type: 'button', class: 'btn ghost small wv-close', 'aria-label': 'Close', onclick: () => dlg.close() }, '✕'))),
    h('div', { class: 'wv-layout' }, main, side));
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // tap outside closes
  document.body.append(dlg);
  dlg.showModal();

  const quiet = (res) => (res.error ? (isMissingTable(res.error) || /workout_id/.test(res.error.message) ? null : (toast(res.error.message, true), null)) : res.data);
  const [logRes, fbRes, maxRes, msgRes] = await Promise.all([
    sb.from('set_logs').select('*').eq('workout_id', w.id),
    sb.from('workout_feedback').select('*').eq('workout_id', w.id).maybeSingle(),
    sb.from('client_maxes').select('*').eq('client_id', c.id).eq('source', 'logged'),
    sb.from('messages').select('*').eq('workout_id', w.id).order('created_at', { ascending: true }),
  ]);
  if (!dlg.isConnected) return;
  const logs = quiet(logRes) || [];
  const fb = quiet(fbRes);
  const msgs = quiet(msgRes); // null before the column exists: no replies here
  // New bests: rep maxes logged around when this workout was finished that match a set in it.
  const doneAt = w.completed_at ? new Date(w.completed_at).getTime() : null;
  const pbs = doneAt == null ? [] : (quiet(maxRes) || []).filter((m) => Math.abs(new Date(m.created_at).getTime() - doneAt) < 6 * 36e5
    && logs.some((l) => l.exercise_id === m.exercise_id && l.reps === m.reps && Number(l.weight_kg) === Number(m.weight_kg)));
  const isPb = (l) => pbs.some((m) => l.exercise_id === m.exercise_id && l.reps === m.reps && Number(l.weight_kg) === Number(m.weight_kg));

  // Main: instructions, then each exercise with its sets.
  const exercises = Array.isArray(w.exercises) ? w.exercises : [];
  const labels = exerciseLabels(exercises);
  const exBlock = ({ e, i }) => {
    const sets = logs.filter((l) => l.exercise_index === i).sort((a, b) => a.set_number - b.set_number);
    return h('li', { class: 'wv-ex' },
      h('div', { class: 'wv-ex-head' },
        exerciseIcon(e, 'ex-icon wv-icon') || h('span', { class: 'wv-icon' }),
        h('div', {},
          h('span', { class: 'wv-label' }, labels[i]),
          h('b', {}, e.name),
          prescription(e) ? h('span', { class: 'ex-meta' }, prescription(e)) : null)),
      sets.length
        ? h('ol', { class: 'wv-sets' }, sets.map((l) => h('li', {},
            h('span', { class: 'wv-set-n' }, `Set ${l.set_number}`),
            h('span', {}, setText(l) || '–'),
            isPb(l) ? h('span', { class: 'feed-badge' }, 'PB') : null)))
        : h('p', { class: 'muted small wv-nolog' }, w.completed_at ? 'Nothing logged' : 'Not logged yet'));
  };
  const roundsTxt = (r) => `${String(r).trim()} round${String(r).trim() === '1' ? '' : 's'}`;
  const sections = exerciseSections(exercises).map((sec) => (sec.warmup
    ? h('section', { class: 'wv-group' }, h('p', { class: 'eyebrow wv-group-label' }, sec.rounds ? `Warm up · ${roundsTxt(sec.rounds)}` : 'Warm up'),
        h('ul', { class: 'wv-warmup' }, sec.items.map(({ e }) => h('li', {}, e.name, e.reps ? h('span', { class: 'muted' }, ` · ${repsText(e.reps)}`) : null))))
    : sec.group
      ? h('section', { class: 'wv-group superset' }, h('p', { class: 'eyebrow wv-group-label' }, `Superset${sec.rounds ? ` · ${roundsTxt(sec.rounds)}` : ''}`),
          h('ol', { class: 'wv-list' }, sec.items.map(exBlock)))
      : h('ol', { class: 'wv-list' }, sec.items.map(exBlock))));
  fill(main,
    w.notes ? workoutNotes(w.notes, w.program_week) : null,
    exercises.length ? sections : h('p', { class: 'muted small' }, 'No exercises listed.'));

  // Side: the client's comments and check-in, new bests, then replies.
  const thread = h('ol', { class: 'wv-thread' });
  const stripTag = (body) => body.replace(/^On “[^”]*”: /, '');
  const drawThread = () => fill(thread, (msgs || []).map((m) => h('li', { class: 'wv-msg' + (m.sender === 'trainer' ? ' mine' : '') },
    h('p', { class: 'wv-msg-who' }, m.sender === 'trainer' ? TRAINER_NAME : who, ' ', h('time', { datetime: m.created_at }, formatDateTime(m.created_at))),
    h('p', {}, stripTag(m.body)))));
  drawThread();
  const factors = fb?.factors || [];
  const hasFb = !!(fb && (fb.effort || factors.length || fb.factors_note || fb.comment));
  const input = h('textarea', { rows: '2', maxlength: '3800', placeholder: `Comment for ${who}…`, 'aria-label': `Comment for ${who}` });
  const send = h('button', { type: 'submit', class: 'btn primary small' }, 'Send');
  const reply = msgs ? h('form', {
    class: 'wv-reply',
    onsubmit: async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      send.disabled = true;
      const { data, error } = await sb.from('messages')
        .insert({ client_id: c.id, sender: 'trainer', body: `On “${w.title}”: ${text}`, workout_id: w.id }).select().single();
      send.disabled = false;
      if (error) return toast(error.message, true);
      input.value = '';
      msgs.push(data);
      drawThread();
      if (state.overview) { state.overview.lastMsg.set(c.id, data); renderClientList(); }
      toast(`Sent. ${who} sees it in Chat.`);
    },
  }, input, h('div', { class: 'row-between' }, h('span', { class: 'muted small' }, `Goes to ${who}’s chat`), send)) : null;
  fill(side,
    h('h3', { class: 'eyebrow' }, 'Comments'),
    hasFb ? h('div', { class: 'wv-fb' },
      h('p', { class: 'wv-msg-who' }, who, fb.updated_at || fb.created_at ? h('time', {}, ` ${formatDateTime(fb.updated_at || fb.created_at)}`) : null),
      fb.effort ? h('p', { class: 'wv-effort' }, h('b', {}, `Effort ${fb.effort}/10`), ' for the whole workout') : null,
      factors.length ? h('div', { class: 'chips' }, factors.map((k) => h('span', { class: 'chip' }, factorLabel(k)))) : null,
      fb.factors_note ? h('p', { class: 'small' }, fb.factors_note) : null,
      fb.comment ? h('p', { class: 'feedback-comment' }, fb.comment) : null) : null,
    pbs.length ? h('div', { class: 'wv-pbs' },
      h('p', { class: 'wv-msg-who' }, `🏆 ${plural(pbs.length, 'new best')}`),
      h('ul', {}, pbs.map((m) => h('li', {}, `${state.library.find((x) => x.id === m.exercise_id)?.name || 'Lift'}: ${m.reps}RM ${kg(m.weight_kg)}`)))) : null,
    !hasFb && !pbs.length && !msgs?.length ? h('p', { class: 'muted small' }, `${who} didn’t leave a comment on this one.`) : null,
    thread,
    reply);
}

// The "+ New" button: a small menu of what to create.
function newMenu(items) {
  const menu = h('details', { class: 'new-menu' },
    h('summary', { class: 'btn primary' }, '+ New'),
    h('div', { class: 'menu', role: 'menu' }, items.filter(Boolean).map(([label, fn]) => h('button', {
      type: 'button', role: 'menuitem',
      onclick: () => { menu.open = false; fn(); },
    }, label))));
  return menu;
}
// One listener closes any open "+ New" menu when you click elsewhere.
document.addEventListener('click', (e) => {
  for (const m of document.querySelectorAll('.new-menu[open]')) if (!m.contains(e.target)) m.open = false;
});

async function renderTrainerWorkouts(body, c) {
  const list = h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Loading…'));
  const refresh = () => { renderTrainerWorkouts(body, c); loadOverview().then(() => { renderClientList(); refreshPanelSummary(c); }); };
  const reminder = h('div');
  const programsEl = h('div');
  const streakEl = h('div');
  let programsReady = false;
  const toolbar = h('div', { class: 'row-between' }, h('h3', {}, 'Workouts'), h('span'));
  const drawToolbar = () => toolbar.lastChild.replaceWith(newMenu([
    state.lifting ? ['Log a session now', () => openWorkoutEditor(c, null, refresh, { logNow: true })] : null,
    ['Workout', () => openWorkoutEditor(c, null, refresh)],
    programsReady ? ['Program (a block of weeks)', () => openProgramDialog(c, null, refresh)] : null,
  ]));
  drawToolbar();
  body.replaceChildren(reminder, streakEl, programsEl, toolbar, list);
  // Programs (hidden until the database has them).
  loadPrograms(c.id).then((programs) => {
    if (!programs || !programsEl.isConnected) return;
    programsReady = true;
    drawToolbar();
    const live = programs.filter((pr) => pr.status !== 'past');
    const done = programs.filter((pr) => pr.status === 'past').sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));
    if (programs.length) {
      fill(programsEl, h('h3', {}, 'Programs'),
        live.length ? h('div', { class: 'stack' }, live.map((pr) => programCard(c, pr, refresh))) : null,
        done.length ? h('details', { class: 'prog-week past-programs' },
          h('summary', {}, h('span', { class: 'prog-week-title' }, 'Past programs'), h('span', { class: 'muted small' }, String(done.length))),
          h('div', { class: 'stack' }, done.map((pr) => programCard(c, pr, refresh)))) : null);
    }
  });
  // A private reminder of injuries while planning (from the consult notes).
  sb.from('client_notes').select('injuries').eq('client_id', c.id).maybeSingle().then(({ data }) => {
    if (data?.injuries?.trim() && reminder.isConnected) reminder.replaceWith(goalsBox('Injuries and conditions · private', data.injuries.trim()));
  });

  const [{ data, error }, ctx, excused] = await Promise.all([
    sb.from('workouts').select('*').neq('added_by', 'import').eq('client_id', c.id),
    loadTrainingData(c.id),
    loadExcused(c.id),
  ]);
  if (!list.isConnected) return;
  if (error) { list.replaceChildren(h('p', { class: 'error' }, error.message)); return; }
  const published = data.filter((w) => !w.is_draft);
  if (published.length) streakEl.replaceWith(trainerStreakCard(c, published, excused, refresh));
  if (!data.length) {
    list.replaceChildren(h('p', { class: 'muted' }, `No workouts yet. Tap + New to write ${firstName(c.full_name)}'s first one.`));
    return;
  }

  // Group: drafts, this week, coming up, then past (folded away).
  const todayK = today();
  const weekStart = mondayKey(todayK);
  const weekEnd = addDays(weekStart, 6);
  const asc = (a, b) => (a.workout_date || '9999').localeCompare(b.workout_date || '9999') || a.created_at.localeCompare(b.created_at);
  const drafts = data.filter((w) => w.is_draft).sort(asc);
  const thisWeek = published.filter((w) => w.workout_date && w.workout_date >= weekStart && w.workout_date <= weekEnd).sort(asc);
  const coming = published.filter((w) => !w.completed_at && (!w.workout_date || w.workout_date > weekEnd)).sort(asc);
  const past = published.filter((w) => !thisWeek.includes(w) && !coming.includes(w)).sort((a, b) => -asc(a, b));
  const row = (w) => trainerWorkoutRow(w, c, ctx, refresh);
  const publishAll = drafts.length > 1 ? h('button', {
    class: 'btn small',
    onclick: async () => {
      if (!confirm(`Publish ${drafts.length} drafts? ${firstName(c.full_name)} will be able to see them straight away.`)) return;
      const { error: pubError } = await sb.from('workouts').update({ is_draft: false }).in('id', drafts.map((w) => w.id));
      if (pubError) return toast(pubError.message, true);
      toast(`Published. ${firstName(c.full_name)} can see them now.`);
      refresh();
    },
  }, `Publish all (${drafts.length})`) : null;
  const group = (title, items, action = null) => (items.length ? h('section', { class: 'tw-group' },
    h('div', { class: 'row-between' }, h('h4', { class: 'eyebrow' }, `${title} (${items.length})`), action),
    h('div', { class: 'tw-list' }, items.map(row))) : null);
  fill(list,
    group('Drafts', drafts, publishAll),
    group('This week', thisWeek),
    group('Coming up', coming),
    past.length ? h('details', { class: 'tw-past' },
      h('summary', {}, `Past workouts (${past.length})`),
      h('div', { class: 'tw-list' }, past.map(row))) : null);
  // Came from the activity feed: open that workout (and Past workouts if it's
  // in there), so its logged weights and reps are right there.
  const focus = state.focusWorkout && list.querySelector(`.tw[data-workout="${CSS.escape(state.focusWorkout)}"]`);
  state.focusWorkout = null;
  if (focus) {
    const fold = focus.closest('.tw-past');
    if (fold) fold.open = true;
    focus.open = true;
    focus.classList.add('is-focus');
    requestAnimationFrame(() => focus.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }
}

// Keeps the summary under the client's name current after changes.
function refreshPanelSummary(c) {
  const el = ui.panel?.querySelector('.client-summary');
  const fresh = clientSummaryLine(c);
  if (el && fresh) el.replaceWith(fresh);
  const st = ui.panel?.querySelector('.client-streak');
  const freshSt = clientStreakLine(c);
  if (st && freshSt) st.replaceWith(freshSt);
}

const blankExercise = () => ({ name: '', exercise_id: '', sets: '', reps: '', pct: '', rm: '1', load: '', rest: '', notes: '', group: '' });
const GROUP_CHOICES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const RM_CHOICES = [1, 2, 3, 4, 5, 6, 8, 10];

// opts.template = { label, onSave(payload) } edits a program's workout
// template instead: no date and no publishing; onSave stores it and may
// return an error message.
function openWorkoutEditor(client, workout, onSaved, opts = {}) {
  const tpl = opts.template;
  const logNow = !!opts.logNow;
  const isNew = !workout?.id;
  const title = h('input', { required: true, maxlength: '120', value: workout?.title || (logNow ? `Session with ${TRAINER_NAME}` : ''), placeholder: 'e.g. Lower body strength' });
  const date = h('input', { type: 'date', value: workout ? (workout.workout_date || '') : today() });
  const notes = h('textarea', { rows: '3', value: workout?.notes || '', placeholder: 'Warm-up, focus points, how it should feel…' });
  const rows = (workout?.exercises || []).map((e) => ({ ...blankExercise(), ...e }));
  if (!rows.length) rows.push(blankExercise());

  // A new workout can go to other clients too (e.g. two clients training
  // together): each gets their own copy to log.
  const others = isNew && !tpl && !logNow ? state.clients.filter((c) => c.id !== client.id && c.email).sort((a, b) => a.full_name.localeCompare(b.full_name)) : [];
  const alsoFor = new Set();
  const alsoField = others.length ? field('Also add for (optional)', h('div', { class: 'chips' }, others.map((c) => {
    const chip = h('button', {
      type: 'button', class: 'chip-toggle', 'aria-pressed': 'false',
      onclick: () => {
        if (alsoFor.has(c.id)) alsoFor.delete(c.id); else alsoFor.add(c.id);
        chip.setAttribute('aria-pressed', String(alsoFor.has(c.id)));
      },
    }, c.full_name);
    return chip;
  })), 'Training people together? Pick them and they each get their own copy to log.') : null;

  const exList = h('div', { class: 'ex-editor' });
  const iconBtn = (label, text, disabled, onclick) =>
    h('button', { type: 'button', class: 'btn ghost icon', 'aria-label': label, title: label, disabled, onclick }, text);

  function drawRows() {
    exList.replaceChildren(...rows.map((r, i) => {
      const input = (key, placeholder, cls, extra = {}) =>
        h('input', { value: r[key] || '', placeholder, 'aria-label': placeholder, class: cls, oninput: (e) => { r[key] = e.target.value; }, ...extra });
      // Small visible labels, so filled-in boxes still say what they are.
      const mini = (label, control) => h('label', { class: 'mini-field' }, h('span', { 'aria-hidden': 'true' }, label), control);
      const groupSelect = h('select', { 'aria-label': 'Superset', onchange: (e) => { r.group = e.target.value; } },
        h('option', { value: '' }, 'No'),
        h('option', { value: WARMUP, selected: String(r.group || '').toUpperCase() === WARMUP }, 'Warm up'),
        GROUP_CHOICES.map((g) => h('option', { value: g, selected: String(r.group || '').toUpperCase() === g }, `Superset ${g}`)));
      const rmSelect = h('select', { 'aria-label': 'Percentage of which rep max', onchange: (e) => { r.rm = e.target.value; } },
        RM_CHOICES.map((n) => h('option', { value: String(n), selected: String(r.rm || '1') === String(n) }, `of ${n}RM`)));
      return h('div', { class: 'ex-row' },
        h('div', { class: 'ex-row-head' },
          h('span', { class: 'eyebrow' }, `Exercise ${String(i + 1).padStart(2, '0')}`),
          h('div', { class: 'actions' },
            iconBtn('Move up', '↑', i === 0, () => { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; drawRows(); }),
            iconBtn('Move down', '↓', i === rows.length - 1, () => { [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; drawRows(); }),
            iconBtn('Remove exercise', '✕', false, () => { rows.splice(i, 1); drawRows(); }))),
        input('name', 'Exercise name', 'ex-name', { list: 'library-names', autocomplete: 'off' }),
        h('div', { class: 'ex-grid' },
          mini('Sets', input('sets', 'Sets')),
          mini('Reps', input('reps', 'Reps / time')),
          state.lifting ? mini('% of max', input('pct', '% of max (e.g. 70)', '', { inputmode: 'decimal' })) : null,
          state.lifting ? mini('Of', rmSelect) : null,
          mini('Load', input('load', 'Load (e.g. 20 kg)')),
          mini('Rest', input('rest', 'Rest (e.g. 90s)')),
          mini('Superset / warm up', groupSelect)),
        input('notes', 'Coaching notes (optional)'));
    }));
  }
  drawRows();

  openDialog({
    title: tpl ? tpl.label : logNow ? `Session with ${client.full_name}` : isNew ? `New workout for ${client.full_name}` : 'Edit workout',
    wide: true,
    altSubmitLabel: tpl || logNow ? null : 'Save as draft',
    submitLabel: tpl ? 'Save workout' : logNow ? 'Next: enter weights and reps' : workout?.id && !workout.is_draft ? 'Save' : 'Publish',
    fields: [
      logNow ? h('p', { class: 'muted small' }, `Add the exercises you're doing together. Next you'll enter the weights and reps, and it's saved to ${firstName(client.full_name)}'s history.`) : null,
      field('Title', title),
      tpl ? null : field('Date', date, logNow ? null : 'Leave empty for a workout they can do any time.'),
      alsoField,
      logNow ? null : field('Notes', notes),
      libraryDatalist(),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Exercises'),
        logNow ? null : h('span', { class: 'muted small' }, 'Pick from your library or type a new name (new names are added to the library). For a percentage, fill in "% of max" and choose which rep max; the client sees the weight worked out for them. For a superset, give exercises next to each other the same letter: the sets on the first are the rounds, and the rest on the last is the rest after each round. Choose "Warm up" for warm-up exercises: clients see them as one list with a single tick, with nothing to log.'),
        exList,
        h('button', { type: 'button', class: 'btn', onclick: () => { rows.push(blankExercise()); drawRows(); exList.lastChild?.querySelector('input')?.focus(); } }, '+ Add exercise')),
    ],
    onSubmit: async (action) => {
      const named = rows.filter((r) => r.name.trim());
      for (const r of named) {
        const pct = String(r.pct || '').trim();
        if (pct && !(Number(pct) > 0 && Number(pct) <= 150)) return `"${r.name.trim()}": the percentage should be a number such as 70.`;
      }
      // New exercise names join the library, so it builds itself as you write.
      const newNames = new Map();
      for (const r of named) {
        const key = libKey(r.name);
        if (!state.library.some((x) => libKey(x.name) === key)) newNames.set(key, r.name.trim());
      }
      if (newNames.size && state.lifting) {
        const { error: libError } = await sb.from('exercises').insert([...newNames.values()].map((name) => ({ name })));
        if (libError && libError.code !== '23505') return libError.message;
        await loadLibrary();
      }
      const exercises = named.map((r) => {
        const clean = Object.fromEntries(Object.keys(blankExercise()).map((k) => [k, String(r[k] || '').trim()]));
        clean.exercise_id = findLib({ name: clean.name })?.id || '';
        clean.rm = clean.pct ? clean.rm || '1' : '';
        return clean;
      });
      if (tpl) {
        const problem = await tpl.onSave({ title: title.value.trim(), notes: notes.value.trim(), exercises });
        if (problem) return problem;
        onSaved?.();
        return;
      }
      const payload = {
        client_id: client.id,
        title: title.value.trim(),
        workout_date: date.value || null,
        notes: notes.value.trim(),
        exercises,
        is_draft: action === 'alt',
      };
      if (logNow) {
        if (!exercises.length) return 'Add at least one exercise.';
        const { data: w, error: insError } = await sb.from('workouts').insert(payload).select().single();
        if (insError) return insError.message;
        const ctx = await loadTrainingData(client.id);
        // Opens once this dialog has closed.
        setTimeout(() => openLogDialog(w, { clientId: client.id, ...ctx, feedback: null, asTrainer: true, onSaved }), 0);
        return;
      }
      const { error } = isNew
        ? await sb.from('workouts').insert([payload, ...[...alsoFor].map((id) => ({ ...payload, client_id: id }))])
        : await sb.from('workouts').update(payload).eq('id', workout.id);
      if (error) return error.message;
      const who = listText([client, ...others.filter((c) => alsoFor.has(c.id))].map((c) => firstName(c.full_name)));
      const many = alsoFor.size > 0;
      toast(payload.is_draft
        ? `Saved as a draft. ${who} can't see it yet.`
        : `Published. ${who} can see ${many ? 'their copies' : 'it'} now.`);
      onSaved();
    },
  });
}

// Workout notes. Lines like "Week 3: 2 min run, 2 min walk × 6" become a
// week-by-week plan, with the week they're on (program_week) picked out;
// "- " lines become a bullet list; everything else stays as paragraphs.
const WEEK_LINE = /^weeks?\s+(\d+)(?:\s*[–-]\s*(\d+))?\s*[:·–-]\s*(.+)$/i;
function workoutNotes(text, week = null, cls = 'notes') {
  const lines = String(text).split('\n').map((l) => l.trim());
  if (!lines.some((l) => WEEK_LINE.test(l) || l.startsWith('- '))) return h('p', { class: cls }, text);
  const out = [];
  let list = null;
  let plan = null;
  for (const l of lines) {
    const m = l.match(WEEK_LINE);
    if (m) {
      const from = Number(m[1]);
      const to = Number(m[2] || m[1]);
      const now = week != null && week >= from && week <= to;
      if (!plan) { plan = h('ol', { class: 'week-plan' }); out.push(plan); }
      plan.append(h('li', { class: now ? 'now' : null },
        h('span', { class: 'week-plan-wk' }, m[2] ? `Weeks ${from}–${to}` : `Week ${from}`),
        h('span', {}, m[3]),
        now ? h('span', { class: 'badge' }, 'This week') : null));
      list = null;
      continue;
    }
    plan = l ? null : plan;
    if (l.startsWith('- ')) {
      if (!list) { list = h('ul', { class: 'notes-list' }); out.push(list); }
      list.append(h('li', {}, l.slice(2)));
      continue;
    }
    list = null;
    if (l) out.push(h('p', {}, l));
  }
  return h('div', { class: `${cls} workout-notes` }, out);
}

// A read-only look at a workout (a program's workouts have no date or log).
function openWorkoutView(t, { label = '', onEdit = null } = {}) {
  const exercises = Array.isArray(t.exercises) ? t.exercises : [];
  const dlg = h('dialog', { class: 'dialog wide', 'aria-labelledby': 'workout-view-title' },
    label ? h('p', { class: 'eyebrow' }, label) : null,
    h('h2', { id: 'workout-view-title' }, t.title || 'Workout'),
    t.notes ? workoutNotes(t.notes) : null,
    exercises.length
      ? h('ol', { class: 'exercise-list' + (hasGroups(exercises) ? ' lettered' : '') }, exercises.map((e, i) => h('li', { 'data-label': exerciseLabels(exercises)[i] },
          h('span', { class: 'ex-title' }, e.name),
          prescription(e) ? h('span', { class: 'ex-meta' }, prescription(e)) : null,
          e.notes ? h('span', { class: 'ex-notes' }, e.notes) : null)))
      : h('p', { class: 'muted small' }, 'No exercises listed.'),
    h('form', { method: 'dialog', class: 'dialog-actions' },
      onEdit ? h('button', { type: 'button', class: 'btn', onclick: () => { dlg.close(); onEdit(); } }, 'Edit') : h('span'),
      h('button', { class: 'btn primary' }, 'Close')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

// ---------------------------------------------------------------------------
// Shared: workout card
// ---------------------------------------------------------------------------

function workoutCard(w, { actions = [], onChange, trainerFor, maxes = [], logs = [], feedback = null, onLog, inRow = false }) {
  const exercises = Array.isArray(w.exercises) ? w.exercises : [];
  const labels = exerciseLabels(exercises);
  const done = !!w.completed_at;
  const draft = !!w.is_draft;
  const myLogs = logs.filter((l) => l.workout_id === w.id);
  const hasLogs = myLogs.length > 0;
  const who = trainerFor ? firstName(trainerFor.full_name) : null;

  const logBtn = onLog && !draft ? h('button', { class: 'btn' + (!done && !hasLogs ? ' primary' : done ? ' ghost' : ''), onclick: onLog },
    done ? 'View workout' : hasLogs ? 'Continue workout' : 'Start workout') : null;
  const toggle = h('button', {
    class: 'btn' + (done || (onLog && !hasLogs) ? '' : ' primary'),
    onclick: async () => {
      toggle.disabled = true;
      // A client ticking it off puts it on today, the day they did it.
      const { error } = await sb.rpc('set_workout_completed', { p_workout_id: w.id, p_done: !done, ...(!done && !trainerFor ? { p_date: today() } : {}) });
      toggle.disabled = false;
      if (error) return toast(error.message, true);
      if (!done) toast('Nice work! Workout marked as done.');
      // Clients get the optional "how were you feeling?" check-in.
      if (!done && !trainerFor && feedback) {
        openCheckinDialog(w, { clientId: w.client_id, existing: feedback.find((f) => f.workout_id === w.id), includeComment: true, onDone: onChange });
      } else onChange();
    },
  }, done ? 'Mark as not done' : 'Mark as done');
  const fb = feedback?.find((f) => f.workout_id === w.id);

  const publish = draft ? h('button', {
    class: 'btn primary',
    onclick: async () => {
      publish.disabled = true;
      const { error } = await sb.from('workouts').update({ is_draft: false }).eq('id', w.id);
      publish.disabled = false;
      if (error) return toast(error.message, true);
      toast(`Published. ${firstName(trainerFor?.full_name)} can see it now.`);
      onChange();
    },
  }, 'Publish') : null;

  return h('article', { class: 'card workout' + (draft ? ' draft' : done ? ' done' : '') },
    h('div', { class: 'row-between top' },
      h('div', {},
        // Inside a trainer's workout row, the row already shows the date and title.
        inRow ? null : h('p', { class: 'eyebrow' }, [w.workout_date ? formatDate(w.workout_date) : 'Any day', w.program_week ? `Week ${w.program_week}` : null].filter(Boolean).join(' · ')),
        inRow ? null : h('h4', {}, w.title),
        draft ? h('span', { class: 'badge' }, `Draft · not visible to ${firstName(trainerFor?.full_name)}`) : null,
        !draft && done ? h('span', { class: 'badge' }, `✓ Done · ${formatDateTime(w.completed_at)}`) : null),
      actions.length ? h('div', { class: 'actions' },
        actions.map(([label, fn]) => h('button', { class: 'btn ghost small' + (label === 'Delete' ? ' danger-text' : ''), onclick: fn }, label))) : null),
    w.notes ? workoutNotes(w.notes, w.program_week) : null,
    exercises.length
      ? h('ol', { class: 'exercise-list' + (hasGroups(exercises) ? ' lettered' : '') }, exercises.map((e, i) => {
          const target = state.lifting ? targetFor(e, maxes) : null;
          const sets = myLogs.filter((l) => l.exercise_index === i).sort((a, b) => a.set_number - b.set_number);
          return h('li', { 'data-label': labels[i] },
            h('span', { class: 'ex-title' }, e.name),
            prescription(e) ? h('span', { class: 'ex-meta' }, prescription(e)) : null,
            target ? h('span', { class: 'ex-target' }, targetText(target, who)) : null,
            e.notes ? h('span', { class: 'ex-notes' }, e.notes) : null,
            sets.length ? h('span', { class: 'ex-logged' }, h('strong', {}, 'Logged: '), sets.map(setText).join(' · ')) : null,
            howTo(e));
        }))
      : h('p', { class: 'muted small' }, 'No exercises listed.'),
    fb ? feedbackBox(fb, who) : null,
    h('div', { class: 'row-end actions' }, draft ? publish : [logBtn, toggle]));
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

function renderClientApp() {
  closeChat();
  state.leavePage = null;
  // The health form comes first, before anything else in the app.
  if (state.health && !state.health.completed_at) return renderHealthForm({ first: true });
  if (state.editHealth) return renderHealthForm({ first: false });
  if (state.activeWorkout) return renderWorkoutPage();
  if (state.activeProgram) return renderProgramPage();
  if (state.tab === 'sessions') state.tab = 'calendar'; // sessions now live on the calendar
  if (state.tab === 'workouts') state.tab = 'program';  // workouts now live under Program
  if (state.tab === 'lifts') state.tab = 'progress';    // lifts now live under Progress
  const body = h('div', { class: 'tab-body' });
  mount(header(), h('main', { class: 'client-main' },
    h('h1', {}, 'Hi ', h('em', {}, firstName(state.me.full_name))),
    body), clientNav());
  if (state.tab === 'home' || (state.tab === 'notices' && !state.notices) || (state.tab === 'wins' && !state.community)) renderClientHome(body);
  else if (state.tab === 'wins') renderClientWins(body);
  else if (state.tab === 'calendar') renderClientCalendar(body);
  else if (state.tab === 'program') renderClientProgramTab(body);
  else if (state.tab === 'progress') renderClientProgress(body);
  else if (state.tab === 'notices') renderClientNotices(body);
  else renderChat(body, state.me.id, 'client');
}

// ---------------------------------------------------------------------------
// Client: Program tab (current program, other workouts, past programs)
// ---------------------------------------------------------------------------

// Splits scheduled programs into the current one and past ones. A program
// stays "current" until a week after its last workout.
function sortPrograms(programs, workouts) {
  const todayK = today();
  const forOngoing = (programs || []).find((p) => p.status === 'scheduled' && p.ongoing);
  const scheduled = (programs || []).filter((p) => p.status === 'scheduled').map((p) => {
    const ws = workouts.filter((w) => w.program_id === p.id);
    const dates = ws.map((w) => w.workout_date).filter(Boolean).sort();
    return { p, ws, first: dates[0] || p.start_date, last: dates.at(-1) || p.start_date };
  }).sort((a, b) => (b.first || '').localeCompare(a.first || ''));
  const current = (forOngoing && scheduled.find((x) => x.p === forOngoing)) || scheduled.find((x) => x.last && x.last >= addDays(todayK, -7)) || null;
  return { current, past: scheduled.filter((x) => x !== current) };
}

// Last day of a finished program: when an ongoing one was ended, else start + weeks.
const programEnd = (p) => p.ended_on || (p.start_date ? addDays(p.start_date, p.weeks * 7 - 1) : null);
const programWeeksText = (p) => {
  const end = programEnd(p);
  const wks = p.ongoing && p.start_date && end ? Math.max(1, Math.round((dateOf(end) - dateOf(p.start_date)) / 6048e5)) : p.weeks;
  return `${wks} week${wks === 1 ? '' : 's'}`;
};
const offerLine = (p) => (p.ongoing
  ? `Ongoing · ${p.days_per_week} workout${p.days_per_week === 1 ? '' : 's'} to pick from`
  : `${p.weeks} week${p.weeks === 1 ? '' : 's'} · ${p.days_per_week} workout${p.days_per_week === 1 ? '' : 's'} a week`);

// Ongoing programs: start one of its workouts on a day (today unless given).
// Today's opens straight away; a later day is just planned.
async function startOngoing(pr, i, date = null) {
  const { data, error } = await sb.rpc('start_ongoing_workout', { p_program_id: pr.id, p_day: i, p_date: date || today() });
  if (error) { toast(error.message, true); return null; }
  if (!date || date === today()) { state.activeWorkout = data; renderClientApp(); }
  return data;
}

// The client's ongoing program on the Program tab: its workouts, each with Start.
function ongoingBlock({ p: pr, ws }) {
  const todayK = today();
  const done = ws.filter((w) => w.completed_at).sort((a, b) => (a.workout_date || '').localeCompare(b.workout_date || ''));
  const weekStart = mondayKey(todayK);
  const rows = (pr.templates || []).map((t, i) => {
    if (!t) return null;
    const mine = done.filter((w) => w.program_day === i);
    const open = ws.find((w) => w.program_day === i && !w.completed_at && w.workout_date === todayK);
    const n = (t.exercises || []).length;
    return h('li', { class: 'prog-row' + (open ? ' today' : '') },
      h('div', { class: 'prog-row-date' }, h('span', {}, 'Workout'), h('b', {}, letter(i))),
      h('div', { class: 'prog-row-main' },
        h('b', {}, t.title),
        h('span', {}, [`${n} exercise${n === 1 ? '' : 's'}`, mine.length ? `Last done ${shortDay(mine.at(-1).workout_date)}` : 'Not done yet'].join(' · '))),
      state.lifting ? h('button', { class: 'btn small' + (open ? ' primary' : ''), onclick: () => startOngoing(pr, i) }, open ? 'Continue' : 'Start') : null);
  });
  const recent = done.slice(-8).reverse();
  return h('section', { class: 'program-current' },
    h('p', { class: 'eyebrow' }, 'Your program · ongoing'),
    h('h2', { class: 'program-title' }, pr.title),
    aimBox(pr),
    h('div', { class: 'program-facts' },
      h('div', {}, h('b', {}, String(done.length)), h('span', {}, 'workouts done')),
      h('div', {}, h('b', {}, String(done.filter((w) => (w.workout_date || '') >= weekStart).length)), h('span', {}, 'this week')),
      h('div', {}, h('b', { class: 'facts-days' }, pr.start_date ? shortDay(pr.start_date) : '–'), h('span', {}, 'started'))),
    h('p', { class: 'muted small' }, 'Do whichever workout suits you each time you train. It goes on your calendar on the day you do it.'),
    h('ol', { class: 'prog-rows' }, rows),
    recent.length ? h('details', { class: 'prog-week' },
      h('summary', {}, h('span', { class: 'prog-week-title' }, 'Done lately'), h('span', { class: 'muted small' }, String(done.length))),
      h('ol', { class: 'prog-rows' }, recent.map(programRow))) : null);
}

// Programs started without set days: workouts with no day yet, in the order to do them.
const toPlan = (workouts) => workouts
  .filter((w) => w.program_id && !w.workout_date && !w.completed_at)
  .sort((a, b) => (a.program_week || 0) - (b.program_week || 0) || a.created_at.localeCompare(b.created_at));

// The week a client is up to: the first week with something left to do.
const currentWeekOf = (pr, ws) => Math.min(...ws.filter((w) => !w.completed_at).map((w) => w.program_week || pr.weeks), pr.weeks);

// One workout in a program week.
function programRow(w) {
  const todayK = today();
  const done = !!w.completed_at;
  const isToday = w.workout_date === todayK;
  const missed = !done && w.workout_date && w.workout_date < todayK;
  const n = (w.exercises || []).length;
  const d = w.workout_date ? dateOf(w.workout_date) : null;
  return h('li', { class: 'prog-row' + (done ? ' done' : '') + (isToday ? ' today' : '') + (missed ? ' missed' : '') },
    h('div', { class: 'prog-row-date' },
      h('span', {}, d ? d.toLocaleDateString(undefined, { weekday: 'short' }) : 'Any'),
      h('b', {}, d ? String(d.getDate()) : '–')),
    h('div', { class: 'prog-row-main' },
      h('b', {}, w.title),
      h('span', {}, [`${n} exercise${n === 1 ? '' : 's'}`, done ? '✓ Done' : isToday ? 'Today' : missed ? 'Missed' : null].filter(Boolean).join(' · '))),
    h('button', {
      class: 'btn small' + (!done && (isToday || missed) ? ' primary' : done ? ' ghost' : ''),
      onclick: () => { state.activeWorkout = w.id; renderClientApp(); },
    }, done ? 'View' : isToday || missed || !w.workout_date ? 'Start' : 'Preview'));
}

// A program's workouts, week by week; the week the client is up to is open.
function programWeeks(pr, ws, openWeek) {
  const byDate = (a, b) => (a.workout_date || '').localeCompare(b.workout_date || '');
  return Array.from({ length: pr.weeks }, (_, i) => i + 1).map((n) => {
    const list = ws.filter((w) => w.program_week === n).sort(byDate);
    if (!list.length) return null;
    const done = list.filter((w) => w.completed_at).length;
    const dates = list.map((w) => w.workout_date).filter(Boolean);
    const range = dates.length ? `${dateOf(dates[0]).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${dateOf(dates.at(-1)).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : '';
    return h('details', { class: 'prog-week', open: n === openWeek || null },
      h('summary', {},
        h('span', { class: 'prog-week-title' }, `Week ${n}`),
        h('span', { class: 'muted small' }, range),
        h('span', { class: 'prog-week-count' + (done === list.length ? ' complete' : '') }, done === list.length ? '✓ Done' : `${done}/${list.length}`)),
      h('ol', { class: 'prog-rows' }, list.map(programRow)));
  });
}

// Week number, workouts done and training days as three tiles.
function programFacts(pr, ws) {
  const done = ws.filter((w) => w.completed_at).length;
  const week = ws.length ? currentWeekOf(pr, ws) : 1;
  return h('div', { class: 'program-facts' },
    h('div', {}, h('b', {}, `${done === ws.length && ws.length ? pr.weeks : week}/${pr.weeks}`), h('span', {}, 'weeks')),
    h('div', {}, h('b', {}, `${done}/${ws.length}`), h('span', {}, 'workouts done')),
    h('div', {}, h('b', { class: 'facts-days' }, daysText(pr.training_days) || '–'), h('span', {}, 'training days')));
}

const aimBox = (pr) => (pr.notes ? h('div', { class: 'goals program-aim' }, h('p', { class: 'eyebrow' }, `From ${TRAINER_NAME}`), h('p', {}, pr.notes)) : null);

async function renderClientProgramTab(body) {
  body.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  const [{ data, error }, ctx, programs] = await Promise.all([
    sb.from('workouts').select('*').neq('added_by', 'import').eq('client_id', state.me.id).eq('is_draft', false)
      .order('workout_date', { ascending: true, nullsFirst: true })
      .order('created_at', { ascending: true }),
    loadTrainingData(state.me.id),
    state.myPrograms !== null ? loadPrograms(state.me.id) : Promise.resolve(null),
  ]);
  if (!body.isConnected) return;
  if (error) { body.replaceChildren(h('p', { class: 'error' }, error.message)); return; }
  if (programs) state.myPrograms = programs;
  const refresh = () => renderClientProgramTab(body);
  const { current, past } = sortPrograms(programs, data);
  const offered = (programs || []).find((p) => p.status === 'offered');
  const inPrograms = new Set([current, ...past].filter(Boolean).flatMap((x) => x.ws.map((w) => w.id)));
  const others = data.filter((w) => !inPrograms.has(w.id));

  const offerCard = offered ? h('section', { class: 'card program-offer' },
    h('p', { class: 'eyebrow' }, `New program from ${TRAINER_NAME}`),
    h('h2', {}, offered.title),
    h('p', { class: 'muted small' }, offerLine(offered)),
    h('button', { class: 'btn primary block', onclick: () => { state.activeProgram = offered.id; renderClientApp(); } }, offered.ongoing ? 'See it and start →' : 'See it and pick your days →')) : null;

  const currentBlock = current?.p.ongoing ? ongoingBlock(current) : current ? h('section', { class: 'program-current' },
    h('p', { class: 'eyebrow' }, `Your program · Week ${currentWeekOf(current.p, current.ws)} of ${current.p.weeks}`),
    h('h2', { class: 'program-title' }, current.p.title),
    aimBox(current.p),
    programFacts(current.p, current.ws),
    h('div', { class: 'stack prog-weeks' }, programWeeks(current.p, current.ws, currentWeekOf(current.p, current.ws))),
    h('div', { class: 'row-end' }, h('button', { class: 'btn ghost small', onclick: () => { state.tab = 'calendar'; renderClientApp(); } }, 'See it on my calendar →')))
    : offered ? null
      : h('div', { class: 'empty' }, h('p', { class: 'muted' }, `No program yet. When ${TRAINER_NAME} sets one up, it'll appear here.`));

  // One-off workouts that aren't part of a program.
  const otherUpcoming = others.filter((w) => !w.completed_at && (!w.workout_date || w.workout_date >= today()));
  const otherPast = others.filter((w) => !otherUpcoming.includes(w)).reverse().slice(0, 10);
  const card = (w) => workoutCard(w, { onChange: refresh, ...ctx, onLog: state.lifting ? () => { state.activeWorkout = w.id; renderClientApp(); } : null });
  const otherBlock = others.length ? h('section', {},
    h('h3', {}, current || offered ? 'Other workouts' : 'Your workouts'),
    otherUpcoming.length ? h('div', { class: 'stack' }, otherUpcoming.map(card)) : null,
    otherPast.length ? h('details', { class: 'prog-week' },
      h('summary', {}, h('span', { class: 'prog-week-title' }, 'Done and past'), h('span', { class: 'muted small' }, `${otherPast.length}`)),
      h('div', { class: 'stack' }, otherPast.map(card))) : null) : null;

  const finished = (programs || []).filter((p) => p.status === 'past')
    .map((p) => ({ p, ws: null, first: p.start_date, last: programEnd(p) }));
  const allPast = [...past, ...finished].sort((a, b) => (b.first || '').localeCompare(a.first || ''));
  const pastBlock = allPast.length ? h('section', {},
    h('h3', {}, 'Past programs'),
    h('div', { class: 'stack' }, allPast.map(({ p, ws, first, last }) => {
      const done = ws ? ws.filter((w) => w.completed_at).length : 0;
      return h('button', { class: 'past-program', onclick: () => { state.activeProgram = p.id; renderClientApp(); } },
        h('span', { class: 'past-program-main' },
          h('b', {}, p.title),
          h('span', { class: 'muted small' }, [first && last ? rangeText(first, last) : null, ws ? `${p.weeks} week${p.weeks === 1 ? '' : 's'}` : programWeeksText(p)].filter(Boolean).join(' · '))),
        ws ? h('span', { class: 'past-program-score' }, `${done}/${ws.length}`, h('small', {}, 'done'))
          : h('span', { class: 'past-program-score' }, String(p.days_per_week), h('small', {}, 'a week')));
    }))) : null;

  fill(body, h('div', { class: 'stack program-tab' }, state.lifting ? h('div', { class: 'row-end' }, ownWorkoutButton()) : null, offerCard, currentBlock, otherBlock, pastBlock));
}

// Search the exercise library and pick one (shown on top of any open dialog).
function openExercisePicker(onPick, { title = 'Add an exercise', libraryOnly = false, addToLibrary = false } = {}) {
  const search = h('input', { type: 'search', placeholder: 'Search exercises', 'aria-label': 'Search exercises', autocomplete: 'off' });
  const list = h('div', { class: 'picker-list' });
  const draw = () => {
    const q = libKey(search.value);
    const items = state.library.filter((x) => libKey(x.name).includes(q)).sort((a, b) => a.name.localeCompare(b.name));
    // Not in the library: they can add it by name and log it straight away;
    // the trainer then adds it to the library (or matches it to one there).
    const typed = search.value.trim().replace(/\s+/g, ' ').slice(0, 100);
    const addNew = !libraryOnly && typed && !items.some((x) => libKey(x.name) === libKey(typed))
      ? h('div', { class: 'picker-new' },
          h('button', { type: 'button', class: 'btn small', onclick: async () => {
            if (addToLibrary) {
              const { data, error } = await sb.from('exercises').insert({ name: typed }).select().single();
              if (error) return toast(error.message, true);
              state.library.push(data);
              dlg.close();
              return onPick(data);
            }
            dlg.close(); onPick({ id: '', name: typed });
          } }, `+ Add “${typed}”`),
          addToLibrary ? h('p', { class: 'muted small' }, 'It goes in your exercise library too. Add a picture and details there later.') : h('p', { class: 'muted small' }, items.length
            ? `Not the one? Add it as a new exercise. ${TRAINER_NAME} will check it and add it to the library.`
            : `It’s not in the library yet. Add it and log it as usual; ${TRAINER_NAME} will check it and add it to the library.`))
      : null;
    fill(list, items.map((x) => h('button', { type: 'button', class: 'picker-item', onclick: () => { dlg.close(); onPick(x); } },
      exerciseIcon(x, 'ex-icon') || h('span', { class: 'ex-icon' }), h('span', {}, x.name))), addNew);
  };
  search.addEventListener('input', draw);
  const dlg = h('dialog', { class: 'dialog picker', 'aria-labelledby': 'picker-title' },
    h('h2', { id: 'picker-title' }, title),
    search,
    list,
    h('form', { method: 'dialog', class: 'dialog-actions' }, h('span'), h('button', { class: 'btn ghost' }, 'Cancel')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  draw();
  dlg.showModal();
  search.focus();
}

// The client's own workout (an extra session with friends, a class…):
// they pick exercises from the library (so their history and weights line
// up), then log it on the workout page like any other.
function openOwnWorkoutDialog(w = null, opts = {}) {
  const title = h('input', { required: true, maxlength: '120', value: w?.title || '', placeholder: 'e.g. Gym with friends' });
  const date = h('input', { type: 'date', required: true, value: w?.workout_date || opts.date || today() });
  const rows = (w?.exercises || []).map((e) => ({ e: { ...blankExercise(), ...e } }));
  const list = h('div', { class: 'own-ex-list' });
  const draw = () => fill(list, rows.length
    ? [h('div', { class: 'own-ex own-ex-head', 'aria-hidden': 'true' }, h('span'), h('span', {}, 'Exercise'), h('span', {}, 'Sets'), h('span', {}, 'Reps'), h('span'))].concat(rows.map((r, i) => h('div', { class: 'own-ex' },
        exerciseIcon(r.e, 'ex-icon sm') || h('span', { class: 'ex-icon sm' }),
        h('b', { class: 'own-ex-name' }, r.e.name),
        h('input', { value: r.e.sets, inputmode: 'numeric', placeholder: 'Sets', 'aria-label': `${r.e.name} sets`, oninput: (ev) => { r.e.sets = ev.target.value; } }),
        h('input', { value: r.e.reps, placeholder: 'Reps', 'aria-label': `${r.e.name} reps`, oninput: (ev) => { r.e.reps = ev.target.value; } }),
        h('button', { type: 'button', class: 'btn ghost icon', 'aria-label': `Remove ${r.e.name}`, onclick: () => { rows.splice(i, 1); draw(); } }, '✕'))))
    : h('p', { class: 'muted small' }, 'No exercises yet. Tap + Add exercise and search your library.'));
  draw();
  const isNew = !w;
  openDialog({
    title: isNew ? 'Add your own workout' : 'Edit your workout',
    submitLabel: isNew ? 'Start logging' : 'Save',
    fields: [
      isNew ? h('p', { class: 'muted small' }, `Doing something extra, like a session with friends? Add what you did and log your weights and reps. ${TRAINER_NAME} will see it too.`) : null,
      field('What was it?', title),
      field('Date', date),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Exercises'), list,
        h('button', { type: 'button', class: 'btn small', onclick: () => openExercisePicker((x) => { rows.push({ e: { ...blankExercise(), name: x.name, exercise_id: x.id, sets: '3' } }); draw(); }) }, '+ Add exercise')),
    ],
    onSubmit: async () => {
      if (!rows.length) return 'Add at least one exercise.';
      const exercises = rows.map((r) => ({ ...r.e, sets: String(r.e.sets || '').trim(), reps: String(r.e.reps || '').trim() }));
      const payload = { title: title.value.trim(), workout_date: date.value || today(), exercises };
      if (isNew) {
        const { data, error } = await sb.from('workouts').insert({ ...payload, client_id: state.me.id, added_by: 'client', is_draft: false }).select('id').single();
        if (error) return error.message;
        state.activeWorkout = data.id;
      } else {
        const { error } = await sb.from('workouts').update(payload).eq('id', w.id);
        if (error) return error.message;
      }
      state.leavePage = null;
      setTimeout(() => renderClientApp(), 0);
    },
  });
}
const ownWorkoutButton = () => h('button', { class: 'btn small', onclick: () => openOwnWorkoutDialog() }, '+ Add my own workout');

// ---------------------------------------------------------------------------
// Client: Home (today, this week, next session, notices, consistency)
// ---------------------------------------------------------------------------

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const dateOf = (key) => new Date(`${key}T12:00`);
const shortDay = (key) => dateOf(key).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
// Monday of the week a date falls in, as 'YYYY-MM-DD'.
function mondayKey(key) {
  const d = dateOf(key);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayKey(d);
}
const addDays = (key, n) => { const d = dateOf(key); d.setDate(d.getDate() + n); return dayKey(d); };

// ---- Streaks ----
// A week counts when every planned workout in it is done. Weeks with nothing
// planned, and rest weeks the trainer has marked, pause the streak instead of
// breaking it. Seals are earned from the best streak ever, so they're kept
// even after a streak ends.
const STREAK_SEALS = [2, 4, 8, 12, 16, 26, 52]; // weeks in a row that grow Rexy (see REXY_STAGES)
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Rest weeks for a client as a Set of Monday keys, or null when the database
// doesn't have them yet.
async function loadExcused(clientId) {
  const { data, error } = await sb.from('excused_weeks').select('week_start').eq('client_id', clientId);
  if (error) {
    if (!isMissingTable(error)) toast(error.message, true);
    return null;
  }
  return new Set(data.map((r) => r.week_start));
}

// workouts: published workouts only.
function streakStats(workouts, excused, todayK = today()) {
  const weekStart = mondayKey(todayK);
  const countedOn = (w) => w.workout_date || (w.completed_at ? dayKey(new Date(w.completed_at)) : null);
  const planned = new Map();
  const done = new Map();
  const bump = (map, k) => map.set(k, (map.get(k) || 0) + 1);
  let first = addDays(weekStart, -7 * 11);
  for (const w of workouts) {
    if (w.workout_date) bump(planned, mondayKey(w.workout_date));
    const k = w.completed_at && countedOn(w);
    if (k) bump(done, mondayKey(k));
    for (const d of [w.workout_date, k]) if (d && mondayKey(d) < first) first = mondayKey(d);
  }
  const weeks = [];
  for (let start = first; start <= weekStart; start = addDays(start, 7)) {
    const p = planned.get(start) || 0;
    const d = done.get(start) || 0;
    weeks.push({ start, keys: Array.from({ length: 7 }, (_, i) => addDays(start, i)), planned: p, done: d, hit: p > 0 && d >= p, excused: !!excused?.has(start) });
  }
  const thisWeek = weeks[weeks.length - 1];
  // A paused week neither adds to nor breaks the streak.
  const paused = (w) => !w.hit && (w.planned === 0 || w.excused);
  let streak = 0;
  for (let i = weeks.length - 2; i >= 0; i--) {
    if (paused(weeks[i])) continue;
    if (weeks[i].hit) streak++; else break;
  }
  if (thisWeek.hit) streak++;
  let best = 0;
  let run = 0;
  for (const w of weeks) {
    if (paused(w)) continue;
    run = w.hit ? run + 1 : 0;
    best = Math.max(best, run);
  }
  const nextSeal = STREAK_SEALS.find((m) => m > best) || null;
  return { weeks, thisWeek, weekStart, streak, best, nextSeal, justSealed: thisWeek.hit && STREAK_SEALS.includes(streak) && streak === best };
}

// ---------------------------------------------------------------------------
// Rexy: Emily's dinosaur. Streak milestones hatch and grow him (in place of
// the old seals), and he pops up to cheer PBs and milestones.
// ---------------------------------------------------------------------------
const REXY_STAGES = [
  { weeks: 2, name: 'Egg', img: 'stage-1.svg' },
  { weeks: 4, name: 'Wobbly egg', img: 'stage-2.svg' },
  { weeks: 8, name: 'Hatchling', img: 'stage-3.svg' },
  { weeks: 12, name: 'Little Rexy', img: 'stage-4.svg' },
  { weeks: 16, name: 'Rexy', img: 'rexy-plain.png' },
  { weeks: 26, name: 'Lifter Rexy', img: 'rexy.png' },
  { weeks: 52, name: 'Rexy Royalty', img: 'rexy-royal.png' },
];
const rexyStage = (weeks) => [...REXY_STAGES].reverse().find((x) => weeks >= x.weeks) || null;
const rexyImg = (file, cls = 'rexy-img') => h('img', { src: `img/rexy/${file}`, alt: '', class: cls, decoding: 'async' });
const pickLine = (lines) => lines[Math.floor(Math.random() * lines.length)];
const REXY_PB = ['T-rexcellent work!', 'Daymmmnnnnn queen!', 'Stronger than yesterday. Obsessed.', 'Look at you go!', 'Rexy is shook.', 'Big lift energy.', 'Rexy’s tiny arms could never.'];
const REXY_WEEK = ['T-rexcellent week!', 'Daymmmnnnnn, every workout done!', 'Consistency queen behaviour.', 'Another week in the bank. Iconic.', 'You showed up every time. Love that.'];
const REXY_DONE = ['T-rexcellent work!', 'Done and dusted.', 'Daymmmnnnnn, look at you!', 'Another one in the bank.', 'Rexy is proud of you.', 'You did the thing!'];

// The row of Rexy stages: hatched ones in colour, the rest as dashed eggs.
function sealRow(stats) {
  return h('ol', { class: 'seals rexy-row', 'aria-label': 'Rexy stages' }, REXY_STAGES.map((x) => {
    const earned = stats.best >= x.weeks;
    return h('li', { class: 'seal' + (earned ? ' earned' : ''), 'aria-label': `${x.name}, ${x.weeks} weeks in a row: ${earned ? 'unlocked' : 'not yet'}` },
      rexyImg(earned ? x.img : 'stage-0.svg', 'rexy-stage'),
      h('b', { 'aria-hidden': 'true' }, earned ? x.name : '?'),
      h('span', { 'aria-hidden': 'true' }, `${x.weeks} wks`));
  }));
}
const nextSealText = (stats) => {
  const next = REXY_STAGES.find((x) => x.weeks === stats.nextSeal);
  return next
    ? `${plural(stats.nextSeal - stats.streak, 'more week')} in a row until Rexy grows: ${next.name}.`
    : 'Rexy Royalty unlocked. Bow down. 👑';
};

// Rexy pops up to cheer: a dialog with him, a big title and silly lines.
// Resolves when it's closed.
function rexyCelebrate({ img = 'rexy.png', title, lines = [], button = 'Keep it going' }) {
  return new Promise((resolve) => {
    const dlg = h('dialog', { class: 'dialog celebrate rexy-pop', 'aria-labelledby': 'rexy-title' },
      rexyImg(img, 'rexy-hero'),
      h('h2', { id: 'rexy-title' }, title),
      lines.filter(Boolean).map((l) => h('p', {}, l)),
      h('form', { method: 'dialog' }, h('button', { class: 'btn primary block' }, button)));
    dlg.addEventListener('close', () => { dlg.remove(); resolve(); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

// A wax seal stamps onto the screen the first time a week is completed.
function celebrateWeek(stats) {
  const key = `empt-sealed:${state.me.id}:${stats.weekStart}`;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch { /* storage blocked: celebrate anyway */ }
  const stage = rexyStage(stats.streak);
  rexyCelebrate({
    img: stats.justSealed && stage ? stage.img : 'rexy.png',
    title: stats.justSealed && stage ? `Rexy grew: ${stage.name}!` : pickLine(REXY_WEEK),
    lines: [
      stats.streak > 1 ? `${stats.streak} weeks in a row, every workout done.` : 'Every workout done this week. That’s the start of a streak.',
      stats.justSealed ? null : nextSealText(stats),
    ],
  });
}

// "Back squat 4×8" style lines for a workout, the first few only.
function exerciseLines(w, limit = 4) {
  const list = Array.isArray(w.exercises) ? w.exercises : [];
  const line = (e) => h('li', {}, h('span', {}, e.name), e.sets || e.reps ? h('b', {}, [e.sets, e.reps].filter(Boolean).join('×')) : null);
  return h('ul', { class: 'ex-lines' },
    (list.length > limit ? list.slice(0, limit - 1) : list).map(line),
    list.length > limit ? h('li', { class: 'muted' }, `+${list.length - limit + 1} more`) : null);
}

// About how long a workout takes: each set ~45 s of work plus its rest,
// and 5 minutes to warm up. Rounded to 5 minutes.
function workoutMinutes(w) {
  const list = Array.isArray(w.exercises) ? w.exercises : [];
  if (!list.length) return null;
  const secs = list.reduce((sum, e) => sum + (parseInt(e.sets, 10) || 1) * (45 + (parseRest(e.rest) || 60)), 300);
  return Math.max(10, Math.round(secs / 300) * 5);
}
const workoutMeta = (w) => [
  plural((Array.isArray(w.exercises) ? w.exercises : []).length, 'exercise'),
  workoutMinutes(w) ? `about ${workoutMinutes(w)} min` : null,
].filter(Boolean).join(' · ');

// Notices opened one at a time from Home are remembered as read on the phone.
const readKey = () => `empt:notices-read:${state.me?.id}`;
function readNotices() {
  try { return new Set(JSON.parse(localStorage.getItem(readKey()) || '[]')); } catch { return new Set(); }
}
function markNoticeRead(n) {
  const ids = readNotices();
  ids.add(n.id);
  try { localStorage.setItem(readKey(), JSON.stringify([...ids].slice(-200))); } catch { /* no memory in private browsing */ }
}
function showNotice(n) {
  markNoticeRead(n);
  const dlg = h('dialog', { class: 'dialog notice-dialog', 'aria-labelledby': 'notice-title' },
    h('p', { class: 'eyebrow' }, [`From ${TRAINER_NAME}`, formatDate(n.created_at.slice(0, 10))].join(' · ')),
    h('h2', { id: 'notice-title', tabindex: '-1' }, n.title),
    n.body ? h('p', { class: 'notice-body' }, n.body) : null,
    h('form', { method: 'dialog', class: 'dialog-actions' }, h('span'), h('button', { class: 'btn primary' }, 'Close')));
  dlg.addEventListener('close', () => { dlg.remove(); if (state.tab === 'home' && !state.activeWorkout) renderClientApp(); });
  document.body.append(dlg);
  dlg.showModal();
  dlg.querySelector('h2').focus();
}

// "Today", "Tomorrow", "Wed 11" within a week either side, else "3 Dec".
function dayShort(key) {
  const d = dateOf(key);
  const days = Math.round((d - dateOf(today())) / 86400e3);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (Math.abs(days) > 6) return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()}`;
}

// Small outlined icons (DESIGN.md: outlined, 1.5–2px stroke, terracotta),
// drawn on a 24-unit grid. Decorative only: the text beside them says it all.
const ICONS = {
  calendar: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v4', 'M16 3v4'],
  clock: ['M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18', 'M12 7v5l3 2'],
  megaphone: ['M3 10v4h4l7 4V6L7 10z', 'M17 9a4 4 0 0 1 0 6', 'M19.5 6.5a7.5 7.5 0 0 1 0 11'],
  trophy: ['M8 4h8v5a4 4 0 0 1-8 0z', 'M8 6H5a3 3 0 0 0 3.5 4', 'M16 6h3a3 3 0 0 1-3.5 4', 'M12 13v4', 'M8.5 20h7', 'M10 17h4v3h-4z'],
  chart: ['M4 20h16', 'M6 20v-6', 'M11 20V9', 'M16 20v-9', 'M5 10l5-4l4 3l5-5'],
  dumbbell: ['M5 7h3v10H5z', 'M16 7h3v10h-3z', 'M2.5 10v4', 'M21.5 10v4', 'M8 12h8'],
  person: ['M12 4a4 4 0 1 1 0 8a4 4 0 1 1 0-8', 'M4 21a8 8 0 0 1 16 0'],
  people: ['M9 5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7', 'M2.5 20a6.5 6.5 0 0 1 13 0', 'M15.5 5.3a3.5 3.5 0 0 1 0 6.4', 'M17.5 14a6.5 6.5 0 0 1 4 6'],
  home: ['M4 11l8-7l8 7', 'M6 9.5V20h12V9.5', 'M10 20v-5h4v5'],
  chat: ['M4 5h16v11H9l-5 4z'],
  sun: ['M12 8a4 4 0 1 1 0 8a4 4 0 1 1 0-8', 'M12 2v2', 'M12 20v2', 'M2 12h2', 'M20 12h2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4', 'M4.9 19.1l1.4-1.4', 'M17.7 6.3l1.4-1.4'],
  alert: ['M12 3.5l9.5 17h-19z', 'M12 10v5', 'M12 18v.01'],
  cake: ['M4 21h16', 'M5 21v-7h14v7', 'M5 16.5c2.3 1.4 4.7 1.4 7 0s4.7-1.4 7 0', 'M12 14v-4', 'M12 6.5v.01', 'M8 14v-3', 'M16 14v-3'],
};
const icon = (name) => svgEl('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' },
  ICONS[name].map((d) => svgEl('path', { d })));

// A tappable row in one of Home's flat lists.
function homeRow({ when, title, meta, onclick, dot = false, label, kind }) {
  return h('li', {}, h('button', { class: 'home-row', onclick, 'aria-label': label || null },
    kind ? h('span', { class: 'row-icon' }, icon(kind)) : null,
    when ? h('span', { class: 'home-when' }, when) : null,
    h('span', { class: 'home-what' }, h('b', {}, title, dot ? h('span', { class: 'dot', title: 'New' }) : null), meta ? h('span', { class: 'muted small' }, meta) : null),
    h('span', { class: 'home-chev', 'aria-hidden': 'true' }, '›')));
}
const homeSection = (title, action, iconName, ...content) => h('section', { class: 'home-section' },
  h('div', { class: 'row-between' }, h('h3', {}, h('span', { class: 'sec-icon' }, icon(iconName)), title), action),
  content);

async function renderClientHome(body) {
  body.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  const [{ data, error }, excused, latestWins] = await Promise.all([
    sb.from('workouts').select('id,title,workout_date,exercises,completed_at,created_at,program_id,program_week').neq('added_by', 'import').eq('client_id', state.me.id).eq('is_draft', false),
    loadExcused(state.me.id),
    state.community ? loadWins(2) : [],
    state.notices ? loadNotices() : null,
    state.sessions ? loadSessions(state.me.id) : null,
    state.myPrograms ? loadPrograms(state.me.id).then((p) => { state.myPrograms = p; }) : null,
  ]);
  if (!body.isConnected) return;
  if (error) { body.replaceChildren(h('p', { class: 'error' }, error.message)); return; }

  const workouts = data;
  const todayK = today();
  const weekStart = mondayKey(todayK);
  const open = (w) => { state.activeWorkout = w.id; renderClientApp(); };
  const goTab = (tab) => { state.tab = tab; renderClientApp(); };
  // A workout counts on the day it was planned for; undated ones on the day they were done.
  const countedOn = (w) => w.workout_date || (w.completed_at ? dayKey(new Date(w.completed_at)) : null);
  const plannedOn = (k) => workouts.filter((w) => w.workout_date === k);
  const doneOn = (k) => workouts.filter((w) => w.completed_at && countedOn(w) === k);
  const byDate = (a, b) => (a.workout_date || '9999').localeCompare(b.workout_date || '9999');
  const upcoming = workouts.filter((w) => !w.completed_at && (!w.workout_date || w.workout_date > todayK)).sort(byDate);
  const missedThisWeek = workouts.filter((w) => !w.completed_at && w.workout_date && w.workout_date < todayK && w.workout_date >= weekStart).sort(byDate);
  const stats = streakStats(workouts, excused, todayK);
  const { thisWeek, streak } = stats;

  // ---- Status line: today's date, and where they're up to in their program ----
  const { current } = sortPrograms(state.myPrograms, workouts);
  const statusLine = h('p', { class: 'home-status' },
    dateOf(todayK).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }),
    current ? (current.p.ongoing ? ` · ${current.p.title}` : ` · Week ${currentWeekOf(current.p, current.ws)} of ${current.p.weeks}, ${current.p.title}`) : null);

  // ---- Today: the one card that stands out ----
  const todays = plannedOn(todayK);
  const todo = todays.find((w) => !w.completed_at);
  const sessionToday = (state.sessions || []).find((x) => x.status === 'booked' && dayKey(new Date(x.starts_at)) === todayK && new Date(x.starts_at) > new Date());
  const sessionLine = sessionToday
    ? h('p', { class: 'today-session' }, `Session with ${TRAINER_NAME} at ${timeText(new Date(sessionToday.starts_at))}${sessionToday.location ? ` · ${sessionToday.location}` : ''}`)
    : null;
  const seeExercises = (w) => (Array.isArray(w.exercises) && w.exercises.length
    ? h('details', { class: 'today-ex' }, h('summary', {}, 'See exercises'), exerciseLines(w, 12))
    : null);
  const nextUp = upcoming[0];
  const nextLine = nextUp ? `Next: ${nextUp.workout_date ? shortDay(nextUp.workout_date) : 'any day'} · ${nextUp.title}` : 'Nothing else planned yet.';
  let todayCard;
  if (todo) {
    const more = todays.filter((w) => !w.completed_at).length - 1;
    todayCard = h('section', { class: 'card today-card' },
      h('p', { class: 'eyebrow today-label' }, icon('dumbbell'), 'Today’s workout'),
      h('h2', {}, todo.title),
      h('p', { class: 'today-meta' }, workoutMeta(todo), more > 0 ? ` · +${more} more today` : null),
      sessionLine,
      state.lifting ? h('button', { class: 'btn primary block', onclick: () => open(todo) }, 'Start workout →')
        : h('button', { class: 'btn primary block', onclick: () => goTab('program') }, 'See workout →'),
      seeExercises(todo));
  } else if (todays.length) {
    const doneW = todays[todays.length - 1];
    todayCard = h('section', { class: 'card today-card done' },
      h('p', { class: 'eyebrow' }, 'Today'),
      h('h2', {}, doneW.title, ' ', h('span', { class: 'badge' }, '✓ Done')),
      h('p', { class: 'today-msg' }, 'Nice work. That one’s in the bank.'),
      sessionLine,
      h('button', { class: 'btn block', onclick: () => (state.lifting ? open(doneW) : goTab('program')) }, 'View workout'));
  } else if (toPlan(workouts).length) {
    const next = toPlan(workouts)[0];
    todayCard = h('section', { class: 'card today-card' },
      h('p', { class: 'eyebrow today-label' }, icon('dumbbell'), 'Up next'),
      h('h2', {}, next.title),
      h('p', { class: 'today-meta' }, [next.program_week ? `Week ${next.program_week}` : null, workoutMeta(next)].filter(Boolean).join(' · ')),
      sessionLine,
      state.lifting ? h('button', { class: 'btn primary block', onclick: () => open(next) }, 'Start workout →') : null,
      h('button', { class: 'btn block', onclick: () => goTab('calendar') }, 'Plan my week'),
      seeExercises(next));
  } else if (current?.p.ongoing && state.lifting) {
    const pr = current.p;
    todayCard = h('section', { class: 'card today-card' },
      h('p', { class: 'eyebrow today-label' }, icon('dumbbell'), 'Training today?'),
      h('h2', {}, 'Pick a workout'),
      h('p', { class: 'today-meta' }, pr.title),
      sessionLine,
      h('div', { class: 'stack pick-workout' }, (pr.templates || []).map((t, i) => t && h('button', { class: 'btn block', onclick: () => startOngoing(pr, i) }, `${letter(i)} · ${t.title}`))));
  } else if (workouts.length) {
    const catchUp = missedThisWeek[0];
    todayCard = h('section', { class: 'card today-card rest' },
      h('p', { class: 'eyebrow' }, 'Today'),
      h('h2', {}, sessionToday ? 'Session day' : 'Rest day'),
      h('p', { class: 'today-msg' }, sessionToday ? 'No workout of your own today.' : 'Recover well: eat, sleep, move gently.'),
      sessionLine,
      catchUp
        ? [h('p', { class: 'muted small' }, `Missed ${dateOf(catchUp.workout_date).toLocaleDateString(undefined, { weekday: 'long' })}’s ${catchUp.title}? Today’s a good day to catch up.`),
          h('button', { class: 'btn primary block', onclick: () => (state.lifting ? open(catchUp) : goTab('program')) }, 'Catch up →')]
        : h('p', { class: 'muted small' }, nextLine));
  } else {
    todayCard = h('section', { class: 'card today-card rest' },
      h('p', { class: 'eyebrow' }, 'Today'),
      h('h2', {}, 'Welcome'),
      h('p', { class: 'today-msg' }, `Your first workout is on its way. ${TRAINER_NAME} will add it here.`),
      sessionLine);
  }

  // ---- This week: one slim strip of day dots, with the streak at the end ----
  const target = thisWeek.planned;
  const left = Math.max(0, target - thisWeek.done);
  let weekMsg;
  if (!target) weekMsg = thisWeek.done ? `${plural(thisWeek.done, 'workout')} done, nothing else planned.` : 'Nothing planned this week yet.';
  else if (!left) weekMsg = 'Every workout done. T-rexcellent!';
  else if (thisWeek.excused) weekMsg = `A rest week from ${TRAINER_NAME}: your streak is paused, not lost.`;
  else weekMsg = `${thisWeek.done} of ${target} done${streak > 0 ? ` · ${left} more to keep your streak` : ''}`;
  const dots = h('ol', { class: 'week-dots', 'aria-label': 'This week' }, thisWeek.keys.map((k, i) => {
    const planned = plannedOn(k).length;
    const done = doneOn(k).length;
    const state_ = done ? 'done' : k === todayK ? 'today' : planned && k < todayK ? 'missed' : planned ? 'planned' : 'rest';
    const label = { done: 'done', today: planned ? 'today, workout planned' : 'today', missed: 'missed', planned: 'workout planned', rest: 'no workout' }[state_];
    return h('li', { class: `wd ${state_}`, 'aria-label': `${dateOf(k).toLocaleDateString(undefined, { weekday: 'long' })}: ${label}` },
      h('i', { 'aria-hidden': 'true' }, state_ === 'done' ? '✓' : ''), h('span', { 'aria-hidden': 'true' }, DAY_LETTERS[i]));
  }));
  const streakSeal = h('button', {
    class: 'streak-mini' + (thisWeek.hit ? ' sealed' : ''),
    onclick: () => goTab('progress'),
    'aria-label': `${plural(streak, 'week')} in a row${thisWeek.hit ? ', this week done' : ''}. See your progress`,
  }, h('b', { 'aria-hidden': 'true' }, String(streak)), h('span', { 'aria-hidden': 'true' }, 'streak'));
  const weekStrip = workouts.length ? homeSection('This week', state.lifting ? ownWorkoutButton() : null, 'calendar',
    h('div', { class: 'week-strip' }, dots, streakSeal),
    h('p', { class: 'muted small week-msg' }, weekMsg)) : null;

  // ---- Coming up: the next few workouts and sessions, one line each ----
  const future = [
    ...upcoming.filter((w) => w.workout_date).slice(0, 3).map((w) => ({
      at: `${w.workout_date}T12:00`, when: dayShort(w.workout_date), title: w.title, meta: workoutMeta(w),
      onclick: () => (state.lifting ? open(w) : goTab('program')), kind: 'dumbbell',
    })),
    ...(state.sessions || []).filter((x) => x.status === 'booked' && new Date(x.starts_at) > new Date() && x !== sessionToday).slice(0, 3).map((x) => ({
      at: new Date(x.starts_at).toISOString(), when: dayShort(dayKey(new Date(x.starts_at))),
      title: `Session with ${TRAINER_NAME}`, meta: [timeText(new Date(x.starts_at)), x.location].filter(Boolean).join(' · '),
      onclick: () => goTab('calendar'), session: true, kind: 'person',
    })),
  ].sort((a, b) => a.at.localeCompare(b.at)).slice(0, 3);
  const comingUp = future.length ? homeSection('Coming up', h('button', { class: 'btn ghost small', onclick: () => goTab('calendar') }, 'Calendar'), 'clock',
    h('ul', { class: 'home-list' }, future.map((f) => {
      const row = homeRow(f);
      if (f.session) row.firstChild.classList.add('is-session');
      return row;
    }))) : null;

  // ---- A new program waiting for its days to be picked ----
  const offered = (state.myPrograms || []).find((p) => p.status === 'offered');
  const offerCard = offered ? h('section', { class: 'card program-offer' },
    h('p', { class: 'eyebrow' }, `New program from ${TRAINER_NAME}`),
    h('h2', {}, offered.title),
    h('p', { class: 'muted small' }, offerLine(offered)),
    h('button', { class: 'btn primary block', onclick: () => { state.activeProgram = offered.id; renderClientApp(); } }, offered.ongoing ? 'See it and start →' : 'See it and pick your days →')) : null;

  // ---- From the trainer: one line per post; tap to read ----
  const read = readNotices();
  const posts = (state.notices || []).slice(0, 3);
  const noticesBlock = posts.length ? homeSection(`From ${TRAINER_NAME}`, h('button', { class: 'btn ghost small', onclick: () => goTab('notices') }, 'See all'), 'megaphone',
    h('ul', { class: 'home-list' }, posts.map((n) => homeRow({
      when: n.pinned ? 'Pinned' : dayShort(n.created_at.slice(0, 10)),
      title: n.title,
      meta: n.body ? n.body.split('\n')[0].slice(0, 80) + (n.body.length > 80 ? '…' : '') : null,
      dot: isUnseen(n) && !read.has(n.id),
      onclick: () => showNotice(n),
    })))) : null;

  // ---- Team wins: the latest couple, one line each ----
  const winsBlock = state.community ? homeSection('Team wins', h('button', { class: 'btn ghost small', onclick: () => goTab('wins') }, 'See all'), 'trophy',
    latestWins.length
      ? h('ul', { class: 'home-list' }, latestWins.map((w) => homeRow({
          title: w.kind === 'shoutout' ? `${TRAINER_NAME}: ${w.title}` : `${w.display_name || 'A teammate'} ${w.title}`,
          meta: `${WIN_KINDS[w.kind] || 'Win'}${w.reactions.length ? ` · ${w.reactions.map((r) => r.emoji).slice(0, 4).join('')}` : ''}`,
          onclick: () => goTab('wins'),
        })))
      : h('p', { class: 'muted small' }, 'No wins posted yet.'),
    state.community.member ? null : h('p', { class: 'muted small share-nudge' },
      'Want to cheer each other on? ', h('button', { class: 'link', onclick: () => goTab('wins') }, 'Share your wins too'))) : null;

  // ---- Progress: one line, the rest lives on the Progress tab ----
  const total12 = stats.weeks.slice(-12).reduce((n, w) => n + w.done, 0);
  const progressRow = workouts.length ? h('section', { class: 'home-section' },
    h('ul', { class: 'home-list' }, homeRow({
      title: 'Your progress', kind: 'chart',
      meta: `${plural(streak, 'week')} in a row · ${plural(total12, 'workout')} in 12 weeks${state.lifting ? ' · lifts' : ''}`,
      onclick: () => goTab('progress'),
    }))) : null;

  fill(body,
    h('div', { class: 'home' },
      statusLine,
      isBirthdayOn(state.health?.birthday, todayK) ? birthdayCard() : null,
      offerCard,
      todayCard,
      weekStrip,
      comingUp,
      noticesBlock,
      winsBlock,
      progressRow,
      h('p', { class: 'muted small home-foot' },
        state.health ? [h('button', { class: 'link', onclick: () => { state.editHealth = true; renderClientApp(); } }, 'Update my health details'), ' · '] : null,
        h('a', { href: 'privacy.html' }, 'Privacy'))));
  if (thisWeek.hit) celebrateWeek(stats);
  else askAboutWins();
  shareNewWins(workouts, stats);
}

// The full consistency picture: numbers, seals and 12 weekly bars.
function consistencyCard(stats) {
  const weeks = stats.weeks.slice(-12);
  const total12 = weeks.reduce((n, w) => n + w.done, 0);
  const maxBar = Math.max(1, ...weeks.map((w) => Math.max(w.done, w.planned)));
  const card = h('section', { class: 'card consistency' },
    h('div', { class: 'row-between' }, h('p', { class: 'eyebrow' }, 'Consistency'), h('span', { class: 'muted small' }, 'Last 12 weeks')),
    h('div', { class: 'stats' },
      h('div', {}, h('b', {}, String(stats.streak)), h('span', {}, `week${stats.streak === 1 ? '' : 's'} in a row`)),
      h('div', {}, h('b', {}, String(stats.best)), h('span', {}, 'best streak')),
      h('div', {}, h('b', {}, String(total12)), h('span', {}, 'workouts done'))),
    sealRow(stats),
    h('p', { class: 'muted small' }, `${nextSealText(stats)} Rexy never shrinks, even if a streak ends.`),
    h('div', { class: 'bars', role: 'img', 'aria-label': `Workouts done per week for the last 12 weeks: ${weeks.map((w) => w.done).join(', ')}` },
      weeks.map((w, i) => h('div', { class: 'bar-col' + (w.excused ? ' rest' : ''), title: `Week of ${shortDay(w.start)}: ${w.done} of ${w.planned} done${w.excused ? ' (rest week)' : ''}` },
        h('div', { class: 'bar-track' },
          w.planned ? h('div', { class: 'bar-plan', 'data-h': w.planned }) : null,
          h('div', { class: `bar ${w.hit ? 'hit' : w.done ? 'part' : ''}`, 'data-h': w.done })),
        h('span', { 'aria-hidden': 'true' }, i === 11 ? 'Now' : w.excused ? 'Rest' : '')))),
    h('p', { class: 'muted small' }, 'Filled bars: every planned workout done that week. The outline shows what was planned.',
      weeks.some((w) => w.excused) ? ` "Rest" weeks from ${TRAINER_NAME} don't break your streak.` : ''));
  // Bar heights as a share of the tallest week (set here, not inline in the markup).
  for (const el of card.querySelectorAll('[data-h]')) el.style.height = `${(Number(el.dataset.h) / maxBar) * 100}%`;
  return card;
}

// Client: Progress tab (goals, consistency, then their lifts).
async function renderClientProgress(body) {
  body.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  const [{ data, error }, excused] = await Promise.all([
    sb.from('workouts').select('id,workout_date,completed_at').neq('added_by', 'import').eq('client_id', state.me.id).eq('is_draft', false),
    loadExcused(state.me.id),
  ]);
  if (!body.isConnected) return;
  if (error) { body.replaceChildren(h('p', { class: 'error' }, error.message)); return; }
  const lifts = h('div', { class: 'progress-lifts' });
  fill(body, h('div', { class: 'stack progress-tab' },
    state.me.goals ? goalsBox('Your goals', state.me.goals) : null,
    data.length ? consistencyCard(streakStats(data, excused)) : h('p', { class: 'muted' }, 'Your streak and consistency will show here once you’ve done a workout.'),
    state.lifting ? lifts : null));
  if (state.lifting) renderLifts(lifts, state.me, { asTrainer: false });
}

// ---------------------------------------------------------------------------
// Shared: exercise library, rep maxes and load maths
// ---------------------------------------------------------------------------

// Until the lifting tables exist in the database (supabase/schema.sql), the
// library, lifts and logging features stay hidden instead of showing errors.
const isMissingTable = (error) => ['PGRST205', '42P01', 'PGRST200'].includes(error?.code) || /does not exist|could not find the table/i.test(error?.message || '');

async function loadLibrary() {
  const { data, error } = await sb.from('exercises').select('*').order('name');
  if (error) {
    if (isMissingTable(error)) { state.lifting = false; state.library = []; return; }
    toast(error.message, true);
    return;
  }
  state.lifting = true;
  state.library = data;
}

const libKey = (name) => String(name || '').trim().toLowerCase();
// Finds the library entry for a workout exercise: by id, else by name.
// Exercise pictures live in icons/exercises/. The library row's `icon`
// wins; otherwise the name is looked up in icons/exercises/icons.json.
let iconNames = new Map();
fetch('icons/exercises/icons.json').then((r) => (r.ok ? r.json() : null)).then((d) => {
  for (const i of d?.icons || []) for (const n of i.names || []) iconNames.set(libKey(n.replace(/’/g, "'")), `${i.slug}.svg`);
}).catch(() => {});
function exerciseIcon(e, cls = 'ex-icon') {
  const lib = 'icon' in e ? e : findLib(e);
  const file = lib?.icon || iconNames.get(libKey(e.name || ''));
  if (!file || !/^[a-z0-9-]+\.svg$/.test(file)) return null;
  return h('img', { class: cls, src: `icons/exercises/${file}`, alt: '', loading: 'lazy', decoding: 'async' });
}

function findLib(e) {
  return state.library.find((x) => e.exercise_id && x.id === e.exercise_id)
    || state.library.find((x) => libKey(x.name) === libKey(e.name))
    || null;
}
const libraryDatalist = () => h('datalist', { id: 'library-names' }, state.library.map((x) => h('option', { value: x.name })));

// Only http(s) links are ever turned into clickable links.
function safeUrl(url) {
  try {
    const u = new URL(String(url || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

function howTo(e) {
  const lib = findLib(e);
  const video = safeUrl(lib?.video_url);
  if (!lib || (!lib.cues && !video)) return null;
  return h('details', { class: 'howto' },
    h('summary', {}, 'How to'),
    lib.cues ? h('p', {}, lib.cues) : null,
    video ? h('a', { class: 'btn small', href: video, target: '_blank', rel: 'noopener noreferrer' }, 'Watch demo ↗') : null);
}

// Everything the workout cards need besides the workouts themselves.
// feedback is null when the database doesn't have that table yet, which
// hides the comments and check-in features.
async function loadTrainingData(clientId) {
  const fbRes = await sb.from('workout_feedback').select('*').eq('client_id', clientId);
  const feedback = fbRes.error ? (isMissingTable(fbRes.error) ? null : (toast(fbRes.error.message, true), [])) : fbRes.data;
  if (!state.lifting) return { maxes: [], logs: [], feedback };
  const [maxRes, logRes] = await Promise.all([
    sb.from('client_maxes').select('*').eq('client_id', clientId).order('tested_on', { ascending: false }),
    sb.from('set_logs').select('*').eq('client_id', clientId).order('created_at', { ascending: false }).limit(2000),
  ]);
  if (maxRes.error) toast(maxRes.error.message, true);
  if (logRes.error) toast(logRes.error.message, true);
  return { maxes: maxRes.data || [], logs: logRes.data || [], feedback };
}

// Load maths. Weights are rounded to ROUND_TO_KG (set in config.js) so they
// can be loaded with real plates. Missing maxes are estimated from other rep
// maxes with the Epley formula: 1RM = weight × (1 + reps ÷ 30).
const roundLoad = (kg) => Math.round(kg / ROUND_TO_KG) * ROUND_TO_KG;
const kg = (n) => `${Number(Number(n).toFixed(2))} kg`;
const epley1rm = (weight, reps) => (reps <= 1 ? weight : weight * (1 + reps / 30));
const epleyRm = (oneRm, reps) => (reps <= 1 ? oneRm : oneRm / (1 + reps / 30));

// The current (most recent) max for each rep count of one exercise.
function latestMaxes(maxes, exerciseId) {
  const latest = new Map();
  for (const m of maxes) {
    if (m.exercise_id !== exerciseId) continue;
    const cur = latest.get(m.reps);
    if (!cur || m.tested_on > cur.tested_on || (m.tested_on === cur.tested_on && m.created_at > cur.created_at)) latest.set(m.reps, m);
  }
  return latest;
}
const bestE1rm = (latest) => Math.max(0, ...[...latest.values()].map((m) => epley1rm(Number(m.weight_kg), m.reps)));

// For "70% of 1RM" style prescriptions: the weight to lift.
function targetFor(e, maxes) {
  const pct = Number(e.pct);
  if (!(pct > 0)) return null;
  const rm = parseInt(e.rm, 10) || 1;
  const lib = findLib(e);
  const latest = lib ? latestMaxes(maxes, lib.id) : new Map();
  const exact = latest.get(rm);
  if (exact) return { pct, rm, base: Number(exact.weight_kg), estimated: false, kg: roundLoad((Number(exact.weight_kg) * pct) / 100) };
  const one = bestE1rm(latest);
  if (!one) return { pct, rm, missing: true };
  const base = epleyRm(one, rm);
  return { pct, rm, base, estimated: true, kg: roundLoad((base * pct) / 100) };
}

// "8" or "6-8" read as "8 reps"; anything else ("30 sec", "8 each leg",
// "Until fatigue") is shown as written.
const repsText = (r) => (/^\s*\d+(\s*[-–]\s*\d+)?\s*$/.test(r) ? `${r.trim()} reps` : r);

// Supersets: neighbouring exercises with the same `group` letter are done
// back to back. Splits a workout into sections (one exercise, or a
// superset with its rounds and the rest after each round).
function exerciseSections(exercises) {
  const out = [];
  exercises.forEach((e, i) => {
    const g = String(e.group || '').trim().toUpperCase();
    const last = out.at(-1);
    if (g && last?.group === g) last.items.push({ e, i });
    else out.push({ group: g || null, items: [{ e, i }] });
  });
  for (const sec of out) {
    sec.warmup = sec.group === WARMUP;
    if (sec.group && !sec.warmup && sec.items.length < 2) sec.group = null; // a superset of one is just an exercise
    sec.rounds = sec.items[0].e.sets || '';
    sec.rest = sec.items.at(-1).e.rest || '';
  }
  return out;
}
const hasGroups = (exercises) => exerciseSections(exercises).some((sec) => sec.group);
// "A1", "A2", "B"… for every exercise, in order. Warm-up exercises are
// "W1", "W2" and don't use up a letter.
function exerciseLabels(exercises) {
  const labels = [];
  let k = 0;
  for (const sec of exerciseSections(exercises)) {
    if (sec.warmup) { sec.items.forEach((x, m) => { labels[x.i] = `W${m + 1}`; }); continue; }
    sec.items.forEach((x, m) => { labels[x.i] = sec.group ? `${letter(k)}${m + 1}` : letter(k); });
    k += 1;
  }
  return labels;
}
// Warm-ups: exercises marked with group "W" are listed with a single
// "done" tick on the workout page instead of boxes for every set.
const WARMUP = 'W';
// "30 sec", "45-60 sec", "1 min", "40s": a hold or stretch timed in seconds.
const isTimed = (e) => /\d\s*(s|sec|secs|seconds?)\b|\bmin(s|utes?)?\b/i.test(String(e.reps || ''));
// "60s" → "60 sec" for sentences.
const restLabel = (r) => String(r).trim().replace(/^(\d+)\s*s$/i, '$1 sec');

function prescription(e) {
  return [
    e.sets && `${e.sets} sets`,
    e.reps && repsText(e.reps),
    Number(e.pct) > 0 && `${e.pct}% of ${parseInt(e.rm, 10) || 1}RM`,
    e.load,
    e.rest && `rest ${e.rest}`,
  ].filter(Boolean).join(' · ');
}

// who = client's first name when the trainer is looking, null for the client.
function targetText(t, who) {
  if (t.missing) return who ? `No ${t.rm}RM recorded for ${who} yet` : `Add your ${t.rm}RM in the Lifts tab to see your weight`;
  const basis = `${t.estimated ? 'estimated ' : ''}${t.rm}RM ${kg(Math.round(t.base * 10) / 10)}`;
  return `${who ? `${who}: ` : 'Your weight: '}${kg(t.kg)} (${t.pct}% of ${basis})`;
}

// Reps first, the owner's order: "5 × 25 kg" (or "8 reps" / "25 kg" alone).
const repsKg = (l) => (l.reps != null && l.weight_kg != null ? `${l.reps} × ${kg(l.weight_kg)}`
  : l.reps != null ? plural(l.reps, 'rep') : l.weight_kg != null ? kg(l.weight_kg) : '');
const setText = (l) => repsKg(l) + (l.rpe != null ? ` @ ${Number(l.rpe)}` : '');

const SOURCE_LABEL = { trainer: `Set by ${TRAINER_NAME}`, client: 'Added by you', logged: 'From a workout' };

// ---------------------------------------------------------------------------
// Shared: logging a workout
// ---------------------------------------------------------------------------

function openLogDialog(w, { clientId, maxes, logs, feedback = null, asTrainer, onSaved }) {
  const exercises = Array.isArray(w.exercises) ? w.exercises : [];
  const done = !!w.completed_at;
  const existing = logs.filter((l) => l.workout_id === w.id);
  const askFeedback = !asTrainer && !!feedback;
  const existingFb = feedback?.find((f) => f.workout_id === w.id);
  const comment = askFeedback ? h('textarea', { rows: '3', maxlength: '4000', value: existingFb?.comment || '', placeholder: 'How did it go? Anything you want to tell me: what felt good, what felt hard, any pain…' }) : null;

  const blocks = exercises.map((e, i) => {
    const target = targetFor(e, maxes);
    const previous = previousSets(w, e, logs);
    const planKg = target && !target.missing ? target.kg : previous?.at(-1)?.weight_kg ?? '';
    const planReps = Number.isFinite(parseInt(e.reps, 10)) ? parseInt(e.reps, 10) : '';
    const logged = existing.filter((l) => l.exercise_index === i).sort((a, b) => a.set_number - b.set_number);
    const rows = logged.length
      ? logged.map((l) => ({ weight: l.weight_kg ?? '', reps: l.reps ?? '', rpe: l.rpe ?? '' }))
      : Array.from({ length: Math.min(Math.max(parseInt(e.sets, 10) || 1, 1), 10) }, () => ({ weight: '', reps: '', rpe: '' }));

    const setsEl = h('div', { class: 'set-rows' });
    const num = (r, key, placeholder, step, label) => h('input', {
      type: 'number', inputmode: 'decimal', min: '0', step, value: r[key], placeholder: String(placeholder), 'aria-label': label,
      oninput: (ev) => { r[key] = ev.target.value; },
    });
    const draw = () => setsEl.replaceChildren(
      h('div', { class: 'set-row set-head', 'aria-hidden': 'true' }, h('span', {}, 'Set'), h('span', {}, 'Reps'), h('span', {}, 'kg'), h('span', {}, 'Effort'), h('span')),
      ...rows.map((r, j) => h('div', { class: 'set-row' },
        h('span', { class: 'set-num' }, String(j + 1)),
        num(r, 'reps', planReps, '1', `${e.name} set ${j + 1} reps`),
        num(r, 'weight', planKg, '0.5', `${e.name} set ${j + 1} weight in kg`),
        num(r, 'rpe', '1–10', '0.5', `${e.name} set ${j + 1} effort out of 10`),
        h('button', { type: 'button', class: 'btn icon', 'aria-label': `Remove set ${j + 1}`, title: 'Remove set', onclick: () => { rows.splice(j, 1); draw(); } }, '✕'))));
    draw();

    const el = h('section', { class: 'log-ex' },
      h('p', { class: 'eyebrow' }, hasGroups(exercises) ? exerciseLabels(exercises)[i] : String(i + 1).padStart(2, '0')),
      h('h4', {}, e.name),
      prescription(e) ? h('p', { class: 'ex-meta' }, prescription(e)) : null,
      target ? h('p', { class: 'ex-target' }, targetText(target, asTrainer ? 'Target' : null)) : null,
      previous ? h('p', { class: 'muted small' }, `Last time: ${previous.map(setText).join(' · ')}`) : null,
      setsEl,
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn small', onclick: () => { rows.push({ weight: rows.at(-1)?.weight ?? '', reps: '', rpe: '' }); draw(); } }, '+ Add set'),
        planKg !== '' || planReps !== '' ? h('button', {
          type: 'button', class: 'btn ghost small',
          onclick: () => { for (const r of rows) { if (r.weight === '') r.weight = planKg; if (r.reps === '') r.reps = planReps; } draw(); },
        }, 'Fill in the plan') : null));
    return { e, i, rows, el };
  });

  openDialog({
    title: w.title,
    wide: true,
    submitLabel: done ? 'Save' : 'Save and mark as done',
    altSubmitLabel: done ? null : 'Save',
    fields: [
      h('p', { class: 'muted small' }, 'Enter what you actually lifted. Empty sets are skipped. Effort is how hard it felt out of 10 (10 = nothing left). Grey numbers are the plan.'),
      exercises.length ? blocks.map((b) => b.el) : h('p', { class: 'muted' }, 'This workout has no exercises to log.'),
      comment ? h('div', { class: 'log-ex' }, field(`Comments for ${TRAINER_NAME} (optional)`, comment)) : null,
    ],
    onSubmit: async (action) => {
      const { rowsToSave, problem } = collectLogRows(blocks, w, clientId);
      if (problem) return problem;
      const { error: saveError, prs } = await saveLog(w, { clientId, rowsToSave, maxes, comment: comment ? comment.value.trim() : null });
      if (saveError) return saveError;
      if (action === 'primary' && !done) {
        const { error: doneError } = await sb.rpc('set_workout_completed', { p_workout_id: w.id, p_done: true, ...(asTrainer ? {} : { p_date: today() }) });
        if (doneError) toast(doneError.message, true);
      }
      toast(prs.length
        ? `New best! ${prs.map((p) => `${p.name} ${p.reps}RM ${kg(p.weight)}`).join(', ')}`
        : asTrainer ? 'Log saved.' : action === 'primary' && !done ? 'Nice work! Workout logged and marked as done.' : 'Log saved.');
      if (askFeedback) {
        // Opens once the log dialog has closed. Skipping still refreshes.
        setTimeout(() => openCheckinDialog(w, { clientId, existing: existingFb, onDone: onSaved }), 0);
      } else onSaved();
    },
  });
}

// ---------------------------------------------------------------------------
// Trainer: log a session live. Pick a client, then add each exercise as you
// go and type in the sets. It saves as you go (as a draft the client can't
// see yet); Finish publishes it as done today, so the client sees the
// workout and every set on their calendar and in their lift history.
// ---------------------------------------------------------------------------

const LIVE_KEY = 'live-session';

function openClientChooser({ title = 'Who are you training?', onPick }) {
  const todayK = today();
  const sessionIds = new Set((state.sessions || []).filter((x) => x.status === 'booked' && dayKey(new Date(x.starts_at)) === todayK).map((x) => x.client_id));
  const search = h('input', { type: 'search', placeholder: 'Search clients', 'aria-label': 'Search clients', autocomplete: 'off' });
  const list = h('div', { class: 'picker-list' });
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const items = state.clients.filter((c) => !q || c.full_name.toLowerCase().includes(q))
      .sort((a, b) => (sessionIds.has(b.id) - sessionIds.has(a.id)) || a.full_name.localeCompare(b.full_name));
    fill(list, items.length ? items.map((c) => h('button', { type: 'button', class: 'picker-item', onclick: () => { dlg.close(); onPick(c); } },
      h('span', { class: 'feed-avatar', 'aria-hidden': 'true' }, initials(c.full_name)),
      h('span', {}, c.full_name, sessionIds.has(c.id) ? h('span', { class: 'muted small' }, ' · session today') : null)))
      : h('p', { class: 'muted small' }, 'No client by that name.'));
  };
  search.addEventListener('input', draw);
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); list.querySelector('.picker-item')?.click(); } });
  const dlg = h('dialog', { class: 'dialog picker', 'aria-labelledby': 'chooser-title' },
    h('h2', { id: 'chooser-title' }, title),
    search, list,
    h('form', { method: 'dialog', class: 'dialog-actions' }, h('span'), h('button', { class: 'btn ghost' }, 'Cancel')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  draw();
  dlg.showModal();
  search.focus();
}

// Start a new session for a client, or carry on with one (w).
async function startLiveSession(c, w = null) {
  if (!w) {
    const { data, error } = await sb.from('workouts').insert({
      client_id: c.id, title: `Session with ${TRAINER_NAME}`, workout_date: today(), exercises: [], notes: '', is_draft: true, added_by: 'trainer',
    }).select().single();
    if (error) return toast(error.message, true);
    w = data;
  }
  remember(LIVE_KEY, { id: w.id, clientId: c.id });
  const [logRes, maxRes] = await Promise.all([
    sb.from('set_logs').select('*').eq('client_id', c.id).order('created_at', { ascending: false }).limit(2000),
    sb.from('client_maxes').select('*').eq('client_id', c.id),
  ]);
  openLiveSession(w, c, { logs: logRes.data || [], maxes: maxRes.data || [] });
}

function openLiveSession(w, c, { logs, maxes }) {
  const who = firstName(c.full_name);
  const mine = logs.filter((l) => l.workout_id === w.id);
  const blocks = (Array.isArray(w.exercises) ? w.exercises : []).map((e, i) => {
    const sets = mine.filter((l) => l.exercise_index === i).sort((a, b) => a.set_number - b.set_number)
      .map((l) => ({ reps: l.reps ?? '', weight: l.weight_kg ?? '' }));
    return { e: { ...blankExercise(), ...e }, sets: sets.length ? sets : [{ reps: '', weight: '' }] };
  });
  const title = h('input', { class: 'live-title', maxlength: '120', value: w.title, 'aria-label': 'Workout name', oninput: () => queueSave() });
  const notes = h('textarea', { rows: '2', maxlength: '2000', value: w.notes || '', placeholder: `Optional: anything for ${who} to read with this workout`, oninput: () => queueSave() });
  const status = h('span', { class: 'muted small live-status', role: 'status' }, 'Saved');
  const list = h('div', { class: 'live-list' });

  // Saves the exercises and sets (replacing what was there). New bests are only checked on Finish.
  let timer = null;
  let saving = Promise.resolve();
  const exercisesJson = () => blocks.map((b) => {
    const filled = b.sets.filter((r) => r.reps !== '' || r.weight !== '');
    const reps = [...new Set(filled.map((r) => String(r.reps)).filter(Boolean))];
    return { ...b.e, sets: String(filled.length || ''), reps: reps.length === 1 ? reps[0] : reps.length ? `${Math.min(...reps.map(Number))}-${Math.max(...reps.map(Number))}` : '', rest: '' };
  });
  const collect = () => collectLogRows(blocks.map((b, i) => ({ e: b.e, i, rows: b.sets.map((r) => ({ ...r, rpe: '' })) })), w, c.id);
  const saveNow = () => {
    clearTimeout(timer);
    saving = saving.then(async () => {
      const { rowsToSave, problem } = collect();
      if (problem) { status.textContent = problem; return problem; }
      const { error } = await sb.from('workouts').update({ title: title.value.trim() || `Session with ${TRAINER_NAME}`, notes: notes.value.trim(), exercises: exercisesJson() }).eq('id', w.id);
      if (error) { status.textContent = 'Not saved. Check your connection.'; return error.message; }
      const del = await sb.from('set_logs').delete().eq('workout_id', w.id).eq('client_id', c.id);
      if (del.error) { status.textContent = 'Not saved. Check your connection.'; return del.error.message; }
      if (rowsToSave.length) {
        const ins = await sb.from('set_logs').insert(rowsToSave);
        if (ins.error) { status.textContent = 'Not saved. Check your connection.'; return ins.error.message; }
      }
      status.textContent = 'Saved';
      return null;
    });
    return saving;
  };
  const queueSave = () => { status.textContent = 'Saving…'; clearTimeout(timer); timer = setTimeout(saveNow, 800); };

  const draw = () => fill(list, blocks.length ? blocks.map((b, i) => {
    const previous = previousSets(w, b.e, logs);
    const target = targetFor(b.e, maxes);
    const numIn = (r, key, label, step) => h('input', {
      type: 'number', inputmode: 'decimal', min: '0', step, value: r[key], 'aria-label': label,
      placeholder: key === 'weight' ? 'kg' : 'reps',
      oninput: (ev) => { r[key] = ev.target.value; queueSave(); },
    });
    return h('section', { class: 'live-ex' },
      h('div', { class: 'live-ex-head' },
        exerciseIcon(b.e, 'ex-icon') || h('span', { class: 'ex-icon' }),
        h('div', {},
          h('h4', {}, b.e.name),
          previous ? h('p', { class: 'muted small' }, `Last time: ${previous.map(setText).join(' · ')}`) : h('p', { class: 'muted small' }, 'First time logging this'),
          target && !target.missing ? h('p', { class: 'muted small' }, targetText(target, 'Target')) : null),
        h('button', { type: 'button', class: 'btn ghost icon', 'aria-label': `Remove ${b.e.name}`, onclick: () => {
          if (b.sets.some((r) => r.reps !== '' || r.weight !== '') && !confirm(`Remove ${b.e.name} and its sets?`)) return;
          blocks.splice(i, 1); draw(); saveNow();
        } }, '✕')),
      h('div', { class: 'set-rows live-sets' },
        h('div', { class: 'set-row set-head', 'aria-hidden': 'true' }, h('span', {}, 'Set'), h('span', {}, 'Reps'), h('span', {}, 'kg'), h('span')),
        b.sets.map((r, j) => h('div', { class: 'set-row' },
          h('span', { class: 'set-num' }, String(j + 1)),
          numIn(r, 'reps', `${b.e.name} set ${j + 1} reps`, '1'),
          numIn(r, 'weight', `${b.e.name} set ${j + 1} weight in kg`, '0.5'),
          h('button', { type: 'button', class: 'btn icon', 'aria-label': `Remove set ${j + 1}`, onclick: () => { b.sets.splice(j, 1); if (!b.sets.length) b.sets.push({ reps: '', weight: '' }); draw(); queueSave(); } }, '✕')))),
      h('button', { type: 'button', class: 'btn small', onclick: () => {
        const last = b.sets.at(-1);
        b.sets.push({ reps: last?.reps ?? '', weight: last?.weight ?? '' });
        draw(); queueSave();
        list.querySelectorAll('.live-ex')[i]?.querySelector('.set-row:last-child input')?.focus();
      } }, '+ Add set (same again)'));
  }) : h('p', { class: 'muted live-empty' }, 'Add the first exercise when you start it. Keep adding them as you go.'));

  const addExercise = () => openExercisePicker((x) => {
    blocks.push({ e: { ...blankExercise(), name: x.name, exercise_id: x.id }, sets: [{ reps: '', weight: '' }] });
    draw(); saveNow();
    const last = list.querySelectorAll('.live-ex');
    last[last.length - 1]?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    last[last.length - 1]?.querySelector('input')?.focus();
  }, { title: 'Next exercise', addToLibrary: true });

  const finish = async () => {
    const problem = await saveNow();
    if (problem) return toast(problem, true);
    const { rowsToSave } = collect();
    if (!rowsToSave.length && !confirm('No sets are filled in. Finish anyway?')) return;
    const { error } = await sb.from('workouts').update({ is_draft: false }).eq('id', w.id);
    if (error) return toast(error.message, true);
    const { error: doneError } = await sb.rpc('set_workout_completed', { p_workout_id: w.id, p_done: true, p_date: today() });
    if (doneError) toast(doneError.message, true);
    const prs = await recordNewBests(rowsToSave, maxes, c.id);
    remember(LIVE_KEY, null);
    closing = true;
    dlg.close();
    toast(prs.length
      ? `Saved. New best for ${who}! ${prs.map((p) => `${p.name} ${p.reps}RM ${kg(p.weight)}`).join(', ')}`
      : `Saved. ${who} can see it on their calendar now.`);
    renderPanel();
  };
  const discard = async () => {
    if (!confirm(`Delete this session? Nothing from it will be kept.`)) return;
    clearTimeout(timer);
    await saving;
    const { error } = await sb.from('workouts').delete().eq('id', w.id);
    if (error) return toast(error.message, true);
    remember(LIVE_KEY, null);
    closing = true;
    dlg.close();
    toast('Session deleted.');
    renderPanel();
  };

  let closing = false;
  const dlg = h('dialog', { class: 'dialog wide live-session', 'aria-label': `Session with ${c.full_name}` },
    h('header', { class: 'live-head' },
      h('div', {},
        h('p', { class: 'eyebrow' }, `${formatDate(today())} · ${c.full_name}`),
        title,
        status),
      h('button', { type: 'button', class: 'btn ghost small', onclick: () => dlg.close() }, 'Close')),
    list,
    h('button', { type: 'button', class: 'btn block live-add', onclick: addExercise }, '+ Add exercise'),
    field(`Notes for ${who} (optional)`, notes),
    h('div', { class: 'dialog-actions' },
      h('button', { type: 'button', class: 'btn ghost small danger-text', onclick: discard }, 'Delete session'),
      h('button', { type: 'button', class: 'btn primary', onclick: finish }, 'Finish and save')));
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); dlg.close(); });
  dlg.addEventListener('close', async () => {
    dlg.remove();
    if (closing) return;
    await saveNow();
    toast(`Saved for later. ${who} won’t see it until you finish it from Today.`);
    if (state.view === 'today') renderPanel();
  });
  document.body.append(dlg);
  draw();
  dlg.showModal();
}

// Today: a session that was started and not finished yet.
async function unfinishedLiveSession() {
  const live = remember(LIVE_KEY);
  if (!live?.id) return null;
  const { data } = await sb.from('workouts').select('*').eq('id', live.id).maybeSingle();
  if (!data || !data.is_draft) { remember(LIVE_KEY, null); return null; }
  const c = state.clients.find((k) => k.id === data.client_id);
  return c ? { w: data, c } : null;
}

// The sets from the most recent other workout in which this exercise was logged.
const prevSetText = (l, withEffort = true) => [
  repsKg(l) || null,
  withEffort && l.rpe != null ? `· effort ${Number(l.rpe)}` : null,
].filter(Boolean).join(' ') || 'not filled in';

// Every set they've logged for one lift, plus their rep maxes for it.
// Opens over the workout page, so nothing they've entered is lost.
function openLiftHistory(e, { logs, maxes }) {
  const lib = findLib(e);
  const mine = logs.filter((l) => (lib && l.exercise_id === lib.id) || libKey(l.exercise_name) === libKey(e.name));
  const sessions = new Map();
  for (const l of mine) {
    if (!sessions.has(l.workout_id)) sessions.set(l.workout_id, []);
    sessions.get(l.workout_id).push(l);
  }
  const list = [...sessions.values()]
    .map((sets) => ({ sets: sets.sort((a, b) => a.set_number - b.set_number), at: sets.reduce((m, l) => (l.created_at < m ? l.created_at : m), sets[0].created_at) }))
    .sort((a, b) => b.at.localeCompare(a.at));
  const weighted = mine.filter((l) => l.weight_kg > 0 && l.reps >= 1);
  const heaviest = weighted.reduce((best, l) => (!best || Number(l.weight_kg) > Number(best.weight_kg) ? l : best), null);
  const bestSet = weighted.reduce((best, l) => (!best || epley1rm(Number(l.weight_kg), l.reps) > epley1rm(Number(best.weight_kg), best.reps) ? l : best), null);
  const rms = lib ? [...latestMaxes(maxes, lib.id).values()].sort((a, b) => a.reps - b.reps) : [];
  const e1rm = Math.max(bestSet ? epley1rm(Number(bestSet.weight_kg), bestSet.reps) : 0, lib ? bestE1rm(latestMaxes(maxes, lib.id)) : 0);
  const dateText = (iso) => dateOf(dayKey(new Date(iso))).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

  const dlg = h('dialog', { class: 'dialog wide lift-history', 'aria-labelledby': 'lift-history-title' },
    h('p', { class: 'eyebrow' }, 'Your history'),
    h('h2', { id: 'lift-history-title', tabindex: '-1' }, e.name),
    h('div', { class: 'stats' },
      h('div', {}, h('b', {}, heaviest ? String(Number(heaviest.weight_kg)) : '–'), h('span', {}, heaviest ? `kg heaviest (× ${heaviest.reps})` : 'kg heaviest')),
      h('div', {}, h('b', {}, e1rm ? String(Math.round(e1rm * 2) / 2) : '–'), h('span', {}, 'kg best est. 1RM')),
      h('div', {}, h('b', {}, String(list.length)), h('span', {}, list.length === 1 ? 'workout logged' : 'workouts logged'))),
    rms.length ? h('section', { class: 'history-rms' },
      h('h3', {}, 'Rep maxes'),
      h('ul', { class: 'history-list' }, rms.map((m) => h('li', {},
        h('b', {}, `${m.reps}RM`),
        h('span', {}, kg(m.weight_kg)),
        h('span', { class: 'muted small' }, `${formatDate(m.tested_on)} · ${SOURCE_LABEL[m.source] || ''}`))))) : null,
    h('section', {},
      h('h3', {}, 'Every set'),
      list.length
        ? list.map(({ sets, at }) => h('div', { class: 'history-session' },
            h('p', { class: 'eyebrow' }, dateText(at)),
            h('ul', { class: 'history-list' }, sets.map((l, j) => h('li', {},
              h('b', {}, `Set ${j + 1}`),
              h('span', {}, prevSetText(l)),
              l === bestSet ? h('span', { class: 'badge' }, 'Best') : h('span'))))))
        : h('p', { class: 'muted' }, 'Nothing logged yet. Your sets will show here once you save a workout with this lift.')),
    h('form', { method: 'dialog', class: 'dialog-actions' }, h('span'), h('button', { class: 'btn primary' }, 'Close')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  // Start at the top (not at the Close button), with the lift's name focused.
  dlg.querySelector('h2').focus();
  dlg.scrollTop = 0;
}

function previousSets(w, e, logs) {
  const lib = findLib(e);
  const same = logs.filter((l) => l.workout_id !== w.id
    && ((lib && l.exercise_id === lib.id) || libKey(l.exercise_name) === libKey(e.name)));
  if (!same.length) return null;
  const newest = same.reduce((a, b) => (a.created_at > b.created_at ? a : b));
  return same.filter((l) => l.workout_id === newest.workout_id).sort((a, b) => a.set_number - b.set_number);
}

// Turns entered sets into rows for set_logs. Empty sets are skipped.
function collectLogRows(blocks, w, clientId) {
  const rowsToSave = [];
  for (const b of blocks) {
    const lib = findLib(b.e);
    let n = 0;
    for (const r of b.rows) {
      const weight = r.weight === '' || r.weight == null ? null : Number(r.weight);
      const reps = r.reps === '' || r.reps == null ? null : parseInt(r.reps, 10);
      const rpe = r.rpe === '' || r.rpe == null ? null : Number(r.rpe);
      if (weight == null && reps == null) continue;
      if (rpe != null && !(rpe >= 1 && rpe <= 10)) return { problem: `${b.e.name}: effort should be between 1 and 10.` };
      if (weight != null && !(weight >= 0 && weight < 1000)) return { problem: `${b.e.name}: check the weight.` };
      rowsToSave.push({
        client_id: clientId, workout_id: w.id, exercise_index: b.i, exercise_id: lib?.id ?? null,
        exercise_name: b.e.name, set_number: ++n, weight_kg: weight, reps, rpe,
      });
    }
  }
  return { rowsToSave };
}

// Replaces the saved sets for a workout (and the client's comment, when
// given), then records any new bests. Returns { error } or { prs }.
async function saveLog(w, { clientId, rowsToSave, maxes, comment = null, effort }) {
  const { error: delError } = await sb.from('set_logs').delete().eq('workout_id', w.id).eq('client_id', clientId);
  if (delError) return { error: delError.message };
  if (rowsToSave.length) {
    const { error: insError } = await sb.from('set_logs').insert(rowsToSave);
    if (insError) return { error: insError.message };
  }
  // Effort (1–10 for the whole workout) is only sent when the workout page asks.
  if (comment != null || effort !== undefined) {
    const row = { workout_id: w.id, client_id: clientId };
    if (comment != null) row.comment = comment;
    if (effort !== undefined) row.effort = effort;
    const { error: fbError } = await sb.from('workout_feedback').upsert(row);
    if (fbError) return { error: fbError.message };
  }
  return { prs: await recordNewBests(rowsToSave, maxes, clientId) };
}

// A logged set counts as a new best when it beats the strongest current max
// for that exercise (compared as an estimated 1RM). It is then saved as a
// rep max for its rep count. Exercises with no maxes yet are skipped, so
// ordinary working sets never turn into "maxes".
async function recordNewBests(rows, maxes, clientId) {
  const best = new Map();
  for (const r of rows) {
    if (!r.exercise_id || !(r.weight_kg > 0) || !(r.reps >= 1 && r.reps <= 10)) continue;
    const latest = latestMaxes(maxes, r.exercise_id);
    const current = bestE1rm(latest);
    if (!current || epley1rm(r.weight_kg, r.reps) <= current + 1e-9) continue;
    const key = `${r.exercise_id}:${r.reps}`;
    const sameReps = latest.get(r.reps);
    if (sameReps && r.weight_kg <= Number(sameReps.weight_kg)) continue;
    if (!best.has(key) || r.weight_kg > best.get(key).weight) best.set(key, { exercise_id: r.exercise_id, name: r.exercise_name, reps: r.reps, weight: r.weight_kg });
  }
  if (!best.size) return [];
  const { error } = await sb.from('client_maxes').insert([...best.values()].map((b) => ({
    client_id: clientId, exercise_id: b.exercise_id, reps: b.reps, weight_kg: b.weight, tested_on: today(), source: 'logged',
  })));
  if (error) { toast(error.message, true); return []; }
  for (const b of best.values()) {
    postWin(clientId, 'pb', `pb:${b.exercise_id}:${b.reps}:${b.weight}`, `hit a new ${b.reps}RM: ${b.name || 'a lift'} ${b.weight} kg`);
  }
  return [...best.values()];
}

// ---------------------------------------------------------------------------
// Client: "Start workout" page with rest timer and plate calculator
// ---------------------------------------------------------------------------

// Barbell exercises show the plate calculator. The library's tick box wins;
// without one, the name is used as a guide.
const BARBELL_HINT = /\b(barbell|bb)\b|back squat|front squat|deadlift|bench press|overhead press|military press|good ?morning|hip thrust|clean|snatch|jerk|pendlay|zercher/i;
const NOT_BARBELL = /dumbbell|\bdb\b|kettlebell|\bkb\b|goblet|cable|machine|smith|trap bar|hex bar|band|bodyweight|landmine/i;
const guessBarbell = (name) => BARBELL_HINT.test(name || '') && !NOT_BARBELL.test(name || '');
function isBarbell(e) {
  const lib = 'is_barbell' in e ? e : findLib(e);
  return typeof lib?.is_barbell === 'boolean' ? lib.is_barbell : guessBarbell(e.name);
}

// Exercises with no weight to log (bands, bodyweight, stretches, foam
// rolling) get no kg box. The library's setting wins; without one, the
// name is used as a guide. A load or % in the workout always means weight.
const NO_WEIGHT_HINT = /\bband(ed|s)?\b|superband|mini ?band|clam ?shell|pass ?through|pull ?apart|plank|push ?up|chin ?up|crunch|stretch|foam roll|inchworm|airplane|bodyweight|\bbw\b|mobility|bird ?dog|dead ?bug|mountain climber|jumping jack|burpee|glute bridge/i;
const WEIGHT_HINT = /barbell|dumbbell|\bdb\b|kettlebell|\bkb\b|cable|machine|smith|weighted|plate|goblet|landmine|trap bar/i;
const guessUsesWeight = (name) => !(NO_WEIGHT_HINT.test(name || '') && !WEIGHT_HINT.test(name || ''));
function usesWeight(e) {
  if (String(e.load || '').trim() || Number(e.pct) > 0) return true;
  const lib = 'uses_weight' in e ? e : findLib(e);
  return typeof lib?.uses_weight === 'boolean' ? lib.uses_weight : guessUsesWeight(e.name);
}

// "90s", "2 min", "1:30", "2-3 min" -> seconds (the lower end of a range).
function parseRest(text) {
  const t = String(text || '').toLowerCase().replace(/(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*\d+(?:\.\d+)?/g, '$1').trim();
  const clock = t.match(/^(\d+):(\d{1,2})$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  let total = 0;
  for (const [, n, unit] of t.matchAll(/(\d+(?:\.\d+)?)\s*(m(?:in(?:ute)?s?)?\b|s(?:ec(?:ond)?s?)?\b)?/g)) {
    total += unit && unit.startsWith('m') ? Number(n) * 60 : Number(n);
  }
  return total > 0 && total <= 1800 ? Math.round(total) : null;
}
const clockText = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

// Small per-device memory (timer length, bar choice, unfinished entries).
function remember(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(`empt:${key}`));
    if (value === null) localStorage.removeItem(`empt:${key}`); else localStorage.setItem(`empt:${key}`, JSON.stringify(value));
  } catch { return null; }
  return null;
}

// Rest timer: set the length with - / +, then Start rest. Counts down from a
// fixed end time, so it stays right even if the phone throttles the page.
function restTimer() {
  let duration = Number(remember('rest-seconds')) || 90;
  let endsAt = null;
  let ticker = null;
  let audio = null;
  const time = h('span', { class: 'timer-time' });
  const label = h('span', { class: 'eyebrow' }, 'Rest timer');
  const announce = h('span', { class: 'sr-only', 'aria-live': 'assertive' });
  const step = (d) => h('button', { type: 'button', class: 'btn icon timer-step', 'aria-label': d < 0 ? 'Shorter rest (15 seconds)' : 'Longer rest (15 seconds)', onclick: () => setDuration(duration + d) }, d < 0 ? '−' : '+');
  const startBtn = h('button', { type: 'button', class: 'btn primary small', onclick: () => start() }, 'Start rest');
  const addBtn = h('button', { type: 'button', class: 'btn small', onclick: () => { endsAt += 15000; update(); } }, '+15s');
  const stopBtn = h('button', { type: 'button', class: 'btn ghost small', onclick: () => stop() }, 'Stop');
  const idle = h('div', { class: 'timer-controls' }, step(-15), time, step(15), startBtn);
  const running = h('div', { class: 'timer-controls', hidden: true }, addBtn, stopBtn);
  const el = h('div', { class: 'rest-bar', role: 'timer' }, label, idle, running, announce);

  function show() {
    const isRunning = endsAt != null;
    el.classList.toggle('running', isRunning);
    running.hidden = !isRunning;
    for (const b of idle.querySelectorAll('button')) b.hidden = isRunning;
    if (!isRunning) time.textContent = clockText(duration);
  }
  function setDuration(sec) {
    duration = Math.min(Math.max(Math.round(sec / 5) * 5, 15), 600);
    remember('rest-seconds', duration);
    show();
  }
  function start(sec) {
    if (sec) setDuration(sec);
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch { audio = null; }
    el.classList.remove('finished');
    label.textContent = 'Resting';
    endsAt = Date.now() + duration * 1000;
    lastPip = null;
    clearInterval(ticker);
    ticker = setInterval(update, 250);
    show();
    update();
  }
  // Loud enough to hear over music: square-wave pips pushed through a
  // compressor at near full volume (the phone's own volume still caps it).
  let out = null;
  function beep(freq, at, len, vol = 1) {
    if (!audio) return;
    try {
      if (!out) {
        out = audio.createDynamicsCompressor();
        out.threshold.value = -24;
        out.ratio.value = 12;
        const boost = audio.createGain();
        boost.gain.value = 2.5;
        out.connect(boost).connect(audio.destination);
      }
      const t0 = audio.currentTime + at;
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = 'square';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
      g.gain.setValueAtTime(vol, t0 + len - 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
      o.connect(g).connect(out);
      o.start(t0);
      o.stop(t0 + len + 0.02);
    } catch { /* no sound */ }
  }
  let lastPip = null;
  function update() {
    if (endsAt == null) return;
    const left = Math.ceil((endsAt - Date.now()) / 1000);
    if (left <= 0) return finish();
    // A short pip at 3, 2 and 1 seconds to go.
    if (left <= 3 && left !== lastPip) { lastPip = left; beep(1000, 0, 0.12, 0.6); }
    time.textContent = clockText(left);
  }
  function stop() {
    clearInterval(ticker);
    endsAt = null;
    label.textContent = 'Rest timer';
    show();
  }
  function finish() {
    stop();
    el.classList.add('finished');
    label.textContent = 'Rest over';
    time.textContent = 'Go!';
    announce.textContent = 'Rest over. Time for your next set.';
    try { navigator.vibrate?.([300, 150, 300]); } catch { /* not supported */ }
    // Rest over: three loud high-low double beeps over about two seconds.
    for (const t of [0, 0.7, 1.4]) {
      beep(1320, t, 0.22);
      beep(990, t + 0.25, 0.3);
    }
    setTimeout(() => { if (endsAt == null) { el.classList.remove('finished'); show(); } }, 5000);
  }
  show();
  return { el, start, setDuration, destroy: () => { clearInterval(ticker); audio?.close?.(); } };
}

// Which plates go on each side of the bar.
function platesFor(total, bar, available = PLATES_KG) {
  if (!(total > 0)) return null;
  if (total < bar) return { tooLight: true };
  let side = (total - bar) / 2;
  const plates = [];
  for (const p of available) {
    while (side >= p - 1e-9) { plates.push(p); side -= p; }
  }
  const loaded = bar + 2 * plates.reduce((a, b) => a + b, 0);
  return { plates, loaded, exact: Math.abs(loaded - total) < 1e-6 };
}

const svgEl = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...kids.flat());
  return el;
};

// Real-world sizes in mm: [diameter, thickness]. Bumper plates from 10 to
// 25 kg are all 450 mm across and differ in thickness; change plates
// (5 kg and lighter) are much smaller.
const PLATE_MM = { 25: [450, 60], 20: [450, 52], 15: [450, 42], 10: [450, 32], 5: [230, 26], 2.5: [190, 21], 1.25: [160, 16] };
// Bars: shaft and sleeve diameter, loadable sleeve length (mm).
const BAR_MM = { 20: { shaft: 28, sleeve: 50, sleeveLength: 415 }, 15: { shaft: 25, sleeve: 50, sleeveLength: 320 } };
// Light writing on red, blue and green plates; dark writing on yellow,
// white and silver ones.
const DARK_PLATES = new Set([25, 20, 10, 2.5]);

// Draws ONE side of the bar to scale: part of the shaft, the collar, then
// the sleeve with the plates on it. (The other side is loaded the same.)
function barbellPicture(plates, bar) {
  const mm = 0.3;               // drawing units per mm
  const thick = 0.45;           // plate thickness is exaggerated a little so the numbers fit
  const minThick = 13;
  const dims = BAR_MM[bar] || BAR_MM[20];
  const shaftLen = 250 * mm, collarLen = 30 * mm, collarDia = 70 * mm;
  const sleeveLen = dims.sleeveLength * mm;
  const W = shaftLen + collarLen + BAR_MM[20].sleeveLength * mm + 4;
  const H = 450 * mm + 12;
  const mid = H / 2;
  const sleeveStart = shaftLen + collarLen;
  const shape = (p) => {
    const [dia, t] = PLATE_MM[p] || [Math.min(450, 120 + p * 14), 20];
    return [dia * mm, Math.max(t * thick, minThick)];
  };
  // Squeeze if a very heavy load would run off the sleeve.
  const totalThick = plates.reduce((a, p) => a + shape(p)[1] + 1.5, 0);
  const squeeze = Math.min(1, (sleeveLen - 4) / Math.max(totalThick, 1));
  const parts = [
    svgEl('rect', { class: 'bar-shaft', x: 0, y: mid - (dims.shaft * mm) / 2, width: shaftLen, height: dims.shaft * mm }),
    svgEl('rect', { class: 'bar-collar', x: shaftLen, y: mid - collarDia / 2, width: collarLen, height: collarDia, rx: 1.5 }),
    svgEl('rect', { class: 'bar-sleeve', x: sleeveStart, y: mid - (dims.sleeve * mm) / 2, width: sleeveLen, height: dims.sleeve * mm, rx: 2 }),
    svgEl('text', { class: 'bar-label', x: shaftLen / 2, y: mid - 10, 'text-anchor': 'middle' }, `${bar} kg bar`),
  ];
  // Heaviest plates go on first, next to the collar.
  let x = sleeveStart + 1;
  for (const p of plates) {
    const [ph, pt] = shape(p);
    const t = pt * squeeze;
    const cx = x + t / 2;
    const cls = `plate plate-${String(p).replace('.', '-')}`;
    parts.push(
      svgEl('rect', { class: cls, x, y: mid - ph / 2, width: t, height: ph, rx: 2.5 }),
      svgEl('rect', { class: 'plate-rim', x: x + 2, y: mid - ph / 2 + 2, width: Math.max(t - 4, 1), height: ph - 4, rx: 2 }),
      svgEl('text', {
        class: `plate-label ${DARK_PLATES.has(p) ? 'on-dark' : 'on-light'}`,
        x: cx, y: mid, 'text-anchor': 'middle', 'dominant-baseline': 'central',
        transform: `rotate(-90 ${cx} ${mid})`,
      }, String(p)),
    );
    x += t + 1.5;
  }
  return svgEl('svg', { viewBox: `0 0 ${W.toFixed(1)} ${H.toFixed(1)}`, class: 'barbell-svg', 'aria-hidden': 'true', focusable: 'false' }, parts);
}

// "20 kg bar", "2 × 20 kg plates", … heaviest first (per side; the caption says so).
function plateLines(plates, bar) {
  const counts = new Map();
  for (const p of plates) counts.set(p, (counts.get(p) || 0) + 1);
  return [
    `${bar} kg bar`,
    ...[...counts].map(([p, n]) => `${n} × ${p} kg plate${n === 1 ? '' : 's'}`),
  ];
}

// The plate calculator for one exercise. update(kg) redraws it.
function plateCalculator(signal) {
  const body = h('div', { class: 'plates-body' });
  const barChoice = () => (BARS_KG.includes(Number(remember('bar-kg'))) ? Number(remember('bar-kg')) : BARS_KG[0]);
  // The 20 kg bar is the default; a small tick box switches to the 15 kg bar.
  const light = BARS_KG[1];
  const lightBar = h('input', {
    type: 'checkbox',
    checked: barChoice() === light || null,
    onchange: (ev) => { remember('bar-kg', ev.target.checked ? light : BARS_KG[0]); document.dispatchEvent(new Event('empt-bar-change')); },
  });
  let current = null;
  const el = h('div', { class: 'plates' },
    h('p', { class: 'eyebrow' }, 'Plates'),
    body,
    h('label', { class: 'bar-check' }, lightBar, `Using a ${light} kg bar`));
  function update(kgValue) {
    current = Number(kgValue) > 0 ? Number(kgValue) : null;
    const bar = barChoice();
    lightBar.checked = bar === light;
    if (current == null) {
      fill(body, h('p', { class: 'muted small' }, 'Enter a weight to see which plates to load.'));
      return;
    }
    const r = platesFor(current, bar);
    if (r.tooLight) {
      fill(body, h('p', { class: 'small' }, `${kg(current)} is lighter than the ${bar} kg bar. Use a lighter bar or dumbbells.`));
      return;
    }
    fill(body,
      h('div', { class: 'plates-picture' }, barbellPicture(r.plates, bar), h('p', { class: 'plates-caption' }, 'One side shown. Make sure both sides are the same.')),
      h('div', { class: 'plates-list' },
        h('p', { class: 'plates-total' }, kg(r.exact ? current : r.loaded)),
        h('ul', {}, plateLines(r.plates, bar).map((line) => h('li', {}, line))),
        r.plates.length ? null : h('p', { class: 'muted small' }, 'Just the bar, no plates.'),
        r.exact ? null : h('p', { class: 'muted small' }, `${kg(current)} can't be made exactly with standard plates, so this is the closest.`)));
  }
  document.addEventListener('empt-bar-change', () => update(current), { signal });
  return { el, update };
}

// A small outlined barbell for the "how to load the bar" button.
function barbellIcon() {
  return svgEl('svg', { viewBox: '0 0 24 24', class: 'bar-icon', 'aria-hidden': 'true' },
    svgEl('path', { d: 'M2 12h20' }),
    svgEl('rect', { x: 5, y: 7, width: 3, height: 10, rx: 1 }),
    svgEl('rect', { x: 16, y: 7, width: 3, height: 10, rx: 1 }),
    svgEl('rect', { x: 3, y: 9, width: 2, height: 6, rx: 0.5 }),
    svgEl('rect', { x: 19, y: 9, width: 2, height: 6, rx: 0.5 }));
}

// The plate calculator in a dialog, for one set's weight.
function openBarSetup(e, weight) {
  const page = new AbortController();
  const calc = plateCalculator(page.signal);
  calc.update(weight);
  const dlg = h('dialog', { class: 'dialog bar-setup', 'aria-labelledby': 'bar-setup-title' },
    h('p', { class: 'eyebrow' }, e.name),
    h('h2', { id: 'bar-setup-title', tabindex: '-1' }, Number(weight) > 0 ? `Loading ${kg(weight)}` : 'Loading the bar'),
    calc.el,
    h('form', { method: 'dialog', class: 'dialog-actions' }, h('span'), h('button', { class: 'btn primary' }, 'Done')));
  dlg.addEventListener('close', () => { page.abort(); dlg.remove(); });
  document.body.append(dlg);
  dlg.showModal();
  dlg.querySelector('h2').focus();
}

// Keeps the screen on during a workout, where the phone allows it.
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock?.request('screen');
    else { await wakeLock?.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => { if (state.activeWorkout) keepAwake(true); });

async function renderWorkoutPage() {
  const id = state.activeWorkout;
  const clientId = state.me.id;
  mountClient(header(), h('main', { class: 'client-main workout-page' }, h('p', { class: 'muted' }, 'Loading…')));
  const [{ data: w, error }, ctx] = await Promise.all([
    sb.from('workouts').select('*').eq('id', id).maybeSingle(),
    loadTrainingData(clientId),
  ]);
  if (state.activeWorkout !== id) return;
  if (error || !w) {
    toast(error?.message || 'That workout is no longer available.', true);
    state.activeWorkout = null;
    return renderClientApp();
  }

  const page = new AbortController();
  const timer = restTimer();
  keepAwake(true);
  const leave = () => {
    state.leavePage = null;
    page.abort();
    timer.destroy();
    keepAwake(false);
    state.activeWorkout = null;
    renderClientApp();
  };
  state.leavePage = leave;

  const exercises = Array.isArray(w.exercises) ? w.exercises : [];
  const done = !!w.completed_at;
  const own = w.added_by === 'client'; // a workout they added themselves
  const existing = ctx.logs.filter((l) => l.workout_id === w.id);
  const fb = ctx.feedback?.find((f) => f.workout_id === w.id);
  const draftKey = `workout-draft:${w.id}`;
  const draft = remember(draftKey);
  if (draft) toast('Picked up where you left off on this device.');
  const persist = () => remember(draftKey, { rows: Object.fromEntries(blocks.map((b) => [b.i, b.rows])), comment: comment?.value ?? '', effort, warmupDone });
  // How hard the whole workout felt, 1–10 (asked once at the end, not per set).
  let effort = draft?.effort ?? fb?.effort ?? null;

  // Progress: an exercise is done once every one of its sets has reps.
  const progressText = h('span', { class: 'wp-progress-text' });
  const progressFill = h('span', { class: 'wp-progress-fill' });
  const progress = h('div', { class: 'wp-progress', role: 'status', 'aria-live': 'polite' },
    progressText, h('span', { class: 'wp-progress-bar', 'aria-hidden': 'true' }, progressFill));
  const showProgress = () => {
    const hasWarmup = !!warmupCard;
    const total = blocks.length + (hasWarmup ? 1 : 0);
    const n = blocks.filter((b) => b.isDone()).length + (hasWarmup && warmupDone ? 1 : 0);
    progressText.textContent = hasWarmup ? `${n} of ${total} done` : `${n} of ${total} exercise${total === 1 ? '' : 's'} done`;
    progressFill.style.width = `${total ? Math.round((n / total) * 100) : 0}%`;
  };

  let warmupCard = null;
  let warmupDone = false;
  const sections = exerciseSections(exercises);
  const anyGroups = sections.some((sec) => sec.group && !sec.warmup);
  const labels = exerciseLabels(exercises);
  const blocks = [];
  let plainNo = 0;
  for (const sec of sections) {
    if (sec.warmup) continue;
    sec.items.forEach(({ e, i }, m) => {
      // Letters when there are supersets (A, B1, B2, C); plain numbers otherwise.
      const label = anyGroups ? labels[i] : String(++plainNo);
      // In a superset only the last exercise rests; the others go straight on.
      const restAfter = sec.group ? (m === sec.items.length - 1 ? sec.rest : null) : e.rest;
      blocks.push(logBlock(e, i, label, restAfter, sec.group ? 'in-group' : ''));
    });
  }
  // The warm-up: one list and one tick (kept on this device with the draft).
  const warmups = sections.filter((sec) => sec.warmup);
  warmupDone = !!(draft?.warmupDone ?? (done || existing.length > 0));
  const warmupTick = h('input', { type: 'checkbox', checked: warmupDone || null, onchange: (ev) => { warmupDone = ev.target.checked; warmupCard?.classList.toggle('is-done', warmupDone); persist(); showProgress(); } });
  warmupCard = warmups.length ? h('section', { class: 'log-warmup wp-section' + (warmupDone ? ' is-done' : '') },
    h('p', { class: 'group-head' }, 'Warm up'),
    h('ul', { class: 'warmup-list' }, warmups.flatMap((sec) => sec.items).map(({ e }) => h('li', {},
      exerciseIcon(e, 'ex-icon sm') || h('span'),
      h('span', { class: 'wu-text' },
        h('b', {}, e.name),
        h('span', { class: 'ex-meta' }, [e.sets && Number(e.sets) > 1 ? `${e.sets} ×` : null, e.reps ? repsText(e.reps) : null].filter(Boolean).join(' ')),
        e.notes ? h('span', { class: 'ex-notes' }, e.notes) : null)))),
    h('label', { class: 'check warmup-tick' }, warmupTick, h('span', {}, 'Warm up done'))) : null;

  function logBlock(e, i, label, restAfter, extraClass) {
    const target = targetFor(e, ctx.maxes);
    const previous = previousSets(w, e, ctx.logs);
    const planKg = target && !target.missing ? target.kg : previous?.at(-1)?.weight_kg ?? '';
    const planReps = Number.isFinite(parseInt(e.reps, 10)) ? parseInt(e.reps, 10) : '';
    const rest = restAfter == null ? null : parseRest(restAfter);
    const logged = existing.filter((l) => l.exercise_index === i).sort((a, b) => a.set_number - b.set_number);
    const rows = draft?.rows?.[i]
      || (logged.length
        ? logged.map((l) => ({ weight: l.weight_kg ?? '', reps: l.reps ?? '', rpe: l.rpe ?? '', done: true }))
        : Array.from({ length: Math.min(Math.max(parseInt(e.sets, 10) || 1, 1), 10) }, () => ({ weight: '', reps: '', rpe: '', done: false })));
    const barbell = isBarbell(e);
    // Holds and stretches ("30 sec") count seconds; band and bodyweight
    // exercises have no kg box.
    const timed = isTimed(e) && !e.load && !(Number(e.pct) > 0);
    const noKg = timed || !usesWeight(e);

    // Rest sits in the table, next to the reps. In a superset only the last
    // exercise has it (the others go straight on).
    const restText = restAfter ? String(restAfter).trim() : '';
    const setsEl = h('div', { class: 'set-rows' + (barbell ? ' with-bar' : '') + (noKg ? ' no-kg' : '') + (restText ? ' with-rest' : '') });
    // A set counts as done once it has reps: no tick needed. Entering the
    // reps for a set the first time also starts the rest timer.
    const hasReps = (r) => r.reps !== '' && r.reps != null;
    const isDone = () => rows.length > 0 && rows.every(hasReps);
    const num = (r, key, placeholder, stepSize, aria) => h('input', {
      type: 'number', inputmode: 'decimal', min: '0', step: stepSize, value: r[key] ?? '', placeholder: String(placeholder), 'aria-label': aria,
      oninput: (ev) => {
        r[key] = ev.target.value;
        ev.target.closest('.set-row')?.classList.toggle('done', hasReps(r));
        markDone();
        persist();
      },
      onchange: () => {
        if (key !== 'reps' || !hasReps(r) || r.done) return;
        r.done = true;
        persist();
        // The timer is always on screen; entering reps just sets it to this
        // exercise's rest, ready for them to press Start.
        if (rest) timer.setDuration(rest);
      },
    });
    // A small table, like ROCC's: # · Last time · reps · kg (· rest · plates).
    // Last time, reps first like the boxes: "5 × 50kg".
    // Each part stays whole; on a narrow phone the kg drops to a second line.
    const lastText = (l) => {
      const parts = l ? [l.reps != null ? `${l.reps}` : null, !noKg && l.weight_kg != null ? `${Number(l.weight_kg)}kg` : null].filter(Boolean) : [];
      return parts.length ? parts.map((t, k) => h('span', { class: 'set-last-part' }, k < parts.length - 1 ? `${t} ×` : t)) : '–';
    };
    const draw = () => fill(setsEl,
      h('div', { class: 'set-row set-head', 'aria-hidden': 'true' },
        h('span', {}, '#'), h('span', { class: 'set-last' }, 'Last'), h('span', {}, timed ? 'Time' : 'Reps'), noKg ? null : h('span', {}, 'kg'), restText ? h('span', {}, 'Rest') : null, barbell ? h('span') : null),
      ...rows.map((r, j) => h('div', { class: 'set-row' + (hasReps(r) ? ' done' : '') },
        h('span', { class: 'set-num' }, String(j + 1)),
        // What they did on this set last time.
        h('span', { class: 'set-last', title: previous?.[j] ? `Last time: ${prevSetText(previous[j], false)}` : 'Not done before' }, lastText(previous?.[j])),
        num(r, 'reps', planReps, '1', `${e.name} set ${j + 1} ${timed ? 'seconds' : 'reps'}`),
        noKg ? null : num(r, 'weight', planKg, '0.5', `${e.name} set ${j + 1} weight in kg`),
        // Tap the rest to start the timer by hand.
        restText ? h('button', { type: 'button', class: 'rest-btn', 'aria-label': `Start a ${restLabel(restText)} rest`, onclick: () => timer.start(rest || undefined) }, restText) : null,
        // Barbell lifts: tap the bar to see how to load this set's weight.
        barbell ? h('button', {
          type: 'button',
          class: 'bar-btn',
          'aria-label': `How to load the bar for set ${j + 1}`,
          title: 'How to load the bar',
          onclick: () => openBarSetup(e, r.weight !== '' && r.weight != null ? r.weight : planKg),
        }, barbellIcon()) : null)));
    draw();

    // The prescription in one short line: "4 × 6-8 · 65 kg · rest 60s".
    const sets = extraClass ? '' : String(e.sets || '').trim();
    const what = e.reps ? (sets ? `${sets} × ${e.reps}` : repsText(e.reps)) : sets ? plural(Number(sets) || sets, 'set') : '';
    const weight = target && !target.missing ? `${kg(target.kg)} (${target.pct}% of ${target.rm}RM)` : Number(e.pct) > 0 ? `${e.pct}% of ${parseInt(e.rm, 10) || 1}RM` : e.load;
    const status = h('span', { class: 'ex-status' });
    const actions = h('div', { class: 'ex-actions' });
    const lib = findLib(e);
    const hasInfo = !!(lib?.cues || safeUrl(lib?.video_url));
    const info = hasInfo ? howTo(e) : null;
    if (info) info.classList.add('ex-info');
    const infoBtn = info ? h('button', {
      type: 'button', class: 'link-btn ex-info-btn', 'aria-expanded': 'false',
      onclick: () => { info.open = !info.open; infoBtn.setAttribute('aria-expanded', String(info.open)); infoBtn.textContent = info.open ? 'Hide how to' : 'How to ›'; },
    }, 'How to ›') : null;
    // Always the same three lines beside the picture: the name (bold), what
    // to do, then the trainer's notes (terracotta italics).
    const el = h('section', { class: `log-ex ${extraClass}`.trim() },
      h('div', { class: 'ex-top' },
        exerciseIcon(e) || h('span', { class: 'ex-icon' }),
        h('div', { class: 'ex-main' },
          h('h2', { class: 'ex-line' },
            h('span', { class: 'ex-slot', 'aria-hidden': 'true' }, label),
            h('button', { type: 'button', class: 'ex-name', 'aria-label': `${e.name}: see your history for this lift`, onclick: () => openLiftHistory(e, ctx) }, e.name)),
          what || weight ? h('p', { class: 'ex-rx' },
            what ? h('span', { class: 'ex-sr' }, what) : null,
            weight ? h('span', { class: 'ex-kg' }, weight) : null) : null,
          e.notes ? h('p', { class: 'ex-notes' }, e.notes) : null,
          target?.missing ? h('p', { class: 'ex-target' }, targetText(target, null)) : null,
          infoBtn),
        status),
      info,
      setsEl,
      actions);
    // Add a set, or take the last one off (e.g. one added by mistake).
    function drawActions() {
      const unit = extraClass ? 'round' : 'set';
      fill(actions,
        h('button', { type: 'button', class: 'add-set', onclick: () => { rows.push({ weight: rows.at(-1)?.weight ?? '', reps: '', done: false }); changed(); } }, `+ Add ${unit}`),
        rows.length > 1 ? h('button', {
          type: 'button', class: 'add-set remove-set',
          onclick: () => {
            const last = rows.at(-1);
            if ((hasReps(last) || (last.weight !== '' && last.weight != null && last.weight !== rows.at(-2)?.weight)) && !confirm(`Remove ${unit} ${rows.length}? What you entered for it goes too.`)) return;
            rows.pop();
            changed();
          },
        }, `− Remove ${unit}`) : null);
    }
    function changed() { persist(); draw(); drawActions(); markDone(); }
    drawActions();
    function markDone() {
      const n = rows.filter(hasReps).length;
      el.classList.toggle('is-done', isDone());
      status.textContent = isDone() ? '✓' : n ? `${n}/${rows.length}` : '';
      status.setAttribute('aria-label', isDone() ? 'done' : `${n} of ${rows.length} done`);
      if (blocks.length) showProgress();
    }
    markDone();
    return { e, i, rows, el, isDone };
  }
  showProgress();

  const comment = ctx.feedback ? h('textarea', {
    rows: '3', maxlength: '4000', value: draft?.comment ?? fb?.comment ?? '',
    placeholder: 'How did it go? Anything you want to tell me: what felt good, what felt hard, any pain…',
  }) : null;
  comment?.addEventListener('input', persist);
  const effortLabels = { 1: 'Very easy', 3: 'Easy', 5: 'Moderate', 7: 'Hard', 9: 'Very hard', 10: 'Everything I had' };
  const effortHint = h('p', { class: 'muted small effort-hint', 'aria-live': 'polite' });
  const effortBtns = Array.from({ length: 10 }, (_, k) => h('button', {
    type: 'button',
    class: 'effort-btn',
    'aria-label': `${k + 1} out of 10${effortLabels[k + 1] ? `: ${effortLabels[k + 1]}` : ''}`,
    onclick: () => { effort = effort === k + 1 ? null : k + 1; showEffort(); persist(); },
  }, String(k + 1)));
  function showEffort() {
    effortBtns.forEach((b, k) => b.setAttribute('aria-pressed', String(effort === k + 1)));
    const near = effort ? effortLabels[[effort, effort - 1, effort + 1].find((n) => effortLabels[n])] : null;
    effortHint.textContent = effort ? `${effort}/10${near ? ` · ${near}` : ''}` : '1 is very easy, 10 is everything you had. Optional.';
  }
  showEffort();
  const effortCard = ctx.feedback ? h('section', { class: 'card effort-card' },
    h('p', { class: 'eyebrow' }, 'Workout effort'),
    h('p', { class: 'effort-q' }, 'How hard was this workout overall?'),
    h('div', { class: 'effort-scale', role: 'group', 'aria-label': 'Workout effort out of 10' }, effortBtns),
    effortHint) : null;

  const saveBtn = h('button', { class: 'btn', onclick: () => finish(false) }, done ? 'Save changes' : 'Save for later');
  const finishBtn = done ? null : h('button', { class: 'btn primary', onclick: () => finish(true) }, 'Finish workout');
  async function finish(markDone) {
    const { rowsToSave, problem } = collectLogRows(blocks, w, clientId);
    if (problem) return toast(problem, true);
    saveBtn.disabled = true;
    if (finishBtn) finishBtn.disabled = true;
    const { error: saveError, prs } = await saveLog(w, { clientId, rowsToSave, maxes: ctx.maxes, comment: comment ? comment.value.trim() : null, effort: ctx.feedback ? effort : undefined });
    saveBtn.disabled = false;
    if (finishBtn) finishBtn.disabled = false;
    if (saveError) return toast(saveError, true);
    if (markDone) {
      // It goes on the day it was done (today), whatever day it was planned
      // for, so catch-ups and workouts with no set day show where they belong.
      const { error: doneError } = await sb.rpc('set_workout_completed', { p_workout_id: w.id, p_done: true, p_date: today() });
      if (doneError) toast(doneError.message, true);
    }
    remember(draftKey, null);
    // Rexy cheers new bests and workout milestones (1st, 10th, 25th…).
    let milestone = null;
    if (markDone && !done) {
      const { data: doneList } = await sb.from('workouts').select('id,completed_at').neq('added_by', 'import').eq('client_id', clientId);
      const n = (doneList || []).filter((x) => x.completed_at).length;
      if (MILESTONES.includes(n)) milestone = n;
    }
    const prLine = prs.length ? prs.map((p) => `${p.name}: ${p.reps}RM ${kg(p.weight)}`).join(' · ') : null;
    if (prs.length || milestone) {
      await rexyCelebrate({
        title: prs.length ? pickLine(REXY_PB) : milestone === 1 ? 'First workout done!' : `${milestone}th workout!`,
        lines: [prLine && `New PB! ${prLine}`, milestone && prs.length ? `And that’s workout number ${milestone}. Iconic.` : milestone === 1 ? 'The start of something big. Rexy is so proud.' : milestone ? pickLine(REXY_DONE) : null],
      });
    } else {
      toast(markDone ? `${pickLine(REXY_DONE)} Workout finished.` : 'Saved. Come back to it any time.');
    }
    if (markDone && ctx.feedback) openCheckinDialog(w, { clientId, existing: fb, onDone: leave });
    else leave();
  }

  // Supersets are one card: "Superset B · 3 rounds", then each exercise.
  let warmupShown = false;
  const sectionEls = sections.map((sec) => {
    if (sec.warmup) { if (warmupShown) return null; warmupShown = true; return warmupCard; }
    const els = sec.items.map(({ i }) => blocks.find((b) => b.i === i).el);
    if (!sec.group) { els[0].classList.add('wp-section'); return els[0]; }
    return h('section', { class: 'log-group wp-section' },
      h('p', { class: 'group-head' }, [`Superset ${(labels[sec.items[0].i] || '').replace(/\d+$/, '')}`.trim(), sec.rounds ? plural(Number(sec.rounds) || sec.rounds, 'round') : null].filter(Boolean).join(' · ')),
      h('p', { class: 'group-how' }, sec.rest ? `Do these back to back, then rest ${restLabel(sec.rest)}.` : 'Do these back to back.'),
      els);
  });

  mountClient(header(), h('main', { class: 'client-main workout-page' },
    h('div', { class: 'row-between wp-top' },
      h('button', { class: 'btn ghost small back-link', onclick: leave }, '← Back'),
      own ? h('button', { class: 'btn ghost small', onclick: () => openOwnWorkoutDialog(w) }, 'Edit workout') : null),
    h('p', { class: 'eyebrow' }, [w.workout_date ? formatDate(w.workout_date) : 'Any day', w.program_week ? `Week ${w.program_week}` : null].filter(Boolean).join(' · ')),
    h('h1', {}, w.title),
    w.notes ? workoutNotes(w.notes, w.program_week, 'lead') : null,
    exercises.length ? progress : null,
    exercises.length ? h('div', { class: 'wp-list' }, sectionEls) : h('p', { class: 'muted' }, 'This workout has no exercises listed.'),
    own ? h('div', { class: 'own-actions' },
      h('button', { type: 'button', class: 'add-set', onclick: () => openExercisePicker(async (x) => {
        persist();
        const list = [...exercises, { ...blankExercise(), name: x.name, exercise_id: x.id, sets: '3' }];
        const { error: addError } = await sb.from('workouts').update({ exercises: list }).eq('id', w.id);
        if (addError) return toast(addError.message, true);
        toast(`${x.name} added.`);
        renderClientApp();
      }) }, '+ Add an exercise'),
      h('button', { type: 'button', class: 'link-btn danger-text', onclick: async () => {
        if (!confirm(`Delete "${w.title}"? Anything you've logged in it goes too.`)) return;
        const { error: delError } = await sb.from('workouts').delete().eq('id', w.id);
        if (delError) return toast(delError.message, true);
        remember(draftKey, null);
        toast('Workout deleted');
        leave();
      } }, 'Delete this workout')) : null,
    effortCard,
    comment ? h('section', { class: 'card' }, field(`Comments for ${TRAINER_NAME} (optional)`, comment)) : null,
    h('div', { class: 'row-end actions workout-finish' }, saveBtn, finishBtn),
    timer.el));
}

// ---------------------------------------------------------------------------
// Client: "how were you feeling?" check-in after a workout
// ---------------------------------------------------------------------------

// Keys are stored in the database; labels can be reworded freely.
const FACTORS = [
  ['period', 'On my period'],
  ['night_shift', 'Night shift'],
  ['poor_sleep', 'Poor sleep'],
  ['tired', 'Tired'],
  ['stressed', 'Stressed'],
  ['unwell', 'Feeling unwell'],
  ['sore', 'Still sore'],
  ['niggle', 'Pain or niggle'],
  ['under_fuelled', 'Not eaten enough'],
  ['short_on_time', 'Short on time'],
  ['felt_great', 'Felt great'],
];
const factorLabel = (key) => FACTORS.find(([k]) => k === key)?.[1] || key;

function openCheckinDialog(w, { clientId, existing, includeComment = false, onDone }) {
  const chosen = new Set(existing?.factors || []);
  const showPeriod = (state.isTrainer ? state.clients.find((k) => k.id === clientId) : state.me)?.show_period !== false;
  const chips = FACTORS.filter(([key]) => key !== 'period' || showPeriod || chosen.has(key)).map(([key, label]) => {
    const chip = h('button', {
      type: 'button',
      class: 'chip-toggle',
      'aria-pressed': String(chosen.has(key)),
      onclick: () => {
        if (chosen.has(key)) chosen.delete(key); else chosen.add(key);
        chip.setAttribute('aria-pressed', String(chosen.has(key)));
      },
    }, label);
    return chip;
  });
  const note = h('input', { maxlength: '1000', value: existing?.factors_note || '', placeholder: 'e.g. Third night shift in a row' });
  const comment = includeComment
    ? h('textarea', { rows: '3', maxlength: '4000', value: existing?.comment || '', placeholder: 'How did it go? What felt good, what felt hard, any pain…' })
    : null;

  const dlg = openDialog({
    title: 'How were you feeling?',
    cancelLabel: 'Skip',
    submitLabel: 'Save',
    fields: [
      h('p', { class: 'muted small' }, `Anything that might have affected today's session? Totally optional. It just helps ${TRAINER_NAME} plan your training. Only ${TRAINER_NAME} sees this.`),
      h('div', { class: 'chips', role: 'group', 'aria-label': 'Things that affected this session' }, chips),
      field('Anything else? (optional)', note),
      comment ? field(`Comments for ${TRAINER_NAME} (optional)`, comment) : null,
    ],
    onSubmit: async () => {
      const row = { workout_id: w.id, client_id: clientId, factors: [...chosen], factors_note: note.value.trim() };
      if (comment) row.comment = comment.value.trim();
      const { error } = await sb.from('workout_feedback').upsert(row);
      if (error) return error.message;
      toast(`Thanks! ${TRAINER_NAME} will see this.`);
    },
  });
  // Runs whether they saved or skipped.
  dlg.addEventListener('close', () => onDone?.());
}

// who = client's first name when the trainer is looking, null for the client.
function feedbackBox(fb, who) {
  const factors = fb.factors || [];
  if (!factors.length && !fb.factors_note && !fb.comment && !fb.effort) return null;
  return h('div', { class: 'feedback' },
    h('p', { class: 'eyebrow' }, who ? `${who}'s notes` : 'Your notes'),
    fb.effort ? h('p', { class: 'feedback-effort' }, h('b', {}, `Effort ${fb.effort}/10`), ' for the whole workout') : null,
    factors.length ? h('div', { class: 'chips' }, factors.map((k) => h('span', { class: 'chip' }, factorLabel(k)))) : null,
    fb.factors_note ? h('p', { class: 'small' }, fb.factors_note) : null,
    fb.comment ? h('p', { class: 'feedback-comment' }, fb.comment) : null);
}

// ---------------------------------------------------------------------------
// Shared: lifts (rep maxes)
// ---------------------------------------------------------------------------

async function renderLifts(body, c, { asTrainer }) {
  body.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  const { data, error } = await sb.from('client_maxes').select('*').eq('client_id', c.id)
    .order('tested_on', { ascending: false }).order('created_at', { ascending: false });
  if (!body.isConnected) return;
  if (error) { body.replaceChildren(h('p', { class: 'error' }, error.message)); return; }
  const refresh = () => renderLifts(body, c, { asTrainer });
  const first = firstName(c.full_name);

  const byExercise = new Map();
  for (const m of data) {
    if (!byExercise.has(m.exercise_id)) byExercise.set(m.exercise_id, []);
    byExercise.get(m.exercise_id).push(m);
  }
  const nameOf = (id) => state.library.find((x) => x.id === id)?.name || 'Exercise';
  const cards = [...byExercise.entries()]
    .sort(([a], [b]) => nameOf(a).localeCompare(nameOf(b)))
    .map(([exerciseId, rows]) => {
      const latest = latestMaxes(rows, exerciseId);
      const chips = [...latest.values()].sort((a, b) => a.reps - b.reps)
        .map((m) => h('span', { class: 'chip' }, `${m.reps}RM ${kg(m.weight_kg)}`));
      if (!latest.has(1)) chips.unshift(h('span', { class: 'chip estimate' }, `Est. 1RM ${kg(Math.round(bestE1rm(latest) * 10) / 10)}`));
      return h('article', { class: 'card' },
        h('h4', {}, nameOf(exerciseId)),
        h('div', { class: 'chips' }, chips),
        h('details', { class: 'howto' },
          h('summary', {}, `History (${rows.length})`),
          rows.map((m) => h('div', { class: 'history-row' },
            h('span', {}, `${formatDate(m.tested_on)} · ${m.reps}RM ${kg(m.weight_kg)}`),
            h('span', { class: 'muted small' }, asTrainer ? { trainer: 'Set by you', client: `Added by ${first}`, logged: 'From a workout' }[m.source] : SOURCE_LABEL[m.source]),
            asTrainer || m.source !== 'trainer' ? h('button', {
              class: 'btn ghost small danger-text',
              onclick: async () => {
                if (!confirm(`Remove this ${m.reps}RM (${kg(m.weight_kg)})?`)) return;
                const { error: delError } = await sb.from('client_maxes').delete().eq('id', m.id);
                if (delError) return toast(delError.message, true);
                refresh();
              },
            }, 'Remove') : null))));
    });

  fill(body,
    h('div', { class: 'row-between' },
      h('h3', {}, 'Rep maxes'),
      h('button', { class: 'btn primary', onclick: () => openMaxDialog(c, { asTrainer, onSaved: refresh }) }, '+ Add a max')),
    h('p', { class: 'muted small' }, asTrainer
      ? `Record ${first}'s 1RM, 3RM, 5RM and so on. Workouts prescribed as a % of a max show ${first} the weight to use. New bests ${first} logs are added automatically.`
      : `Your best lifts. When ${TRAINER_NAME} sets a weight as a % of one of these, the app works out the weight for you. New bests you log are added automatically.`),
    cards.length ? h('div', { class: 'stack' }, cards) : h('p', { class: 'muted' }, 'No maxes recorded yet.'));
}

function openMaxDialog(c, { asTrainer, onSaved }) {
  const exercise = h('input', { required: true, list: 'library-names', autocomplete: 'off', placeholder: 'e.g. Back squat' });
  const reps = h('select', {}, RM_CHOICES.map((n) => h('option', { value: String(n) }, n === 1 ? '1RM (one rep max)' : `${n}RM (${n} rep max)`)));
  const weight = h('input', { type: 'number', inputmode: 'decimal', min: '0.5', step: '0.5', required: true, placeholder: 'e.g. 80' });
  const date = h('input', { type: 'date', value: today(), required: true });
  openDialog({
    title: 'Add a max',
    submitLabel: 'Save',
    fields: [libraryDatalist(), field('Exercise', exercise), field('Rep max', reps), field('Weight (kg)', weight), field('Date', date)],
    onSubmit: async () => {
      let lib = findLib({ name: exercise.value });
      if (!lib) {
        if (!asTrainer) return `Choose an exercise from the list. Ask ${TRAINER_NAME} to add it if it isn't there.`;
        const { error: libError } = await sb.from('exercises').insert({ name: exercise.value.trim() });
        if (libError && libError.code !== '23505') return libError.message;
        await loadLibrary();
        lib = findLib({ name: exercise.value });
        if (!lib) return 'Could not add that exercise to the library.';
      }
      const value = Number(weight.value);
      if (!(value > 0 && value < 1000)) return 'Enter the weight in kg.';
      const { error } = await sb.from('client_maxes').insert({
        client_id: c.id, exercise_id: lib.id, reps: Number(reps.value), weight_kg: value, tested_on: date.value,
        source: asTrainer ? 'trainer' : 'client',
      });
      if (error) return error.message;
      toast(`${lib.name} ${reps.value}RM saved.`);
      onSaved();
    },
  });
}

// ---------------------------------------------------------------------------
// Sessions and calendar
// ---------------------------------------------------------------------------

// Trainer: every session. Client: their own (the database filters them).
async function loadSessions(clientId) {
  let query = sb.from('sessions').select('*').order('starts_at');
  if (clientId) query = query.eq('client_id', clientId);
  const { data, error } = await query;
  if (error) {
    if (!isMissingTable(error)) toast(error.message, true);
    state.sessions = null;
    return;
  }
  state.sessions = data;
}

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const timeText = (d) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
// e.g. "Tue 3 Dec, 6:00 pm" in the viewer's own time zone.
function sessionLabel(x) {
  const d = new Date(x.starts_at);
  return `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}, ${timeText(d)}`;
}
function upcomingLabel(sessions) {
  const n = sessions.filter((x) => x.status === 'booked' && new Date(x.starts_at) > new Date()).length;
  return n ? `${n} upcoming session${n === 1 ? '' : 's'}` : 'No upcoming sessions';
}
const hoursUntil = (x) => (new Date(x.starts_at) - new Date()) / 3600000;

// A month grid (Monday first) with a dot for each session on a day.
function calendarGrid(sessions, onChange, birthdays = () => []) {
  const now = new Date();
  if (!state.cal.month) state.cal.month = new Date(now.getFullYear(), now.getMonth(), 1);
  if (!state.cal.day) state.cal.day = dayKey(now);
  const month = state.cal.month;
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  if (days[35].getMonth() !== month.getMonth()) days.length = 35;
  const byDay = new Map();
  for (const x of sessions) {
    const k = dayKey(new Date(x.starts_at));
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(x);
  }
  const shift = (n) => { state.cal.month = new Date(month.getFullYear(), month.getMonth() + n, 1); onChange(); };
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'short' }));
  return h('div', { class: 'calendar' },
    h('div', { class: 'cal-head' },
      h('button', { type: 'button', class: 'btn icon', 'aria-label': 'Previous month', onclick: () => shift(-1) }, '‹'),
      h('h4', {}, month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })),
      h('button', { type: 'button', class: 'btn icon', 'aria-label': 'Next month', onclick: () => shift(1) }, '›')),
    h('div', { class: 'cal-grid', role: 'grid' },
      weekdays.map((w) => h('span', { class: 'cal-weekday', 'aria-hidden': 'true' }, w)),
      days.map((d) => {
        const k = dayKey(d);
        const list = byDay.get(k) || [];
        const booked = list.filter((x) => x.status === 'booked').length;
        const bdays = birthdays(k);
        return h('button', {
          type: 'button',
          class: 'cal-day' + (d.getMonth() !== month.getMonth() ? ' other-month' : '') + (k === dayKey(now) ? ' today' : '') + (k === state.cal.day ? ' selected' : '') + (bdays.length ? ' has-birthday' : ''),
          'aria-pressed': String(k === state.cal.day),
          'aria-label': `${d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}${list.length ? `, ${booked} session${booked === 1 ? '' : 's'}${list.length > booked ? `, ${list.length - booked} cancelled` : ''}` : ''}${bdays.length ? `, birthday: ${bdays.map((c) => c.full_name).join(', ')}` : ''}`,
          onclick: () => { state.cal.day = k; onChange(); },
        },
          h('span', { class: 'cal-num' }, String(d.getDate())),
          bdays.length ? h('span', { class: 'cal-bday', 'aria-hidden': 'true' }, '✦') : null,
          list.length ? h('span', { class: 'cal-dots', 'aria-hidden': 'true' },
            list.slice(0, 3).map((x) => h('span', { class: 'cal-dot' + (x.status === 'cancelled' ? ' cancelled' : '') }))) : null);
      })));
}

// One session. who = client name (trainer view) or null (client view).
function sessionCard(x, { who = null, actions = [] } = {}) {
  const start = new Date(x.starts_at);
  const end = new Date(start.getTime() + x.duration_min * 60000);
  const cancelled = x.status === 'cancelled';
  const byWhom = x.cancelled_by === 'trainer' ? (who ? 'you' : TRAINER_NAME) : (who ? firstName(who) : 'you');
  return h('article', { class: 'card session' + (cancelled ? ' cancelled' : '') },
    h('div', { class: 'row-between top' },
      h('div', {},
        h('p', { class: 'eyebrow' }, start.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })),
        h('h4', {}, `${timeText(start)} – ${timeText(end)}`),
        h('p', { class: 'muted small' }, [who, x.location, `${x.duration_min} min`].filter(Boolean).join(' · ')),
        cancelled ? h('span', { class: 'badge' }, `Cancelled by ${byWhom}`) : null),
      actions.length ? h('div', { class: 'actions' },
        actions.map(([label, fn, cls = '']) => h('button', { class: `btn ${cls || 'ghost small'}`, onclick: fn }, label))) : null),
    x.notes ? h('p', { class: 'notice-body' }, x.notes) : null,
    cancelled && x.cancel_reason ? h('p', { class: 'muted small' }, `Reason: ${x.cancel_reason}`) : null);
}

function openCancelDialog(x, { asTrainer, onDone }) {
  const reason = h('textarea', { rows: '3', maxlength: '500', placeholder: asTrainer ? 'Optional: the client sees this in chat' : `Optional: let ${TRAINER_NAME} know why` });
  const late = !asTrainer && hoursUntil(x) < LATE_CANCEL_HOURS;
  openDialog({
    title: 'Cancel this session?',
    submitLabel: 'Cancel session',
    cancelLabel: 'Keep it',
    danger: true,
    fields: [
      h('p', {}, h('strong', {}, sessionLabel(x)), x.location ? ` · ${x.location}` : ''),
      late ? h('p', { class: 'callout warning' }, `This is less than ${LATE_CANCEL_HOURS} hours' notice. ${TRAINER_NAME}'s cancellation policy may still apply.`) : null,
      field('Reason (optional)', reason),
      h('p', { class: 'muted small' }, asTrainer ? 'A message about the cancellation is posted in your chat with the client.' : `${TRAINER_NAME} is notified straight away with a message in your chat.`),
    ],
    onSubmit: async () => {
      const { error } = await sb.rpc('cancel_session', { p_session_id: x.id, p_reason: reason.value.trim(), p_label: sessionLabel(x) });
      if (error) return error.message;
      toast(asTrainer ? 'Session cancelled. The client has been sent a message.' : `Session cancelled. ${TRAINER_NAME} has been notified.`);
      onDone();
    },
  });
}

const DURATIONS = [30, 45, 60, 75, 90, 120];

// Book (x = null) or edit a session. client = fixed client, or null to choose one.
function openSessionDialog(x, { client = null, onSaved }) {
  const start = x ? new Date(x.starts_at) : null;
  const who = client ? null : h('select', { required: true },
    h('option', { value: '' }, 'Choose a client'),
    state.clients.map((c) => h('option', { value: c.id, selected: x?.client_id === c.id || null }, c.full_name)));
  const date = h('input', { type: 'date', required: true, value: start ? dayKey(start) : state.cal.day || today() });
  const time = h('input', { type: 'time', required: true, step: '60', value: start ? `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}` : '' });
  const duration = h('select', {}, DURATIONS.map((m) => h('option', { value: String(m), selected: (x?.duration_min ?? 60) === m || null }, `${m} minutes`)));
  const location = h('input', { maxlength: '200', value: x?.location || '', placeholder: 'e.g. Studio, Park, Online' });
  const notes = h('textarea', { rows: '2', maxlength: '2000', value: x?.notes || '', placeholder: 'Optional: what to bring, focus of the session…' });
  const repeat = x ? null : h('select', {}, [1, 2, 4, 6, 8, 12].map((n) => h('option', { value: String(n) }, n === 1 ? 'Just this once' : `Every week for ${n} weeks`)));
  openDialog({
    title: x ? 'Edit session' : client ? `Book a session for ${client.full_name}` : 'Book a session',
    submitLabel: x ? 'Save' : 'Book',
    fields: [
      who ? field('Client', who) : null,
      h('div', { class: 'two-col' }, field('Date', date), field('Start time', time)),
      field('Length', duration),
      field('Location', location),
      field('Notes', notes),
      repeat ? field('Repeat', repeat) : null,
    ],
    onSubmit: async () => {
      const clientId = client?.id || who.value;
      if (!clientId) return 'Choose a client.';
      const first = new Date(`${date.value}T${time.value}`);
      if (Number.isNaN(first.getTime())) return 'Check the date and time.';
      const base = { client_id: clientId, duration_min: Number(duration.value), location: location.value.trim(), notes: notes.value.trim() };
      if (x) {
        const { error } = await sb.from('sessions').update({ ...base, starts_at: first.toISOString() }).eq('id', x.id);
        if (error) return error.message;
        toast('Session updated');
      } else {
        const weeks = Number(repeat.value);
        const rows = Array.from({ length: weeks }, (_, i) => {
          const d = new Date(first);
          d.setDate(d.getDate() + 7 * i); // keeps the same local time across clock changes
          return { ...base, starts_at: d.toISOString() };
        });
        const { error } = await sb.from('sessions').insert(rows);
        if (error) return error.message;
        toast(weeks === 1 ? 'Session booked' : `${weeks} weekly sessions booked`);
      }
      state.cal.day = date.value;
      state.cal.month = new Date(first.getFullYear(), first.getMonth(), 1);
      onSaved();
    },
  });
}

// Client view (asTrainer false), one client (trainer), or everyone (client null).
async function renderSessions(body, { client, asTrainer }) {
  const refresh = async () => {
    await loadSessions(asTrainer ? undefined : client.id);
    if (asTrainer) renderClientList();
    if (body.isConnected) renderSessions(body, { client, asTrainer });
  };
  const all = state.sessions || [];
  const mine = client ? all.filter((x) => x.client_id === client.id) : all;
  const nameOf = (x) => (asTrainer && !client ? state.clients.find((c) => c.id === x.client_id)?.full_name || 'Client' : null);
  const now = new Date();
  const actionsFor = (x) => {
    if (x.status !== 'booked') return asTrainer ? [['Delete', () => deleteSession(x, refresh), 'ghost small danger-text']] : [];
    if (!asTrainer) return new Date(x.starts_at) > now ? [['Cancel session', () => openCancelDialog(x, { asTrainer: false, onDone: refresh }), 'small danger']] : [];
    return [
      ['Edit', () => openSessionDialog(x, { client, onSaved: refresh })],
      ['Cancel', () => openCancelDialog(x, { asTrainer: true, onDone: refresh })],
      ['Delete', () => deleteSession(x, refresh), 'ghost small danger-text'],
    ];
  };
  const card = (x) => sessionCard(x, { who: asTrainer ? (nameOf(x) || client?.full_name) : null, actions: actionsFor(x) });

  const upcoming = mine.filter((x) => x.status === 'booked' && new Date(x.starts_at) > now).slice(0, client ? 5 : 10);
  const onDay = mine.filter((x) => dayKey(new Date(x.starts_at)) === (state.cal.day || dayKey(now)));
  const rerender = () => renderSessions(body, { client, asTrainer });
  const selectedLabel = new Date(`${state.cal.day || dayKey(now)}T12:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  // The trainer's main calendar also shows every client's birthday.
  const showBirthdays = asTrainer && !client && state.healthByClient;
  const bdayFn = showBirthdays ? birthdaysOn : () => [];
  const bdayLine = (c, k) => h('li', {}, h('b', {}, `${firstName(c.full_name)}’s birthday`), ` · turns ${turnsOn(state.healthByClient.get(c.id).birthday, k)}`);
  const dayBdays = bdayFn(state.cal.day || dayKey(now));
  const month = state.cal.month || new Date(now.getFullYear(), now.getMonth(), 1);
  const monthDays = Array.from({ length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() }, (_, i) => dayKey(new Date(month.getFullYear(), month.getMonth(), i + 1)));
  const monthBdays = showBirthdays ? monthDays.flatMap((k) => bdayFn(k).map((c) => ({ c, k }))) : [];

  fill(body,
    h('div', { class: 'row-between' },
      h('h3', {}, 'Upcoming'),
      asTrainer ? h('button', { class: 'btn primary', onclick: () => openSessionDialog(null, { client, onSaved: refresh }) }, '+ Book session') : null),
    upcoming.length
      ? h('div', { class: 'stack' }, upcoming.map(card))
      : h('p', { class: 'muted' }, asTrainer ? 'No upcoming sessions booked.' : `No upcoming sessions. ${TRAINER_NAME} will book them here.`),
    h('h3', {}, 'Calendar'),
    h('div', { class: 'cal-wrap' },
      calendarGrid(mine, rerender, bdayFn),
      h('div', { class: 'cal-day-list' },
        h('p', { class: 'eyebrow' }, selectedLabel),
        dayBdays.length ? h('ul', { class: 'bday-list today-bdays' }, dayBdays.map((c) => bdayLine(c, state.cal.day || dayKey(now)))) : null,
        onDay.length ? h('div', { class: 'stack' }, onDay.map(card)) : h('p', { class: 'muted small' }, 'Nothing booked on this day.'))),
    showBirthdays ? h('section', { class: 'month-bdays' },
      h('h3', {}, `Birthdays in ${month.toLocaleDateString(undefined, { month: 'long' })}`),
      monthBdays.length
        ? h('ul', { class: 'bday-list' }, monthBdays.map(({ c, k }) => h('li', {},
            h('span', { class: 'bday-date' }, dateOf(k).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })),
            h('b', {}, c.full_name),
            ` turns ${turnsOn(state.healthByClient.get(c.id).birthday, k)}`)))
        : h('p', { class: 'muted small' }, 'No client birthdays this month.')) : null);
}

async function deleteSession(x, onDone) {
  if (!confirm(`Delete the session on ${sessionLabel(x)}? This removes it completely (the client is not sent a message). To let them know, use Cancel instead.`)) return;
  const { error } = await sb.from('sessions').delete().eq('id', x.id);
  if (error) return toast(error.message, true);
  toast('Session deleted');
  onDone();
}

function renderCalendarPanel() {
  const body = h('div', { class: 'tab-body' });
  fill(ui.panel,
    h('div', { class: 'panel-head' },
      h('button', { class: 'btn ghost small back', onclick: () => { state.view = 'client'; renderClientList(); renderPanel(); } }, '← Clients'),
      h('div', { class: 'panel-title' },
        h('h2', {}, 'Calendar'),
        h('p', { class: 'muted small' }, 'Sessions, birthdays (✦) and the workouts your clients did or have planned. Tap a day to see everything on it.'))),
    body);
  state.cal.workoutsKey = null; // fetch this month's workouts fresh each visit
  renderMonthCalendar(body);
}

// Trainer: a whole month at a time. Each day shows its sessions ("5:00 Lily"),
// birthdays and how many workouts were done; tapping a day lists everything
// on it beside the month (below it on a phone).
async function renderMonthCalendar(body, { scrollToDay = false } = {}) {
  const now = new Date();
  if (!state.cal.month) state.cal.month = new Date(now.getFullYear(), now.getMonth(), 1);
  if (!state.cal.day) state.cal.day = dayKey(now);
  const month = state.cal.month;
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  if (days[35].getMonth() !== month.getMonth()) days.length = 35;
  const from = dayKey(days[0]);
  const to = dayKey(days[days.length - 1]);

  // Workouts on the days shown (cached per month so tapping a day is instant).
  if (state.cal.workoutsKey !== from) {
    if (!body.childElementCount) body.append(h('p', { class: 'muted' }, 'Loading…'));
    const { data, error } = await sb.from('workouts').select('*')
      .gte('workout_date', from).lte('workout_date', to)
      .eq('is_draft', false).neq('added_by', 'import');
    if (error) toast(error.message, true);
    state.cal.workouts = data || [];
    state.cal.workoutsKey = from;
  }
  if (!body.isConnected) return;

  const clientOf = (id) => state.clients.find((c) => c.id === id);
  const nameOf = (id) => clientOf(id)?.full_name || 'Client';
  const sessionsOn = new Map();
  for (const x of state.sessions || []) {
    const k = dayKey(new Date(x.starts_at));
    if (!sessionsOn.has(k)) sessionsOn.set(k, []);
    sessionsOn.get(k).push(x);
  }
  const workoutsOn = new Map();
  for (const w of state.cal.workouts) {
    if (!workoutsOn.has(w.workout_date)) workoutsOn.set(w.workout_date, []);
    workoutsOn.get(w.workout_date).push(w);
  }
  const bdayFn = state.healthByClient ? birthdaysOn : () => [];
  const todayK = dayKey(now);
  const refresh = async () => { await loadSessions(); renderClientList(); if (body.isConnected) renderMonthCalendar(body); };
  const rerender = (opts) => renderMonthCalendar(body, opts);
  const shift = (n) => { state.cal.month = new Date(month.getFullYear(), month.getMonth() + n, 1); rerender(); };
  const goToday = () => { state.cal.month = new Date(now.getFullYear(), now.getMonth(), 1); state.cal.day = todayK; rerender(); };
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'short' }));
  const shortTime = (d) => timeText(d).replace(/\s?(am|pm)$/i, '');

  const cell = (d) => {
    const k = dayKey(d);
    const sess = sessionsOn.get(k) || [];
    const done = (workoutsOn.get(k) || []).filter((w) => w.completed_at).length;
    const bdays = bdayFn(k);
    const lines = [
      ...bdays.map((c) => h('span', { class: 'mc-line bday' }, `✦ ${firstName(c.full_name)}`)),
      ...sess.map((x) => h('span', { class: 'mc-line session' + (x.status === 'cancelled' ? ' cancelled' : '') },
        `${shortTime(new Date(x.starts_at))} ${firstName(nameOf(x.client_id))}`)),
    ];
    const shown = lines.slice(0, 3);
    const booked = sess.filter((x) => x.status === 'booked').length;
    return h('button', {
      type: 'button',
      class: 'mc-day' + (d.getMonth() !== month.getMonth() ? ' other-month' : '') + (k === todayK ? ' today' : '') + (k === state.cal.day ? ' selected' : ''),
      'aria-pressed': String(k === state.cal.day),
      'aria-label': [d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }),
        booked ? `${booked} session${booked === 1 ? '' : 's'}` : null,
        done ? `${done} workout${done === 1 ? '' : 's'} done` : null,
        bdays.length ? `birthday: ${bdays.map((c) => c.full_name).join(', ')}` : null].filter(Boolean).join(', '),
      onclick: () => { state.cal.day = k; rerender({ scrollToDay: true }); },
    },
      h('span', { class: 'mc-num' }, String(d.getDate())),
      h('span', { class: 'mc-lines', 'aria-hidden': 'true' }, shown, lines.length > 3 ? h('span', { class: 'mc-more' }, `+${lines.length - 3} more`) : null),
      // Phones: dots instead of names.
      (sess.length || bdays.length) ? h('span', { class: 'mc-dots', 'aria-hidden': 'true' },
        bdays.length ? h('span', { class: 'mc-bday' }, '✦') : null,
        sess.slice(0, 3).map((x) => h('span', { class: 'cal-dot' + (x.status === 'cancelled' ? ' cancelled' : '') }))) : null,
      done ? h('span', { class: 'mc-done', 'aria-hidden': 'true' }, `✓ ${done}`) : null);
  };

  // The selected day.
  const k = state.cal.day;
  const daySess = (sessionsOn.get(k) || []).slice().sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const dayWorkouts = (workoutsOn.get(k) || []).slice().sort((a, b) => nameOf(a.client_id).localeCompare(nameOf(b.client_id)));
  const didIt = dayWorkouts.filter((w) => w.completed_at).sort((a, b) => a.completed_at.localeCompare(b.completed_at));
  const notDone = dayWorkouts.filter((w) => !w.completed_at);
  const dayBdays = bdayFn(k);
  const actionsFor = (x) => x.status !== 'booked'
    ? [['Delete', () => deleteSession(x, refresh), 'ghost small danger-text']]
    : [['Edit', () => openSessionDialog(x, { onSaved: refresh })],
       ['Cancel', () => openCancelDialog(x, { asTrainer: true, onDone: refresh })],
       ['Delete', () => deleteSession(x, refresh), 'ghost small danger-text']];
  const goToClient = (c, workoutId = null) => { flushPendingSaves(); state.view = 'client'; state.selectedId = c.id; state.tab = 'workouts'; state.focusWorkout = workoutId; renderClientList(); renderPanel(); };
  const workoutRow = (w) => {
    const c = clientOf(w.client_id);
    const n = Array.isArray(w.exercises) ? w.exercises.filter((e) => e.group !== 'W').length : 0;
    const detail = w.completed_at
      ? `✓ Done ${timeText(new Date(w.completed_at))}`
      : k < todayK ? 'Not done' : 'Planned';
    return h('li', {},
      h('button', {
        type: 'button',
        class: 'mc-workout' + (w.completed_at ? ' done' : k < todayK ? ' missed' : ''),
        onclick: () => (!c ? null : w.completed_at ? openWorkoutViewer(w, c, { onOpenClient: () => goToClient(c, w.id) }) : goToClient(c, w.id)),
      },
        h('b', {}, c ? c.full_name : 'Client'),
        h('span', {}, [w.title, n ? `${n} exercise${n === 1 ? '' : 's'}` : null, detail].filter(Boolean).join(' · '))));
  };
  const dayLabel = dateOf(k).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const dayPanel = h('section', { class: 'mc-panel', 'aria-label': dayLabel },
    h('div', { class: 'row-between' },
      h('h3', {}, dayLabel),
      h('button', { class: 'btn small', onclick: () => openSessionDialog(null, { onSaved: refresh }) }, '+ Book')),
    dayBdays.length ? h('ul', { class: 'bday-list today-bdays' }, dayBdays.map((c) => h('li', {}, h('b', {}, `${firstName(c.full_name)}’s birthday`), ` · turns ${turnsOn(state.healthByClient.get(c.id).birthday, k)}`))) : null,
    h('p', { class: 'eyebrow' }, 'Sessions'),
    daySess.length
      ? h('div', { class: 'stack' }, daySess.map((x) => sessionCard(x, { who: nameOf(x.client_id), actions: actionsFor(x) })))
      : h('p', { class: 'muted small' }, 'No sessions.'),
    h('p', { class: 'eyebrow' }, k > todayK ? 'Workouts planned' : 'Workouts done'),
    (k > todayK ? notDone : didIt).length
      ? h('ul', { class: 'mc-workouts' }, (k > todayK ? notDone : didIt).map(workoutRow))
      : h('p', { class: 'muted small' }, k > todayK ? 'No workouts planned yet.' : 'Nobody logged a workout.'),
    k <= todayK && notDone.length ? [
      h('p', { class: 'eyebrow' }, k === todayK ? 'Still to do today' : 'Planned but not done'),
      h('ul', { class: 'mc-workouts' }, notDone.map(workoutRow)),
    ] : null);

  const monthDays = Array.from({ length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() }, (_, i) => dayKey(new Date(month.getFullYear(), month.getMonth(), i + 1)));
  const monthBdays = state.healthByClient ? monthDays.flatMap((d) => bdayFn(d).map((c) => ({ c, d }))) : [];
  fill(body,
    h('div', { class: 'mc-wrap' },
      h('div', { class: 'month-cal' },
        h('div', { class: 'mc-head' },
          h('div', { class: 'mc-nav' },
            h('button', { type: 'button', class: 'btn icon', 'aria-label': 'Previous month', onclick: () => shift(-1) }, '‹'),
            h('h3', {}, month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })),
            h('button', { type: 'button', class: 'btn icon', 'aria-label': 'Next month', onclick: () => shift(1) }, '›')),
          h('div', { class: 'actions' },
            h('button', { type: 'button', class: 'btn ghost small', onclick: goToday }, 'Today'),
            h('button', { class: 'btn primary small', onclick: () => openSessionDialog(null, { onSaved: refresh }) }, '+ Book session'))),
        h('div', { class: 'mc-grid', role: 'grid' },
          weekdays.map((w) => h('span', { class: 'cal-weekday', 'aria-hidden': 'true' }, w)),
          days.map(cell)),
        h('p', { class: 'muted small mc-key' }, '✦ birthday · ✓ workouts done · struck through = cancelled')),
      dayPanel),
    h('section', { class: 'month-bdays' },
      h('h3', {}, `Birthdays in ${month.toLocaleDateString(undefined, { month: 'long' })}`),
      monthBdays.length
        ? h('ul', { class: 'bday-list' }, monthBdays.map(({ c, d }) => h('li', {},
            h('span', { class: 'bday-date' }, dateOf(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })),
            h('b', {}, c.full_name),
            ` turns ${turnsOn(state.healthByClient.get(c.id).birthday, d)}`)))
        : h('p', { class: 'muted small' }, state.healthByClient ? 'No client birthdays this month.' : '')));
  // When the day's list sits under the month (phones, narrow windows), bring it into view.
  const grid = body.querySelector('.month-cal');
  if (scrollToDay && grid && dayPanel.getBoundingClientRect().top >= grid.getBoundingClientRect().bottom) dayPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------------------------------------------------------------------------
// Programs: a block of the same workouts each week (only loads change)
// ---------------------------------------------------------------------------

const WEEKDAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [7, 'Sun']];
const isoDow = (key) => ((dateOf(key).getDay() + 6) % 7) + 1;
const letter = (i) => String.fromCharCode(65 + i); // A, B, C…
const monthYear = (key) => dateOf(key).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
// "6 May – 25 Aug 2026" (the year only once when both dates share it).
const rangeText = (a, b) => {
  const sameYear = a.slice(0, 4) === b.slice(0, 4);
  return `${dateOf(a).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' })} – ${monthYear(b)}`;
};
const daysText = (days) => (days || []).map((d) => WEEKDAYS[d - 1]?.[1]).filter(Boolean).join(', ');

// null when the database doesn't have programs yet (the features stay hidden).
async function loadPrograms(clientId) {
  const { data, error } = await sb.from('programs').select('*').eq('client_id', clientId).order('created_at', { ascending: false });
  if (error) {
    if (!isMissingTable(error)) toast(error.message, true);
    return null;
  }
  return data;
}

// The dates schedule_program() will use: the picked weekdays from the start
// date onwards, in order, until every workout has a day.
function previewSchedule(days, start, count) {
  const out = [];
  let k = start;
  for (let guard = 0; out.length < count && guard < 400; guard++) {
    if (days.includes(isoDow(k))) out.push(k);
    k = addDays(k, 1);
  }
  return out;
}

// Seven day toggles; exactly `need` of them can be on.
function dayPicker(need, initial = []) {
  const chosen = new Set(initial);
  const listeners = [];
  const count = h('p', { class: 'muted small', 'aria-live': 'polite' });
  const update = () => {
    count.textContent = chosen.size === need ? `${need} of ${need} picked.` : `${chosen.size} of ${need} picked. Pick ${need - chosen.size} more.`;
    listeners.forEach((f) => f());
  };
  const buttons = WEEKDAYS.map(([n, label]) => {
    const b = h('button', {
      type: 'button',
      class: 'chip-toggle day-chip',
      'aria-pressed': String(chosen.has(n)),
      onclick: () => {
        if (chosen.has(n)) chosen.delete(n);
        else if (chosen.size < need) chosen.add(n);
        else return toast(`That's ${need} days already. Untick one to swap it.`);
        b.setAttribute('aria-pressed', String(chosen.has(n)));
        update();
      },
    }, label);
    return b;
  });
  update();
  return {
    el: h('div', {}, h('div', { class: 'chips day-chips', role: 'group', 'aria-label': 'Training days' }, buttons), count),
    days: () => [...chosen].sort((a, b) => a - b),
    onChange: (f) => listeners.push(f),
  };
}

// Day picker + start date + a sentence previewing the plan.
function schedulePicker(pr) {
  const n = pr.days_per_week;
  const total = pr.weeks * n;
  const picker = dayPicker(n, pr.training_days || []);
  const start = h('input', { type: 'date', value: today(), min: today(), required: true });
  const preview = h('p', { class: 'program-preview', 'aria-live': 'polite' });
  const ready = () => picker.days().length === n && !!start.value;
  const refresh = () => {
    if (!ready()) { preview.textContent = `Pick ${n} day${n === 1 ? '' : 's'} to see the plan.`; return; }
    const dates = previewSchedule(picker.days(), start.value, total);
    const first = pr.templates?.[0]?.title || 'Workout A';
    preview.textContent = `First workout: ${first} on ${shortDay(dates[0])}. Last of ${total}: ${shortDay(dates.at(-1))}.`;
  };
  picker.onChange(refresh);
  start.addEventListener('input', refresh);
  refresh();
  return {
    el: h('div', { class: 'schedule-picker' }, picker.el, field('Start on', start), preview),
    ready,
    onChange: (f) => { picker.onChange(f); start.addEventListener('input', f); },
    schedule: () => sb.rpc('schedule_program', { p_program_id: pr.id, p_days: picker.days(), p_start: start.value }),
  };
}

const templatesDone = (pr) => (pr.templates || []).length === pr.days_per_week && pr.templates.every((t) => t && t.title);

// Trainer: one program, with its workout slots and actions.
function programCard(c, pr, refresh) {
  const n = pr.days_per_week;
  const who = firstName(c.full_name);
  const ready = templatesDone(pr);
  const locked = (pr.status === 'scheduled' && !pr.ongoing) || pr.status === 'past';
  const status = {
    draft: `Draft · not visible to ${who}`,
    offered: pr.ongoing ? `Sent · waiting for ${who} to start it` : `Sent · waiting for ${who} to pick days`,
    past: `Finished · ${who} sees it under Past programs`,
    scheduled: pr.ongoing ? `Ongoing · started ${pr.start_date ? shortDay(pr.start_date) : ''}` : pr.flexible ? `Started ${pr.start_date ? shortDay(pr.start_date) : ''} · no set days` : `On the calendar · ${daysText(pr.training_days)} from ${pr.start_date ? shortDay(pr.start_date) : ''}`,
  }[pr.status];
  const editTemplate = (i) => {
    const t = pr.templates?.[i];
    openWorkoutEditor(c, t ? { title: t.title, notes: t.notes, exercises: t.exercises } : null, refresh, {
      template: {
        label: `${pr.title}: workout ${letter(i)}`,
        onSave: async (payload) => {
          const templates = Array.from({ length: n }, (_, k) => pr.templates?.[k] || null);
          templates[i] = payload;
          const { error } = await sb.from('programs').update({ templates }).eq('id', pr.id);
          if (error) return error.message;
          toast(`Workout ${letter(i)} saved.`);
          return null;
        },
      },
    });
  };
  const slots = h('ol', { class: 'program-slots' }, Array.from({ length: n }, (_, i) => {
    const t = pr.templates?.[i];
    return h('li', {},
      h('span', { class: 'slot-letter', 'aria-hidden': 'true' }, letter(i)),
      h('span', { class: 'slot-name' }, t?.title || h('span', { class: 'muted' }, 'Not written yet'),
        t ? h('span', { class: 'muted small' }, ` · ${t.exercises?.length || 0} exercise${t.exercises?.length === 1 ? '' : 's'}`) : null),
      t ? h('button', { class: 'btn ghost small', onclick: () => openWorkoutView(t, { label: `${pr.title} · workout ${letter(i)}`, onEdit: locked ? null : () => editTemplate(i) }) }, 'View') : null,
      locked ? null : h('button', { class: 'btn ghost small', onclick: () => editTemplate(i) }, t ? 'Edit' : 'Write'));
  }));
  const actions = [
    pr.status === 'past' ? null : ['Edit details', () => openProgramDialog(c, pr, refresh)],
    pr.status === 'draft' && ready && c.email ? [`Send to ${who}`, async () => {
      if (!confirm(pr.ongoing ? `Send "${pr.title}" to ${who}? They can start it straight away, no days to pick.` : `Send "${pr.title}" to ${who}? They'll be asked to pick their training days.`)) return;
      const { error } = await sb.from('programs').update({ status: 'offered' }).eq('id', pr.id);
      if (error) return toast(error.message, true);
      toast(`Sent. ${who} will see it on their Home page.`);
      refresh();
    }, 'primary small'] : null,
    (pr.status === 'draft' || pr.status === 'offered') && ready && !pr.ongoing ? ['Choose days for them', () => openScheduleDialog(c, pr, refresh)] : null,
    (pr.status === 'draft' || pr.status === 'offered') && ready && pr.ongoing ? ['Start it for them', async () => {
      if (!confirm(`Start "${pr.title}" for ${who} now? Any other ongoing program of theirs moves to Past programs.`)) return;
      const { error } = await sb.rpc('start_program_ongoing', { p_program_id: pr.id });
      if (error) return toast(error.message, true);
      toast(`${pr.title} is running. ${who} picks a workout each time they train.`);
      refresh();
    }] : null,
    pr.status === 'scheduled' && pr.ongoing ? ['End program', async () => {
      if (!confirm(`End "${pr.title}"? It moves to ${who}'s Past programs. Everything they've logged stays in their history.`)) return;
      const { error: wErr } = await sb.from('workouts').delete().eq('program_id', pr.id).is('completed_at', null);
      if (wErr) return toast(wErr.message, true);
      const { error } = await sb.from('programs').update({ status: 'past', ended_on: today() }).eq('id', pr.id);
      if (error) return toast(error.message, true);
      toast('Program ended');
      refresh();
    }] : null,
    ['Delete', async () => {
      if (!confirm(`Delete "${pr.title}"? Its upcoming workouts that haven't been done are deleted too. Finished ones stay in their history.`)) return;
      const { error: wErr } = await sb.from('workouts').delete().eq('program_id', pr.id).is('completed_at', null);
      if (wErr) return toast(wErr.message, true);
      const { error } = await sb.from('programs').delete().eq('id', pr.id);
      if (error) return toast(error.message, true);
      toast('Program deleted');
      refresh();
    }, 'ghost small danger-text'],
  ].filter(Boolean);
  return h('article', { class: 'card program' + (pr.status === 'draft' ? ' draft' : '') },
    h('p', { class: 'eyebrow' }, status),
    h('h4', {}, pr.title),
    h('p', { class: 'muted small' }, pr.status === 'past'
      ? [pr.start_date ? rangeText(pr.start_date, programEnd(pr)) : null, programWeeksText(pr), pr.ongoing ? 'ongoing' : `${n} workout${n === 1 ? '' : 's'} a week`].filter(Boolean).join(' · ')
      : pr.ongoing ? `Ongoing · ${n} workout${n === 1 ? '' : 's'} to pick from, as often as they like`
        : `${pr.weeks} week${pr.weeks === 1 ? '' : 's'} · ${n} workout${n === 1 ? '' : 's'} a week · the same workouts each week`),
    pr.notes ? h('p', { class: 'notice-body' }, pr.notes) : null,
    slots,
    pr.status === 'past' ? null
    : pr.status === 'scheduled' && pr.ongoing
      ? h('p', { class: 'muted small' }, `Edit a workout and the change shows the next time ${who} starts it.`)
    : pr.status === 'scheduled'
      ? h('p', { class: 'muted small' }, `To change weights for a particular week, edit that week's workouts below (they're labelled Week 1, Week 2…).`)
      : !ready ? h('p', { class: 'muted small' }, `Write all ${n} workouts, then send it to ${who}.`)
        : !c.email && pr.status === 'draft' ? h('p', { class: 'muted small' }, pr.ongoing ? `${who} has no account yet: add their email to send it, or start it for them.` : `${who} has no account yet: add their email to send it, or choose days for them.`) : null,
    h('div', { class: 'row-end actions' }, actions.map(([label, fn, cls]) => h('button', { class: `btn ${cls || 'ghost small'}`, onclick: fn }, label))));
}

function openProgramDialog(c, pr, refresh) {
  const scheduled = pr?.status === 'scheduled';
  const title = h('input', { required: true, maxlength: '120', value: pr?.title || '', placeholder: 'e.g. Strength block 1' });
  const notes = h('textarea', { rows: '3', maxlength: '2000', value: pr?.notes || '', placeholder: 'e.g. Build a strength base before your 10k: steady loads, perfect technique, 3 sessions a week.' });
  const weeks = h('select', { disabled: scheduled || null }, [h('option', { value: 'ongoing', selected: pr?.ongoing || null }, 'Ongoing (no end date)')].concat(Array.from({ length: 16 }, (_, i) => i + 1)
    .map((w) => h('option', { value: String(w), selected: (!pr?.ongoing && (pr?.weeks ?? 4) === w) || null }, `${w} week${w === 1 ? '' : 's'}`))));
  const perWeek = h('select', { disabled: scheduled || null }, [1, 2, 3, 4, 5, 6, 7]
    .map((d) => h('option', { value: String(d), selected: (pr?.days_per_week ?? 3) === d || null }, `${d} workout${d === 1 ? '' : 's'} a week`)));
  openDialog({
    title: pr ? 'Edit program' : `New program for ${c.full_name}`,
    submitLabel: pr ? 'Save' : 'Create',
    fields: [
      field('Name', title),
      field('Aim of the program / note for the client (optional)', notes, 'Shown in a box at the top of their Program tab.'),
      h('div', { class: 'two-col' }, field('Length', weeks), field('Workouts per week', perWeek, 'For ongoing: how many workouts they pick from.')),
      scheduled
        ? h('p', { class: 'muted small' }, 'This program has started, so its length can no longer change.')
        : h('p', { class: 'muted small' }, 'Next you write one workout for each training day. With set weeks, the client does the same workouts every week. Ongoing has no end: they pick any of the workouts each time they train, until you end it or give them a new program.'),
    ],
    onSubmit: async () => {
      const row = { title: title.value.trim(), notes: notes.value.trim() };
      if (!scheduled) {
        row.ongoing = weeks.value === 'ongoing';
        row.weeks = row.ongoing ? (pr?.weeks || 4) : Number(weeks.value);
        row.days_per_week = Number(perWeek.value);
        if (pr) row.templates = (pr.templates || []).slice(0, row.days_per_week);
      }
      const { error } = pr
        ? await sb.from('programs').update(row).eq('id', pr.id)
        : await sb.from('programs').insert({ ...row, client_id: c.id, status: 'draft', templates: [] });
      if (error) return error.message;
      toast(pr ? 'Program updated' : 'Program created. Now write its workouts.');
      refresh();
    },
  });
}

// Trainer: pick the days on the client's behalf.
function openScheduleDialog(c, pr, refresh) {
  const sp = schedulePicker(pr);
  openDialog({
    title: `Choose ${firstName(c.full_name)}'s training days`,
    submitLabel: 'Add to calendar',
    fields: [h('p', { class: 'muted small' }, `${pr.title}: pick ${pr.days_per_week} day${pr.days_per_week === 1 ? '' : 's'} a week.`), sp.el],
    onSubmit: async () => {
      if (!sp.ready()) return `Pick ${pr.days_per_week} days first.`;
      const { error } = await sp.schedule();
      if (error) return error.message;
      toast(`${pr.title} is on ${firstName(c.full_name)}'s calendar.`);
      refresh();
    },
  });
}

// Client: the overview of a program, and picking training days.
async function renderProgramPage() {
  const id = state.activeProgram;
  mountClient(header(), h('main', { class: 'client-main program-page' }, h('p', { class: 'muted' }, 'Loading…')));
  state.myPrograms = await loadPrograms(state.me.id);
  if (state.activeProgram !== id) return;
  const pr = state.myPrograms?.find((p) => p.id === id);
  const leave = () => { state.leavePage = null; state.activeProgram = null; renderClientApp(); };
  state.leavePage = leave;
  if (!pr) { toast('That program is no longer available.', true); return leave(); }
  const n = pr.days_per_week;
  const total = pr.weeks * n;
  // A program already on the calendar (current or past): show how it went.
  if (pr.status === 'scheduled') {
    const { data: ws } = await sb.from('workouts').select('*').neq('added_by', 'import').eq('client_id', state.me.id).eq('program_id', pr.id).eq('is_draft', false);
    if (state.activeProgram !== id) return;
    const list = ws || [];
    const { current } = sortPrograms(state.myPrograms, list);
    const isCurrent = current?.p.id === pr.id;
    mountClient(header(), h('main', { class: 'client-main program-page' },
      h('button', { class: 'btn ghost small back-link', onclick: leave }, '← Back'),
      h('p', { class: 'eyebrow' }, isCurrent ? 'Your program' : 'Past program'),
      h('h1', {}, pr.title),
      aimBox(pr),
      programFacts(pr, list),
      h('h3', {}, isCurrent ? 'Week by week' : 'How it went'),
      h('div', { class: 'stack prog-weeks' }, programWeeks(pr, list, isCurrent ? currentWeekOf(pr, list) : null))));
    return;
  }
  const workoutsList = () => h('div', { class: 'stack' }, (pr.templates || []).map((t, i) => t && h('article', { class: 'card' },
    h('p', { class: 'eyebrow' }, `Workout ${letter(i)}`),
    h('h4', {}, t.title),
    t.notes ? workoutNotes(t.notes) : null,
    exerciseLines(t, 8))));
  if (pr.status === 'past') {
    const end = programEnd(pr);
    mountClient(header(), h('main', { class: 'client-main program-page' },
      h('button', { class: 'btn ghost small back-link', onclick: leave }, '← Back'),
      h('p', { class: 'eyebrow' }, 'Past program'),
      h('h1', {}, pr.title),
      pr.start_date ? h('p', { class: 'muted' }, rangeText(pr.start_date, end)) : null,
      aimBox(pr),
      h('div', { class: 'program-facts' },
        h('div', {}, h('b', {}, programWeeksText(pr).split(' ')[0]), h('span', {}, programWeeksText(pr).split(' ')[1])),
        pr.ongoing ? h('div', {}, h('b', {}, String(n)), h('span', {}, 'workouts')) : h('div', {}, h('b', {}, String(n)), h('span', {}, 'a week')),
        pr.ongoing ? null : h('div', {}, h('b', {}, String(total)), h('span', {}, 'workouts'))),
      h('h3', {}, 'The workouts'),
      workoutsList()));
    return;
  }
  if (pr.ongoing) {
    const go = h('button', { class: 'btn primary block', onclick: async () => {
      go.disabled = true;
      const { error } = await sb.rpc('start_program_ongoing', { p_program_id: pr.id });
      if (error) { go.disabled = false; return toast(error.message, true); }
      toast(`${pr.title} is ready. Pick a workout whenever you train.`);
      state.activeProgram = null;
      state.tab = 'program';
      renderClientApp();
    } }, 'Start my program');
    mountClient(header(), h('main', { class: 'client-main program-page' },
      h('button', { class: 'btn ghost small back-link', onclick: leave }, '← Back'),
      h('p', { class: 'eyebrow' }, `New program from ${TRAINER_NAME}`),
      h('h1', {}, pr.title),
      aimBox(pr),
      h('div', { class: 'program-facts' },
        h('div', {}, h('b', {}, String(n)), h('span', {}, `workout${n === 1 ? '' : 's'}`)),
        h('div', {}, h('b', {}, 'Any'), h('span', {}, 'days')),
        h('div', {}, h('b', {}, 'No'), h('span', {}, 'end date'))),
      h('h3', {}, 'The workouts'),
      h('p', { class: 'muted small' }, 'Do them in any order, as often as suits you. Each time you train, pick one and it goes on your calendar that day.'),
      workoutsList(),
      h('section', { class: 'card pick-days' },
        h('h2', {}, 'Ready?'),
        h('p', { class: 'muted small' }, 'No days to pick. Start it now and your workouts are on your Program tab whenever you want them.'),
        go)));
    return;
  }
  let action;
  {
    const sp = schedulePicker(pr);
    const add = h('button', { class: 'btn primary block', disabled: true }, 'Add to my calendar');
    sp.onChange(() => { add.disabled = !sp.ready(); });
    add.disabled = !sp.ready();
    add.addEventListener('click', async () => {
      add.disabled = true;
      const { error } = await sp.schedule();
      if (error) { add.disabled = false; return toast(error.message, true); }
      toast(`${pr.title} is on your calendar.`);
      state.activeProgram = null;
      state.tab = 'calendar';
      renderClientApp();
    });
    const flexBtn = h('button', { class: 'btn block', onclick: async () => {
      flexBtn.disabled = true;
      const { error } = await sb.rpc('start_program_flexible', { p_program_id: pr.id });
      if (error) { flexBtn.disabled = false; return toast(error.message, true); }
      toast(`${pr.title} is ready. Start a workout whenever you train, or tap + on a day in your calendar to plan one.`);
      state.activeProgram = null;
      state.tab = 'calendar';
      renderClientApp();
    } }, 'Skip, I’ll do them when I can');
    action = h('section', { class: 'card pick-days' },
      h('h2', {}, 'Pick your training days'),
      h('p', { class: 'muted small' }, `Choose ${n} day${n === 1 ? '' : 's'} that suit your week and they go on your calendar. You can move a single workout later.`),
      sp.el,
      add,
      h('p', { class: 'muted small skip-days' }, 'Week changes a lot? Skip this. Your workouts wait for you: start one whenever you train and it goes on that day, or tap + on a day in your calendar to plan ahead.'),
      flexBtn);
  }
  mountClient(header(), h('main', { class: 'client-main program-page' },
    h('button', { class: 'btn ghost small back-link', onclick: leave }, '← Back'),
    h('p', { class: 'eyebrow' }, `New program from ${TRAINER_NAME}`),
    h('h1', {}, pr.title),
    aimBox(pr),
    h('div', { class: 'program-facts' },
      h('div', {}, h('b', {}, String(pr.weeks)), h('span', {}, `week${pr.weeks === 1 ? '' : 's'}`)),
      h('div', {}, h('b', {}, String(n)), h('span', {}, 'a week')),
      h('div', {}, h('b', {}, String(total)), h('span', {}, 'workouts'))),
    h('h3', {}, 'The workouts'),
    h('p', { class: 'muted small' }, 'You do the same workouts every week. The weights go up as you get stronger.'),
    workoutsList(),
    action));
}

// ---------------------------------------------------------------------------
// Client: Calendar (weeks of workouts and sessions; move workouts)
// ---------------------------------------------------------------------------

const MOVE_DAYS = 14;
const workoutAnchor = (w) => w.planned_date || w.workout_date;
// Days a client may move a workout to: within 14 days of its planned day,
// from today onwards (the database checks the same rule).
function canMoveTo(w, key) {
  const anchor = workoutAnchor(w);
  if (!anchor) return key >= today();
  return key >= today() && key >= addDays(anchor, -MOVE_DAYS) && key <= addDays(anchor, MOVE_DAYS);
}

async function moveWorkout(w, key, onDone) {
  if (key === w.workout_date) return;
  const { error } = await sb.rpc('move_workout', { p_workout_id: w.id, p_date: key });
  if (error) return toast(error.message, true);
  toast(`${w.title} moved to ${shortDay(key)}.`);
  onDone();
}

// Tapping + on a calendar day: put a "to plan" workout on it, or add their own.
function openPlanDialog(key, planList, onDone) {
  const ongoing = (state.myPrograms || []).find((p) => p.status === 'scheduled' && p.ongoing);
  const label = dateOf(key).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const pick = async (w) => {
    const { error } = await sb.rpc('move_workout', { p_workout_id: w.id, p_date: key });
    if (error) return toast(error.message, true);
    dlg.close();
    toast(`${w.title} planned for ${shortDay(key)}.`);
    onDone();
  };
  const weeks = [...new Set(planList.map((w) => w.program_week))];
  const dlg = h('dialog', { class: 'dialog', 'aria-labelledby': 'plan-title' },
    h('h2', { id: 'plan-title' }, label),
    ongoing
      ? [h('p', { class: 'muted small' }, 'Which workout do you want to do this day?'),
        h('div', { class: 'stack' }, (ongoing.templates || []).map((t, i) => t && h('button', { type: 'button', class: 'plan-pick', onclick: async () => {
          const id = await startOngoing(ongoing, i, key);
          if (!id) return;
          dlg.close();
          if (key !== today()) { toast(`${t.title} planned for ${shortDay(key)}.`); onDone(); }
        } }, h('b', {}, `${letter(i)} · ${t.title}`), h('span', { class: 'muted small' }, `${(t.exercises || []).length} exercises`))))]
      : planList.length
      ? [h('p', { class: 'muted small' }, 'Which workout do you want to do this day?'),
        ...weeks.map((wk) => h('div', { class: 'plan-week' },
          wk ? h('p', { class: 'eyebrow' }, `Week ${wk}`) : null,
          h('div', { class: 'stack' }, planList.filter((w) => w.program_week === wk).map((w) => h('button', { type: 'button', class: 'plan-pick', onclick: () => pick(w) },
            h('b', {}, w.title), h('span', { class: 'muted small' }, workoutMeta(w)))))))]
      : h('p', { class: 'muted small' }, 'Nothing left to plan from your program.'),
    h('button', { type: 'button', class: 'btn block', onclick: () => { dlg.close(); openOwnWorkoutDialog(null, { date: key }); } }, '+ Something else: add my own workout'),
    h('form', { method: 'dialog', class: 'dialog-actions' }, h('span'), h('button', { class: 'btn ghost' }, 'Cancel')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

function openMoveDialog(w, onDone) {
  const flex = !!(w.program_id && (state.myPrograms || []).find((p) => p.id === w.program_id)?.flexible);
  const anchor = flex ? today() : workoutAnchor(w) || today();
  let from = flex ? today() : addDays(anchor, -MOVE_DAYS);
  if (from < today()) from = today();
  const to = flex ? addDays(today(), 27) : addDays(anchor, MOVE_DAYS);
  let chosen = null;
  const chips = [];
  for (let k = from; k <= to; k = addDays(k, 1)) {
    const key = k;
    const b = h('button', {
      type: 'button',
      class: 'chip-toggle date-chip' + (key === w.workout_date ? ' current' : ''),
      'aria-pressed': 'false',
      disabled: key === w.workout_date || null,
      onclick: () => { chosen = key; chips.forEach((c) => c.setAttribute('aria-pressed', String(c === b))); },
    }, h('span', {}, dateOf(key).toLocaleDateString(undefined, { weekday: 'short' })), h('b', {}, dateOf(key).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })));
    chips.push(b);
  }
  openDialog({
    title: `Move ${w.title}`,
    submitLabel: 'Move',
    fields: [
      h('p', { class: 'muted small' }, `Now on ${w.workout_date ? shortDay(w.workout_date) : 'no set day'}.${flex ? '' : ' You can move it up to 2 weeks either side of its planned day.'}`),
      h('div', { class: 'date-chips', role: 'group', 'aria-label': 'New day' }, chips),
      flex && w.workout_date ? h('button', { type: 'button', class: 'btn ghost small', onclick: async () => {
        const { error } = await sb.rpc('move_workout', { p_workout_id: w.id, p_date: null });
        if (error) return toast(error.message, true);
        document.querySelector('dialog[open]')?.close();
        toast(`${w.title} is off that day. It's waiting under "Not on a day yet".`);
        onDone();
      } }, 'Take it off this day') : null,
    ],
    onSubmit: async () => {
      if (!chosen) return 'Pick a new day.';
      const { error } = await sb.rpc('move_workout', { p_workout_id: w.id, p_date: chosen });
      if (error) return error.message;
      toast(`${w.title} moved to ${shortDay(chosen)}.`);
      onDone();
    },
  });
}

function openSessionDetails(x, onDone) {
  const cancellable = x.status === 'booked' && new Date(x.starts_at) > new Date();
  openDialog({
    title: `Session with ${TRAINER_NAME}`,
    submitLabel: cancellable ? 'Cancel session' : 'OK',
    cancelLabel: 'Close',
    danger: cancellable,
    fields: [sessionCard(x)],
    onSubmit: async () => {
      if (cancellable) setTimeout(() => openCancelDialog(x, { asTrainer: false, onDone }), 0);
    },
  });
}

async function renderClientCalendar(body, extraWeeksBefore = 0) {
  body.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  const [{ data, error }] = await Promise.all([
    sb.from('workouts').select('*').neq('added_by', 'import').eq('client_id', state.me.id).eq('is_draft', false),
    state.sessions ? loadSessions(state.me.id) : null,
    state.myPrograms !== null ? loadPrograms(state.me.id).then((p) => { if (p) state.myPrograms = p; }) : null,
  ]);
  if (!body.isConnected) return;
  if (error) { body.replaceChildren(h('p', { class: 'error' }, error.message)); return; }
  const refresh = () => renderClientCalendar(body, extraWeeksBefore);
  const workouts = data;
  const sessions = state.sessions || [];
  const todayK = today();
  const thisMon = mondayKey(todayK);
  const canMove = state.myPrograms !== null; // move_workout arrives with programs
  // From this week (plus any earlier weeks asked for) to the last planned day, at least 4 weeks.
  const lastKey = [...workouts.map((w) => w.workout_date), ...sessions.map((x) => dayKey(new Date(x.starts_at)))].filter(Boolean).sort().at(-1);
  let endMon = addDays(thisMon, 21);
  if (lastKey && mondayKey(lastKey) > endMon) endMon = mondayKey(lastKey);
  const startMon = addDays(thisMon, -7 * extraWeeksBefore);
  const weekStarts = [];
  for (let m = startMon; m <= endMon && weekStarts.length < 60; m = addDays(m, 7)) weekStarts.push(m);
  const undated = workouts.filter((w) => !w.workout_date && !w.completed_at);
  const planList = toPlan(workouts);
  const planWeek = planList[0]?.program_week || null;
  const flexIds = new Set((state.myPrograms || []).filter((p) => p.flexible).map((p) => p.id));
  const isFlex = (w) => !!w.program_id && flexIds.has(w.program_id);

  const workoutChip = (w) => {
    const done = !!w.completed_at;
    const missed = !done && w.workout_date < todayK;
    const movable = canMove && !done;
    const n = (w.exercises || []).length;
    const meta = [`${n} exercise${n === 1 ? '' : 's'}`, w.program_week ? `Week ${w.program_week}` : null, done ? '✓ Done' : missed ? 'Missed' : null].filter(Boolean).join(' · ');
    return h('div', { class: 'cal-chip workout' + (done ? ' done' : '') + (missed ? ' missed' : '') + (movable ? ' movable' : ''), 'data-id': w.id },
      h('button', { class: 'cal-chip-main', onclick: () => { state.activeWorkout = w.id; renderClientApp(); } },
        h('b', {}, w.title), h('span', {}, meta)),
      movable ? h('button', { class: 'btn ghost small cal-move', 'aria-label': `Move ${w.title} to another day`, onclick: () => openMoveDialog(w, refresh) }, 'Move') : null);
  };
  const sessionChip = (x) => h('button', { class: 'cal-chip session' + (x.status === 'cancelled' ? ' cancelled' : ''), onclick: () => openSessionDetails(x, refresh) },
    h('b', {}, `Session with ${TRAINER_NAME}`),
    h('span', {}, [timeText(new Date(x.starts_at)), x.location, x.status === 'cancelled' ? 'Cancelled' : null].filter(Boolean).join(' · ')));

  const weekEls = weekStarts.map((mon) => {
    const keys = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
    const inWeek = workouts.filter((w) => w.workout_date && w.workout_date >= mon && w.workout_date <= keys[6]);
    const pweeks = inWeek.map((w) => w.program_week).filter(Boolean);
    const pweek = pweeks.length ? Math.max(...pweeks) : null;
    const range = `${dateOf(mon).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${dateOf(keys[6]).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
    return h('section', { class: 'cal-week' + (mon === thisMon ? ' current' : '') },
      h('div', { class: 'cal-week-head' },
        h('h3', {}, range),
        pweek ? h('span', { class: 'week-pill' }, `Week ${pweek}`) : null,
        h('span', { class: 'muted small' }, `${inWeek.length} workout${inWeek.length === 1 ? '' : 's'}`)),
      keys.map((k) => {
        const ws = inWeek.filter((w) => w.workout_date === k);
        const ss = sessions.filter((x) => dayKey(new Date(x.starts_at)) === k);
        const d = dateOf(k);
        return h('div', { class: 'cal-row' + (k === todayK ? ' today' : '') + (k < todayK ? ' past' : ''), 'data-day': k },
          h('div', { class: 'cal-date' },
            h('span', {}, d.toLocaleDateString(undefined, { weekday: 'short' })),
            h('b', {}, String(d.getDate()))),
          h('div', { class: 'cal-items' },
            ws.map(workoutChip),
            ss.map(sessionChip),
            ws.length || ss.length ? null : h('span', { class: 'cal-rest' }, 'Rest day')),
          // Plan a workout on this day (from today on), or add their own.
          k >= todayK && state.lifting ? h('button', { class: 'cal-add', 'aria-label': `Add a workout on ${d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}`, onclick: () => openPlanDialog(k, planList, refresh) }, '+') : null);
      }));
  });

  fill(body,
    h('p', { class: 'muted small cal-help' }, canMove
      ? 'Tap a workout to open it. Tap + on a day to add one. To move one, press and hold it and drag it to another day, or tap Move.'
      : 'Tap a workout to open it.'),
    h('button', { class: 'btn ghost small', onclick: () => renderClientCalendar(body, extraWeeksBefore + 4) }, '↑ Show earlier weeks'),
    planList.length ? h('section', { class: 'cal-week to-plan' },
      h('div', { class: 'cal-week-head' }, h('h3', {}, 'Not on a day yet'), planWeek ? h('span', { class: 'week-pill' }, `Week ${planWeek}`) : null,
        h('span', { class: 'muted small' }, 'Start one whenever you train, or tap + on a day to plan it')),
      h('div', { class: 'cal-items any-day' }, planList.filter((w) => w.program_week === planWeek).map(workoutChip)),
      planList.some((w) => w.program_week !== planWeek) ? h('p', { class: 'muted small' }, `Then ${plural(planList.filter((w) => w.program_week !== planWeek).length, 'more workout')} in the weeks after.`) : null) : null,
    undated.filter((w) => !w.program_id).length ? h('section', { class: 'cal-week' },
      h('div', { class: 'cal-week-head' }, h('h3', {}, 'Any day'), h('span', { class: 'muted small' }, 'No set day: do these when it suits you')),
      h('div', { class: 'cal-items any-day' }, undated.filter((w) => !w.program_id).map(workoutChip))) : null,
    weekEls);
  if (canMove) enableCalendarDrag(body, workouts, refresh);
}

// Press-and-hold (touch) or click-and-drag (mouse) a workout onto another day.
function enableCalendarDrag(root, workouts, onDone) {
  // The calendar re-renders into the same element, so replace (don't stack)
  // the listeners from the previous render.
  root._calendarDrag?.abort();
  const listening = new AbortController();
  root._calendarDrag = listening;
  const { signal } = listening;
  const byId = new Map(workouts.map((w) => [w.id, w]));
  let drag = null;
  const rowAt = (x, y) => document.elementFromPoint(x, y)?.closest('.cal-row');
  const clearMarks = () => root.querySelectorAll('.cal-row.drop-ok, .cal-row.drop-no').forEach((r) => r.classList.remove('drop-ok', 'drop-no'));
  const end = async (commit) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    clearTimeout(d.timer);
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onCancel);
    d.ghost?.remove();
    d.chip.classList.remove('dragging');
    document.body.classList.remove('is-dragging');
    clearMarks();
    if (commit && d.active) {
      // Swallow the click that follows a drag so it doesn't open the workout.
      d.chip.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); }, { capture: true, once: true });
      const row = rowAt(d.x, d.y);
      const key = row?.dataset.day;
      if (key && key !== d.w.workout_date) {
        if (canMoveTo(d.w, key)) await moveWorkout(d.w, key, onDone);
        else toast('Workouts can be moved up to 2 weeks either side of their planned day, from today onwards.', true);
      }
    }
  };
  const activate = () => {
    if (!drag) return;
    drag.active = true;
    const rect = drag.chip.getBoundingClientRect();
    drag.offsetX = drag.x - rect.left;
    drag.offsetY = drag.y - rect.top;
    drag.ghost = drag.chip.cloneNode(true);
    drag.ghost.classList.add('drag-ghost');
    drag.ghost.style.width = `${rect.width}px`;
    document.body.append(drag.ghost);
    drag.chip.classList.add('dragging');
    document.body.classList.add('is-dragging');
    try { navigator.vibrate?.(20); } catch { /* not supported */ }
    place();
  };
  const place = () => {
    if (!drag?.ghost) return;
    drag.ghost.style.transform = `translate(${drag.x - drag.offsetX}px, ${drag.y - drag.offsetY}px)`;
    clearMarks();
    const row = rowAt(drag.x, drag.y);
    if (row) row.classList.add(canMoveTo(drag.w, row.dataset.day) ? 'drop-ok' : 'drop-no');
    // Scroll the page when dragging near the top or bottom edge.
    const edge = 80;
    if (drag.y < edge) window.scrollBy(0, -12);
    else if (drag.y > window.innerHeight - edge) window.scrollBy(0, 12);
  };
  function onMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const moved = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.active) {
      if (drag.touch) { if (moved > 8) end(false); } // finger moved first: it's a scroll
      else if (moved > 6) activate();               // mouse: drag straight away
      return;
    }
    place();
  }
  function onUp() { end(true); }
  function onCancel() { end(false); }
  root.addEventListener('pointerdown', (e) => {
    const chip = e.target.closest('.cal-chip.workout.movable');
    if (!chip || e.target.closest('.cal-move') || e.button > 0) return;
    const w = byId.get(chip.dataset.id);
    if (!w) return;
    drag = { chip, w, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', active: false };
    if (drag.touch) drag.timer = setTimeout(activate, 350);
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
  }, { signal });
  // While dragging with a finger, stop the page scrolling under it.
  root.addEventListener('touchmove', (e) => { if (drag?.active) e.preventDefault(); }, { passive: false, signal });
  root.addEventListener('contextmenu', (e) => { if (e.target.closest('.cal-chip.workout.movable')) e.preventDefault(); }, { signal });
}

// ---------------------------------------------------------------------------
// Notice board
// ---------------------------------------------------------------------------

// Pinned first, then newest. Clients only receive posts meant for them
// (the database filters them).
async function loadNotices() {
  const { data, error } = await sb.from('announcements').select('*').order('created_at', { ascending: false });
  if (error) {
    if (!isMissingTable(error)) toast(error.message, true);
    state.notices = null;
    return;
  }
  state.notices = [...data].sort((a, b) => (b.pinned - a.pinned) || (b.created_at > a.created_at ? 1 : -1));
}

// "Seen" is remembered on the client's device; it only drives the new-post dot.
const seenKey = () => `empt:notices-seen:${state.me?.id}`;
function lastSeen() {
  try { return localStorage.getItem(seenKey()) || ''; } catch { return ''; }
}
function markNoticesSeen() {
  const newest = (state.notices || []).reduce((max, n) => (n.created_at > max ? n.created_at : max), '');
  try { if (newest) localStorage.setItem(seenKey(), newest); } catch { /* private browsing: no dot memory */ }
}
const isUnseen = (n) => !!state.me && n.created_at > lastSeen() && !readNotices().has(n.id);
const unseenNotices = () => (state.notices || []).some(isUnseen);

function noticeCard(n, { actions = [], isNew = false, audience = null, compact = false } = {}) {
  return h('article', { class: 'card notice' + (n.pinned ? ' pinned' : '') + (compact ? ' compact' : '') },
    h('div', { class: 'row-between top' },
      h('div', {},
        h('p', { class: 'eyebrow' }, [n.pinned ? 'Pinned' : null, formatDate(n.created_at.slice(0, 10))].filter(Boolean).join(' · ')),
        h('h4', {}, n.title),
        isNew ? h('span', { class: 'badge' }, 'New') : null),
      actions.length ? h('div', { class: 'actions' },
        actions.map(([label, fn]) => h('button', { class: 'btn ghost small' + (label === 'Delete' ? ' danger-text' : ''), onclick: fn }, label))) : null),
    n.body ? h('p', { class: 'notice-body' }, n.body) : null,
    audience ? h('p', { class: 'muted small' }, audience) : null);
}

async function renderClientNotices(body) {
  body.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  await loadNotices();
  if (!body.isConnected) return;
  const posts = state.notices || [];
  const cards = posts.map((n) => noticeCard(n, { isNew: isUnseen(n) }));
  markNoticesSeen();
  // Clear the dot on the Home tab now that they've been seen.
  body.closest('main')?.querySelector('.tab .dot')?.remove();
  fill(body,
    h('button', { class: 'btn ghost small back-link', onclick: () => { state.tab = 'home'; renderClientApp(); } }, '← Home'),
    h('h3', {}, `From ${TRAINER_NAME}`),
    posts.length
      ? h('div', { class: 'stack' }, cards)
      : h('div', { class: 'empty' }, h('p', { class: 'muted' }, `Nothing here yet. Announcements from ${TRAINER_NAME} will appear here.`)));
}

function audienceText(n) {
  if (!n.client_ids) return 'Everyone';
  const names = n.client_ids.map((id) => state.clients.find((c) => c.id === id)?.full_name).filter(Boolean);
  return names.length ? `Only: ${names.join(', ')}` : 'Only: (clients since removed)';
}

function renderNoticesPanel() {
  const refresh = async () => { await loadNotices(); renderClientList(); if (state.view === 'notices') renderNoticesPanel(); };
  const posts = state.notices || [];
  fill(ui.panel,
    h('div', { class: 'panel-head' },
      h('button', { class: 'btn ghost small back', onclick: () => { state.view = 'client'; renderClientList(); renderPanel(); } }, '← Clients'),
      h('div', { class: 'panel-title' },
        h('h2', {}, 'Notice board'),
        h('p', { class: 'muted small' }, 'Announcements for your clients: closures, events, reminders, news. Pinned posts also show at the top of their workouts page.')),
      h('button', { class: 'btn primary small', onclick: () => openNoticeDialog(null, refresh) }, '+ New post')),
    posts.length
      ? h('div', { class: 'stack' }, posts.map((n) => noticeCard(n, {
          audience: audienceText(n),
          actions: [
            ['Edit', () => openNoticeDialog(n, refresh)],
            [n.pinned ? 'Unpin' : 'Pin', async () => {
              const { error } = await sb.from('announcements').update({ pinned: !n.pinned }).eq('id', n.id);
              if (error) return toast(error.message, true);
              refresh();
            }],
            ['Delete', async () => {
              if (!confirm(`Delete "${n.title}"? Clients will no longer see it.`)) return;
              const { error } = await sb.from('announcements').delete().eq('id', n.id);
              if (error) return toast(error.message, true);
              toast('Post deleted');
              refresh();
            }],
          ],
        })))
      : h('div', { class: 'empty' }, h('p', { class: 'muted' }, 'No posts yet. Use "+ New post" to send your first announcement.')));
}

function openNoticeDialog(n, onSaved) {
  const title = h('input', { required: true, maxlength: '120', value: n?.title || '', placeholder: 'e.g. Studio closed on Bank Holiday Monday' });
  const body = h('textarea', { rows: '5', maxlength: '5000', value: n?.body || '', placeholder: 'The details…' });
  const pinned = h('input', { type: 'checkbox', checked: n?.pinned || null });
  const chosen = new Set(n?.client_ids || []);
  const everyone = h('input', { type: 'radio', name: 'audience', value: 'all', checked: !n?.client_ids || null });
  const some = h('input', { type: 'radio', name: 'audience', value: 'some', checked: !!n?.client_ids || null });
  const picks = h('div', { class: 'check-list' }, state.clients.map((c) =>
    h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: chosen.has(c.id) || null, onchange: (e) => { if (e.target.checked) chosen.add(c.id); else chosen.delete(c.id); } }),
      h('span', {}, c.full_name, c.email ? null : h('span', { class: 'muted small' }, ' (no account yet)')))));
  const syncPicks = () => { picks.hidden = !some.checked; };
  everyone.addEventListener('change', syncPicks);
  some.addEventListener('change', syncPicks);
  syncPicks();

  openDialog({
    title: n ? 'Edit post' : 'New post',
    submitLabel: n ? 'Save' : 'Post',
    fields: [
      field('Title', title),
      field('Message', body),
      h('div', { class: 'field' },
        h('span', { class: 'field-label' }, 'Who sees it'),
        h('label', { class: 'check' }, everyone, h('span', {}, 'All clients')),
        h('label', { class: 'check' }, some, h('span', {}, 'Selected clients only')),
        picks),
      h('label', { class: 'check pin-option' }, pinned, h('span', {}, 'Pin to the top of their workouts page')),
    ],
    onSubmit: async () => {
      if (some.checked && !chosen.size) return 'Choose at least one client, or pick "All clients".';
      const row = {
        title: title.value.trim(),
        body: body.value.trim(),
        pinned: pinned.checked,
        client_ids: some.checked ? [...chosen] : null,
      };
      const { error } = n
        ? await sb.from('announcements').update(row).eq('id', n.id)
        : await sb.from('announcements').insert(row);
      if (error) return error.message;
      toast(n ? 'Post updated' : 'Posted. Your clients will see it next time they open the app.');
      onSaved();
    },
  });
}

// ---------------------------------------------------------------------------
// Trainer: exercise library
// ---------------------------------------------------------------------------

function renderLibraryPanel() {
  const search = h('input', { type: 'search', placeholder: 'Search exercises', 'aria-label': 'Search exercises' });
  const list = h('nav', { class: 'client-list lib-list', 'aria-label': 'Exercises' });
  const draw = () => {
    const q = libKey(search.value);
    const items = state.library.filter((x) => libKey(x.name).includes(q));
    fill(list, items.length
      ? items.map((x) => h('button', { class: 'client-item lib-item', onclick: () => openExerciseDialog(x) },
          exerciseIcon(x, 'ex-icon lib-icon'),
          h('span', { class: 'client-name' }, x.name),
          h('span', { class: 'muted small' }, [isBarbell(x) ? 'Barbell' : null, safeUrl(x.video_url) ? 'Demo video' : null, x.cues ? 'Coaching cues' : null].filter(Boolean).join(' · ') || 'No video or cues yet')))
      : h('p', { class: 'muted pad' }, state.library.length
          ? 'No matches.'
          : 'Your library is empty. Add exercises here, or just type new exercise names when you write a workout: they are added automatically.'));
  };
  search.addEventListener('input', draw);
  fill(ui.panel,
    h('div', { class: 'panel-head' },
      h('button', { class: 'btn ghost small back', onclick: () => { state.view = 'client'; renderClientList(); renderPanel(); } }, '← Clients'),
      h('div', { class: 'panel-title' },
        h('h2', {}, 'Exercise library'),
        h('p', { class: 'muted small' }, 'Add a demo video link and coaching cues. Clients see them under "How to" on each exercise.')),
      h('button', { class: 'btn primary small', onclick: () => openExerciseDialog() }, '+ Add exercise')),
    exerciseRequestsBlock(),
    search,
    list);
  draw();
}

// Exercises clients added to their own workouts that aren't in the library
// yet (name only). Grouped by name, newest first. Ignored ones are hidden on
// this device.
async function loadExerciseRequests() {
  const { data, error } = await sb.from('workouts').select('id,client_id,exercises,workout_date,created_at').eq('added_by', 'client');
  if (error) { state.exRequests = []; return; }
  const ignored = new Set(remember('ignored-exercise-requests') || []);
  const byKey = new Map();
  for (const w of data) {
    for (const e of Array.isArray(w.exercises) ? w.exercises : []) {
      if (!e?.name || e.exercise_id || e.group === 'W' || findLib(e) || ignored.has(libKey(e.name))) continue;
      const key = libKey(e.name);
      const r = byKey.get(key) || { key, name: e.name.trim(), clients: new Set(), workouts: new Set(), last: '' };
      r.clients.add(w.client_id);
      r.workouts.add(w.id);
      const day = w.workout_date || w.created_at.slice(0, 10);
      if (day > r.last) r.last = day;
      byKey.set(key, r);
    }
  }
  state.exRequests = [...byKey.values()].sort((a, b) => b.last.localeCompare(a.last));
}

// Points a client-added exercise at a library one: renames it in those
// workouts and links their logged sets, so Last and lift history line up.
async function linkExerciseRequest(r, lib) {
  const ids = [...r.workouts];
  const { data, error } = await sb.from('workouts').select('id,exercises').in('id', ids);
  if (error) return toast(error.message, true);
  for (const w of data) {
    const list = w.exercises.map((e) => (!e.exercise_id && libKey(e.name) === r.key ? { ...e, name: lib.name, exercise_id: lib.id } : e));
    const { error: upError } = await sb.from('workouts').update({ exercises: list }).eq('id', w.id);
    if (upError) return toast(upError.message, true);
  }
  const { error: logError } = await sb.rpc('link_exercise_logs', { p_workout_ids: ids, p_old_name: r.name, p_exercise_id: lib.id });
  if (logError) return toast(logError.message, true);
  await loadExerciseRequests();
  renderClientList();
  renderPanel();
  toast(libKey(lib.name) === r.key ? `${lib.name} is in the library.` : `“${r.name}” is now ${lib.name}.`);
}

function exerciseRequestsBlock() {
  const reqs = state.exRequests || [];
  if (!reqs.length) return null;
  return h('section', { class: 'card ex-requests' },
    h('p', { class: 'eyebrow' }, `Added by clients (${reqs.length})`),
    h('p', { class: 'muted small' }, 'Exercises clients added to their own workouts that aren’t in your library. Add them, or match them to one you have; what they logged moves across.'),
    h('ul', { class: 'ex-request-list' }, reqs.map((r) => h('li', {},
      h('div', {},
        h('b', {}, r.name),
        h('p', { class: 'muted small' }, `${[...r.clients].map((id) => firstName(clientName(id))).sort().join(', ')} · ${dayShort(r.last)}`)),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary small', onclick: () => openExerciseDialog(null, { name: r.name, onAdded: (lib) => linkExerciseRequest(r, lib) }) }, 'Add to library'),
        h('button', { class: 'btn small', onclick: () => openExercisePicker((lib) => { if (lib.id) linkExerciseRequest(r, lib); }, { title: `Same as… (${r.name})`, libraryOnly: true }) }, 'Same as…'),
        h('button', {
          class: 'btn ghost small',
          onclick: () => {
            remember('ignored-exercise-requests', [...(remember('ignored-exercise-requests') || []), r.key]);
            state.exRequests = reqs.filter((x) => x !== r);
            renderClientList();
            renderPanel();
          },
        }, 'Ignore'))))));
}

function openExerciseDialog(x, { name: startName = '', onAdded = null } = {}) {
  const name = h('input', { required: true, maxlength: '100', value: x?.name || startName, placeholder: 'e.g. Romanian deadlift' });
  const video = h('input', { type: 'url', value: x?.video_url || '', placeholder: 'https://youtube.com/…' });
  const cues = h('textarea', { rows: '4', value: x?.cues || '', placeholder: 'e.g. Soft knees. Push hips back. Bar stays close to the legs.' });
  const barbell = h('input', { type: 'checkbox', checked: (x ? isBarbell(x) : guessBarbell(startName)) || null });
  // Until the user changes it, a new exercise's tick follows its name.
  let barbellTouched = !!x;
  barbell.addEventListener('change', () => { barbellTouched = true; });
  const weighted = h('input', { type: 'checkbox', checked: (x ? usesWeight({ ...x, load: '', pct: '' }) : !startName || guessUsesWeight(startName)) || null });
  let weightedTouched = !!x;
  weighted.addEventListener('change', () => { weightedTouched = true; });
  name.addEventListener('input', () => { if (!weightedTouched) weighted.checked = guessUsesWeight(name.value); });
  name.addEventListener('input', () => { if (!barbellTouched) barbell.checked = guessBarbell(name.value); });
  let dlg;
  const extra = x ? h('button', {
    type: 'button',
    class: 'btn danger',
    onclick: async () => {
      if (!confirm(`Delete ${x.name} from the library? Rep maxes recorded for it are deleted too. Workouts keep the exercise name.`)) return;
      const { error } = await sb.from('exercises').delete().eq('id', x.id);
      if (error) return toast(error.message, true);
      dlg.close();
      await loadLibrary();
      renderClientList();
      renderPanel();
      toast('Exercise deleted');
    },
  }, 'Delete') : null;
  dlg = openDialog({
    title: x ? 'Edit exercise' : 'Add exercise',
    fields: [
      field('Name', name),
      field('Demo video link (optional)', video, 'A YouTube, Instagram or other video link. Clients open it in a new tab.'),
      field('Coaching cues (optional)', cues),
      h('label', { class: 'check pin-option' }, weighted, h('span', {}, 'Uses weight (untick for bands, bodyweight and stretches: clients get no kg box)')),
      h('label', { class: 'check pin-option' }, barbell, h('span', {}, 'Uses a barbell (clients see which plates to load)')),
    ],
    extra,
    onSubmit: async () => {
      const url = video.value.trim();
      if (url && !safeUrl(url)) return 'The video link should start with https://';
      const row = { name: name.value.trim(), video_url: url, cues: cues.value.trim() };
      // Only send is_barbell once the database has that column.
      if (state.library.some((e) => 'is_barbell' in e)) row.is_barbell = barbell.checked;
      if (state.library.some((e) => 'uses_weight' in e)) row.uses_weight = weighted.checked;
      const { data: saved, error } = x
        ? await sb.from('exercises').update(row).eq('id', x.id).select().single()
        : await sb.from('exercises').insert(row).select().single();
      if (error) return error.code === '23505' ? 'That exercise is already in your library.' : error.message;
      await loadLibrary();
      if (onAdded) return void onAdded(saved);
      renderClientList();
      renderPanel();
      toast(x ? 'Exercise updated' : `${row.name} added to the library`);
    },
  });
}

// ---------------------------------------------------------------------------
// Team wins: a community feed of clients' wins. Clients are in by default
// once they've been told (askAboutWins), and can opt out.
// ---------------------------------------------------------------------------

const REACTIONS = ['🙌', '🔥', '💪', '👏'];
const WIN_KINDS = { pb: 'Personal best', seal: 'Rexy grew', program: 'Program finished', milestone: 'Milestone', shoutout: 'Shout-out' };
const WORKOUT_MILESTONES = [10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000];

// Client: { member } (are they sharing?). Trainer: { members } (who is).
// null when the database doesn't have the feed yet.
async function loadCommunity() {
  // Clients the trainer has left out of Team wins never see it or get asked.
  if (!state.isTrainer && state.me?.no_team_wins) { state.community = null; return; }
  const { data, error } = await sb.from('community_members').select('client_id');
  if (error) {
    if (!isMissingTable(error)) toast(error.message, true);
    state.community = null;
    return;
  }
  // Who has answered the "You're in Team wins!" question (null = table not there yet).
  const { data: ch, error: chErr } = await sb.from('community_choices').select('client_id,choice');
  const choices = chErr ? null : ch;
  state.community = state.isTrainer
    ? { members: new Set(data.map((r) => r.client_id)), saidNo: new Set((choices || []).filter((r) => r.choice === 'out').map((r) => r.client_id)) }
    : { member: data.some((r) => r.client_id === state.me.id), asked: !choices || choices.some((r) => r.client_id === state.me.id) };
}

// Client: join or leave Team wins, and remember the answer so they aren't asked again.
async function setWinsChoice(on) {
  const q = sb.from('community_members');
  const { error } = on ? await q.insert({ client_id: state.me.id }) : await q.delete().eq('client_id', state.me.id);
  if (error && error.code !== '23505') { toast(error.message, true); return false; }
  await sb.from('community_choices').upsert({ client_id: state.me.id, choice: on ? 'in' : 'out', decided_at: new Date().toISOString() });
  state.community.member = on;
  state.community.asked = true;
  return true;
}

// Everyone is in Team wins by default, but nothing is shared until they've
// seen this once. Closing it keeps them in; "Leave me out" opts them out.
function askAboutWins() {
  if (!state.community || state.community.member || state.community.asked) return;
  state.community.asked = true;
  let answer = true;
  const dlg = h('dialog', { class: 'dialog wins-ask', 'aria-labelledby': 'wins-ask-title' },
    h('p', { class: 'eyebrow' }, 'Team wins'),
    h('h2', { id: 'wins-ask-title' }, 'You’re in Team wins!'),
    h('p', {}, `${TRAINER_NAME}'s clients cheer each other on in Team wins on the Home page.`),
    h('p', { class: 'small' }, h('b', {}, 'What’s shared: '), SHARED_LIST),
    h('p', { class: 'small' }, h('b', {}, 'Never shared: '), 'your notes, check-ins, health form, body details, workouts or chats.'),
    h('p', { class: 'muted small' }, 'Change your mind any time on the Team wins page.'),
    h('form', { method: 'dialog', class: 'wins-ask-actions' },
      h('button', { class: 'btn primary block' }, 'Sounds good'),
      h('button', { class: 'btn ghost block', onclick: () => { answer = false; } }, 'Leave me out')));
  dlg.addEventListener('close', async () => {
    dlg.remove();
    if (await setWinsChoice(answer)) {
      toast(answer ? 'You’re in! Your next win will show up in Team wins.' : 'No problem. Your wins stay private.');
      if (state.tab === 'home' && !state.activeWorkout && !state.activeProgram) renderClientApp();
    }
  });
  document.body.append(dlg);
  dlg.showModal();
}

// Newest wins first, each with its reactions.
async function loadWins(limit = 60) {
  const { data, error } = await sb.from('wins').select('*').order('created_at', { ascending: false }).limit(limit);
  if (error) {
    if (!isMissingTable(error)) toast(error.message, true);
    return [];
  }
  const wins = data.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
  const ids = wins.map((w) => w.id);
  const { data: reactions, error: rError } = ids.length
    ? await sb.from('win_reactions').select('win_id,client_id,emoji').in('win_id', ids)
    : { data: [] };
  if (rError) toast(rError.message, true);
  for (const w of wins) w.reactions = (reactions || []).filter((r) => r.win_id === w.id);
  return wins;
}

// Posts a win for a client who is sharing. Quietly does nothing otherwise,
// or if this win was already posted (the database rejects duplicate keys).
async function postWin(clientId, kind, key, title) {
  const c = state.community;
  if (!c || (state.isTrainer ? !c.members.has(clientId) : !c.member)) return;
  const name = firstName(state.isTrainer ? clientName(clientId) : state.me.full_name);
  // display_name is replaced by the database with the client's real first name.
  const { error } = await sb.from('wins').insert({ client_id: clientId, kind, key, title, display_name: name });
  if (error && error.code !== '23505') toast(error.message, true);
}

// Client Home: post any new streak seal, workout milestone or finished
// program. Only recent ones, so joining doesn't post a client's whole history.
function shareNewWins(workouts, stats) {
  if (!state.community?.member) return;
  const since = addDays(today(), -14);
  const doneDay = (w) => dayKey(new Date(w.completed_at));
  if (stats.justSealed) {
    postWin(state.me.id, 'seal', `seal:${stats.streak}`, `grew Rexy to ${rexyStage(stats.streak)?.name || 'the next stage'}: ${stats.streak} weeks in a row, every workout done`);
  }
  const done = workouts.filter((w) => w.completed_at).sort((a, b) => a.completed_at.localeCompare(b.completed_at));
  const milestone = [...WORKOUT_MILESTONES].reverse().find((n) => done.length >= n);
  if (milestone && doneDay(done[milestone - 1]) >= since) {
    postWin(state.me.id, 'milestone', `workouts:${milestone}`, `has done ${milestone} workouts with ${TRAINER_NAME}`);
  }
  for (const p of state.myPrograms || []) {
    if (p.status !== 'scheduled' || p.ongoing) continue;
    const ws = workouts.filter((w) => w.program_id === p.id);
    if (!ws.length || !ws.every((w) => w.completed_at)) continue;
    if (ws.map(doneDay).sort().at(-1) < since) continue;
    postWin(state.me.id, 'program', `program:${p.id}`, `finished the program "${p.title}": all ${plural(ws.length, 'workout')} done`);
  }
}

function winCard(w, { onRemoved } = {}) {
  const meId = state.isTrainer ? null : state.me.id;
  const canReact = state.isTrainer || !!state.community?.member;
  const isShout = w.kind === 'shoutout';
  const name = isShout ? TRAINER_NAME : w.display_name || 'A teammate';
  const isMine = (r) => (r.client_id ?? null) === meId;
  const card = h('article', { class: 'win' + (isShout ? ' shoutout' : '') });

  const toggle = async (emoji) => {
    const had = w.reactions.find((r) => r.emoji === emoji && isMine(r));
    // Show it straight away; put it back if the database says no.
    w.reactions = had ? w.reactions.filter((r) => r !== had) : [...w.reactions, { win_id: w.id, client_id: meId, emoji }];
    draw();
    let q = sb.from('win_reactions');
    if (had) {
      q = q.delete().eq('win_id', w.id).eq('emoji', emoji);
      q = meId ? q.eq('client_id', meId) : q.is('client_id', null);
    } else {
      q = q.insert({ win_id: w.id, client_id: meId, emoji });
    }
    const { error } = await q;
    if (error && error.code !== '23505') {
      toast(error.message, true);
      w.reactions = had ? [...w.reactions, had] : w.reactions.filter((r) => !(r.emoji === emoji && isMine(r)));
      draw();
    }
  };

  const remove = async () => {
    if (!confirm(state.isTrainer ? 'Remove this post from the feed for everyone?' : 'Remove this win from the feed?')) return;
    const { error } = await sb.from('wins').delete().eq('id', w.id);
    if (error) return toast(error.message, true);
    toast('Removed from the feed.');
    card.remove();
    onRemoved?.();
  };

  function draw() {
    fill(card,
      h('div', { class: 'win-avatar', 'aria-hidden': 'true' }, name.charAt(0).toUpperCase()),
      h('div', { class: 'win-body' },
        h('p', { class: 'eyebrow' }, `${WIN_KINDS[w.kind] || 'Win'} · ${formatDateTime(w.created_at)}`),
        h('p', { class: 'win-text' }, h('b', {}, name), isShout ? ': ' : ' ', w.title),
        h('div', { class: 'win-foot' },
          h('div', { class: 'reactions', role: 'group', 'aria-label': 'Reactions' }, REACTIONS.map((emoji) => {
            const count = w.reactions.filter((r) => r.emoji === emoji).length;
            const mine = w.reactions.some((r) => r.emoji === emoji && isMine(r));
            return h('button', {
              class: 'react',
              type: 'button',
              'aria-pressed': String(mine),
              disabled: !canReact || null,
              title: canReact ? (mine ? 'Remove your reaction' : 'React') : 'Share your wins to react',
              'aria-label': `${emoji} ${count}${mine ? ', including you' : ''}`,
              onclick: () => toggle(emoji),
            }, h('span', { 'aria-hidden': 'true' }, emoji), count ? h('b', { 'aria-hidden': 'true' }, String(count)) : null);
          })),
          state.isTrainer || (meId && w.client_id === meId) ? h('button', { class: 'btn ghost small', onclick: remove }, 'Remove') : null)));
  }
  draw();
  return card;
}

const SHARED_LIST = 'Your first name and your wins: personal bests (with the weight), Rexy milestones, finished programs and workout milestones.';

async function renderClientWins(body) {
  body.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  const wins = await loadWins();
  if (!body.isConnected) return;
  const again = () => renderClientWins(body);
  const setSharing = async (on) => {
    if (!(await setWinsChoice(on))) return;
    toast(on ? "You're in! Your next win will show up here." : 'You’ve stopped sharing. Your wins are hidden from the feed.');
    again();
  };
  const name = firstName(state.me.full_name);
  const shareBox = state.community.member
    ? h('div', { class: 'share-line' },
        h('p', { class: 'muted small' }, `You're sharing your wins as ${name}.`),
        h('button', {
          class: 'btn ghost small',
          onclick: () => { if (confirm('Stop sharing your wins? They’ll be hidden from the feed. You can share again any time.')) setSharing(false); },
        }, 'Stop sharing'))
    : h('section', { class: 'card join-card' },
        h('p', { class: 'eyebrow' }, 'Share your wins?'),
        h('p', {}, `Cheer on ${TRAINER_NAME}'s other clients, and let them cheer you on. Sharing is optional.`),
        h('p', { class: 'small' }, h('b', {}, 'What’s shared: '), SHARED_LIST),
        h('p', { class: 'small' }, h('b', {}, 'Never shared: '), 'your notes, check-ins, body details, workouts or chats.'),
        h('p', { class: 'muted small' }, 'You can stop any time, and your wins disappear from the feed.'),
        h('button', { class: 'btn primary block', onclick: () => setSharing(true) }, 'Share my wins'));
  fill(body,
    h('button', { class: 'btn ghost small back-link', onclick: () => { state.tab = 'home'; renderClientApp(); } }, '← Home'),
    h('h3', {}, 'Team wins'),
    h('p', { class: 'muted small' }, `Personal bests, streaks and milestones from ${TRAINER_NAME}'s clients who choose to share.`),
    shareBox,
    wins.length
      ? h('div', { class: 'stack' }, wins.map((w) => winCard(w)))
      : h('div', { class: 'empty' }, h('p', { class: 'muted' }, 'No wins yet. They’ll appear here as people hit them.')));
}

async function renderCommunityPanel() {
  const refresh = () => { if (state.view === 'community') renderCommunityPanel(); };
  ui.panel.replaceChildren(h('p', { class: 'muted pad' }, 'Loading…'));
  const [wins] = await Promise.all([loadWins(), loadCommunity()]);
  if (state.view !== 'community') return;
  renderClientList();
  const sharing = state.community ? [...state.community.members].map(clientName).sort() : [];
  const leftOut = state.clients.filter((c) => c.no_team_wins).map((c) => c.full_name).sort();
  const saidNo = state.community ? [...state.community.saidNo].filter((id) => !state.community.members.has(id)).map(clientName).sort() : [];
  fill(ui.panel,
    h('div', { class: 'panel-head' },
      h('button', { class: 'btn ghost small back', onclick: () => { state.view = 'client'; renderClientList(); renderPanel(); } }, '← Clients'),
      h('div', { class: 'panel-title' },
        h('h2', {}, 'Team wins'),
        h('p', { class: 'muted small' }, 'Clients are asked once in the app and are in unless they say no. They see each other’s personal bests, Rexy milestones, finished programs and workout milestones, and can react. First names only.')),
      h('button', { class: 'btn primary small', onclick: () => openShoutOut(refresh) }, '+ Shout-out')),
    h('p', { class: 'muted small' }, sharing.length
      ? `Sharing: ${sharing.join(', ')}`
      : 'No clients are sharing yet. Each client is asked the next time they open the app.'),
    saidNo.length ? h('p', { class: 'muted small' }, `Chose not to share: ${saidNo.join(', ')}`) : null,
    leftOut.length ? h('p', { class: 'muted small' }, `Left out by you (never asked): ${leftOut.join(', ')}`) : null,
    wins.length
      ? h('div', { class: 'stack' }, wins.map((w) => winCard(w)))
      : h('div', { class: 'empty' }, h('p', { class: 'muted' }, 'No wins yet. Wins post automatically for clients who share, or post a shout-out.')));
}

function openShoutOut(onSaved) {
  const text = h('textarea', { rows: '3', maxlength: '300', required: true, placeholder: 'Huge effort at Saturday’s bootcamp, everyone!' });
  openDialog({
    title: 'Shout-out',
    fields: field('Message', text, 'Shown to all your clients in Team wins. Only use first names.'),
    submitLabel: 'Post',
    onSubmit: async () => {
      const title = text.value.trim();
      if (!title) return 'Write a message first.';
      const { error } = await sb.from('wins').insert({ client_id: null, kind: 'shoutout', title });
      if (error) return error.message;
      toast('Shout-out posted.');
      onSaved();
      return null;
    },
  });
}

// ---------------------------------------------------------------------------
// Shared: chat
// ---------------------------------------------------------------------------

async function renderChat(body, clientId, me) {
  const list = h('div', { class: 'messages', 'aria-live': 'polite' });
  const input = h('textarea', { rows: '2', maxlength: '4000', placeholder: 'Write a message…', 'aria-label': 'Message' });
  const send = h('button', { type: 'submit', class: 'btn primary' }, 'Send');
  const seen = new Set();

  const bubble = (m) =>
    h('div', { class: 'bubble ' + (m.sender === me ? 'mine' : 'theirs') },
      h('p', {}, m.body),
      h('time', { datetime: m.created_at }, formatDateTime(m.created_at)));

  const add = (m) => {
    if (seen.has(m.id)) return;
    seen.add(m.id);
    list.querySelector('.empty-chat')?.remove();
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    list.append(bubble(m));
    if (nearBottom || m.sender === me) list.scrollTop = list.scrollHeight;
  };

  const form = h('form', {
    class: 'composer',
    onsubmit: async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      send.disabled = true;
      const { data, error } = await sb.from('messages').insert({ client_id: clientId, sender: me, body: text }).select().single();
      send.disabled = false;
      if (error) return toast(error.message, true);
      input.value = '';
      add(data);
      // Replying clears "Awaiting your reply" for this client.
      if (me === 'trainer' && state.overview) { state.overview.lastMsg.set(clientId, data); renderClientList(); }
      input.focus();
    },
  }, input, send);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });

  body.replaceChildren(h('div', { class: 'chat' }, list, form,
    h('p', { class: 'muted small hint' }, 'Enter to send · Shift+Enter for a new line')));

  state.chatChannel = sb.channel(`chat-${clientId}-${Date.now()}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `client_id=eq.${clientId}` },
      ({ new: m }) => add(m))
    .subscribe();

  const { data, error } = await sb.from('messages').select('*').eq('client_id', clientId)
    .order('created_at', { ascending: false }).limit(200);
  if (!list.isConnected) return;
  if (error) return toast(error.message, true);

  // History goes above anything that arrived live while it was loading.
  const older = data.reverse().filter((m) => !seen.has(m.id));
  older.forEach((m) => seen.add(m.id));
  list.prepend(...older.map(bubble));
  if (!list.children.length) list.append(h('p', { class: 'muted empty-chat' }, 'No messages yet. Say hello!'));
  list.scrollTop = list.scrollHeight;
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

if (!configured) {
  renderSetupNeeded();
} else {
  let currentUserId;
  sb.auth.onAuthStateChange((event, session) => {
    const uid = session?.user?.id ?? null;
    if (event === 'INITIAL_SESSION' || uid !== currentUserId) {
      currentUserId = uid;
      // Run outside the auth callback, as Supabase recommends.
      setTimeout(() => route(session), 0);
    }
  });
}
