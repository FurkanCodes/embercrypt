import { themedTile } from './levelKit';
import type { Cell, LevelKit, LevelRoom, LevelView, PieceDef, Problem } from './levelKit';
import { cloneRoom, Found, RoomEdits } from './roomEdits';
import { drawTileSwatch, RoomMap, WAVE_COLORS } from './roomMap';

type Brush = { type: 'tile'; code: string } | { type: 'piece'; id: string } | { type: 'spot'; wave: number };
type Tool = 'paint' | 'erase' | 'move';

interface Snapshot {
  rooms: LevelRoom[];
  index: number;
}

interface Stroke {
  tool: Tool;
  room: LevelRoom;
  start: Cell;
  last: Cell;
  box: boolean;
  /** The eraser clears either things or tiles, whichever it touched first. */
  clearsTiles: boolean;
  held: { piece?: PieceDef; wave?: number; found: Found } | null;
}

interface StoredWork {
  /** Marks which saved file the work started from. */
  base: string;
  rooms: LevelRoom[];
}

export interface LevelEditorHost {
  stage: HTMLElement;
  panel: HTMLElement;
  /** Resolves once the rooms are on disk. */
  save: (rooms: LevelRoom[]) => Promise<void>;
  toast: (text: string, isError?: boolean) => void;
}

const WORK_KEY = 'level_designer_unsaved';
const MAX_UNDO = 200;
const MAX_WAVES = WAVE_COLORS.length;

function fingerprint(rooms: LevelRoom[]): string {
  let h = 5381;
  for (const ch of JSON.stringify(rooms)) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return h.toString(36);
}

type Attrs = Record<string, string | boolean | ((e: Event) => void)>;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string | null)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (typeof value === 'function') node.addEventListener(name, value);
    else if (typeof value === 'string') node.setAttribute(name, value);
    else node.toggleAttribute(name, value);
  }
  node.append(...children.filter((c): c is Node | string => c !== null));
  return node;
}

/** Draws, places and tests rooms. Everything it knows about the game comes from the kit. */
export class LevelEditor {
  private rooms: LevelRoom[];
  private index = 0;
  private savedMark: string;
  private readonly past: Snapshot[] = [];
  private future: Snapshot[] = [];

  private tool: Tool = 'paint';
  private brush: Brush;
  private mirror = true;
  private gameView = false;
  private playOption: string;

  private readonly edits: RoomEdits;
  private readonly map: RoomMap;
  private view: LevelView | null = null;
  private stroke: Stroke | null = null;
  private hover: Cell | null = null;
  private pointed: Cell[] = [];
  private problems: Problem[] = [];
  private visible = false;
  private drawQueued = false;

  private readonly toolbar = el('div', { class: 'lvl-toolbar', role: 'toolbar', 'aria-label': 'Level tools' });
  private readonly surface = el('div', { class: 'lvl-surface' });
  private readonly status = el('div', { class: 'lvl-status', role: 'status' });
  private readonly player = el('div', { class: 'lvl-player hidden' });

  constructor(
    private readonly kit: LevelKit,
    private readonly host: LevelEditorHost
  ) {
    this.rooms = kit.savedRooms();
    this.savedMark = fingerprint(this.rooms);
    this.brush = { type: 'tile', code: kit.baseTile };
    this.playOption = kit.playOptions[0]?.id ?? '';
    this.edits = new RoomEdits(kit);
    this.map = new RoomMap(kit);
    this.surface.append(this.map.canvas);
    host.stage.append(this.toolbar, this.surface, this.status, this.player);
    this.listen(this.map.canvas);
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('pointerup', () => this.endStroke());
    new ResizeObserver(() => this.resize()).observe(this.surface);
    this.restoreWork();
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    if (!visible) this.stopPlay();
    this.view?.setActive(visible && this.gameView);
    if (visible) this.refresh();
  }

  public get isDirty(): boolean {
    return fingerprint(this.rooms) !== this.savedMark;
  }

  public async save(): Promise<void> {
    const rooms = this.rooms;
    await this.host.save(rooms);
    this.savedMark = fingerprint(rooms);
    this.storeWork();
    this.refresh();
  }

  // ---- rooms and undo

  private get room(): LevelRoom {
    return this.stroke?.room ?? this.rooms[this.index];
  }

