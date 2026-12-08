import type { Element } from './elements';

/**
 * The shots painted as fire: Fireball's, and the Wandering Well. A style says the
 * shot's element, whether it is empowered, and what threw it, because guests are
 * told only that.
 */
const LOOKS = ['orb', 'orb_blue', 'orb_ice', 'orb_ice_hot', 'orb_storm', 'orb_storm_hot'] as const;
/** Each kind of shot, and the effect in `data/vfx.json` that draws it. New ones go at the end. */
const FLIGHTS = { '': 'fireball_flight', _serpent: 'fireball_flight_serpent', _phoenix: 'fireball_flight_phoenix', _well: 'cinder_well_flight' } as const;
const FORM_SUFFIXES = Object.keys(FLIGHTS) as (keyof typeof FLIGHTS)[];

export type OrbStyle = `${(typeof LOOKS)[number]}${keyof typeof FLIGHTS}`;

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
  LOOKS.map((look) => ({ style: `${look}${form}` as const, flight: FLIGHTS[form], tint: TINTS[look][0], empowered: TINTS[look][1] }))
);

/** The style for a cast. Fire is the plain look, so only ice and lightning tint it. */
export function orbStyle(tint: Element | undefined, empowered: boolean, form: '' | 'serpent' | 'phoenix' | 'well' = ''): OrbStyle {
  const wanted = tint === 'fire' ? undefined : tint;
  const flight = FLIGHTS[form ? (`_${form}` as const) : ''];
  return ORB_SHOTS.find((shot) => shot.flight === flight && shot.tint === wanted && shot.empowered === empowered)!.style;
}
