import { Graphics, Texture } from 'pixi.js';
import { GameEngine } from '../engine';
import { BIOMES, PALETTE } from '../palette';
import { drawPixelText } from '../pixelFont';
import { LightSource } from '../raycastShadow';
import { CANVAS_H, CANVAS_W, TILE_SIZE, WORLD_H, WORLD_W } from '../rooms';
import { EmberPostFilterBundle, MAX_SHADER_LIGHTS, MAX_SHADER_SHOCKWAVES } from '../shaders';
import { SpriteBank, SpritePair } from '../sprites';
import { Enemy, Projectile } from '../types';
import { WEAPONS } from '../weapons';
import { BiomeLightSpot } from './roomBaker';
import { CanvasTextureCache, hexToRgb255, isMenuBackgroundMode, SpritePool, tintOf } from './spritePool';

export interface WorldPassContext {
  sprites: SpriteBank;
  texCache: CanvasTextureCache;
  glowTex: Texture;
  pixelTex: Texture;
  decalGfx: Graphics;
  decalSig: DecalCacheState;
  floorGfx: Graphics;
  hazardPool: SpritePool;
  entityShadowGfx: Graphics;
  capeGfx: Graphics;
  entityPool: SpritePool;
  glowPool: SpritePool;
  combatGfx: Graphics;
  emissivePool: SpritePool;
  worldLabelCtx: CanvasRenderingContext2D;
  worldLabelTex: Texture;
  postFilter: EmberPostFilterBundle;
}

// Reused every frame: the light list is rebuilt per frame and read only within it.
const lightPool: LightSource[] = [];
const activeLights: LightSource[] = [];

function pushLight(
  x: number,
  y: number,
  radius: number,
  r: number,
  g: number,
  b: number,
  intensity: number
): void {
  const idx = activeLights.length;
  let l = lightPool[idx];
  if (!l) {
    l = { x: 0, y: 0, radius: 0, r: 0, g: 0, b: 0, intensity: 0 };
    lightPool[idx] = l;
  }
  l.x = x;
  l.y = y;
  l.radius = radius;
  l.r = r;
  l.g = g;
  l.b = b;
  l.intensity = intensity;
  activeLights.push(l);
}

const rgbCache = new Map<string, [number, number, number]>();
function cachedRgb(hex: string): [number, number, number] {
  let rgb = rgbCache.get(hex);
  if (!rgb) {
    rgb = hexToRgb255(hex);
    rgbCache.set(hex, rgb);
  }
  return rgb;
}

/** Returns a shared array that is overwritten on the next call. */
export function collectActiveLights(
  engine: GameEngine,
  biomeLightSpots: BiomeLightSpot[]
): LightSource[] {
  activeLights.length = 0;
  const isMenuBg = isMenuBackgroundMode(engine.mode);
  const pMult = engine.player.stats.lightRadiusMult;

  if (isMenuBg) {
    const flicker = Math.sin(engine.time * 9) * 6;
    pushLight(WORLD_W / 2, WORLD_H / 2 - 2, 145 + flicker, 255, 165, 65, 1.05);
  } else {
    for (const pl of engine.players) {
      const auraR = pl.downed
        ? 42
        : (pl.burnoutTimer > 0 ? 55 : pl.inOverdrive ? 124 : 92 + pl.heat * 0.25) *
          pl.stats.lightRadiusMult;
      if (pl.inOverdrive) pushLight(pl.x, pl.y, auraR, 255, 200, 96, 0.92);
      else pushLight(pl.x, pl.y, auraR, 255, 168, 92, 0.92);
    }
  }

  for (const prop of engine.props) {
    if (activeLights.length >= MAX_SHADER_LIGHTS) break;
    if (prop.kind !== 'torch' || !prop.lit) continue;
    if (
      prop.x + 110 < engine.camX ||
      prop.x - 110 > engine.camX + CANVAS_W ||
      prop.y + 110 < engine.camY ||
      prop.y - 110 > engine.camY + CANVAS_H
    ) {
      continue;
    }
    const flicker = Math.sin(engine.time * 11 + prop.id * 3) * 4;
    pushLight(prop.x, prop.y - 2, (88 + flicker) * pMult, 255, 138, 52, 0.94);
  }

  for (const spot of biomeLightSpots) {
    if (activeLights.length >= MAX_SHADER_LIGHTS) break;
    if (
      spot.x + 50 < engine.camX ||
      spot.x - 50 > engine.camX + CANVAS_W ||
      spot.y + 50 < engine.camY ||
      spot.y - 50 > engine.camY + CANVAS_H
    ) {
      continue;
    }
    const [r, g, b] = cachedRgb(spot.color);
    pushLight(spot.x, spot.y, spot.r * 1.9, r, g, b, 0.65);
  }

  for (const pil of engine.pyrePillars) {
    if (activeLights.length >= MAX_SHADER_LIGHTS) break;
    const flicker = Math.sin(engine.time * 16 + pil.id) * 6;
    const r = pil.erupted ? pil.radius * 2.4 + flicker : pil.radius * 1.1;
    pushLight(pil.x, pil.y - 4, r, 255, 175, 65, pil.erupted ? 1.12 : 0.72);
  }

  for (const beam of engine.solarBeams) {
    if (activeLights.length >= MAX_SHADER_LIGHTS) break;
    pushLight(beam.originX, beam.originY, 105, 255, 210, 90, beam.telegraph > 0 ? 0.65 : 1.05);
  }

  for (const ring of engine.flareRings) {
    if (activeLights.length >= MAX_SHADER_LIGHTS) break;
    const [r, g, b] = cachedRgb(ring.color);
    pushLight(ring.x, ring.y, ring.maxRadius * 1.35, r, g, b, (ring.life / ring.maxLife) * 1.15);
  }

  return activeLights;
}

