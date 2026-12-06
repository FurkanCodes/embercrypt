import {
  drawAegisShieldInHand,
  drawAshMarauderBody,
  drawCinderMageBody,
  drawKegInHand,
  drawLanceInHand,
  drawScattergunInHand,
  drawSolarianKnightBody,
  drawWandInHand,
  newHeroFrame,
} from './heroSheetPrimitives.mjs';
import { PAL } from './pixelCanvas.mjs';

const CX = 22;
const BASE_Y = 44;

function finalize(c) {
  c.applyBevelShading();
  c.applyOutline();
  return c;
}

function buildHeroDeathFrames(drawFn, kind) {
  const frames = [];
  for (let f = 0; f < 6; f++) {
    const c = newHeroFrame();
    if (f === 0) {
      drawFn(c, CX - 2, BASE_Y, { lean: -3, headTilt: -2, capeBillow: 0.45 });
    } else if (f === 1) {
      drawFn(c, CX - 4, BASE_Y + 1, { lean: -5, squash: 4, headTilt: -3, capeBillow: 0.65 });
    } else if (f === 2) {
      drawFn(c, CX - 5, BASE_Y + 2, { lean: -6, squash: 8, capeBillow: 0.75 });
    } else {
      // Sprawled horizontally on crypt floor in recognizable fallen gear
      const sink = Math.min(2, f - 3);
      const fy = BASE_Y - 3 + sink;
      if (kind === 'wand') {
        c.ellipse(CX - 3, fy + 1, 14, 3, PAL.CLOAK_SHADE);
        c.rect(CX - 9, fy - 2, 13, 4, PAL.CLOAK);
        c.rect(CX + 2, fy - 2, 2, 4, PAL.GOLD);
        c.ellipse(CX - 11, fy - 1, 4.5, 4, PAL.CLOAK);
        c.rect(CX - 13, fy - 2, 3, 2, PAL.GOLD);
        c.rect(CX - 12, fy, 2, 1, PAL.EMBER);
        c.rect(CX + 5, fy - 1, 5, 3, PAL.IRON_DARK);
      } else if (kind === 'scattergun') {
        c.ellipse(CX - 2, fy + 1, 14, 3, PAL.CRIMSON_DARK);
        c.rect(CX - 8, fy - 2, 12, 4, PAL.WOOD);
        c.rect(CX - 5, fy - 2, 6, 2, PAL.GOLD);
        c.rect(CX - 12, fy - 3, 5, 4, PAL.CRIMSON);
        c.rect(CX - 15, fy - 4, 5, 5, PAL.CLOAK);
        c.rect(CX - 17, fy - 1, 8, 2, PAL.CLOAK_SHADE);
        c.rect(CX + 5, fy - 1, 5, 3, PAL.WOOD_DARK);
      } else {
        c.ellipse(CX - 2, fy + 1, 14, 3, PAL.STONE_DARK);
        c.rect(CX - 8, fy - 2, 12, 4, PAL.IRON);
        c.ellipse(CX - 5, fy - 2, 3, 2, PAL.GOLD);
        c.ellipse(CX - 12, fy - 1, 4.5, 4, PAL.IRON_HI);
        c.rect(CX - 16, fy - 3, 4, 2, PAL.CRIMSON);
        c.rect(CX + 5, fy - 1, 5, 3, PAL.IRON);
      }
      if (f >= 4) {
        c.px(CX - 4, fy - 5 - (f - 4) * 3, PAL.EMBER_BRIGHT);
        c.px(CX + 3, fy - 7 - (f - 4) * 2, PAL.CYAN);
      }
    }
    frames.push(finalize(c));
  }
  return frames;
}

