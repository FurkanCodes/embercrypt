import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { GameEngine } from '../engine';
import { PALETTE } from '../palette';
import { drawPixelText, measurePixelText } from '../pixelFont';
import { CANVAS_H, CANVAS_W, TILE_SIZE } from '../rooms';
import { SpriteBank } from '../sprites';
import { WeaponId } from '../types';
import { CanvasTextureCache, isMenuBackgroundMode } from './spritePool';

export class HudRenderer {
  public readonly container = new Container();

  private readonly hudCanvas: HTMLCanvasElement;
  private readonly hudCtx: CanvasRenderingContext2D;
  private hudTex!: Texture;
  private hudSprite!: Sprite;

  private portraitFrameGfx!: Graphics;
  private portraitSprite!: Sprite;
  private minimapSprite!: Sprite;
  private minimapOverlayGfx!: Graphics;

  private readonly monumentCanvas: HTMLCanvasElement;
  private readonly monumentCtx: CanvasRenderingContext2D;
  private monumentTex!: Texture;
  private monumentSprite!: Sprite;
  private monumentHadContent = false;
  /** What the monument canvas currently shows; redraw/upload only when it changes. */
  private monumentKey = '';

  private cssW = CANVAS_W * 2;
  private cssH = CANVAS_H * 2;
  private zoomScale = 2;
  private dpr = 1;

  constructor() {
    this.hudCanvas = document.createElement('canvas');
    this.hudCanvas.width = CANVAS_W;
    this.hudCanvas.height = CANVAS_H;
    this.hudCtx = this.hudCanvas.getContext('2d')!;
    this.hudCtx.imageSmoothingEnabled = false;

    this.monumentCanvas = document.createElement('canvas');
    this.monumentCtx = this.monumentCanvas.getContext('2d')!;
  }

  public init(
    cssW: number,
    cssH: number,
    zoomScale: number,
    dpr: number,
    minimapTex: Texture,
    defaultPortraitTex: Texture
  ): void {
    this.cssW = cssW;
    this.cssH = cssH;
    this.zoomScale = zoomScale;
    this.dpr = dpr;

    this.hudTex = Texture.from(this.hudCanvas);
    this.hudTex.source.scaleMode = 'nearest';
    this.hudSprite = new Sprite(this.hudTex);
    this.hudSprite.scale.set(this.zoomScale);
    this.container.addChild(this.hudSprite);

    this.portraitFrameGfx = new Graphics();
    this.container.addChild(this.portraitFrameGfx);

    this.portraitSprite = new Sprite(defaultPortraitTex);
    this.container.addChild(this.portraitSprite);

    this.minimapSprite = new Sprite(minimapTex);
    this.minimapSprite.alpha = 0.9;
    this.container.addChild(this.minimapSprite);

    this.minimapOverlayGfx = new Graphics();
    this.container.addChild(this.minimapOverlayGfx);

    this.monumentCanvas.width = Math.max(1, Math.round(this.cssW * this.dpr));
    this.monumentCanvas.height = Math.max(1, Math.round(this.cssH * this.dpr));
    this.monumentTex = Texture.from(this.monumentCanvas);
    this.monumentTex.source.scaleMode = 'linear';
    this.monumentSprite = new Sprite(this.monumentTex);
    this.monumentSprite.width = this.cssW;
    this.monumentSprite.height = this.cssH;
    this.monumentSprite.visible = false;
    this.container.addChild(this.monumentSprite);
  }

  public resize(cssW: number, cssH: number, zoomScale: number): void {
    this.cssW = cssW;
    this.cssH = cssH;
    this.zoomScale = zoomScale;
    this.hudSprite.scale.set(this.zoomScale);

    this.monumentCanvas.width = Math.max(1, Math.round(this.cssW * this.dpr));
    this.monumentCanvas.height = Math.max(1, Math.round(this.cssH * this.dpr));
    this.monumentSprite.width = this.cssW;
    this.monumentSprite.height = this.cssH;
    this.monumentHadContent = true;
    this.monumentKey = '';
  }

