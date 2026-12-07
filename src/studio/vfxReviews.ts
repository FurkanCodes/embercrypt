import { getVfxLibrary, setVfxLibrary, VfxLibrary, VfxRecipe } from '../game/hd2d/vfxRecipes';
import rawReviews from './data/vfxReviews.json';

/** What the owner thinks of an effect. */
export interface VfxReview {
  done?: boolean;
  notes?: string;
  /** Links, and files in the `references` folder. */
  references?: string[];
  /** The draft now in the game. */
  picked?: string;
}

interface ReviewFile {
  reviews: Record<string, VfxReview>;
  /** Other versions of an effect, as `effect~name`. The game never sees these. */
  drafts: Record<string, VfxRecipe>;
}

const DRAFT = '~';
const file = rawReviews as unknown as ReviewFile;
const reviews = structuredClone(file.reviews);

export const isDraft = (id: string): boolean => id.includes(DRAFT);
export const effectOf = (id: string): string => id.split(DRAFT)[0];
export const reviewOf = (id: string): VfxReview => (reviews[effectOf(id)] ??= {});

/** What a version is called. The one in the game goes by the draft it came from. */
export const versionName = (id: string): string => id.split(DRAFT)[1] ?? reviewOf(id).picked ?? 'original';

/** The version in the game, then its drafts. */
export function versionsOf(id: string): string[] {
  const effect = effectOf(id);
  return [effect, ...Object.keys(getVfxLibrary().recipes).filter((other) => other.startsWith(effect + DRAFT))];
}

/** Adds the drafts to a library, so they can be played and changed like any effect. */
export const withDrafts = (lib: VfxLibrary): VfxLibrary => ({ ...lib, recipes: { ...file.drafts, ...lib.recipes } });

const pick = (drafts: boolean): Record<string, VfxRecipe> =>
  Object.fromEntries(Object.entries(getVfxLibrary().recipes).filter(([id]) => isDraft(id) === drafts));

export const gameLibrary = (): VfxLibrary => ({ ...getVfxLibrary(), recipes: pick(false) });

export function reviewFile(): ReviewFile {
  const said = Object.entries(reviews).filter(([, r]) => r.done || r.notes || r.references?.length || r.picked);
  return { reviews: Object.fromEntries(said), drafts: pick(true) };
}

/** Puts a draft in the game. What was there becomes a draft, so nothing is lost. */
export function useDraft(id: string): void {
  const lib = structuredClone(getVfxLibrary());
  const effect = effectOf(id);
  const oldName = versionName(effect);
  const old = lib.recipes[effect];
  const next = lib.recipes[id];
  // A draft may bring its own flight, which changes places too.
  if (next.arrives && isDraft(next.arrives)) {
    const flight = effectOf(next.arrives);
    const oldFlight = flight + DRAFT + oldName;
    lib.recipes[oldFlight] = lib.recipes[flight];
    lib.recipes[flight] = lib.recipes[next.arrives];
    delete lib.recipes[next.arrives];
    next.arrives = flight;
    old.arrives = oldFlight;
  }
  lib.recipes[effect] = next;
  delete lib.recipes[id];
  lib.recipes[effect + DRAFT + oldName] = old;
  reviewOf(effect).picked = id.split(DRAFT)[1];
  setVfxLibrary(lib);
}

export interface ReviewActions {
  open: (id: string) => void;
  /** Keeps what was said about effects. */
  saveReviews: () => void;
  /** Keeps the effects too. */
  saveAll: () => void;
  addFile: (effect: string, file: File) => Promise<string>;
  playAll: () => void;
  playingAll: boolean;
  refresh: () => void;
}

function button(text: string, onClick: () => void, className = 'small-btn'): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.className = className;
  btn.textContent = text;
  btn.addEventListener('click', onClick);
  return btn;
}

/** Drafts to choose from, references, notes and Done, for the effect that is open. */
export function addReviewCard(parent: HTMLElement, id: string, act: ReviewActions): void {
  const effect = effectOf(id);
  const review = reviewOf(id);
  const card = document.createElement('div');
  card.className = 'insp-card review-card';
  card.innerHTML = '<div class="insp-head"><span>Review</span></div>';

  const versions = versionsOf(id);
  if (versions.length > 1) {
    const row = document.createElement('div');
    row.className = 'chip-row';
    for (const version of versions) {
      const chip = button(versionName(version) + (version === effect ? ' (in game)' : ''), () => act.open(version), `chip-btn ${version === id ? 'active' : ''}`);
      chip.dataset.version = version;
      row.appendChild(chip);
    }
    const choose = document.createElement('div');
    choose.className = 'row-2';
    choose.appendChild(button(act.playingAll ? 'Play one' : 'Play all side by side', act.playAll));
    const use = button(isDraft(id) ? `Use ${versionName(id)} in game` : 'In the game now', () => {
      useDraft(id);
      act.saveAll();
      act.open(effect);
    });
    use.disabled = !isDraft(id);
    choose.appendChild(use);
    card.append(row, choose);
  }

  const notes = document.createElement('textarea');
  notes.className = 'review-notes';
  notes.placeholder = 'What should change?';
  notes.setAttribute('aria-label', 'Notes on this effect');
  notes.value = review.notes ?? '';
  let timer = 0;
  notes.addEventListener('input', () => {
    review.notes = notes.value;
    window.clearTimeout(timer);
    timer = window.setTimeout(act.saveReviews, 700);
  });
  card.appendChild(notes);

  const changeReferences = (next: string[]) => {
    review.references = next;
    act.saveReviews();
    act.refresh();
  };
  for (const ref of review.references ?? []) {
    const row = document.createElement('div');
    row.className = 'review-ref';
    const link = document.createElement('a');
    link.href = /^https?:/.test(ref) ? ref : `/${ref}`;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = ref.replace(/^https?:\/\/(www\.)?|^references\//, '');
    const remove = button('×', () => changeReferences(review.references!.filter((r) => r !== ref)));
    remove.setAttribute('aria-label', `Remove reference ${link.textContent}`);
    row.append(link, remove);
    card.appendChild(row);
  }
  const addRef = (ref: string) => changeReferences([...new Set([...(review.references ?? []), ref])]);
  const refRow = document.createElement('div');
  refRow.className = 'copy-row';
  const url = document.createElement('input');
  url.placeholder = 'Reference link (optional)';
  url.setAttribute('aria-label', 'Reference link');
  const addLink = () => {
    const text = url.value.trim();
    if (text) addRef(/^https?:\/\//.test(text) ? text : `https://${text}`);
  };
  url.addEventListener('keydown', (e) => e.key === 'Enter' && addLink());
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = 'image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,video/quicktime';
  picker.hidden = true;
  picker.addEventListener('change', () => {
    // A failed upload has already shown its message.
    if (picker.files?.[0]) act.addFile(effect, picker.files[0]).then(addRef, () => {});
  });
  refRow.append(url, button('Add link', addLink), button('Add file', () => picker.click()), picker);
  card.appendChild(refRow);

  const done = button(review.done ? '✓ Done' : 'Mark as done', () => {
    review.done = !review.done;
    act.saveReviews();
    act.refresh();
  }, `small-btn done-btn ${review.done ? 'active' : ''}`);
  done.setAttribute('aria-pressed', String(Boolean(review.done)));
  card.appendChild(done);
  parent.appendChild(card);
}
