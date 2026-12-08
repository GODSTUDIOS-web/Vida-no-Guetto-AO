/**
 * Pure-TypeScript GTA San Andreas (.ifp) binary parser + JSON pack normalizer.
 * Supports ANP3 (GTA San Andreas standard) and ANPK (GTA III / Vice City / custom).
 *
 * Strictly extracts real animation blocks, bone IDs/names, keyframe timestamps,
 * rotations (int16/4096), translations (int16/1024), and original clip durations.
 */

export type IfpFrameType = 3 | 4 | 5; // 3 = KR00 (rot), 4 = KRT0 (rot+pos), 5 = KRTS (rot+pos+scale)

export interface IfpBoneTrack {
  name: string;
  boneId: number;
  frameType: IfpFrameType;
  times: number[]; // seconds
  quats: number[]; // flat [x, y, z, w, ...]
  trans?: number[]; // flat [x, y, z, ...] when frameType is 4 or 5
}

export interface IfpAnimationClipData {
  name: string;
  duration: number;
  boneCount: number;
  keyframeCount: number;
  sourcePack?: string;
  bones: IfpBoneTrack[];
}

export interface ParsedIfpPackage {
  format: 'ANP3' | 'ANPK';
  packId: string;
  packageName: string;
  sourceFile: string;
  animationCount: number;
  animations: IfpAnimationClipData[];
}

export interface IfpManifestPackSummary {
  packId: string;
  packageName: string;
  sourceFile: string;
  jsonUrl: string;
  format: 'ANP3' | 'ANPK';
  animationCount: number;
  bytes: number;
  animations: Array<{
    name: string;
    duration: number;
    boneCount: number;
  }>;
}

export interface IfpActionMappingSpec {
  pack: string;
  clip: string;
  femaleClip?: string;
  loop: boolean;
}

export interface IfpManifest {
  version: number;
  sourceLabel: string;
  coreBundleUrl: string;
  coreBundleBytes: number;
  packs: IfpManifestPackSummary[];
  actionMappings: Record<string, IfpActionMappingSpec>;
}

