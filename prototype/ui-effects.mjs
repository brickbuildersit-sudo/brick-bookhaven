/**
 * One reusable, finite UI interaction state machine for every native button.
 * Scene motion is owned by game.mjs; this module only reflects scene and sheet
 * state, never starts or changes a character action.
 */
const app = document.querySelector('main.app');
const sheet = document.querySelector('#sheet');
const titleEl = document.querySelector('#sheetTitle');
const body = document.querySelector('#sheetBody');
const nav = Array.from(document.querySelectorAll('nav button'));
const dock = app?.querySelector('nav[aria-label="Menú principal"]');
// Panel/decor layout uses --dock; its actual height follows accessible text
// reflow, while the nav's own minimum uses --dock-min (no feedback loop).
const dockLabels=Array.from(dock?.querySelectorAll('button span')||[]);
function syncDockSize(){
  if(!dock)return;
  // Existing 66px/108px dock geometry is retained at ordinary text sizes.
  // A larger measured glyph/line block needs natural height; no font cap.
  const expanded=dockLabels.some(n=>n.getBoundingClientRect().height>16);
  app.dataset.dockExpanded=String(expanded);
  const height=dock.getBoundingClientRect().height;
  if(height>0)app.style.setProperty('--dock',`${height}px`);
}
const dockObserver=dock&&typeof ResizeObserver!=='undefined'?new ResizeObserver(syncDockSize):null;
function observeDock(){if(dock){syncDockSize();dockObserver?.observe(dock);dockLabels.forEach(n=>dockObserver?.observe(n));}}
observeDock();

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const flashTimers = new WeakMap();
const motionButtons = {pet: ['pet'], tea: ['drink','tea'], look: ['look','window']};
let navOwner = 'room';
let pendingQuick = null;
let pendingAt = 0;
let lastReader = null;
let lastPage = null;
let pageDirection = null;
let selectedNav = null;

function control(button) {
  if (!button || button.tagName !== 'BUTTON') return;
  button.dataset.bhControl = '';
  if (button.disabled) {
    delete button.dataset.bhPressed;
    delete button.dataset.bhFlash;
  }
}

function controlFrom(target) {
  const button = target instanceof Element && target.closest('button');
  if (!button || !app.contains(button) || button.disabled) return null;
  control(button);
  return button;
}

function flash(button) {
  if (!button || button.disabled || reduced.matches) return;
  control(button);
  const existing = flashTimers.get(button);
  if (existing) clearTimeout(existing);
  const next = button.dataset.bhFlash === 'a' ? 'b' : 'a';
  button.dataset.bhFlash = next;
  flashTimers.set(button, setTimeout(() => {
    if (button.dataset.bhFlash === next) delete button.dataset.bhFlash;
    flashTimers.delete(button);
  }, 720));
}

function select(button, on, kind = 'normal') {
  if (!button) return;
  const old = button.dataset.bhSelected === 'true';
  if (on && !old) {
    button.dataset.bhSelected = 'true';
    flash(button);
  } else if (!on && old) {
    delete button.dataset.bhSelected;
    delete button.dataset.bhFlash;
    const timer = flashTimers.get(button);
    if (timer) clearTimeout(timer);
    flashTimers.delete(button);
  }
  if (kind === 'nav') {
    button.classList.toggle('active', on);
    if (on) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  } else if (kind === 'busy') {
    if (on) button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
  }
}

function updateNav(next) {
  if (selectedNav === next) return;
  selectedNav = next;
  nav.forEach(b => select(b, b.id === next, 'nav'));
}

function title() { return titleEl?.textContent.trim() || ''; }