export function updatePostShaderUniforms(
  postFilter: EmberPostFilterBundle,
  engine: GameEngine,
  camX: number,
  camY: number,
  lights: LightSource[]
): void {
  const u = postFilter.uniforms.uniforms;
  const camUV = u.uCamUV as Float32Array;
  camUV[0] = camX / engine.room.worldW;
  camUV[1] = camY / engine.room.worldH;
  camUV[2] = CANVAS_W / engine.room.worldW;
  camUV[3] = CANVAS_H / engine.room.worldH;

  u.uTime = engine.time;
  u.uAspect = CANVAS_W / CANVAS_H;

  const p = engine.player;
  const isPlaying = engine.mode === 'playing';
  u.uOverdrive = isPlaying && p.inOverdrive ? 1.0 : 0.0;
  u.uHurt = p.hurtVignetteTimer > 0 ? Math.min(1, p.hurtVignetteTimer / 0.42) : 0.0;
  u.uBurnout = p.burnoutFlashTimer > 0 ? Math.min(1, p.burnoutFlashTimer / 0.35) : 0.0;

  const lp = postFilter.lightPosRad;
  const lc = postFilter.lightColor;
  for (let i = 0; i < MAX_SHADER_LIGHTS; i++) {
    const base = i * 4;
    const l = lights[i];
    if (!l) {
      lp[base + 2] = 0;
      lp[base + 3] = 0;
      continue;
    }
    lp[base] = (l.x - camX) / CANVAS_W;
    lp[base + 1] = (l.y - camY) / CANVAS_H;
    lp[base + 2] = l.radius / CANVAS_H;
    lp[base + 3] = l.intensity;

    lc[base] = l.r / 255;
    lc[base + 1] = l.g / 255;
    lc[base + 2] = l.b / 255;
    lc[base + 3] = 1;
  }

  const swArr = postFilter.shockwaves;
  for (let i = 0; i < MAX_SHADER_SHOCKWAVES; i++) {
    const base = i * 4;
    const sw = engine.shockwaves[i];
    if (!sw) {
      swArr[base + 3] = 0;
      continue;
    }
    const prog = sw.age / sw.maxAge;
    swArr[base] = (sw.x - camX) / CANVAS_W;
    swArr[base + 1] = (sw.y - camY) / CANVAS_H;
    swArr[base + 2] = (sw.maxRadius * prog) / CANVAS_H;
    swArr[base + 3] = sw.strength * (1 - prog);
  }

  postFilter.uniforms.update();
}

/** Decals never change once placed, so their geometry is rebuilt only when the list does. */
export interface DecalCacheState {
  count: number;
  firstX: number;
  firstY: number;
  lastX: number;
  lastY: number;
  lastR: number;
}

function renderDecals(engine: GameEngine, ctx: WorldPassContext): void {
  const decals = engine.decals;
  const sig = ctx.decalSig;
  const first = decals[0];
  const last = decals[decals.length - 1];
  if (
    sig.count === decals.length &&
    (decals.length === 0 ||
      (sig.firstX === first.x &&
        sig.firstY === first.y &&
        sig.lastX === last.x &&
        sig.lastY === last.y &&
        sig.lastR === last.radius))
  ) {
    return;
  }
  sig.count = decals.length;
  sig.firstX = first?.x ?? 0;
  sig.firstY = first?.y ?? 0;
  sig.lastX = last?.x ?? 0;
  sig.lastY = last?.y ?? 0;
  sig.lastR = last?.radius ?? 0;

  const g = ctx.decalGfx;
  g.clear();
  for (const d of decals) {
    g.ellipse(Math.round(d.x), Math.round(d.y), d.radius, d.radius * 0.65).fill({
      color: tintOf(d.color),
      alpha: d.alpha,
    });
  }
}