function buildCinderMageClips() {
  const idle = [];
  for (let f = 0; f < 4; f++) {
    const c = newHeroFrame();
    const bob = f === 1 ? -1 : f === 2 ? -1 : 0;
    drawCinderMageBody(c, CX, BASE_Y, { bob, capeSway: f * 0.7, capeBillow: 0.22 });
    idle.push(finalize(c));
  }

  const run = [];
  for (let f = 0; f < 6; f++) {
    const c = newHeroFrame();
    const phase = (f / 6) * Math.PI * 2;
    const stride = Math.sin(phase);
    const bob = Math.abs(Math.cos(phase)) * -2;
    drawCinderMageBody(c, CX + 1, BASE_Y, {
      lean: 2.5,
      bob,
      stride,
      liftL: Math.max(0, stride) * 3.2,
      liftR: Math.max(0, -stride) * 3.2,
      capeSway: phase,
      capeBillow: 0.78,
    });
    run.push(finalize(c));
  }

  const attack = [];
  for (let f = 0; f < 6; f++) {
    const c = newHeroFrame();
    if (f <= 1) {
      drawCinderMageBody(c, CX - 1, BASE_Y, { lean: -2.2, showArm: true, armY: -3, capeBillow: 0.5 });
      drawWandInHand(c, CX + 4, BASE_Y - 19, CX - 3, BASE_Y - 29, 1.0);
    } else if (f <= 3) {
      drawCinderMageBody(c, CX + 3, BASE_Y, { lean: 3.5, bob: -1, showArm: true, armY: 0, capeBillow: 0.85, stride: 0.4 });
      drawWandInHand(c, CX + 11, BASE_Y - 16, CX + 22, BASE_Y - 18, f === 2 ? 1.8 : 0.8);
      if (f === 2) {
        c.line(CX + 18, BASE_Y - 26, CX + 23, BASE_Y - 18, PAL.EMBER_BRIGHT, 1);
        c.line(CX + 23, BASE_Y - 18, CX + 17, BASE_Y - 9, PAL.GOLD, 1);
      }
    } else {
      drawCinderMageBody(c, CX + 1, BASE_Y, { lean: 1, showArm: true, armY: 1, capeBillow: 0.4 });
      drawWandInHand(c, CX + 8, BASE_Y - 15, CX + 17, BASE_Y - 14, 0);
    }
    attack.push(finalize(c));
  }

  const cast = [];
  for (let f = 0; f < 6; f++) {
    const c = newHeroFrame();
    const lift = f === 0 ? 0 : f <= 3 ? -4 : -2;
    const sq = f === 0 ? 3 : 0;
    if (f >= 2 && f <= 4) {
      c.line(CX - 11, BASE_Y - 1, CX + 11, BASE_Y - 1, PAL.EMBER_BRIGHT, 1);
      c.px(CX - 9, BASE_Y - 3, PAL.EMBER);
      c.px(CX + 9, BASE_Y - 3, PAL.EMBER);
    }
    drawCinderMageBody(c, CX, BASE_Y + lift, { lean: 0.5, squash: sq, capeSway: f * 1.1, capeBillow: 0.9, showArm: true, armY: -6 });
    const wandTipY = BASE_Y + lift - 35;
    drawWandInHand(c, CX + 7, BASE_Y + lift - 21, CX + 8, Math.max(4, wandTipY), f >= 2 && f <= 4 ? 1.6 : 0.4);
    cast.push(finalize(c));
  }

  const dash = [];
  for (let f = 0; f < 4; f++) {
    const c = newHeroFrame();
    drawCinderMageBody(c, CX + 3, BASE_Y - 2, { lean: 5.5, stride: 0.8, liftL: 3, liftR: 1, capeSway: f, capeBillow: 1.15, showArm: true });
    drawWandInHand(c, CX + 12, BASE_Y - 16, CX + 22, BASE_Y - 14, 0.5);
    c.line(CX - 17, BASE_Y - 16, CX - 5, BASE_Y - 16, PAL.EMBER_BRIGHT, 1);
    dash.push(finalize(c));
  }

  const hurt = [];
  for (let f = 0; f < 3; f++) {
    const c = newHeroFrame();
    drawCinderMageBody(c, CX - 2 + f, BASE_Y, { lean: -4 + f, headTilt: -2, capeBillow: 0.65, squash: f === 1 ? 2 : 0 });
    hurt.push(finalize(c));
  }

  return {
    id: 'wand',
    clips: {
      idle: { fps: 6, frames: idle },
      run: { fps: 12, frames: run },
      attack: { fps: 20, frames: attack },
      cast: { fps: 15, frames: cast },
      dash: { fps: 18, frames: dash },
      hurt: { fps: 16, frames: hurt },
      death: { fps: 12, frames: buildHeroDeathFrames(drawCinderMageBody, 'wand') },
    },
  };
}

