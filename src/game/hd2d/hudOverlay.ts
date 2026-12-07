import { SEALS, SURVIVE_SEC } from '../missions';
import * as THREE from 'three';
import { TIDE_EVERY } from '../engine/cinderTide';
import { assetUrl } from '../assetUrl';
import { GameEngine } from '../engine';
import { PALETTE } from '../palette';
import { CANVAS_H, CANVAS_W, TILE_SIZE } from '../rooms';
import { SpriteBank } from '../sprites';
import { getWallet } from '../stash';
import { getUpgradeById } from '../upgrades';
import { isNearView } from '../engine/helpers';
import { AreaMap } from './areaMap';
import { WeaponId } from '../types';
import { WEAPONS } from '../weapons';

/** What a mission still asks for, for the top bar. */
function describeGoal({ room, player }: GameEngine): string | null {
  if (!room.mission) return null;
  if (room.mission.kind === 'survive') {
    const left = Math.max(0, Math.ceil(SURVIVE_SEC - player.runTime));
    return `DAWN IN ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  }
  if (!room.area) return 'SLAY THE BOSS';
  const { length } = room.mission.marks;
  return length > 0 ? `SEALS ${SEALS - length}/${SEALS}` : 'FIND THE BOSS GATE';
}

function isMenuMode(mode: GameEngine['mode']): boolean {
  return (
    mode === 'title' ||
    mode === 'heroes' ||
    mode === 'missions' ||
    mode === 'coop' ||
    mode === 'records' ||
    mode === 'lobby'
  );
}

function traceChamferPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: number): void {
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}

function drawChamferPlate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut = 5,
  borderColor = 'rgba(217, 155, 50, 0.55)',
  fill = 'rgba(13, 12, 22, 0.86)'
): void {
  traceChamferPath(ctx, x, y, w, h, cut);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = borderColor;
  ctx.stroke();
}

export class HudOverlay3D {
  private readonly uiCanvas: HTMLCanvasElement;
  private readonly uctx: CanvasRenderingContext2D;
  private readonly monumentCanvas: HTMLCanvasElement;
  private readonly mctx: CanvasRenderingContext2D;
  private readonly areaMap = new AreaMap();
  private readonly projVec = new THREE.Vector3();
  private readonly paintedPortraits: Partial<Record<WeaponId, HTMLImageElement>> = {};
  private monumentKey = '';
  private monumentHadContent = false;
  private cssW = CANVAS_W * 2;
  private cssH = CANVAS_H * 2;
  private dpr = 1;
  /** Window size in HUD units; at least CANVAS_W x CANVAS_H. */
  private viewW = CANVAS_W;
  private viewH = CANVAS_H;

  constructor(private readonly stage: HTMLElement) {
    this.uiCanvas = document.createElement('canvas');
    this.uiCanvas.className = 'hud-overlay-canvas';
    this.uctx = this.uiCanvas.getContext('2d')!;

    this.monumentCanvas = document.createElement('canvas');
    this.monumentCanvas.className = 'hud-overlay-canvas';
    this.mctx = this.monumentCanvas.getContext('2d')!;

    this.monumentCanvas.style.display = 'none';
    this.stage.appendChild(this.uiCanvas);
    this.stage.appendChild(this.monumentCanvas);
    this.preloadPortraits();
  }

  private preloadPortraits(): void {
    (['wand', 'scattergun', 'lance'] as WeaponId[]).forEach((id) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = assetUrl(`assets/art/hero-${id}.png`);
      img.onload = () => {
        this.paintedPortraits[id] = img;
      };
    });
  }

  public resize(cssW: number, cssH: number, dpr: number): void {
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = dpr;
    // Fit the 480x272 design area inside the window, then extend the longer side so the HUD reaches every edge.
    const scale = Math.min(cssW / CANVAS_W, cssH / CANVAS_H);
    this.viewW = cssW / scale;
    this.viewH = cssH / scale;
    for (const c of [this.uiCanvas, this.monumentCanvas]) {
      c.style.width = `${cssW}px`;
      c.style.height = `${cssH}px`;
      c.width = Math.max(1, Math.round(cssW * dpr));
      c.height = Math.max(1, Math.round(cssH * dpr));
    }
    this.monumentKey = '';

    // Subtle Guildrun foreground vignette corners. A CSS background is painted once, not every frame.
    const inner = Math.round(Math.min(cssW, cssH) * 0.38);
    const outer = Math.round(Math.max(cssW, cssH) * 0.65);
    this.uiCanvas.style.background = `radial-gradient(circle at 50% 49%, rgba(6, 5, 10, 0) ${inner}px, rgba(6, 5, 10, 0.52) ${outer}px)`;
  }

  private projectToLogical(wx: number, wy: number, wz: number, cam: THREE.Camera): { x: number; y: number } {
    this.projVec.set(wx, wy, wz).project(cam);
    return {
      x: ((this.projVec.x + 1) * 0.5) * this.viewW,
      y: ((-this.projVec.y + 1) * 0.5) * this.viewH,
    };
  }

  private drawOutlinedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    sizePx: number,
    fill: string | CanvasGradient,
    align: CanvasTextAlign = 'center',
    font = 'EmbercryptDisplay'
  ): void {
    ctx.font = `700 ${sizePx}px "${font}", "Crimson Pro", Georgia, serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#07050c';
    ctx.lineWidth = Math.max(1.8, sizePx * 0.28);
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  }

  public render(
    engine: GameEngine,
    sprites: SpriteBank,
    minimapCanvas: HTMLCanvasElement,
    camera: THREE.Camera
  ): void {
    const ctx = this.uctx;
    ctx.clearRect(0, 0, this.uiCanvas.width, this.uiCanvas.height);

    const sx = (this.cssW / this.viewW) * this.dpr;
    const sy = (this.cssH / this.viewH) * this.dpr;
    ctx.save();
    ctx.scale(sx, sy);

    const showHud = !isMenuMode(engine.mode);
    const livingCount = Math.max(1, engine.players.filter((pl) => !pl.downed).length);

    // 1. 3D-Projected Door Labels & Interact Prompts
    engine.room.doors.forEach((door, doorIdx) => {
      const dg = door.rect;
      if (!isNearView(engine, dg.x, dg.y)) return;
      const p = this.projectToLogical(dg.x + dg.w / 2, engine.room.gateLocked ? 22 : 48, dg.y + dg.h, camera);
      this.drawOutlinedText(
        ctx,
        door.label.toUpperCase(),
        p.x,
        p.y,
        7,
        engine.room.gateLocked ? '#9ea5ba' : door.accent
      );
      if (engine.players.length > 1 && !engine.room.gateLocked && engine.doorVoteCounts[doorIdx] > 0) {
        this.drawOutlinedText(ctx, `${engine.doorVoteCounts[doorIdx]}/${livingCount}`, p.x, p.y + 8, 6.5, PALETTE.EMBER_BRIGHT);
      }
    });

    if (engine.room.roomType === 'hub') {
      const labels: Partial<Record<string, { text: string; lift: number }>> = {
        mission_gate: { text: 'MISSION GATE', lift: 34 },
        blacksmith: { text: 'BLACKSMITH', lift: 34 },
        hub_merchant: { text: 'MERCHANT', lift: 32 },
        chest: { text: 'STASH', lift: 22 },
      };
      for (const prop of engine.props) {
        const entry = labels[prop.kind];
        if (!entry) continue;
        const pos = this.projectToLogical(prop.x, entry.lift, prop.y, camera);
        this.drawOutlinedText(ctx, entry.text, pos.x, pos.y, 6, prop.kind === 'mission_gate' ? PALETTE.CYAN : PALETTE.GOLD);
      }
    }

    if (engine.nearbyInteractable) {
      const pr = engine.nearbyInteractable;
      const lift = pr.kind === 'mission_gate' ? 24 : pr.kind === 'blacksmith' || pr.kind === 'hub_merchant' ? 28 : 24;
      const pos = this.projectToLogical(pr.x, lift, pr.y, camera);
      const promptMap: Partial<Record<string, string>> = {
        merchant: '[E] TRADE',
        hub_merchant: '[E] MERCHANT',
        blacksmith: '[E] BLACKSMITH',
        chest: '[E] STASH & GEAR',
        mission_gate: '[E] MISSION GATE',
      };
      const prompt = promptMap[pr.kind] ?? '[E] COMMUNE';
      const w = Math.max(56, prompt.length * 4.4 + 12);
      drawChamferPlate(ctx, pos.x - w / 2, pos.y - 7, w, 13, 3, PALETTE.EMBER_BRIGHT);
      this.drawOutlinedText(ctx, prompt, pos.x, pos.y, 6.5, PALETTE.EMBER_BRIGHT);
    }

    // 2. Guildrun-style Overhead Health & Heat Bars on Fighters
    if (showHud) {
      for (const e of engine.enemies) {
        if (e.state === 'spawning' || e.kind === 'boss' || e.asleep || !isNearView(engine, e.x, e.y)) continue;
        // In a horde only leaders and the wounded show a bar, or bars would hide the fight.
        const small = e.minor || e.soldier;
        if (small && e.hp >= e.maxHp) continue;
        const lift = (e.kind === 'brute' ? 32 : 24) * (e.elite ? 1.35 : 1);
        const pos = this.projectToLogical(e.x, lift, e.y, camera);
        const bw = small ? 18 : e.kind === 'brute' ? 32 : 24;
        const bh = small ? 3 : 4;
        const bx = pos.x - bw / 2;
        const by = pos.y - 4;
        ctx.fillStyle = 'rgba(7, 5, 12, 0.9)';
        ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        ctx.fillStyle = '#2b121c';
        ctx.fillRect(bx, by, bw, bh);
        const fill = Math.max(0, (e.hp / e.maxHp) * bw);
        ctx.fillStyle = '#e83b4a';
        ctx.fillRect(bx, by, fill, bh);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.fillRect(bx, by, fill, 1);
        if (!small) this.drawOutlinedText(ctx, `${Math.ceil(e.hp)}`, pos.x, by - 4.5, 5.5, '#ffffff', 'center', 'Crimson Pro');
      }

      for (const pl of engine.players) {
        const pos = this.projectToLogical(pl.x, 26, pl.y, camera);
        const bw = 30;
        const bx = pos.x - bw / 2;
        const by = pos.y - 5;
        ctx.fillStyle = 'rgba(7, 5, 12, 0.9)';
        ctx.fillRect(bx - 1, by - 1, bw + 2, 7.5);
        ctx.fillStyle = '#15241e';
        ctx.fillRect(bx, by, bw, 3.8);
        ctx.fillStyle = pl.downed ? PALETTE.CYAN : '#3de085';
        ctx.fillRect(bx, by, Math.max(0, (pl.hp / pl.maxHp) * bw), 3.8);
        // Heat bar slim below HP
        ctx.fillStyle = '#1d1626';
        ctx.fillRect(bx, by + 4.3, bw, 2);
        ctx.fillStyle = pl.burnoutTimer > 0 ? PALETTE.CRIMSON : pl.inOverdrive ? PALETTE.GOLD : PALETTE.EMBER;
        ctx.fillRect(bx, by + 4.3, (pl.heat / 100) * bw, 2);

        if (pl.downed || engine.players.length > 1) {
          this.drawOutlinedText(ctx, pl.downed ? 'REVIVE' : pl.name, pos.x, by - 5, 5.5, pl.downed ? PALETTE.CYAN : pl.accentColor);
        }
      }
    }

    // 3. Chunky Outlined Floating Combat Damage Numbers
    for (const ft of engine.floatingTexts) {
      const age = ft.maxLife - ft.life;
      const pop = age < 0.09 ? 1.48 - (age / 0.09) * 0.48 : 1.0;
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.55);
      const isCrit = ft.text.endsWith('!');
      const isStatus = Number.isNaN(Number(ft.text.replace(/[+\-!%G ]/g, '')));
      const fontPx = isCrit ? 12.5 : isStatus ? 8.5 : 9.5;
      const pos = this.projectToLogical(ft.x, 22, ft.y, camera);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(pos.x, pos.y);
      ctx.scale(pop, pop);
      if (isCrit) {
        const grad = ctx.createLinearGradient(0, -fontPx * 0.5, 0, fontPx * 0.5);
        grad.addColorStop(0, '#fff7cc');
        grad.addColorStop(0.55, '#ffd166');
        grad.addColorStop(1, '#ff7b29');
        this.drawOutlinedText(ctx, ft.text, 0, 0, fontPx, grad);
      } else {
        this.drawOutlinedText(ctx, ft.text, 0, 0, fontPx, ft.color);
      }
      ctx.restore();
    }

    // 4. Native-HD Guildrun HUD Panels (Top Header, Bottom Party Bar, Minimap, Crosshair)
    if (showHud) {
      const p = engine.player;
      const mins = Math.floor(p.runTime / 60);
      const secs = Math.floor(p.runTime % 60);
      const timeStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
      const roomTag = engine.role !== 'solo' && engine.roomCode ? `${engine.roomCode} · ` : '';

      // Top-center chamfered encounter header (Guildrun Image 1/5 bar)
      const inHub = engine.room.roomType === 'hub';
      const hdrW = inHub ? 236 : 244;
      const hdrH = 18;
      const hdrX = (this.viewW - hdrW) / 2;
      const hdrY = 4;
      drawChamferPlate(ctx, hdrX, hdrY, hdrW, hdrH, 6, 'rgba(217, 155, 50, 0.45)');
      const hdrText = inHub
        ? (() => {
            const wallet = getWallet();
            return `${roomTag}SANCTUARY HUB   ·   ${wallet.gold}G   ·   ${wallet.shards} SHARDS`;
          })()
        : `${roomTag}${p.gold}G · ${p.shards}✦   ·   ${describeGoal(engine) ?? (engine.room.area ? engine.room.templateName.toUpperCase() : `F${engine.room.floor}-${engine.room.roomIndex + 1}/4`)}   ·   ${p.score} PTS   ·   ${timeStr}`;
      this.drawOutlinedText(ctx, hdrText, this.viewW / 2, hdrY + hdrH / 2 + 0.5, 6.8, '#f4e8d1');

      // Bottom-center Guildrun party/champion strip
      const barW = 268;
      const barH = 26;
      const barX = (this.viewW - barW) / 2;
      const barY = this.viewH - barH - 5;
      drawChamferPlate(ctx, barX, barY, barW, barH, 6, p.inOverdrive ? PALETTE.GOLD : 'rgba(130, 122, 168, 0.55)');

      // Portrait medallion
      const portX = barX + 5;
      const portY = barY + 3;
      const painted = this.paintedPortraits[p.weaponId];
      ctx.save();
      traceChamferPath(ctx, portX, portY, 20, 20, 3);
      ctx.clip();
      ctx.drawImage(painted ?? sprites.heroPortraits[p.weaponId], portX, portY, 20, 20);
      ctx.restore();
      traceChamferPath(ctx, portX, portY, 20, 20, 3);
      ctx.lineWidth = 1;
      ctx.strokeStyle = PALETTE.GOLD;
      ctx.stroke();

      // Name + Level + HP pill
      const hDef = WEAPONS[p.weaponId];
      this.drawOutlinedText(
        ctx,
        `${hDef.heroName.toUpperCase()}  LV${p.level}`,
        portX + 25,
        barY + 7.5,
        6.2,
        PALETTE.GOLD,
        'left'
      );

      // Dash diamond charges + HP fill
      const hpBarX = portX + 25;
      const hpBarY = barY + 13;
      const hpBarW = 68;
      ctx.fillStyle = '#201826';
      ctx.fillRect(hpBarX, hpBarY, hpBarW, 5);
      ctx.fillStyle = '#3de085';
      ctx.fillRect(hpBarX, hpBarY, Math.max(0, (p.hp / p.maxHp) * hpBarW), 5);
      this.drawOutlinedText(ctx, `${p.hp}/${p.maxHp}`, hpBarX + hpBarW / 2, hpBarY + 2.8, 5, '#ffffff', 'center', 'Crimson Pro');

      // XP thin bar
      ctx.fillStyle = '#182430';
      ctx.fillRect(hpBarX, hpBarY + 6.5, hpBarW, 2);
      ctx.fillStyle = PALETTE.CYAN;
      ctx.fillRect(hpBarX, hpBarY + 6.5, (p.xp / p.xpToNext) * hpBarW, 2);

      // Skill & Flare chamfered badges
      const skX = barX + 104;
      const skReady = p.skillCooldown <= 0;
      const tideReady = p.weaponId === 'wand' && p.tideCharge >= TIDE_EVERY - 1;
      drawChamferPlate(
        ctx,
        skX,
        barY + 4,
        52,
        18,
        3,
        skReady ? (p.inOverdrive ? PALETTE.GOLD : PALETTE.EMBER) : '#46405c',
        skReady ? 'rgba(64, 30, 18, 0.85)' : 'rgba(18, 16, 28, 0.85)'
      );
      this.drawOutlinedText(
        ctx,
        skReady ? `[Q] ${tideReady ? 'TIDE' : 'SKILL'}${p.inOverdrive ? '*' : ''}` : `[Q] ${p.skillCooldown.toFixed(1)}s`,
        skX + 26,
        barY + 13.5,
        5.8,
        skReady ? PALETTE.EMBER_BRIGHT : '#8c83a8'
      );

      if (p.weaponId === 'wand') {
        // One pip per cast towards Cinder Tide; all lit means the next Q is the wave.
        for (let i = 0; i < TIDE_EVERY - 1; i++) {
          ctx.fillStyle = i < p.tideCharge ? PALETTE.GOLD : '#46405c';
          ctx.fillRect(skX + 26 - (TIDE_EVERY - 1) * 4 + i * 8 + 1, barY + 18.5, 6, 1.5);
        }
      }

      const techX = skX + 56;
      const techReady = p.techniqueCooldown <= 0;
      drawChamferPlate(ctx, techX, barY + 4, 40, 18, 3, techReady ? PALETTE.CYAN : '#46405c', 'rgba(18, 24, 38, 0.85)');
      this.drawOutlinedText(ctx, techReady ? '[F] RUNE' : `[F] ${p.techniqueCooldown.toFixed(1)}s`, techX + 20, barY + 13.5, 5.6, techReady ? PALETTE.CYAN : '#8c83a8');

      const flX = techX + 44;
      const flareReady = p.burnoutTimer <= 0 && p.heat >= 25;
      drawChamferPlate(
        ctx,
        flX,
        barY + 4,
        56,
        18,
        3,
        p.burnoutTimer > 0 ? PALETTE.CRIMSON : p.inOverdrive ? PALETTE.GOLD : flareReady ? PALETTE.EMBER : '#46405c',
        flareReady ? 'rgba(72, 18, 28, 0.88)' : 'rgba(18, 16, 28, 0.85)'
      );
      const flLabel = p.burnoutTimer > 0 ? 'BURNOUT' : p.inOverdrive ? '[E] OVERDRIVE' : flareReady ? '[E] FLARE' : `HEAT ${Math.round(p.heat)}%`;
      this.drawOutlinedText(ctx, flLabel, flX + 28, barY + 13.5, 5.4, p.inOverdrive ? PALETTE.GOLD : flareReady ? '#ff8b94' : '#968db5');

      if (engine.players.length === 1 && p.selfRevives > 0) {
        this.drawOutlinedText(ctx, 'SECOND WIND READY', this.viewW / 2, barY - 5, 5, PALETTE.CYAN);
      }
      if (engine.mode === 'playing' && engine.findCards.length > 0) this.drawFindCard(engine, sprites);
      if (engine.role !== 'solo' && engine.mode === 'playing' && p.draftChoices.length > 0) this.drawRelicOffer(engine, sprites);

      // Bottom-left Relic Chips
      if (p.relicOrder.length > 0) {
        const startX = 10;
        const startY = this.viewH - 18;
        p.relicOrder.slice(0, 8).forEach((id, idx) => {
          const def = getUpgradeById(id);
          const rx = startX + idx * 14;
          drawChamferPlate(ctx, rx, startY, 12, 12, 2, 'rgba(217,155,50,0.4)');
          const icon = sprites.relicIcons[id];
          if (icon) {
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(icon, rx + 1, startY + 1, 10, 10);
            ctx.restore();
          }
          const st = p.relics[id] ?? 1;
          if (st > 1 || def) {
            if (st > 1) this.drawOutlinedText(ctx, String(st), rx + 10.5, startY + 10, 5, PALETTE.GOLD, 'right');
          }
        });
      }

      // Top-right Chamfered Minimap
      const room = engine.room;
      if (room.area) {
        this.areaMap.draw(ctx, engine, minimapCanvas, this.viewW, (x, y, w, h) =>
          drawChamferPlate(ctx, x, y, w, h, 4, 'rgba(130, 122, 168, 0.55)', 'rgba(13, 12, 22, 0.62)')
        );
      } else {
        const mx = this.viewW - room.cols - 10;
        const my = 6;
        drawChamferPlate(ctx, mx - 3, my - 3, room.cols + 6, room.rows + 6, 4, 'rgba(130, 122, 168, 0.55)');
        ctx.save();
        ctx.globalAlpha = 0.88;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(minimapCanvas, mx, my);
        ctx.restore();
        if (!room.gateLocked) {
          ctx.fillStyle = PALETTE.EMBER_BRIGHT;
          for (const door of room.doors) {
            ctx.fillRect(mx + Math.floor(door.rect.x / TILE_SIZE), my, 2, 1);
          }
        }
        for (const e of engine.enemies) {
          const c = Math.floor(e.x / TILE_SIZE);
          const r = Math.floor(e.y / TILE_SIZE);
          ctx.fillStyle = e.kind === 'boss' ? PALETTE.CRIMSON : '#ff6b82';
          ctx.fillRect(mx + c, my + r, e.kind === 'boss' ? 2 : 1, e.kind === 'boss' ? 2 : 1);
        }
        for (const pl of engine.players) {
          ctx.fillStyle = pl.id === engine.localPlayerId ? '#ffffff' : pl.accentColor;
          ctx.fillRect(mx + Math.floor(pl.x / TILE_SIZE), my + Math.floor(pl.y / TILE_SIZE), 2, 2);
        }
      }

      // Top-of-screen Boss Health Plate
      const boss = engine.enemies.find((e) => e.kind === 'boss' && !e.isDecoy);
      if (boss && !engine.bossIntro.active) {
        const bw = 200;
        const bx = (this.viewW - bw) / 2;
        const by = 26;
        drawChamferPlate(ctx, bx - 4, by - 3, bw + 8, 12, 4, PALETTE.CRIMSON);
        ctx.fillStyle = '#241019';
        ctx.fillRect(bx, by, bw, 6);
        ctx.fillStyle = boss.bossVariant === 'shade' ? PALETTE.VIOLET : '#e83b4a';
        ctx.fillRect(bx, by, Math.max(0, (boss.hp / boss.maxHp) * bw), 6);
        this.drawOutlinedText(ctx, `${(boss.name ?? 'BOSS').toUpperCase()}  ${Math.ceil(boss.hp)}/${boss.maxHp}`, this.viewW / 2, by + 3.2, 5.6, '#ffffff');
      }

      // Crisp Native-HD Crosshair + Diegetic Heat Ring
      if (engine.mode === 'playing') {
        const cx = ((engine.input.mouseScreenX ?? CANVAS_W / 2) / CANVAS_W) * this.viewW;
        const cy = ((engine.input.mouseScreenY ?? CANVAS_H / 2) / CANVAS_H) * this.viewH;
        const spread = 2.6 + (p.recoilTimer / 0.12) * 3.5;

        if (p.heat > 4 || p.burnoutTimer > 0) {
          const arcR = 9.5;
          const startAng = -Math.PI / 2;
          const frac = Math.min(1, Math.max(0.02, p.heat / 100));
          const warnPulse = p.heat >= 90 && Math.floor(engine.time * 14) % 2 === 0;
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = 'rgba(10, 8, 16, 0.72)';
          ctx.beginPath();
          ctx.arc(cx, cy, arcR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = p.burnoutTimer > 0 || warnPulse ? PALETTE.CRIMSON : p.inOverdrive ? PALETTE.GOLD : PALETTE.EMBER_BRIGHT;
          ctx.beginPath();
          ctx.arc(cx, cy, arcR, startAng, startAng + Math.PI * 2 * frac);
          ctx.stroke();
        }

        const cCol = p.burnoutTimer > 0 ? PALETTE.CRIMSON : p.inOverdrive ? '#ffffff' : PALETTE.EMBER_BRIGHT;
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#07050c';
        ctx.beginPath();
        ctx.moveTo(cx - spread - 3, cy);
        ctx.lineTo(cx - spread, cy);
        ctx.moveTo(cx + spread, cy);
        ctx.lineTo(cx + spread + 3, cy);
        ctx.moveTo(cx, cy - spread - 3);
        ctx.lineTo(cx, cy - spread);
        ctx.moveTo(cx, cy + spread);
        ctx.lineTo(cx, cy + spread + 3);
        ctx.stroke();

        ctx.lineWidth = 1.2;
        ctx.strokeStyle = cCol;
        ctx.stroke();
      }
    }

    if (engine.roomTransitionAlpha > 0) {
      const a = Math.min(1, engine.roomTransitionAlpha);
      const eased = a * a * (3 - 2 * a);
      const curtainH = eased * (this.viewH * 0.52);
      ctx.fillStyle = PALETTE.BG_VOID;
      ctx.fillRect(0, 0, this.viewW, curtainH);
      ctx.fillRect(0, this.viewH - curtainH, this.viewW, curtainH);
      ctx.save();
      ctx.globalAlpha = eased * 0.72;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.restore();
    }

    ctx.restore();
    this.renderMonumentOverlay(engine, showHud);
  }

  /** The item just found, above the hero bar. */
  private drawFindCard(engine: GameEngine, sprites: SpriteBank): void {
    const ctx = this.uctx;
    const { item, rank } = engine.findCards[0];
    const w = 164;
    const h = 34;
    const x = (this.viewW - w) / 2;
    const y = this.viewH - 78;
    ctx.save();
    ctx.globalAlpha = Math.min(1, engine.findCardTimer * 2.5);
    drawChamferPlate(ctx, x, y, w, h, 4, PALETTE.GOLD, 'rgba(13, 12, 22, 0.86)');
    const icon = sprites.itemIcons[item.id];
    if (icon) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(icon, x + 7, y + 7, 20, 20);
    }
    this.drawOutlinedText(ctx, rank === 1 ? `NEW ${item.slot.toUpperCase()}` : `RANK ${rank}`, x + 34, y + 6.5, 5, PALETTE.CYAN, 'left');
    this.drawOutlinedText(ctx, item.name.toUpperCase(), x + 34, y + 14, 7, PALETTE.GOLD, 'left');
    this.wrapText(item.desc, w - 40, 5.2).forEach((line, n) =>
      this.drawOutlinedText(ctx, line, x + 34, y + 22 + n * 5.6, 5.2, '#cfc4ad', 'left', 'Crimson Pro')
    );
    ctx.restore();
  }

  /** Co-op never stops, so relics are picked here with a key. */
  private drawRelicOffer(engine: GameEngine, sprites: SpriteBank): void {
    const ctx = this.uctx;
    const p = engine.player;
    const w = 138;
    const rowH = 21;
    const x = 8;
    const h = 22 + p.draftChoices.length * rowH;
    const y = this.viewH - 36 - h;
    drawChamferPlate(ctx, x, y, w, h, 4, PALETTE.GOLD, 'rgba(13, 12, 22, 0.78)');
    const waiting = p.pickQueue.length > 1 ? ` (${p.pickQueue.length})` : '';
    this.drawOutlinedText(ctx, `CHOOSE A RELIC${waiting}`, x + 6, y + 7, 6, PALETTE.GOLD, 'left');
    p.draftChoices.forEach((choice, i) => {
      const top = y + 13 + i * rowH;
      this.drawOutlinedText(ctx, String(i + 1), x + 8, top + 8, 9, PALETTE.EMBER_BRIGHT);
      const icon = sprites.relicIcons[choice.icon];
      if (icon) {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(icon, x + 15, top + 2, 12, 12);
        ctx.restore();
      }
      this.drawOutlinedText(ctx, choice.name.toUpperCase(), x + 31, top + 3.5, 5.6, choice.cursed ? '#ff8b94' : '#f4e8d1', 'left');
      this.wrapText(choice.desc, w - 36, 5.2).forEach((line, n) =>
        this.drawOutlinedText(ctx, line, x + 31, top + 10 + n * 5.4, 5.2, '#cfc4ad', 'left', 'Crimson Pro')
      );
    });
    const cost = p.rerolls > 0 ? `${p.rerolls} FREE` : '15G';
    const canReroll = p.rerolls > 0 || p.gold >= 15;
    this.drawOutlinedText(ctx, `[R] REROLL · ${cost}`, x + 6, y + h - 5, 5, canReroll ? '#b9b0d6' : '#6b6488', 'left');
  }

  /** Splits a text over two lines if it is too wide for one. */
  private wrapText(text: string, width: number, sizePx: number): string[] {
    const ctx = this.uctx;
    ctx.font = `700 ${sizePx}px "Crimson Pro", Georgia, serif`;
    if (ctx.measureText(text).width <= width) return [text];
    const words = text.split(' ');
    let first = '';
    while (words.length > 0 && ctx.measureText(`${first} ${words[0]}`).width <= width) first = `${first} ${words.shift()}`.trim();
    return [first, words.join(' ')];
  }

  private renderMonumentOverlay(engine: GameEngine, showHud: boolean): void {
    const activeBoss = showHud ? engine.enemies.find((e) => e.kind === 'boss' && !e.isDecoy) : undefined;
    const hasBanner = showHud && engine.bannerTimer > 0 && Boolean(engine.bannerText);
    const hasBossIntro = showHud && engine.bossIntro.active;
    const needsMonument = hasBanner || hasBossIntro;

    if (!needsMonument && !this.monumentHadContent) return;

    const bannerAlpha = hasBanner ? Math.round(Math.min(1, engine.bannerTimer * 1.5) * 48) : -1;
    let introAlpha = -1;
    if (hasBossIntro) {
      const prog = 1 - engine.bossIntro.timer / Math.max(0.01, engine.bossIntro.duration);
      introAlpha = Math.round(Math.min(1, Math.sin(Math.min(1, prog) * Math.PI) * 1.45) * 48);
    }
    const key = needsMonument
      ? `${bannerAlpha}|${hasBanner ? engine.bannerText : ''}|${introAlpha}|${hasBossIntro ? engine.bossIntro.bossName + engine.bossIntro.subtitle : ''}|${activeBoss?.id ?? ''}`
      : '';

    this.monumentCanvas.style.opacity = String(Math.max(0, 1 - engine.roomTransitionAlpha));
    if (key === this.monumentKey && needsMonument === this.monumentHadContent) return;
    this.monumentKey = key;

    const mctx = this.mctx;
    mctx.clearRect(0, 0, this.monumentCanvas.width, this.monumentCanvas.height);

    if (needsMonument) {
      const sx = (this.cssW / this.viewW) * this.dpr;
      const sy = (this.cssH / this.viewH) * this.dpr;
      mctx.save();
      mctx.scale(sx, sy);

      if (hasBanner) {
        mctx.save();
        mctx.globalAlpha = Math.min(1, engine.bannerTimer * 1.5);
        this.drawOutlinedText(mctx, engine.bannerText.toUpperCase(), this.viewW / 2, 40, 12, '#ffd166');
        mctx.restore();
      }

      if (hasBossIntro) {
        const prog = 1 - engine.bossIntro.timer / Math.max(0.01, engine.bossIntro.duration);
        mctx.save();
        mctx.globalAlpha = Math.min(1, Math.sin(Math.min(1, prog) * Math.PI) * 1.45);
        drawChamferPlate(mctx, this.viewW / 2 - 140, this.viewH / 2 - 22, 280, 44, 6, PALETTE.GOLD);
        this.drawOutlinedText(mctx, engine.bossIntro.bossName.toUpperCase(), this.viewW / 2, this.viewH / 2 - 5, 14, '#ffd166');
        this.drawOutlinedText(mctx, engine.bossIntro.subtitle, this.viewW / 2, this.viewH / 2 + 11, 8, '#cfc4ad', 'center', 'Crimson Pro');
        mctx.restore();
      }
      mctx.restore();
    }
    this.monumentHadContent = needsMonument;
    // An empty full-window layer still costs the browser a full-window blend.
    this.monumentCanvas.style.display = needsMonument ? 'block' : 'none';
  }

  public destroy(): void {
    this.uiCanvas.remove();
    this.monumentCanvas.remove();
  }
}