export function renderFloorAndGates(engine: GameEngine, ctx: WorldPassContext): void {
  renderDecals(engine, ctx);
  const g = ctx.floorGfx;
  g.clear();

  const lightPoolR = 52 * engine.player.stats.lightRadiusMult;
  const poolAlpha = engine.player.inLightPool ? 0.22 : 0.1;
  for (const prop of engine.props) {
    if (prop.kind !== 'torch' || !prop.lit) continue;
    g.circle(Math.round(prop.x), Math.round(prop.y), Math.round(lightPoolR)).stroke({
      width: 1,
      color: tintOf(PALETTE.EMBER_BRIGHT),
      alpha: poolAlpha,
    });
  }

  const biome = BIOMES[engine.room.biome];
  for (const door of engine.room.doors) {
    const dr = door.rect;
    g.rect(dr.x - 3, dr.y, 3, dr.h + 2).fill(tintOf(biome.wallTop));
    g.rect(dr.x + dr.w, dr.y, 3, dr.h + 2).fill(tintOf(biome.wallTop));
    g.rect(dr.x - 3, dr.y, 1, dr.h + 1).fill(tintOf(biome.wallHilite));
    g.rect(dr.x + dr.w + 2, dr.y, 1, dr.h + 1).fill(tintOf(biome.wallHilite));
    g.rect(dr.x - 2, dr.y, dr.w + 4, 3).fill(tintOf(biome.wallTrim));

    if (engine.room.gateLocked) {
      g.rect(dr.x, dr.y + 3, dr.w, dr.h - 3).fill(tintOf('#0f0c18'));
      for (let bx = dr.x + 4; bx < dr.x + dr.w; bx += 7) {
        g.rect(bx, dr.y + 3, 2, dr.h - 3).fill(tintOf(PALETTE.IRON_DARK));
      }
      const pulse = 0.5 + 0.4 * Math.sin(engine.time * 5);
      g.rect(dr.x + 2, dr.y + 8, dr.w - 4, 2).fill({ color: tintOf(PALETTE.CRIMSON), alpha: pulse });
    } else {
      g.rect(dr.x, dr.y + 3, dr.w, dr.h - 3).fill(tintOf('#090712'));
      const portalAlpha = 0.55 + 0.25 * Math.sin(engine.time * 6);
      g.rect(dr.x + 3, dr.y + 4, dr.w - 6, dr.h - 5).fill({
        color: tintOf(door.accent),
        alpha: portalAlpha,
      });
      g.rect(dr.x + 8, dr.y + 6, dr.w - 16, dr.h - 9).fill(tintOf(PALETTE.WHITE));

      const bob = Math.round(Math.sin(engine.time * 6) * 1.5);
      const cx = dr.x + dr.w / 2;
      const cy = dr.y + dr.h + 7 + bob;
      g.rect(cx - 1, cy - 3, 2, 6).fill(tintOf(door.accent));
      g.rect(cx - 3, cy - 1, 6, 2).fill(tintOf(door.accent));
      g.rect(cx - 5, cy + 1, 2, 2).fill(tintOf(door.accent));
      g.rect(cx + 3, cy + 1, 2, 2).fill(tintOf(door.accent));
    }
  }
}

export function renderHazards(engine: GameEngine, ctx: WorldPassContext): void {
  ctx.hazardPool.beginFrame();
  for (const h of engine.room.hazards) {
    let img: HTMLCanvasElement;
    if (h.kind === 'spike') {
      img =
        h.state === 'active'
          ? ctx.sprites.spikeActive
          : h.state === 'telegraph'
            ? ctx.sprites.spikeWarn
            : ctx.sprites.spikeIdle;
    } else {
      img =
        h.state === 'active'
          ? ctx.sprites.ventActive
          : h.state === 'telegraph'
            ? ctx.sprites.ventWarn
            : ctx.sprites.ventIdle;
    }
    const spr = ctx.hazardPool.acquire(ctx.texCache.get(img));
    spr.position.set(h.col * TILE_SIZE, h.row * TILE_SIZE);
  }
  ctx.hazardPool.endFrame();
}

