import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { PALETTE } from '../palette';
import { SHARED_CEL_PIXEL_SCALE } from './pixelCelShader';
import { PIXEL_VFX_GLSL } from './vfxShaders';

/** How high up a hero fire in front of them starts to thin out, and from where none of it covers them. */
const CLEAR_FROM = 4;
const CLEAR_ABOVE = 13;
/** How much of a hero's feet shows through fire. */
const FEET_SHOWN = 0.3;

const DEPTH_OPAQUE_MAT = new THREE.MeshBasicMaterial({
  colorWrite: false,
  depthWrite: true,
});
const ALPHA_DEPTH_CACHE = new WeakMap<THREE.Texture, THREE.MeshBasicMaterial>();
const SAVED_MESHES: THREE.Mesh[] = [];
const SAVED_MATERIALS: Array<THREE.Material | THREE.Material[]> = [];
const HIDDEN_OBJECTS: THREE.Object3D[] = [];

function getAlphaDepthMat(
  map: THREE.Texture,
  alphaTest: number,
  side: THREE.Side
): THREE.MeshBasicMaterial {
  let mat = ALPHA_DEPTH_CACHE.get(map);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      map,
      alphaTest,
      side,
      colorWrite: false,
      depthWrite: true,
    });
    ALPHA_DEPTH_CACHE.set(map, mat);
  }
  return mat;
}

function isOccludingMaterial(mat: THREE.Material): boolean {
  if (mat.depthWrite === false) return false;
  if (mat.transparent && mat.opacity < 0.85) return false;
  return true;
}

/**
 * Renders only truly solid / alpha-tested occluders in `worldGroup` using unlit `MeshBasicMaterial`
 * depth-only swaps instead of executing 12-light PBR shaders during depth prepasses.
 */
function renderWorldDepthOnly(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  worldGroup: THREE.Group
): void {
  SAVED_MESHES.length = 0;
  SAVED_MATERIALS.length = 0;
  HIDDEN_OBJECTS.length = 0;

  worldGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      let anySolid = false;
      for (let i = 0; i < mat.length; i++) {
        if (isOccludingMaterial(mat[i])) {
          anySolid = true;
          break;
        }
      }
      if (!anySolid) {
        mesh.visible = false;
        HIDDEN_OBJECTS.push(mesh);
        return;
      }
      SAVED_MESHES.push(mesh);
      SAVED_MATERIALS.push(mat);
      mesh.material = DEPTH_OPAQUE_MAT;
    } else if (mat) {
      if (!isOccludingMaterial(mat)) {
        mesh.visible = false;
        HIDDEN_OBJECTS.push(mesh);
        return;
      }
      SAVED_MESHES.push(mesh);
      SAVED_MATERIALS.push(mat);
      const texMat = mat as THREE.MeshStandardMaterial;
      if (mat.alphaTest > 0 && texMat.map) {
        mesh.material = getAlphaDepthMat(texMat.map, mat.alphaTest, mat.side);
      } else {
        mesh.material = DEPTH_OPAQUE_MAT;
      }
    }
  });

  renderer.render(scene, camera);

  for (let i = SAVED_MESHES.length - 1; i >= 0; i--) {
    SAVED_MESHES[i].material = SAVED_MATERIALS[i];
  }
  for (let i = HIDDEN_OBJECTS.length - 1; i >= 0; i--) {
    HIDDEN_OBJECTS[i].visible = true;
  }
  SAVED_MESHES.length = 0;
  SAVED_MATERIALS.length = 0;
  HIDDEN_OBJECTS.length = 0;
}

/**
 * Renders 3D articulated actors (`actorGroup`) into a low-resolution `NearestFilter` target
 * matching Embercrypt's chunky 3x pixel density (occluded against solid `worldGroup` geometry).
 * It runs before the world is drawn, so the world, the actors (`composite`) and the effects can
 * all go into one buffer without leaving it, which saves the GPU full-screen copies.
 */
