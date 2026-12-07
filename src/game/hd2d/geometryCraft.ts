import * as THREE from 'three';
import { prepareCelGeometry } from './pixelCelShader';

const cache = new Map<string, THREE.BufferGeometry>();

function cached(key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cache.get(key);
  if (!g) {
    g = prepareCelGeometry(build());
    cache.set(key, g);
  }
  return g;
}

/**
 * Faceted tapered limb hinged at `(0, 0, 0)` extending DOWNWARD `-Y` to `(0, -len, 0)`.
 * Perfect for shoulders, elbows, hips, and knees so rotations pivot naturally at joints!
 */
export function geoTaperedLimb(rTop: number, rBot: number, len: number, radialSegs = 7): THREE.BufferGeometry {
  return cached(`limb:${rTop}:${rBot}:${len}:${radialSegs}`, () => {
    const geo = new THREE.CylinderGeometry(rTop, rBot, len, radialSegs, 1, false);
    geo.translate(0, -len / 2, 0);
    return geo;
  });
}

/** Tapered armored torso V-silhouette hinged at pelvis/waist `(0, 0, 0)` rising UPWARD `+Y`. */
export function geoHeroTorso(botW: number, topW: number, h: number, botD: number, topD: number): THREE.BufferGeometry {
  return cached(`torso:${botW}:${topW}:${h}:${botD}:${topD}`, () => {
    // Faceted 6-sided breastplate prism (wider broad shoulders, tapered athletic waist)
    const geo = new THREE.BoxGeometry(1, h, 1, 1, 2, 1);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = (y + h / 2) / h; // 0 bottom .. 1 top
      const xSign = pos.getX(i) >= 0 ? 1 : -1;
      const zSign = pos.getZ(i) >= 0 ? 1 : -1;
      const depth = THREE.MathUtils.lerp(botD, topD, t);
      const width = THREE.MathUtils.lerp(botW, topW, t);
      // Taper slightly at very top collar for athletic traps
      const collarPinch = t > 0.8 ? 0.94 : 1.0;
      pos.setX(i, xSign * (depth / 2) * collarPinch);
      pos.setY(i, t * h);
      pos.setZ(i, zSign * (width / 2) * collarPinch);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/** Faceted rounded head / helmet dome centered slightly above neck pivot `(0, r*0.85, 0)`. */
export function geoSculptedHead(rx: number, ry: number, rz: number): THREE.BufferGeometry {
  return cached(`head:${rx}:${ry}:${rz}`, () => {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    geo.scale(rx, ry, rz);
    geo.translate(0, ry * 0.85, 0);
    return geo;
  });
}

/** Sculpted pointed wizard hood with sweeping lag peak toward `-X`. */
export function geoWizardHood(r: number, height: number): THREE.BufferGeometry {
  return cached(`hood:${r}:${height}`, () => {
    const geo = new THREE.ConeGeometry(r, height, 7, 2);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = THREE.MathUtils.clamp((y + height / 2) / height, 0, 1);
      // Curve tip backward (-X) and slightly drop it
      pos.setX(i, pos.getX(i) - Math.pow(t, 1.5) * r * 0.95);
      pos.setY(i, y + height * 0.5 - Math.pow(t, 2) * height * 0.14);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/** Domed armor shoulder pauldron or boot cap. */
export function geoPauldron(r: number, sx = 1.0, sy = 0.85, sz = 1.15): THREE.BufferGeometry {
  return cached(`pauldron:${r}:${sx}:${sy}:${sz}`, () => {
    const geo = new THREE.SphereGeometry(r, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.65);
    geo.scale(sx, sy, sz);
    return geo;
  });
}

/** Faceted flowing cloak/cape hinged at shoulder `(0,0,0)` hanging down & back (`-X`). */
export function geoFlowingCape(topW: number, botW: number, len: number): THREE.BufferGeometry {
  return cached(`cape:${topW}:${botW}:${len}`, () => {
    const geo = new THREE.BoxGeometry(0.6, len, 1, 1, 4, 2);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const t = THREE.MathUtils.clamp(1 - (pos.getY(i) + len / 2) / len, 0, 1); // 0 top .. 1 hem
      const w = THREE.MathUtils.lerp(topW, botW, t);
      const z = pos.getZ(i) * w;
      const centerCurve = -Math.pow(t, 1.35) * len * 0.42;
      const swallowNotch = t > 0.82 && Math.abs(pos.getZ(i)) < 0.25 ? 0.65 : 0;
      pos.setX(i, pos.getX(i) + centerCurve);
      pos.setY(i, -t * len + swallowNotch);
      pos.setZ(i, z);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/** Sculpted horned spike / boss crest tapering cleanly. */
export function geoHorn(r: number, len: number, curveBack = 0.35): THREE.BufferGeometry {
  return cached(`horn:${r}:${len}:${curveBack}`, () => {
    const geo = new THREE.ConeGeometry(r, len, 6, 3);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const t = THREE.MathUtils.clamp((pos.getY(i) + len / 2) / len, 0, 1);
      pos.setY(i, t * len);
      pos.setX(i, pos.getX(i) - Math.pow(t, 1.6) * len * curveBack);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/** Swept sculpted wing blade hinged at root `(0, 0, 0)` fanning out along `side * Z` & `+Y`. */
export function geoWingBlade(span: number, chord: number, sweepBack = 2.5, side: 1 | -1 = 1): THREE.BufferGeometry {
  return cached(`wing:${span}:${chord}:${sweepBack}:${side}`, () => {
    const geo = new THREE.BoxGeometry(1, chord, span, 1, 2, 4);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const u = THREE.MathUtils.clamp((pos.getZ(i) + span / 2) / span, 0, 1); // 0 root .. 1 tip
      const taper = 1 - Math.pow(u, 1.4) * 0.72;
      const thick = 0.45 * (1 - u * 0.55);
      const yLift = Math.sin(u * Math.PI * 0.75) * span * 0.28 + u * span * 0.14;
      const featherStep = u > 0.75 && pos.getY(i) < 0 ? -1.1 : 0;
      pos.setX(i, pos.getX(i) * thick - Math.pow(u, 1.3) * sweepBack);
      pos.setY(i, pos.getY(i) * taper + yLift + featherStep);
      pos.setZ(i, u * span * side);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/** Sculpted double-edged dark-fantasy sword extending along `+X` from grip `(0,0,0)`. */
export function geoSword(bladeLen: number, bladeW: number): THREE.BufferGeometry {
  return cached(`sword:${bladeLen}:${bladeW}`, () => {
    const geo = new THREE.BoxGeometry(bladeLen, bladeW, 0.55, 4, 1, 1);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const u = THREE.MathUtils.clamp((pos.getX(i) + bladeLen / 2) / bladeLen, 0, 1); // 0 grip .. 1 tip
      const pointTaper = u > 0.78 ? Math.max(0.08, 1 - (u - 0.78) / 0.24) : 1.0;
      pos.setX(i, u * bladeLen);
      pos.setY(i, pos.getY(i) * pointTaper);
      pos.setZ(i, pos.getZ(i) * pointTaper);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

export function geoBox(w: number, h: number, d: number, pivotBottom = false): THREE.BufferGeometry {
  return cached(`box:${w}:${h}:${d}:${pivotBottom}`, () => {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (pivotBottom) geo.translate(0, h / 2, 0);
    return geo;
  });
}

export function geoSphere(r: number, segs = 9, sy = 1, sx = 1, sz = 1): THREE.BufferGeometry {
  return cached(`sphere:${r}:${segs}:${sx}:${sy}:${sz}`, () => {
    const geo = new THREE.SphereGeometry(r, segs, Math.max(5, segs - 2));
    geo.scale(sx, sy, sz);
    return geo;
  });
}

export function geoTorus(r: number, tube: number, radialSegs = 6, tubularSegs = 14): THREE.BufferGeometry {
  return cached(`torus:${r}:${tube}:${radialSegs}:${tubularSegs}`, () => {
    return new THREE.TorusGeometry(r, tube, radialSegs, tubularSegs);
  });
}

/** Round sculpted disk / hat brim / buckler shield facing along +Y. */
export function geoDisc(r: number, thick: number, segs = 10): THREE.BufferGeometry {
  return cached(`disc:${r}:${thick}:${segs}`, () => {
    return new THREE.CylinderGeometry(r, r * 1.04, thick, segs);
  });
}
