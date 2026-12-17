import { h } from './dom.ts';

const PAGE = 50;
const escapePointer = (key: string) => key.replace(/~/g, '~0').replace(/\//g, '~1');

function copyButton(pointer: string): HTMLButtonElement {
  const button = h('button', { class: 'khrdbg-copy', type: 'button', title: `Copy JSON pointer ${pointer}` }, 'copy pointer');
  button.addEventListener('click', (event) => {
    event.preventDefault();
    void navigator.clipboard?.writeText(pointer).then(() => { button.textContent = 'copied'; }, () => { button.textContent = pointer; });
  });
  return button;
}

const preview = (value: unknown): string => Array.isArray(value) ? `[${value.length}]` : `{${Object.keys(value as object).length}}`;

/** Verbatim JSON, expanded lazily so a 188-entry expression list costs nothing until opened. */
export function jsonTree(label: string, value: unknown, pointer: string, open = false): HTMLElement {
  if (value === null || typeof value !== 'object') {
    return h('div', { class: 'khrdbg-tree-leaf' }, h('span', { class: 'khrdbg-key' }, `${label}: `), h('span', { class: 'khrdbg-val' }, JSON.stringify(value)));
  }
  const details = h('details', {}, h('summary', {}, h('span', { class: 'khrdbg-key' }, label), ` ${preview(value)}`, copyButton(pointer || '/')));
  const entries = Array.isArray(value) ? value.map((v, i) => [String(i), v] as const) : Object.entries(value as object);
  let shown = 0;
  const more = h('button', { class: 'khrdbg-copy', type: 'button' }, '');
  const renderMore = () => {
    more.remove();
    for (const [key, child] of entries.slice(shown, shown + PAGE)) details.append(jsonTree(key, child, `${pointer}/${escapePointer(key)}`));
    shown = Math.min(entries.length, shown + PAGE);
    if (shown < entries.length) { more.textContent = `show ${Math.min(PAGE, entries.length - shown)} more of ${entries.length - shown}`; details.append(more); }
  };
  more.addEventListener('click', renderMore);
  details.addEventListener('toggle', () => { if (details.open && shown === 0) renderMore(); });
  if (open) details.open = true;
  return details;
}
