import { featureChips, formatBytes, groupSamples, remoteNote, shortLicence, type SampleEntry } from '../samples/catalog.ts';
import type { SampleFeatures } from '../khr-character/debug/semantics/fileSummary.ts';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text != null) element.textContent = text;
  return element;
};

export type StatusKind = 'busy' | 'ok' | 'error';

/** The Sample card: grouped select, size and licence chips, feature chips, progress bar and status line. */
export class SamplePicker {
  public readonly select = document.getElementById('sample-select') as HTMLSelectElement;
  private readonly reload = document.getElementById('sample-reload') as HTMLButtonElement;
  private readonly meta = document.getElementById('sample-meta') as HTMLDivElement;
  private readonly chips = document.getElementById('sample-chips') as HTMLDivElement;
  private readonly progress = document.getElementById('sample-progress') as HTMLDivElement;
  private readonly bar = this.progress.querySelector('.progress-bar') as HTMLDivElement;
  private readonly status = document.getElementById('sample-status') as HTMLDivElement;
  private readonly entries: Map<string, SampleEntry>;
  private readonly note = document.getElementById('sample-note') as HTMLDivElement;
  private readonly remote = new Set<string>();

  constructor(entries: readonly SampleEntry[], onPick: (entry: SampleEntry) => void) {
    this.entries = new Map(entries.map((entry) => [entry.id, entry]));
    for (const { group, entries: rows } of groupSamples(entries)) {
      const optgroup = el('optgroup');
      optgroup.label = group;
      for (const entry of rows) {
        const option = el('option', undefined, this.optionText(entry));
        option.value = entry.id;
        optgroup.append(option);
      }
      this.select.append(optgroup);
    }
    const dropped = el('option', undefined, 'Dropped file');
    dropped.value = '';
    dropped.hidden = true;
    this.select.append(dropped);
    this.select.addEventListener('change', () => {
      const entry = this.entries.get(this.select.value);
      if (entry != null) onPick(entry);
    });
    this.reload.addEventListener('click', () => {
      const entry = this.entries.get(this.select.value);
      if (entry != null) onPick(entry);
    });
  }

  private optionText(entry: SampleEntry, missing = false): string {
    const where = missing ? ' (not fetched)' : this.remote.has(entry.id) ? ' · downloads' : '';
    return [entry.title, formatBytes(entry.bytes), shortLicence(entry.spdx)].filter(Boolean).join(' · ') + where;
  }

  /** A fetched sample with no copy on this server would come from the testbed's Git LFS. */
  public markRemote(id: string): void {
    const option = [...this.select.options].find((o) => o.value === id);
    const entry = this.entries.get(id);
    if (option == null || entry == null) return;
    this.remote.add(id);
    option.textContent = this.optionText(entry);
    option.title = remoteNote(entry) ?? '';
    if (this.select.value === id) this.note.textContent = remoteNote(entry);
  }

  /** Grey out rows whose file is absent here (local-only samples that fetch-samples has not copied). */
  public markMissing(id: string): void {
    const option = [...this.select.options].find((o) => o.value === id);
    const entry = this.entries.get(id);
    if (option == null || entry == null) return;
    option.textContent = this.optionText(entry, true);
    option.disabled = true;
  }

  public show(entry: SampleEntry | null, features: SampleFeatures | null, fileName?: string): void {
    this.select.value = entry?.id ?? '';
    const dropped = this.select.querySelector('option[value=""]') as HTMLOptionElement;
    dropped.hidden = entry != null;
    dropped.textContent = fileName != null ? `Dropped: ${fileName}` : 'Dropped file';
    this.meta.replaceChildren();
    this.note.textContent = entry != null && this.remote.has(entry.id) ? remoteNote(entry) : '';
    if (entry != null) {
      if (entry.bytes != null) this.meta.append(el('span', 'chip chip-strong', formatBytes(entry.bytes)));
      this.meta.append(el('span', 'chip chip-dot', shortLicence(entry.spdx)));
      if (entry.availability === 'fixture') this.meta.append(el('span', 'chip', 'conformance fixture'));
      if (entry.availability === 'fetched') this.meta.append(el('span', 'chip', 'fetched sample'));
      if (entry.availability === 'committed') this.meta.append(el('span', 'chip', 'in repository'));
    }
    this.chips.replaceChildren(...(features != null ? featureChips(features) : []).map((text) => el('span', 'chip', text)));
  }

  public setProgress(loaded: number, total: number): void {
    this.progress.hidden = false;
    this.bar.style.width = `${Math.min(100, (100 * loaded) / Math.max(total, 1)).toFixed(1)}%`;
  }

  /** `#sample-card[data-state][data-sample]` is the explicit signal that a load finished (tests wait on it). */
  public setStatus(kind: StatusKind, text: string, readyId?: string): void {
    if (kind !== 'busy') this.progress.hidden = true;
    const card = this.status.closest('#sample-card') as HTMLElement;
    card.dataset.state = kind === 'busy' ? 'loading' : kind === 'ok' ? 'ready' : 'error';
    if (readyId != null) card.dataset.sample = readyId; else if (kind === 'busy') delete card.dataset.sample;
    this.status.className = `status status-${kind}`;
    this.status.textContent = text;
  }
}
