import { creditLines, fileCredits, type SampleEntry } from '../samples/catalog.ts';

export interface ExtraCredit { text: string; href?: string }

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text != null) element.textContent = text;
  return element;
};
const link = (text: string, href: string): HTMLAnchorElement => {
  const a = el('a', undefined, text);
  a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
  return a;
};

/** Fixed footer: the loaded file's credit, motion lines while a credited clip plays, and every credit on request. */
export class CreditsFooter {
  private readonly root = document.getElementById('credits') as HTMLElement;
  private entry: SampleEntry | null = null;
  private unknownFile: string | null = null;
  private activeClips: string[] = [];
  private extra: ExtraCredit[] = [];
  private open = false;

  public setFile(entry: SampleEntry | null, unknownFileName: string | null = null): void {
    this.entry = entry; this.unknownFile = entry == null ? unknownFileName : null; this.activeClips = [];
    this.render();
  }

  public setActiveClips(clips: string[]): void { this.activeClips = clips; this.render(); }

  /** Credits for runtime additions that are not part of the file, such as a dropped VRM animation. */
  public setExtra(extra: ExtraCredit[]): void { this.extra = extra; this.render(); }

  private render(): void {
    const { primary, motion, hint } = creditLines(this.entry, this.activeClips);
    if (primary == null && this.unknownFile == null && this.extra.length === 0) { this.root.replaceChildren(); return; }
    const lines = el('div', 'credits-lines');
    if (primary != null) {
      const line = el('div', 'credits-primary', `${primary} `);
      if (this.entry != null) line.append(link('licence', this.entry.licenseUrl));
      lines.append(line);
    } else if (this.unknownFile != null) {
      lines.append(el('div', 'credits-primary credits-unknown', `${this.unknownFile}: provenance unknown, no credits known`));
    }
    for (const text of motion) lines.append(el('div', 'credits-motion', text));
    if (hint != null) lines.append(el('div', 'credits-motion credits-unknown', hint));
    for (const extra of this.extra) {
      const line = el('div', 'credits-motion credits-extra');
      line.append(extra.href != null ? link(extra.text, extra.href) : document.createTextNode(extra.text));
      lines.append(line);
    }
    const children: Node[] = [el('span', 'credit-badge', 'CREDIT'), lines];
    if (this.entry != null) children.push(this.details(this.entry));
    this.root.replaceChildren(...children);
  }

  private details(entry: SampleEntry): HTMLDetailsElement {
    const details = el('details');
    details.open = this.open;
    details.addEventListener('toggle', () => { this.open = details.open; });
    details.append(el('summary', undefined, 'Credits for this file'));
    const popover = el('div', 'credits-popover');
    const list = el('ul');
    for (const credit of fileCredits(entry)) list.append(el('li', undefined, credit));
    const source = el('div', 'credits-source', `${entry.file} · ${entry.spdx}${entry.modified ? ' · modified' : ''} · source `);
    source.append(link(`${entry.source.repo.replace('https://github.com/', '')} @ ${entry.source.commit.slice(0, 8)}`, entry.source.repo));
    popover.append(el('h2', undefined, 'Every credit these bytes need'), list, source);
    if (entry.note) popover.append(el('div', 'credits-source', entry.note));
    details.append(popover);
    return details;
  }
}
