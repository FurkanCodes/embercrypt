import { MusicTrack, SoundEngine } from './audio';
import { BIOMES, PALETTE } from './palette';
import {
  allocId,
  CANVAS_H,
  CANVAS_W,
  createEnemy,
  generateRoom,
  PLAYER_SPAWN_X,
  PLAYER_SPAWN_Y,
} from './rooms';
import {
  DoorOption,
  Decal,
  Enemy,
  FlareRing,
  FloatingText,
  InputState,
  LightningArc,
  MuzzleFlash,
  Particle,
  Pickup,
  Player,
  Projectile,
  Prop,
  Rect,
  RoomState,
  RoomType,
  SaveRecords,
  ScreenMode,
  ShrineOption,
  UpgradeDef,
  WeaponId,
} from './types';
import { getUpgradeById, rollUpgradeChoices } from './upgrades';
import { WEAPONS } from './weapons';

const SAVE_STORAGE_KEY = 'embercrypt_records_v2';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function createInitialPlayer(weaponId: WeaponId, ascensionLevel: number): Player {
  const w = WEAPONS[weaponId];
  return {
    x: PLAYER_SPAWN_X,
    y: PLAYER_SPAWN_Y,
    vx: 0,
    vy: 0,
    radius: 5,
    aimAngle: -Math.PI / 2,
    facing: 1,
    hp: 8,
    maxHp: 8,
    dashCharges: 2,
    maxDashCharges: 2,
    dashTimer: 0,
    dashCooldownTimer: 0,
    dashDirX: 0,
    dashDirY: -1,
    invulnTimer: 0,
    fireTimer: 0,
    xp: 0,
    xpToNext: 20,
    level: 1,
    gold: 0,
    kills: 0,
    vampiricCounter: 0,
    score: 0,
    shotCount: 0,
    animTime: 0,
    moving: false,
    flashTimer: 0,
    weaponId,
    heat: 0,
    burnoutTimer: 0,
    heatCoolDelay: 0,
    inLightPool: false,
    inOverdrive: false,
    runTime: 0,
    ascensionLevel,
    rerolls: 1,
    recoilTimer: 0,
    stepDustTimer: 0,
    hurtVignetteTimer: 0,
    burnoutFlashTimer: 0,
    stats: {
      moveSpeed: 98,
      fireRate: w.fireRate,
      damage: w.damage,
      projectileSpeed: w.projectileSpeed,
      extraProjectiles: 0,
      pierce: w.pierce,
      bounces: 0,
      homingEveryN: 0,
      dashCooldown: 1.5,
      dashNova: false,
      vampiricThreshold: 0,
      magnetRadius: 58,
      chainTargets: 0,
      critChance: 0.08,
      knockback: w.knockback,
      heatPerShot: w.heatPerShot,
      heatGainMult: 1,
      heatCoolRate: 18,
      overdriveMin: 60,
      flareRadius: 1,
      flareFreeze: false,
      torchTurret: false,
      lightRadiusMult: 1,
      cursedDamageMult: 1,
      cursedStartHeat: 0,
      duskSpeedBonus: 0,
      emberSiphon: false,
      ashVeil: false,
      weaponSpread: w.spread,
      weaponProjectiles: w.projectiles,
      weaponRange: w.range,
    },
    relics: {},
    relicOrder: [],
    afterimages: [],
  };
}

export class GameEngine {
  public mode: ScreenMode = 'title';
  public selectedWeapon: WeaponId = 'wand';
  public selectedAscension = 0;
  public player: Player = createInitialPlayer('wand', 0);
  public room!: RoomState;
  public enemies: Enemy[] = [];
  public projectiles: Projectile[] = [];
  public particles: Particle[] = [];
  public ambientParticles: Particle[] = [];
  public muzzleFlashes: MuzzleFlash[] = [];
  public floatingTexts: FloatingText[] = [];
  public lightningArcs: LightningArc[] = [];
  public flareRings: FlareRing[] = [];
  public pickups: Pickup[] = [];
  public props: Prop[] = [];
  public decals: Decal[] = [];
  public draftChoices: UpgradeDef[] = [];
  public shrineOptions: ShrineOption[] = [];
  public draftIncludesCursed = false;
  public nearbyInteractable: Prop | null = null;
  public hoveredDoor: DoorOption | null = null;

  public time = 0;
  public camX = 0;
  public camY = 0;
  public hitStopTimer = 0;
  public shakeTimer = 0;
  public shakeIntensity = 0;
  public roomTransitionAlpha = 0;
  private transitioningDoor: DoorOption | null = null;
  public bannerText = '';
  public bannerTimer = 0;
  public roomVersion = 1;
  public endlessVictoryTriggered = false;

  public records: SaveRecords = {
    bestScore: 0,
    bestFloor: 1,
    winsByWeapon: { wand: 0, scattergun: 0, lance: 0 },
    fastestClearSec: null,
    unlockedAscension: 0,
  };

  public readonly input: InputState = {
    up: false,
    down: false,
    left: false,
    right: false,
    firing: false,
    dashPressed: false,
    flarePressed: false,
    interactPressed: false,
    mouseX: CANVAS_W / 2,
    mouseY: CANVAS_H / 2 - 40,
  };

  private onModeChange?: (mode: ScreenMode) => void;

  constructor(public readonly sound: SoundEngine, onModeChange?: (mode: ScreenMode) => void) {
    this.onModeChange = onModeChange;
    this.loadRecords();
    this.loadRoom(1, 0, 'combat', true);
  }

  private setMode(next: ScreenMode): void {
    if (this.mode === next) return;
    this.mode = next;
    this.syncMusicTrack();
    this.onModeChange?.(next);
  }

  private syncMusicTrack(): void {
    let track: MusicTrack = 'none';
    if (this.mode === 'title') {
      track = 'title';
    } else if (this.mode === 'playing' || this.mode === 'draft' || this.mode === 'merchant' || this.mode === 'shrine') {
      if (this.room.isBossRoom) track = 'boss';
      else if (this.room.roomType === 'merchant' || this.room.roomType === 'shrine') track = 'merchant';
      else track = this.room.biome;
    }
    this.sound.setMusicTrack(track);
  }

