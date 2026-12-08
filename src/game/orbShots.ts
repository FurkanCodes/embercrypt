import type { Element } from './elements';

/**
 * The shots painted as fireballs. A style says the shot's element, whether it is
 * empowered, and which form of Fireball threw it, because guests are told only that.
 */
const LOOKS = ['orb', 'orb_blue', 'orb_ice', 'orb_ice_hot', 'orb_storm', 'orb_storm_hot'] as const;
const FORM_SUFFIXES = ['', '_serpent', '_phoenix'] as const;

export type OrbStyle = `${(typeof LOOKS)[number]}${(typeof FORM_SUFFIXES)[number]}`;

export interface OrbShot {
  style: OrbStyle;
  /** The effect in `data/vfx.json` that draws it, before element and Overdrive marks. */
  flight: string;
  tint?: Element;
  empowered: boolean;
}

const TINTS: Record<(typeof LOOKS)[number], [Element | undefined, boolean]> = {
  orb: [undefined, false],
  orb_blue: [undefined, true],
  orb_ice: ['ice', false],
  orb_ice_hot: ['ice', true],
  orb_storm: ['lightning', false],
  orb_storm_hot: ['lightning', true],
};

export const ORB_SHOTS: OrbShot[] = FORM_SUFFIXES.flatMap((form) =>
  LOOKS.map((look) => ({ style: `${look}${form}` as const, flight: `fireball_flight${form}`, tint: TINTS[look][0], empowered: TINTS[look][1] }))
);

/** The style for a cast. Fire is the plain look, so only ice and lightning tint it. */
export function orbStyle(tint: Element | undefined, empowered: boolean, form: '' | 'serpent' | 'phoenix' = ''): OrbStyle {
  const wanted = tint === 'fire' ? undefined : tint;
  const flight = form ? `fireball_flight_${form}` : 'fireball_flight';
  return ORB_SHOTS.find((shot) => shot.flight === flight && shot.tint === wanted && shot.empowered === empowered)!.style;
}
