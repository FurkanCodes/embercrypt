import { EmberColors } from '../game/hd2d/emberStamps';
import { getVfxLibrary, getVfxRecipe, VfxRecipe } from '../game/hd2d/vfxRecipes';
import { effectOf, isDraft, reviewOf, versionsOf } from './vfxReviews';

/** Ready-made colours for painted fire, dark to light. */
export const FIRE_COLORS: Record<string, EmberColors> = {
  Fire: { colorEdge: '#b3202a', colorOuter: '#ff6a1f', colorCore: '#ffc04a' },
  Sun: { colorEdge: '#a8480e', colorOuter: '#f59a1c', colorCore: '#ffe27a' },
  Holy: { colorEdge: '#16607e', colorOuter: '#35cfd6', colorCore: '#c8fff4' },
  Blood: { colorEdge: '#4a0a1e', colorOuter: '#b3123a', colorCore: '#ff5a6e', colorHot: '#ffd0d4' },
  Frost: { colorEdge: '#1d4a88', colorOuter: '#5fb4e8', colorCore: '#c4ecff', colorHot: '#ffffff' },
  Void: { colorEdge: '#3c1060', colorOuter: '#9a35bd', colorCore: '#f0a8ff' },
  Ash: { colorEdge: '#343a50', colorOuter: '#727c9a', colorCore: '#b4bccf', colorHot: '#e8ecf6' },
  Iron: { colorEdge: '#39415c', colorOuter: '#7f8bab', colorCore: '#cdd6ec', colorHot: '#ffffff' },
};

export const isPainted = (recipe: VfxRecipe): boolean => recipe.layers.some((l) => l.kind === 'ember' || l.kind === 'orbs' || l.kind === 'tide');

/** A row of buttons, one for each set of ready-made colours. */
export function addColorChips(parent: HTMLElement, onPick: (colors: EmberColors) => void): void {
  const row = document.createElement('div');
  row.className = 'chip-row';
  for (const [name, colors] of Object.entries(FIRE_COLORS)) {
    const chip = document.createElement('button');
    chip.className = 'chip-btn fire-chip';
    chip.style.setProperty('--fire', `linear-gradient(90deg, ${colors.colorEdge}, ${colors.colorOuter}, ${colors.colorCore})`);
    chip.textContent = name;
    chip.addEventListener('click', () => onPick(colors));
    row.appendChild(chip);
  }
  parent.appendChild(row);
}

let scrolledTo = 0;

/** Pictures of every effect, painted fire first and what stands last among it. */
export function addVfxGallery(parent: HTMLElement, current: string, pictureOf: (id: string) => string, onPick: (id: string) => void): void {
  const box = document.createElement('div');
  box.className = 'vfx-gallery';
  const ids = Object.keys(getVfxLibrary().recipes).filter((id) => !isDraft(id));
  const stands = (id: string) => Number(getVfxRecipe(id)!.loop ?? false);
  const painted = ids.filter((id) => isPainted(getVfxRecipe(id)!)).sort((a, b) => stands(a) - stands(b));
  for (const [title, group] of [['Painted fire', painted], ['Older effects', ids.filter((id) => !painted.includes(id))]] as const) {
    const head = document.createElement('div');
    head.className = 'vfx-gallery-head';
    head.textContent = `${title} (${group.length})`;
    box.appendChild(head);
    for (const id of group) {
      const card = document.createElement('button');
      card.className = `vfx-card ${id === effectOf(current) ? 'active' : ''}`;
      card.dataset.recipe = id;
      const img = document.createElement('img');
      img.src = pictureOf(id);
      img.alt = '';
      const name = document.createElement('span');
      name.textContent = id.replaceAll('_', ' ');
      card.append(img, name);
      const drafts = versionsOf(id).length - 1;
      if (reviewOf(id).done || drafts) {
        const badge = document.createElement('span');
        badge.className = 'vfx-badge';
        badge.textContent = reviewOf(id).done ? '✓ done' : `${drafts} drafts`;
        card.appendChild(badge);
      }
      card.addEventListener('click', () => onPick(id));
      box.appendChild(card);
    }
  }
  box.addEventListener('scroll', () => (scrolledTo = box.scrollTop));
  parent.appendChild(box);
  // The panel is rebuilt after each change, which would jump back to the top.
  requestAnimationFrame(() => (box.scrollTop = scrolledTo));
}
