import { brl, compact, derive, summaryText } from './data.js';

const NS = 'http://www.w3.org/2000/svg';
const pctText = (v, d = 1) =>
  `${Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })}%`;

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- gráfico de barras (SVG) ----------
function barChart(items) {
  const W = 680;
  const H = 300;
  const padL = 62;
  const padR = 16;
  const padT = 34;
  const padB = 44;
  const values = items.map((i) => i.value);
  const min = Math.floor((Math.min(...values) - 10000) / 10000) * 10000;
  const max = Math.ceil((Math.max(...values) + 5000) / 10000) * 10000;
  const y = (v) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
  const slot = (W - padL - padR) / items.length;
  const bw = Math.min(70, slot * 0.58);

  const ticks = [];
  for (let t = min; t <= max; t += 10000) ticks.push(t);

  const grid = ticks
    .map(
      (t) =>
        `<line x1="${padL}" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}" class="m-grid-line"/>
         <text x="${padL - 10}" y="${y(t) + 4}" text-anchor="end" class="m-axis">${(t / 1000).toLocaleString('pt-BR')} mil</text>`,
    )
    .join('');

  const bars = items
    .map((it, i) => {
      const x = padL + slot * i + (slot - bw) / 2;
      const top = y(it.value);
      const h = H - padB - top;
      const last = !!it.selected;
      const tr = it.trend
        ? `<g class="m-chip ${it.trend.up ? 'good' : 'bad'}" transform="translate(${x + bw / 2},${top - 34})">
             <rect x="-30" y="-11" width="60" height="22" rx="11"/><text y="4" text-anchor="middle">${it.trend.text}</text></g>`
        : '';
      return `<g class="m-bar-g${it.selectable ? ' sel-able' : ''}" ${it.selectable ? `data-month="${it.monthIndex}"` : ''} data-tip="${it.label}|${it.full}|${it.trend ? `${it.trend.text} ${it.trendLabel}` : ''}">
        <rect class="m-bar ${last ? 'last' : ''}" x="${x}" y="${top}" width="${bw}" height="${h}" rx="9"
          style="--d:${i * 600}ms;transform-origin:${x + bw / 2}px ${H - padB}px;fill:url(#g${last ? 'Last' : 'Bar'})"/>
        <text x="${x + bw / 2}" y="${top - 8}" text-anchor="middle" class="m-val">${compact(it.value).replace('R$ ', '')}</text>
        ${tr}
        <text x="${x + bw / 2}" y="${H - padB + 20}" text-anchor="middle" class="m-xl">${it.label.replace('/2026', '')}</text>
      </g>`;
    })
    .join('');

  return `<svg viewBox="0 0 ${W} ${H}" class="m-svg" role="img" aria-label="Evolução do custo total">
    <defs>
      <linearGradient id="gBar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5aa9ff"/><stop offset="1" stop-color="#1e5bd8"/></linearGradient>
      <linearGradient id="gLast" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2dd4d4"/><stop offset="1" stop-color="#0891b2"/></linearGradient>
    </defs>${grid}${bars}</svg>`;
}

// ---------- rosca (SVG) ----------
function donut(items, centerTop, centerSub) {
  const R = 58;
  const C = 2 * Math.PI * R;
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  let acc = 0;
  const segs = items
    .map((it, i) => {
      const len = (it.value / total) * C;
      const gap = items.length > 1 ? 3 : 0;
      const dash = Math.max(len - gap, 0);
      const html = `<circle class="m-seg" cx="80" cy="80" r="${R}" fill="none" stroke="${it.color}" stroke-width="20"
        stroke-dasharray="0 ${C}" data-dash="${dash} ${C - dash}" stroke-dashoffset="${-acc}" style="--d:${i * 900}ms"
        data-tip="${it.label}|${it.full ?? it.display}|${it.percent ?? 0}% do total"/>`;
      acc += len;
      return html;
    })
    .join('');
  return `<svg viewBox="0 0 160 160" class="m-donut" role="img">
    <circle cx="80" cy="80" r="${R}" fill="none" class="m-track" stroke-width="20"/>
    <g transform="rotate(-90 80 80)">${segs}</g>
    <text x="80" y="78" text-anchor="middle" class="m-dc">${centerTop}</text>
    <text x="80" y="96" text-anchor="middle" class="m-ds">${centerSub}</text></svg>`;
}

const legend = (items) =>
  `<ul class="m-legend">${items
    .map(
      (i) =>
        `<li><i style="background:${i.color}"></i><span>${i.label}</span><b>${i.full ?? i.display}</b><em>${i.percent ?? 0}%</em></li>`,
    )
    .join('')}</ul>`;

const spark = (values, color) => {
  const w = 120;
  const h = 36;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pts = values
    .map((v, i) => `${(i / (values.length - 1)) * w},${h - 4 - ((v - min) / (max - min || 1)) * (h - 8)}`)
    .join(' ');
  const last = pts.split(' ').pop().split(',');
  return `<svg viewBox="0 0 ${w} ${h}" class="m-spark"><polyline pathLength="1" points="${pts}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${last[0]}" cy="${last[1]}" r="4" fill="${color}"/></svg>`;
};

