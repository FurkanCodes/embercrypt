import { PALETTE } from '../palette';
import type { Player, WeaponId } from '../types';
import { TECHNIQUES } from '../weapons';
import { damageSceneryNear } from './breakables';
import { damageEnemy } from './combat';
import type { EngineHost } from './EngineContext';
import { destroyProps, kindleNearbyTorches } from './hazards';
import { clamp } from './helpers';

const COMBOS = {
  powderSun: { name: 'Powder Sun', recipe: 'powder_sun', radius: 64, damage: 44, impulse: 240, slow: 0 },
  eclipse: { name: 'Eclipse', recipe: 'eclipse_seal', radius: 55, damage: 33, impulse: -230, slow: 2 },
  siegeBell: { name: 'Siege Bell', recipe: 'siege_bell', radius: 60, damage: 36, impulse: 285, slow: 1.4 },
};

function comboFor(a: WeaponId, b: WeaponId) {
  if (a !== 'lance' && b !== 'lance') return COMBOS.powderSun;
  if (a !== 'scattergun' && b !== 'scattergun') return COMBOS.eclipse;
  return COMBOS.siegeBell;
}

export function castTechnique(host: EngineHost, p: Player): void {
  if (p.downed || p.localModal !== 'none' || p.techniqueCooldown > 0) return;
  const skill = TECHNIQUES[p.weaponId];
  const reach = p.weaponId === 'wand'
    ? Math.min(skill.reach, Math.hypot(p.input.mouseX - p.x, p.input.mouseY - p.y))
    : skill.reach;
  const x = clamp(p.x + Math.cos(p.aimAngle) * reach, 0, host.room.worldW);
  const y = clamp(p.y + Math.sin(p.aimAngle) * reach, 0, host.room.worldH);
  const partner = host.players.find((ally) => ally.weaponId !== p.weaponId && !ally.downed &&
    ally.comboRune && ally.comboRune.expires > host.time &&
    Math.hypot(ally.comboRune.x - x, ally.comboRune.y - y) <= TECHNIQUES[ally.weaponId].radius);
  const combo = partner && comboFor(p.weaponId, partner.weaponId);
  if (partner) partner.comboRune = undefined;
  p.comboRune = combo ? undefined : { x, y, expires: host.time + 1.5 };
  p.techniqueCooldown = skill.cooldown;
  p.castDuration = p.castTimer = 0.38;

  const impact = combo ?? skill;
  const slow = combo?.slow ?? (p.weaponId === 'lance' ? 1.6 : 0);
  if (p.weaponId === 'wand') {
    const distance = Math.hypot(x - p.x, y - p.y);
    if (distance >= 12) {
      host.emitVfx('cinder_well_stream', p.x, p.y, Math.atan2(y - p.y, x - p.x), distance / skill.reach);
    }
  }
  host.emitVfx(impact.recipe, x, y, p.aimAngle);
  host.emitSfx(p.weaponId === 'wand' ? 'skillPyre' : p.weaponId === 'lance' ? 'skillParry' : 'skillKeg', { x, y });
  if (combo) host.spawnFloatingText(x, y - 16, combo.name.toUpperCase(), PALETTE.GOLD);
  for (const enemy of [...host.enemies]) {
    const dx = enemy.x - x;
    const dy = enemy.y - y;
    const dist = Math.hypot(dx, dy);
    if (enemy.hp <= 0 || enemy.state === 'spawning' || dist > impact.radius + enemy.radius) continue;
    enemy.slowTimer = Math.max(enemy.slowTimer, slow);
    const force = impact.impulse / Math.max(1, dist);
    damageEnemy(host, enemy, impact.damage * p.stats.cursedDamageMult, dx * force, dy * force, false, p);
  }
  kindleNearbyTorches(host, x, y, impact.radius);
  destroyProps(host, prop => prop.kind === 'barrel' && Math.hypot(prop.x - x, prop.y - y) <= impact.radius + prop.radius, p);
  damageSceneryNear(host, x, y, impact.radius);
}