  private commit(rooms: LevelRoom[], index = this.index): void {
    this.past.push({ rooms: this.rooms, index: this.index });
    if (this.past.length > MAX_UNDO) this.past.shift();
    this.future = [];
    this.rooms = rooms;
    this.index = index;
    this.afterChange();
  }

  private change(edit: (room: LevelRoom) => void): void {
    const room = cloneRoom(this.rooms[this.index]);
    edit(room);
    this.replaceRoom(room);
  }

  private replaceRoom(room: LevelRoom): void {
    // A room with errors can't be played, so it goes back to being a draft.
    if (!room.draft && this.kit.check(room).some((p) => p.level === 'error')) {
      room.draft = true;
      this.host.toast(`${room.name} is a draft again until its problems are fixed`, true);
    }
    if (JSON.stringify(room) === JSON.stringify(this.rooms[this.index])) {
      this.refresh();
      return;
    }
    this.commit(this.rooms.map((old, i) => (i === this.index ? room : old)));
  }

  private step(from: Snapshot[], to: Snapshot[]): void {
    const snap = from.pop();
    if (!snap || this.stroke) return;
    to.push({ rooms: this.rooms, index: this.index });
    this.rooms = snap.rooms;
    this.index = snap.index;
    this.afterChange();
  }

  private afterChange(): void {
    if (this.brush.type === 'spot' && !this.room.waves[this.brush.wave]) this.setBrush({ type: 'tile', code: this.kit.baseTile });
    this.pointed = [];
    this.storeWork();
    this.refresh();
  }

  private selectRoom(index: number): void {
    this.index = index;
    this.pointed = [];
    this.setBrush({ type: 'tile', code: this.kit.baseTile });
    this.refresh();
  }

  private freeName(wanted: string, except = -1): string {
    const taken = new Set(this.rooms.filter((_, i) => i !== except).map((r) => r.name));
    let name = wanted;
    for (let n = 2; taken.has(name); n++) name = `${wanted} ${n}`;
    return name;
  }

  private addRoom(room: LevelRoom): void {
    this.commit([...this.rooms, room], this.rooms.length);
  }

  private deleteRoom(): void {
    const { name } = this.room;
    const rooms = this.rooms.filter((_, i) => i !== this.index);
    this.commit(rooms, Math.max(0, this.index - 1));
    this.host.toast(`Deleted ${name}. Undo brings it back`);
  }

  // ---- work that isn't saved yet

  private storeWork(): void {
    try {
      if (!this.isDirty) localStorage.removeItem(WORK_KEY);
      else localStorage.setItem(WORK_KEY, JSON.stringify({ base: this.savedMark, rooms: this.rooms } satisfies StoredWork));
    } catch {
      this.host.toast('This browser is out of space, so unsaved work won’t survive a reload', true);
    }
  }

  private restoreWork(): void {
    let work: StoredWork | null = null;
    try {
      work = JSON.parse(localStorage.getItem(WORK_KEY) ?? 'null') as StoredWork | null;
    } catch {
      localStorage.removeItem(WORK_KEY);
    }
    if (!work?.rooms?.length) return;
    const { rooms, base } = work;
    if (base === this.savedMark) {
      this.rooms = rooms;
      this.host.toast('Picked up where you left off. Your last changes aren’t saved yet');
      return;
    }
    const bar = el(
      'div',
      { class: 'lvl-banner', role: 'alert' },
      'The rooms file has changed since your last unsaved work here.',
      el('button', { class: 'small-btn', click: () => (bar.remove(), this.commit(rooms, 0)) }, 'Use my unsaved work'),
      el(
        'button',
        { class: 'small-btn', click: () => (bar.remove(), localStorage.removeItem(WORK_KEY)) },
        'Keep the file'
      )
    );
    this.surface.append(bar);
  }

  // ---- drawing on the room