function syncSheetNavigation(visible,current) {
  if (!visible) {
    navOwner = app.classList.contains('is-decorating')?'decorate':'room';
    lastReader = null;
    lastPage = null;
    pageDirection = null;
  } else {
    const owners = {
      'Biblioteca':'library', 'Decorar sala':'decorate',
      'Vestuario de Massiel':'character', 'Mercado de packs':'shop',
      'Ajustes':'room'
    };
    if (owners[current]) navOwner = owners[current];
    // Reading/audiobook/pop-up opened via Biblioteca retain Biblioteca; from
    // the room retain Sala. A subview never silently changes the selected tab.
  }
  updateNav(navOwner);
  const settings = document.querySelector('#settings');
  select(settings, Boolean(visible && current === 'Ajustes'));
  if (settings) settings.setAttribute('aria-expanded', String(Boolean(visible && current === 'Ajustes')));
}
function currentPageNumber(){
    const pageText = Array.from(body?.querySelectorAll('.readerfoot') || [])
      .map(el => el.textContent).find(s => /^Página\s+\d+/i.test(s)) || '';
    return Number(pageText.match(/\d+/)?.[0] || 0);
}
function syncSheetPage(visible,current) {
  const inReader = visible && ['Lectura','Audiolibro'].includes(current);
  if (!inReader) { lastReader = null; lastPage = null; pageDirection = null; }
  else {
    const pageNo=currentPageNumber();
    const paper = body?.querySelector('.paper');
    if (paper && !reduced.matches && lastReader === current &&
        lastPage !== null && pageNo !== lastPage) {
      const direction = pageDirection || (pageNo > lastPage ? 'next' : 'prev');
      paper.dataset.bhPageTurn = direction;
      setTimeout(() => { if (paper.isConnected) delete paper.dataset.bhPageTurn; }, 380);
    }
    lastReader = current;
    lastPage = pageNo;
    pageDirection = null;
  }
}
function syncDecorControls(current) {
  // Decor toggle controls are regenerated every time game.mjs changes state.
  // Reflect their true state rather than retaining a stale clicked node.
  for (const b of body?.querySelectorAll('button') || []) {
    control(b);
    if (current === 'Decorar sala' && / · (Visible|Oculto)$/.test(b.textContent.trim())) {
      const on = / · Visible$/.test(b.textContent.trim());
      b.setAttribute('aria-pressed', String(on));
      if (on) b.dataset.bhSelected = 'true';
      else delete b.dataset.bhSelected;
    }
  }
}
function syncSheet() {
  const visible=sheet&&!sheet.hidden,current=title();
  syncSheetNavigation(visible,current);
  syncSheetPage(visible,current);
  syncDecorControls(current);
}
function sceneActivity(snap) {
  const mode = snap.mode;
  const cat = snap.cat?.state;
  const pending = snap.pendingAction ?? snap.queuedAction;
  const exactQueue = Object.hasOwn(snap, 'pendingAction');
  const petActive = mode === 'pet' || snap.petRequested === true || cat === 'ask' ||
    ['pet','caress','interact','petWait','petApproach'].includes(cat);
  const teaActive = motionButtons.tea.includes(mode);
  const lookActive = motionButtons.look.includes(mode);
  return {pending,exactQueue,petActive,teaActive,lookActive};
}
function settlePendingQuick({exactQueue,petActive,teaActive,lookActive}) {
  if (pendingQuick) {
    const began = pendingQuick === 'pet' ? petActive : pendingQuick === 'tea' ? teaActive : lookActive;
    if (exactQueue || began || performance.now() - pendingAt > 13000) pendingQuick = null;
  }
}
function syncScene() {
  const snap=window.bookhavenQA?.snapshot?.();if(!snap)return;
  const activity=sceneActivity(snap);settlePendingQuick(activity);
  const {pending,petActive,teaActive,lookActive}=activity;
  // Older runtime does not expose an explicit queued action; its visual
  // pending cue is bounded and expires. New runtime can expose the exact queue.
  select(document.querySelector('#pet'), petActive || pending === 'pet' || pendingQuick === 'pet', 'busy');
  select(document.querySelector('#mushu'), petActive || pending === 'pet' || pendingQuick === 'pet', 'busy');
  select(document.querySelector('#tea'), teaActive || motionButtons.tea.includes(pending) || pendingQuick === 'tea', 'busy');
  select(document.querySelector('#look'), lookActive || motionButtons.look.includes(pending) || pendingQuick === 'look', 'busy');
}

function handlePress(event) {
  if (event.type === 'keydown' && ![' ','Enter'].includes(event.key)) return;
  const button = controlFrom(event.target);
  if (button) button.dataset.bhPressed = 'true';
}
function handleRelease(event) {
  if (event.type === 'keyup' && ![' ','Enter'].includes(event.key)) return;
  if (event.type === 'pointerup' || event.type === 'pointercancel' || event.type === 'keyup') {
    // Release outside the target too, including touch long-press and cancel.
    app.querySelectorAll('[data-bh-pressed]').forEach(b => delete b.dataset.bhPressed);
  }
}
app?.addEventListener('pointerdown', handlePress, true);
app?.addEventListener('keydown', handlePress, true);
window.addEventListener('pointerup', handleRelease, true);
window.addEventListener('pointercancel', handleRelease, true);
window.addEventListener('keyup', handleRelease, true);
window.addEventListener('blur', () => app.querySelectorAll('[data-bh-pressed]').forEach(b => delete b.dataset.bhPressed));

app?.addEventListener('click', event => {
  const button = controlFrom(event.target);
  if (!button) return;
  flash(button);
  if (nav.includes(button)) {
    navOwner = button.id;
    updateNav(navOwner);
  }
  const action = button.id === 'mushu' ? 'pet' : button.id;
  if (['pet','tea','look'].includes(action)) {
    // Avoid an endless selected button for ignored duplicate events.
    const snap = window.bookhavenQA?.snapshot?.();
    if (action !== 'pet' || !snap?.petRequested) {
      pendingQuick = action;
      pendingAt = performance.now();
    }
  }
  const text = button.textContent.trim();
  if (/^Siguiente/.test(text)) pageDirection = 'next';
  else if (/^‹?\s*Anterior/.test(text)) pageDirection = 'prev';
  queueMicrotask(() => { syncSheet(); syncScene(); });
}, true);

let queued = false;
function scan() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    app.querySelectorAll('button').forEach(control);
    syncSheet();
  });
}
const observer = new MutationObserver(scan);
if (app) {
  app.querySelectorAll('button').forEach(control);
  observer.observe(sheet, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:['hidden','disabled']});
  syncSheet();
  syncScene();
}
let sceneTimer = setInterval(syncScene, 100);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { syncScene(); syncSheet(); } });
window.addEventListener('pagehide', () => { clearInterval(sceneTimer); sceneTimer=null; dockObserver?.disconnect(); });
window.addEventListener('pageshow', () => { if (sceneTimer===null) sceneTimer=setInterval(syncScene,100); observeDock(); });
reduced.addEventListener?.('change', () => {
  if (reduced.matches) app.querySelectorAll('[data-bh-flash]').forEach(b=>delete b.dataset.bhFlash);
});
window.bookhavenUIQA = {
  ready:true,
  snapshot:()=>({
    selectedNav,
    selected:Array.from(app.querySelectorAll('[data-bh-selected="true"]')).map(b=>b.id||b.textContent.trim()),
    pressed:Array.from(app.querySelectorAll('[data-bh-pressed="true"]')).length,
    flashing:Array.from(app.querySelectorAll('[data-bh-flash]')).length,
    allControls:app.querySelectorAll('button[data-bh-control]').length === app.querySelectorAll('button').length,
    reducedMotion:reduced.matches
  })
};

new MutationObserver(()=>syncSheet()).observe(app,{attributeFilter:['class']});