function buildAshMarauderClips() {
  const idle = [];
  for (let f = 0; f < 4; f++) {
    const c = newHeroFrame();
    const bob = f === 1 || f === 2 ? -1 : 0;
    drawAshMarauderBody(c, CX, BASE_Y, { bob, capeSway: f * 0.7, capeBillow: 0.25 });
    idle.push(finalize(c));
  }

  const run = [];
  for (let f = 0; f < 6; f++) {
    const c = newHeroFrame();
    const phase = (f / 6) * Math.PI * 2;
    const stride = Math.sin(phase);
    const bob = Math.abs(Math.cos(phase)) * -2;
    drawAshMarauderBody(c, CX + 1, BASE_Y, {
      lean: 2.5,
      bob,
      stride,
      liftL: Math.max(0, stride) * 3.2,
      liftR: Math.max(0, -stride) * 3.2,
      capeSway: phase,
      capeBillow: 0.85,
      hatTilt: 1,
    });
    run.push(finalize(c));
  }

  const attack = [];
  for (let f = 0; f < 6; f++) {
    const c = newHeroFrame();
    if (f === 0) {
      drawAshMarauderBody(c, CX + 1, BASE_Y, { lean: 1.5, showArm: true, armY: 0, capeBillow: 0.35 });
      drawScattergunInHand(c, CX + 6, BASE_Y - 14, 0, 0);
    } else if (f <= 3) {
      const kick = f === 1 ? 3 : f === 2 ? 2 : 0;
      drawAshMarauderBody(c, CX - 3, BASE_Y, {
        lean: -3.2,
        squash: f === 1 ? 2 : 0,
        hatTilt: -2,
        capeBillow: 0.95,
        stride: -0.45,
        showArm: true,
      });
      drawScattergunInHand(c, CX + 4, BASE_Y - 15, -0.45, kick);
    } else {
      drawAshMarauderBody(c, CX, BASE_Y, { lean: 0.5, showArm: true, armY: 0, capeBillow: 0.45 });
      drawScattergunInHand(c, CX + 6, BASE_Y - 14, -0.1, 0);
    }
    attack.push(finalize(c));
  }

  const cast = [];
  for (let f = 0; f < 6; f++) {
    const c = newHeroFrame();
    if (f <= 1) {
      drawAshMarauderBody(c, CX - 1, BASE_Y, { lean: -2, squash: 2, showArm: true, armY: -6, hatTilt: -1, capeBillow: 0.4 });
      drawKegInHand(c, CX + 2, BASE_Y - 31);
    } else if (f <= 3) {
      drawAshMarauderBody(c, CX + 3, BASE_Y, { lean: 3.5, showArm: true, armY: -1, hatTilt: 2, capeBillow: 0.85, stride: 0.5 });
      if (f === 2) drawKegInHand(c, CX + 15, BASE_Y - 23);
    } else {
      drawAshMarauderBody(c, CX + 1, BASE_Y, { lean: 1, showArm: true, armY: 1, capeBillow: 0.4 });
    }
    cast.push(finalize(c));
  }

  const dash = [];
  for (let f = 0; f < 4; f++) {
    const c = newHeroFrame();
    drawAshMarauderBody(c, CX + 3, BASE_Y - 2, {
      lean: 5.2,
      stride: 0.85,
      liftL: 3,
      liftR: 1,
      hatTilt: 2,
      capeSway: f,
      capeBillow: 1.15,
      showArm: true,
    });
    drawScattergunInHand(c, CX + 9, BASE_Y - 15, 0.15, 0);
    c.line(CX - 18, BASE_Y - 15, CX - 6, BASE_Y - 15, PAL.EMBER_BRIGHT, 1);
    dash.push(finalize(c));
  }

  const hurt = [];
  for (let f = 0; f < 3; f++) {
    const c = newHeroFrame();
    drawAshMarauderBody(c, CX - 2 + f, BASE_Y, { lean: -4 + f, hatTilt: -2, capeBillow: 0.65 });
    hurt.push(finalize(c));
  }

  return {
    id: 'scattergun',
    clips: {
      idle: { fps: 6, frames: idle },
      run: { fps: 12, frames: run },
      attack: { fps: 20, frames: attack },
      cast: { fps: 15, frames: cast },
      dash: { fps: 18, frames: dash },
      hurt: { fps: 16, frames: hurt },
      death: { fps: 12, frames: buildHeroDeathFrames(drawAshMarauderBody, 'scattergun') },
    },
  };
}