  private listen(canvas: HTMLCanvasElement): void {
    const cellAt = (e: MouseEvent): Cell | null => {
      const box = canvas.getBoundingClientRect();
      const target = canvas === this.map.canvas ? this.map : this.view;
      return target?.pick(e.clientX - box.left, e.clientY - box.top) ?? null;
    };
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      (document.activeElement as HTMLElement | null)?.blur();
      canvas.setPointerCapture(e.pointerId);
      if (e.button === 1) return;
      const cell = cellAt(e);
      if (cell) this.beginStroke(cell, e.button === 2 ? 'erase' : this.tool, e.shiftKey);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.buttons === 4) {
        this.view?.pan(-e.movementX, -e.movementY);
        return;
      }
      const cell = cellAt(e);
      if (cell?.[0] === this.hover?.[0] && cell?.[1] === this.hover?.[1]) return;
      this.hover = cell;
      if (cell && this.stroke) this.continueStroke(cell);
      this.redraw();
    });
    canvas.addEventListener('pointerleave', () => {
      this.hover = null;
      this.redraw();
    });
    canvas.addEventListener('pointercancel', () => {
      this.stroke = null;
      this.refresh();
    });
  }

  private withMirror(cells: Cell[], width = 1): Cell[] {
    if (!this.mirror) return cells;
    const twins = cells.map((cell) => this.edits.mirrorCell(cell, width));
    return [...cells, ...twins.filter(([c, r]) => !cells.some(([x, y]) => x === c && y === r))];
  }

  /** The tiles the current tile brush covers. */
  private brushCells([c, r]: Cell): Cell[] {
    const stamp = this.brush.type === 'tile' ? (this.kit.tiles.find((t) => t.code === (this.brush as { code: string }).code)?.stamp ?? 1) : 1;
    const cells: Cell[] = [];
    for (let y = 0; y < stamp; y++) for (let x = 0; x < stamp; x++) cells.push([c + x, r + y]);
    return cells;
  }

  private boxCells([c0, r0]: Cell, [c1, r1]: Cell): Cell[] {
    const cells: Cell[] = [];
    for (let r = Math.min(r0, r1); r <= Math.max(r0, r1); r++) {
      for (let c = Math.min(c0, c1); c <= Math.max(c0, c1); c++) cells.push([c, r]);
    }
    return cells;
  }

  private beginStroke(cell: Cell, tool: Tool, box: boolean): void {
    if (!this.rooms[this.index] || this.stroke) return;
    const room = cloneRoom(this.rooms[this.index]);
    const found = this.edits.find(room, cell);
    this.stroke = { tool, room, start: cell, last: cell, box, clearsTiles: !found, held: null };
    if (tool === 'move' && found) {
      const piece = found.layer === 'spot' ? undefined : this.edits.piece(room[found.layer][found.index][0]);
      this.stroke.held = { piece, wave: found.layer === 'spot' ? found.wave : undefined, found };
      this.edits.remove(room, found);
    }
    this.continueStroke(cell, true);
    this.redraw();
  }

  private continueStroke(cell: Cell, first = false): void {
    const { stroke } = this;
    if (!stroke || stroke.tool === 'move') return;
    // Fast drags skip tiles, so fill in the ones between.
    const path = stroke.box ? [] : this.lineCells(stroke.last, cell);
    stroke.last = cell;
    if (stroke.tool === 'erase') {
      if (stroke.box) {
        stroke.room = cloneRoom(this.rooms[this.index]);
        for (const at of this.withMirror(this.boxCells(stroke.start, cell))) this.eraseThings(stroke.room, at);
      }
      for (const at of this.withMirror(path)) {
        if (stroke.clearsTiles) this.edits.paint(stroke.room, [at], this.kit.baseTile);
        else this.eraseThings(stroke.room, at);
      }
    } else if (this.brush.type === 'tile') {
      if (stroke.box) {
        // Start over each time, so the box can shrink again.
        stroke.room = cloneRoom(this.rooms[this.index]);
        this.edits.paint(stroke.room, this.withMirror(this.boxCells(stroke.start, cell)), this.brush.code);
      } else {
        // Stamps snap to a grid from where the drag began, so a drag leaves whole columns.
        const size = Math.sqrt(this.brushCells(cell).length);
        const onGrid = path.filter(([c, r]) => (c - stroke.start[0]) % size === 0 && (r - stroke.start[1]) % size === 0);
        this.edits.paint(stroke.room, this.withMirror(onGrid.flatMap((at) => this.brushCells(at))), this.brush.code);
      }
    } else if (first && this.brush.type === 'piece') {
      const { id } = this.brush;
      for (const at of this.withMirror([cell], this.edits.piece(id)?.tiles)) this.edits.place(stroke.room, id, at);
    } else if (first && this.brush.type === 'spot') {
      for (const at of this.withMirror([cell])) this.edits.addSpot(stroke.room, this.brush.wave, at);
    }
  }

  private eraseThings(room: LevelRoom, at: Cell): void {
    const found = this.edits.find(room, at);
    if (found) this.edits.remove(room, found);
  }

  private lineCells([c0, r0]: Cell, [c1, r1]: Cell): Cell[] {
    const n = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0), 1);
    const cells: Cell[] = [];
    for (let i = c0 === c1 && r0 === r1 ? n : 0; i <= n; i++) {
      cells.push([Math.round(c0 + ((c1 - c0) * i) / n), Math.round(r0 + ((r1 - r0) * i) / n)]);
    }
    return cells;
  }

  private endStroke(): void {
    const { stroke } = this;
    if (!stroke) return;
    const { held, room } = stroke;
    const drop = this.hover;
    this.stroke = null;
    if (held && (!drop || !this.canDrop(room, held, drop))) {
      // Dropped somewhere it can't go, so it stays where it was.
      this.refresh();
      return;
    }
    if (held?.piece && drop) this.edits.place(room, held.piece.id, drop);
    else if (held?.wave !== undefined && drop) this.edits.addSpot(room, held.wave, drop);
    this.replaceRoom(room);
  }

  private canDrop(room: LevelRoom, held: NonNullable<Stroke['held']>, at: Cell): boolean {
    if (held.piece) return this.edits.whyNot(room, held.piece.id, at) === null;
    return this.edits.tileAt(room, at)?.holds === 'floor';
  }

  // ---- showing it

  private redraw(): void {
    if (this.drawQueued) return;
    this.drawQueued = true;
    requestAnimationFrame(() => {
      this.drawQueued = false;
      if (this.visible && this.room) this.draw();
    });
  }

  private shownRoom: LevelRoom | null = null;
  private shownText = '';

  private draw(): void {
    const { room, hover, stroke, brush } = this;
    const tool = stroke?.tool ?? this.tool;
    let cells: Cell[] = [];
    let bad = false;
    let hint = '';
    const ghost: { def: PieceDef; at: Cell }[] = [];
    const held = stroke?.held;
    const piece = held ? held.piece : tool === 'paint' && brush.type === 'piece' ? this.edits.piece(brush.id) : undefined;

    if (hover && piece) {
      const why = this.edits.whyNot(room, piece.id, hover);
      const spots = held ? [hover] : this.withMirror([hover], piece.tiles);
      cells = spots.flatMap((at) => this.edits.cellsOf([piece.id, ...at]));
      bad = why !== null;
      hint = why ?? '';
      if (!why && (held || !stroke)) for (const at of spots) ghost.push({ def: piece, at });
    } else if (hover && (held || (tool === 'paint' && brush.type === 'spot'))) {
      cells = held ? [hover] : this.withMirror([hover]);
      bad = this.edits.tileAt(room, hover)?.holds !== 'floor';
      if (bad) hint = 'Enemies need floor to rise from';
    } else if (hover && tool === 'paint') {
      cells = this.withMirror(this.brushCells(hover));
      bad = this.kit.isLocked(...hover);
      if (bad) hint = 'The outer wall and doors are fixed';
    } else if (hover) {
      cells = tool === 'erase' ? this.withMirror([hover]) : [hover];
    }
    cells = cells.filter(([c, r]) => c >= 0 && r >= 0 && c < this.kit.cols && r < this.kit.rows);

    if (this.gameView && this.view) {
      // Strokes change the room in place, so compare its text too.
      const text = stroke ? JSON.stringify(room) : '';
      if (room !== this.shownRoom || text !== this.shownText) this.view.show(cloneRoom(room));
      this.shownRoom = room;
      this.shownText = text;
      this.view.highlight(cells.length > 0 ? cells : this.pointed, bad || cells.length === 0);
    } else {
      const activeWave = brush.type === 'spot' ? brush.wave : null;
      this.map.draw(room, { hover: cells, hoverBad: bad, ghost, problems: this.pointed, activeWave });
    }
    const where = hover ? `${hover[0]}, ${hover[1]}` : '';
    this.status.replaceChildren(
      el('span', { class: bad ? 'lvl-bad' : '' }, hint || this.toolHint(tool)),
      el('span', { class: 'mono' }, where)
    );
  }

  private toolHint(tool: Tool): string {
    if (tool === 'move') return 'Drag a piece or spawn point to move it.';
    if (tool === 'erase') return 'Drag to erase pieces. Start on an empty tile to turn tiles back into floor.';
    const extra = 'Right-drag erases.';
    if (this.brush.type === 'tile') return `Drag to paint. Hold Shift to fill a box. ${extra}`;
    return this.brush.type === 'spot' ? `Click where wave ${this.brush.wave + 1} should rise. ${extra}` : `Click to place. ${extra}`;
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.surface;
    if (w < 10 || h < 10) return;
    this.map.resize(w, h);
    this.view?.resize(w, h);
    this.redraw();
  }

  private refresh(): void {
    if (!this.visible) return;
    this.problems = this.room ? this.kit.check(this.room) : [];
    this.renderToolbar();
    this.renderPanel();
    this.redraw();
  }

  // ---- tools

  private setBrush(brush: Brush): void {
    this.brush = brush;
    this.tool = 'paint';
  }

  private async toggleView(): Promise<void> {
    this.gameView = !this.gameView;
    if (this.gameView && !this.view) {
      this.host.toast('Starting the game view…');
      try {
        this.view = await this.kit.createView();
      } catch (err) {
        this.gameView = false;
        this.host.toast(`The game view couldn’t start: ${err instanceof Error ? err.message : String(err)}`, true);
        this.refresh();
        return;
      }
      this.surface.append(this.view.canvas);
      this.listen(this.view.canvas);
      this.view.canvas.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          // Pinching on a trackpad arrives as a wheel with Ctrl held.
          if (e.ctrlKey || e.metaKey) this.view?.zoom(Math.exp(-e.deltaY * 0.01));
          else this.view?.pan(e.deltaX, e.deltaY);
        },
        { passive: false }
      );
      this.view.resize(this.surface.clientWidth, this.surface.clientHeight);
      this.view.fit();
    }
    this.shownRoom = null;
    this.map.canvas.classList.toggle('hidden', this.gameView);
    this.view?.canvas.classList.toggle('hidden', !this.gameView);
    this.view?.setActive(this.gameView && this.visible);
    this.refresh();
  }

  private startPlay(): void {
    if (this.problems.some((p) => p.level === 'error')) {
      this.host.toast('Fix the problems marked in red first', true);
      return;
    }
    const frame = el('iframe', { src: this.kit.play(this.room, this.playOption), title: 'Room test', allow: 'autoplay' });
    frame.addEventListener('load', () => frame.contentWindow?.focus());
    this.view?.setActive(false);
    this.player.replaceChildren(
      frame,
      el('button', { class: 'save-btn lvl-stop', click: () => this.stopPlay() }, '■ Back to the designer')
    );
    this.player.classList.remove('hidden');
  }

  private stopPlay(): void {
    if (this.player.classList.contains('hidden')) return;
    this.player.classList.add('hidden');
    this.player.replaceChildren();
    this.view?.setActive(this.gameView && this.visible);
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.visible || !this.player.classList.contains('hidden')) return;
    const command = e.metaKey || e.ctrlKey;
    if (command && e.code === 'KeyS') {
      e.preventDefault();
      void this.save().catch(() => {});
      return;
    }
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (command && e.code === 'KeyZ') {
      e.preventDefault();
      if (e.shiftKey) this.step(this.future, this.past);
      else this.step(this.past, this.future);
      return;
    }
    if (command || e.altKey) return;
    if (e.code === 'KeyB') this.tool = 'paint';
    else if (e.code === 'KeyE') this.tool = 'erase';
    else if (e.code === 'KeyV') this.tool = 'move';
    else if (e.code === 'KeyM') this.mirror = !this.mirror;
    else if (e.code === 'KeyG') return void this.toggleView();
    else if (e.code === 'KeyP') return this.startPlay();
    else return;
    this.refresh();
  }

  private renderToolbar(): void {
    const toggle = (label: string, title: string, on: boolean, click: () => void) =>
      el('button', { class: `toggle-btn${on ? ' active' : ''}`, title, 'aria-pressed': String(on), click }, label);
    const tool = (id: Tool, label: string, title: string) =>
      toggle(label, title, this.tool === id, () => {
        this.tool = id;
        this.refresh();
      });
    const option = el('select', { 'aria-label': 'Test as', change: () => (this.playOption = option.value) });
    for (const o of this.kit.playOptions) option.append(new Option(o.label, o.id, false, o.id === this.playOption));
    const hasWaves = this.kit.uses.find((u) => u.id === this.room?.use)?.hasWaves ?? false;

    this.toolbar.replaceChildren(
      el('div', {}, tool('paint', 'Paint', 'Paint (B)'), tool('erase', 'Erase', 'Erase (E)'), tool('move', 'Move', 'Move (V)')),
      el(
        'div',
        {},
        toggle('Mirror', 'Do the same on the other half (M)', this.mirror, () => {
          this.mirror = !this.mirror;
          this.refresh();
        }),
        el(
          'button',
          { class: 'icon-btn', title: 'Undo (⌘Z)', disabled: this.past.length === 0, click: () => this.step(this.past, this.future) },
          'Undo'
        ),
        el(
          'button',
          { class: 'icon-btn', title: 'Redo (⇧⌘Z)', disabled: this.future.length === 0, click: () => this.step(this.future, this.past) },
          'Redo'
        )
      ),
      el(
        'div',
        {},
        toggle('Game view', 'See and edit the room as the game draws it (G)', this.gameView, () => void this.toggleView()),
        ...(this.gameView
          ? [
              el('button', { class: 'icon-btn', title: 'Zoom out', 'aria-label': 'Zoom out', click: () => this.view?.zoom(0.8) }, '−'),
              el('button', { class: 'icon-btn', title: 'Zoom in', 'aria-label': 'Zoom in', click: () => this.view?.zoom(1.25) }, '+'),
              el('button', { class: 'icon-btn', title: 'Show the whole room', click: () => this.view?.fit() }, 'Fit'),
            ]
          : [])
      ),
      el(
        'div',
        { class: 'lvl-play' },
        hasWaves ? option : null,
        el('button', { class: 'save-btn', title: 'Play this room (P)', click: () => this.startPlay() }, '▶ Test room')
      )
    );
  }

  // ---- side panel

  private renderPanel(): void {
    const { panel } = this.host;
    const scroll = panel.scrollTop;
    const focused = (document.activeElement as HTMLElement | null)?.dataset.focus;
    const { room } = this;
    panel.replaceChildren(
      ...(room
        ? [this.roomCard(room), this.checkCard(), ...this.brushCards(room), ...this.waveCard(room)]
        : [this.emptyCard()])
    );
    panel.scrollTop = scroll;
    if (focused) panel.querySelector<HTMLElement>(`[data-focus="${focused}"]`)?.focus();
  }

  private card(title: string, badge: string | null, ...children: (Node | string | null)[]): HTMLElement {
    return el(
      'div',
      { class: 'insp-card' },
      el('div', { class: 'insp-head' }, el('span', {}, title), badge ? el('span', { class: 'badge' }, badge) : null),
      ...children
    );
  }

  private newRoomButton(theme: string): HTMLElement {
    return el(
      'button',
      {
        class: 'small-btn',
        'data-focus': 'new',
        click: () => this.addRoom(this.kit.newRoom(theme, this.kit.uses[0].id, this.freeName('New room'))),
      },
      'New room'
    );
  }

  private emptyCard(): HTMLElement {
    return this.card('Rooms', null, el('p', { class: 'lvl-note' }, 'There are no rooms yet.'), this.newRoomButton(this.kit.themes[0].id));
  }

  private roomCard(room: LevelRoom): HTMLElement {
    const picker = el('select', { 'aria-label': 'Room', 'data-focus': 'room', change: () => this.selectRoom(Number(picker.value)) });
    for (const theme of this.kit.themes) {
      const group = el('optgroup', { label: theme.label });
      this.rooms.forEach((r, i) => {
        if (r.theme !== theme.id) return;
        const use = this.kit.uses.find((u) => u.id === r.use)?.label ?? r.use;
        group.append(new Option(`${r.name} · ${use}${r.draft ? ' · draft' : ''}`, String(i), false, i === this.index));
      });
      if (group.childElementCount > 0) picker.append(group);
    }
    const name = el('input', {
      type: 'text',
      id: 'lvl-name',
      maxlength: '40',
      change: () => {
        const wanted = name.value.trim() || room.name;
        this.change((r) => (r.name = this.freeName(wanted, this.index)));
      },
    });
    name.value = room.name;
    const choose = (id: string, list: { id: string; label: string }[], value: string, set: (v: string) => void) => {
      const select = el('select', { id, 'data-focus': id, change: () => set(select.value) });
      for (const item of list) select.append(new Option(item.label, item.id, false, item.id === value));
      return select;
    };
    const theme = choose('lvl-theme', this.kit.themes, room.theme, (v) =>
      this.change((r) => {
        r.theme = v;
        this.fitTheme(r);
      })
    );
    const use = choose('lvl-use', this.kit.uses, room.use, (v) =>
      this.change((r) => {
        r.use = v;
        if (!this.kit.uses.find((u) => u.id === v)?.hasWaves) r.waves = [];
        else if (r.waves.length === 0) r.waves = [{ kinds: [], spots: [] }];
      })
    );
    const hasErrors = this.problems.some((p) => p.level === 'error');
    const live = el('input', {
      type: 'checkbox',
      id: 'lvl-live',
      'data-focus': 'live',
      disabled: hasErrors,
      change: () =>
        this.change((r) => {
          if (live.checked) delete r.draft;
          else r.draft = true;
        }),
    });
    live.checked = !room.draft;
    const note = this.kit.themes.find((t) => t.id === room.theme)?.note;

    return this.card(
      'Room',
      this.isDirty ? 'Not saved' : 'Saved',
      picker,
      el(
        'div',
        { class: 'chip-row' },
        this.newRoomButton(room.theme),
        el(
          'button',
          { class: 'small-btn', click: () => this.addRoom({ ...cloneRoom(room), name: this.freeName(`${room.name} copy`), draft: true }) },
          'Duplicate'
        ),
        el('button', { class: 'small-btn danger', click: () => this.deleteRoom() }, 'Delete room')
      ),
      el(
        'div',
        { class: 'lvl-fields' },
        el('label', { for: 'lvl-name' }, 'Name'),
        name,
        el('label', { for: 'lvl-theme' }, 'Theme'),
        theme,
        el('label', { for: 'lvl-use' }, 'Used for'),
        use
      ),
      el(
        'label',
        { class: 'lvl-check', for: 'lvl-live' },
        live,
        hasErrors ? 'Use in the game (fix the problems first)' : 'Use in the game'
      ),
      note ? el('p', { class: 'lvl-note' }, note) : null
    );
  }

  /** Drops whatever the room's theme has no drawing for. */
  private fitTheme(room: LevelRoom): void {
    const theme = this.kit.themes.find((t) => t.id === room.theme);
    if (!theme) return;
    const before = room.scenery.length;
    room.scenery = room.scenery.filter(([kind]) => theme.pieces.includes(kind));
    room.rows = room.rows.map((row) => [...row].map((ch) => (theme.tiles.includes(ch) ? ch : this.kit.baseTile)).join(''));
    const lost = before - room.scenery.length;
    if (lost > 0) this.host.toast(`${lost} pieces aren’t in that theme, so they were removed. Undo brings them back`);
  }

  private checkCard(): HTMLElement {
    if (this.problems.length === 0) return this.card('Checks', null, el('p', { class: 'lvl-ok' }, '✓ No problems found'));
    return this.card(
      'Checks',
      String(this.problems.length),
      ...this.problems.map((p) =>
        el(
          'button',
          {
            class: `lvl-problem ${p.level}`,
            title: p.cells.length > 0 ? 'Show where' : '',
            click: () => {
              this.pointed = p.cells;
              this.redraw();
            },
          },
          `${p.level === 'error' ? '✕ Problem' : '! Check'}: ${p.text}`
        )
      )
    );
  }

  private brushButton(label: string, icon: HTMLCanvasElement, brush: Brush): HTMLElement {
    const on = this.tool === 'paint' && JSON.stringify(brush) === JSON.stringify(this.brush);
    return el(
      'button',
      {
        class: `lvl-brush${on ? ' active' : ''}`,
        'aria-pressed': String(on),
        'data-focus': JSON.stringify(brush).replace(/\W/g, (ch) => `_${ch.charCodeAt(0)}`),
        click: () => {
          this.setBrush(brush);
          this.refresh();
        },
      },
      icon,
      el('span', {}, label)
    );
  }

  private brushCards(room: LevelRoom): HTMLElement[] {
    const theme = this.kit.themes.find((t) => t.id === room.theme);
    const tiles = this.kit.tiles
      .filter((t) => theme?.tiles.includes(t.code))
      .map((t) => themedTile(t, theme))
      .map((t) => {
        const icon = el('canvas', { width: '32', height: '32' });
        drawTileSwatch(icon.getContext('2d')!, t, 0, 0, 32);
        return this.brushButton(t.label, icon, { type: 'tile', code: t.code });
      });
    const pieces = (layer: PieceDef['layer']) =>
      this.kit.pieces
        .filter((p) => p.layer === layer && theme?.pieces.includes(p.id))
        .map((p) => this.brushButton(p.label, copyIcon(p.icon), { type: 'piece', id: p.id }));
    const grid = (title: string, buttons: HTMLElement[]) => this.card(title, null, el('div', { class: 'lvl-grid' }, ...buttons));
    const scenery = pieces('scenery');
    return [
      grid('Floor and walls', tiles),
      ...(scenery.length > 0 ? [grid('Scenery', scenery)] : []),
      grid('Torches and breakables', pieces('props')),
    ];
  }

  private waveCard(room: LevelRoom): HTMLElement[] {
    if (!this.kit.uses.find((u) => u.id === room.use)?.hasWaves) return [];
    const waves = room.waves.map((wave, w) => {
      const placing = this.tool === 'paint' && this.brush.type === 'spot' && this.brush.wave === w;
      return el(
        'div',
        { class: 'lvl-wave', style: `--wave: ${WAVE_COLORS[w % WAVE_COLORS.length]}` },
        el(
          'div',
          { class: 'row-2' },
          el('strong', {}, `Wave ${w + 1}`),
          el('button', { class: 'small-btn danger', click: () => this.change((r) => r.waves.splice(w, 1)) }, 'Remove wave')
        ),
        el(
          'div',
          { class: 'chip-row' },
          ...this.kit.enemies.map((enemy) => {
            const on = wave.kinds.includes(enemy.id);
            return el(
              'button',
              {
                class: `lvl-enemy chip-btn${on ? ' active' : ''}`,
                'aria-pressed': String(on),
                'data-focus': `enemy-${w}-${enemy.id}`,
                click: () =>
                  this.change((r) => {
                    const { kinds } = r.waves[w];
                    if (on) kinds.splice(kinds.indexOf(enemy.id), 1);
                    else kinds.push(enemy.id);
                  }),
              },
              copyIcon(enemy.icon),
              enemy.label
            );
          })
        ),
        el(
          'button',
          {
            class: `toggle-btn${placing ? ' active' : ''}`,
            'aria-pressed': String(placing),
            'data-focus': `spots-${w}`,
            click: () => {
              this.setBrush({ type: 'spot', wave: w });
              this.refresh();
            },
          },
          `Place spawn points (${wave.spots.length})`
        )
      );
    });
    const add = el(
      'button',
      {
        class: 'small-btn',
        disabled: room.waves.length >= MAX_WAVES,
        click: () => {
          this.change((r) => r.waves.push({ kinds: [], spots: [] }));
          this.setBrush({ type: 'spot', wave: this.room.waves.length - 1 });
          this.refresh();
        },
      },
      'Add wave'
    );
    return [this.card('Enemy waves', null, ...waves, add, el('p', { class: 'lvl-note' }, this.kit.enemyNote(room)))];
  }
}

function copyIcon(src: HTMLCanvasElement): HTMLCanvasElement {
  const icon = el('canvas', { width: String(src.width), height: String(src.height), 'aria-hidden': 'true' });
  icon.getContext('2d')!.drawImage(src, 0, 0);
  return icon;
}