  public render(
    engine: GameEngine,
    sprites: SpriteBank,
    paintedPortraits: Partial<Record<WeaponId, Texture>>,
    texCache: CanvasTextureCache
  ): void {
    const hctx = this.hudCtx;
    hctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    const showHud = !isMenuBackgroundMode(engine.mode);
    this.portraitSprite.visible = showHud;
    this.portraitFrameGfx.visible = showHud;
    this.minimapSprite.visible = showHud;
    this.minimapOverlayGfx.visible = showHud;

    if (showHud) {
      const p = engine.player;
      const z = this.zoomScale;
      const drawPlate = (x: number, y: number, w: number, h: number) => {
        hctx.fillStyle = 'rgba(10, 8, 18, 0.8)';
        hctx.fillRect(x, y, w, h);
        hctx.fillStyle = 'rgba(73, 64, 102, 0.68)';
        hctx.fillRect(x, y, w, 1);
        hctx.fillRect(x, y + h - 1, w, 1);
        hctx.fillRect(x, y, 1, h);
        hctx.fillRect(x + w - 1, y, 1, h);
      };

      const totalHearts = Math.ceil(p.maxHp / 2);
      const barStartX = 32;
      const minPlateW = p.inLightPool ? 142 : 106;
      const leftPlateW = Math.max(minPlateW, barStartX + totalHearts * 11 + 6);
      drawPlate(6, 3, leftPlateW, 29);

      const portraitTex =
        paintedPortraits[p.weaponId] ?? texCache.get(sprites.heroPortraits[p.weaponId]);
      if (this.portraitSprite.texture !== portraitTex) {
        this.portraitSprite.texture = portraitTex;
      }
      this.portraitSprite.position.set(10 * z, 7 * z);
      this.portraitSprite.width = 18 * z;
      this.portraitSprite.height = 18 * z;

      const pfg = this.portraitFrameGfx;
      pfg.clear();
      pfg.rect(9 * z, 6 * z, 20 * z, 20 * z).stroke({ width: Math.max(1, z), color: PALETTE.OUTLINE });
      pfg.rect(9 * z, 6 * z, 20 * z, 1 * z).fill({ color: PALETTE.GOLD, alpha: 0.45 });

      for (let i = 0; i < totalHearts; i++) {
        const heartHp = p.hp - i * 2;
        const spr =
          heartHp >= 2
            ? sprites.heartFull
            : heartHp === 1
              ? sprites.heartHalf
              : sprites.heartEmpty;
        hctx.drawImage(spr, barStartX + i * 11, 6);
      }

      for (let i = 0; i < p.maxDashCharges; i++) {
        const bx = barStartX + i * 16;
        const by = 18;
        hctx.fillStyle = PALETTE.OUTLINE;
        hctx.fillRect(bx - 1, by - 1, 14, 5);
        if (i < p.dashCharges) {
          hctx.fillStyle = PALETTE.CYAN;
          hctx.fillRect(bx, by, 12, 3);
        } else {
          hctx.fillStyle = '#252138';
          hctx.fillRect(bx, by, 12, 3);
          if (i === p.dashCharges) {
            const fill = Math.round((p.dashCooldownTimer / p.stats.dashCooldown) * 12);
            hctx.fillStyle = PALETTE.CYAN_DARK;
            hctx.fillRect(bx, by, fill, 3);
          }
        }
      }

      const skX = barStartX + p.maxDashCharges * 16 + 4;
      const skY = 17;
      const skW = 28;
      const skReady = p.skillCooldown <= 0;
      const skRatio = skReady ? 1 : 1 - p.skillCooldown / Math.max(0.1, p.skillMaxCooldown);
      hctx.fillStyle = PALETTE.OUTLINE;
      hctx.fillRect(skX - 1, skY - 1, skW + 2, 7);
      hctx.fillStyle = '#1b1628';
      hctx.fillRect(skX, skY, skW, 5);
      hctx.fillStyle = skReady
        ? p.inOverdrive
          ? PALETTE.EMBER_BRIGHT
          : PALETTE.EMBER
        : '#5c527a';
      hctx.fillRect(skX, skY, Math.max(1, Math.round(skRatio * skW)), 5);
      const skLabel = skReady ? (p.inOverdrive ? 'OD*' : 'RMB') : `${p.skillCooldown.toFixed(0)}S`;
      drawPixelText(hctx, skLabel, skX + Math.round(skW / 2), skY, skReady ? PALETTE.OUTLINE : PALETTE.BONE, {
        align: 'center',
        shadowColor: skReady ? null : PALETTE.OUTLINE,
      });

      if (p.inLightPool) {
        drawPixelText(hctx, 'LIT +25%', skX + skW + 5, 16, PALETTE.GOLD);
      }

      const xpBarX = barStartX;
      const xpBarY = 26;
      const xpBarW = leftPlateW - barStartX + 1;
      hctx.fillStyle = PALETTE.OUTLINE;
      hctx.fillRect(xpBarX - 1, xpBarY - 1, xpBarW + 2, 4);
      hctx.fillStyle = '#201c30';
      hctx.fillRect(xpBarX, xpBarY, xpBarW, 2);
      hctx.fillStyle = PALETTE.CYAN;
      hctx.fillRect(xpBarX, xpBarY, Math.round((p.xp / p.xpToNext) * xpBarW), 2);

      if (p.downed) {
        drawPixelText(hctx, 'ASHEN SPIRIT', 10, 35, PALETTE.CYAN);
      } else if (p.burnoutTimer > 0) {
        drawPixelText(hctx, 'BURNOUT', 10, 35, PALETTE.CRIMSON);
      } else if (p.inOverdrive) {
        drawPixelText(hctx, 'OVERDRIVE [E]', 10, 35, PALETTE.EMBER_BRIGHT);
      } else if (p.heat >= 25) {
        drawPixelText(hctx, 'FLARE READY [E]', 10, 35, PALETTE.EMBER);
      }

      if (engine.players.length > 1) {
        let sy = 45;
        for (const ally of engine.players) {
          if (ally.id === p.id) continue;
          const label = `${ally.name} ${ally.downed ? 'DOWNED' : `HP ${ally.hp}/${ally.maxHp}`}`;
          const lw = measurePixelText(label, 1);
          drawPlate(6, sy - 2, lw + 8, 11);
          drawPixelText(hctx, label, 10, sy, ally.downed ? PALETTE.CRIMSON : ally.accentColor);
          sy += 12;
        }
      }

      const mins = Math.floor(p.runTime / 60);
      const secs = Math.floor(p.runTime % 60);
      const timeStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
      const roomTag = engine.role !== 'solo' && engine.roomCode ? `${engine.roomCode} ` : '';
      const statusLine = `${roomTag}F${engine.room.floor}-${engine.room.roomIndex + 1}/4 LV${p.level} ${p.gold}G ${p.score} ${timeStr}`;
      const textW = measurePixelText(statusLine, 1);
      drawPlate(CANVAS_W - textW - 14, 3, textW + 8, 13);
      drawPixelText(hctx, statusLine, CANVAS_W - 10, 6, PALETTE.BONE, { align: 'right' });

      const room = engine.room;
      const mx = CANVAS_W - room.cols - 8;
      const my = 19;
      drawPlate(mx - 2, my - 2, room.cols + 4, room.rows + 4);

      this.minimapSprite.position.set(mx * z, my * z);
      this.minimapSprite.scale.set(z, z);

      const mg = this.minimapOverlayGfx;
      mg.clear();
      if (!room.gateLocked) {
        for (const door of room.doors) {
          const dc = Math.floor(door.rect.x / TILE_SIZE);
          mg.rect((mx + dc) * z, my * z, 2 * z, z).fill(PALETTE.EMBER_BRIGHT);
        }
      }
      for (const prop of engine.props) {
        const c = Math.floor(prop.x / TILE_SIZE);
        const r = Math.floor(prop.y / TILE_SIZE);
        if (prop.kind === 'torch') {
          mg.rect((mx + c) * z, (my + r) * z, z, z).fill(prop.lit ? PALETTE.EMBER_BRIGHT : '#494066');
        } else if (prop.kind === 'barrel') {
          mg.rect((mx + c) * z, (my + r) * z, z, z).fill(PALETTE.EMBER);
        } else if (prop.kind === 'merchant' || prop.kind === 'shrine') {
          mg.rect((mx + c) * z, (my + r) * z, 2 * z, 2 * z).fill(
            prop.kind === 'merchant' ? PALETTE.GOLD : PALETTE.CYAN
          );
        }
      }
      for (const e of engine.enemies) {
        const c = Math.floor(e.x / TILE_SIZE);
        const r = Math.floor(e.y / TILE_SIZE);
        const sz = (e.kind === 'boss' ? 2 : 1) * z;
        mg.rect((mx + c) * z, (my + r) * z, sz, sz).fill(
          e.kind === 'boss' ? PALETTE.CRIMSON : '#e85d75'
        );
      }
      for (const pl of engine.players) {
        const c = Math.floor(pl.x / TILE_SIZE);
        const r = Math.floor(pl.y / TILE_SIZE);
        const col =
          pl.id === engine.localPlayerId
            ? PALETTE.WHITE
            : pl.downed
              ? PALETTE.CYAN
              : pl.accentColor;
        mg.rect((mx + c) * z, (my + r) * z, 2 * z, 2 * z).fill(col);
      }

      if (p.relicOrder.length > 0) {
        const startX = 10;
        const startY = CANVAS_H - 16;
        p.relicOrder.slice(0, 14).forEach((id, idx) => {
          const icon = sprites.relicIcons[id];
          if (!icon) return;
          const ix = startX + idx * 13;
          hctx.fillStyle = 'rgba(13, 11, 20, 0.78)';
          hctx.fillRect(ix - 1, startY - 1, 12, 12);
          hctx.drawImage(icon, ix, startY);
          const stack = p.relics[id] ?? 1;
          if (stack > 1) {
            drawPixelText(hctx, String(stack), ix + 11, startY + 5, PALETTE.EMBER_BRIGHT, {
              align: 'right',
            });
          }
        });
      }

      const boss = engine.enemies.find((e) => e.kind === 'boss' && !e.isDecoy);
      if (boss && !engine.bossIntro.active) {
        const barW = 220;
        const barX = Math.round((CANVAS_W - barW) / 2);
        const barY = CANVAS_H - 16;
        hctx.fillStyle = PALETTE.OUTLINE;
        hctx.fillRect(barX - 1, barY - 1, barW + 2, 7);
        hctx.fillStyle = '#241422';
        hctx.fillRect(barX, barY, barW, 5);
        const fillW = Math.max(0, Math.round((boss.hp / boss.maxHp) * barW));
        hctx.fillStyle = boss.bossVariant === 'shade' ? PALETTE.VIOLET : PALETTE.CRIMSON;
        hctx.fillRect(barX, barY, fillW, 5);
        hctx.fillStyle = boss.bossVariant === 'shade' ? PALETTE.CYAN : PALETTE.EMBER;
        hctx.fillRect(barX, barY, fillW, 2);
      }

      if (engine.bossIntro.active) {
        const prog = 1 - engine.bossIntro.timer / Math.max(0.01, engine.bossIntro.duration);
        const barH = Math.round(Math.sin(Math.min(1, prog) * Math.PI) * 28);
        hctx.fillStyle = '#07050c';
        hctx.fillRect(0, 0, CANVAS_W, barH);
        hctx.fillRect(0, CANVAS_H - barH, CANVAS_W, barH);
      }

      if (engine.mode === 'playing') {
        const x = Math.round(engine.input.mouseScreenX ?? CANVAS_W / 2);
        const y = Math.round(engine.input.mouseScreenY ?? CANVAS_H / 2);
        const spread = p.recoilTimer > 0 ? 3 : 2;
        const color =
          p.burnoutTimer > 0
            ? PALETTE.CRIMSON
            : p.inOverdrive
              ? PALETTE.WHITE
              : PALETTE.EMBER_BRIGHT;

        hctx.fillStyle = PALETTE.OUTLINE;
        hctx.fillRect(x - spread - 3, y - 1, 3, 2);
        hctx.fillRect(x + spread, y - 1, 3, 2);
        hctx.fillRect(x - 1, y - spread - 3, 2, 3);
        hctx.fillRect(x - 1, y + spread, 2, 3);

        hctx.fillStyle = color;
        hctx.fillRect(x - spread - 2, y, 2, 1);
        hctx.fillRect(x + spread, y, 2, 1);
        hctx.fillRect(x, y - spread - 2, 1, 2);
        hctx.fillRect(x, y + spread, 1, 2);
        hctx.fillRect(x, y, 1, 1);
      }
    }

    if (engine.roomTransitionAlpha > 0) {
      hctx.save();
      hctx.globalAlpha = Math.min(1, engine.roomTransitionAlpha);
      hctx.fillStyle = PALETTE.BG_VOID;
      hctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      hctx.restore();
    }

    this.hudTex.source.update();
    this.renderMonumentOverlay(engine, showHud);
  }

