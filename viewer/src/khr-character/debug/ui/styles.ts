import { DEBUG_TOKENS, VIOLATION_BADGE } from '../tokens.ts';

const STYLE_ID = 'khrdbg-style';
let users = 0;

const rgba = (hex: string, alpha: number): string => {
  const v = parseInt(hex.slice(1), 16);
  return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${alpha})`;
};

/** Every rule is scoped under a `.khrdbg-` class, so a host page's own styles and ours never meet. */
export function debugCss(): string {
  const p = DEBUG_TOKENS.panel, c = DEBUG_TOKENS.classes;
  const classVars = Object.entries(c).map(([name, s]) => `--khrdbg-${name}-fill: ${s.fill}; --khrdbg-${name}-text: ${s.text}; --khrdbg-${name}-soft: ${rgba(s.fill, 0.16)};`).join(' ');
  return `
.khrdbg-root { ${classVars}
  --khrdbg-bg: ${rgba(p.background, p.backgroundAlpha)}; --khrdbg-surface: ${p.surface}; --khrdbg-raised: ${p.surfaceRaised};
  --khrdbg-border: ${p.border}; --khrdbg-text: ${p.textPrimary}; --khrdbg-text2: ${p.textSecondary}; --khrdbg-muted: ${p.textMuted};
  --khrdbg-accent: ${p.accent}; --khrdbg-radius: ${p.radius}px; --khrdbg-row: ${p.rowHeight}px;
  box-sizing: border-box; color: var(--khrdbg-text2); font: ${p.fontSize}px/1.45 Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  -webkit-font-smoothing: antialiased; }
.khrdbg-root *, .khrdbg-root *::before, .khrdbg-root *::after { box-sizing: border-box; }
.khrdbg-root[hidden] { display: none !important; }
.khrdbg-root :focus-visible { outline: 2px solid var(--khrdbg-accent); outline-offset: 1px; }
.khrdbg-panel { background: var(--khrdbg-bg); border: 1px solid var(--khrdbg-border); border-radius: calc(var(--khrdbg-radius) + 2px);
  box-shadow: 0 8px 24px rgba(0,0,0,.35); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); }

.khrdbg-legend { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 4px; padding: 5px 7px; }
.khrdbg-legend .khrdbg-badge { padding: 0 6px; gap: 4px; letter-spacing: .02em; }
.khrdbg-more { all: unset; cursor: pointer; height: 20px; padding: 0 7px; border-radius: 999px; border: 1px dashed var(--khrdbg-border); color: var(--khrdbg-muted); font-size: ${p.fontSizeSmall}px; }
.khrdbg-more:hover, .khrdbg-more:focus-visible { color: var(--khrdbg-text); border-color: var(--khrdbg-muted); }
.khrdbg-chip[hidden] { display: none; }
.khrdbg-legend-title { font-size: ${p.fontSizeSmall}px; text-transform: uppercase; letter-spacing: .06em; color: var(--khrdbg-muted); margin-right: 2px; }
.khrdbg-legend-hint { font-size: ${p.fontSizeSmall}px; color: var(--khrdbg-muted); margin-left: 4px; }
.khrdbg-chip { all: unset; display: inline-flex; align-items: center; cursor: pointer; border-radius: 999px; transition: opacity 120ms ease, transform 120ms ease; }
.khrdbg-chip:hover { transform: translateY(-1px); }
.khrdbg-chip:focus-visible { outline: 2px solid var(--khrdbg-accent); outline-offset: 2px; }
.khrdbg-chip[aria-pressed="false"].khrdbg-dimmed { opacity: .35; }

.khrdbg-badge { display: inline-flex; align-items: center; gap: 5px; height: 20px; padding: 0 7px; border-radius: 999px; white-space: nowrap;
  font-size: ${p.fontSizeSmall}px; font-weight: 600; letter-spacing: .03em; border: 1px solid; vertical-align: middle; }