export function renderEntities(engine: GameEngine, ctx: WorldPassContext): void {
  ctx.entityPool.beginFrame();
  const sh = ctx.entityShadowGfx;
  const cg = ctx.capeGfx;
  sh.clear();
  cg.clear();

  const isMenuBg = isMenuBackgroundMode(engine.mode);

  if (isMenuBg) {
    const frame = Math.abs(Math.floor(engine.time * 8)) % 2;
    const bImg = ctx.sprites.brazier[frame];
    sh.ellipse(WORLD_W / 2, WORLD_H / 2 + 6, 11, 5).fill({ color: 0x05040a, alpha: 0.55 });
    const bSpr = ctx.entityPool.acquire(ctx.texCache.get(bImg));
    bSpr.anchor.set(0.5, 0.5);
    bSpr.position.set(WORLD_W / 2, WORLD_H / 2);
    bSpr.zIndex = WORLD_H / 2;
  }

  for (const prop of engine.props) {
    if (prop.kind === 'torch') {
      const frame = Math.abs(Math.floor(engine.time * 8 + prop.id)) % 2;
      const img = prop.lit ? ctx.sprites.torchLit[frame] : ctx.sprites.torchUnlit;
      const spr = ctx.entityPool.acquire(ctx.texCache.get(img));
      spr.anchor.set(0.5, 0.5);
      spr.position.set(Math.round(prop.x), Math.round(prop.y));
      spr.zIndex = prop.y;
    } else if (prop.kind === 'merchant' || prop.kind === 'shrine') {
      const img = prop.kind === 'merchant' ? ctx.sprites.merchantNpc : ctx.sprites.shrineAltar;
      sh.ellipse(Math.round(prop.x), Math.round(prop.y + 6), 8, 3.5).fill({
        color: 0x05040a,
        alpha: 0.52,
      });
      const spr = ctx.entityPool.acquire(ctx.texCache.get(img));
      spr.anchor.set(0.5, 0.5);
      spr.position.set(Math.round(prop.x), Math.round(prop.y));
      spr.zIndex = prop.y;
    } else {
      const img =
        prop.kind === 'barrel'
          ? ctx.sprites.barrel
          : prop.kind === 'urn'
            ? ctx.sprites.urn
            : ctx.sprites.crate;
      sh.ellipse(Math.round(prop.x), Math.round(prop.y + 5), 6, 2.8).fill({
        color: 0x05040a,
        alpha: 0.52,
      });
      const spr = ctx.entityPool.acquire(ctx.texCache.get(img));
      spr.anchor.set(0.5, 0.5);
      spr.position.set(Math.round(prop.x), Math.round(prop.y));
      spr.zIndex = prop.y;
    }
  }

  for (const item of engine.pickups) {
    const bob = Math.round(Math.sin(item.bobPhase) * 1.5);
    sh.rect(Math.round(item.x - 3), Math.round(item.y + 3), 6, 2).fill({
      color: 0x05040a,
      alpha: 0.5,
    });
    const img =
      item.kind === 'xp'
        ? ctx.sprites.xpGem
        : item.kind === 'gold'
          ? ctx.sprites.coin
          : ctx.sprites.heartFull;
    const spr = ctx.entityPool.acquire(ctx.texCache.get(img));
    spr.anchor.set(0.5, 0.5);
    spr.position.set(Math.round(item.x), Math.round(item.y + bob));
    spr.zIndex = item.y;
  }

  for (const p of engine.players) {
    const heroSet = ctx.sprites.heroes[p.weaponId];
    const heroDef = WEAPONS[p.weaponId];

    for (const ghost of p.afterimages) {
      const gPair = heroSet.runFrames[0];
      const gImg = ghost.facing < 0 ? gPair.flipped : gPair.normal;
      const gSpr = ctx.entityPool.acquire(ctx.texCache.get(gImg));
      gSpr.anchor.set(0.5, 0.5);
      gSpr.scale.set(0.5, 0.5);
      gSpr.alpha = ghost.alpha * 0.55;
      gSpr.position.set(Math.round(ghost.x), Math.round(ghost.y));
      gSpr.zIndex = ghost.y - 0.5;
    }

    if (p.downed) {
      const bob = Math.sin(engine.time * 5 + p.slot) * 2;
      const dPair = heroSet.idleFrames[0];
      const dSpr = ctx.entityPool.acquire(ctx.texCache.get(dPair.normal));
      dSpr.anchor.set(0.5, 0.5);
      dSpr.scale.set(0.5, 0.5);
      dSpr.alpha = 0.48 + 0.15 * Math.sin(engine.time * 8);
      dSpr.position.set(Math.round(p.x), Math.round(p.y + bob));
      dSpr.zIndex = p.y;
      continue;
    }

    const blinkHide =
      p.invulnTimer > 0 && p.dashTimer <= 0 && Math.floor(engine.time * 24) % 2 === 0;
    if (blinkHide) continue;

    if (engine.players.length > 1) {
      sh.ellipse(Math.round(p.x), Math.round(p.y + 8), 9, 4).stroke({
        width: 1,
        color: tintOf(p.accentColor),
        alpha: 0.48,
      });
    }

    if (p.capeHistory.length >= 3) {
      const sway = Math.sin(engine.time * 5 + p.slot) * 1.4;
      for (let idx = p.capeHistory.length - 1; idx >= 1; idx--) {
        const pt = p.capeHistory[idx];
        const w = 8 - idx;
        const h = 6 - idx;
        const cx = Math.round(pt.x - p.facing * idx * 1.2 + sway * (idx * 0.4));
        const cy = Math.round(pt.y + idx * 1.1);
        cg.rect(cx - Math.round(w / 2) - 1, cy - 1, w + 2, h + 2).fill(tintOf(PALETTE.OUTLINE));
        cg.rect(cx - Math.round(w / 2), cy, w, h).fill(
          tintOf(idx === p.capeHistory.length - 1 ? heroDef.capeTrim : heroDef.capeColor)
        );
      }
    }

    sh.ellipse(Math.round(p.x), Math.round(p.y + 8), 7, 3.2).fill({
      color: 0x05040a,
      alpha: 0.55,
    });

    const frames = p.moving ? heroSet.runFrames : heroSet.idleFrames;
    const frameIdx = Math.abs(Math.floor(p.animTime * (p.moving ? 11 : 4.5))) % frames.length;
    const pair = frames[frameIdx];
    const img =
      p.flashTimer > 0
        ? p.facing < 0
          ? pair.flashFlipped
          : pair.flash
        : p.facing < 0
          ? pair.flipped
          : pair.normal;

    let sx = 0.5;
    let sy = 0.5;
    if (p.dashTimer > 0) {
      sx = 0.62;
      sy = 0.4;
    } else if (p.moving) {
      const bob = Math.sin(p.animTime * 18) * 0.03;
      sx = 0.5 - bob;
      sy = 0.5 + bob;
    }

    const spr = ctx.entityPool.acquire(ctx.texCache.get(img));
    spr.anchor.set(0.5, 1.0);
    spr.scale.set(sx, sy);
    spr.position.set(Math.round(p.x), Math.round(p.y + 9));
    spr.zIndex = p.y;

    if (!isMenuBg) {
      const wImg = ctx.sprites.heldWeapons[p.weaponId];
      const kick = p.recoilTimer > 0 ? -(p.recoilTimer / 0.12) * 3.2 : 0;
      const pivotDist = 6 + kick;
      const hx = Math.round(p.x + Math.cos(p.aimAngle) * pivotDist);
      const hy = Math.round(p.y + 1 + Math.sin(p.aimAngle) * pivotDist);
      const wSpr = ctx.entityPool.acquire(ctx.texCache.get(wImg));
      wSpr.anchor.set(0.15, 0.5);
      wSpr.position.set(hx, hy);
      wSpr.rotation = p.aimAngle;
      wSpr.scale.set(1, Math.cos(p.aimAngle) < 0 ? -1 : 1);
      wSpr.zIndex = p.y + (Math.sin(p.aimAngle) > 0 ? 0.4 : -0.4);
    }
  }

  for (const keg of engine.rollingKegs) {
    sh.ellipse(Math.round(keg.x), Math.round(keg.y + 5), 7, 3).fill({
      color: 0x05040a,
      alpha: 0.55,
    });
    const kSpr = ctx.entityPool.acquire(ctx.texCache.get(ctx.sprites.barrel));
    kSpr.anchor.set(0.5, 0.5);
    kSpr.position.set(Math.round(keg.x), Math.round(keg.y));
    kSpr.rotation = engine.time * 12;
    kSpr.tint = keg.empowered ? PALETTE.EMBER_BRIGHT : '#ffcf96';
    kSpr.zIndex = keg.y;
  }

  for (const e of engine.enemies) {
    if (e.state === 'spawning') continue;
    drawEnemyToPool(ctx, e);
  }

  ctx.entityPool.endFrame();
}