function buildSolarianKnightClips() {
  const idle = [];
  for (let f = 0; f < 4; f++) {
    const c = newHeroFrame();
    const bob = f === 1 || f === 2 ? -1 : 0;
    drawSolarianKnightBody(c, CX, BASE_Y, { bob, capeSway: f * 0.7, plumeWave: f * 1.1, capeBillow: 0.25 });
    idle.push(finalize(c));
  }

  const run = [];
  for (let f = 0; f < 6; f++) {
    const c = newHeroFrame();
    const phase = (f / 6) * Math.PI * 2;
    const stride = Math.sin(phase);
    const bob = Math.abs(Math.cos(phase)) * -2;
    drawSolarianKnightBody(c, CX + 1, BASE_Y, {
      lean: 2.8,
      bob,
      stride,
      liftL: Math.max(0, stride) * 3.2,
      liftR: Math.max(0, -stride) * 3.2,
      capeSway: phase,
      plumeWave: phase * 1.3,
      capeBillow: 0.85,
    });
    run.push(finalize(c));
  }

  const attack = [];
  for (let f = 0; f < 6; f++) {
    const c = newHeroFrame();
    if (f === 0) {
      drawSolarianKnightBody(c, CX - 2, BASE_Y, { lean: -2.2, squash: 2, showArm: true, armY: 1, capeBillow: 0.45 });
      drawLanceInHand(c, CX - 10, BASE_Y - 14, CX + 13, BASE_Y - 16, false);
    } else if (f <= 3) {
      drawSolarianKnightBody(c, CX + 4, BASE_Y, {
        lean: 5.0,
        squash: f === 1 ? 3 : 1,
        stride: 0.85,
        liftR: 1,
        capeBillow: 1.0,
        plumeWave: f,
        showArm: true,
      });
      drawLanceInHand(c, CX + 4, BASE_Y - 14, Math.min(45, CX + 25), BASE_Y - 15, f <= 2);
      if (f <= 2) {
        c.line(CX + 16, BASE_Y - 19, Math.min(46, CX + 25), BASE_Y - 15, PAL.CYAN, 1);
        c.line(CX + 16, BASE_Y - 11, Math.min(46, CX + 25), BASE_Y - 15, PAL.CYAN, 1);
      }
    } else {
      drawSolarianKnightBody(c, CX + 1, BASE_Y, { lean: 1.5, showArm: true, capeBillow: 0.4 });
      drawLanceInHand(c, CX + 2, BASE_Y - 14, CX + 20, BASE_Y - 16, false);
    }
    attack.push(finalize(c));
  }

  const cast = [];
  for (let f = 0; f < 6; f++) {
    const c = newHeroFrame();
    const plant = f >= 1 && f <= 4;
    drawSolarianKnightBody(c, CX + (plant ? 2 : 0), BASE_Y, {
      lean: plant ? 1.5 : -1,
      squash: plant ? 3 : 0,
      stride: plant ? 0.55 : 0,
      capeBillow: plant ? 0.7 : 0.3,
      plumeWave: f,
      showArm: true,
    });
    drawAegisShieldInHand(c, CX + (plant ? 14 : 9), BASE_Y - 16, f >= 1 && f <= 4);
    cast.push(finalize(c));
  }

  const dash = [];
  for (let f = 0; f < 4; f++) {
    const c = newHeroFrame();
    drawSolarianKnightBody(c, CX + 3, BASE_Y - 2, {
      lean: 5.5,
      stride: 0.85,
      liftL: 3,
      liftR: 1,
      capeSway: f,
      plumeWave: f * 1.4,
      capeBillow: 1.15,
      showArm: true,
    });
    drawLanceInHand(c, CX + 6, BASE_Y - 16, Math.min(45, CX + 24), BASE_Y - 16, true);
    c.line(CX - 18, BASE_Y - 16, CX - 6, BASE_Y - 16, PAL.CYAN, 1);
    dash.push(finalize(c));
  }

  const hurt = [];
  for (let f = 0; f < 3; f++) {
    const c = newHeroFrame();
    drawSolarianKnightBody(c, CX - 2 + f, BASE_Y, { lean: -4 + f, capeBillow: 0.65, plumeWave: f });
    hurt.push(finalize(c));
  }

  return {
    id: 'lance',
    clips: {
      idle: { fps: 6, frames: idle },
      run: { fps: 12, frames: run },
      attack: { fps: 20, frames: attack },
      cast: { fps: 15, frames: cast },
      dash: { fps: 18, frames: dash },
      hurt: { fps: 16, frames: hurt },
      death: { fps: 12, frames: buildHeroDeathFrames(drawSolarianKnightBody, 'lance') },
    },
  };
}

export function buildAllHeroSheets() {
  return [buildCinderMageClips(), buildAshMarauderClips(), buildSolarianKnightClips()];
}