function readFixedAscii(bytes: Uint8Array, offset: number, length: number): string {
  let end = offset;
  const limit = Math.min(bytes.length, offset + length);
  while (end < limit && bytes[end] !== 0) {
    end++;
  }
  let out = '';
  for (let i = offset; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out.trim();
}

function readFourCC(bytes: Uint8Array, offset: number): string {
  if (offset + 4 > bytes.length) return '';
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}

function align4(n: number): number {
  return (n + 3) & ~3;
}

/**
 * Parse a raw binary `.ifp` ArrayBuffer (ANP3 or ANPK).
 * Never delegates `.ifp` files to GLTFLoader.
 */
export function parseIfpBinary(buffer: ArrayBuffer, fileName = 'custom.ifp'): ParsedIfpPackage {
  if (buffer.byteLength < 12) {
    throw new Error(`Arquivo IFP inválido (${fileName}): tamanho insuficiente (${buffer.byteLength} bytes).`);
  }
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const magic = readFourCC(bytes, 0);

  if (magic === 'ANP3') {
    return parseAnp3(bytes, view, fileName);
  }
  if (magic === 'ANPK') {
    return parseAnpk(bytes, view, fileName);
  }
  throw new Error(`Formato IFP não suportado em "${fileName}": cabeçalho "${magic}" (esperado ANP3 ou ANPK).`);
}

function parseAnp3(bytes: Uint8Array, view: DataView, fileName: string): ParsedIfpPackage {
  if (bytes.byteLength < 36) {
    throw new Error(`Cabeçalho ANP3 truncado em "${fileName}".`);
  }
  const packageName = readFixedAscii(bytes, 8, 24) || fileName.replace(/\.ifp$/i, '');
  const numAnims = view.getUint32(32, true);
  let pos = 36;
  const animations: IfpAnimationClipData[] = [];

  for (let a = 0; a < numAnims; a++) {
    if (pos + 36 > bytes.byteLength) {
      throw new Error(`ANP3 truncado ao ler animação #${a} em "${fileName}".`);
    }
    const animName = readFixedAscii(bytes, pos, 24) || `Anim_${a}`;
    const numBones = view.getUint32(pos + 24, true);
    pos += 36;

    const bones: IfpBoneTrack[] = [];
    let maxTime = 0;
    let keyframeCount = 0;

    for (let b = 0; b < numBones; b++) {
      if (pos + 36 > bytes.byteLength) {
        throw new Error(`ANP3 truncado ao ler bone #${b} de "${animName}".`);
      }
      const boneName = readFixedAscii(bytes, pos, 24) || `Bone_${b}`;
      const ftypeRaw = view.getUint32(pos + 24, true);
      const numFrames = view.getUint32(pos + 28, true);
      const boneId = view.getInt32(pos + 32, true);
      pos += 36;

      if (ftypeRaw !== 3 && ftypeRaw !== 4 && ftypeRaw !== 5) {
        throw new Error(`Tipo de frame ANP3 desconhecido (${ftypeRaw}) em "${animName}" -> "${boneName}".`);
      }
      const ftype = ftypeRaw as IfpFrameType;
      const stride = ftype === 3 ? 10 : ftype === 4 ? 16 : 22;

      const times: number[] = [];
      const quats: number[] = [];
      const trans: number[] | undefined = ftype === 4 || ftype === 5 ? [] : undefined;

      for (let f = 0; f < numFrames; f++) {
        const off = pos + f * stride;
        if (off + stride > bytes.byteLength) break;

        const rx = view.getInt16(off, true) / 4096;
        const ry = view.getInt16(off + 2, true) / 4096;
        const rz = view.getInt16(off + 4, true) / 4096;
        const rw = view.getInt16(off + 6, true) / 4096;
        const ts = view.getInt16(off + 8, true) / 60;

        if (ts > maxTime) maxTime = ts;
        times.push(ts);
        quats.push(rx, ry, rz, rw);

        if (trans) {
          const tx = view.getInt16(off + 10, true) / 1024;
          const ty = view.getInt16(off + 12, true) / 1024;
          const tz = view.getInt16(off + 14, true) / 1024;
          trans.push(tx, ty, tz);
        }
      }

      pos += stride * numFrames;
      keyframeCount += times.length;
      bones.push({
        name: boneName,
        boneId,
        frameType: ftype,
        times,
        quats,
        ...(trans ? { trans } : {}),
      });
    }

    animations.push({
      name: animName,
      duration: Number(maxTime.toFixed(4)),
      boneCount: bones.length,
      keyframeCount,
      bones,
    });
  }

  return {
    format: 'ANP3',
    packId: fileName.replace(/\.ifp$/i, '').toLowerCase(),
    packageName,
    sourceFile: fileName,
    animationCount: animations.length,
    animations,
  };
}

function parseAnpk(bytes: Uint8Array, view: DataView, fileName: string): ParsedIfpPackage {
  const animations: IfpAnimationClipData[] = [];
  let packageName = fileName.replace(/\.ifp$/i, '');
  let pos = 8; // skip ANPK + size

  const readChunkHeader = (offset: number) => {
    const tag = readFourCC(bytes, offset);
    const size = view.getUint32(offset + 4, true);
    return { tag, size, bodyOffset: offset + 8, nextOffset: offset + 8 + align4(size) };
  };

  while (pos + 8 <= bytes.byteLength) {
    const chunk = readChunkHeader(pos);
    if (chunk.tag === 'INFO') {
      const count = view.getUint32(chunk.bodyOffset, true);
      packageName = readFixedAscii(bytes, chunk.bodyOffset + 4, Math.max(0, chunk.size - 4)) || packageName;
      pos = chunk.nextOffset;
      void count;
      continue;
    }

    if (chunk.tag === 'NAME') {
      const animName = readFixedAscii(bytes, chunk.bodyOffset, chunk.size) || `Anim_${animations.length}`;
      pos = chunk.nextOffset;
      if (pos + 8 <= bytes.byteLength && readFourCC(bytes, pos) === 'DGAN') {
        const dgan = readChunkHeader(pos);
        let dpos = dgan.bodyOffset;
        const dend = Math.min(bytes.byteLength, dgan.bodyOffset + dgan.size);
        const bones: IfpBoneTrack[] = [];
        let maxTime = 0;
        let keyframeCount = 0;

        if (dpos + 8 <= dend && readFourCC(bytes, dpos) === 'INFO') {
          const dinfo = readChunkHeader(dpos);
          dpos = dinfo.nextOffset;
        }

        while (dpos + 8 <= dend) {
          const cp = readChunkHeader(dpos);
          if (cp.tag !== 'CPAN') {
            dpos = cp.nextOffset;
            continue;
          }
          let cpos = cp.bodyOffset;
          const cend = Math.min(dend, cp.bodyOffset + cp.size);
          let boneName = `Bone_${bones.length}`;
          let boneId = -1;
          let numFrames = 0;

          if (cpos + 8 <= cend && readFourCC(bytes, cpos) === 'ANIM') {
            const ah = readChunkHeader(cpos);
            boneName = readFixedAscii(bytes, ah.bodyOffset, Math.min(28, ah.size));
            if (ah.size >= 40) {
              numFrames = view.getUint32(ah.bodyOffset + 32, true);
              boneId = view.getInt32(ah.bodyOffset + 36, true);
            } else if (ah.size >= 36) {
              numFrames = view.getUint32(ah.bodyOffset + 28, true);
              boneId = view.getInt32(ah.bodyOffset + 32, true);
            }
            cpos = ah.nextOffset;
          }

          if (cpos + 8 <= cend) {
            const kf = readChunkHeader(cpos);
            const ftype: IfpFrameType = kf.tag === 'KRT0' ? 4 : kf.tag === 'KRTS' ? 5 : 3;
            const times: number[] = [];
            const quats: number[] = [];
            const trans: number[] | undefined = ftype === 4 || ftype === 5 ? [] : undefined;
            const stride = ftype === 3 ? 20 : ftype === 4 ? 32 : 44;
            const actualFrames = numFrames || Math.floor(kf.size / stride);
            for (let f = 0; f < actualFrames; f++) {
              const off = kf.bodyOffset + f * stride;
              if (off + stride > kf.bodyOffset + kf.size) break;
              const rx = view.getFloat32(off, true);
              const ry = view.getFloat32(off + 4, true);
              const rz = view.getFloat32(off + 8, true);
              const rw = view.getFloat32(off + 12, true);
              const ts = view.getFloat32(off + (stride - 4), true);
              if (ts > maxTime) maxTime = ts;
              times.push(ts);
              quats.push(rx, ry, rz, rw);
              if (trans) {
                trans.push(
                  view.getFloat32(off + 16, true),
                  view.getFloat32(off + 20, true),
                  view.getFloat32(off + 24, true),
                );
              }
            }
            keyframeCount += times.length;
            bones.push({
              name: boneName,
              boneId,
              frameType: ftype,
              times,
              quats,
              ...(trans ? { trans } : {}),
            });
          }
          dpos = cp.nextOffset;
        }

        animations.push({
          name: animName,
          duration: Number(maxTime.toFixed(4)),
          boneCount: bones.length,
          keyframeCount,
          bones,
        });
        pos = dgan.nextOffset;
        continue;
      }
    }

    pos = chunk.nextOffset;
  }

  return {
    format: 'ANPK',
    packId: fileName.replace(/\.ifp$/i, '').toLowerCase(),
    packageName,
    sourceFile: fileName,
    animationCount: animations.length,
    animations,
  };
}

export function normalizeJsonIfpPackage(raw: unknown): ParsedIfpPackage {
  const pkg = raw as ParsedIfpPackage;
  if (!pkg || !Array.isArray(pkg.animations)) {
    throw new Error('Pacote de animação JSON inválido.');
  }
  return pkg;
}
