import { badgeText, DEBUG_TOKENS, type DebugClass, type DebugTool } from '../tokens.ts';

type Child = Node | string | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | undefined> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (name === 'class') element.className = value as string;
    else element.setAttribute(name, value === true ? '' : value);
  }
  for (const child of children) if (child != null && child !== false) element.append(child);
  return element;
}

/** A class badge: the token shape, then the token words; `data-khrdbg-class` lets the legend dim other classes. */
export function badge(cls: DebugClass, tool: DebugTool, detail?: string): HTMLSpanElement {
  return h('span', { class: `khrdbg-badge khrdbg-badge-${cls}`, 'data-khrdbg-class': cls },
    h('span', { class: `khrdbg-shape khrdbg-shape-${DEBUG_TOKENS.classes[cls].shape}`, 'aria-hidden': 'true' }), badgeText(cls, tool, detail));
}

/** Each section starts with one plain line that says what it is and what it is not. */
export function section(title: string, what: string, ...children: Child[]): HTMLElement {
  return h('section', { class: 'khrdbg-section' }, h('h3', { class: 'khrdbg-h3' }, title), h('p', { class: 'khrdbg-what' }, what), ...children);
}

export function table(headers: string[], rows: Array<Array<Child>>, options: { cls?: DebugClass[]; compact?: boolean } = {}): HTMLElement {
  return h('div', { class: 'khrdbg-table-wrap' }, h('table', { class: `khrdbg-table${options.compact ? ' khrdbg-compact' : ''}` },
    h('thead', {}, h('tr', {}, ...headers.map((text) => h('th', { scope: 'col' }, text)))),
    h('tbody', {}, ...rows.map((cells, i) => h('tr', options.cls?.[i] ? { 'data-khrdbg-class': options.cls[i] } : {}, ...cells.map((cell) => h('td', {}, cell)))))));
}

export const mono = (text: string | number, title?: string): HTMLElement => h('code', { class: 'khrdbg-mono', title }, String(text));
export const muted = (text: string): HTMLElement => h('span', { class: 'khrdbg-muted' }, text);
export const ref = (text: string): HTMLElement => h('span', { class: 'khrdbg-ref' }, text);

/** One list item: class badge on the left, a title, an optional detail line and right-aligned references. */
export function item(cls: DebugClass, tool: DebugTool, title: Child, detail?: Child, refs: string[] = []): HTMLElement {
  return h('div', { class: 'khrdbg-item', 'data-khrdbg-class': cls }, badge(cls, tool),
    h('div', { class: 'khrdbg-item-main' }, h('div', { class: 'khrdbg-item-title' }, title), detail ? h('div', { class: 'khrdbg-item-detail' }, detail) : null,
      refs.filter(Boolean).length ? h('div', { class: 'khrdbg-item-refs' }, ...refs.filter(Boolean).map((r) => ref(r))) : null));
}
