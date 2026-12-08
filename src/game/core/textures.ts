import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphalt: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  stucco: THREE.CanvasTexture;
  facade: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAniso: number): ProceduralTextureSet {
  const textures: THREE.CanvasTexture[] = [];

  const register = (canvas: HTMLCanvasElement, repeatX: number, repeatY: number, isColor = true) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.max(1, maxAniso);
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    textures.push(tex);
    return tex;
  };

  // 1. Asphalt Road Texture (Los Santos dark weathered tarmac + grit)
  const asphaltCanvas = document.createElement('canvas');
  asphaltCanvas.width = 256;
  asphaltCanvas.height = 256;
  const actx = asphaltCanvas.getContext('2d')!;
  actx.fillStyle = '#252830';
  actx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const v = 30 + Math.floor(Math.random() * 24);
    actx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    actx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const asphalt = register(asphaltCanvas, 18, 18, true);

  // 2. Sidewalk Concrete Tiles
  const sideCanvas = document.createElement('canvas');
  sideCanvas.width = 256;
  sideCanvas.height = 256;
  const sctx = sideCanvas.getContext('2d')!;
  sctx.fillStyle = '#9ca3af';
  sctx.fillRect(0, 0, 256, 256);
  sctx.strokeStyle = '#6b7280';
  sctx.lineWidth = 3;
  for (let x = 0; x <= 256; x += 64) {
    sctx.beginPath();
    sctx.moveTo(x, 0);
    sctx.lineTo(x, 256);
    sctx.stroke();
  }
  for (let y = 0; y <= 256; y += 64) {
    sctx.beginPath();
    sctx.moveTo(0, y);
    sctx.lineTo(256, y);
    sctx.stroke();
  }
  const sidewalk = register(sideCanvas, 20, 20, true);

  // 3. Stucco House Wall
  const stuccoCanvas = document.createElement('canvas');
  stuccoCanvas.width = 128;
  stuccoCanvas.height = 128;
  const stctx = stuccoCanvas.getContext('2d')!;
  stctx.fillStyle = '#e5dccb';
  stctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 700; i++) {
    const shade = 205 + Math.floor(Math.random() * 35);
    stctx.fillStyle = `rgb(${shade},${shade - 8},${shade - 20})`;
    stctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  const stucco = register(stuccoCanvas, 2, 2, true);

  // 4. Downtown Tower Glass / Concrete Facade
  const facCanvas = document.createElement('canvas');
  facCanvas.width = 256;
  facCanvas.height = 256;
  const fctx = facCanvas.getContext('2d')!;
  fctx.fillStyle = '#334155';
  fctx.fillRect(0, 0, 256, 256);
  for (let y = 12; y < 256; y += 32) {
    for (let x = 10; x < 256; x += 28) {
      const lit = Math.random() > 0.65;
      fctx.fillStyle = lit ? '#fde68a' : '#1e293b';
      fctx.fillRect(x, y, 18, 20);
    }
  }
  const facade = register(facCanvas, 2, 4, true);

  // 5. Grass & Earth
  const grassCanvas = document.createElement('canvas');
  grassCanvas.width = 256;
  grassCanvas.height = 256;
  const gctx = grassCanvas.getContext('2d')!;
  gctx.fillStyle = '#4d6b3c';
  gctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    gctx.fillStyle = Math.random() > 0.5 ? '#5b7d47' : '#3d582e';
    gctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  const grass = register(grassCanvas, 24, 24, true);

  // 6. Soft Radial Contact Shadow
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 128;
  shCanvas.height = 128;
  const shctx = shCanvas.getContext('2d')!;
  const grad = shctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.65)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  shctx.fillStyle = grad;
  shctx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  textures.push(contactShadow);

  return {
    asphalt,
    sidewalk,
    stucco,
    facade,
    grass,
    contactShadow,
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };
}