${['file', 'specCalc', 'derived', 'policy', 'warning', 'absent', 'host'].map((n) => `.khrdbg-badge-${n} { color: var(--khrdbg-${n}-text); border-color: var(--khrdbg-${n}-fill); background: var(--khrdbg-${n}-soft); }`).join('\n')}
.khrdbg-badge-specCalc { font-style: italic; border-style: dashed; background: transparent; }
.khrdbg-badge-warning { background: transparent; }
.khrdbg-badge-absent { font-style: italic; border-style: dotted; background: transparent; font-weight: 500; }
.khrdbg-badge-host { border-style: dotted; background: transparent; font-weight: 500; }
.khrdbg-badge-violation { color: ${VIOLATION_BADGE.text}; background: ${VIOLATION_BADGE.background}; border-color: ${VIOLATION_BADGE.border}; font-weight: 700; }
.khrdbg-shape { display: inline-block; flex: none; width: 9px; height: 9px; background: currentColor; }
.khrdbg-shape-circle { border-radius: 50%; }
.khrdbg-shape-dashed-circle { border-radius: 50%; background: transparent; border: 1.5px dashed currentColor; }
.khrdbg-shape-square { border-radius: 1px; }
.khrdbg-shape-outlined-square { background: transparent; border: 1.5px solid currentColor; }
.khrdbg-shape-triangle { clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.khrdbg-shape-octagon { clip-path: polygon(30% 0, 70% 0, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0 70%, 0 30%); }
.khrdbg-shape-none { display: none; }
.khrdbg-root[data-khrdbg-focus] [data-khrdbg-class] { transition: opacity 120ms ease; }
${Object.keys(c).map((n) => `.khrdbg-root[data-khrdbg-focus="${n}"] [data-khrdbg-class]:not([data-khrdbg-class="${n}"]):not(.khrdbg-chip) { opacity: .25; }`).join('\n')}

.khrdbg-inspector { display: flex; flex-direction: column; min-height: 0; height: 100%; overflow: hidden; }
.khrdbg-head { display: flex; align-items: center; gap: 8px; padding: 10px 12px 0; }
.khrdbg-title { margin: 0; font-size: 13px; font-weight: 650; color: var(--khrdbg-text); }
.khrdbg-file { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--khrdbg-muted); font: 11px ui-monospace, SFMono-Regular, Menlo, monospace; }
.khrdbg-tabs { display: flex; gap: 2px; padding: 8px 8px 0; border-bottom: 1px solid var(--khrdbg-border); overflow-x: auto; scrollbar-width: none; }
.khrdbg-tab { all: unset; position: relative; padding: 6px 9px 8px; border-radius: 6px 6px 0 0; cursor: pointer; color: var(--khrdbg-muted); font-size: 12px; font-weight: 600; white-space: nowrap; }
.khrdbg-tab:hover { color: var(--khrdbg-text); background: rgba(255,255,255,.04); }
.khrdbg-tab:focus-visible { outline: 2px solid var(--khrdbg-accent); outline-offset: -2px; }
.khrdbg-tab[aria-selected="true"] { color: var(--khrdbg-text); }
.khrdbg-tab[aria-selected="true"]::after { content: ''; position: absolute; left: 8px; right: 8px; bottom: -1px; height: 2px; border-radius: 2px; background: var(--khrdbg-accent); }
.khrdbg-count { display: inline-block; min-width: 16px; margin-left: 5px; padding: 0 5px; border-radius: 999px; background: var(--khrdbg-raised); color: var(--khrdbg-text2); font-size: 10px; line-height: 16px; text-align: center; }
.khrdbg-count-alert { background: var(--khrdbg-violation-fill); color: #fff; }
.khrdbg-body { flex: 1; min-height: 0; overflow: auto; padding: 4px 12px 14px; scrollbar-width: thin; scrollbar-color: var(--khrdbg-border) transparent; }
.khrdbg-section { margin-top: 12px; }
.khrdbg-h3 { margin: 0 0 2px; font-size: 11px; font-weight: 650; text-transform: uppercase; letter-spacing: .07em; color: var(--khrdbg-text); }
.khrdbg-what { margin: 0 0 8px; font-size: 11.5px; color: var(--khrdbg-muted); }
.khrdbg-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; padding: 5px 0; border-top: 1px solid rgba(255,255,255,.04); }
.khrdbg-row:first-of-type { border-top: 0; }
.khrdbg-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.khrdbg-chain { margin-top: 8px; }
.khrdbg-source { display: block; width: fit-content; margin-top: 3px; }
.khrdbg-chain td .khrdbg-mono + .khrdbg-mono { margin-left: 4px; }
.khrdbg-mono { font: 11px ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--khrdbg-text); background: var(--khrdbg-raised); padding: 1px 4px; border-radius: 3px; }
.khrdbg-muted { color: var(--khrdbg-muted); }
.khrdbg-ref { font: 10.5px ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--khrdbg-muted); overflow-wrap: anywhere; min-width: 0; }
.khrdbg-hint-keys { font-size: 10.5px; color: var(--khrdbg-muted); white-space: nowrap; }
.khrdbg-file-value { color: var(--khrdbg-file-text); }
.khrdbg-table-wrap { max-height: 340px; overflow: auto; border: 1px solid var(--khrdbg-border); border-radius: 6px; scrollbar-width: thin; }
.khrdbg-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12px; }
.khrdbg-table th { position: sticky; top: 0; z-index: 1; background: var(--khrdbg-raised); color: var(--khrdbg-muted); font-size: 10.5px; font-weight: 600;
  text-transform: uppercase; letter-spacing: .05em; text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--khrdbg-border); }
