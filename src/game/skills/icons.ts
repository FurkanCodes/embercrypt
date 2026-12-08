import { drawElement, Element } from '../elements';
import { drawGem, GemDef } from './gems';
import type { IconPen, SkillDef } from './types';

const drawn = new Map<string, HTMLCanvasElement>();

function drawOnce(key: string, w: number, h: number, draw: (pen: IconPen) => void): HTMLCanvasElement {
  let canvas = drawn.get(key);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    draw((x, y, pw, ph, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(Math.floor(x), Math.floor(y), Math.max(1, Math.round(pw)), Math.max(1, Math.round(ph)));
    });
    drawn.set(key, canvas);
  }
  return canvas;
}

/** A skill's 18x18 icon, drawn once. */
export function skillIcon(skill: SkillDef): HTMLCanvasElement {
  return drawOnce(skill.id, 18, 18, skill.icon);
}

export function gemIcon(gem: GemDef): HTMLCanvasElement {
  return drawOnce(`gem:${gem.id}`, 9, 8, (pen) => drawGem(pen, gem));
}

/** Anything else drawn with a pen on 18x18, such as a relic about a skill. */
export function penIcon(key: string, draw: (pen: IconPen) => void): HTMLCanvasElement {
  return drawOnce(key, 18, 18, draw);
}

export function elementIcon(element: Element): HTMLCanvasElement {
  return drawOnce(`element:${element}`, 18, 18, (pen) => drawElement(pen, element));
}
