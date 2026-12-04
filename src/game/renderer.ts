import { GameEngine } from './engine';
import { BIOMES, PALETTE } from './palette';
import { drawPixelText, measurePixelText } from './pixelFont';
import { CANVAS_H, CANVAS_W, TILE_SIZE, WORLD_H, WORLD_W } from './rooms';
import { getSprites, SpriteBank, SpritePair } from './sprites';
import { Enemy, Player, Projectile } from './types';
import { WEAPONS } from './weapons';

const BLOOM_W = 120;
const BLOOM_H = 68;

export class GameRenderer {
  private sprites: SpriteBank;
  private cachedRoomVersion = -1;
  private roomBgCanvas: HTMLCanvasElement;
  private roomBgCtx: CanvasRenderingContext2D;
  private minimapCanvas: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;
  private lightCanvas: HTMLCanvasElement;
  private lightCtx: CanvasRenderingContext2D;
  private bloomCanvas: HTMLCanvasElement;
  private bloomCtx: CanvasRenderingContext2D;
  private biomeLightSpots: { x: number; y: number; color: string; r: number }[] = [];

  constructor() {
    this.sprites = getSprites();

    this.roomBgCanvas = document.createElement('canvas');
    this.roomBgCanvas.width = WORLD_W;
    this.roomBgCanvas.height = WORLD_H;
    this.roomBgCtx = this.roomBgCanvas.getContext('2d')!;
    this.roomBgCtx.imageSmoothingEnabled = false;

    this.minimapCanvas = document.createElement('canvas');
    this.minimapCanvas.width = 54;
    this.minimapCanvas.height = 34;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.minimapCtx.imageSmoothingEnabled = false;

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
    const room = engine.room;
    if (this.roomBgCanvas.width !== room.worldW || this.roomBgCanvas.height !== room.worldH) {
      this.roomBgCanvas.width = room.worldW;
      this.roomBgCanvas.height = room.worldH;
      this.roomBgCtx.imageSmoothingEnabled = false;
    }
    if (this.minimapCanvas.width !== room.cols || this.minimapCanvas.height !== room.rows) {
      this.minimapCanvas.width = room.cols;
      this.minimapCanvas.height = room.rows;
    }

    const ctx = this.roomBgCtx;
    const mctx = this.minimapCtx;
    const biome = BIOMES[room.biome];
    const floorSet = this.sprites.biomeFloorTiles[room.biome];
    const wallTile = this.sprites.biomeWallTile[room.biome];
    const pillarTile = this.sprites.biomePillarTile[room.biome];
    const bridgeTile = this.sprites.biomeBridgeTile[room.biome];
    const chasmEdgeTile = this.sprites.biomeChasmEdgeTile[room.biome];
    this.biomeLightSpots = [];

    ctx.fillStyle = PALETTE.BG_VOID;
    ctx.fillRect(0, 0, room.worldW, room.worldH);
    mctx.clearRect(0, 0, room.cols, room.rows);

    // 1. Base Floor / Bridge / Chasm tiles + Minimap footprint
    for (let r = 0; r < room.rows; r++) {
      for (let c = 0; c < room.cols; c++) {
        const t = room.tiles[r][c];
        const px = c * TILE_SIZE;
        const py = r * TILE_SIZE;

        if (t === 'chasm') {
          const northTile = room.tiles[r - 1]?.[c];
          if (northTile && northTile !== 'chasm') {
            ctx.drawImage(chasmEdgeTile, px, py);
          } else {
            ctx.fillStyle = '#05040a';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            if ((r * 17 + c * 31) % 7 === 0) {
              ctx.fillStyle = biome.runeAccent;
              ctx.fillRect(px + 6, py + 7, 1, 1);
            }
          }
          mctx.fillStyle = 'rgba(4, 3, 8, 0.92)';
          mctx.fillRect(c, r, 1, 1);
        } else if (t === 'bridge') {
          ctx.drawImage(bridgeTile, px, py);
          mctx.fillStyle = '#473d5e';
          mctx.fillRect(c, r, 1, 1);
        } else if (t === 'wall' || t === 'pillar') {
          mctx.fillStyle = t === 'pillar' ? biome.wallHilite : biome.wallTrim;
          mctx.fillRect(c, r, 1, 1);
        } else {
          const variant = (room.floorVariants[r]?.[c] ?? 0) % floorSet.length;
          ctx.drawImage(floorSet[variant], px, py);
          mctx.fillStyle = '#241f36';
          mctx.fillRect(c, r, 1, 1);
        }
      }
    }

    // 2. Biome storytelling floor art on walkable tiles
    const drawIfFloor = (img: HTMLCanvasElement, x: number, y: number) => {
      const c = Math.floor(x / TILE_SIZE);
      const r = Math.floor(y / TILE_SIZE);
      if (room.tiles[r]?.[c] === 'floor') {
        ctx.drawImage(img, x, y);
        return true;
      }
      return false;
    };

    if (room.biome === 'crypt') {
      // Grand crimson nave carpet along center aisle
      const runnerX = Math.round(room.worldW / 2 - 14);
      for (let y = 32; y < room.worldH - 42; y += 4) {
        const c = Math.floor(runnerX / TILE_SIZE);
        const r = Math.floor(y / TILE_SIZE);
        if (room.tiles[r]?.[c] !== 'floor' || room.tiles[r]?.[c + 1] !== 'floor') continue;
        if ((y * 13) % 37 === 0) continue;
        ctx.fillStyle = biome.carpetA;
        ctx.fillRect(runnerX, y, 28, 4);
        ctx.fillStyle = biome.carpetB;
        ctx.fillRect(runnerX + 3, y, 22, 2);
        ctx.fillStyle = PALETTE.GOLD_DARK;
        ctx.fillRect(runnerX + 1, y, 1, 4);
        ctx.fillRect(runnerX + 26, y, 1, 4);
      }

      const boneSpots = [
        [188, 112],
        [640, 128],
        [196, 404],
        [636, 396],
        [330, 268],
      ];
      for (const [bx, by] of boneSpots) {
        drawIfFloor(this.sprites.bonePile, bx, by);
      }
    } else if (room.biome === 'catacombs') {
      const puddles = [
        [240, 148, 28, 12],
        [610, 380, 30, 14],
        [340, 396, 24, 10],
        [560, 160, 24, 11],
      ];
      for (const [px, py, pw, ph] of puddles) {
        const c = Math.floor(px / TILE_SIZE);
        const r = Math.floor(py / TILE_SIZE);
        if (room.tiles[r]?.[c] !== 'floor') continue;
        ctx.fillStyle = 'rgba(20, 56, 68, 0.72)';
        ctx.beginPath();
        ctx.ellipse(px, py, pw, ph, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(77, 238, 234, 0.22)';
        ctx.fillRect(px - Math.round(pw * 0.4), py - 2, Math.round(pw * 0.5), 1);
      }
      for (const [mx, my] of [
        [180, 108],
        [660, 120],
        [192, 412],
        [640, 408],
      ]) {
        drawIfFloor(this.sprites.mossPatch, mx, my);
      }
      for (const [sx, sy] of [
        [210, 184],
        [632, 340],
        [356, 92],
        [516, 428],
      ]) {
        if (drawIfFloor(this.sprites.mushroomCluster, sx, sy)) {
          this.biomeLightSpots.push({ x: sx + 6, y: sy + 3, color: PALETTE.CYAN, r: 18 });
        }
      }
    } else {
      for (const [lx, ly] of [
        [216, 132],
        [612, 138],
        [224, 396],
        [608, 392],
        [424, 266],
      ]) {
        if (drawIfFloor(this.sprites.lavaCrack, lx, ly)) {
          this.biomeLightSpots.push({ x: lx + 7, y: ly + 4, color: PALETTE.EMBER, r: 20 });
        }
      }
    }

    // 3. Cast Ambient Occlusion Shadows from every wall/pillar onto walkable floor/bridge
    ctx.fillStyle = 'rgba(5, 4, 12, 0.44)';
    for (let r = 0; r < room.rows; r++) {
      for (let c = 0; c < room.cols; c++) {
        const t = room.tiles[r][c];
        if (t !== 'wall' && t !== 'pillar') continue;
        const px = c * TILE_SIZE;
        const py = r * TILE_SIZE;
        const south = room.tiles[r + 1]?.[c];
        const east = room.tiles[r]?.[c + 1];
        if (south && south !== 'wall' && south !== 'pillar' && south !== 'chasm') {
          ctx.fillRect(px + 2, py + TILE_SIZE, TILE_SIZE, 6);
        }
        if (east && east !== 'wall' && east !== 'pillar' && east !== 'chasm') {
          ctx.fillRect(px + TILE_SIZE, py + 4, 4, TILE_SIZE - 4);
        }
      }
    }

    // 4. 2.5D Walls & Pillars
    for (let r = 0; r < room.rows; r++) {
      for (let c = 0; c < room.cols; c++) {
        const t = room.tiles[r][c];
        if (t === 'wall') {
          ctx.drawImage(wallTile, c * TILE_SIZE, r * TILE_SIZE);
        } else if (t === 'pillar') {
          ctx.drawImage(pillarTile, c * TILE_SIZE, r * TILE_SIZE);
        }
      }
    }

    // Hanging chains on north wall tiles in Crypt
    if (room.biome === 'crypt') {
      for (const cc of [13, 22, 31, 40]) {
        if (room.tiles[0]?.[cc] === 'wall' && room.tiles[1]?.[cc] === 'floor') {
          ctx.drawImage(this.sprites.wallChain, cc * TILE_SIZE + 6, 10);
        }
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

    const worldOx = Math.round(-engine.camX + shakeX);
    const worldOy = Math.round(-engine.camY + shakeY);

    ctx.fillStyle = PALETTE.BG_VOID;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.translate(worldOx, worldOy);

    // 1. Cached 54x34 biome stonework, chasms, bridges, cast shadows
    ctx.drawImage(this.roomBgCanvas, 0, 0);

    // 2. Telegraphed floor hazards (spikes / lava vents)
    this.drawFloorHazards(ctx, engine);

    // 3. Floor decals & warm light-pool aura rings
    this.drawDecalsAndLightPools(ctx, engine);

    // 4. Recessed Arched North Gates
    this.drawNorthGates(ctx, engine);

    // 5. Y-sorted entities (props, barrels, brazier, pickups, players + capes + weapons, enemies)
    this.drawEntitiesSorted(ctx, engine);

    // 6. Player projectile trails, player bolts, Flare Rings & particles
    this.drawPlayerProjectilesAndParticles(ctx, engine);

    // 7. HD-2D Colored Dusk + Moving Spell Lights (viewport-space using worldOx/worldOy)
    this.drawSoftDuskPass(ctx, engine, worldOx, worldOy);

    // 8. Quarter-Resolution Additive Bloom Pass (viewport-space using worldOx/worldOy)
    this.drawBloomPass(ctx, engine, worldOx, worldOy);

    // 9. Biome ambient drifting embers / spores
    this.drawAmbientMotes(ctx, engine);

    // 10. High-Contrast Top Layer
    this.drawHighContrastCombatPass(ctx, engine);

    ctx.restore();

    // 11. Screen-space Reactive Vignettes
    this.drawReactiveVignettes(ctx, engine);

    // 12. Screen-space Sculpted Pixel HUD (Portrait + Minimap + Crosshair)
    if (
      engine.mode !== 'title' &&
      engine.mode !== 'heroes' &&
      engine.mode !== 'coop' &&
      engine.mode !== 'records' &&
      engine.mode !== 'lobby'
    ) {
      this.drawHud(ctx, engine);
    }

    if (engine.mode === 'playing') {
      this.drawCrosshair(ctx, engine);
    }

    // 13. Room transition fade
    if (engine.roomTransitionAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, engine.roomTransitionAlpha);
      ctx.fillStyle = PALETTE.BG_VOID;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.restore();
    }
  }

  private drawFloorHazards(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    for (const h of engine.room.hazards) {
      let spr: HTMLCanvasElement;
      if (h.kind === 'spike') {
        spr =
          h.state === 'active'
            ? this.sprites.spikeActive
            : h.state === 'telegraph'
              ? this.sprites.spikeWarn
              : this.sprites.spikeIdle;
      } else {
        spr =
          h.state === 'active'
            ? this.sprites.ventActive
            : h.state === 'telegraph'
              ? this.sprites.ventWarn
              : this.sprites.ventIdle;
      }
      ctx.drawImage(spr, h.col * TILE_SIZE, h.row * TILE_SIZE);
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
    const livingCount = Math.max(1, engine.players.filter((pl) => !pl.downed).length);
    engine.room.doors.forEach((door, doorIdx) => {
      const g = door.rect;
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
        ctx.fillStyle = '#090712';
        ctx.fillRect(g.x, g.y + 3, g.w, g.h - 3);
        ctx.save();
        ctx.globalAlpha = 0.55 + 0.25 * Math.sin(engine.time * 6);
        ctx.fillStyle = door.accent;
        ctx.fillRect(g.x + 3, g.y + 4, g.w - 6, g.h - 5);
        ctx.restore();
        ctx.fillStyle = PALETTE.WHITE;
        ctx.fillRect(g.x + 8, g.y + 6, g.w - 16, g.h - 9);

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
      if (engine.players.length > 1 && !engine.room.gateLocked && engine.doorVoteCounts[doorIdx] > 0) {
        drawPixelText(
          ctx,
          `${engine.doorVoteCounts[doorIdx]}/${livingCount}`,
          lx,
          ly + 9,
          PALETTE.EMBER_BRIGHT,
          { align: 'center' }
        );
      }
    });
  }

  private drawEntitiesSorted(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    type DrawItem = { sortY: number; draw: () => void };
    const items: DrawItem[] = [];

    const isMenuBg =
      engine.mode === 'title' ||
      engine.mode === 'heroes' ||
      engine.mode === 'coop' ||
      engine.mode === 'records' ||
      engine.mode === 'lobby';

    if (isMenuBg) {
      items.push({
        sortY: WORLD_H / 2,
        draw: () => {
          const frame = Math.abs(Math.floor(engine.time * 8)) % 2;
          const spr = this.sprites.brazier[frame];
          ctx.fillStyle = PALETTE.SHADOW;
          ctx.beginPath();
          ctx.ellipse(WORLD_W / 2, WORLD_H / 2 + 6, 11, 5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.drawImage(
            spr,
            Math.round(WORLD_W / 2 - spr.width / 2),
            Math.round(WORLD_H / 2 - spr.height / 2)
          );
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
            const sprite =
              prop.kind === 'barrel'
                ? this.sprites.barrel
                : prop.kind === 'urn'
                  ? this.sprites.urn
                  : this.sprites.crate;
            ctx.fillStyle = PALETTE.SHADOW;
            ctx.beginPath();
            ctx.ellipse(Math.round(prop.x), Math.round(prop.y + 5), 6, 2.8, 0, 0, Math.PI * 2);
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

    for (const pl of engine.players) {
      const heroSet = this.sprites.heroes[pl.weaponId];
      for (const ghost of pl.afterimages) {
        items.push({
          sortY: ghost.y - 0.5,
          draw: () => {
            const pair = heroSet.run[0];
            const img = ghost.facing < 0 ? pair.flipped : pair.normal;
            ctx.save();
            ctx.globalAlpha = ghost.alpha * 0.55;
            ctx.drawImage(img, Math.round(ghost.x - pair.w / 2), Math.round(ghost.y - pair.h / 2));
            ctx.restore();
          },
        });
      }

      items.push({
        sortY: pl.y,
        draw: () => this.drawPlayer(ctx, engine, pl),
      });
    }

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

  private drawPlayer(ctx: CanvasRenderingContext2D, engine: GameEngine, p: Player): void {
    const heroSet = this.sprites.heroes[p.weaponId];
    const heroDef = WEAPONS[p.weaponId];

    if (p.downed) {
      const bob = Math.sin(engine.time * 5 + p.slot) * 2;
      const pair = heroSet.idle[0];
      ctx.save();
      ctx.globalAlpha = 0.48 + 0.15 * Math.sin(engine.time * 8);
      ctx.drawImage(pair.normal, Math.round(p.x - pair.w / 2), Math.round(p.y - pair.h / 2 + bob));
      ctx.restore();
      return;
    }

    const blinkHide = p.invulnTimer > 0 && p.dashTimer <= 0 && Math.floor(engine.time * 24) % 2 === 0;
    if (blinkHide) return;

    if (engine.players.length > 1) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = p.accentColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(Math.round(p.x), Math.round(p.y + 8), 9, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Animated flowing multi-segment cape/scarf behind hero
    if (p.capeHistory.length >= 3) {
      const sway = Math.sin(engine.time * 5 + p.slot) * 1.4;
      for (let idx = p.capeHistory.length - 1; idx >= 1; idx--) {
        const pt = p.capeHistory[idx];
        const w = 8 - idx;
        const h = 6 - idx;
        const cx = Math.round(pt.x - p.facing * idx * 1.2 + sway * (idx * 0.4));
        const cy = Math.round(pt.y + idx * 1.1);
        ctx.fillStyle = PALETTE.OUTLINE;
        ctx.fillRect(cx - Math.round(w / 2) - 1, cy - 1, w + 2, h + 2);
        ctx.fillStyle = idx === p.capeHistory.length - 1 ? heroDef.capeTrim : heroDef.capeColor;
        ctx.fillRect(cx - Math.round(w / 2), cy, w, h);
      }
    }

    ctx.fillStyle = PALETTE.SHADOW;
    ctx.beginPath();
    ctx.ellipse(Math.round(p.x), Math.round(p.y + 8), 7, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();

    const frames = p.moving ? heroSet.run : heroSet.idle;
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

    const footY = Math.round(p.y + 9);
    ctx.save();
    ctx.translate(Math.round(p.x), footY);
    ctx.scale(sx, sy);
    ctx.drawImage(img, Math.round(-pair.w / 2), -pair.h);
    ctx.restore();

    const isMenuBg =
      engine.mode === 'title' ||
      engine.mode === 'heroes' ||
      engine.mode === 'coop' ||
      engine.mode === 'records' ||
      engine.mode === 'lobby';

    if (!isMenuBg) {
      const weaponSpr = this.sprites.heldWeapons[p.weaponId];
      const kick = p.recoilTimer > 0 ? -(p.recoilTimer / 0.12) * 3.2 : 0;
      const pivotDist = 6 + kick;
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

    if (engine.players.length > 1) {
      drawPixelText(ctx, p.name, Math.round(p.x), Math.round(p.y - 20), p.accentColor, {
        align: 'center',
      });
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

    ctx.fillStyle = PALETTE.OUTLINE;
    ctx.fillRect(-Math.round(len / 2) - 1, -Math.round(wid / 2) - 1, len + 2, wid + 2);

    ctx.fillStyle = proj.color;
    ctx.fillRect(-Math.round(len / 2), -Math.round(wid / 2), len, wid);

    ctx.fillStyle = proj.coreColor;
    ctx.fillRect(-Math.round(len / 3), -1, Math.max(2, Math.round(len * 0.6)), 2);

    ctx.restore();
  }

  private drawSoftDuskPass(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    worldOx: number,
    worldOy: number
  ): void {
    const lctx = this.lightCtx;
    const biome = BIOMES[engine.room.biome];
    const isSafe = engine.room.roomType === 'merchant' || engine.room.roomType === 'shrine';
    const isMenuBg =
      engine.mode === 'title' ||
      engine.mode === 'heroes' ||
      engine.mode === 'coop' ||
      engine.mode === 'records' ||
      engine.mode === 'lobby';

    let baseDarkness = isSafe ? 0.28 : engine.room.roomType === 'cursed' ? 0.78 : 0.68;
    if (isMenuBg) baseDarkness = 0.62;
    if (engine.player.ascensionLevel >= 2 && !isSafe) baseDarkness = Math.min(0.84, baseDarkness + 0.08);

    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    lctx.fillStyle = `rgba(${biome.duskTint}, ${baseDarkness})`;
    lctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    lctx.globalCompositeOperation = 'destination-out';

    const punchLight = (wx: number, wy: number, radius: number, strength = 1) => {
      const vx = wx + worldOx;
      const vy = wy + worldOy;
      if (vx + radius < 0 || vx - radius > CANVAS_W || vy + radius < 0 || vy - radius > CANVAS_H) return;
      const grad = lctx.createRadialGradient(vx, vy, radius * 0.14, vx, vy, radius);
      grad.addColorStop(0, `rgba(0,0,0,${strength})`);
      grad.addColorStop(0.6, `rgba(0,0,0,${strength * 0.62})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = grad;
      lctx.fillRect(vx - radius, vy - radius, radius * 2, radius * 2);
    };

    for (const pl of engine.players) {
      if (pl.downed) {
        punchLight(pl.x, pl.y, 34, 0.7);
      } else {
        const playerAuraR =
          (pl.burnoutTimer > 0 ? 48 : pl.inOverdrive ? 108 : 80 + pl.heat * 0.25) *
          pl.stats.lightRadiusMult;
        punchLight(pl.x, pl.y, playerAuraR, 0.96);
      }
    }

    if (isMenuBg) {
      const flicker = Math.sin(engine.time * 9) * 6;
      punchLight(WORLD_W / 2, WORLD_H / 2, 128 + flicker, 0.98);
    }

    const p = engine.player;
    for (const prop of engine.props) {
      if (prop.kind !== 'torch' || !prop.lit) continue;
      const flicker = Math.sin(engine.time * 10 + prop.id * 3) * 4;
      punchLight(prop.x, prop.y, (76 + flicker) * p.stats.lightRadiusMult, 0.98);
    }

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

    // Draw viewport light mask back into world space at (-worldOx, -worldOy)
    ctx.drawImage(this.lightCanvas, -worldOx, -worldOy);
  }

  private drawBloomPass(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    worldOx: number,
    worldOy: number
  ): void {
    const bctx = this.bloomCtx;
    const sx = BLOOM_W / CANVAS_W;
    const sy = BLOOM_H / CANVAS_H;

    bctx.clearRect(0, 0, BLOOM_W, BLOOM_H);

    const drawGlowDot = (wx: number, wy: number, rWorld: number, color: string, alpha = 0.75) => {
      const vx = wx + worldOx;
      const vy = wy + worldOy;
      if (vx + rWorld < 0 || vx - rWorld > CANVAS_W || vy + rWorld < 0 || vy - rWorld > CANVAS_H) return;
      const gx = vx * sx;
      const gy = vy * sy;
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

    const isMenuBg =
      engine.mode === 'title' ||
      engine.mode === 'heroes' ||
      engine.mode === 'coop' ||
      engine.mode === 'records' ||
      engine.mode === 'lobby';

    if (isMenuBg) {
      const flicker = Math.sin(engine.time * 9) * 6;
      drawGlowDot(WORLD_W / 2, WORLD_H / 2 - 4, 68 + flicker, PALETTE.EMBER, 0.85);
    }

    for (const prop of engine.props) {
      if (prop.kind !== 'torch' || !prop.lit) continue;
      const flicker = Math.sin(engine.time * 11 + prop.id * 3) * 4;
      drawGlowDot(prop.x, prop.y - 2, 36 + flicker, PALETTE.EMBER, 0.7);
    }

    for (const pl of engine.players) {
      if (!pl.downed && pl.inOverdrive) {
        drawGlowDot(pl.x, pl.y, 40, PALETTE.EMBER_BRIGHT, 0.55);
      }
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

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.48;
    ctx.drawImage(this.bloomCanvas, -worldOx, -worldOy, CANVAS_W, CANVAS_H);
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

    const isMenuBg =
      engine.mode === 'title' ||
      engine.mode === 'heroes' ||
      engine.mode === 'coop' ||
      engine.mode === 'records' ||
      engine.mode === 'lobby';

    if (!isMenuBg) {
      for (const pl of engine.players) {
        if (pl.downed) {
          ctx.save();
          ctx.strokeStyle = PALETTE.CYAN;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(
            Math.round(pl.x),
            Math.round(pl.y),
            12,
            -Math.PI / 2,
            -Math.PI / 2 + Math.PI * 2 * Math.max(0.08, pl.reviveProgress)
          );
          ctx.stroke();
          ctx.restore();
          drawPixelText(ctx, 'REVIVE', Math.round(pl.x), Math.round(pl.y - 20), PALETTE.CYAN, {
            align: 'center',
          });
        } else {
          const bw = 16;
          const bx = Math.round(pl.x - bw / 2);
          const by = Math.round(pl.y + 12);
          ctx.fillStyle = PALETTE.OUTLINE;
          ctx.fillRect(bx - 1, by - 1, bw + 2, 4);
          ctx.fillStyle = '#1b1628';
          ctx.fillRect(bx, by, bw, 2);
          const fillW = Math.round((pl.heat / 100) * bw);
          ctx.fillStyle =
            pl.burnoutTimer > 0
              ? PALETTE.CRIMSON
              : pl.inOverdrive
                ? PALETTE.EMBER_BRIGHT
                : PALETTE.EMBER;
          ctx.fillRect(bx, by, fillW, 2);
        }
      }
    }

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

    if (p.burnoutFlashTimer > 0) {
      ctx.save();
      ctx.globalAlpha = (p.burnoutFlashTimer / 0.35) * 0.22;
      ctx.fillStyle = PALETTE.CRIMSON_DARK;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.restore();
    }
  }

  private drawHudPlate(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    ctx.fillStyle = 'rgba(10, 8, 18, 0.8)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(73, 64, 102, 0.62)';
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillRect(x, y, 1, h);
    ctx.fillRect(x + w - 1, y, 1, h);
  }

  private drawMinimap(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const room = engine.room;
    const mx = CANVAS_W - room.cols - 8;
    const my = 19;
    this.drawHudPlate(ctx, mx - 2, my - 2, room.cols + 4, room.rows + 4);
    ctx.save();
    ctx.globalAlpha = 0.88;
    ctx.drawImage(this.minimapCanvas, mx, my);
    ctx.restore();

    // Open gates on minimap
    if (!room.gateLocked) {
      ctx.fillStyle = PALETTE.EMBER_BRIGHT;
      for (const door of room.doors) {
        const dc = Math.floor(door.rect.x / TILE_SIZE);
        ctx.fillRect(mx + dc, my, 2, 1);
      }
    }

    // Lit & unlit torches
    for (const prop of engine.props) {
      const c = Math.floor(prop.x / TILE_SIZE);
      const r = Math.floor(prop.y / TILE_SIZE);
      if (prop.kind === 'torch') {
        ctx.fillStyle = prop.lit ? PALETTE.EMBER_BRIGHT : '#494066';
        ctx.fillRect(mx + c, my + r, 1, 1);
      } else if (prop.kind === 'barrel') {
        ctx.fillStyle = PALETTE.EMBER;
        ctx.fillRect(mx + c, my + r, 1, 1);
      } else if (prop.kind === 'merchant' || prop.kind === 'shrine') {
        ctx.fillStyle = prop.kind === 'merchant' ? PALETTE.GOLD : PALETTE.CYAN;
        ctx.fillRect(mx + c, my + r, 2, 2);
      }
    }

    // Enemies
    for (const e of engine.enemies) {
      const c = Math.floor(e.x / TILE_SIZE);
      const r = Math.floor(e.y / TILE_SIZE);
      ctx.fillStyle = e.kind === 'boss' ? PALETTE.CRIMSON : '#e85d75';
      const sz = e.kind === 'boss' ? 2 : 1;
      ctx.fillRect(mx + c, my + r, sz, sz);
    }

    // Players (allies colored, local bright white)
    for (const pl of engine.players) {
      const c = Math.floor(pl.x / TILE_SIZE);
      const r = Math.floor(pl.y / TILE_SIZE);
      ctx.fillStyle = pl.id === engine.localPlayerId ? PALETTE.WHITE : pl.downed ? PALETTE.CYAN : pl.accentColor;
      ctx.fillRect(mx + c, my + r, 2, 2);
    }
  }

  private drawHud(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const p = engine.player;

    // Top-left sculpted HUD plate with framed miniature Hero Portrait
    const totalHearts = Math.ceil(p.maxHp / 2);
    const barStartX = 32;
    const leftPlateW = Math.max(106, barStartX + totalHearts * 11 + 6);
    this.drawHudPlate(ctx, 6, 3, leftPlateW, 29);

    // Framed 18x18 miniature Hero Portrait
    const portrait = this.sprites.heroPortraits[p.weaponId];
    ctx.fillStyle = PALETTE.OUTLINE;
    ctx.fillRect(9, 6, 20, 20);
    ctx.drawImage(portrait, 10, 7, 18, 18);
    ctx.fillStyle = 'rgba(255, 209, 102, 0.35)';
    ctx.fillRect(9, 6, 20, 1);

    // Hearts
    for (let i = 0; i < totalHearts; i++) {
      const heartHp = p.hp - i * 2;
      const sprite =
        heartHp >= 2
          ? this.sprites.heartFull
          : heartHp === 1
            ? this.sprites.heartHalf
            : this.sprites.heartEmpty;
      ctx.drawImage(sprite, barStartX + i * 11, 6);
    }

    // Dash charge pips
    for (let i = 0; i < p.maxDashCharges; i++) {
      const bx = barStartX + i * 16;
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
      drawPixelText(ctx, 'LIT +25%', barStartX + 36, 16, PALETTE.GOLD);
    }

    // XP bar
    const xpBarX = barStartX;
    const xpBarY = 26;
    const xpBarW = leftPlateW - barStartX + 1;
    ctx.fillStyle = PALETTE.OUTLINE;
    ctx.fillRect(xpBarX - 1, xpBarY - 1, xpBarW + 2, 4);
    ctx.fillStyle = '#201c30';
    ctx.fillRect(xpBarX, xpBarY, xpBarW, 2);
    ctx.fillStyle = PALETTE.CYAN;
    ctx.fillRect(xpBarX, xpBarY, Math.round((p.xp / p.xpToNext) * xpBarW), 2);

    // Heat / Overdrive / Burnout tag cleanly below plate
    if (p.downed) {
      drawPixelText(ctx, 'ASHEN SPIRIT', 10, 35, PALETTE.CYAN);
    } else if (p.burnoutTimer > 0) {
      drawPixelText(ctx, 'BURNOUT', 10, 35, PALETTE.CRIMSON);
    } else if (p.inOverdrive) {
      drawPixelText(ctx, 'OVERDRIVE [RMB/E]', 10, 35, PALETTE.EMBER_BRIGHT);
    } else if (p.heat >= 25) {
      drawPixelText(ctx, 'FLARE READY [RMB/E]', 10, 35, PALETTE.EMBER);
    }

    // Co-op Squad HUD
    if (engine.players.length > 1) {
      let sy = 45;
      for (const ally of engine.players) {
        if (ally.id === p.id) continue;
        const status = ally.downed ? 'DOWNED' : `HP ${ally.hp}/${ally.maxHp}`;
        const label = `${ally.name} ${status}`;
        const lw = measurePixelText(label, 1);
        this.drawHudPlate(ctx, 6, sy - 2, lw + 8, 11);
        drawPixelText(ctx, label, 10, sy, ally.downed ? PALETTE.CRIMSON : ally.accentColor);
        sy += 12;
      }
    }

    // Top-right sculpted status plate + Live Minimap underneath
    const mins = Math.floor(p.runTime / 60);
    const secs = Math.floor(p.runTime % 60);
    const timeStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    const roomTag = engine.role !== 'solo' && engine.roomCode ? `${engine.roomCode} ` : '';
    const statusLine = `${roomTag}F${engine.room.floor}-${engine.room.roomIndex + 1}/4 LV${p.level} ${p.gold}G ${p.score} ${timeStr}`;
    const textW = measurePixelText(statusLine, 1);
    this.drawHudPlate(ctx, CANVAS_W - textW - 14, 3, textW + 8, 13);
    drawPixelText(ctx, statusLine, CANVAS_W - 10, 6, PALETTE.BONE, { align: 'right' });

    this.drawMinimap(ctx, engine);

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

    if (engine.bannerTimer > 0 && engine.bannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, engine.bannerTimer * 1.5);
      drawPixelText(ctx, engine.bannerText, CANVAS_W / 2, 36, PALETTE.EMBER_BRIGHT, {
        align: 'center',
      });
      ctx.restore();
    }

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
    const x = Math.round(engine.input.mouseScreenX ?? CANVAS_W / 2);
    const y = Math.round(engine.input.mouseScreenY ?? CANVAS_H / 2);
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