function drawEnemyToPool(ctx: WorldPassContext, e: Enemy): void {
  const sh = ctx.entityShadowGfx;
  sh.ellipse(
    Math.round(e.x),
    Math.round(e.y + e.radius - 1),
    e.radius,
    Math.max(2, e.radius * 0.45)
  ).fill({ color: 0x05040a, alpha: 0.52 });

  const frame = Math.abs(Math.floor(e.animTime * 5)) % 2;
  let pair: SpritePair;
  if (e.kind === 'slime') pair = ctx.sprites.slime[frame];
  else if (e.kind === 'mini_slime') pair = ctx.sprites.miniSlime[frame];
  else if (e.kind === 'skeleton') pair = ctx.sprites.skeleton[frame];
  else if (e.kind === 'imp') pair = ctx.sprites.imp[frame];
  else if (e.kind === 'brute') pair = ctx.sprites.brute[frame];
  else if (e.kind === 'shade') pair = ctx.sprites.shade[frame];
  else if (e.bossVariant === 'shade') pair = ctx.sprites.bossShade[frame];
  else if (e.bossVariant === 'seraph') pair = ctx.sprites.bossSeraph[frame];
  else pair = ctx.sprites.bossWarden[frame];

  const img =
    e.flashTimer > 0
      ? e.facing < 0
        ? pair.flashFlipped
        : pair.flash
      : e.facing < 0
        ? pair.flipped
        : pair.normal;

  let sx = 1;
  let sy = 1;
  if (e.flashTimer > 0) {
    sx = 1.18;
    sy = 0.84;
  } else if (e.kind === 'slime' || e.kind === 'mini_slime') {
    const hop = Math.sin(e.animTime * 7) * 0.14;
    sx = 1 - hop;
    sy = 1 + hop;
  }

  const spr = ctx.entityPool.acquire(ctx.texCache.get(img));
  spr.anchor.set(0.5, 1.0);
  spr.scale.set(sx, sy);
  spr.position.set(Math.round(e.x), Math.round(e.y + pair.h / 2));
  spr.zIndex = e.y;
  if (e.isDecoy) {
    spr.alpha = 0.62;
    spr.tint = PALETTE.VIOLET;
  }

  if (e.slowTimer > 0) {
    sh.circle(Math.round(e.x), Math.round(e.y), e.radius + 2).stroke({
      width: 1,
      color: tintOf(PALETTE.CYAN),
      alpha: 0.65,
    });
  }

  if (e.kind !== 'boss' && e.hp < e.maxHp) {
    const bw = Math.max(10, e.radius * 2);
    const bx = Math.round(e.x - bw / 2);
    const by = Math.round(e.y - pair.h / 2 - 4);
    sh.rect(bx - 1, by - 1, bw + 2, 4).fill(tintOf(PALETTE.OUTLINE));
    sh.rect(bx, by, Math.max(1, Math.round((e.hp / e.maxHp) * bw)), 2).fill(tintOf(PALETTE.CRIMSON));
  }
}

