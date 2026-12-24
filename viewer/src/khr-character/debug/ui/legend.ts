import { legendItems, type DebugClass, type DebugTool } from '../tokens.ts';
import { badge, h } from './dom.ts';

export function buildLegend(tool: DebugTool, hint: string | undefined, onFocus: (cls: DebugClass | null) => void): { element: HTMLElement; setFocus(cls: DebugClass | null): void } {
  // n/a and HOST-DEFINED sit behind "+2" so the strip stays one row in a 1200 px window.
  const folded: DebugClass[] = ['absent', 'host'];
  const chips = legendItems(tool).map((item) => {
    const chip = h('button', { class: 'khrdbg-chip', type: 'button', title: `${item.legend}. Click to show only this class.`, 'aria-pressed': 'false', hidden: folded.includes(item.cls) }, badge(item.cls, tool));
    chip.addEventListener('click', () => onFocus(chip.getAttribute('aria-pressed') === 'true' ? null : item.cls));
    return { chip, cls: item.cls };
  });
  const more = h('button', { class: 'khrdbg-more', type: 'button', 'aria-expanded': 'false', title: 'Show the n/a and HOST-DEFINED classes' }, `+${folded.length}`);
  more.addEventListener('click', () => {
    const open = more.getAttribute('aria-expanded') !== 'true';
    more.setAttribute('aria-expanded', String(open));
    more.textContent = open ? '−' : `+${folded.length}`;
    for (const c of chips) if (folded.includes(c.cls)) c.chip.hidden = !open;
  });
  const element = h('div', { class: 'khrdbg-root khrdbg-panel khrdbg-legend', role: 'toolbar', 'aria-label': 'Debug legend', title: hint },
    ...chips.map((c) => c.chip), more);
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
