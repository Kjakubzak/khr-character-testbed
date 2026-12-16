import { legendItems, type DebugClass, type DebugTool } from '../tokens.ts';
import { badge, h } from './dom.ts';

export function buildLegend(tool: DebugTool, hint: string | undefined, onFocus: (cls: DebugClass | null) => void): { element: HTMLElement; setFocus(cls: DebugClass | null): void } {
  const chips = legendItems(tool).map((item) => {
    const chip = h('button', { class: 'khrdbg-chip', type: 'button', title: `${item.legend}. Click to show only this class.`, 'aria-pressed': 'false' }, badge(item.cls, tool));
    chip.addEventListener('click', () => onFocus(chip.getAttribute('aria-pressed') === 'true' ? null : item.cls));
    return { chip, cls: item.cls };
  });
  const element = h('div', { class: 'khrdbg-root khrdbg-panel khrdbg-legend', role: 'toolbar', 'aria-label': 'Debug legend' },
    h('span', { class: 'khrdbg-legend-title' }, 'Legend'), ...chips.map((c) => c.chip), hint ? h('span', { class: 'khrdbg-legend-hint' }, hint) : null);
  return {
    element,
    setFocus(cls) {
      for (const c of chips) {
        c.chip.setAttribute('aria-pressed', String(c.cls === cls));
        c.chip.classList.toggle('khrdbg-dimmed', cls != null && c.cls !== cls);
      }
    },
  };
}