.khrdbg-table td { padding: 5px 8px; border-bottom: 1px solid rgba(255,255,255,.04); vertical-align: top; color: var(--khrdbg-text2); }
.khrdbg-table tbody tr:hover td { background: rgba(255,255,255,.03); }
.khrdbg-table tbody tr:last-child td { border-bottom: 0; }
.khrdbg-compact td { padding: 3px 8px; }
.khrdbg-card { margin-top: 8px; padding: 8px 10px; border-radius: 6px; background: var(--khrdbg-surface); border: 1px solid var(--khrdbg-border); }
.khrdbg-card-warning { border-color: var(--khrdbg-warning-fill); }
.khrdbg-card-violation { border-color: var(--khrdbg-violation-fill); background: var(--khrdbg-violation-soft); }
.khrdbg-card p { margin: 4px 0 0; }
.khrdbg-partition { display: flex; height: 10px; margin: 6px 0; border-radius: 5px; overflow: hidden; background: var(--khrdbg-raised); }
.khrdbg-partition > span { display: block; height: 100%; min-width: 2px; }
.khrdbg-seg-expression { background: var(--khrdbg-file-fill); }
.khrdbg-seg-pose { background: var(--khrdbg-file-text); }
.khrdbg-seg-other { background: var(--khrdbg-absent-fill); }
.khrdbg-legend-inline { display: flex; flex-wrap: wrap; gap: 10px; font-size: 11.5px; }
.khrdbg-legend-inline i { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 5px; vertical-align: 0; }
.khrdbg-details { margin-top: 6px; }
.khrdbg-details > summary { cursor: pointer; color: var(--khrdbg-text2); font-size: 12px; padding: 3px 0; }
.khrdbg-details > summary:hover { color: var(--khrdbg-text); }
.khrdbg-tree { font: 11.5px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--khrdbg-text2); }
.khrdbg-tree details { margin-left: 12px; }
.khrdbg-tree summary { cursor: pointer; list-style: none; }
.khrdbg-tree summary::-webkit-details-marker { display: none; }
.khrdbg-tree summary::before { content: '▸'; display: inline-block; width: 12px; color: var(--khrdbg-muted); transition: transform 100ms; }
.khrdbg-tree details[open] > summary::before { transform: rotate(90deg); }
.khrdbg-tree-leaf { margin-left: 24px; }
.khrdbg-key { color: var(--khrdbg-text); }
.khrdbg-val { color: var(--khrdbg-file-text); }
.khrdbg-copy { all: unset; cursor: pointer; margin-left: 6px; padding: 0 5px; border-radius: 3px; font-size: 10px; color: var(--khrdbg-muted); border: 1px solid transparent; }
.khrdbg-copy:hover, .khrdbg-copy:focus-visible { color: var(--khrdbg-text); border-color: var(--khrdbg-border); }
.khrdbg-button { all: unset; cursor: pointer; padding: 3px 9px; border-radius: 6px; border: 1px solid var(--khrdbg-border); background: var(--khrdbg-raised); color: var(--khrdbg-text); font-size: 11.5px; }
.khrdbg-button:hover { border-color: #4a5262; }
.khrdbg-button:focus-visible { outline: 2px solid var(--khrdbg-accent); outline-offset: 1px; }
.khrdbg-button[aria-pressed="true"] { border-color: var(--khrdbg-accent); background: rgba(86,180,233,.14); }
.khrdbg-input { all: unset; box-sizing: border-box; height: 26px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--khrdbg-border); background: var(--khrdbg-surface); color: var(--khrdbg-text); font-size: 12px; }
.khrdbg-input:focus-visible { border-color: var(--khrdbg-accent); outline: none; }
.khrdbg-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 6px 0; }
.khrdbg-item { display: grid; grid-template-columns: auto 1fr; gap: 3px 10px; align-items: start; padding: 7px 2px; border-top: 1px solid rgba(255,255,255,.05); }
.khrdbg-item:first-of-type { border-top: 0; }
.khrdbg-item > .khrdbg-badge { margin-top: 1px; }
.khrdbg-item-main { min-width: 0; }
.khrdbg-item-title { color: var(--khrdbg-text); font-size: 12.5px; }
.khrdbg-item-title strong { font-weight: 600; }
.khrdbg-item-detail { color: var(--khrdbg-text2); font-size: 12px; overflow-wrap: anywhere; }
.khrdbg-item-refs { display: flex; flex-wrap: wrap; gap: 2px 10px; margin-top: 2px; }
.khrdbg-list { border: 1px solid var(--khrdbg-border); border-radius: 6px; padding: 0 8px; background: rgba(255,255,255,.015); }
.khrdbg-tall { max-height: 300px; }
.khrdbg-toolbar input[type="search"] { flex: 1 1 230px; min-width: 230px; }
.khrdbg-click { cursor: pointer; }
.khrdbg-click:focus-visible td { outline: none; background: rgba(86,180,233,.12); }
.khrdbg-selected td { background: rgba(86,180,233,.10) !important; }
.khrdbg-name { max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--khrdbg-text); }
.khrdbg-num { font-variant-numeric: tabular-nums; text-align: right; }
.khrdbg-spec { color: var(--khrdbg-specCalc-text); font-style: italic; }
.khrdbg-derived { color: var(--khrdbg-derived-text); }
.khrdbg-kinds { display: inline-flex; gap: 2px; }
.khrdbg-kind { display: inline-block; width: 15px; height: 15px; border-radius: 3px; text-align: center; line-height: 15px; font-size: 9.5px; font-weight: 700; color: var(--khrdbg-file-text); background: var(--khrdbg-file-soft); }
.khrdbg-bar { position: relative; display: inline-block; width: 70px; height: 10px; vertical-align: middle; border-radius: 3px; background: rgba(255,255,255,.05); }
.khrdbg-bar-u { position: absolute; inset: 0 auto 0 0; width: 0; border: 1.5px solid var(--khrdbg-policy-fill); border-radius: 3px; }
.khrdbg-bar-v { position: absolute; top: 3px; bottom: 3px; left: 0; width: 0; background: var(--khrdbg-specCalc-text); border-radius: 2px; }
.khrdbg-bar-num { display: inline-block; min-width: 34px; margin-left: 6px; font: 10.5px ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--khrdbg-muted); }
.khrdbg-uv { white-space: nowrap; }
.khrdbg-bar-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 4px 0 6px; font-size: 11px; }
.khrdbg-bar-key { display: inline-flex; align-items: center; gap: 5px; color: var(--khrdbg-text2); }
.khrdbg-bar-key i { display: inline-block; width: 16px; height: 8px; border-radius: 2px; }
.khrdbg-key-u { border: 1.5px solid var(--khrdbg-policy-fill); }
.khrdbg-key-v { background: var(--khrdbg-specCalc-text); }
.khrdbg-graph { display: block; margin: 4px 0 8px; background: rgba(255,255,255,.015); border: 1px solid var(--khrdbg-border); border-radius: 6px; }
.khrdbg-edge { stroke: var(--khrdbg-file-fill); stroke-width: 1; opacity: .55; }
.khrdbg-edge-live { opacity: 1; stroke: var(--khrdbg-file-text); }
.khrdbg-edge-label { fill: var(--khrdbg-muted); font: 9.5px ui-monospace, SFMono-Regular, Menlo, monospace; }
.khrdbg-node { fill: var(--khrdbg-file-fill); }
.khrdbg-node-target { fill: var(--khrdbg-specCalc-text); }
.khrdbg-node-label { fill: var(--khrdbg-text2); font: 10.5px ui-monospace, SFMono-Regular, Menlo, monospace; }
.khrdbg-range { width: 120px; accent-color: var(--khrdbg-policy-fill); vertical-align: middle; }
.khrdbg-fan { padding: 6px 0; border-top: 1px solid rgba(255,255,255,.05); }
.khrdbg-fan:first-of-type { border-top: 0; }
.khrdbg-fan-key { display: flex; align-items: center; gap: 8px; color: var(--khrdbg-text); }
.khrdbg-fan-key strong { min-width: 80px; font-weight: 600; }
.khrdbg-fan-sources { margin: 2px 0 0 12px; font-size: 11.5px; color: var(--khrdbg-text2); }
.khrdbg-moves { margin-top: 4px; font-size: 11.5px; }
.khrdbg-hint { margin-top: 10px; padding: 8px 10px 4px; border: 1px solid var(--khrdbg-border); border-radius: 8px; background: rgba(255,255,255,.015); }
.khrdbg-hint-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; color: var(--khrdbg-text); margin-bottom: 4px; }
.khrdbg-hint .khrdbg-list { border: 0; padding: 0; background: none; }
.khrdbg-star { color: var(--khrdbg-specCalc-text); font-size: 11.5px; font-style: italic; }
.khrdbg-button:disabled { opacity: .45; cursor: default; }
.khrdbg-label { padding: 1px 6px; border-radius: 4px; border: 1px solid ${c.file.text}; background: rgba(0,0,0,.72); color: ${c.file.text};
  font: 600 10.5px/16px ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; pointer-events: none; transform: translateX(6px); }
.khrdbg-label-derived { border-color: ${c.derived.text}; color: ${c.derived.text}; border-radius: 1px; }
.khrdbg-label-file { border-style: solid; font-weight: 500; opacity: .92; }
.khrdbg-label-quiet { border-style: dashed; font-weight: 500; font-style: italic; }
.khrdbg-banner { margin: 8px 0; padding: 6px 9px; border-radius: 6px; font-size: 11.5px; color: var(--khrdbg-text); background: var(--khrdbg-policy-soft); border-left: 3px solid var(--khrdbg-policy-fill); }
`;
}

export function acquireDebugStyle(): void {
  users++;
  if (document.getElementById(STYLE_ID) != null) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = debugCss();
  document.head.append(style);
}

export function releaseDebugStyle(): void {
  users = Math.max(0, users - 1);
  if (users === 0) document.getElementById(STYLE_ID)?.remove();
}
