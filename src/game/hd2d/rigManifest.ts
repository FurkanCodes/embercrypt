import * as THREE from 'three';
import { assetUrl } from '../assetUrl';

export type RigPartName = 'cape' | 'footL' | 'footR' | 'torso' | 'head' | 'weapon';

export interface RigPartManifestEntry {
  file: string;
  normalFile: string;
  pxW: number;
  pxH: number;
  w: number;
  h: number;
  ox: number;
  oy: number;
  oz: number;
}

export interface PropManifestEntry {
  file: string;
  normalFile: string;
  pxW: number;
  pxH: number;
  w: number;
  h: number;
}

export interface RigPartTextures extends RigPartManifestEntry {
  tex: THREE.Texture;
  normalTex: THREE.Texture;
}

export interface PropTextures extends PropManifestEntry {
  tex: THREE.Texture;
  normalTex: THREE.Texture;
}

export interface LoadedRigDef {
  id: string;
  parts: Record<RigPartName, RigPartTextures | null>;
}

interface RawManifest {
  version: number;
  rigs: Record<string, { parts: Record<RigPartName, RigPartManifestEntry | null> }>;
  props: Record<string, PropManifestEntry>;
}

function loadPixelTexture(url: string, isNormal: boolean): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = isNormal ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      resolve(tex);
    };
    img.onerror = () => reject(new Error(`Failed to load sprite texture: ${url}`));
    img.src = url;
  });
}

export class RigAssetBank {
  private readonly rigs = new Map<string, LoadedRigDef>();
  private readonly props = new Map<string, PropTextures>();
  private readonly ownedTextures: THREE.Texture[] = [];
  public ready = false;

  public async load(): Promise<void> {
    if (this.ready) return;
    const res = await fetch(assetUrl('assets/sprites/manifest.json'));
    if (!res.ok) {
      throw new Error(`Failed to fetch sprite manifest (${res.status})`);
    }
    const manifest = (await res.json()) as RawManifest;
    const jobs: Array<Promise<void>> = [];

    for (const [rigId, rigSpec] of Object.entries(manifest.rigs)) {
      const loadedParts: Record<RigPartName, RigPartTextures | null> = {
        cape: null,
        footL: null,
        footR: null,
        torso: null,
        head: null,
        weapon: null,
      };
      const def: LoadedRigDef = { id: rigId, parts: loadedParts };
      this.rigs.set(rigId, def);

      for (const partName of Object.keys(loadedParts) as RigPartName[]) {
        const entry = rigSpec.parts[partName];
        if (!entry) continue;
        jobs.push(
          Promise.all([
            loadPixelTexture(assetUrl(entry.file), false),
            loadPixelTexture(assetUrl(entry.normalFile), true),
          ]).then(([tex, normalTex]) => {
            this.ownedTextures.push(tex, normalTex);
            loadedParts[partName] = { ...entry, tex, normalTex };
          })
        );
      }
    }

    for (const [propKey, entry] of Object.entries(manifest.props)) {
      jobs.push(
        Promise.all([
          loadPixelTexture(assetUrl(entry.file), false),
          loadPixelTexture(assetUrl(entry.normalFile), true),
        ]).then(([tex, normalTex]) => {
          this.ownedTextures.push(tex, normalTex);
          this.props.set(propKey, { ...entry, tex, normalTex });
        })
      );
    }

    await Promise.all(jobs);
    this.ready = true;
  }

  public getRig(id: string): LoadedRigDef | undefined {
    return this.rigs.get(id);
  }

  public getProp(key: string): PropTextures | undefined {
    return this.props.get(key);
  }

  public textures(): readonly THREE.Texture[] {
    return this.ownedTextures;
  }

  public dispose(): void {
    for (const tex of this.ownedTextures) {
      tex.dispose();
    }
    this.ownedTextures.length = 0;
    this.rigs.clear();
    this.props.clear();
    this.ready = false;
  }
}