export function renderEmissiveCombat(
  engine: GameEngine,
  ctx: WorldPassContext,
  ox: number,
  oy: number
): void {
  ctx.glowPool.beginFrame();
  ctx.emissivePool.beginFrame();
  const g = ctx.combatGfx;
  g.clear();

  const addGlow = (x: number, y: number, radius: number, color: string, alpha: number) => {
    const spr = ctx.glowPool.acquire(ctx.glowTex);
    spr.anchor.set(0.5, 0.5);
    spr.position.set(x, y);
    const scale = radius / 32;
    spr.scale.set(scale, scale);
    spr.tint = tintOf(color);
    spr.alpha = alpha;
    spr.blendMode = 'add';
  };

  const isMenuBg = isMenuBackgroundMode(engine.mode);

  if (isMenuBg) {
    const flicker = Math.sin(engine.time * 9) * 5;
    addGlow(WORLD_W / 2, WORLD_H / 2 - 2, 56 + flicker, PALETTE.EMBER, 0.45);
  }

  for (const prop of engine.props) {
    if (prop.kind !== 'torch' || !prop.lit) continue;
    const flicker = Math.sin(engine.time * 11 + prop.id * 3) * 3;
    addGlow(prop.x, prop.y - 2, 26 + flicker, PALETTE.EMBER, 0.36);
  }

  for (const pl of engine.players) {
    if (!pl.downed && pl.inOverdrive) {
      addGlow(pl.x, pl.y, 30, PALETTE.EMBER_BRIGHT, 0.32);
    }
    if (!pl.downed && pl.aegisTimer > 0) {
      const shieldR = pl.radius + 14;
      const halfArc = pl.aegisEmpowered ? 1.55 : 1.05;
      const a0 = pl.aegisAngle - halfArc;
      const a1 = pl.aegisAngle + halfArc;
      const outerCol = pl.aegisEmpowered ? PALETTE.EMBER_BRIGHT : PALETTE.CYAN;
      g.arc(Math.round(pl.x), Math.round(pl.y), shieldR, a0, a1).stroke({
        width: 4,
        color: tintOf(outerCol),
        alpha: 0.9,
      });
      g.arc(Math.round(pl.x), Math.round(pl.y), shieldR - 2, a0 + 0.12, a1 - 0.12).stroke({
        width: 2,
        color: tintOf(PALETTE.WHITE),
        alpha: 0.92,
      });
      addGlow(
        pl.x + Math.cos(pl.aegisAngle) * 10,
        pl.y + Math.sin(pl.aegisAngle) * 10,
        28,
        outerCol,
        0.5
      );
    }
  }

  for (const pil of engine.pyrePillars) {
    if (!pil.erupted) {
      const prog = 1 - pil.fuse / pil.maxFuse;
      const r = Math.max(6, Math.round(pil.radius * prog));
      g.circle(pil.x, pil.y, pil.radius).stroke({ width: 1, color: tintOf(PALETTE.EMBER), alpha: 0.55 });
      g.circle(pil.x, pil.y, r).stroke({ width: 2, color: tintOf(PALETTE.EMBER_BRIGHT), alpha: 0.9 });
      addGlow(pil.x, pil.y, pil.radius * 0.9, PALETTE.EMBER, 0.35);
    } else {
      const flicker = Math.sin(engine.time * 22 + pil.id) * 2;
      const alpha = Math.min(1, pil.life / 0.8);
      const colH = 28 + flicker;
      g.ellipse(pil.x, pil.y + 2, 9, 4).fill({ color: tintOf(PALETTE.EMBER_DARK), alpha: alpha * 0.8 });
      g.rect(pil.x - 5, pil.y - colH, 10, colH).fill({ color: tintOf(PALETTE.EMBER), alpha: alpha * 0.85 });
      g.rect(pil.x - 2, pil.y - colH + 3, 4, colH - 3).fill({
        color: tintOf(pil.empowered ? PALETTE.CYAN : PALETTE.EMBER_BRIGHT),
        alpha: alpha * 0.95,
      });
      g.circle(pil.x, pil.y - colH, 5).fill({ color: tintOf(PALETTE.WHITE), alpha: alpha * 0.75 });
      g.circle(pil.x, pil.y, pil.radius + 32).stroke({
        width: 1,
        color: tintOf(PALETTE.EMBER_BRIGHT),
        alpha: alpha * 0.16,
      });
      addGlow(pil.x, pil.y - 10, pil.radius * 1.4, PALETTE.EMBER_BRIGHT, alpha * 0.52);
    }
  }

  for (const beam of engine.solarBeams) {
    const ex = beam.originX + Math.cos(beam.angle) * beam.length;
    const ey = beam.originY + Math.sin(beam.angle) * beam.length;
    if (beam.telegraph > 0) {
      drawDashedLine(g, beam.originX, beam.originY, ex, ey, PALETTE.EMBER_BRIGHT, 2, 0.75);
    } else {
      const fade = Math.min(1, beam.life * 2);
      g.moveTo(beam.originX, beam.originY)
        .lineTo(ex, ey)
        .stroke({ width: beam.width, color: tintOf(PALETTE.EMBER), alpha: fade * 0.45 });
      g.moveTo(beam.originX, beam.originY)
        .lineTo(ex, ey)
        .stroke({ width: beam.width * 0.5, color: tintOf(PALETTE.EMBER_BRIGHT), alpha: fade * 0.85 });
      g.moveTo(beam.originX, beam.originY)
        .lineTo(ex, ey)
        .stroke({ width: 2, color: tintOf(PALETTE.WHITE), alpha: fade });
      addGlow(beam.originX, beam.originY, 44, PALETTE.EMBER_BRIGHT, fade * 0.55);
    }
  }

  for (const mf of engine.muzzleFlashes) {
    const a = mf.life / mf.maxLife;
    g.circle(Math.round(mf.x), Math.round(mf.y), mf.radius).fill({ color: tintOf(mf.color), alpha: a });
    g.rect(Math.round(mf.x - 1), Math.round(mf.y - 1), 2, 2).fill({
      color: tintOf(PALETTE.WHITE),
      alpha: a,
    });
    addGlow(mf.x, mf.y, mf.radius * 3, mf.color, a * 0.55);
  }

  for (const proj of engine.projectiles) {
    drawProjectile(g, proj);
    addGlow(proj.x, proj.y, proj.owner === 'player' ? 14 : 11, proj.color, 0.35);
  }

  for (const ring of engine.flareRings) {
    const t = 1 - ring.life / ring.maxLife;
    const r = Math.max(4, Math.round(ring.maxRadius * t));
    const a = Math.max(0, ring.life / ring.maxLife);
    g.circle(Math.round(ring.x), Math.round(ring.y), r).stroke({
      width: 3,
      color: tintOf(ring.color),
      alpha: a,
    });
    addGlow(ring.x, ring.y, r * 0.85, ring.color, a * 0.38);
  }

  for (const pt of engine.particles) {
    const a = Math.max(0, pt.life / pt.maxLife) * (pt.kind === 'smoke' ? 0.55 : 1);
    const sz = Math.max(1, Math.round(pt.size));
    const spr = ctx.emissivePool.acquire(ctx.pixelTex);
    spr.anchor.set(0.5, 0.5);
    spr.position.set(Math.round(pt.x), Math.round(pt.y));
    spr.scale.set(sz * 0.5, sz * 0.5);
    spr.tint = tintOf(pt.color);
    spr.alpha = a;
    if (pt.kind !== 'smoke' && pt.kind !== 'dust' && pt.kind !== 'debris') {
      spr.blendMode = 'add';
    }
  }

  for (const m of engine.ambientParticles) {
    const fade = Math.min(1, m.life) * Math.min(1, (m.maxLife - m.life) * 2);
    g.rect(Math.round(m.x), Math.round(m.y), 1, 1).fill({
      color: tintOf(m.color),
      alpha: fade * 0.6,
    });
  }

  for (const e of engine.enemies) {
    if (e.state === 'spawning') {
      const progress = 1 - Math.max(0, e.stateTimer / e.spawnDuration);
      const r = Math.max(2, Math.round(e.radius * (1.2 - progress * 0.4)));
      g.ellipse(Math.round(e.x), Math.round(e.y + 3), r, Math.round(r * 0.6)).stroke({
        width: 1,
        color: tintOf(PALETTE.CRIMSON),
      });
    } else {
      const eyeCol = e.kind === 'shade' ? PALETTE.CYAN : PALETTE.EMBER_BRIGHT;
      g.rect(Math.round(e.x - 2), Math.round(e.y - 2), 1, 1).fill(tintOf(eyeCol));
      g.rect(Math.round(e.x + 1), Math.round(e.y - 2), 1, 1).fill(tintOf(eyeCol));

      if (e.state === 'windup') {
        if (e.kind === 'brute' || (e.kind === 'boss' && e.bossPatternIndex % 3 === 2)) {
          const pulse = 0.72 + 0.25 * Math.sin(engine.time * 24);
          drawDashedLine(g, e.x, e.y, e.telegraphX, e.telegraphY, PALETTE.CRIMSON, 2, pulse);
        } else {
          g.circle(Math.round(e.x), Math.round(e.y), e.radius + 3).stroke({
            width: 1,
            color: tintOf(PALETTE.EMBER_BRIGHT),
            alpha: 0.9,
          });
        }
      }
    }
  }

  for (const arc of engine.lightningArcs) {
    if (arc.points.length < 2) continue;
    const a = arc.life / arc.maxLife;
    g.moveTo(arc.points[0].x, arc.points[0].y);
    for (let i = 1; i < arc.points.length; i++) {
      g.lineTo(arc.points[i].x, arc.points[i].y);
    }
    g.stroke({ width: 1.5, color: tintOf(PALETTE.CYAN), alpha: a });
  }

  if (!isMenuBg) {
    for (const pl of engine.players) {
      if (pl.downed) {
        const endAng = -Math.PI / 2 + Math.PI * 2 * Math.max(0.08, pl.reviveProgress);
        g.arc(Math.round(pl.x), Math.round(pl.y), 12, -Math.PI / 2, endAng).stroke({
          width: 2,
          color: tintOf(PALETTE.CYAN),
        });
      } else {
        const bw = 16;
        const bx = Math.round(pl.x - bw / 2);
        const by = Math.round(pl.y + 12);
        g.rect(bx - 1, by - 1, bw + 2, 4).fill(tintOf(PALETTE.OUTLINE));
        g.rect(bx, by, bw, 2).fill(tintOf('#1b1628'));
        const fillW = Math.round((pl.heat / 100) * bw);
        const hCol =
          pl.burnoutTimer > 0
            ? PALETTE.CRIMSON
            : pl.inOverdrive
              ? PALETTE.EMBER_BRIGHT
              : PALETTE.EMBER;
        if (fillW > 0) g.rect(bx, by, fillW, 2).fill(tintOf(hCol));
      }
    }
  }

  ctx.glowPool.endFrame();
  ctx.emissivePool.endFrame();

  const lctx = ctx.worldLabelCtx;
  lctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  const livingCount = Math.max(1, engine.players.filter((pl) => !pl.downed).length);

  engine.room.doors.forEach((door, doorIdx) => {
    const dg = door.rect;
    const lx = Math.round(dg.x + dg.w / 2 + ox);
    const ly = Math.round(dg.y + dg.h + (engine.room.gateLocked ? 5 : 16) + oy);
    drawPixelText(lctx, door.label, lx, ly, engine.room.gateLocked ? '#938ab0' : door.accent, {
      align: 'center',
    });
    if (engine.players.length > 1 && !engine.room.gateLocked && engine.doorVoteCounts[doorIdx] > 0) {
      drawPixelText(
        lctx,
        `${engine.doorVoteCounts[doorIdx]}/${livingCount}`,
        lx,
        ly + 9,
        PALETTE.EMBER_BRIGHT,
        { align: 'center' }
      );
    }
  });

  if (engine.nearbyInteractable) {
    const pr = engine.nearbyInteractable;
    const prompt = pr.kind === 'merchant' ? '[E] TRADE' : '[E] COMMUNE';
    drawPixelText(lctx, prompt, Math.round(pr.x + ox), Math.round(pr.y - 19 + oy), PALETTE.EMBER_BRIGHT, {
      align: 'center',
    });
  }

  if (!isMenuBg) {
    if (engine.players.length > 1) {
      for (const pl of engine.players) {
        drawPixelText(lctx, pl.name, Math.round(pl.x + ox), Math.round(pl.y - 20 + oy), pl.accentColor, {
          align: 'center',
        });
        if (pl.downed) {
          drawPixelText(lctx, 'REVIVE', Math.round(pl.x + ox), Math.round(pl.y - 20 + oy), PALETTE.CYAN, {
            align: 'center',
          });
        }
      }
    } else if (engine.player.downed) {
      drawPixelText(
        lctx,
        'REVIVE',
        Math.round(engine.player.x + ox),
        Math.round(engine.player.y - 20 + oy),
        PALETTE.CYAN,
        { align: 'center' }
      );
    }
  }

  for (const ft of engine.floatingTexts) {
    lctx.save();
    lctx.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
    drawPixelText(lctx, ft.text, Math.round(ft.x + ox), Math.round(ft.y - 5 + oy), ft.color, {
      align: 'center',
    });
    lctx.restore();
  }

  ctx.worldLabelTex.source.update();
}

