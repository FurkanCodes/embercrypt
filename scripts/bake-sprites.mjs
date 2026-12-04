import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writePng } from './lib/pixelCanvas.mjs';
import { buildAllHeroRigs } from './lib/heroParts.mjs';
import { buildAllEnemyRigs } from './lib/enemyParts.mjs';
import { buildAllPropSprites } from './lib/propSprites.mjs';

const OUT_DIR = join(process.cwd(), 'public', 'assets', 'sprites');

function main() {
  const manifest = {
    version: 1,
    rigs: {},
    props: {},
  };

  let fileCount = 0;
  const allRigs = [...buildAllHeroRigs(), ...buildAllEnemyRigs()];

  for (const rig of allRigs) {
    const partsOut = {};
    for (const [partName, spec] of Object.entries(rig.parts)) {
      if (!spec) {
        partsOut[partName] = null;
        continue;
      }
      const baseName = `${rig.id}_${partName}`;
      const albedoRel = `/assets/sprites/${baseName}.png`;
      const normalRel = `/assets/sprites/${baseName}-normal.png`;

      writePng(join(OUT_DIR, `${baseName}.png`), spec.canvas);
      writePng(join(OUT_DIR, `${baseName}-normal.png`), spec.canvas.bakeNormalCanvas(2.4));
      fileCount += 2;

      partsOut[partName] = {
        file: albedoRel,
        normalFile: normalRel,
        pxW: spec.canvas.w,
        pxH: spec.canvas.h,
        w: Number((spec.canvas.w * rig.scale).toFixed(2)),
        h: Number((spec.canvas.h * rig.scale).toFixed(2)),
        ox: spec.ox,
        oy: spec.oy,
        oz: spec.oz,
      };
    }
    manifest.rigs[rig.id] = { parts: partsOut };
  }

  for (const prop of buildAllPropSprites()) {
    const baseName = `prop_${prop.key}`;
    const albedoRel = `/assets/sprites/${baseName}.png`;
    const normalRel = `/assets/sprites/${baseName}-normal.png`;
    writePng(join(OUT_DIR, `${baseName}.png`), prop.canvas);
    writePng(join(OUT_DIR, `${baseName}-normal.png`), prop.canvas.bakeNormalCanvas(2.4));
    fileCount += 2;

    manifest.props[prop.key] = {
      file: albedoRel,
      normalFile: normalRel,
      pxW: prop.canvas.w,
      pxH: prop.canvas.h,
      w: prop.w,
      h: prop.h,
    };
  }

  writeFileSync(join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(
    `Baked ${allRigs.length} articulated rigs & ${Object.keys(manifest.props).length} props (${fileCount} PNGs) -> public/assets/sprites/`
  );
}

main();
