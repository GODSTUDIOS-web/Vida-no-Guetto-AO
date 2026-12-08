import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { GraphicsSettings } from '../../shared/types';

export function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

const EnbColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    saturation: { value: 1.14 },
    contrast: { value: 1.07 },
    warmth: { value: 0.04 },
    vignette: { value: 0.28 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float saturation;
    uniform float contrast;
    uniform float warmth;
    uniform float vignette;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;
      col = (col - 0.5) * contrast + 0.5;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, saturation);
      col.r += warmth * 0.5;
      col.b -= warmth * 0.35;
      float dist = distance(vUv, vec2(0.5));
      col *= smoothstep(0.95, 0.95 - vignette - 0.35, dist);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), texel.a);
    }
  `,
};

export class EnbGraphicsRig {
  public readonly isSoftwareGl: boolean;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly sky: Sky;
  public readonly fog: THREE.FogExp2;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private rainMesh: THREE.InstancedMesh | null = null;
  private rainDrops: Float32Array = new Float32Array(0);
  private readonly rainCount = 320;
  private readonly dummy = new THREE.Object3D();
  private readonly sunVec = new THREE.Vector3();
  private readonly dayColor = new THREE.Color('#8ec5fc');
  private readonly sunsetColor = new THREE.Color('#f59e6b');
  private readonly nightColor = new THREE.Color('#0c1428');
  private readonly fogColor = new THREE.Color('#c8dff5');
  private settings: GraphicsSettings;

  constructor(container: HTMLElement, scene: THREE.Scene, camera: THREE.PerspectiveCamera, initial: GraphicsSettings) {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.settings = initial;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: this.isSoftwareGl,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && initial.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Mandatory Studio/Sky PMREM Environment so metallic car chrome & glass never turn black
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Sky dome
    this.sky = new Sky();
    this.sky.scale.setScalar(240);
    scene.add(this.sky);

    // Warm/Cool Lighting Rig (only 1 shadow caster)
    this.hemiLight = new THREE.HemisphereLight(0x9fd3ff, 0x3b3328, 0.85);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0d6, 2.2);
    this.sunLight.position.set(45, 70, 35);
    this.sunLight.castShadow = !this.isSoftwareGl && initial.shadows;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 210;
    const d = 62;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.fog = new THREE.FogExp2('#c8dff5', 0.0042);
    scene.fog = this.fog;
    scene.background = this.fogColor;

    // Pooled rain streaks InstancedMesh
    const rainGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.9, 4);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xcbe5ff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, this.rainCount);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainDrops = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainDrops[i * 3] = (Math.random() - 0.5) * 56;
      this.rainDrops[i * 3 + 1] = Math.random() * 22;
      this.rainDrops[i * 3 + 2] = (Math.random() - 0.5) * 56;
    }
    scene.add(this.rainMesh);

    if (!this.isSoftwareGl) {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(scene, camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.36, 0.45, 0.85);
      this.composer.addPass(this.bloomPass);
      this.gradePass = new ShaderPass(EnbColorGradeShader);
      this.composer.addPass(this.gradePass);
    }

    this.applySettings(initial, camera);
  }

  public applySettings(next: GraphicsSettings, camera: THREE.PerspectiveCamera): void {
    this.settings = next;
    const isTouchMobile =
      typeof window !== 'undefined' &&
      (navigator.maxTouchPoints > 0 || window.matchMedia?.('(pointer: coarse)').matches) &&
      Math.min(window.innerWidth, window.innerHeight) <= 650;
    const maxDpr = next.preset === 'low' ? 1 : isTouchMobile ? 1.35 : 2;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && next.shadows;
    this.sunLight.castShadow = !this.isSoftwareGl && next.shadows;
    camera.far = Math.max(360, next.drawDistance + 180);
    camera.updateProjectionMatrix();

    if (this.bloomPass) {
      this.bloomPass.enabled = next.bloom && next.preset !== 'low';
      this.bloomPass.strength = next.preset === 'enb_high' ? 0.42 : 0.22;
    }
    if (this.gradePass) {
      this.gradePass.enabled = next.colorGrading && next.preset !== 'low';
      this.gradePass.uniforms.warmth.value = next.weather === 'sunset_haze' ? 0.08 : 0.03;
    }
    if (this.rainMesh) {
      this.rainMesh.visible = next.weather === 'rain';
    }
  }

  public updateEnvironment(
    hours24: number,
    playerX: number,
    playerZ: number,
    dt: number,
    streetLampMat: THREE.MeshStandardMaterial,
  ): void {
    // Sun elevation from time of day (6:00 sunrise, 12:30 noon, 18:30 sunset, 22:00 night)
    const angle = ((hours24 - 6) / 24) * Math.PI * 2;
    const sunElev = Math.sin(angle);
    const sunHoriz = Math.cos(angle);

    this.sunVec.set(sunHoriz * 90, Math.max(-15, sunElev * 90), 42);
    this.sunLight.position.set(playerX + this.sunVec.x * 0.55, Math.max(12, this.sunVec.y * 0.7), playerZ + 28);
    this.sunLight.target.position.set(playerX, 0, playerZ);
    this.sunLight.target.updateMatrixWorld();

    const uniforms = this.sky.material.uniforms;
    uniforms['sunPosition'].value.copy(this.sunVec);
    uniforms['turbidity'].value = this.settings.weather === 'sunset_haze' ? 11 : this.settings.weather === 'rain' ? 14 : 6;
    uniforms['rayleigh'].value = this.settings.weather === 'sunset_haze' ? 3.2 : 1.8;

    const daylight = THREE.MathUtils.clamp((sunElev + 0.15) / 0.65, 0, 1);
    const sunsetFactor = THREE.MathUtils.clamp(1 - Math.abs(sunElev) * 3.5, 0, 1);

    this.fogColor.copy(this.nightColor).lerp(this.dayColor, daylight);
    if (sunsetFactor > 0.05 || this.settings.weather === 'sunset_haze') {
      this.fogColor.lerp(this.sunsetColor, Math.max(sunsetFactor * 0.65, this.settings.weather === 'sunset_haze' ? 0.38 : 0));
    }
    if (this.settings.weather === 'rain') {
      this.fogColor.lerp(new THREE.Color('#475569'), 0.55);
    }
    this.fog.color.copy(this.fogColor);
    const baseDensity = this.settings.weather === 'rain' ? 0.0082 : this.settings.weather === 'sunset_haze' ? 0.0055 : 0.0038;
    this.fog.density = baseDensity * (180 / Math.max(100, this.settings.drawDistance));

    this.sunLight.intensity = 0.25 + daylight * 2.15 * (this.settings.weather === 'rain' ? 0.55 : 1);
    this.sunLight.color.setHex(sunsetFactor > 0.35 ? 0xffb37a : 0xfff2db);
    this.hemiLight.intensity = 0.35 + daylight * 0.65;
    this.hemiLight.color.copy(this.fogColor);
    streetLampMat.emissiveIntensity = daylight < 0.45 ? 1.8 : 0.15;

    if (this.rainMesh && this.rainMesh.visible) {
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 3;
        this.rainDrops[idx + 1] -= 26 * dt;
        if (this.rainDrops[idx + 1] < 0) {
          this.rainDrops[idx] = (Math.random() - 0.5) * 56;
          this.rainDrops[idx + 1] = 18 + Math.random() * 6;
          this.rainDrops[idx + 2] = (Math.random() - 0.5) * 56;
        }
        this.dummy.position.set(
          playerX + this.rainDrops[idx],
          this.rainDrops[idx + 1],
          playerZ + this.rainDrops[idx + 2],
        );
        this.dummy.rotation.set(0, 0, 0.12);
        this.dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    if (!this.isSoftwareGl && this.composer && (this.settings.bloom || this.settings.colorGrading) && this.settings.preset !== 'low') {
      this.composer.render();
    } else {
      this.renderer.render(scene, camera);
    }
  }

  public resize(width: number, height: number, camera: THREE.PerspectiveCamera): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w, h);
    }
  }

  public dispose(): void {
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