function drawProjectile(g: Graphics, proj: Projectile): void {
  const n = proj.trail.length;
  for (let i = 0; i < n; i++) {
    const pt = proj.trail[i];
    const frac = (i + 1) / (n + 1);
    const sz = Math.max(1, Math.round(proj.radius * frac * 1.4));
    g.rect(Math.round(pt.x - sz / 2), Math.round(pt.y - sz / 2), sz, sz).fill({
      color: tintOf(proj.color),
      alpha: frac * 0.55,
    });
  }

  if (proj.owner === 'enemy') {
    const px = Math.round(proj.x);
    const py = Math.round(proj.y);
    const r = Math.round(proj.radius);
    g.circle(px, py, r + 1.5).fill(tintOf(PALETTE.OUTLINE));
    g.circle(px, py, r + 0.5).fill(tintOf(proj.color));
    g.rect(px - 1, py - 1, 2, 2).fill(tintOf(PALETTE.WHITE));
  } else {
    const ang = Math.atan2(proj.vy, proj.vx);
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const len = Math.max(5, Math.round(proj.radius * 2.4));
    const wid = Math.max(3, Math.round(proj.radius * 1.35));
    const x1 = proj.x - cos * (len * 0.5);
    const y1 = proj.y - sin * (len * 0.5);
    const x2 = proj.x + cos * (len * 0.5);
    const y2 = proj.y + sin * (len * 0.5);
    g.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: wid + 2, color: tintOf(PALETTE.OUTLINE) });
    g.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: wid, color: tintOf(proj.color) });
    g.moveTo(proj.x - cos * (len * 0.25), proj.y - sin * (len * 0.25))
      .lineTo(proj.x + cos * (len * 0.35), proj.y + sin * (len * 0.35))
      .stroke({ width: 2, color: tintOf(proj.coreColor) });
  }
}

function drawDashedLine(
  g: Graphics,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width: number,
  alpha: number
): void {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist < 1) return;
  const dx = (x2 - x1) / dist;
  const dy = (y2 - y1) / dist;
  for (let t = 0; t < dist; t += 7) {
    const segEnd = Math.min(t + 4, dist);
    g.moveTo(x1 + dx * t, y1 + dy * t)
      .lineTo(x1 + dx * segEnd, y1 + dy * segEnd)
      .stroke({ width, color, alpha });
  }
}