export class PixelActorPass extends Pass {
  private pixelRT: THREE.WebGLRenderTarget;
  private pixelScale = 3;
  private readonly fsQuad: FullScreenQuad;
  private readonly compositeMat: THREE.ShaderMaterial;
  private readonly depthMat: THREE.ShaderMaterial;
  private readonly depthQuad: FullScreenQuad;
  private readonly savedColor = new THREE.Color();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly worldGroup: THREE.Group,
    private readonly entityGroup: THREE.Group,
    private readonly actorGroup: THREE.Group,
    private readonly fxGroup: THREE.Group
  ) {
    super();
    this.needsSwap = false;

    const depthTex = new THREE.DepthTexture(320, 180);
    depthTex.type = THREE.UnsignedIntType;
    this.pixelRT = new THREE.WebGLRenderTarget(320, 180, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      type: THREE.HalfFloatType,
      depthBuffer: true,
      depthTexture: depthTex,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tActors: { value: null },
        tActorDepth: { value: null },
        uHeroesOnly: { value: false },
        uClipToWorld: { value: new THREE.Matrix4() },
        uPixelRes: { value: new THREE.Vector2(320, 180) },
        uInkColor: { value: new THREE.Color(PALETTE.OUTLINE) },
        uCameraNear: { value: camera.near },
        uCameraFar: { value: camera.far },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tActors;
        uniform sampler2D tActorDepth;
        uniform vec2 uPixelRes;
        uniform bool uHeroesOnly;
        uniform mat4 uClipToWorld;
        uniform vec3 uInkColor;
        uniform float uCameraNear;
        uniform float uCameraFar;
        varying vec2 vUv;
        ${PIXEL_VFX_GLSL}

        // Fire licks over a hero's legs and thins out further up, in the same dither as the fire itself.
        bool underFire(vec2 at) {
          vec4 world = uClipToWorld * vec4(vec3(at, texture2D(tActorDepth, at).r) * 2.0 - 1.0, 1.0);
          float shown = mix(${FEET_SHOWN.toFixed(2)}, 1.01, smoothstep(${CLEAR_FROM.toFixed(1)}, ${CLEAR_ABOVE.toFixed(1)}, world.y / world.w));
          return shown < bayer4(floor(vUv * uPixelRes));
        }

        float linearViewZ(float d) {
          float zNdc = d * 2.0 - 1.0;
          return (2.0 * uCameraNear * uCameraFar) /
            max(0.001, (uCameraFar + uCameraNear - zNdc * (uCameraFar - uCameraNear)));
        }

        void main() {
          vec2 texel = 1.0 / uPixelRes;
          vec2 pUv = (floor(vUv * uPixelRes) + 0.5) * texel;

          vec4 actorCol = texture2D(tActors, pUv);
          // Heroes have a higher alpha. See HERO_ALPHA.
          float solid = uHeroesOnly ? 1.2 : 0.42;

          // Outside opaque silhouette -> check 4 orthogonal neighbors for crisp 1px outer ink outline
          if (actorCol.a < solid) {
            float aL = texture2D(tActors, pUv + vec2(-texel.x, 0.0)).a;
            float aR = texture2D(tActors, pUv + vec2( texel.x, 0.0)).a;
            float aU = texture2D(tActors, pUv + vec2(0.0,  texel.y)).a;
            float aD = texture2D(tActors, pUv + vec2(0.0, -texel.y)).a;
            float neighborMax = max(max(aL, aR), max(aU, aD));
            if (neighborMax >= solid) {
              vec2 beside = aL == neighborMax ? vec2(-texel.x, 0.0) : aR == neighborMax ? vec2(texel.x, 0.0) : aU == neighborMax ? vec2(0.0, texel.y) : vec2(0.0, -texel.y);
              if (uHeroesOnly && underFire(pUv + beside)) discard;
              gl_FragColor = vec4(uInkColor, 1.0);
              return;
            }
            // Faint translucent afterimage / downed ghost without heavy border
            if (actorCol.a > 0.03 && !uHeroesOnly) {
              gl_FragColor = actorCol;
              return;
            }
            discard;
          }

          if (uHeroesOnly && underFire(pUv)) discard;

          // Inside actor silhouette -> detect overlapping limbs/weapon/head via linear depth jumps
          float zC = linearViewZ(texture2D(tActorDepth, pUv).r);
          float zL = linearViewZ(texture2D(tActorDepth, pUv + vec2(-texel.x, 0.0)).r);
          float zR = linearViewZ(texture2D(tActorDepth, pUv + vec2( texel.x, 0.0)).r);
          float zU = linearViewZ(texture2D(tActorDepth, pUv + vec2(0.0,  texel.y)).r);
          float zD = linearViewZ(texture2D(tActorDepth, pUv + vec2(0.0, -texel.y)).r);
          float minNeighborZ = min(min(zL, zR), min(zU, zD));

          // Only darken the pixel BEHIND a closer foreground limb/shield/head so lines stay 1px crisp
          vec3 finalRgb = actorCol.rgb;
          if (zC - minNeighborZ > 3.2) {
            finalRgb = mix(finalRgb, uInkColor, 0.82);
          }

          gl_FragColor = vec4(finalRgb, clamp(actorCol.a, 0.0, 1.0));
        }
      `,
      depthTest: false,
      depthWrite: false,
      // Blend over the world, leaving the buffer's own alpha alone.
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });

    this.fsQuad = new FullScreenQuad(this.compositeMat);

    this.depthMat = new THREE.ShaderMaterial({
      uniforms: {
        tActors: this.compositeMat.uniforms.tActors,
        tActorDepth: this.compositeMat.uniforms.tActorDepth,
        uPixelRes: this.compositeMat.uniforms.uPixelRes,
      },
      vertexShader: this.compositeMat.vertexShader,
      fragmentShader: /* glsl */ `
        uniform sampler2D tActors;
        uniform sampler2D tActorDepth;
        uniform vec2 uPixelRes;
        varying vec2 vUv;
        void main() {
          vec2 pUv = (floor(vUv * uPixelRes) + 0.5) / uPixelRes;
          if (texture2D(tActors, pUv).a < 0.42) discard;
          gl_FragDepth = texture2D(tActorDepth, pUv).r;
          gl_FragColor = vec4(0.0);
        }
      `,
      colorWrite: false,
    });
    this.depthQuad = new FullScreenQuad(this.depthMat);
  }

  private ensureTargetSize(fullW: number, fullH: number): void {
    // Target ~370 virtual pixel rows (~3x chunky pixel blocks on 1080p, matching Embercrypt floor/props)
    this.pixelScale = Math.max(2, Math.round(fullH / 370));
    SHARED_CEL_PIXEL_SCALE.value = this.pixelScale;
    const w = Math.max(64, Math.floor(fullW / this.pixelScale));
    const h = Math.max(64, Math.floor(fullH / this.pixelScale));
    if (this.pixelRT.width !== w || this.pixelRT.height !== h) {
      this.pixelRT.setSize(w, h);
    }
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    _writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    this.ensureTargetSize(readBuffer.width, readBuffer.height);

    const oldAutoClear = renderer.autoClear;
    const oldTarget = renderer.getRenderTarget();
    const oldClearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.savedColor);

    const oldWorldVis = this.worldGroup.visible;
    const oldEntityVis = this.entityGroup.visible;
    const oldActorVis = this.actorGroup.visible;
    const oldFxVis = this.fxGroup.visible;
    const oldBackground = this.scene.background;
    const oldShadowAuto = renderer.shadowMap.autoUpdate;

    // Prevent WebGLBackground.render() from force-clearing color targets when scene.background is a Color
    this.scene.background = null;

    // 1. Write solid room walls/pillars & alpha-tested scenery depth into low-res actor RT
    renderer.setRenderTarget(this.pixelRT);
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);

    this.worldGroup.visible = true;
    this.entityGroup.visible = false;
    this.actorGroup.visible = false;
    this.fxGroup.visible = false;
    renderer.shadowMap.autoUpdate = false;
    renderWorldDepthOnly(renderer, this.scene, this.camera, this.worldGroup);

    // 2. Render 3D actors at crisp low-res pixel resolution with the last frame's shadow map
    this.worldGroup.visible = false;
    this.actorGroup.visible = true;
    renderer.render(this.scene, this.camera);
    renderer.shadowMap.autoUpdate = oldShadowAuto;

    // Restore scene group states (actorGroup stays hidden from base pass)
    this.worldGroup.visible = oldWorldVis;
    this.entityGroup.visible = oldEntityVis;
    this.actorGroup.visible = oldActorVis;
    this.fxGroup.visible = oldFxVis;
    this.scene.background = oldBackground;

    renderer.setClearColor(this.savedColor, oldClearAlpha);
    renderer.autoClear = oldAutoClear;
    renderer.setRenderTarget(oldTarget);
  }

  /** Draws the actors, or just the heroes, with their 1px ink outline and limb creases over the buffer being drawn to. */
  public composite(renderer: THREE.WebGLRenderer, heroesOnly = false): void {
    const uniforms = this.compositeMat.uniforms;
    uniforms.uHeroesOnly.value = heroesOnly;
    this.compositeMat.uniformsNeedUpdate = true;
    uniforms.tActors.value = this.pixelRT.texture;
    uniforms.tActorDepth.value = this.pixelRT.depthTexture;
    uniforms.uPixelRes.value.set(this.pixelRT.width, this.pixelRT.height);
    uniforms.uCameraNear.value = this.camera.near;
    uniforms.uCameraFar.value = this.camera.far;
    uniforms.uClipToWorld.value.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
    this.fsQuad.render(renderer);
  }

  /** Adds how far away the actors are, after `composite`, so effects can go behind them. */
  public writeDepth(renderer: THREE.WebGLRenderer): void {
    this.depthQuad.render(renderer);
  }

  public override dispose(): void {
    this.pixelRT.depthTexture?.dispose();
    this.pixelRT.dispose();
    this.compositeMat.dispose();
    this.fsQuad.dispose();
    this.depthMat.dispose();
    this.depthQuad.dispose();
  }
}

/**
 * Puts the pixelated actors over the world, then renders glowing VFX/projectiles/particles (`fxGroup`)
 * in front of or behind them, and behind solid `worldGroup` walls & pillars, by where each one is.
 */
export class FxOverlayPass extends Pass {
  constructor(
    private readonly actors: PixelActorPass,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly worldGroup: THREE.Group,
    private readonly entityGroup: THREE.Group,
    private readonly actorGroup: THREE.Group,
    private readonly fxGroup: THREE.Group,
    private readonly shots?: THREE.Mesh
  ) {
    super();
    this.needsSwap = false;
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    _writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    const oldAutoClear = renderer.autoClear;
    const oldTarget = renderer.getRenderTarget();
    const oldWorldVis = this.worldGroup.visible;
    const oldEntityVis = this.entityGroup.visible;
    const oldActorVis = this.actorGroup.visible;
    const oldFxVis = this.fxGroup.visible;
    const oldBackground = this.scene.background;
    const oldShadowAuto = renderer.shadowMap.autoUpdate;

    // Keep composite color intact; prevent WebGLBackground from force-clearing readBuffer
    this.scene.background = null;
    renderer.shadowMap.autoUpdate = false;

    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.autoClear = false;
    this.actors.composite(renderer);
    renderer.clearDepth();

    this.worldGroup.visible = true;
    this.entityGroup.visible = false;
    this.actorGroup.visible = false;
    this.fxGroup.visible = false;
    renderWorldDepthOnly(renderer, this.scene, this.camera, this.worldGroup);

    // Shots are drawn before the actors can hide them too, so nobody is hit by one they couldn't see.
    if (this.shots) renderer.render(this.shots, this.camera);
    this.actors.writeDepth(renderer);

    this.worldGroup.visible = false;
    this.fxGroup.visible = true;
    renderer.render(this.scene, this.camera);

    this.worldGroup.visible = oldWorldVis;
    this.entityGroup.visible = oldEntityVis;
    this.actorGroup.visible = oldActorVis;
    this.fxGroup.visible = oldFxVis;
    this.scene.background = oldBackground;
    renderer.shadowMap.autoUpdate = oldShadowAuto;
    renderer.autoClear = oldAutoClear;
    renderer.setRenderTarget(oldTarget);
  }
}

/**
 * Draws the heroes again over the effects and their bloom, all but their legs, so players never lose sight of them.
 * It goes straight after the bloom, which leaves this same buffer bound, so it costs no switch.
 */
export class HeroesOnTopPass extends Pass {
  constructor(private readonly actors: PixelActorPass) {
    super();
    this.needsSwap = false;
  }

  public override render(renderer: THREE.WebGLRenderer, _writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    this.actors.composite(renderer, true);
    renderer.autoClear = oldAutoClear;
  }
}
