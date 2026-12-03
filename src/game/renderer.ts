import { GameEngine } from './engine';
import { BIOMES, PALETTE } from './palette';
import { drawPixelText, measurePixelText } from './pixelFont';
import { CANVAS_H, CANVAS_W, TILE_SIZE } from './rooms';
import { getSprites, SpriteBank, SpritePair } from './sprites';
import { Enemy, Projectile } from './types';

const BLOOM_W = 120;
const BLOOM_H = 68;

export class GameRenderer {
  private sprites: SpriteBank;
  private cachedRoomVersion = -1;
  private roomBgCanvas: HTMLCanvasElement;
  private roomBgCtx: CanvasRenderingContext2D;
  private lightCanvas: HTMLCanvasElement;
  private lightCtx: CanvasRenderingContext2D;
  private bloomCanvas: HTMLCanvasElement;
  private bloomCtx: CanvasRenderingContext2D;
  private biomeLightSpots: { x: number; y: number; color: string; r: number }[] = [];

  constructor() {
    this.sprites = getSprites();

    this.roomBgCanvas = document.createElement('canvas');
    this.roomBgCanvas.width = CANVAS_W;
    this.roomBgCanvas.height = CANVAS_H;
    this.roomBgCtx = this.roomBgCanvas.getContext('2d')!;
    this.roomBgCtx.imageSmoothingEnabled = false;

    this.lightCanvas = document.createElement('canvas');
    this.lightCanvas.width = CANVAS_W;
    this.lightCanvas.height = CANVAS_H;
    this.lightCtx = this.lightCanvas.getContext('2d')!;

    this.bloomCanvas = document.createElement('canvas');
    this.bloomCanvas.width = BLOOM_W;
    this.bloomCanvas.height = BLOOM_H;
    this.bloomCtx = this.bloomCanvas.getContext('2d')!;
  }

  private bakeRoomBackground(engine: GameEngine): void {
    const ctx = this.roomBgCtx;
    const room = engine.room;
    const biome = BIOMES[room.biome];
    const floorSet = this.sprites.biomeFloorTiles[room.biome];
    const wallTile = this.sprites.biomeWallTile[room.biome];
    const pillarTile = this.sprites.biomePillarTile[room.biome];
    this.biomeLightSpots = [];

    ctx.fillStyle = PALETTE.BG_VOID;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // 1. Calm flagstone floor slabs
    for (let r = 0; r < room.rows; r++) {
      for (let c = 0; c < room.cols; c++) {
        const variant = room.floorVariants[r][c] % floorSet.length;
        ctx.drawImage(floorSet[variant], c * TILE_SIZE, r * TILE_SIZE);
      }
    }

    // 2. Biome storytelling floor art
    if (room.biome === 'crypt') {
      // Tattered crimson runner carpet leading from spawn toward north gates
      const runnerX = CANVAS_W / 2 - 14;
      for (let y = 34; y < CANVAS_H - 34; y += 4) {
        if ((y * 13) % 29 === 0) continue; // tattered holes
        ctx.fillStyle = biome.carpetA;
        ctx.fillRect(runnerX, y, 28, 4);
        ctx.fillStyle = biome.carpetB;
        ctx.fillRect(runnerX + 3, y, 22, 2);
        ctx.fillStyle = PALETTE.GOLD_DARK;
        ctx.fillRect(runnerX + 1, y, 1, 4);
        ctx.fillRect(runnerX + 26, y, 1, 4);
      }
      // Horizontal runner branches toward Left & Right Gates
      ctx.fillStyle = biome.carpetA;
      ctx.fillRect(140, 34, 200, 12);
      ctx.fillStyle = biome.carpetB;
      ctx.fillRect(142, 37, 196, 6);

      // Scattered bone piles
      const boneSpots = [
        [44, 48],
        [420, 60],
        [54, 224],
        [414, 214],
      ];
      for (const [bx, by] of boneSpots) {
        ctx.drawImage(this.sprites.bonePile, bx, by);
      }
    } else if (room.biome === 'catacombs') {
      // Translucent cyan-glinted puddles & moss/fungi
      const puddles = [
        [96, 76, 26, 12],
        [360, 184, 30, 14],
        [156, 202, 22, 10],
      ];
      for (const [px, py, pw, ph] of puddles) {
        ctx.fillStyle = 'rgba(20, 56, 68, 0.72)';
        ctx.beginPath();
        ctx.ellipse(px, py, pw, ph, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(77, 238, 234, 0.22)';
        ctx.fillRect(px - Math.round(pw * 0.4), py - 2, Math.round(pw * 0.5), 1);
      }
      const mossSpots = [
        [36, 36],
        [426, 44],
        [42, 228],
        [418, 224],
      ];
      for (const [mx, my] of mossSpots) {
        ctx.drawImage(this.sprites.mossPatch, mx, my);
      }
      const shroomSpots = [
        [32, 82],
        [436, 196],
        [200, 32],
      ];
      for (const [sx, sy] of shroomSpots) {
        ctx.drawImage(this.sprites.mushroomCluster, sx, sy);
        this.biomeLightSpots.push({ x: sx + 6, y: sy + 3, color: PALETTE.CYAN, r: 16 });
      }
    } else {
      // Magma Sanctum: glowing lava cracks & charred iron grates
      const cracks = [
        [72, 68],
        [384, 72],
        [94, 206],
        [368, 204],
        [232, 142],
      ];
      for (const [lx, ly] of cracks) {
        ctx.drawImage(this.sprites.lavaCrack, lx, ly);
        this.biomeLightSpots.push({ x: lx + 7, y: ly + 4, color: PALETTE.EMBER, r: 18 });
      }
      // Charred iron floor grate
      ctx.fillStyle = PALETTE.OUTLINE;
      ctx.fillRect(224, 108, 32, 20);
      ctx.fillStyle = PALETTE.IRON_DARK;
      for (let gx = 226; gx < 254; gx += 4) {
        ctx.fillRect(gx, 110, 2, 16);
      }
    }

    // 3. Cast Ambient Occlusion Shadows from walls & pillars onto floor
    ctx.fillStyle = 'rgba(5, 4, 12, 0.44)';
    // Perimeter top/left wall floor shadow
    ctx.fillRect(16, 16, CANVAS_W - 32, 6);
    ctx.fillRect(16, 16, 4, CANVAS_H - 32);
    // Interior obstacle cast shadows (south +6px, east +4px)
    for (let idx = 6; idx < room.obstacles.length; idx++) {
      const obs = room.obstacles[idx];
      ctx.fillRect(obs.x + 3, obs.y + obs.h, obs.w + 1, 6);
      ctx.fillRect(obs.x + obs.w, obs.y + 4, 4, obs.h - 4);
    }

    // 4. 2.5D Walls & Pillars
    for (let idx = 0; idx < room.obstacles.length; idx++) {
      const obs = room.obstacles[idx];
      const isPerimeter = idx < 6;
      const tile = isPerimeter ? wallTile : pillarTile;
      const cols = Math.round(obs.w / TILE_SIZE);
      const rows = Math.round(obs.h / TILE_SIZE);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          ctx.drawImage(tile, obs.x + c * TILE_SIZE, obs.y + r * TILE_SIZE);
        }
      }
    }