// ---------- animações ----------
function countUp(el, to, format) {
  if (reduceMotion) {
    el.textContent = format(to);
    return;
  }
  const t0 = performance.now();
  const dur = 6000;
  const step = (t) => {
    const p = Math.min((t - t0) / dur, 1);
    const e = 1 - (1 - p) ** 3;
    el.textContent = format(to * e);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

let tipEl = null;
let observer = null;
function bindTips(root) {
  if (!tipEl) {
    tipEl = document.createElement('div');
    tipEl.className = 'm-tip';
    tipEl.hidden = true;
    document.body.appendChild(tipEl);
  }
  root.querySelectorAll('[data-tip]').forEach((el) => {
    el.addEventListener('mousemove', (e) => {
      const [a, b, c] = el.dataset.tip.split('|');
      tipEl.innerHTML = `<small>${a}</small><b>${b}</b>${c ? `<small>${c}</small>` : ''}`;
      tipEl.hidden = false;
      tipEl.style.transform = `translate(${e.clientX + 14}px, ${e.clientY - 12}px)`;
    });
    el.addEventListener('mouseleave', () => {
      tipEl.hidden = true;
    });
  });
}

// ---------- tela ----------
export function render2D(container, report, groups, onMonth) {
  const d = derive(report);
  const cost = groups.find((g) => g.id === 'cost').items;
  const works = groups.find((g) => g.id === 'works').items;
  const requests = groups.find((g) => g.id === 'requests').items;
  const total = groups.find((g) => g.id === 'total').items;
  const r = report;
  const maxWork = Math.max(...works.map((w) => w.value));
  const mom = cost[d.sel].trend;
  const rq = r.requests;

  container.innerHTML = `
  <div class="m-wrap">
    <div class="m-kpis">
      <article class="m-card m-hero blue">
        <span class="m-k">Custo total · ${r.period}</span>
        <strong class="m-num" data-count="${r.total.value}" data-kind="brl">${brl(r.total.value)}</strong>
        <div class="m-row">
          ${mom ? `<span class="m-badge ${mom.up ? 'good' : 'bad'}">${mom.text}</span><small>vs ${d.prev.label.split('/')[0].toLowerCase()}</small>` : ''}
          ${spark(r.months.map((m) => m.value), '#7dd3fc')}
        </div>
      </article>

      <article class="m-card m-hero navy">
        <span class="m-k">Solicitações atendidas</span>
        <strong class="m-num" data-count="${rq.total}" data-kind="int">${rq.total}</strong>
        <div class="m-seg-bar"><i style="--w:${(rq.rentals / rq.total) * 100}%"></i><i class="b" style="--w:${(rq.freight / rq.total) * 100}%"></i></div>
        <div class="m-split"><span><b>${rq.rentals}</b> locações</span><span><b>${rq.freight}</b> fretes</span></div>
      </article>

      <article class="m-card m-hero teal">
        <span class="m-k">Redução ${d.first.short.toLowerCase()} → ${d.last.short.toLowerCase()}</span>
        <strong class="m-num" data-count="${Math.abs(d.reductionPct)}" data-kind="pct">${pctText(d.reductionPct)}</strong>
        <p>${summaryText(r)}</p>
      </article>
    </div>

    <div class="m-main">
      <article class="m-card m-chart">
        <header><h2>Evolução do custo total</h2><span>Locações e fretes · eixo a partir de R$ ${(
          Math.floor((Math.min(...cost.map((c) => c.value)) - 10000) / 10000) * 10
        ).toLocaleString('pt-BR')} mil</span></header>
        ${barChart(cost)}
      </article>

      <article class="m-card">
        <header><h2>Custo por tipo</h2><span>${r.period}</span></header>
        <div class="m-dwrap">${donut(total, compact(r.total.value).replace('R$ ', ''), 'total')}</div>
        ${legend(total)}
      </article>
    </div>

    <div class="m-main two">
      <article class="m-card">
        <header><h2>Obras com maior custo</h2><span>Locação · ${r.worksPeriod ?? r.period}</span></header>
        <ol class="m-rank">${works
          .map(
            (w, i) => `<li data-tip="${w.label}|${w.full}|${w.sub}">
              <span class="m-pos">${i + 1}</span>
              <div class="m-rk"><div class="m-rt"><span>${w.label}</span><b>${w.full}</b></div>
                <div class="m-pbar"><i style="--w:${(w.value / maxWork) * 100}%;--d:${i * 600}ms"></i></div></div></li>`,
          )
          .join('')}</ol>
      </article>

      <article class="m-card">
        <header><h2>Solicitações por tipo</h2><span>${r.period}</span></header>
        <div class="m-dwrap">${donut(requests, String(rq.total), 'atendidas')}</div>
        ${legend(requests)}
      </article>
    </div>
  </div>`;

  // Animação por visibilidade: cada cartão anima ao entrar na tela (carregar ou
  // rolar) e repete se sair e voltar.
  const fmts = { brl, int: (x) => String(Math.round(x)), pct: (x) => pctText(x) };
  const enter = (card) => {
    if (card.classList.contains('in')) return;
    card.classList.add('in');
    card.querySelectorAll('.m-seg').forEach((seg) => {
      seg.setAttribute('stroke-dasharray', seg.dataset.dash);
    });
    card.querySelectorAll('[data-count]').forEach((el) => {
      countUp(el, Number(el.dataset.count), fmts[el.dataset.kind]);
    });
  };
  const leave = (card) => {
    if (!card.classList.contains('in')) return;
    card.classList.remove('in');
    card.querySelectorAll('.m-seg').forEach((seg) => {
      seg.setAttribute('stroke-dasharray', `0 ${seg.dataset.dash.split(' ')[1]}`);
    });
  };

  observer?.disconnect();
  const cards = [...container.querySelectorAll('.m-card')];
  cards.forEach((c, i) => c.style.setProperty('--i', i));
  observer = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting && e.intersectionRatio >= 0.15) enter(e.target);
        else if (!e.isIntersecting) leave(e.target);
      }),
    { threshold: [0, 0.15] },
  );
  cards.forEach((c) => observer.observe(c));
  bindTips(container);
  container.querySelectorAll('[data-month]').forEach((g) => {
    g.addEventListener('click', () => onMonth?.(Number(g.dataset.month)));
  });
}
