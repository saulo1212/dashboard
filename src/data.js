// Dados do painel "Resultado – Locações e Fretes · Outubro/2026" (C2JA Holding),
// conforme a imagem WhatsApp Image 2026-11-30 at 21.30.36.
// Para ligar a uma API/planilha, troque `REPORT` (ou `fetchReport`) por dados reais.

export const REPORT = {
  months: [
    { label: 'Junho/2026', short: 'Jun', value: 439814.15 },
    { label: 'Julho/2026', short: 'Jul', value: 429087.7 },
    { label: 'Agosto/2026', short: 'Ago', value: 418962.13 },
    { label: 'Setembro/2026', short: 'Set', value: 416092.13 },
    { label: 'Outubro/2026', short: 'Out', value: 422950.45 },
    { label: 'Novembro/2026', short: 'Nov', value: 402879.12 },
  ],
  // Detalhamento por mês (só os meses com dados completos podem ser selecionados).
  details: {
    Out: {
      requests: { total: 222, rentals: 203, freight: 19 },
      total: { value: 422950.45, rentals: 362921.69, freight: 60028.76 },
      works: [
        { name: 'Obra 406 – P.M. Nova Lima', value: 48415.24 },
        { name: 'Obra 422 – P.M. São Gonçalo do Abaeté', value: 45261.75 },
        { name: 'Obra 425 – P.M. Conceição do Mato Dentro', value: 43522.05 },
      ],
    },
    Nov: {
      requests: { total: 243, rentals: 207, freight: 36 },
      // Locação informada: 349.435,69; frete = total − locação.
      total: { value: 402879.12, rentals: 349435.69, freight: 53443.43 },
      works: [
        { name: 'Obra 425 – Conceição do Mato Dentro', value: 54592.06 },
        { name: 'Obra 406 – Nova Lima', value: 53869.03 },
        { name: 'Obra 468 – Lavras', value: 41201.91 },
      ],
    },
  },
};

// Monta o relatório de um mês específico (índice em `months`).
export function selectMonth(base, index) {
  const m = base.months[index];
  const det = base.details[m.short];
  const wFrom = det.worksFrom ?? m.short;
  const wMonth = base.months.find((x) => x.short === wFrom);
  return {
    months: base.months,
    details: base.details,
    sel: index,
    period: m.label,
    requests: det.requests,
    total: det.total,
    works: det.works ?? base.details[wFrom].works,
    worksPeriod: wMonth.label,
  };
}

export async function fetchReport() {
  return REPORT;
}

// ---------- formatação ----------
export const brl = (v) =>
  `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const compact = (v) =>
  `R$ ${(v / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mil`;

const pct = (v, digits = 1) =>
  `${Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;

// ---------- indicadores derivados (calculados dos dados, não digitados) ----------
export function derive(report) {
  const first = report.months[0];
  const sel = report.sel ?? report.months.length - 1;
  const last = report.months[sel];
  const prev = report.months[sel - 1];
  const fromFirst = first.value - last.value; // redução jun → out
  const fromPrev = last.value - prev.value; // variação set → out
  return {
    sel,
    first,
    last,
    prev,
    reduction: fromFirst,
    reductionPct: (fromFirst / first.value) * 100,
    vsPrev: fromPrev,
    vsPrevPct: (fromPrev / prev.value) * 100,
  };
}

export function summaryText(report) {
  const d = derive(report);
  const a = `Redução de ${brl(d.reduction)} entre ${d.first.label.split('/')[0].toLowerCase()} e ${report.period.split('/')[0].toLowerCase()}`;
  const dir = d.vsPrev >= 0 ? 'aumento' : 'redução';
  return `${a}, equivalente a ${pct(d.reductionPct)}. Em relação a ${d.prev.label.split('/')[0].toLowerCase()}, houve ${dir} de ${brl(
    Math.abs(d.vsPrev),
  )} (${pct(d.vsPrevPct)}).`;
}

// ---------- grupos da cena 3D ----------
// Em custo, queda é BOM: `trend.up` indica "melhorou" (cor verde) e a seta mostra
// a direção real do valor.
const trendMoM = (cur, prev) => {
  if (!prev) return null;
  const change = ((cur - prev) / prev) * 100;
  return {
    up: change <= 0,
    value: change,
    text: `${change >= 0 ? '▲ +' : '▼ -'}${pct(change)}`,
  };
};

const MONTH_COLORS = ['#4A9BE8', '#3C8BE0', '#1E78E6', '#0B3B7A', '#0E8FA0', '#14B8C4'];

export function buildGroups(report) {
  const sharePct = (v, total) => Math.round((v / total) * 100);
  const t = report.total;
  const rq = report.requests;

  return [
    {
      id: 'cost',
      title: 'Evolução do custo total · Locações e fretes',
      kind: 'bars',
      shape: 'box',
      items: report.months.map((m, i) => ({
        id: `m-${m.short}`,
        label: m.label,
        value: m.value,
        display: compact(m.value),
        full: brl(m.value),
        color: MONTH_COLORS[i],
        trend: trendMoM(m.value, report.months[i - 1]?.value),
        monthIndex: i,
        selectable: !!report.details[m.short],
        selected: i === (report.sel ?? report.months.length - 1),
        trendLabel: 'vs mês anterior',
        sub: 'Custo total de locações e fretes',
      })),
    },
    {
      id: 'works',
      title: `Obras com maior custo · Locação · ${report.worksPeriod ?? report.period}`,
      kind: 'bars',
      shape: 'hex',
      items: report.works.map((w, i) => ({
        id: `w-${i}`,
        label: w.name,
        value: w.value,
        display: compact(w.value),
        full: brl(w.value),
        color: ['#00AEEF', '#1E88D8', '#0B5FA8'][i],
        sub: `${i + 1}º maior custo em locação`,
      })),
    },
    {
      id: 'requests',
      title: `Solicitações atendidas · ${report.period}`,
      kind: 'donut',
      centerValue: String(rq.total),
      items: [
        {
          id: 'rq-rent',
          label: 'Locações de equipamentos',
          value: rq.rentals,
          display: String(rq.rentals),
          full: `${rq.rentals} locações`,
          color: '#0B3B7A',
          percent: sharePct(rq.rentals, rq.total),
          sub: `de ${rq.total} solicitações atendidas`,
        },
        {
          id: 'rq-freight',
          label: 'Fretes',
          value: rq.freight,
          display: String(rq.freight),
          full: `${rq.freight} fretes`,
          color: '#4A9BE8',
          percent: sharePct(rq.freight, rq.total),
          sub: `de ${rq.total} solicitações atendidas`,
        },
      ],
    },
    {
      id: 'total',
      title: `Custo total · ${report.period}`,
      kind: 'donut',
      centerValue: compact(t.value),
      items: [
        {
          id: 't-rent',
          label: 'Locações de equipamentos',
          value: t.rentals,
          display: compact(t.rentals),
          full: brl(t.rentals),
          color: '#1E78E6',
          percent: sharePct(t.rentals, t.value),
          sub: `de ${brl(t.value)} no mês`,
        },
        {
          id: 't-freight',
          label: 'Fretes',
          value: t.freight,
          display: compact(t.freight),
          full: brl(t.freight),
          color: '#14B8C4',
          percent: sharePct(t.freight, t.value),
          sub: `de ${brl(t.value)} no mês`,
        },
      ],
    },
  ];
}
