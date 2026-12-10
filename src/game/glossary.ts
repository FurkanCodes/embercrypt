/**
 * The universal words of Embercrypt. One meaning per term, everywhere it appears:
 * skill cards, relic drafts, boss bars and the Codex all use this vocabulary.
 * Keep definitions short enough to scan mid-fight.
 */
export interface GlossaryTerm {
  term: string;
  /** One plain sentence: what it is and what the player does with it. */
  def: string;
}

export const GLOSSARY_TERMS: GlossaryTerm[] = [
  { term: 'Heat', def: 'Attacks and skills build Heat. Spend it on skills — a full bar is power waiting to happen.' },
  { term: 'Overdrive', def: 'At high Heat your skills cast empowered (stronger, blue fire) and spend Heat instead of building it.' },
  { term: 'Burnout', def: 'Heat peaked too hard. Heat drains fast and skills weaken until you cool down.' },
  { term: 'Burn', def: 'Fire damage over time. Burning enemies take damage every second.' },
  { term: 'Chill & Freeze', def: 'Ice slows enemies and builds toward Freeze, which locks a monster solid. Frozen foes shatter for big damage.' },
  { term: 'Shock', def: 'A lightning-marked enemy is Shocked: your hits arc lightning to nearby foes.' },
  { term: 'Marks & Reactions', def: 'Hits leave an elemental mark. A different element hitting a marked enemy sets off a Reaction — burst damage with a twist.' },
  { term: 'Pull', def: 'Dragged toward a point. Great for bunching a horde into one blast.' },
  { term: 'Compression', def: 'Bosses cannot be pulled, so pulls squeezed against them build Compression. Enough of it staggers them for a Crush of bonus damage.' },
  { term: 'Ward', def: 'A shield layer that soaks damage before your health. It fades if you stay out of the fight.' },
  { term: 'Armour', def: 'Permanent protection: every hit deals less damage through Armour. Stacks with Ward.' },
  { term: 'Break', def: 'Heavy hits, Freeze, Shock, Pulls and Parries fill a boss\'s Break bar. Break it and the boss takes heavy punishment damage.' },
  { term: 'Parry', def: 'Raise Aegis at the exact moment an enemy hits you: no damage taken, and shots are thrown back.' },
  { term: 'Aura', def: 'A toggleable field around you. Friends who stand close share it — and each active aura brings Burnout closer.' },
  { term: 'Echo', def: 'The skill casts again half a second later at reduced strength.' },
  { term: 'Release', def: 'Spend your Heat in a blast around you. More Heat spent, bigger blast — and it clears enemy shots. You choose when.' },
];