  private renderMonumentOverlay(engine: GameEngine, showHud: boolean): void {
    const activeBoss = showHud
      ? engine.enemies.find((e) => e.kind === 'boss' && !e.isDecoy)
      : undefined;
    const hasBanner = showHud && engine.bannerTimer > 0 && Boolean(engine.bannerText);
    const hasBossTitle = showHud && Boolean(activeBoss) && !engine.bossIntro.active;
    const hasBossIntro = showHud && engine.bossIntro.active;
    const needsMonument = hasBanner || hasBossTitle || hasBossIntro;

    if (!needsMonument && !this.monumentHadContent) return;

    // Quantised alphas: fades still animate, but a static boss title or a
    // fully-shown banner no longer re-uploads a screen-sized texture each frame.
    const bannerAlpha = hasBanner ? Math.round(Math.min(1, engine.bannerTimer * 1.5) * 48) : -1;
    let introAlpha = -1;
    if (hasBossIntro) {
      const prog = 1 - engine.bossIntro.timer / Math.max(0.01, engine.bossIntro.duration);
      introAlpha = Math.round(Math.min(1, Math.sin(Math.min(1, prog) * Math.PI) * 1.45) * 48);
    }
    const key = needsMonument
      ? `${bannerAlpha}|${hasBanner ? engine.bannerText : ''}|${hasBossTitle ? activeBoss?.name ?? 'BOSS' : ''}|${introAlpha}|${hasBossIntro ? engine.bossIntro.bossName + engine.bossIntro.subtitle : ''}`
      : '';
    this.monumentSprite.alpha = Math.max(0, 1 - engine.roomTransitionAlpha);
    if (key === this.monumentKey && needsMonument === this.monumentHadContent) {
      this.monumentSprite.visible = needsMonument;
      return;
    }
    this.monumentKey = key;

    const mctx = this.monumentCtx;
    mctx.clearRect(0, 0, this.monumentCanvas.width, this.monumentCanvas.height);

    if (needsMonument) {
      mctx.save();
      mctx.scale(this.zoomScale * this.dpr, this.zoomScale * this.dpr);
      mctx.textAlign = 'center';
      mctx.textBaseline = 'middle';

      const drawGoldText = (text: string, x: number, y: number, font: string, sizePx: number) => {
        mctx.font = font;
        mctx.shadowColor = '#090710';
        mctx.shadowBlur = 4;
        mctx.shadowOffsetX = 0;
        mctx.shadowOffsetY = 1.5;
        const grad = mctx.createLinearGradient(x, y - sizePx * 0.55, x, y + sizePx * 0.55);
        grad.addColorStop(0, '#fff2c6');
        grad.addColorStop(0.5, '#ffd166');
        grad.addColorStop(1, '#ff9f45');
        mctx.fillStyle = grad;
        mctx.fillText(text, x, y);
      };

      if (hasBanner) {
        mctx.save();
        mctx.globalAlpha = Math.min(1, engine.bannerTimer * 1.5);
        const cy = 42;
        const stripW = 240;
        const stripGrad = mctx.createLinearGradient(
          CANVAS_W / 2 - stripW / 2,
          cy,
          CANVAS_W / 2 + stripW / 2,
          cy
        );
        stripGrad.addColorStop(0, 'rgba(13, 10, 22, 0)');
        stripGrad.addColorStop(0.2, 'rgba(13, 10, 22, 0.72)');
        stripGrad.addColorStop(0.8, 'rgba(13, 10, 22, 0.72)');
        stripGrad.addColorStop(1, 'rgba(13, 10, 22, 0)');
        mctx.fillStyle = stripGrad;
        mctx.fillRect(CANVAS_W / 2 - stripW / 2, cy - 11, stripW, 22);

        mctx.fillStyle = 'rgba(217, 155, 50, 0.48)';
        mctx.fillRect(CANVAS_W / 2 - 72, cy - 11, 144, 0.8);
        mctx.fillRect(CANVAS_W / 2 - 72, cy + 10.2, 144, 0.8);

        drawGoldText(
          engine.bannerText.toUpperCase(),
          CANVAS_W / 2,
          cy + 0.5,
          '700 12.5px "EmbercryptDisplay", Georgia, serif',
          12.5
        );
        mctx.restore();
      }

      if (hasBossTitle && activeBoss) {
        drawGoldText(
          (activeBoss.name ?? 'BOSS').toUpperCase(),
          CANVAS_W / 2,
          CANVAS_H - 24,
          '700 9.5px "EmbercryptDisplay", Georgia, serif',
          9.5
        );
      }

      if (hasBossIntro) {
        const prog = 1 - engine.bossIntro.timer / Math.max(0.01, engine.bossIntro.duration);
        const alpha = Math.min(1, Math.sin(Math.min(1, prog) * Math.PI) * 1.45);
        const px = CANVAS_W / 2 - 142;
        const py = CANVAS_H / 2 - 22;
        const pw = 284;
        const ph = 44;

        mctx.save();
        mctx.globalAlpha = alpha;
        mctx.fillStyle = 'rgba(11, 9, 19, 0.9)';
        mctx.fillRect(px, py, pw, ph);

        mctx.fillStyle = '#d99b32';
        mctx.fillRect(px, py, pw, 1);
        mctx.fillRect(px, py + ph - 1, pw, 1);

        mctx.fillStyle = '#ffd166';
        mctx.fillRect(px - 1.5, py - 1.5, 3, 3);
        mctx.fillRect(px + pw - 1.5, py - 1.5, 3, 3);
        mctx.fillRect(px - 1.5, py + ph - 1.5, 3, 3);
        mctx.fillRect(px + pw - 1.5, py + ph - 1.5, 3, 3);

        drawGoldText(
          engine.bossIntro.bossName.toUpperCase(),
          CANVAS_W / 2,
          CANVAS_H / 2 - 6,
          '700 14px "EmbercryptDisplay", Georgia, serif',
          14
        );

        mctx.font = '600 8.5px "Crimson Pro", Georgia, serif';
        mctx.shadowColor = '#090710';
        mctx.shadowBlur = 3;
        mctx.shadowOffsetY = 1;
        mctx.fillStyle = '#cfc4ad';
        mctx.fillText(engine.bossIntro.subtitle, CANVAS_W / 2, CANVAS_H / 2 + 10);
        mctx.restore();
      }

      mctx.restore();
    }

    this.monumentSprite.visible = needsMonument;
    this.monumentSprite.alpha = Math.max(0, 1 - engine.roomTransitionAlpha);
    this.monumentTex.source.update();
    this.monumentHadContent = needsMonument;
  }
}
