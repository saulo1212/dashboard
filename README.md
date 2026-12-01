# Locações e Fretes 3D · Outubro/2026

Versão 3D (three.js) do painel "Resultado – Locações e Fretes" (imagem
`WhatsApp Image 2026-11-30 at 21.30.36.jpeg`). Cada dado é um objeto clicável/hover.

## Rodar
```
npm install
npm run dev      # http://localhost:5174
npm run build
```

## Dados
Tudo vem de `REPORT` em `src/data.js` (meses, solicitações, custo total, obras). Para atualizar o
mês ou ligar a uma API/planilha, troque `REPORT`/`fetchReport()`. Os totais de redução e variação
(jun→out e set→out) são CALCULADOS dos valores, não digitados.

## Estrutura
- `src/scene-3d.js` — motor da cena (colunas, roscas, câmera, interação)
- `src/data.js` — dados, formatação e montagem dos grupos
- `src/main.js` — interface (3D/2D, tema, tooltip, detalhe, resumo)
