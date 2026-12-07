import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { PALETTE } from '../palette';
import { SHARED_CEL_PIXEL_SCALE } from './pixelCelShader';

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
 * matching Embercrypt's chunky 3x pixel density (occluded against solid `worldGroup` geometry),
 * then composites them onto the main buffer with crisp 1-pixel `#090710` silhouette outlines
 * and internal linear-depth crease separation.
 */
export class PixelActorPass extends Pass {
  private pixelRT: THREE.WebGLRenderTarget;
  private pixelScale = 3;
  private readonly fsQuad: FullScreenQuad;
  private readonly compositeMat: THREE.ShaderMaterial;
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
    this.needsSwap = true;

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
        tBase: { value: null },
        tActors: { value: null },
        tActorDepth: { value: null },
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
        uniform sampler2D tBase;
        uniform sampler2D tActors;
        uniform sampler2D tActorDepth;
        uniform vec2 uPixelRes;
        uniform vec3 uInkColor;
        uniform float uCameraNear;
        uniform float uCameraFar;
        varying vec2 vUv;

        float linearViewZ(float d) {
          float zNdc = d * 2.0 - 1.0;
          return (2.0 * uCameraNear * uCameraFar) /
            max(0.001, (uCameraFar + uCameraNear - zNdc * (uCameraFar - uCameraNear)));
        }

        void main() {
          vec4 baseCol = texture2D(tBase, vUv);
          vec2 texel = 1.0 / uPixelRes;
          vec2 pUv = (floor(vUv * uPixelRes) + 0.5) * texel;

          vec4 actorCol = texture2D(tActors, pUv);

          // Outside opaque silhouette -> check 4 orthogonal neighbors for crisp 1px outer ink outline
          if (actorCol.a < 0.42) {
            float aL = texture2D(tActors, pUv + vec2(-texel.x, 0.0)).a;
            float aR = texture2D(tActors, pUv + vec2( texel.x, 0.0)).a;
            float aU = texture2D(tActors, pUv + vec2(0.0,  texel.y)).a;
            float aD = texture2D(tActors, pUv + vec2(0.0, -texel.y)).a;
            float neighborMax = max(max(aL, aR), max(aU, aD));
            if (neighborMax >= 0.42) {
              gl_FragColor = vec4(uInkColor, 1.0);
              return;
            }
            // Faint translucent afterimage / downed ghost without heavy border
            if (actorCol.a > 0.03) {
              gl_FragColor = vec4(mix(baseCol.rgb, actorCol.rgb, actorCol.a), 1.0);
              return;
            }
            gl_FragColor = baseCol;
            return;
          }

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

          gl_FragColor = vec4(mix(baseCol.rgb, finalRgb, clamp(actorCol.a, 0.0, 1.0)), 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.fsQuad = new FullScreenQuad(this.compositeMat);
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
    writeBuffer: THREE.WebGLRenderTarget,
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

    // 2. Render 3D actors at crisp low-res pixel resolution reusing RenderPass shadow map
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

    // 3. Composite pixelated actors + 1px ink outline + limb creases onto writeBuffer
    this.compositeMat.uniforms.tBase.value = readBuffer.texture;
    this.compositeMat.uniforms.tActors.value = this.pixelRT.texture;
    this.compositeMat.uniforms.tActorDepth.value = this.pixelRT.depthTexture;
    this.compositeMat.uniforms.uPixelRes.value.set(this.pixelRT.width, this.pixelRT.height);
    this.compositeMat.uniforms.uCameraNear.value = this.camera.near;
    this.compositeMat.uniforms.uCameraFar.value = this.camera.far;

    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    renderer.clear(false, false, false);
    this.fsQuad.render(renderer);

    renderer.setClearColor(this.savedColor, oldClearAlpha);
    renderer.autoClear = oldAutoClear;
    renderer.setRenderTarget(oldTarget);
  }

  public override dispose(): void {
    this.pixelRT.depthTexture?.dispose();
    this.pixelRT.dispose();
    this.compositeMat.dispose();
    this.fsQuad.dispose();
  }
}

/**
 * Renders glowing VFX/projectiles/particles (`fxGroup`) cleanly over the pixelated actor composite
 * while still occluding behind solid `worldGroup` walls & pillars.
 */
export class FxOverlayPass extends Pass {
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
    renderer.clearDepth();

    this.worldGroup.visible = true;
    this.entityGroup.visible = false;
    this.actorGroup.visible = false;
    this.fxGroup.visible = false;
    renderWorldDepthOnly(renderer, this.scene, this.camera, this.worldGroup);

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