    // Wall chains in Ashen Crypt
    if (room.biome === 'crypt') {
      for (const cx of [52, 184, 294, 424]) {
        ctx.drawImage(this.sprites.wallChain, cx, 10);
      }
    }

    this.cachedRoomVersion = engine.roomVersion;
  }

  public render(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    ctx.imageSmoothingEnabled = false;

    if (this.cachedRoomVersion !== engine.roomVersion) {
      this.bakeRoomBackground(engine);
    }

    ctx.save();
    let shakeX = 0;
    let shakeY = 0;
    if (engine.shakeTimer > 0) {
      const mag = engine.shakeIntensity * (engine.shakeTimer / 0.25);
      shakeX = Math.round((Math.random() - 0.5) * 2 * Math.min(mag, 5));
      shakeY = Math.round((Math.random() - 0.5) * 2 * Math.min(mag, 5));
    }

    // Bounded camera look-ahead + screen shake (clamped cleanly)
    const worldOx = Math.round(-engine.camX + shakeX);
    const worldOy = Math.round(-engine.camY + shakeY);

    ctx.fillStyle = PALETTE.BG_VOID;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.translate(worldOx, worldOy);

    // 1. Cached biome floor, cast shadows & 2.5D stonework
    ctx.drawImage(this.roomBgCanvas, 0, 0);

    // 2. Floor decals & warm light-pool aura rings
    this.drawDecalsAndLightPools(ctx, engine);

    // 3. Recessed Arched North Gates
    this.drawNorthGates(ctx, engine);

    // 4. Y-sorted entities (props, Title brazier, pickups, afterimages, player + held weapon, enemies)
    this.drawEntitiesSorted(ctx, engine);

    // 5. Player projectile trails, player bolts, Flare Rings & particles
    this.drawPlayerProjectilesAndParticles(ctx, engine);

    // 6. HD-2D Colored Dusk + Moving Spell Lights
    this.drawSoftDuskPass(ctx, engine);

    // 7. Quarter-Resolution Additive Bloom Pass
    this.drawBloomPass(ctx, engine);

    // 8. Biome ambient drifting embers / spores
    this.drawAmbientMotes(ctx, engine);

    // 9. High-Contrast Top Layer (Enemy eyes, telegraphs, enemy bullets, lightning, combat text, diegetic heat)
    this.drawHighContrastCombatPass(ctx, engine);

    ctx.restore();

    // 10. Screen-space Reactive Vignettes (Overdrive / Hurt / Burnout)
    this.drawReactiveVignettes(ctx, engine);

    // 11. Screen-space Sculpted Pixel Bitmap HUD & Reactive Crosshair
    if (engine.mode !== 'title') {
      this.drawHud(ctx, engine);
    }

    if (engine.mode === 'playing') {
      this.drawCrosshair(ctx, engine);
    }

    // 12. Room transition fade
    if (engine.roomTransitionAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, engine.roomTransitionAlpha);
      ctx.fillStyle = PALETTE.BG_VOID;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.restore();
    }
  }

  private drawDecalsAndLightPools(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const d of engine.decals) {
      ctx.save();
      ctx.globalAlpha = d.alpha;
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.ellipse(Math.round(d.x), Math.round(d.y), d.radius, d.radius * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const lightPoolR = 52 * engine.player.stats.lightRadiusMult;
    for (const prop of engine.props) {
      if (prop.kind !== 'torch' || !prop.lit) continue;
      ctx.save();
      ctx.globalAlpha = engine.player.inLightPool ? 0.2 : 0.09;
      ctx.strokeStyle = PALETTE.EMBER_BRIGHT;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(Math.round(prop.x), Math.round(prop.y), Math.round(lightPoolR), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawNorthGates(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const biome = BIOMES[engine.room.biome];
    for (const door of engine.room.doors) {
      const g = door.rect;
      // Recessed stone arch pillars framing the doorway
      ctx.fillStyle = biome.wallTop;
      ctx.fillRect(g.x - 3, g.y, 3, g.h + 2);
      ctx.fillRect(g.x + g.w, g.y, 3, g.h + 2);
      ctx.fillStyle = biome.wallHilite;
      ctx.fillRect(g.x - 3, g.y, 1, g.h + 1);
      ctx.fillRect(g.x + g.w + 2, g.y, 1, g.h + 1);
      ctx.fillStyle = biome.wallTrim;
      ctx.fillRect(g.x - 2, g.y, g.w + 4, 3);

      if (engine.room.gateLocked) {
        ctx.fillStyle = '#0f0c18';
        ctx.fillRect(g.x, g.y + 3, g.w, g.h - 3);
        // Iron portcullis bars + pulsing crimson rune seal
        ctx.fillStyle = PALETTE.IRON_DARK;
        for (let bx = g.x + 4; bx < g.x + g.w; bx += 7) {
          ctx.fillRect(bx, g.y + 3, 2, g.h - 3);
        }
        const pulse = 0.5 + 0.4 * Math.sin(engine.time * 5);
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.fillStyle = PALETTE.CRIMSON;
        ctx.fillRect(g.x + 2, g.y + 8, g.w - 4, 2);
        ctx.restore();
      } else {
        // Swirling open portal arch
        ctx.fillStyle = '#090712';
        ctx.fillRect(g.x, g.y + 3, g.w, g.h - 3);
        ctx.save();
        ctx.globalAlpha = 0.55 + 0.25 * Math.sin(engine.time * 6);
        ctx.fillStyle = door.accent;
        ctx.fillRect(g.x + 3, g.y + 4, g.w - 6, g.h - 5);
        ctx.restore();
        ctx.fillStyle = PALETTE.WHITE;
        ctx.fillRect(g.x + 8, g.y + 6, g.w - 16, g.h - 9);

        // Bobbing directional chevron
        const bob = Math.round(Math.sin(engine.time * 6) * 1.5);
        const cx = g.x + g.w / 2;
        const cy = g.y + g.h + 7 + bob;
        ctx.fillStyle = door.accent;
        ctx.fillRect(cx - 1, cy - 3, 2, 6);
        ctx.fillRect(cx - 3, cy - 1, 6, 2);
        ctx.fillRect(cx - 5, cy + 1, 2, 2);
        ctx.fillRect(cx + 3, cy + 1, 2, 2);
      }

      const lx = Math.round(g.x + g.w / 2);
      const ly = g.y + g.h + (engine.room.gateLocked ? 5 : 16);
      drawPixelText(ctx, door.label, lx, ly, engine.room.gateLocked ? '#938ab0' : door.accent, {
        align: 'center',
      });
    }
  }

  private drawEntitiesSorted(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    type DrawItem = { sortY: number; draw: () => void };
    const items: DrawItem[] = [];

    // Animated Title Brazier centerpiece
    if (engine.mode === 'title') {
      items.push({
        sortY: 146,
        draw: () => {
          const frame = Math.abs(Math.floor(engine.time * 8)) % 2;
          const spr = this.sprites.brazier[frame];
          ctx.fillStyle = PALETTE.SHADOW;
          ctx.beginPath();
          ctx.ellipse(240, 152, 11, 5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.drawImage(spr, 240 - Math.round(spr.width / 2), 146 - Math.round(spr.height / 2));
        },
      });
    }

    for (const prop of engine.props) {
      items.push({
        sortY: prop.y,
        draw: () => {
          if (prop.kind === 'torch') {
            if (prop.lit) {
              const frame = Math.abs(Math.floor(engine.time * 8 + prop.id)) % 2;
              const sprite = this.sprites.torchLit[frame];
              ctx.drawImage(sprite, Math.round(prop.x - sprite.width / 2), Math.round(prop.y - sprite.height / 2));
            } else {
              const sprite = this.sprites.torchUnlit;
              ctx.drawImage(sprite, Math.round(prop.x - sprite.width / 2), Math.round(prop.y - sprite.height / 2));
            }
          } else if (prop.kind === 'merchant' || prop.kind === 'shrine') {
            const sprite = prop.kind === 'merchant' ? this.sprites.merchantNpc : this.sprites.shrineAltar;
            ctx.fillStyle = PALETTE.SHADOW;
            ctx.beginPath();
            ctx.ellipse(Math.round(prop.x), Math.round(prop.y + 6), 8, 3.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.drawImage(sprite, Math.round(prop.x - sprite.width / 2), Math.round(prop.y - sprite.height / 2));
            if (engine.nearbyInteractable?.id === prop.id) {
              const prompt = prop.kind === 'merchant' ? '[E] TRADE' : '[E] COMMUNE';
              drawPixelText(ctx, prompt, Math.round(prop.x), Math.round(prop.y - 19), PALETTE.EMBER_BRIGHT, {
                align: 'center',
              });
            }
          } else {
            const sprite = prop.kind === 'urn' ? this.sprites.urn : this.sprites.crate;
            ctx.fillStyle = PALETTE.SHADOW;
            ctx.beginPath();
            ctx.ellipse(Math.round(prop.x), Math.round(prop.y + 4), 5, 2.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.drawImage(sprite, Math.round(prop.x - sprite.width / 2), Math.round(prop.y - sprite.height / 2));
          }
        },
      });
    }

    for (const item of engine.pickups) {
      items.push({
        sortY: item.y,
        draw: () => {
          const bob = Math.round(Math.sin(item.bobPhase) * 1.5);
          ctx.fillStyle = PALETTE.SHADOW;
          ctx.fillRect(Math.round(item.x - 3), Math.round(item.y + 3), 6, 2);
          const sprite =
            item.kind === 'xp'
              ? this.sprites.xpGem
              : item.kind === 'gold'
                ? this.sprites.coin
                : this.sprites.heartFull;
          ctx.drawImage(
            sprite,
            Math.round(item.x - sprite.width / 2),
            Math.round(item.y - sprite.height / 2 + bob)
          );
        },
      });
    }

    for (const ghost of engine.player.afterimages) {
      items.push({
        sortY: ghost.y - 0.5,
        draw: () => {
          const pair = this.sprites.playerRun[0];
          const img = ghost.facing < 0 ? pair.flipped : pair.normal;
          ctx.save();
          ctx.globalAlpha = ghost.alpha * 0.55;
          ctx.drawImage(img, Math.round(ghost.x - pair.w / 2), Math.round(ghost.y - pair.h / 2));
          ctx.restore();
        },
      });
    }

    items.push({
      sortY: engine.player.y,
      draw: () => this.drawPlayer(ctx, engine),
    });

    for (const enemy of engine.enemies) {
      if (enemy.state === 'spawning') continue;
      items.push({
        sortY: enemy.y,
        draw: () => this.drawEnemy(ctx, enemy),
      });
    }

    items.sort((a, b) => a.sortY - b.sortY);
    for (const it of items) {
      it.draw();
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const p = engine.player;
    const blinkHide = p.invulnTimer > 0 && p.dashTimer <= 0 && Math.floor(engine.time * 24) % 2 === 0;
    if (blinkHide) return;

    ctx.fillStyle = PALETTE.SHADOW;
    ctx.beginPath();
    ctx.ellipse(Math.round(p.x), Math.round(p.y + 6), 6, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    const frames = p.moving ? this.sprites.playerRun : this.sprites.playerIdle;
    const frameIdx = Math.abs(Math.floor(p.animTime * (p.moving ? 9 : 3))) % 2;
    const pair = frames[frameIdx];
    const img =
      p.flashTimer > 0
        ? p.facing < 0
          ? pair.flashFlipped
          : pair.flash
        : p.facing < 0
          ? pair.flipped
          : pair.normal;

    // Subtle feet-anchored squash/stretch on dash & walk bob
    let sx = 1;
    let sy = 1;
    if (p.dashTimer > 0) {
      sx = 1.24;
      sy = 0.8;
    } else if (p.moving) {
      const bob = Math.sin(p.animTime * 18) * 0.06;
      sx = 1 - bob;
      sy = 1 + bob;
    }

    const footY = Math.round(p.y + pair.h / 2);
    ctx.save();
    ctx.translate(Math.round(p.x), footY);
    ctx.scale(sx, sy);
    ctx.drawImage(img, Math.round(-pair.w / 2), -pair.h);
    ctx.restore();

    // Actual rotating pixel-art weapon sprite with recoil kickback
    if (engine.mode !== 'title') {
      const weaponSpr = this.sprites.heldWeapons[p.weaponId];
      const kick = p.recoilTimer > 0 ? -(p.recoilTimer / 0.12) * 3.2 : 0;
      const pivotDist = 5 + kick;
      const hx = Math.round(p.x + Math.cos(p.aimAngle) * pivotDist);
      const hy = Math.round(p.y + 1 + Math.sin(p.aimAngle) * pivotDist);

      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(p.aimAngle);
      if (Math.cos(p.aimAngle) < 0) {
        ctx.scale(1, -1);
      }
      ctx.drawImage(weaponSpr, -2, Math.round(-weaponSpr.height / 2));
      ctx.restore();
    }
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy): void {
    ctx.fillStyle = PALETTE.SHADOW;
    ctx.beginPath();
    ctx.ellipse(
      Math.round(e.x),
      Math.round(e.y + e.radius - 1),
      e.radius,
      Math.max(2, e.radius * 0.45),
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    let pair: SpritePair;
    const frame = Math.abs(Math.floor(e.animTime * 5)) % 2;
    if (e.kind === 'slime') pair = this.sprites.slime[frame];
    else if (e.kind === 'mini_slime') pair = this.sprites.miniSlime[frame];
    else if (e.kind === 'skeleton') pair = this.sprites.skeleton[frame];
    else if (e.kind === 'imp') pair = this.sprites.imp[frame];
    else if (e.kind === 'brute') pair = this.sprites.brute[frame];
    else if (e.kind === 'shade') pair = this.sprites.shade[frame];
    else if (e.bossVariant === 'shade') pair = this.sprites.bossShade[frame];
    else if (e.bossVariant === 'seraph') pair = this.sprites.bossSeraph[frame];
    else pair = this.sprites.bossWarden[frame];

    const img =
      e.flashTimer > 0
        ? e.facing < 0
          ? pair.flashFlipped
          : pair.flash
        : e.facing < 0
          ? pair.flipped
          : pair.normal;

    // Feet-anchored squash & stretch on slime hops & hit wobble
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

    const footY = Math.round(e.y + pair.h / 2);
    ctx.save();
    ctx.translate(Math.round(e.x), footY);
    ctx.scale(sx, sy);
    ctx.drawImage(img, Math.round(-pair.w / 2), -pair.h);
    ctx.restore();

    if (e.slowTimer > 0) {
      ctx.save();
      ctx.globalAlpha = 0.65;
      ctx.strokeStyle = PALETTE.CYAN;
      ctx.beginPath();
      ctx.arc(Math.round(e.x), Math.round(e.y), e.radius + 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (e.kind !== 'boss' && e.hp < e.maxHp) {
      const bw = Math.max(10, e.radius * 2);
      const bx = Math.round(e.x - bw / 2);
      const by = Math.round(e.y - pair.h / 2 - 4);
      ctx.fillStyle = PALETTE.OUTLINE;
      ctx.fillRect(bx - 1, by - 1, bw + 2, 4);
      ctx.fillStyle = PALETTE.CRIMSON;
      ctx.fillRect(bx, by, Math.max(1, Math.round((e.hp / e.maxHp) * bw)), 2);
    }
  }

  private drawPlayerProjectilesAndParticles(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    // Muzzle flashes
    for (const mf of engine.muzzleFlashes) {
      ctx.save();
      ctx.globalAlpha = mf.life / mf.maxLife;
      ctx.fillStyle = mf.color;
      ctx.beginPath();
      ctx.arc(Math.round(mf.x), Math.round(mf.y), mf.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.WHITE;
      ctx.fillRect(Math.round(mf.x - 1), Math.round(mf.y - 1), 2, 2);
      ctx.restore();
    }

    // Player projectiles + tapered trails
    for (const proj of engine.projectiles) {
      if (proj.owner !== 'player') continue;
      this.drawProjectileTrail(ctx, proj);
      this.drawDirectionalProjectile(ctx, proj);
    }

    for (const ring of engine.flareRings) {
      const t = 1 - ring.life / ring.maxLife;
      const r = Math.max(4, Math.round(ring.maxRadius * t));
      ctx.save();
      ctx.globalAlpha = Math.max(0, ring.life / ring.maxLife);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(Math.round(ring.x), Math.round(ring.y), r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const pt of engine.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife) * (pt.kind === 'smoke' ? 0.55 : 1);
      ctx.fillStyle = pt.color;
      const sz = Math.max(1, Math.round(pt.size));
      ctx.fillRect(Math.round(pt.x - sz / 2), Math.round(pt.y - sz / 2), sz, sz);
      ctx.restore();
    }
  }

  private drawProjectileTrail(ctx: CanvasRenderingContext2D, proj: Projectile): void {
    const n = proj.trail.length;
    for (let i = 0; i < n; i++) {
      const pt = proj.trail[i];
      const frac = (i + 1) / (n + 1);
      ctx.save();
      ctx.globalAlpha = frac * 0.52;
      ctx.fillStyle = proj.color;
      const sz = Math.max(1, Math.round(proj.radius * frac * 1.4));
      ctx.fillRect(Math.round(pt.x - sz / 2), Math.round(pt.y - sz / 2), sz, sz);
      ctx.restore();
    }
  }

  private drawDirectionalProjectile(ctx: CanvasRenderingContext2D, proj: Projectile): void {
    const ang = Math.atan2(proj.vy, proj.vx);
    const len = proj.owner === 'player' ? Math.max(5, Math.round(proj.radius * 2.4)) : Math.round(proj.radius * 2);
    const wid = Math.max(3, Math.round(proj.radius * 1.35));

    ctx.save();
    ctx.translate(Math.round(proj.x), Math.round(proj.y));
    ctx.rotate(ang);

    // Dark crisp outline
    ctx.fillStyle = PALETTE.OUTLINE;
    ctx.fillRect(-Math.round(len / 2) - 1, -Math.round(wid / 2) - 1, len + 2, wid + 2);

    // Colored outer body
    ctx.fillStyle = proj.color;
    ctx.fillRect(-Math.round(len / 2), -Math.round(wid / 2), len, wid);

    // Hot white core
    ctx.fillStyle = proj.coreColor;
    ctx.fillRect(-Math.round(len / 3), -1, Math.max(2, Math.round(len * 0.6)), 2);

    ctx.restore();
  }

  private drawSoftDuskPass(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const lctx = this.lightCtx;
    const biome = BIOMES[engine.room.biome];
    const isSafe = engine.room.roomType === 'merchant' || engine.room.roomType === 'shrine';

    let baseDarkness = isSafe ? 0.28 : engine.room.roomType === 'cursed' ? 0.78 : 0.68;
    if (engine.mode === 'title') baseDarkness = 0.62;
    if (engine.player.ascensionLevel >= 2 && !isSafe) baseDarkness = Math.min(0.84, baseDarkness + 0.08);

    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    lctx.fillStyle = `rgba(${biome.duskTint}, ${baseDarkness})`;
    lctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    lctx.globalCompositeOperation = 'destination-out';

    const punchLight = (x: number, y: number, radius: number, strength = 1) => {
      const grad = lctx.createRadialGradient(x, y, radius * 0.14, x, y, radius);
      grad.addColorStop(0, `rgba(0,0,0,${strength})`);
      grad.addColorStop(0.6, `rgba(0,0,0,${strength * 0.62})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = grad;
      lctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    };

    const p = engine.player;
    const playerAuraR =
      (p.burnoutTimer > 0 ? 48 : p.inOverdrive ? 108 : 80 + p.heat * 0.25) * p.stats.lightRadiusMult;
    punchLight(p.x, p.y, playerAuraR, 0.96);

    if (engine.mode === 'title') {
      const flicker = Math.sin(engine.time * 9) * 6;
      punchLight(240, 146, 118 + flicker, 0.98);
    }

    for (const prop of engine.props) {
      if (prop.kind !== 'torch' || !prop.lit) continue;
      const flicker = Math.sin(engine.time * 10 + prop.id * 3) * 4;
      punchLight(prop.x, prop.y, (76 + flicker) * p.stats.lightRadiusMult, 0.98);
    }

    // Moving spell lights on every flying bolt
    for (const proj of engine.projectiles) {
      punchLight(proj.x, proj.y, proj.owner === 'player' ? 28 : 22, 0.78);
    }

    for (const mf of engine.muzzleFlashes) {
      punchLight(mf.x, mf.y, 44, (mf.life / mf.maxLife) * 0.9);
    }

    for (const ring of engine.flareRings) {
      punchLight(ring.x, ring.y, ring.maxRadius * 1.3, ring.life / ring.maxLife);
    }

    for (const spot of this.biomeLightSpots) {
      punchLight(spot.x, spot.y, spot.r, 0.55);
    }

    if (!engine.room.gateLocked) {
      for (const door of engine.room.doors) {
        punchLight(door.rect.x + door.rect.w / 2, door.rect.y + 12, 46, 0.88);
      }
    }

    ctx.drawImage(this.lightCanvas, 0, 0);
  }

  private drawBloomPass(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const bctx = this.bloomCtx;
    const sx = BLOOM_W / CANVAS_W;
    const sy = BLOOM_H / CANVAS_H;

    bctx.clearRect(0, 0, BLOOM_W, BLOOM_H);

    const drawGlowDot = (wx: number, wy: number, rWorld: number, color: string, alpha = 0.75) => {
      const gx = wx * sx;
      const gy = wy * sy;
      const gr = Math.max(2, rWorld * sx);
      const grad = bctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      bctx.save();
      bctx.globalAlpha = alpha;
      bctx.fillStyle = grad;
      bctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
      bctx.restore();
    };

    if (engine.mode === 'title') {
      const flicker = Math.sin(engine.time * 9) * 6;
      drawGlowDot(240, 142, 64 + flicker, PALETTE.EMBER, 0.85);
    }

    for (const prop of engine.props) {
      if (prop.kind !== 'torch' || !prop.lit) continue;
      const flicker = Math.sin(engine.time * 11 + prop.id * 3) * 4;
      drawGlowDot(prop.x, prop.y - 2, 36 + flicker, PALETTE.EMBER, 0.7);
    }

    const p = engine.player;
    if (p.inOverdrive) {
      drawGlowDot(p.x, p.y, 40, PALETTE.EMBER_BRIGHT, 0.55);
    }

    for (const proj of engine.projectiles) {
      drawGlowDot(proj.x, proj.y, 16, proj.color, 0.65);
    }

    for (const ring of engine.flareRings) {
      drawGlowDot(ring.x, ring.y, ring.maxRadius * 0.9, ring.color, (ring.life / ring.maxLife) * 0.8);
    }

    for (const spot of this.biomeLightSpots) {
      drawGlowDot(spot.x, spot.y, spot.r, spot.color, 0.45);
    }

    if (!engine.room.gateLocked) {
      for (const door of engine.room.doors) {
        drawGlowDot(door.rect.x + door.rect.w / 2, door.rect.y + 10, 26, door.accent, 0.6);
      }
    }

    // Upscale smoothly onto world canvas additively, then restore crisp pixels
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.48;
    ctx.drawImage(this.bloomCanvas, 0, 0, CANVAS_W, CANVAS_H);
    ctx.restore();
    ctx.imageSmoothingEnabled = false;
  }

  private drawAmbientMotes(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const m of engine.ambientParticles) {
      const fade = Math.min(1, m.life) * Math.min(1, (m.maxLife - m.life) * 2);
      ctx.save();
      ctx.globalAlpha = fade * 0.55;
      ctx.fillStyle = m.color;
      ctx.fillRect(Math.round(m.x), Math.round(m.y), 1, 1);
      ctx.restore();
    }
  }

  private drawHighContrastCombatPass(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    // 1. Enemy eye glints & telegraphs (never dimmed by dusk)
    for (const e of engine.enemies) {
      if (e.state === 'spawning') {
        const progress = 1 - Math.max(0, e.stateTimer / e.spawnDuration);
        const r = Math.max(2, Math.round(e.radius * (1.2 - progress * 0.4)));
        ctx.save();
        ctx.strokeStyle = PALETTE.CRIMSON;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(Math.round(e.x), Math.round(e.y + 3), r, Math.round(r * 0.6), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.fillStyle = e.kind === 'shade' ? PALETTE.CYAN : PALETTE.EMBER_BRIGHT;
        ctx.fillRect(Math.round(e.x - 2), Math.round(e.y - 2), 1, 1);
        ctx.fillRect(Math.round(e.x + 1), Math.round(e.y - 2), 1, 1);

        if (e.state === 'windup') {
          if (e.kind === 'brute' || (e.kind === 'boss' && e.bossPatternIndex % 3 === 2)) {
            ctx.save();
            ctx.globalAlpha = 0.72 + 0.25 * Math.sin(engine.time * 24);
            ctx.strokeStyle = PALETTE.CRIMSON;
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(e.x, e.y);
            ctx.lineTo(e.telegraphX, e.telegraphY);
            ctx.stroke();
            ctx.restore();
          } else {
            ctx.save();
            ctx.globalAlpha = 0.88;
            ctx.strokeStyle = PALETTE.EMBER_BRIGHT;
            ctx.beginPath();
            ctx.arc(Math.round(e.x), Math.round(e.y), e.radius + 3, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    }

    // 2. Enemy projectiles on dedicated high-contrast top layer
    for (const proj of engine.projectiles) {
      if (proj.owner !== 'enemy') continue;
      this.drawProjectileTrail(ctx, proj);
      const px = Math.round(proj.x);
      const py = Math.round(proj.y);
      const r = Math.round(proj.radius);

      ctx.fillStyle = PALETTE.OUTLINE;
      ctx.beginPath();
      ctx.arc(px, py, r + 1.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = proj.color;
      ctx.beginPath();
      ctx.arc(px, py, r + 0.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = PALETTE.WHITE;
      ctx.fillRect(px - 1, py - 1, 2, 2);
    }

    // 3. Chain lightning bolts
    for (const arc of engine.lightningArcs) {
      ctx.save();
      ctx.globalAlpha = arc.life / arc.maxLife;
      ctx.strokeStyle = PALETTE.CYAN;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      arc.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // 4. Diegetic Micro Heat Bar right below player
    if (engine.mode === 'playing') {
      const p = engine.player;
      const bw = 16;
      const bx = Math.round(p.x - bw / 2);
      const by = Math.round(p.y + 10);
      ctx.fillStyle = PALETTE.OUTLINE;
      ctx.fillRect(bx - 1, by - 1, bw + 2, 4);
      ctx.fillStyle = '#1b1628';
      ctx.fillRect(bx, by, bw, 2);
      const fillW = Math.round((p.heat / 100) * bw);
      ctx.fillStyle =
        p.burnoutTimer > 0
          ? PALETTE.CRIMSON
          : p.inOverdrive
            ? PALETTE.EMBER_BRIGHT
            : PALETTE.EMBER;
      ctx.fillRect(bx, by, fillW, 2);
    }

    // 5. Crisp 5x7 Pixel Floating Combat Numbers
    for (const ft of engine.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      drawPixelText(ctx, ft.text, Math.round(ft.x), Math.round(ft.y - 5), ft.color, {
        align: 'center',
      });
      ctx.restore();
    }
  }

  private drawReactiveVignettes(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const p = engine.player;

    // Gentle permanent edge vignette
    const baseVig = ctx.createRadialGradient(
      CANVAS_W / 2,
      CANVAS_H / 2,
      CANVAS_H * 0.44,
      CANVAS_W / 2,
      CANVAS_H / 2,
      CANVAS_W * 0.65
    );
    baseVig.addColorStop(0, 'rgba(0,0,0,0)');
    baseVig.addColorStop(1, 'rgba(7, 5, 12, 0.36)');
    ctx.fillStyle = baseVig;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Overdrive golden warmth along edges
    if (engine.mode === 'playing' && p.inOverdrive) {
      const pulse = 0.12 + 0.05 * Math.sin(engine.time * 8);
      const odVig = ctx.createRadialGradient(
        CANVAS_W / 2,
        CANVAS_H / 2,
        CANVAS_H * 0.42,
        CANVAS_W / 2,
        CANVAS_H / 2,
        CANVAS_W * 0.62
      );
      odVig.addColorStop(0, 'rgba(255, 180, 50, 0)');
      odVig.addColorStop(1, `rgba(255, 145, 36, ${pulse})`);
      ctx.fillStyle = odVig;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }

    // Hurt crimson vignette pulse
    if (p.hurtVignetteTimer > 0) {
      const alpha = (p.hurtVignetteTimer / 0.42) * 0.45;
      const hVig = ctx.createRadialGradient(
        CANVAS_W / 2,
        CANVAS_H / 2,
        CANVAS_H * 0.3,
        CANVAS_W / 2,
        CANVAS_H / 2,
        CANVAS_W * 0.62
      );
      hVig.addColorStop(0, 'rgba(232, 59, 91, 0)');
      hVig.addColorStop(1, `rgba(232, 59, 91, ${alpha})`);
      ctx.fillStyle = hVig;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }

    // Burnout flash
    if (p.burnoutFlashTimer > 0) {
      ctx.save();
      ctx.globalAlpha = (p.burnoutFlashTimer / 0.35) * 0.22;
      ctx.fillStyle = PALETTE.CRIMSON_DARK;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.restore();
    }
  }

  private drawHudPlate(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    ctx.fillStyle = 'rgba(10, 8, 18, 0.78)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(73, 64, 102, 0.55)';
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillRect(x, y, 1, h);
    ctx.fillRect(x + w - 1, y, 1, h);
  }

  private drawHud(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const p = engine.player;

    // Top-left sculpted HUD plate
    const totalHearts = Math.ceil(p.maxHp / 2);
    const leftPlateW = Math.max(82, 16 + totalHearts * 11);
    this.drawHudPlate(ctx, 6, 3, leftPlateW, 27);

    // Hearts
    for (let i = 0; i < totalHearts; i++) {
      const heartHp = p.hp - i * 2;
      const sprite =
        heartHp >= 2
          ? this.sprites.heartFull
          : heartHp === 1
            ? this.sprites.heartHalf
            : this.sprites.heartEmpty;
      ctx.drawImage(sprite, 10 + i * 11, 6);
    }

    // Dash charge pips
    for (let i = 0; i < p.maxDashCharges; i++) {
      const bx = 10 + i * 16;
      const by = 18;
      ctx.fillStyle = PALETTE.OUTLINE;
      ctx.fillRect(bx - 1, by - 1, 14, 5);
      if (i < p.dashCharges) {
        ctx.fillStyle = PALETTE.CYAN;
        ctx.fillRect(bx, by, 12, 3);
      } else {
        ctx.fillStyle = '#252138';
        ctx.fillRect(bx, by, 12, 3);
        if (i === p.dashCharges) {
          const fill = Math.round((p.dashCooldownTimer / p.stats.dashCooldown) * 12);
          ctx.fillStyle = PALETTE.CYAN_DARK;
          ctx.fillRect(bx, by, fill, 3);
        }
      }
    }

    if (p.inLightPool) {
      drawPixelText(ctx, 'LIT +25%', 46, 16, PALETTE.GOLD);
    }

    // XP bar
    const xpBarX = 10;
    const xpBarY = 25;
    const xpBarW = leftPlateW - 8;
    ctx.fillStyle = PALETTE.OUTLINE;
    ctx.fillRect(xpBarX - 1, xpBarY - 1, xpBarW + 2, 4);
    ctx.fillStyle = '#201c30';
    ctx.fillRect(xpBarX, xpBarY, xpBarW, 2);
    ctx.fillStyle = PALETTE.CYAN;
    ctx.fillRect(xpBarX, xpBarY, Math.round((p.xp / p.xpToNext) * xpBarW), 2);

    // Heat / Overdrive / Burnout tag cleanly below plate (zero overlap with gates)
    if (p.burnoutTimer > 0) {
      drawPixelText(ctx, 'BURNOUT', 10, 34, PALETTE.CRIMSON);
    } else if (p.inOverdrive) {
      drawPixelText(ctx, 'OVERDRIVE [RMB/E]', 10, 34, PALETTE.EMBER_BRIGHT);
    } else if (p.heat >= 25) {
      drawPixelText(ctx, 'FLARE READY [RMB/E]', 10, 34, PALETTE.EMBER);
    }

    // Top-right sculpted status plate
    const mins = Math.floor(p.runTime / 60);
    const secs = Math.floor(p.runTime % 60);
    const timeStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    const statusLine = `F${engine.room.floor}-${engine.room.roomIndex + 1}/4 LV${p.level} ${p.gold}G ${p.score} ${timeStr}`;
    const textW = measurePixelText(statusLine, 1);
    this.drawHudPlate(ctx, CANVAS_W - textW - 14, 3, textW + 8, 13);
    drawPixelText(ctx, statusLine, CANVAS_W - 10, 6, PALETTE.BONE, { align: 'right' });

    // Compact bottom-left collected relic icon strip
    if (p.relicOrder.length > 0) {
      const startX = 10;
      const startY = CANVAS_H - 16;
      p.relicOrder.slice(0, 14).forEach((id, idx) => {
        const icon = this.sprites.relicIcons[id];
        if (!icon) return;
        const ix = startX + idx * 13;
        ctx.fillStyle = 'rgba(13, 11, 20, 0.78)';
        ctx.fillRect(ix - 1, startY - 1, 12, 12);
        ctx.drawImage(icon, ix, startY);
        const stack = p.relics[id] ?? 1;
        if (stack > 1) {
          drawPixelText(ctx, String(stack), ix + 11, startY + 5, PALETTE.EMBER_BRIGHT, {
            align: 'right',
          });
        }
      });
    }

    // Room banner announcement
    if (engine.bannerTimer > 0 && engine.bannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, engine.bannerTimer * 1.5);
      drawPixelText(ctx, engine.bannerText, CANVAS_W / 2, 36, PALETTE.EMBER_BRIGHT, {
        align: 'center',
      });
      ctx.restore();
    }

    // Boss HP bar
    const boss = engine.enemies.find((e) => e.kind === 'boss');
    if (boss) {
      const barW = 220;
      const barX = Math.round((CANVAS_W - barW) / 2);
      const barY = CANVAS_H - 16;
      drawPixelText(ctx, boss.name ?? 'BOSS', CANVAS_W / 2, barY - 10, PALETTE.EMBER_BRIGHT, {
        align: 'center',
      });

      ctx.fillStyle = PALETTE.OUTLINE;
      ctx.fillRect(barX - 1, barY - 1, barW + 2, 7);
      ctx.fillStyle = '#241422';
      ctx.fillRect(barX, barY, barW, 5);
      const fillW = Math.max(0, Math.round((boss.hp / boss.maxHp) * barW));
      ctx.fillStyle = boss.bossVariant === 'shade' ? PALETTE.VIOLET : PALETTE.CRIMSON;
      ctx.fillRect(barX, barY, fillW, 5);
      ctx.fillStyle = boss.bossVariant === 'shade' ? PALETTE.CYAN : PALETTE.EMBER;
      ctx.fillRect(barX, barY, fillW, 2);
    }
  }

  private drawCrosshair(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const x = Math.round(engine.input.mouseX);
    const y = Math.round(engine.input.mouseY);
    const p = engine.player;
    const spread = p.recoilTimer > 0 ? 3 : 2;
    const color =
      p.burnoutTimer > 0
        ? PALETTE.CRIMSON
        : p.inOverdrive
          ? PALETTE.WHITE
          : PALETTE.EMBER_BRIGHT;

    ctx.fillStyle = PALETTE.OUTLINE;
    ctx.fillRect(x - spread - 3, y - 1, 3, 2);
    ctx.fillRect(x + spread, y - 1, 3, 2);
    ctx.fillRect(x - 1, y - spread - 3, 2, 3);
    ctx.fillRect(x - 1, y + spread, 2, 3);

    ctx.fillStyle = color;
    ctx.fillRect(x - spread - 2, y, 2, 1);
    ctx.fillRect(x + spread, y, 2, 1);
    ctx.fillRect(x, y - spread - 2, 1, 2);
    ctx.fillRect(x, y + spread, 1, 2);
    ctx.fillRect(x, y, 1, 1);
  }
}
