import { BOSS_HUNT, DESCENT, LAST_STAND, TRAIT_RULES } from '../balance';
import { gateRewardMult } from '../cryptMastery';
import { getDescentFloor } from '../descent';
import { TRAITS } from '../traitLooks';
import { elementIcon } from '../skills/icons';
import { gemIcon } from '../skills/icons';
import { ALTAR_RADIUS, Find, SEALS, SURVIVE_SEC } from '../missions';
import * as THREE from 'three';
import { assetUrl } from '../assetUrl';
import { GameEngine } from '../engine';
import { isEmpowered } from '../laws';
import { heatLimit } from '../skills';
import { SkillBar } from './skillBar';
import { PALETTE } from '../palette';
import { CANVAS_H, CANVAS_W, TILE_SIZE } from '../roomSize';
import { SpriteBank } from '../sprites';
import { getWallet } from '../stash';
import { getSettings, updateSettings } from '../settings';
import { getUpgradeById } from '../upgrades';
import { isNearView } from '../engine/helpers';
import { AreaMap } from './areaMap';
import { drawFindIcon, FIND_COLORS } from './findLooks';
import { WeaponId } from '../types';

/** What a mission still asks for, for the top bar. */
function describeGoal(engine: GameEngine): string | null {
  const { room, player } = engine;
  if (engine.selectedMission.kind === 'descent') {
    const info = getDescentFloor(room.floor);
    const floorTag = room.floor <= DESCENT.totalFloors ? `FLOOR ${room.floor}/${DESCENT.totalFloors}` : `ENDLESS F${room.floor}`;
    const goalPart = room.isBossRoom ? info.bossName.toUpperCase() : room.gateLocked ? 'CLEAR CHAMBER' : 'REACH BOSS GATE';
    return `${floorTag} · ${info.name.toUpperCase()} (${info.depthMult}×) · ${goalPart}`;
  }
  if (!room.mission) return null;
  if (room.mission.kind === 'survive') {
    const total = Math.floor(player.runTime);
    const clock = `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
    if (room.mission.extinction) {
      const chmp = room.mission.overtimeKills ?? 0;
      return `EXTINCTION ${clock} · ${chmp} CHMP`;
    }
    if ((room.mission.wardenSpawned && !room.mission.wardenDead) || player.runTime >= SURVIVE_SEC) return `THE WARDEN · ${clock}`;
    return `LAST STAND · ${clock}`;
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

/** Size of a small room's map, in HUD units for each tile. */
const MAP_SCALE = 0.75;

export class HudOverlay3D {
  private readonly uiCanvas: HTMLCanvasElement;
  private readonly uctx: CanvasRenderingContext2D;
  private readonly monumentCanvas: HTMLCanvasElement;
  private readonly mctx: CanvasRenderingContext2D;
  private readonly areaMap = new AreaMap();
  private readonly skillBar = new SkillBar();
  private readonly projVec = new THREE.Vector3();
  private readonly paintedPortraits: Partial<Record<WeaponId, HTMLImageElement>> = {};
  private monumentKey = '';
  private monumentHadContent = false;
  /** Guest-side Release lesson state: it was up, how often, when it may return, kills then. */
  private lessonWasUp = false;
  private lessonShows = 0;
  private lessonReadyAtLocal = 0;
  private lessonKillsAtShow = 0;
  /** When the Release prompt came up, in seconds; 0 while it is away. */
  private releaseUpAt = 0;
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
    const livingCount = Math.max(1, engine.players.filter((pl) => !pl.downed && !pl.extracted).length);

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
        ember_altar: { text: 'EMBER ALTAR', lift: 32 },
      };
      for (const prop of engine.props) {
        const entry = labels[prop.kind];
        if (!entry) continue;
        const pos = this.projectToLogical(prop.x, entry.lift, prop.y, camera);
        this.drawOutlinedText(ctx, entry.text, pos.x, pos.y, 6, prop.kind === 'mission_gate' ? PALETTE.CYAN : PALETTE.GOLD);
      }
    }

    if (engine.nearbyInteractable && !engine.practiceAim) {
      const pr = engine.nearbyInteractable;
      const lift = pr.kind === 'mission_gate' ? 24 : pr.kind === 'blacksmith' || pr.kind === 'hub_merchant' || pr.kind === 'ember_altar' ? 28 : 24;
      const pos = this.projectToLogical(pr.x, lift, pr.y, camera);
      const promptMap: Partial<Record<string, string>> = {
        merchant: '[G] TRADE',
        hub_merchant: '[G] MERCHANT',
        blacksmith: '[G] BLACKSMITH',
        chest: '[G] STASH & GEAR',
        ember_altar: '[G] SKILLS & GEMS',
        mission_gate: '[G] MISSION GATE',
      };
      const prompt = promptMap[pr.kind] ?? '[G] COMMUNE';
      const w = Math.max(56, prompt.length * 4.4 + 12);
      drawChamferPlate(ctx, pos.x - w / 2, pos.y - 7, w, 13, 3, PALETTE.EMBER_BRIGHT);
      this.drawOutlinedText(ctx, prompt, pos.x, pos.y, 6.5, PALETTE.EMBER_BRIGHT);
    }

    if (showHud) this.drawFinds(engine, camera);

    // 2. Guildrun-style Overhead Health & Heat Bars on Fighters
    if (showHud) {
      for (const e of engine.enemies) {
        if (e.state === 'spawning' || e.kind === 'boss' || e.miniBoss || e.asleep || !isNearView(engine, e.x, e.y)) continue;
        // In a horde only leaders and the wounded show a bar, or bars would hide the fight.
        const small = e.minor || e.soldier;
        const barless = (small || engine.room.roomType === 'hub') && e.hp >= e.maxHp;
        if (barless && !e.mark && !e.trait) continue;
        const lift = (e.kind === 'brute' ? 32 : 24) * (e.elite ? 1.35 : 1);
        const pos = this.projectToLogical(e.x, lift, e.y, camera);
        const bw = small ? 18 : e.kind === 'brute' ? 32 : 24;
        const bh = small ? 3 : 4;
        const bx = pos.x - bw / 2;
        const by = pos.y - 4;
        // The element it carries sits left of its bar, or where the bar would be.
        if (e.mark) {
          const size = small ? 8 : 11;
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(elementIcon(e.mark), barless ? pos.x - size / 2 : bx - size - 1, by + bh / 2 - size / 2, size, size);
        }
        // What it is, over its head, so the answer can be chosen before the fight is lost.
        if (e.trait) this.drawOutlinedText(ctx, (e.frozen ?? 0) > 0 && e.trait !== 'warded' ? 'FROZEN' : TRAITS[e.trait].name, pos.x, by - (barless ? 0 : 10), 5.5, TRAITS[e.trait].color);
        if (barless) continue;
        ctx.fillStyle = 'rgba(7, 5, 12, 0.9)';
        ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        ctx.fillStyle = '#2b121c';
        ctx.fillRect(bx, by, bw, bh);
        const fill = Math.max(0, (e.hp / e.maxHp) * bw);
        ctx.fillStyle = '#e83b4a';
        ctx.fillRect(bx, by, fill, bh);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.fillRect(bx, by, fill, 1);
        // A ward lies over the health it protects.
        if (e.trait === 'warded' && e.barrier) {
          ctx.fillStyle = TRAITS.warded.color;
          ctx.fillRect(bx, by, bw * Math.min(1, e.barrier / (e.maxHp * TRAIT_RULES.warded.share)), 2);
        }
        if (!small) this.drawOutlinedText(ctx, `${Math.ceil(e.hp)}`, pos.x, by - 4.5, 5.5, '#ffffff', 'center', 'Crimson Pro');
      }

      for (const pl of engine.players) {
        if (pl.extracted) continue;
        const pos = this.projectToLogical(pl.x, 26, pl.y, camera);
        const by = pos.y - 5;
        // Whole again, it would only hide the fight.
        if (pl.hp < pl.maxHp || pl.downed || pl.ward >= 1) {
          const bw = 30;
          const bx = pos.x - bw / 2;
          ctx.fillStyle = 'rgba(7, 5, 12, 0.9)';
          ctx.fillRect(bx - 1, by - 1, bw + 2, 5.8);
          ctx.fillStyle = '#15241e';
          ctx.fillRect(bx, by, bw, 3.8);
          ctx.fillStyle = pl.downed ? PALETTE.CYAN : '#3de085';
          ctx.fillRect(bx, by, Math.max(0, (pl.downed ? pl.reviveProgress : pl.hp / pl.maxHp) * bw), 3.8);
          if (pl.ward >= 1 && !pl.downed) {
            ctx.fillStyle = TRAITS.warded.color;
            ctx.fillRect(bx, by, Math.min(1, pl.ward / pl.maxHp) * bw, 1.6);
          }
        }

        if (pl.downed || engine.players.length > 1) {
          this.drawOutlinedText(ctx, pl.downed ? 'REVIVE' : pl.name, pos.x, by - 5, 5.5, pl.downed ? PALETTE.CYAN : pl.accentColor);
        }

        // One-time lesson text in Last Stand (the Heat orb itself carries the scribbled release cue).
        if (engine.room.mission?.kind === 'survive' && !pl.downed) {
          const feet = this.projectToLogical(pl.x, 2, pl.y, camera);

          // One-time lesson: large, right where the eyes already are. Host/solo flag or heat-based fallback (guests).
          if (pl.id === engine.localPlayerId) {
            const seen = getSettings().releaseLessonSeen;
            const hr = Math.min(1, pl.heat / 100);
            const blastR = (42 + hr * hr * hr * 218) * pl.stats.flareRadius;
            const inBlast = engine.enemies.filter(
              (e) => e.hp > 0 && e.state !== 'spawning' && Math.hypot(e.x - pl.x, e.y - pl.y) <= blastR + e.radius
            ).length;
            const lessonVisible =
              !seen &&
              (engine.releaseLessonActive ||
                (engine.role === 'guest' && pl.heat >= 60 && inBlast >= 5 && this.lessonShows < 3 && performance.now() >= this.lessonReadyAtLocal));
            if (lessonVisible && !this.lessonWasUp) {
              this.lessonWasUp = true;
              this.lessonShows++;
              this.lessonKillsAtShow = pl.kills;
            } else if (this.lessonWasUp && !lessonVisible) {
              this.lessonWasUp = false;
              if (!seen && pl.heat < 10 && pl.kills > this.lessonKillsAtShow) updateSettings({ releaseLessonSeen: true });
              else this.lessonReadyAtLocal = performance.now() + 1500;
            }
            if (pl.burntOut) {
              this.drawOutlinedText(ctx, 'SPACE: COOL DOWN', feet.x, feet.y - 36, 13, PALETTE.GOLD);
            } else if (lessonVisible) {
              this.drawOutlinedText(ctx, 'SPACE: RELEASE', feet.x, feet.y - 36, 16, pl.heat >= 85 ? PALETTE.GOLD : PALETTE.EMBER_BRIGHT);
            }
          }
        }
      }
    }

    // 3. Chunky Outlined Floating Combat Damage Numbers
    for (const ft of engine.floatingTexts) {
      const age = ft.maxLife - ft.life;
      const pop = age < 0.09 ? 1.48 - (age / 0.09) * 0.48 : 1.0;
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.55);
      const isCrit = ft.text.endsWith('!') && ft.fit !== 'resisted';
      const isStatus = Number.isNaN(Number(ft.text.replace(/[+\-!%G ]/g, '')));
      const fontPx = (isCrit ? 12.5 : isStatus ? 8.5 : 9.5) * (ft.fit === 'weak' ? 1.4 : 1);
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
      const inHub = engine.room.roomType === 'hub';
      const place = engine.room.area ? engine.room.templateName.toUpperCase() : `F${engine.room.floor}-${engine.room.roomIndex + 1}/4`;
      const goal = inHub ? 'SANCTUARY HUB' : (describeGoal(engine) ?? place);
      this.drawOutlinedText(ctx, goal, this.viewW / 2, 8, 7, '#f4e8d1');
      if (p.extracted && engine.mode === 'playing') {
        const ally = engine.players.find((pl) => !pl.extracted && !pl.downed) ?? engine.players.find((pl) => !pl.extracted);
        const spectateLabel = ally ? `EXTRACTED (BANKED) · SPECTATING ${ally.name.toUpperCase()}` : 'EXTRACTED (BANKED)';
        drawChamferPlate(ctx, this.viewW / 2 - 110, 14, 220, 11, 3, PALETTE.CYAN, 'rgba(13, 12, 22, 0.88)');
        this.drawOutlinedText(ctx, spectateLabel, this.viewW / 2, 19.5, 5.2, PALETTE.CYAN);
      } else if (!inHub && engine.activeModifiers.length > 0) {
        const pct = Math.round((gateRewardMult(engine.activeModifiers) - 1) * 100);
        const modText = `${engine.activeModifiers.length} MODIFIER${engine.activeModifiers.length > 1 ? 'S' : ''} · +${pct}% MATS`;
        this.drawOutlinedText(ctx, modText, this.viewW / 2, 16, 5, PALETTE.GOLD);
      } else if (engine.role !== 'solo' && engine.roomCode) {
        this.drawOutlinedText(ctx, `ROOM ${engine.roomCode}`, this.viewW / 2, 16, 5, '#b9b0d6');
      }
      this.drawFriends(engine);

      const barH = this.skillBar.draw(
        ctx,
        engine,
        sprites.itemIcons[p.gear.weapon ?? ''] ?? sprites.weaponIcons[p.weaponId],
        { w: this.viewW, h: this.viewH, unit: sx },
        (text, x, y, size, color) => this.drawOutlinedText(ctx, text, x, y, size, color)
      );
      if (engine.players.length === 1 && p.selfRevives > 0) {
        this.drawOutlinedText(ctx, 'SECOND WIND READY', this.viewW / 2, this.viewH - barH - 1, 5, PALETTE.CYAN);
      }
      const findUp = engine.mode === 'playing' && engine.findCards.length > 0;
      if (findUp) this.drawFindCard(engine, sprites);
      this.drawReleasePrompt(engine, findUp ? this.viewH - 92 : this.viewH - barH - 17);

      // Bottom-left Relic Chips
      if (p.relicOrder.length > 0) {
        const startX = 10;
        const startY = this.viewH - 18;
        // Run skills have no relic icon (the skill bar shows them) — leave their chips out entirely.
        p.relicOrder
          .filter((id) => !id.startsWith('skill:'))
          .slice(0, 8)
          .forEach((id, idx) => {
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
      let mapBottom: number;
      if (room.area) {
        mapBottom = this.areaMap.draw(ctx, engine, minimapCanvas, this.viewW, (x, y, w, h) =>
          drawChamferPlate(ctx, x, y, w, h, 4, 'rgba(130, 122, 168, 0.55)', 'rgba(13, 12, 22, 0.62)')
        );
      } else {
        const mx = 0;
        const my = 0;
        ctx.save();
        ctx.translate(this.viewW - room.cols * MAP_SCALE - 9, 8);
        ctx.scale(MAP_SCALE, MAP_SCALE);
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
        for (const e of engine.room.roomType === 'hub' ? [] : engine.enemies) {
          const c = Math.floor(e.x / TILE_SIZE);
          const r = Math.floor(e.y / TILE_SIZE);
          ctx.fillStyle = e.kind === 'boss' ? PALETTE.CRIMSON : '#ff6b82';
          ctx.fillRect(mx + c, my + r, e.kind === 'boss' ? 2 : 1, e.kind === 'boss' ? 2 : 1);
        }
        for (const pl of engine.players) {
          if (pl.extracted) continue;
          ctx.fillStyle = pl.id === engine.localPlayerId ? '#ffffff' : pl.accentColor;
          ctx.fillRect(mx + Math.floor(pl.x / TILE_SIZE), my + Math.floor(pl.y / TILE_SIZE), 2, 2);
        }
        ctx.restore();
        mapBottom = 8 + room.rows * MAP_SCALE + 3;
      }
      const purse = inHub ? getWallet() : p;
      const right = this.viewW - 8;
      this.drawOutlinedText(ctx, `${purse.gold} GOLD`, right, mapBottom + 6, 5.4, PALETTE.GOLD, 'right');
      if (!inHub) this.drawOutlinedText(ctx, timeStr, right, mapBottom + 13, 5, '#b9b0d6', 'right');

      // Top-of-screen Boss Health Plate + Exposure Break / Broken Stagger Bar.
      // The Warden's bar wins over a mini-boss's when both are alive.
      const boss =
        engine.enemies.find((e) => e.kind === 'boss' && !e.isDecoy) ?? engine.enemies.find((e) => e.miniBoss && e.hp > 0);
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

        if (boss.bossCycleState === 'exposure' && (boss.bossBreakMax ?? 0) > 0) {
          const bby = by + 11;
          const fill = Math.min(1, Math.max(0, (boss.bossBreak ?? 0) / boss.bossBreakMax!));
          ctx.fillStyle = 'rgba(18, 12, 26, 0.92)';
          ctx.fillRect(bx - 1, bby - 1, bw + 2, 7);
          ctx.fillStyle = Math.floor(engine.time * 10) % 2 === 0 ? '#f4c868' : '#ffb84d';
          ctx.fillRect(bx, bby, bw * fill, 5);
          this.drawOutlinedText(ctx, 'EXPOSED · BREAK CHANNEL!', this.viewW / 2, bby + 2.6, 4.8, '#fff4cc');
        } else if (boss.bossCycleState === 'broken') {
          const bby = by + 11;
          const left = Math.min(1, Math.max(0, boss.stateTimer / BOSS_HUNT.bossCycle.brokenSec));
          ctx.fillStyle = 'rgba(18, 12, 26, 0.92)';
          ctx.fillRect(bx - 1, bby - 1, bw + 2, 7);
          ctx.fillStyle = PALETTE.CYAN;
          ctx.fillRect(bx, bby, bw * left, 5);
          this.drawOutlinedText(ctx, 'BROKEN · 175% DMG!', this.viewW / 2, bby + 2.6, 4.8, '#ffffff');
        }
      }

      // Crisp Native-HD Crosshair + Diegetic Heat Ring (hidden in Last Stand: aiming is automatic, the hero ring shows Heat)
      if (engine.mode === 'playing' && !p.extracted && engine.room.mission?.kind !== 'survive') {
        const cx = ((engine.input.mouseScreenX ?? CANVAS_W / 2) / CANVAS_W) * this.viewW;
        const cy = ((engine.input.mouseScreenY ?? CANVAS_H / 2) / CANVAS_H) * this.viewH;
        const spread = 2.6 + (p.recoilTimer / 0.12) * 3.5;

        if (p.heat > 4 || p.burnoutTimer > 0) {
          const arcR = 9.5;
          const startAng = -Math.PI / 2;
          // A full ring is where Burnout starts.
          const limit = heatLimit(p);
          const frac = Math.min(1, Math.max(0.02, p.heat / limit));
          const warnPulse = p.heat >= limit - 10 && Math.floor(engine.time * 14) % 2 === 0;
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

        // The Inversion Law's charge, in a ring of its own.
        if (p.charge > 0) {
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = isEmpowered(p, 'attack') ? PALETTE.CYAN : PALETTE.BONE_SHADE;
          ctx.beginPath();
          ctx.arc(cx, cy, 12.5, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * p.charge) / 100);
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

  /** The rest of the party, small in the corner. */
  private drawFriends(engine: GameEngine): void {
    const ctx = this.uctx;
    const friends = engine.players.filter((pl) => pl.id !== engine.localPlayerId);
    friends.forEach((pl, i) => {
      const x = 7;
      const y = 7 + i * 14;
      ctx.fillStyle = '#090710';
      ctx.fillRect(x, y, 11, 11);
      const face = this.paintedPortraits[pl.weaponId];
      if (face) ctx.drawImage(face, x + 1, y + 1, 9, 9);
      ctx.strokeStyle = pl.accentColor;
      ctx.lineWidth = 0.8;
      ctx.strokeRect(x + 0.5, y + 0.5, 10, 10);
      this.drawOutlinedText(
        ctx,
        pl.extracted ? `${pl.name} EXTRACTED` : pl.downed ? `${pl.name} IS DOWN` : pl.name,
        x + 14,
        y + 3,
        5,
        pl.extracted ? PALETTE.GOLD : pl.downed ? PALETTE.CYAN : '#f4e8d1',
        'left'
      );
      ctx.fillStyle = '#090710';
      ctx.fillRect(x + 14, y + 7, 34, 3.4);
      ctx.fillStyle = pl.extracted ? PALETTE.GOLD : pl.hp <= pl.maxHp * 0.35 ? PALETTE.CRIMSON : '#3de085';
      ctx.fillRect(x + 14.6, y + 7.6, pl.downed || pl.extracted ? 0 : Math.max(0, pl.hp / pl.maxHp) * 32.8, 2.2);
    });
  }

  /** Last Stand: what each find near the hero asks for, an arrow to the nearest one out of view, and how long a curse lasts. */
  private drawFinds(engine: GameEngine, camera: THREE.Camera): void {
    const mission = engine.room.mission;
    const p = engine.player;
    const ctx = this.uctx;
    if (mission?.curseEndsAt !== undefined) {
      const left = Math.max(0, Math.ceil(mission.curseEndsAt - engine.players[0].runTime));
      const hurry = left <= 5 && Math.floor(engine.time * 5) % 2 === 0;
      // Below the boss bar, if there is one.
      const y = engine.enemies.some((e) => e.kind === 'boss' || e.miniBoss) ? 44 : 24;
      drawFindIcon(ctx, 'shrine', this.viewW / 2 - 31, y, 8);
      this.drawOutlinedText(ctx, `CURSED · ${left}s`, this.viewW / 2 + 4, y, 8, hurry ? '#ffffff' : FIND_COLORS.shrine);
    }
    let nearest: { dist: number; find: Find; x: number; y: number } | undefined;
    for (const find of mission?.finds ?? []) {
      if (find.taken) continue;
      const dist = Math.hypot(find.x - p.x, find.y - p.y);
      const at = this.projectToLogical(find.x, 0, find.y, camera);
      const seen = isNearView(engine, find.x, find.y) && at.x > 12 && at.x < this.viewW - 12 && at.y > 12 && at.y < this.viewH - 12;
      if (!seen) {
        if (!nearest || dist < nearest.dist) nearest = { dist, find, x: find.x - p.x, y: find.y - p.y };
        continue;
      }
      const color = FIND_COLORS[find.kind];
      const top = this.projectToLogical(find.x, find.kind === 'chest' ? 24 : 42, find.y, camera);
      if (find.kind === 'chest') {
        const poor = p.gold < (find.cost ?? 0);
        this.drawOutlinedText(ctx, `${find.cost ?? 0} GOLD`, top.x, top.y, 7, poor ? '#ff5a5a' : color);
      } else if (find.kind === 'altar') {
        const inside = dist < ALTAR_RADIUS;
        const word = find.progress > 0 ? `${Math.floor(find.progress * 100)}%` : 'STAND HERE';
        if (inside || find.progress > 0 || dist < 160) this.drawOutlinedText(ctx, word, top.x, top.y - 8, find.progress > 0 ? 9 : 7, inside ? '#ffffff' : color);
      } else {
        this.drawOutlinedText(ctx, 'CURSE', top.x, top.y - (dist < 90 ? 9 : 0), 7, color);
        if (dist < 90) this.drawOutlinedText(ctx, `Survive ${LAST_STAND.finds.shrine.curseSec}s for a reward`, top.x, top.y, 6, '#f4e8d1');
      }
    }
    if (!nearest) return;
    // On an oval inside the edges, clear of the orbs along the bottom.
    const turn = Math.atan2(nearest.y, nearest.x);
    const y = Math.min(this.viewH - 84, this.viewH * 0.44 + Math.sin(turn) * (this.viewH * 0.44 - 34));
    // And of the map in the corner.
    const x = Math.min(this.viewW / 2 + Math.cos(turn) * (this.viewW / 2 - 30), y < 90 ? this.viewW - 100 : this.viewW);
    const bob = Math.sin(engine.time * 5) * 1.5;
    drawFindIcon(ctx, nearest.find.kind, x, y, 11);
    ctx.save();
    ctx.translate(x + Math.cos(turn) * (12 + bob), y + Math.sin(turn) * (12 + bob));
    ctx.rotate(turn);
    ctx.fillStyle = FIND_COLORS[nearest.find.kind];
    ctx.strokeStyle = '#07050c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-2, -4);
    ctx.lineTo(-2, 4);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  /** Last Stand: the key and the word, under the hero, for as long as Release is worth pressing. */
  private drawReleasePrompt(engine: GameEngine, y: number): void {
    const p = engine.player;
    const ready =
      engine.room.mission?.kind === 'survive' && engine.mode === 'playing' && p.inOverdrive && !p.burntOut && !p.downed && !p.extracted;
    if (!ready) {
      this.releaseUpAt = 0;
      return;
    }
    const now = performance.now() / 1000;
    if (this.releaseUpAt === 0) this.releaseUpAt = now;
    // The first-time lesson already says it over the hero.
    if (engine.releaseLessonActive || this.lessonWasUp) return;

    // At 85 Heat the blast pays double XP; at 95 Burnout is close.
    const big = p.heat >= 85;
    const urgent = p.heat >= 95 && Math.floor(now * 6) % 2 === 0;
    const color = urgent ? '#ffffff' : big ? PALETTE.GOLD : PALETTE.EMBER_BRIGHT;
    const arrive = Math.max(0, 1 - (now - this.releaseUpAt) / 0.18);
    const scale = 1 + arrive * 0.5 + (big ? Math.sin(now * 9) * 0.04 : 0);
    const size = big ? 17 : 13;
    const keySize = size * 0.55;
    const word = big ? 'RELEASE!' : 'RELEASE';

    const ctx = this.uctx;
    ctx.save();
    ctx.translate(this.viewW / 2, y);
    ctx.scale(scale, scale);
    ctx.font = `700 ${keySize}px "EmbercryptDisplay", "Crimson Pro", Georgia, serif`;
    const keyW = ctx.measureText('SPACE').width + keySize;
    const keyH = keySize * 1.8;
    ctx.font = `700 ${size}px "EmbercryptDisplay", "Crimson Pro", Georgia, serif`;
    const gap = size * 0.45;
    const left = -(keyW + gap + ctx.measureText(word).width) / 2;
    drawChamferPlate(ctx, left, -keyH / 2, keyW, keyH, 2, color, 'rgba(13, 12, 22, 0.92)');
    this.drawOutlinedText(ctx, 'SPACE', left + keyW / 2, 0.4, keySize, '#f4e8d1');
    this.drawOutlinedText(ctx, word, left + keyW + gap, 0, size, color, 'left');
    ctx.restore();
  }

  /** The item just found, above the hero bar. */
  private drawFindCard(engine: GameEngine, sprites: SpriteBank): void {
    const ctx = this.uctx;
    const find = engine.findCards[0];
    const card =
      'gem' in find
        ? { icon: gemIcon(find.gem), label: find.dust > 0 ? `+${find.dust} EMBER DUST` : find.isNew ? 'NEW GEM' : 'GEM', name: find.gem.name, desc: find.gem.desc }
        : { icon: sprites.itemIcons[find.item.id], label: `NEW ${find.item.slot.toUpperCase()}`, name: find.item.name, desc: find.item.desc };
    const w = 164;
    const h = 34;
    const x = (this.viewW - w) / 2;
    const y = this.viewH - 78;
    ctx.save();
    ctx.globalAlpha = Math.min(1, engine.findCardTimer * 2.5);
    drawChamferPlate(ctx, x, y, w, h, 4, PALETTE.GOLD, 'rgba(13, 12, 22, 0.86)');
    if (card.icon) {
      ctx.imageSmoothingEnabled = false;
      // Gem icons are 9 by 8, items square.
      const tall = (20 * card.icon.height) / card.icon.width;
      ctx.drawImage(card.icon, x + 7, y + 17 - tall / 2, 20, tall);
    }
    this.drawOutlinedText(ctx, card.label, x + 34, y + 6.5, 5, PALETTE.CYAN, 'left');
    this.drawOutlinedText(ctx, card.name.toUpperCase(), x + 34, y + 14, 7, PALETTE.GOLD, 'left');
    this.wrapText(card.desc, w - 40, 5.2).forEach((line, n) =>
      this.drawOutlinedText(ctx, line, x + 34, y + 22 + n * 5.6, 5.2, '#cfc4ad', 'left', 'Crimson Pro')
    );
    ctx.restore();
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
        this.drawOutlinedText(
          mctx,
          engine.bossIntro.bossName.toUpperCase(),
          this.viewW / 2,
          this.viewH / 2 - 5,
          14,
          '#ffd166',
          'center',
          'Berylium'
        );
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