  private loadRecords(): void {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SaveRecords>;
        this.records = {
          bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
          bestFloor: typeof parsed.bestFloor === 'number' ? parsed.bestFloor : 1,
          winsByWeapon: {
            wand: parsed.winsByWeapon?.wand ?? 0,
            scattergun: parsed.winsByWeapon?.scattergun ?? 0,
            lance: parsed.winsByWeapon?.lance ?? 0,
          },
          fastestClearSec:
            typeof parsed.fastestClearSec === 'number' ? parsed.fastestClearSec : null,
          unlockedAscension:
            typeof parsed.unlockedAscension === 'number' ? parsed.unlockedAscension : 0,
        };
      }
    } catch {
      // Ignore storage errors
    }
  }

  private saveRecords(wonRun = false): void {
    const prev = this.records;
    const winsByWeapon = { ...prev.winsByWeapon };
    let fastest = prev.fastestClearSec;
    let unlockedAsc = prev.unlockedAscension;

    if (wonRun) {
      winsByWeapon[this.player.weaponId] = (winsByWeapon[this.player.weaponId] ?? 0) + 1;
      const runSec = Math.round(this.player.runTime);
      if (fastest === null || runSec < fastest) {
        fastest = runSec;
      }
      unlockedAsc = Math.min(3, Math.max(unlockedAsc, this.player.ascensionLevel + 1));
    }

    this.records = {
      bestScore: Math.max(prev.bestScore, this.player.score),
      bestFloor: Math.max(prev.bestFloor, this.room.floor),
      winsByWeapon,
      fastestClearSec: fastest,
      unlockedAscension: unlockedAsc,
    };

    try {
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.records));
    } catch {
      // Ignore storage errors
    }
  }

  public setSelectedWeapon(weaponId: WeaponId): void {
    this.selectedWeapon = weaponId;
    if (this.mode === 'title') {
      this.player.weaponId = weaponId;
      this.onModeChange?.('title');
    }
  }

  public setAscensionLevel(level: number): void {
    this.selectedAscension = clamp(level, 0, this.records.unlockedAscension);
    if (this.mode === 'title') {
      this.onModeChange?.('title');
    }
  }

  public startNewRun(): void {
    this.sound.unlock();
    this.player = createInitialPlayer(this.selectedWeapon, this.selectedAscension);
    this.draftChoices = [];
    this.shrineOptions = [];
    this.transitioningDoor = null;
    this.roomTransitionAlpha = 0;
    this.endlessVictoryTriggered = false;
    this.loadRoom(1, 0, 'combat', false);
    this.showBanner(`FLOOR 1 · ${this.room.biomeName.toUpperCase()}`, 2.0);
    this.setMode('playing');
  }

  public continueEndless(): void {
    if (this.mode !== 'victory') return;
    this.sound.unlock();
    this.endlessVictoryTriggered = true;
    this.loadRoom(4, 0, 'combat', false);
    this.showBanner('ENDLESS DESCENT · FLOOR 4', 2.2);
    this.setMode('playing');
  }

  public returnToTitle(): void {
    this.loadRoom(1, 0, 'combat', true);
    this.setMode('title');
  }

  public togglePause(): void {
    if (this.mode === 'playing') {
      this.setMode('paused');
    } else if (this.mode === 'paused' || this.mode === 'merchant' || this.mode === 'shrine') {
      this.setMode('playing');
    }
  }

  public pauseIfPlaying(): void {
    if (this.mode === 'playing') {
      this.setMode('paused');
    }
  }

  public pickUpgrade(index: number): void {
    if (this.mode !== 'draft') return;
    const choice = this.draftChoices[index];
    if (!choice) return;
    this.sound.unlock();
    this.grantRelic(choice);
    this.draftChoices = [];
    this.sound.pickupHeart();
    this.spawnFloatingText(this.player.x, this.player.y - 14, choice.name.toUpperCase(), PALETTE.EMBER_BRIGHT);
    this.setMode('playing');
  }

  public rerollDraft(): void {
    if (this.mode !== 'draft') return;
    if (this.player.rerolls > 0) {
      this.player.rerolls -= 1;
    } else if (this.player.gold >= 15) {
      this.player.gold -= 15;
    } else {
      return;
    }
    this.sound.buyItem();
    this.draftChoices = rollUpgradeChoices(this.player, 3, this.draftIncludesCursed);
    this.onModeChange?.('draft');
  }

  private grantRelic(choice: UpgradeDef): void {
    choice.apply(this.player);
    this.player.relics[choice.id] = (this.player.relics[choice.id] ?? 0) + 1;
    if (!this.player.relicOrder.includes(choice.id)) {
      this.player.relicOrder.push(choice.id);
    }
  }

  public buyMerchantItem(index: number): void {
    if (this.mode !== 'merchant') return;
    const item = this.room.merchantItems[index];
    if (!item || item.sold || this.player.gold < item.cost) return;

    this.player.gold -= item.cost;
    item.sold = true;
    this.sound.buyItem();

    if (item.kind === 'heal') {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 4);
      this.spawnFloatingText(this.player.x, this.player.y - 14, '+4 HP', PALETTE.SLIME);
    } else if (item.kind === 'max_hp') {
      this.player.maxHp += 2;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2);
      this.player.rerolls += 1;
      this.spawnFloatingText(this.player.x, this.player.y - 14, '+2 MAX HP', PALETTE.GOLD);
    } else if (item.kind === 'relic' && item.upgradeId) {
      const def = getUpgradeById(item.upgradeId);
      if (def) {
        this.grantRelic(def);
        this.spawnFloatingText(this.player.x, this.player.y - 14, def.name.toUpperCase(), PALETTE.EMBER_BRIGHT);
      }
    }

    this.onModeChange?.('merchant');
  }

  public chooseShrineOption(index: number): void {
    if (this.mode !== 'shrine' || this.room.shrineUsed) return;
    const opt = this.shrineOptions[index];
    if (!opt || !opt.affordable) return;

    opt.apply(this.player);
    this.room.shrineUsed = true;
    const shrineProp = this.props.find((p) => p.kind === 'shrine');
    if (shrineProp) shrineProp.used = true;
    this.sound.levelUp();
    this.spawnBurst(this.player.x, this.player.y, 16, PALETTE.CYAN, 85);
    this.setMode('playing');
  }

  private openShrineModal(): void {
    if (this.room.shrineUsed) return;
    const p = this.player;
    this.shrineOptions = [
      {
        id: 'blood_boon',
        name: 'Ember Tithe',
        costLabel: 'Costs 2 HP',
        desc: 'Receive a random Relic and +1 Reroll.',
        icon: 'cursed_flame',
        affordable: p.hp > 2,
        apply: (pl) => {
          pl.hp = Math.max(1, pl.hp - 2);
          pl.rerolls += 1;
          const picks = rollUpgradeChoices(pl, 1, true);
          if (picks[0]) {
            this.grantRelic(picks[0]);
            this.spawnFloatingText(pl.x, pl.y - 14, picks[0].name.toUpperCase(), PALETTE.EMBER_BRIGHT);
          }
        },
      },
      {
        id: 'gold_blessing',
        name: 'Gilded Candle',
        costLabel: 'Costs 12 Gold',
        desc: 'Gain +2 Max HP & full Heal.',
        icon: 'vital_vessel',
        affordable: p.gold >= 12,
        apply: (pl) => {
          pl.gold -= 12;
          pl.maxHp += 2;
          pl.hp = pl.maxHp;
          this.spawnFloatingText(pl.x, pl.y - 14, 'RESTORED!', PALETTE.SLIME);
        },
      },
      {
        id: 'free_spark',
        name: 'Kindled Grace',
        costLabel: 'Free Blessing',
        desc: 'Heal 2 HP and gain +15 Gold.',
        icon: 'ember_siphon',
        affordable: true,
        apply: (pl) => {
          pl.hp = Math.min(pl.maxHp, pl.hp + 2);
          pl.gold += 15;
          this.spawnFloatingText(pl.x, pl.y - 14, '+2 HP · +15G', PALETTE.GOLD);
        },
      },
    ];
    this.setMode('shrine');
  }

  private showBanner(text: string, duration = 1.8): void {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  private loadRoom(
    floor: number,
    roomIndex: number,
    roomType: RoomType,
    isTitlePreview: boolean
  ): void {
    const generated = generateRoom(
      floor,
      roomIndex,
      roomType,
      this.player,
      this.player.ascensionLevel
    );
    this.room = generated.room;
    this.props = generated.props;
    this.enemies = isTitlePreview ? [] : generated.enemies;
    if (isTitlePreview) {
      this.room.gateLocked = true;
      this.room.cleared = false;
    }
    this.projectiles = [];
    this.particles = [];
    this.ambientParticles = [];
    this.muzzleFlashes = [];
    this.floatingTexts = [];
    this.lightningArcs = [];
    this.flareRings = [];
    this.pickups = [];
    this.decals = [];
    this.nearbyInteractable = null;
    this.hoveredDoor = null;
    this.camX = 0;
    this.camY = 0;

    for (let i = 0; i < 16; i++) {
      this.spawnAmbientMote(true);
    }

    this.player.x = PLAYER_SPAWN_X;
    this.player.y = PLAYER_SPAWN_Y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.dashTimer = 0;
    this.player.burnoutTimer = 0;
    this.player.heat = this.player.stats.cursedStartHeat;
    this.player.afterimages = [];
    this.roomVersion++;

    if (!isTitlePreview) {
      this.syncMusicTrack();
      if (this.room.isBossRoom) {
        this.sound.bossRoar();
        this.showBanner(this.room.bossName.toUpperCase(), 2.3);
        this.addShake(0.28, 3);
      } else if (this.room.roomType === 'merchant') {
        this.showBanner('EMBER MERCHANT · PRESS E TO TRADE', 2.4);
      } else if (this.room.roomType === 'shrine') {
        this.showBanner('ANCIENT SHRINE · PRESS E TO COMMUNE', 2.4);
      } else if (this.room.roomType === 'cursed') {
        this.showBanner('CURSED VAULT · HIGH RISK', 2.0);
      }
    }
  }

  public update(rawDt: number): void {
    const dt = Math.max(0, Math.min(rawDt, 0.05));
    this.time += dt;

    if (this.mode === 'title') {
      this.camX += (0 - this.camX) * Math.min(1, dt * 6);
      this.camY += (0 - this.camY) * Math.min(1, dt * 6);
      this.updateTitleAmbient(dt);
      this.updateAmbientMotes(dt);
      return;
    }

    if (this.mode !== 'playing') {
      this.camX += (0 - this.camX) * Math.min(1, dt * 6);
      this.camY += (0 - this.camY) * Math.min(1, dt * 6);
      return;
    }

    this.player.runTime += dt;

    // Subtle bounded mouse look-ahead camera sway (±6px max, zero wall clipping)
    const aimOffsetX = clamp(((this.input.mouseX - CANVAS_W / 2) / (CANVAS_W / 2)) * 6, -6, 6);
    const aimOffsetY = clamp(((this.input.mouseY - CANVAS_H / 2) / (CANVAS_H / 2)) * 4.5, -4.5, 4.5);
    const lerpT = Math.min(1, dt * 8);
    this.camX += (aimOffsetX - this.camX) * lerpT;
    this.camY += (aimOffsetY - this.camY) * lerpT;

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      this.updateParticles(dt * 0.35);
      this.updateMuzzleFlashes(dt);
      this.updateFlareRings(dt);
      return;
    }

    if (this.transitioningDoor) {
      this.roomTransitionAlpha += dt * 4.5;
      if (this.roomTransitionAlpha >= 1) {
        this.advanceToDoor(this.transitioningDoor);
      }
      return;
    } else if (this.roomTransitionAlpha > 0) {
      this.roomTransitionAlpha = Math.max(0, this.roomTransitionAlpha - dt * 4.5);
    }

    this.updatePlayer(dt);
    this.updateTorches(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updatePickups(dt);
    this.updateParticles(dt);
    this.updateAmbientMotes(dt);
    this.updateMuzzleFlashes(dt);
    this.updateFloatingTexts(dt);
    this.updateLightningArcs(dt);
    this.updateFlareRings(dt);
    this.checkRoomClearAndDoors();
  }

  private updateTitleAmbient(dt: number): void {
    this.player.animTime += dt;
    if (Math.random() < dt * 14) {
      this.particles.push({
        x: CANVAS_W / 2 + (Math.random() - 0.5) * 8,
        y: 140,
        vx: (Math.random() - 0.5) * 16,
        vy: -18 - Math.random() * 20,
        size: 1.5,
        color: Math.random() < 0.5 ? PALETTE.EMBER : PALETTE.EMBER_BRIGHT,
        life: 0.65,
        maxLife: 0.65,
        kind: 'spark',
      });
    }
    if (Math.random() < dt * 10) {
      const torches = this.props.filter((p) => p.kind === 'torch' && p.lit);
      if (torches.length > 0) {
        const t = torches[Math.floor(Math.random() * torches.length)];
        this.particles.push({
          x: t.x + (Math.random() - 0.5) * 4,
          y: t.y - 3,
          vx: (Math.random() - 0.5) * 14,
          vy: -16 - Math.random() * 18,
          size: 1.5,
          color: Math.random() < 0.5 ? PALETTE.EMBER : PALETTE.EMBER_BRIGHT,
          life: 0.65,
          maxLife: 0.65,
          kind: 'spark',
        });
      }
    }
    this.updateParticles(dt);
  }

  private advanceToDoor(door: DoorOption): void {
    this.transitioningDoor = null;
    let nextFloor = this.room.floor;
    let nextIndex = this.room.roomIndex + 1;
    let nextType = door.roomType;

    if (door.isFloorAdvance || nextIndex >= 4) {
      nextFloor += 1;
      nextIndex = 0;
      nextType = 'combat';
    }

    this.loadRoom(nextFloor, nextIndex, nextType, false);
    this.saveRecords(false);
    if (!this.room.isBossRoom && nextType === 'combat') {
      this.showBanner(
        `FLOOR ${nextFloor} · ${this.room.biomeName.toUpperCase()} (${nextIndex + 1}/4)`,
        1.6
      );
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    p.animTime += dt;
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.flashTimer > 0) p.flashTimer = Math.max(0, p.flashTimer - dt);
    if (p.fireTimer > 0) p.fireTimer = Math.max(0, p.fireTimer - dt);
    if (p.recoilTimer > 0) p.recoilTimer = Math.max(0, p.recoilTimer - dt);
    if (p.hurtVignetteTimer > 0) p.hurtVignetteTimer = Math.max(0, p.hurtVignetteTimer - dt);
    if (p.burnoutFlashTimer > 0) p.burnoutFlashTimer = Math.max(0, p.burnoutFlashTimer - dt);

    // Check if inside any lit torch pool
    const lightPoolR = 52 * p.stats.lightRadiusMult;
    p.inLightPool = this.props.some(
      (pr) => pr.kind === 'torch' && pr.lit && Math.hypot(pr.x - p.x, pr.y - p.y) <= lightPoolR
    );

    // Check nearby interactive Merchant or Shrine
    this.nearbyInteractable = null;
    for (const prop of this.props) {
      if ((prop.kind === 'merchant' || (prop.kind === 'shrine' && !prop.used)) && Math.hypot(prop.x - p.x, prop.y - p.y) < 34) {
        this.nearbyInteractable = prop;
        break;
      }
    }

    // Handle interact vs Flare Nova
    if (this.input.interactPressed) {
      this.input.interactPressed = false;
      if (this.nearbyInteractable) {
        if (this.nearbyInteractable.kind === 'merchant') {
          this.setMode('merchant');
          return;
        }
        if (this.nearbyInteractable.kind === 'shrine') {
          this.openShrineModal();
          return;
        }
      } else {
        this.tryTriggerFlareNova();
      }
    }

    if (this.input.flarePressed) {
      this.input.flarePressed = false;
      this.tryTriggerFlareNova();
    }

    // Heat & Burnout simulation
    if (p.burnoutTimer > 0) {
      p.burnoutTimer = Math.max(0, p.burnoutTimer - dt);
      p.heat = Math.max(0, p.heat - 55 * dt);
      p.inOverdrive = false;
    } else {
      if (p.heatCoolDelay > 0) {
        p.heatCoolDelay = Math.max(0, p.heatCoolDelay - dt);
      } else if (p.heat > 0) {
        p.heat = Math.max(0, p.heat - p.stats.heatCoolRate * dt);
      }
      p.inOverdrive = p.heat >= p.stats.overdriveMin;
    }

    // Regenerate dash charges
    if (p.dashCharges < p.maxDashCharges) {
      p.dashCooldownTimer += dt;
      if (p.dashCooldownTimer >= p.stats.dashCooldown) {
        p.dashCooldownTimer = 0;
        p.dashCharges += 1;
      }
    }

    // Aim angle
    p.aimAngle = Math.atan2(this.input.mouseY - p.y, this.input.mouseX - p.x);
    if (Math.cos(p.aimAngle) < -0.1) p.facing = -1;
    else if (Math.cos(p.aimAngle) > 0.1) p.facing = 1;

    // Input direction
    let ix = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    let iy = (this.input.down ? 1 : 0) - (this.input.up ? 1 : 0);
    const len = Math.hypot(ix, iy);
    if (len > 0) {
      ix /= len;
      iy /= len;
    }

    // Trigger dash
    if (this.input.dashPressed) {
      this.input.dashPressed = false;
      if (p.dashCharges > 0 && p.dashTimer <= 0) {
        p.dashCharges -= 1;
        p.dashTimer = 0.15;
        p.invulnTimer = Math.max(p.invulnTimer, 0.19);
        p.heat = Math.max(0, p.heat - 10);
        if (len > 0) {
          p.dashDirX = ix;
          p.dashDirY = iy;
        } else {
          p.dashDirX = Math.cos(p.aimAngle);
          p.dashDirY = Math.sin(p.aimAngle);
        }
        this.sound.dash();
        this.spawnBurst(p.x, p.y, 10, PALETTE.CYAN, 65);
        this.kindleNearbyTorches(p.x, p.y, p.stats.ashVeil ? 54 : 26);
        if (p.stats.dashNova) {
          this.triggerDashNova();
        }
      }
    }

    const duskSpeedBoost = !p.inLightPool ? 1 + p.stats.duskSpeedBonus : 1;
    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      const dashSpeed = 315;
      p.vx = p.dashDirX * dashSpeed;
      p.vy = p.dashDirY * dashSpeed;
      p.moving = true;
      p.afterimages.push({ x: p.x, y: p.y, alpha: 0.75, facing: p.facing });
      this.kindleNearbyTorches(p.x, p.y, p.stats.ashVeil ? 52 : 24);
    } else {
      p.vx = ix * p.stats.moveSpeed * duskSpeedBoost;
      p.vy = iy * p.stats.moveSpeed * duskSpeedBoost;
      p.moving = len > 0;
    }

    if (p.moving) {
      p.stepDustTimer -= dt;
      if (p.stepDustTimer <= 0) {
        p.stepDustTimer = p.dashTimer > 0 ? 0.04 : 0.16;
        this.particles.push({
          x: p.x + (Math.random() - 0.5) * 4,
          y: p.y + 5,
          vx: -p.vx * 0.12 + (Math.random() - 0.5) * 12,
          vy: -6 - Math.random() * 8,
          size: p.dashTimer > 0 ? 2 : 1.5,
          color: p.dashTimer > 0 ? PALETTE.CYAN : '#5c5378',
          life: 0.25,
          maxLife: 0.25,
          kind: 'dust',
        });
      }
    }

    for (let i = p.afterimages.length - 1; i >= 0; i--) {
      p.afterimages[i].alpha -= dt * 5.2;
      if (p.afterimages[i].alpha <= 0) {
        p.afterimages.splice(i, 1);
      }
    }

    this.moveCircleWithCollisions(p, p.vx * dt, p.vy * dt, !this.room.gateLocked);

    if (p.dashTimer > 0) {
      for (let i = this.props.length - 1; i >= 0; i--) {
        const prop = this.props[i];
        if (!prop.destructible) continue;
        if (Math.hypot(prop.x - p.x, prop.y - p.y) < prop.radius + p.radius + 4) {
          this.destroyProp(i);
        }
      }
    }

    // Firing
    if (this.input.firing && p.fireTimer <= 0) {
      this.firePlayerVolley();
      const cadenceMult = p.burnoutTimer > 0 ? 0.5 : 1;
      p.fireTimer = 1 / (p.stats.fireRate * cadenceMult);
    }
  }

  private tryTriggerFlareNova(): void {
    const p = this.player;
    if (p.burnoutTimer > 0 || p.heat < 25) {
      if (p.heat < 25 && p.burnoutTimer <= 0 && !this.room.cleared) {
        this.spawnFloatingText(p.x, p.y - 12, 'NEED 25% HEAT', PALETTE.BONE_SHADE);
      }
      return;
    }

    const heatRatio = clamp(p.heat / 100, 0.25, 1);
    const radius = (52 + heatRatio * 42) * p.stats.flareRadius;
    const dmg = Math.round(p.stats.damage * (1.5 + heatRatio * 1.4) * p.stats.cursedDamageMult);

    p.heat = 0;
    p.inOverdrive = false;
    this.sound.flareNova();
    this.hitStopTimer = 0.04;
    this.addShake(0.22, 3.2);

    this.flareRings.push({
      x: p.x,
      y: p.y,
      maxRadius: radius,
      life: 0.28,
      maxLife: 0.28,
      color: p.stats.flareFreeze ? PALETTE.CYAN : PALETTE.EMBER_BRIGHT,
    });
    this.spawnBurst(p.x, p.y, 24, p.stats.flareFreeze ? PALETTE.CYAN : PALETTE.EMBER_BRIGHT, 140);
    for (let s = 0; s < 10; s++) {
      const ang = Math.random() * Math.PI * 2;
      this.particles.push({
        x: p.x + Math.cos(ang) * 8,
        y: p.y + Math.sin(ang) * 8,
        vx: Math.cos(ang) * 35,
        vy: Math.sin(ang) * 35 - 12,
        size: 3,
        color: '#6e648a',
        life: 0.42,
        maxLife: 0.42,
        kind: 'smoke',
      });
    }
    this.decals.push({ x: p.x, y: p.y, radius: 18, color: PALETTE.EMBER_DARK, alpha: 0.35 });

    // Kindle all torches in blast radius
    this.kindleNearbyTorches(p.x, p.y, radius + 14);

    // Clear enemy projectiles inside inner 68% radius
    const clearR = radius * 0.68;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      if (proj.owner === 'enemy' && Math.hypot(proj.x - p.x, proj.y - p.y) <= clearR) {
        this.spawnBurst(proj.x, proj.y, 3, PALETTE.EMBER_BRIGHT, 45);
        this.projectiles.splice(i, 1);
      }
    }

    // Damage & optionally chill enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      if (enemy.state === 'spawning') continue;
      if (Math.hypot(enemy.x - p.x, enemy.y - p.y) <= radius + enemy.radius) {
        if (p.stats.flareFreeze) {
          enemy.slowTimer = 3.0;
        }
        const ang = Math.atan2(enemy.y - p.y, enemy.x - p.x);
        this.damageEnemy(enemy, dmg, Math.cos(ang) * 190, Math.sin(ang) * 190, true);
      }
    }
  }

  private kindleNearbyTorches(x: number, y: number, radius: number): void {
    for (const prop of this.props) {
      if (prop.kind !== 'torch' || prop.lit) continue;
      if (Math.hypot(prop.x - x, prop.y - y) <= radius) {
        prop.lit = true;
        this.sound.torchKindle();
        this.spawnBurst(prop.x, prop.y - 2, 8, PALETTE.EMBER_BRIGHT, 55);
      }
    }
  }

  private updateTorches(dt: number): void {
    const p = this.player;
    for (const prop of this.props) {
      if (prop.kind !== 'torch' || !prop.lit) continue;

      if (Math.random() < dt * 4) {
        this.particles.push({
          x: prop.x + (Math.random() - 0.5) * 4,
          y: prop.y - 3,
          vx: (Math.random() - 0.5) * 10,
          vy: -14 - Math.random() * 14,
          size: 1.5,
          color: Math.random() < 0.5 ? PALETTE.EMBER : PALETTE.EMBER_BRIGHT,
          life: 0.45,
          maxLife: 0.45,
        });
      }

      if (p.stats.torchTurret && !this.room.cleared) {
        prop.turretTimer = (prop.turretTimer ?? 1.2) - dt;
        if (prop.turretTimer <= 0) {
          prop.turretTimer = 1.55;
          const target = this.findNearestEnemy(prop.x, prop.y, 145, new Set());
          if (target) {
            const ang = Math.atan2(target.y - prop.y, target.x - prop.x);
            this.projectiles.push({
              id: allocId(),
              owner: 'player',
              x: prop.x,
              y: prop.y - 2,
              vx: Math.cos(ang) * 210,
              vy: Math.sin(ang) * 210,
              radius: 2.5,
              damage: Math.max(4, Math.round(p.stats.damage * 0.55)),
              knockback: 45,
              color: PALETTE.EMBER_BRIGHT,
              coreColor: PALETTE.WHITE,
              pierceLeft: 0,
              bouncesLeft: 0,
              homing: false,
              life: 0.85,
              isCrit: false,
              hitIds: new Set<number>(),
              trail: [],
            });
          }
        }
      }
    }
  }

  private triggerDashNova(): void {
    const p = this.player;
    const novaRadius = 48;
    const dmg = Math.round(p.stats.damage * 1.15 * p.stats.cursedDamageMult);
    this.spawnBurst(p.x, p.y, 18, PALETTE.EMBER, 110);
    this.decals.push({ x: p.x, y: p.y, radius: 14, color: PALETTE.EMBER_DARK, alpha: 0.35 });
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];
      if (enemy.state === 'spawning') continue;
      const dist = Math.hypot(enemy.x - p.x, enemy.y - p.y);
      if (dist <= novaRadius + enemy.radius) {
        const ang = Math.atan2(enemy.y - p.y, enemy.x - p.x);
        this.damageEnemy(enemy, dmg, Math.cos(ang) * 150, Math.sin(ang) * 150, false);
      }
    }
  }

  private firePlayerVolley(): void {
    const p = this.player;
    const w = WEAPONS[p.weaponId];
    p.shotCount += 1;

    // Build Heat
    if (p.burnoutTimer <= 0) {
      p.heat += p.stats.heatPerShot * p.stats.heatGainMult;
      p.heatCoolDelay = 0.3;
      if (p.heat >= 100) {
        p.heat = 100;
        p.burnoutTimer = 2.0;
        p.burnoutFlashTimer = 0.35;
        p.inOverdrive = false;
        this.sound.burnout();
        this.addShake(0.18, 2.5);
        this.spawnBurst(p.x, p.y, 14, PALETTE.CRIMSON, 85);
        for (let s = 0; s < 6; s++) {
          this.particles.push({
            x: p.x + (Math.random() - 0.5) * 6,
            y: p.y,
            vx: (Math.random() - 0.5) * 24,
            vy: -18 - Math.random() * 14,
            size: 2.5,
            color: '#6b5e7a',
            life: 0.45,
            maxLife: 0.45,
            kind: 'smoke',
          });
        }
        this.spawnFloatingText(p.x, p.y - 14, 'BURNOUT!', PALETTE.CRIMSON);
      }
    }
    p.recoilTimer = 0.12;

    const total = p.stats.weaponProjectiles + p.stats.extraProjectiles;
    const spreadStep = p.stats.weaponSpread;
    const isHomingShot = p.stats.homingEveryN > 0 && p.shotCount % p.stats.homingEveryN === 0;

    const overdriveMult = p.inOverdrive ? 1.35 : 1;
    const lightDmgMult = p.inLightPool ? 1.25 : 1;
    const effectiveCrit = Math.min(0.95, p.stats.critChance + (p.inLightPool ? 0.25 : 0));

    let anyCrit = false;
    for (let i = 0; i < total; i++) {
      const offsetIndex = i - (total - 1) / 2;
      const angle = p.aimAngle + offsetIndex * spreadStep;
      const isCrit = Math.random() < effectiveCrit;
      if (isCrit) anyCrit = true;

      const baseDmg = p.stats.damage * overdriveMult * lightDmgMult * p.stats.cursedDamageMult;
      const dmg = Math.max(1, Math.round(isCrit ? baseDmg * 2 : baseDmg));
      const speed = p.stats.projectileSpeed * (isHomingShot ? 0.9 : 1);
      const muzzleDist = 9;
      this.projectiles.push({
        id: allocId(),
        owner: 'player',
        x: p.x + Math.cos(angle) * muzzleDist,
        y: p.y + Math.sin(angle) * muzzleDist,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: isCrit ? 4 : p.weaponId === 'lance' ? 3.5 : 3,
        damage: dmg,
        knockback: p.stats.knockback,
        color: isHomingShot
          ? PALETTE.CYAN
          : p.inOverdrive
            ? PALETTE.EMBER_BRIGHT
            : isCrit
              ? PALETTE.EMBER_BRIGHT
              : w.color,
        coreColor: PALETTE.WHITE,
        pierceLeft: p.stats.pierce,
        bouncesLeft: p.stats.bounces,
        homing: isHomingShot && i === Math.floor(total / 2),
        life: p.stats.weaponRange,
        isCrit,
        hitIds: new Set<number>(),
        trail: [],
      });
    }

    if (anyCrit) {
      this.sound.critShoot();
    } else {
      this.sound.shoot();
    }

    const mx = p.x + Math.cos(p.aimAngle) * 11;
    const my = p.y + Math.sin(p.aimAngle) * 11;
    const flashColor = isHomingShot ? PALETTE.CYAN : PALETTE.EMBER_BRIGHT;
    this.muzzleFlashes.push({
      x: mx,
      y: my,
      radius: p.weaponId === 'scattergun' ? 9 : 6,
      color: flashColor,
      life: 0.08,
      maxLife: 0.08,
    });
    this.spawnBurst(mx, my, 3, flashColor, 45);
  }

  private updateEnemies(dt: number): void {
    const p = this.player;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.animTime += dt;
      if (e.flashTimer > 0) e.flashTimer = Math.max(0, e.flashTimer - dt);
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);

      if (e.state === 'spawning') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.state = 'chase';
          e.stateTimer = e.kind === 'skeleton' || e.kind === 'imp' ? 1.0 + Math.random() * 0.6 : 1.4;
        }
        continue;
      }

      const slowMult = e.slowTimer > 0 ? 0.5 : 1;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const dist = Math.max(0.001, Math.hypot(dx, dy));
      const nx = dx / dist;
      const ny = dy / dist;
      if (nx < -0.05) e.facing = -1;
      else if (nx > 0.05) e.facing = 1;

      e.vx *= Math.pow(0.002, dt);
      e.vy *= Math.pow(0.002, dt);

      if (e.kind === 'slime' || e.kind === 'mini_slime') {
        const hopBoost = Math.sin(e.animTime * 7) > 0.2 ? 1.25 : 0.72;
        this.moveCircleWithCollisions(
          e,
          (nx * e.speed * hopBoost * slowMult + e.vx) * dt,
          (ny * e.speed * hopBoost * slowMult + e.vy) * dt,
          false
        );
      } else if (e.kind === 'imp') {
        // Ranged strafing flyer with telegraphed fireball
        if (e.state === 'chase') {
          e.stateTimer -= dt;
          const strafe = Math.sin(e.animTime * 4.5 + e.id) * 34;
          const approach = dist > 110 ? 0.85 : dist < 68 ? -0.6 : 0.2;
          const moveX = (nx * e.speed * approach * slowMult - ny * strafe * slowMult + e.vx) * dt;
          const moveY = (ny * e.speed * approach * slowMult + nx * strafe * slowMult + e.vy) * dt;
          this.moveCircleWithCollisions(e, moveX, moveY, false);
          if (e.stateTimer <= 0) {
            e.state = 'windup';
            e.stateTimer = 0.34;
            e.telegraphX = p.x;
            e.telegraphY = p.y;
          }
        } else if (e.state === 'windup') {
          e.stateTimer -= dt;
          this.moveCircleWithCollisions(e, e.vx * dt, e.vy * dt, false);
          if (e.stateTimer <= 0) {
            const ang = Math.atan2(p.y - e.y, p.x - e.x);
            this.spawnEnemyProjectile(e.x, e.y, ang, 148, 1, PALETTE.EMBER);
            e.state = 'chase';
            e.stateTimer = 1.35 + Math.random() * 0.5;
          }
        }
      } else if (e.kind === 'shade') {
        // Torch-snuffer wisp: moves faster in dusk, hunts nearest lit torch first
        const litTorches = this.props.filter((pr) => pr.kind === 'torch' && pr.lit);
        let targetX = p.x;
        let targetY = p.y;
        let huntingTorch: Prop | null = null;
        if (litTorches.length > 0) {
          let bestD = Infinity;
          for (const t of litTorches) {
            const d = Math.hypot(t.x - e.x, t.y - e.y);
            if (d < bestD) {
              bestD = d;
              huntingTorch = t;
            }
          }
          if (huntingTorch) {
            targetX = huntingTorch.x;
            targetY = huntingTorch.y;
          }
        }
        const tdx = targetX - e.x;
        const tdy = targetY - e.y;
        const td = Math.max(0.001, Math.hypot(tdx, tdy));
        const inLight = this.props.some(
          (pr) => pr.kind === 'torch' && pr.lit && Math.hypot(pr.x - e.x, pr.y - e.y) < 44
        );
        const shadeMult = (inLight ? 0.9 : 1.35) * slowMult;
        this.moveCircleWithCollisions(
          e,
          ((tdx / td) * e.speed * shadeMult + e.vx) * dt,
          ((tdy / td) * e.speed * shadeMult + e.vy) * dt,
          false
        );
        if (huntingTorch && td < 14) {
          huntingTorch.lit = false;
          this.sound.torchSnuff();
          this.spawnBurst(huntingTorch.x, huntingTorch.y, 10, PALETTE.VIOLET, 60);
        }
      } else if (e.kind === 'skeleton') {
        if (e.state === 'chase') {
          e.stateTimer -= dt;
          let moveFactor = 0;
          if (dist > 135) moveFactor = 1;
          else if (dist < 82) moveFactor = -0.8;
          this.moveCircleWithCollisions(
            e,
            (nx * e.speed * moveFactor * slowMult + e.vx) * dt,
            (ny * e.speed * moveFactor * slowMult + e.vy) * dt,
            false
          );
          if (e.stateTimer <= 0) {
            e.state = 'windup';
            e.stateTimer = e.telegraphDuration;
            e.telegraphX = p.x;
            e.telegraphY = p.y;
          }
        } else if (e.state === 'windup') {
          e.stateTimer -= dt;
          this.moveCircleWithCollisions(e, e.vx * dt, e.vy * dt, false);
          if (e.stateTimer <= 0) {
            const ang = Math.atan2(p.y - e.y, p.x - e.x);
            this.spawnEnemyProjectile(e.x, e.y, ang, 138, 1, PALETTE.CRIMSON);
            e.state = 'chase';
            e.stateTimer = 1.6 + Math.random() * 0.6;
          }
        }
      } else if (e.kind === 'brute') {
        if (e.state === 'chase') {
          e.stateTimer -= dt;
          this.moveCircleWithCollisions(
            e,
            (nx * e.speed * slowMult + e.vx) * dt,
            (ny * e.speed * slowMult + e.vy) * dt,
            false
          );
          if (e.stateTimer <= 0 && dist < 170) {
            e.state = 'windup';
            e.stateTimer = e.telegraphDuration;
            e.chargeDirX = nx;
            e.chargeDirY = ny;
            e.telegraphX = e.x + nx * 95;
            e.telegraphY = e.y + ny * 95;
          }
        } else if (e.state === 'windup') {
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) {
            e.state = 'attack';
            e.stateTimer = 0.34;
          }
        } else if (e.state === 'attack') {
          e.stateTimer -= dt;
          const chargeSpeed = 195 * slowMult;
          this.moveCircleWithCollisions(
            e,
            e.chargeDirX * chargeSpeed * dt,
            e.chargeDirY * chargeSpeed * dt,
            false
          );
          if (e.stateTimer <= 0) {
            e.state = 'recover';
            e.stateTimer = 0.55;
          }
        } else if (e.state === 'recover') {
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) {
            e.state = 'chase';
            e.stateTimer = 1.6;
          }
        }
      } else if (e.kind === 'boss') {
        this.updateBoss(e, dt, nx, ny, slowMult);
      }

      // Soft separation
      for (let j = i - 1; j >= 0; j--) {
        const other = this.enemies[j];
        if (other.state === 'spawning') continue;
        const sdx = e.x - other.x;
        const sdy = e.y - other.y;
        const minSep = e.radius + other.radius;
        const sdist = Math.hypot(sdx, sdy);
        if (sdist > 0.01 && sdist < minSep) {
          const push = (minSep - sdist) * 0.5;
          const sx = (sdx / sdist) * push;
          const sy = (sdy / sdist) * push;
          this.moveCircleWithCollisions(e, sx, sy, false);
          this.moveCircleWithCollisions(other, -sx, -sy, false);
        }
      }

      if (p.invulnTimer <= 0 && Math.hypot(p.x - e.x, p.y - e.y) < p.radius + e.radius - 1) {
        this.damagePlayer(e.damage, e.x, e.y);
      }
    }
  }

  private updateBoss(boss: Enemy, dt: number, nx: number, ny: number, slowMult: number): void {
    const p = this.player;
    const enraged = boss.hp <= boss.maxHp * 0.5;
    if (enraged && boss.bossPhase === 1) {
      boss.bossPhase = 2;
      this.sound.bossRoar();
      this.spawnBurst(boss.x, boss.y, 24, PALETTE.EMBER_BRIGHT, 120);
      this.spawnFloatingText(boss.x, boss.y - 18, 'ENRAGED!', PALETTE.CRIMSON);
    }

    const variant = boss.bossVariant ?? 'warden';

    if (boss.state === 'chase') {
      boss.stateTimer -= dt;
      const spd = boss.speed * (enraged ? 1.25 : 1) * slowMult;
      this.moveCircleWithCollisions(boss, (nx * spd + boss.vx) * dt, (ny * spd + boss.vy) * dt, false);
      if (boss.stateTimer <= 0) {
        boss.state = 'windup';
        boss.stateTimer = enraged ? 0.48 : 0.62;
        boss.chargeDirX = nx;
        boss.chargeDirY = ny;
        boss.telegraphX = boss.x + nx * 120;
        boss.telegraphY = boss.y + ny * 120;
      }
    } else if (boss.state === 'windup') {
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        const pattern = boss.bossPatternIndex % 3;
        boss.bossPatternIndex += 1;

        if (variant === 'warden') {
          if (pattern === 0) {
            const count = enraged ? 12 : 8;
            const baseAng = Math.atan2(p.y - boss.y, p.x - boss.x);
            for (let k = 0; k < count; k++) {
              this.spawnEnemyProjectile(boss.x, boss.y, baseAng + (k / count) * Math.PI * 2, 122, 1, PALETTE.EMBER);
            }
            boss.state = 'recover';
            boss.stateTimer = enraged ? 0.55 : 0.78;
          } else if (pattern === 1) {
            const count = enraged ? 5 : 3;
            const baseAng = Math.atan2(p.y - boss.y, p.x - boss.x);
            for (let k = 0; k < count; k++) {
              const offset = k - (count - 1) / 2;
              this.spawnEnemyProjectile(boss.x, boss.y, baseAng + offset * 0.22, 152, 1, PALETTE.CRIMSON);
            }
            boss.state = 'recover';
            boss.stateTimer = enraged ? 0.48 : 0.7;
          } else {
            boss.state = 'attack';
            boss.stateTimer = 0.4;
          }
        } else if (variant === 'shade') {
          if (pattern === 0) {
            // Blink toward a lit torch or behind player & snuff nearby torches
            this.spawnBurst(boss.x, boss.y, 12, PALETTE.VIOLET, 80);
            const litTorch = this.props.find((pr) => pr.kind === 'torch' && pr.lit);
            if (litTorch) {
              boss.x = clamp(litTorch.x, 42, CANVAS_W - 42);
              boss.y = clamp(litTorch.y + 18, 42, CANVAS_H - 42);
              litTorch.lit = false;
              this.sound.torchSnuff();
            } else {
              boss.x = clamp(p.x + (Math.random() < 0.5 ? -68 : 68), 44, CANVAS_W - 44);
              boss.y = clamp(p.y - 45, 44, CANVAS_H - 44);
            }
            this.sound.shadeBlink();
            this.spawnBurst(boss.x, boss.y, 14, PALETTE.CYAN, 85);
            const baseAng = Math.atan2(p.y - boss.y, p.x - boss.x);
            for (let k = -2; k <= 2; k++) {
              this.spawnEnemyProjectile(boss.x, boss.y, baseAng + k * 0.24, 140, 1, PALETTE.VIOLET);
            }
            boss.state = 'recover';
            boss.stateTimer = enraged ? 0.55 : 0.78;
          } else if (pattern === 1) {
            // Summon 1-2 Shade wisps if fewer than 3 minions exist
            const minions = this.enemies.filter((e) => e.kind === 'shade').length;
            if (minions < 3) {
              const wisp = createEnemy('shade', this.room.floor, this.room.obstacles, this.enemies, {
                x: clamp(boss.x + (Math.random() < 0.5 ? -26 : 26), 34, CANVAS_W - 34),
                y: clamp(boss.y + 14, 34, CANVAS_H - 34),
              }, this.player.ascensionLevel);
              if (wisp) this.enemies.push(wisp);
            }
            const count = enraged ? 10 : 7;
            for (let k = 0; k < count; k++) {
              this.spawnEnemyProjectile(boss.x, boss.y, (k / count) * Math.PI * 2, 118, 1, PALETTE.CYAN);
            }
            boss.state = 'recover';
            boss.stateTimer = 0.7;
          } else {
            boss.state = 'attack';
            boss.stateTimer = 0.36;
          }
        } else {
          // Pyre Seraph — bullet-hell solar patterns
          if (pattern === 0) {
            const spokes = enraged ? 14 : 10;
            const rot = boss.bossPatternIndex * 0.35;
            for (let k = 0; k < spokes; k++) {
              this.spawnEnemyProjectile(boss.x, boss.y, rot + (k / spokes) * Math.PI * 2, 128, 1, PALETTE.EMBER_BRIGHT);
            }
            boss.state = 'recover';
            boss.stateTimer = enraged ? 0.42 : 0.62;
          } else if (pattern === 1) {
            const baseAng = Math.atan2(p.y - boss.y, p.x - boss.x);
            const count = enraged ? 7 : 5;
            for (let k = 0; k < count; k++) {
              const offset = k - (count - 1) / 2;
              this.spawnEnemyProjectile(boss.x, boss.y, baseAng + offset * 0.18, 162, 1, PALETTE.CRIMSON);
            }
            boss.state = 'recover';
            boss.stateTimer = enraged ? 0.45 : 0.65;
          } else {
            // 4-way cross flare + quick dash
            for (let k = 0; k < 4; k++) {
              const a = (k * Math.PI) / 2 + 0.4;
              this.spawnEnemyProjectile(boss.x, boss.y, a, 145, 1, PALETTE.EMBER);
            }
            boss.state = 'attack';
            boss.stateTimer = 0.34;
          }
        }
      }
    } else if (boss.state === 'attack') {
      boss.stateTimer -= dt;
      const chargeSpeed = (enraged ? 225 : 185) * slowMult;
      this.moveCircleWithCollisions(
        boss,
        boss.chargeDirX * chargeSpeed * dt,
        boss.chargeDirY * chargeSpeed * dt,
        false
      );
      if (boss.stateTimer <= 0) {
        boss.state = 'recover';
        boss.stateTimer = enraged ? 0.45 : 0.65;
      }
    } else if (boss.state === 'recover') {
      boss.stateTimer -= dt;
      if (boss.stateTimer <= 0) {
        boss.state = 'chase';
        boss.stateTimer = enraged ? 0.78 : 1.05;
      }
    }
  }

  private spawnEnemyProjectile(
    x: number,
    y: number,
    angle: number,
    speed: number,
    damage: number,
    color: string
  ): void {
    this.projectiles.push({
      id: allocId(),
      owner: 'enemy',
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 3.5,
      damage,
      knockback: 0,
      color,
      coreColor: PALETTE.EMBER_BRIGHT,
      pierceLeft: 0,
      bouncesLeft: 0,
      homing: false,
      life: 3.2,
      isCrit: false,
      hitIds: new Set<number>(),
      trail: [],
    });
  }

  private updateProjectiles(dt: number): void {
    const p = this.player;

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.life -= dt;
      if (proj.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      proj.trail.push({ x: proj.x, y: proj.y });
      if (proj.trail.length > 5) {
        proj.trail.shift();
      }

      if (proj.owner === 'player' && proj.homing) {
        const target = this.findNearestEnemy(proj.x, proj.y, 180, proj.hitIds);
        if (target) {
          const speed = Math.hypot(proj.vx, proj.vy);
          const desired = Math.atan2(target.y - proj.y, target.x - proj.x);
          const current = Math.atan2(proj.vy, proj.vx);
          let diff = desired - current;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const nextAng = current + clamp(diff, -5.5 * dt, 5.5 * dt);
          proj.vx = Math.cos(nextAng) * speed;
          proj.vy = Math.sin(nextAng) * speed;
        }
      }

      const nextX = proj.x + proj.vx * dt;
      const nextY = proj.y + proj.vy * dt;

      // Player bolts kindle unlit torches they pass near
      if (proj.owner === 'player') {
        this.kindleNearbyTorches(nextX, nextY, 15);
      }

      let hitWall = false;
      const hitRectX = this.findHitObstacle(nextX, proj.y, proj.radius);
      const hitRectY = this.findHitObstacle(proj.x, nextY, proj.radius);

      if (hitRectX || hitRectY) {
        if (proj.bouncesLeft > 0) {
          proj.bouncesLeft -= 1;
          if (hitRectX) proj.vx = -proj.vx;
          if (hitRectY) proj.vy = -proj.vy;
          this.spawnBurst(proj.x, proj.y, 4, proj.color, 55);
        } else {
          hitWall = true;
        }
      } else {
        const cornerHit = this.findHitObstacle(nextX, nextY, proj.radius);
        if (cornerHit) {
          if (proj.bouncesLeft > 0) {
            proj.bouncesLeft -= 1;
            proj.vx = -proj.vx;
            proj.vy = -proj.vy;
            this.spawnBurst(proj.x, proj.y, 4, proj.color, 55);
          } else {
            hitWall = true;
          }
        } else {
          proj.x = nextX;
          proj.y = nextY;
        }
      }

      if (hitWall) {
        this.spawnBurst(proj.x, proj.y, 4, proj.color, 50);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (proj.owner === 'player') {
        let consumed = false;
        for (let k = this.props.length - 1; k >= 0; k--) {
          const prop = this.props[k];
          if (!prop.destructible) continue;
          if (Math.hypot(prop.x - proj.x, prop.y - proj.y) < prop.radius + proj.radius) {
            this.destroyProp(k);
            if (proj.pierceLeft > 0) proj.pierceLeft -= 1;
            else consumed = true;
            break;
          }
        }
        if (consumed) {
          this.projectiles.splice(i, 1);
          continue;
        }

        for (let k = this.enemies.length - 1; k >= 0; k--) {
          const enemy = this.enemies[k];
          if (enemy.state === 'spawning' || proj.hitIds.has(enemy.id)) continue;
          if (Math.hypot(enemy.x - proj.x, enemy.y - proj.y) < enemy.radius + proj.radius) {
            proj.hitIds.add(enemy.id);
            const spd = Math.max(1, Math.hypot(proj.vx, proj.vy));
            const kbX = (proj.vx / spd) * proj.knockback;
            const kbY = (proj.vy / spd) * proj.knockback;
            this.damageEnemy(enemy, proj.damage, kbX, kbY, proj.isCrit);

            if (this.player.stats.chainTargets > 0) {
              this.triggerChainLightning(enemy, proj.damage * 0.5, this.player.stats.chainTargets);
            }

            if (proj.pierceLeft > 0) {
              proj.pierceLeft -= 1;
            } else {
              this.projectiles.splice(i, 1);
              break;
            }
          }
        }
      } else {
        if (p.invulnTimer <= 0 && Math.hypot(p.x - proj.x, p.y - proj.y) < p.radius + proj.radius - 1) {
          this.damagePlayer(proj.damage, proj.x, proj.y);
          this.spawnBurst(proj.x, proj.y, 6, PALETTE.CRIMSON, 65);
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  private triggerChainLightning(sourceEnemy: Enemy, dmg: number, maxTargets: number): void {
    const visited = new Set<number>([sourceEnemy.id]);
    let prev = sourceEnemy;
    const roundedDmg = Math.max(2, Math.round(dmg));

    for (let t = 0; t < maxTargets; t++) {
      const next = this.findNearestEnemy(prev.x, prev.y, 95, visited);
      if (!next) break;
      visited.add(next.id);
      this.lightningArcs.push({
        points: this.buildJaggedArc(prev.x, prev.y, next.x, next.y),
        life: 0.14,
        maxLife: 0.14,
      });
      this.damageEnemy(next, roundedDmg, 0, 0, false);
      prev = next;
    }
  }

  private buildJaggedArc(x1: number, y1: number, x2: number, y2: number): { x: number; y: number }[] {
    const pts = [{ x: x1, y: y1 }];
    const segments = 4;
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      pts.push({
        x: x1 + (x2 - x1) * t + (Math.random() - 0.5) * 12,
        y: y1 + (y2 - y1) * t + (Math.random() - 0.5) * 12,
      });
    }
    pts.push({ x: x2, y: y2 });
    return pts;
  }

  private findNearestEnemy(
    x: number,
    y: number,
    maxDist: number,
    excludeIds: Set<number>
  ): Enemy | null {
    let best: Enemy | null = null;
    let bestDist = maxDist;
    for (const e of this.enemies) {
      if (e.state === 'spawning' || excludeIds.has(e.id)) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  private damageEnemy(
    enemy: Enemy,
    amount: number,
    kbX: number,
    kbY: number,
    isCrit: boolean
  ): void {
    const dmg = Math.max(1, Math.round(amount));
    enemy.hp -= dmg;
    enemy.flashTimer = 0.08;
    const kbScale = enemy.kind === 'boss' ? 0.15 : enemy.kind === 'brute' ? 0.4 : 1;
    enemy.vx += kbX * kbScale;
    enemy.vy += kbY * kbScale;

    this.spawnBurst(enemy.x, enemy.y, isCrit ? 8 : 4, isCrit ? PALETTE.EMBER_BRIGHT : PALETTE.EMBER, 75);
    this.spawnFloatingText(
      enemy.x + (Math.random() - 0.5) * 8,
      enemy.y - enemy.radius - 4,
      isCrit ? `${dmg}!` : `${dmg}`,
      isCrit ? PALETTE.EMBER_BRIGHT : PALETTE.BONE
    );

    if (enemy.hp <= 0) {
      const idx = this.enemies.indexOf(enemy);
      if (idx !== -1) this.enemies.splice(idx, 1);
      this.onEnemyKilled(enemy, isCrit);
    } else {
      this.sound.enemyHit();
      if (isCrit) this.hitStopTimer = 0.025;
    }
  }

  private onEnemyKilled(enemy: Enemy, wasCrit: boolean): void {
    this.sound.enemyKill();
    this.hitStopTimer = enemy.kind === 'boss' ? 0.09 : wasCrit ? 0.035 : 0.02;
    this.addShake(enemy.kind === 'boss' ? 0.35 : 0.08, enemy.kind === 'boss' ? 4 : 1.5);

    const p = this.player;
    p.kills += 1;
    p.score += enemy.scoreValue;

    // Ember Siphon relic: kills in light pool clear burnout & grant +1 gold
    if (p.stats.emberSiphon && p.inLightPool) {
      p.burnoutTimer = 0;
      p.gold += 1;
    }

    if (p.stats.vampiricThreshold > 0) {
      p.vampiricCounter += 1;
      if (p.vampiricCounter >= p.stats.vampiricThreshold) {
        p.vampiricCounter = 0;
        if (p.hp < p.maxHp) {
          p.hp = Math.min(p.maxHp, p.hp + 1);
          this.sound.pickupHeart();
          this.spawnFloatingText(p.x, p.y - 12, '+1 HP', PALETTE.SLIME);
        }
      }
    }

    const decalColor =
      enemy.kind === 'slime' || enemy.kind === 'mini_slime'
        ? PALETTE.SLIME_DARK
        : enemy.kind === 'shade'
          ? PALETTE.VIOLET_DARK
          : PALETTE.CRIMSON_DARK;
    this.decals.push({ x: enemy.x, y: enemy.y, radius: enemy.radius + 2, color: decalColor, alpha: 0.45 });
    if (this.decals.length > 36) this.decals.shift();

    this.spawnBurst(
      enemy.x,
      enemy.y,
      enemy.kind === 'boss' ? 32 : 12,
      enemy.kind === 'slime' || enemy.kind === 'mini_slime'
        ? PALETTE.SLIME
        : enemy.kind === 'shade'
          ? PALETTE.CYAN
          : PALETTE.EMBER,
      enemy.kind === 'boss' ? 140 : 95
    );

    if (enemy.kind === 'slime' && this.room.floor >= 2) {
      for (const offsetX of [-8, 8]) {
        const mini = createEnemy('mini_slime', this.room.floor, this.room.obstacles, this.enemies, {
          x: clamp(enemy.x + offsetX, 26, CANVAS_W - 26),
          y: clamp(enemy.y, 28, CANVAS_H - 28),
        }, p.ascensionLevel);
        if (mini) this.enemies.push(mini);
      }
    }

    this.spawnPickup('xp', enemy.x, enemy.y, enemy.xpValue);
    if (Math.random() < 0.58 || enemy.kind === 'boss') {
      const goldAmt = enemy.kind === 'boss' ? 15 : 1 + Math.floor(Math.random() * 2);
      this.spawnPickup('gold', enemy.x + 4, enemy.y - 3, goldAmt);
    }
    if (enemy.kind === 'boss' || (p.hp < p.maxHp && Math.random() < 0.1)) {
      this.spawnPickup('heart', enemy.x - 4, enemy.y + 3, 2);
    }

    this.saveRecords(false);
  }

  private damagePlayer(amount: number, srcX: number, srcY: number): void {
    const p = this.player;
    if (p.invulnTimer > 0 || this.mode !== 'playing') return;

    p.hp = Math.max(0, p.hp - amount);
    p.invulnTimer = 0.72;
    p.flashTimer = 0.14;
    p.hurtVignetteTimer = 0.42;
    this.sound.playerHurt();
    this.hitStopTimer = 0.045;
    this.addShake(0.22, 3.5);
    this.spawnBurst(p.x, p.y, 12, PALETTE.CRIMSON, 90);
    this.spawnFloatingText(p.x, p.y - 12, `-${amount}`, PALETTE.CRIMSON);

    const ang = Math.atan2(p.y - srcY, p.x - srcX);
    this.moveCircleWithCollisions(p, Math.cos(ang) * 10, Math.sin(ang) * 10, false);

    if (p.hp <= 0) {
      this.saveRecords(false);
      this.sound.gameOver();
      this.setMode('gameover');
    }
  }

  private destroyProp(index: number): void {
    const prop = this.props[index];
    this.props.splice(index, 1);
    this.sound.urnBreak();
    const chunkColor = prop.kind === 'urn' ? PALETTE.BONE_SHADE : PALETTE.WOOD;
    for (let k = 0; k < 7; k++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 32 + Math.random() * 52;
      this.particles.push({
        x: prop.x,
        y: prop.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 14,
        size: 2.5,
        color: k % 2 === 0 ? chunkColor : PALETTE.WOOD_DARK,
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.55,
        gravity: 110,
        kind: 'debris',
      });
    }
    const roll = Math.random();
    if (roll < 0.5) {
      this.spawnPickup('gold', prop.x, prop.y, 1 + Math.floor(Math.random() * 2));
    } else if (roll < 0.8) {
      this.spawnPickup('xp', prop.x, prop.y, 3);
    } else if (roll < 0.92 && this.player.hp < this.player.maxHp) {
      this.spawnPickup('heart', prop.x, prop.y, 1);
    }
  }

  private spawnPickup(kind: Pickup['kind'], x: number, y: number, value: number): void {
    const ang = Math.random() * Math.PI * 2;
    const spd = 28 + Math.random() * 24;
    this.pickups.push({
      id: allocId(),
      kind,
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      value,
      bobPhase: Math.random() * Math.PI * 2,
      life: 30,
    });
  }

  private updatePickups(dt: number): void {
    const p = this.player;

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const item = this.pickups[i];
      item.bobPhase += dt * 5;
      item.vx *= Math.pow(0.01, dt);
      item.vy *= Math.pow(0.01, dt);

      const dx = p.x - item.x;
      const dy = p.y - item.y;
      const dist = Math.hypot(dx, dy);

      if (dist < p.stats.magnetRadius || this.room.cleared) {
        const pullSpeed = this.room.cleared ? 190 : 155;
        if (dist > 0.01) {
          item.vx = (dx / dist) * pullSpeed;
          item.vy = (dy / dist) * pullSpeed;
        }
      }

      item.x = clamp(item.x + item.vx * dt, 20, CANVAS_W - 20);
      item.y = clamp(item.y + item.vy * dt, 22, CANVAS_H - 22);

      if (dist < p.radius + 7) {
        this.pickups.splice(i, 1);
        if (item.kind === 'xp') {
          this.sound.pickupXp();
          p.xp += item.value;
          p.score += item.value * 2;
          this.checkLevelUp();
        } else if (item.kind === 'gold') {
          this.sound.pickupGold();
          p.gold += item.value;
          p.score += item.value * 15;
          this.spawnFloatingText(p.x, p.y - 10, `+${item.value}G`, PALETTE.GOLD);
        } else if (item.kind === 'heart') {
          this.sound.pickupHeart();
          const prev = p.hp;
          p.hp = Math.min(p.maxHp, p.hp + item.value);
          const healed = p.hp - prev;
          this.spawnFloatingText(
            p.x,
            p.y - 10,
            healed > 0 ? `+${healed} HP` : 'MAX HP',
            PALETTE.SLIME
          );
        }
      }
    }
  }

  private checkLevelUp(): void {
    const p = this.player;
    if (p.xp >= p.xpToNext) {
      p.xp -= p.xpToNext;
      p.level += 1;
      p.xpToNext = Math.round(p.xpToNext * 1.32 + 8);
      this.openRelicDraft(`LEVEL ${p.level} · CHOOSE A RELIC`, false);
    }
  }

  private openRelicDraft(banner: string, includeCursed: boolean): void {
    const choices = rollUpgradeChoices(this.player, 3, includeCursed);
    if (choices.length === 0) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2);
      this.player.score += 250;
      this.spawnFloatingText(this.player.x, this.player.y - 14, '+2 HP · +250', PALETTE.GOLD);
      return;
    }
    this.draftChoices = choices;
    this.draftIncludesCursed = includeCursed;
    this.bannerText = banner;
    this.sound.levelUp();
    this.setMode('draft');
  }

  private checkRoomClearAndDoors(): void {
    if (!this.room.cleared && this.enemies.length === 0) {
      this.room.cleared = true;
      this.room.gateLocked = false;
      this.sound.doorOpen();
      this.saveRecords(false);

      if (this.room.isBossRoom && !this.room.bossRewardGiven) {
        this.room.bossRewardGiven = true;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2);
        if (this.room.floor === 3 && !this.endlessVictoryTriggered) {
          this.saveRecords(true);
          this.sound.victoryFanfare();
          this.setMode('victory');
          return;
        }
        this.showBanner('BOSS VANQUISHED · CHOOSE NEXT PATH', 2.4);
        this.openRelicDraft('BOSS REWARD · CLAIM A RELIC', true);
      } else if (this.room.cursedRewardPending) {
        this.room.cursedRewardPending = false;
        this.player.gold += 10;
        this.showBanner('VAULT PURGED · +10 GOLD & CURSED RELIC', 2.2);
        this.openRelicDraft('CURSED VAULT · CLAIM A RELIC', true);
      } else {
        this.showBanner('CHAMBER CLEAR · CHOOSE A DOOR', 1.8);
      }
    }

    // Track hovered door & trigger transition when walking into an open door
    this.hoveredDoor = null;
    if (!this.room.gateLocked && !this.transitioningDoor && this.mode === 'playing') {
      for (const door of this.room.doors) {
        const g = door.rect;
        if (
          this.player.x >= g.x - 4 &&
          this.player.x <= g.x + g.w + 4 &&
          this.player.y <= g.y + g.h + 16
        ) {
          this.hoveredDoor = door;
        }
        if (
          this.player.x >= g.x + 2 &&
          this.player.x <= g.x + g.w - 2 &&
          this.player.y <= g.y + g.h + 5
        ) {
          this.transitioningDoor = door;
          break;
        }
      }
    }
  }

  private moveCircleWithCollisions(
    entity: { x: number; y: number; radius: number },
    dx: number,
    dy: number,
    allowNorthDoors: boolean
  ): void {
    entity.x += dx;
    this.resolveObstacles(entity, allowNorthDoors);
    entity.y += dy;
    this.resolveObstacles(entity, allowNorthDoors);
  }

  private resolveObstacles(entity: { x: number; y: number; radius: number }, allowNorthDoors: boolean): void {
    for (const r of this.room.obstacles) {
      this.pushCircleOutOfRect(entity, r);
    }
    if (!allowNorthDoors) {
      for (const d of this.room.doors) {
        this.pushCircleOutOfRect(entity, d.rect);
      }
    }
    entity.x = clamp(entity.x, 16 + entity.radius, CANVAS_W - 16 - entity.radius);
    const inDoorway =
      allowNorthDoors &&
      this.room.doors.some(
        (d) => entity.x >= d.rect.x + 2 && entity.x <= d.rect.x + d.rect.w - 2
      );
    entity.y = clamp(entity.y, inDoorway ? 4 : 16 + entity.radius, CANVAS_H - 16 - entity.radius);
  }

  private pushCircleOutOfRect(entity: { x: number; y: number; radius: number }, r: Rect): void {
    const cx = clamp(entity.x, r.x, r.x + r.w);
    const cy = clamp(entity.y, r.y, r.y + r.h);
    const dx = entity.x - cx;
    const dy = entity.y - cy;
    const distSq = dx * dx + dy * dy;
    if (distSq >= entity.radius * entity.radius) return;

    const dist = Math.sqrt(distSq);
    if (dist > 0.0001) {
      const overlap = entity.radius - dist;
      entity.x += (dx / dist) * overlap;
      entity.y += (dy / dist) * overlap;
    } else {
      const leftPen = entity.x - r.x;
      const rightPen = r.x + r.w - entity.x;
      const topPen = entity.y - r.y;
      const botPen = r.y + r.h - entity.y;
      const minPen = Math.min(leftPen, rightPen, topPen, botPen);
      if (minPen === leftPen) entity.x = r.x - entity.radius;
      else if (minPen === rightPen) entity.x = r.x + r.w + entity.radius;
      else if (minPen === topPen) entity.y = r.y - entity.radius;
      else entity.y = r.y + r.h + entity.radius;
    }
  }

  private findHitObstacle(x: number, y: number, radius: number): Rect | null {
    const check = (r: Rect) => {
      const cx = clamp(x, r.x, r.x + r.w);
      const cy = clamp(y, r.y, r.y + r.h);
      const dx = x - cx;
      const dy = y - cy;
      return dx * dx + dy * dy < radius * radius;
    };
    for (const r of this.room.obstacles) {
      if (check(r)) return r;
    }
    for (const d of this.room.doors) {
      if (check(d.rect)) return d.rect;
    }
    return null;
  }

  private spawnBurst(x: number, y: number, count: number, color: string, speed: number): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.75);
      const life = 0.18 + Math.random() * 0.28;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 1.5 + Math.random() * 1.8,
        color,
        life,
        maxLife: life,
      });
    }
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string): void {
    this.floatingTexts.push({
      x,
      y,
      vy: -22,
      text,
      color,
      life: 0.65,
      maxLife: 0.65,
    });
  }

  private addShake(duration: number, intensity: number): void {
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (pt.gravity) {
        pt.vy += pt.gravity * dt;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.08, dt);
      if (!pt.gravity) pt.vy *= Math.pow(0.08, dt);
    }
  }

  private spawnAmbientMote(randomY = false): void {
    const b = BIOMES[this.room?.biome ?? 'crypt'];
    const isCatacombs = this.room?.biome === 'catacombs';
    this.ambientParticles.push({
      x: 24 + Math.random() * (CANVAS_W - 48),
      y: randomY ? 24 + Math.random() * (CANVAS_H - 48) : CANVAS_H - 22,
      vx: (Math.random() - 0.5) * 10,
      vy: isCatacombs ? -4 - Math.random() * 7 : -7 - Math.random() * 11,
      size: 1.5,
      color: b.ambientColor,
      life: 2.5 + Math.random() * 3.5,
      maxLife: 6,
    });
  }

  private updateAmbientMotes(dt: number): void {
    if (this.ambientParticles.length < 20 && Math.random() < dt * 4) {
      this.spawnAmbientMote(false);
    }
    for (let i = this.ambientParticles.length - 1; i >= 0; i--) {
      const m = this.ambientParticles[i];
      m.life -= dt;
      m.x += (m.vx + Math.sin(this.time * 2 + i) * 4) * dt;
      m.y += m.vy * dt;
      if (m.life <= 0 || m.y < 18) {
        this.ambientParticles.splice(i, 1);
      }
    }
  }

  private updateMuzzleFlashes(dt: number): void {
    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      this.muzzleFlashes[i].life -= dt;
      if (this.muzzleFlashes[i].life <= 0) {
        this.muzzleFlashes.splice(i, 1);
      }
    }
  }

  private updateFloatingTexts(dt: number): void {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.25, dt);
    }
  }

  private updateLightningArcs(dt: number): void {
    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      this.lightningArcs[i].life -= dt;
      if (this.lightningArcs[i].life <= 0) {
        this.lightningArcs.splice(i, 1);
      }
    }
  }

  private updateFlareRings(dt: number): void {
    for (let i = this.flareRings.length - 1; i >= 0; i--) {
      this.flareRings[i].life -= dt;
      if (this.flareRings[i].life <= 0) {
        this.flareRings.splice(i, 1);
      }
    }
  }
}
