import type { SkillDef } from './types';

const drawn = new Map<string, HTMLCanvasElement>();

/** A skill's 18x18 icon, drawn once. */
export function skillIcon(skill: SkillDef): HTMLCanvasElement {
  let canvas = drawn.get(skill.id);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = canvas.height = 18;
    const ctx = canvas.getContext('2d')!;
    skill.icon((x, y, w, h, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(Math.floor(x), Math.floor(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
    });
    drawn.set(skill.id, canvas);
  }
  return canvas;
}
