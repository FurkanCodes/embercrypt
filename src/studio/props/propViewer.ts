import type { PropEntry, PropKit, PropStage } from './propKit';

/** Lists a game's props and shows the picked one as the game draws it. */
export class PropViewer {
  private stage: PropStage | null = null;
  private visible = false;
  private theme: string;
  private selected: string;
  private showAll: boolean;
  private filter = '';

  private readonly view = element('div', 'prop-view');
  private readonly info = element('div', 'lvl-status');
  private readonly list = element('div', 'prop-list');

  constructor(
    private readonly kit: PropKit,
    private readonly host: { stage: HTMLElement; panel: HTMLElement }
  ) {
    // The address keeps the choice, so saving art code reloads straight back to it.
    const q = new URLSearchParams(location.search);
    this.theme = kit.themes.find((t) => t.id === q.get('theme'))?.id ?? kit.themes[0].id;
    this.selected = q.get('prop') ?? '';
    this.showAll = q.get('all') === '1';
    this.buildPage();
    void kit.createStage().then((stage) => {
      this.stage = stage;
      this.view.appendChild(stage.canvas);
      new ResizeObserver(() => {
        if (this.view.clientWidth) stage.resize(this.view.clientWidth, this.view.clientHeight);
      }).observe(this.view);
      stage.setActive(this.visible);
      this.refresh();
    });
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.stage?.setActive(visible);
  }

  private buildPage(): void {
    const bar = element('div', 'lvl-toolbar');
    const themes = document.createElement('select');
    for (const t of this.kit.themes) themes.add(new Option(t.label, t.id, false, t.id === this.theme));
    themes.addEventListener('change', () => {
      this.theme = themes.value;
      this.refresh();
    });
    const button = (label: string, onClick: (b: HTMLButtonElement) => void) => {
      const b = element('button', 'toggle-btn', label);
      b.addEventListener('click', () => onClick(b));
      return b;
    };
    const all = button('Show all', (b) => {
      this.showAll = !this.showAll;
      b.classList.toggle('active', this.showAll);
      this.refresh();
    });
    all.classList.toggle('active', this.showAll);
    bar.append(
      themes,
      all,
      button('Close up', () => this.stage?.view('close')),
      button('Game distance', () => this.stage?.view('game'))
    );
    this.view.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.stage?.zoom(Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false }
    );
    this.host.stage.append(bar, this.view, this.info);

    const search = document.createElement('input');
    search.type = 'search';
    search.placeholder = 'Find a prop';
    search.addEventListener('input', () => {
      this.filter = search.value.trim().toLowerCase();
      this.drawList(this.kit.entries(this.theme));
    });
    this.host.panel.append(search, this.list);
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  private onKey(e: KeyboardEvent): void {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!this.visible || !step || e.target instanceof HTMLSelectElement) return;
    e.preventDefault();
    const shown = this.matching(this.kit.entries(this.theme));
    const at = shown.findIndex((p) => p.id === this.selected);
    const next = shown[(at + step + shown.length) % shown.length];
    if (next) this.pick(next.id);
  }

  private pick(id: string): void {
    this.selected = id;
    this.showAll = false;
    this.host.stage.querySelector('.lvl-toolbar .toggle-btn')?.classList.remove('active');
    this.refresh();
  }

  private matching(entries: PropEntry[]): PropEntry[] {
    return entries.filter((p) => `${p.label} ${p.id} ${p.made}`.toLowerCase().includes(this.filter));
  }

  private refresh(): void {
    const entries = this.kit.entries(this.theme);
    const entry = entries.find((p) => p.id === this.selected) ?? entries[0];
    this.selected = entry.id;
    this.stage?.show(this.theme, this.showAll ? entries.map((p) => p.id) : [entry.id]);
    this.info.textContent = this.showAll
      ? `${entries.length} props in this theme`
      : [entry.label, entry.id, `made from ${entry.made}`, ...entry.facts].join('  ·  ');
    this.drawList(entries);

    const url = new URL(location.href);
    url.searchParams.set('tab', 'props');
    url.searchParams.set('theme', this.theme);
    url.searchParams.set('prop', this.selected);
    if (this.showAll) url.searchParams.set('all', '1');
    else url.searchParams.delete('all');
    history.replaceState(null, '', url);
  }

  private drawList(entries: PropEntry[]): void {
    this.list.replaceChildren(
      ...this.matching(entries).map((p) => {
        const row = element('button', p.id === this.selected && !this.showAll ? 'prop-row active' : 'prop-row');
        const thumb = element('span', 'prop-thumb');
        if (p.icon) thumb.appendChild(p.icon);
        const text = element('span', 'prop-text');
        text.append(element('span', '', p.label), element('small', '', p.made));
        row.append(thumb, text);
        row.addEventListener('click', () => this.pick(p.id));
        return row;
      })
    );
    this.list.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  }
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
