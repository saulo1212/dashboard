import './style.css';
import { fetchReport, selectMonth, buildGroups, derive, summaryText, brl } from './data.js';
import { render2D as renderModern2D } from './view2d.js';

const $ = (id) => document.getElementById(id);
const store = {
  get: (k, d) => {
    try {
      return localStorage.getItem(k) ?? d;
    } catch {
      return d;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* sem storage */
    }
  },
};

// Padrão: 2D e tema escuro. (Chaves v2 para ignorar preferências antigas salvas.)
let mode = store.get('dash-mode-v2', '2d');
let theme = store.get('dash-theme-v2', 'dark');
let base = null;
let report = null;
let groups = [];
let scene = null;
let signature = '';

document.documentElement.dataset.theme = theme;

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => {
    el.hidden = true;
  }, 2500);
}

const trendHtml = (it, light) =>
  it.trend
    ? `<div class="trend" style="color:${it.trend.up ? '#118D57' : '#B71D18'}">${it.trend.text} <span>${
        it.trendLabel ?? ''
      }</span></div>`
    : '';

// ---------- detalhe / tooltip (3D) ----------
function showDetail(it) {
  const el = $('detail');
  if (!it) {
    el.hidden = true;
    return;
  }
  el.style.setProperty('--c', it.color);
  el.innerHTML = `
    <div class="row"><span class="lbl">${it.label}</span><button class="x" id="dx">✕</button></div>
    <h3 style="font-size:28px">${it.full ?? it.display}</h3>
    ${trendHtml(it)}
    ${it.percent != null ? `<div class="share">${it.percent}% do total</div>` : ''}
    ${it.sub ? `<div class="share">${it.sub}</div>` : ''}`;
  el.hidden = false;
  $('dx').onclick = () => scene?.clearSelection();
}

function showTooltip(it, pos) {
  const el = $('tooltip');
  if (!it || !pos) {
    el.hidden = true;
    return;
  }
  el.innerHTML = `<small>${it.label}</small><b>${it.full ?? it.display}${
    it.percent != null ? ` · ${it.percent}%` : ''
  }</b>${
    it.trend
      ? `<small class="${it.trend.up ? 'up' : 'down'}">${it.trend.text} ${it.trendLabel ?? ''}</small>`
      : ''
  }`;
  el.hidden = false;
  const maxX = $('view3d').clientWidth - 250;
  el.style.transform = `translate(${Math.min(pos.x + 14, maxX)}px, ${Math.max(pos.y - 60, 8)}px)`;
}

// ---------- 3D ----------
async function ensureScene() {
  if (scene) return;
  const { createDashboardScene } = await import('./scene-3d.js');
  try {
    scene = createDashboardScene({
      container: $('canvas'),
      onHover: (it, pos) => showTooltip(it, pos),
      onSelect: (it) => {
        $('tooltip').hidden = true;
        showDetail(it);
      },
    });
  } catch {
    toast('WebGL indisponível — usando o modo 2D');
    setMode('2d', false);
  }
}

function pushScene() {
  if (!scene || !groups.length) return;
  const sig = JSON.stringify(groups) + theme;
  if (sig === signature) return;
  signature = sig;
  scene.setData(groups, theme);
  $('loading').hidden = true;
}

// ---------- resumo (cartões da imagem) ----------
function renderSummary() {
  const d = derive(report);
  const r = report;
  $('summary').innerHTML = `
    <div class="sum dark">
      <div class="t">SOLICITAÇÕES ATENDIDAS · ${r.period}</div>
      <div class="big">${r.requests.total}</div>
      <div class="two"><div><b>${r.requests.rentals}</b>Locações de equipamentos</div><div><b>${r.requests.freight}</b>Fretes</div></div>
    </div>
    <div class="sum">
      <div class="t">CUSTO TOTAL · ${r.period}</div>
      <div class="big">${brl(r.total.value)}</div>
      <div class="two"><div><b>${brl(r.total.rentals)}</b>Locações de equipamentos</div><div><b>${brl(r.total.freight)}</b>Fretes</div></div>
    </div>
    <div class="sum note"><div class="ic">${d.reduction >= 0 ? '↓' : '↑'}</div><div>${summaryText(r)}</div></div>`;
}

// ---------- 2D (interface moderna: src/view2d.js) ----------
function render2D() {
  renderModern2D($('view2d'), report, groups, chooseMonth);
}

// ---------- troca de mês (clique na barra do gráfico) ----------
function chooseMonth(index) {
  if (index === report.sel) return;
  report = selectMonth(base, index);
  groups = buildGroups(report);
  $('period').textContent = report.period;
  renderSummary();
  if (mode === '3d') pushScene();
  else render2D();
  toast(`Dados de ${report.period}`);
}

// ---------- modo / tema ----------
async function setMode(next, persist = true) {
  mode = next;
  if (persist) store.set('dash-mode-v2', next);
  document
    .querySelectorAll('#seg button')
    .forEach((b) => b.classList.toggle('on', b.dataset.mode === next));
  $('view3d').hidden = next !== '3d';
  $('summary').hidden = next !== '3d';
  $('view2d').hidden = next !== '2d';
  if (next === '3d') {
    await ensureScene();
    pushScene();
  } else {
    render2D();
  }
}

document.querySelectorAll('#seg button').forEach((b) => {
  b.onclick = () => setMode(b.dataset.mode);
});
$('theme').onclick = () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  store.set('dash-theme-v2', theme);
  document.documentElement.dataset.theme = theme;
  if (mode === '3d') pushScene();
};
$('zin').onclick = () => scene?.zoom(0.7);
$('zout').onclick = () => scene?.zoom(1.4);
$('reset').onclick = () => scene?.resetView();
$('full').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else $('view3d').requestFullscreen?.();
};

// Revela/anima ao rolar: resumo e rodapé entram suavemente; a cena 3D reinicia
// a animação de entrada quando volta a aparecer na tela.
const revealObserver = new IntersectionObserver(
  (entries) =>
    entries.forEach((e) => {
      if (e.isIntersecting) e.target.classList.add('in');
      else e.target.classList.remove('in');
    }),
  { threshold: 0.15 },
);
function observeReveals() {
  document.querySelectorAll('#summary .sum, .foot > div').forEach((el, i) => {
    el.dataset.reveal = '';
    el.style.transitionDelay = `${(i % 5) * 70}ms`;
    revealObserver.observe(el);
  });
}

let stageVisible = true;
new IntersectionObserver(
  ([entry]) => {
    const now = entry.intersectionRatio >= 0.3;
    if (now && !stageVisible) scene?.replay();
    if (!entry.isIntersecting) stageVisible = false;
    else if (now) stageVisible = true;
  },
  { threshold: [0, 0.3] },
).observe($('view3d'));

(async () => {
  base = await fetchReport();
  report = selectMonth(base, base.months.length - 1);
  groups = buildGroups(report);
  $('period').textContent = report.period;
  renderSummary();
  observeReveals();
  await setMode(mode, false);
})();
