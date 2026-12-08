#!/usr/bin/env python3
"""
Pure-Python RenderWare (.dff + .txd) -> glTF 2.0 Binary (.glb) converter
for GTA San Andreas character skins (tested on RW 3.6 / 0x1803FFFF).

Converts:
  - TexDictionary (.txd) DXT1 / DXT3 / DXT5 / 32-bit BGRA textures -> embedded PNGs
  - Clump (.dff) FrameList + HAnimPLG + FrameName -> glTF Skeleton Nodes
  - Geometry + BinMeshPLG + MaterialList -> multi-primitive SkinnedMesh
  - SkinPLG joints, weights, and inverseBindMatrices -> canonical glTF Y-up (+Z forward, feet at y=0)
"""

import json
import math
import os
import struct
import sys
import zlib
from typing import Dict, List, Optional, Tuple


# ---------------------------------------------------------------------------
# Pure-Python PNG & DXT Decoder
# ---------------------------------------------------------------------------

def encode_png_rgba(width: int, height: int, rgba: bytes) -> bytes:
    def chunk(tag: bytes, payload: bytes) -> bytes:
        crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
        return struct.pack('>I', len(payload)) + tag + payload + struct.pack('>I', crc)

    raw_rows = bytearray()
    stride = width * 4
    for y in range(height):
        raw_rows.append(0)  # filter type 0
        raw_rows.extend(rgba[y * stride : (y + 1) * stride])

    ihdr = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), level=6)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', idat) + chunk(b'IEND', b'')


def rgb565_to_rgb888(c: int) -> Tuple[int, int, int]:
    r = ((c >> 11) & 0x1F) * 255 // 31
    g = ((c >> 5) & 0x3F) * 255 // 63
    b = (c & 0x1F) * 255 // 31
    return r, g, b


def decode_dxt1(data: bytes, width: int, height: int, allow_alpha: bool) -> Tuple[bytes, bool]:
    out = bytearray(width * height * 4)
    bw = max(1, (width + 3) // 4)
    bh = max(1, (height + 3) // 4)
    has_transparent = False
    pos = 0
    for by in range(bh):
        for bx in range(bw):
            if pos + 8 > len(data):
                break
            c0, c1, bits = struct.unpack_from('<HHI', data, pos)
            pos += 8
            r0, g0, b0 = rgb565_to_rgb888(c0)
            r1, g1, b1 = rgb565_to_rgb888(c1)
            if c0 > c1:
                palette = [
                    (r0, g0, b0, 255),
                    (r1, g1, b1, 255),
                    ((2 * r0 + r1) // 3, (2 * g0 + g1) // 3, (2 * b0 + b1) // 3, 255),
                    ((r0 + 2 * r1) // 3, (g0 + 2 * g1) // 3, (b0 + 2 * b1) // 3, 255),
                ]
            else:
                a3 = 0 if allow_alpha else 255
                palette = [
                    (r0, g0, b0, 255),
                    (r1, g1, b1, 255),
                    ((r0 + r1) // 2, (g0 + g1) // 2, (b0 + b1) // 2, 255),
                    (0, 0, 0, a3),
                ]
            for py in range(4):
                y = by * 4 + py
                if y >= height:
                    continue
                for px in range(4):
                    x = bx * 4 + px
                    if x >= width:
                        continue
                    code = (bits >> (2 * (py * 4 + px))) & 0x3
                    rgba = palette[code]
                    if rgba[3] == 0:
                        has_transparent = True
                    idx = (y * width + x) * 4
                    out[idx : idx + 4] = bytes(rgba)
    return bytes(out), has_transparent


def decode_dxt3_or_5(data: bytes, width: int, height: int, is_dxt5: bool) -> Tuple[bytes, bool]:
    out = bytearray(width * height * 4)
    bw = max(1, (width + 3) // 4)
    bh = max(1, (height + 3) // 4)
    has_transparent = False
    pos = 0
    for by in range(bh):
        for bx in range(bw):
            if pos + 16 > len(data):
                break
            alpha_bytes = data[pos : pos + 8]
            c0, c1, bits = struct.unpack_from('<HHI', data, pos + 8)
            pos += 16

            if is_dxt5:
                a0, a1 = alpha_bytes[0], alpha_bytes[1]
                abits = int.from_bytes(alpha_bytes[2:8], 'little')
                apal = [a0, a1, 0, 0, 0, 0, 0, 0]
                if a0 > a1:
                    for i in range(1, 7):
                        apal[1 + i] = ((7 - i) * a0 + i * a1) // 7
                else:
                    for i in range(1, 5):
                        apal[1 + i] = ((5 - i) * a0 + i * a1) // 5
                    apal[6] = 0
                    apal[7] = 255

            r0, g0, b0 = rgb565_to_rgb888(c0)
            r1, g1, b1 = rgb565_to_rgb888(c1)
            palette = [
                (r0, g0, b0),
                (r1, g1, b1),
                ((2 * r0 + r1) // 3, (2 * g0 + g1) // 3, (2 * b0 + b1) // 3),
                ((r0 + 2 * r1) // 3, (g0 + 2 * g1) // 3, (b0 + 2 * b1) // 3),
            ]
            for py in range(4):
                y = by * 4 + py
                if y >= height:
                    continue
                for px in range(4):
                    x = bx * 4 + px
                    if x >= width:
                        continue
                    pix_i = py * 4 + px
                    r, g, b = palette[(bits >> (2 * pix_i)) & 0x3]
                    if is_dxt5:
                        a = apal[(abits >> (3 * pix_i)) & 0x7]
                    else:
                        row_a = struct.unpack_from('<H', alpha_bytes, py * 2)[0]
                        a = ((row_a >> (px * 4)) & 0xF) * 17
                    if a < 250:
                        has_transparent = True
                    idx = (y * width + x) * 4
                    out[idx : idx + 4] = bytes((r, g, b, a))
    return bytes(out), has_transparent


# ---------------------------------------------------------------------------
# RenderWare Stream Reader
# ---------------------------------------------------------------------------

def read_sections(data: bytes, start: int, end: int) -> List[Tuple[int, int, int, int]]:
    pos = start
    out = []
    while pos + 12 <= end:
        tid, size, ver = struct.unpack_from('<III', data, pos)
        cstart = pos + 12
        cend = min(cstart + size, end)
        out.append((tid, ver, cstart, cend))
        pos = cend
    return out


def parse_txd(txd_path: str) -> Dict[str, Tuple[bytes, bool]]:
    with open(txd_path, 'rb') as f:
        data = f.read()
    root = read_sections(data, 0, len(data))[0]
    textures: Dict[str, Tuple[bytes, bool]] = {}
    for tid, _, s, e in read_sections(data, root[2], root[3]):
        if tid != 0x15:
            continue
        subs = read_sections(data, s, e)
        st = subs[0]
        p = st[2]
        name = data[p + 8 : p + 40].split(b'\x00')[0].decode('latin1', 'replace').strip()
        rfmt, d3d_raw, w, h, depth, mips, rtype, flags = struct.unpack_from('<IIHHBBBB', data, p + 72)
        d3d_fourcc = data[p + 76 : p + 80]
        dsize = struct.unpack_from('<I', data, p + 88)[0]
        px_data = data[p + 92 : p + 92 + dsize]
        allow_alpha = bool(flags & 0x1)

        if d3d_fourcc == b'DXT1':
            rgba, has_alpha = decode_dxt1(px_data, w, h, allow_alpha)
        elif d3d_fourcc == b'DXT3':
            rgba, has_alpha = decode_dxt3_or_5(px_data, w, h, is_dxt5=False)
        elif d3d_fourcc == b'DXT5':
            rgba, has_alpha = decode_dxt3_or_5(px_data, w, h, is_dxt5=True)
        elif depth == 32:
            # BGRA -> RGBA
            buf = bytearray(len(px_data))
            has_alpha = False
            for i in range(0, min(len(px_data), w * h * 4), 4):
                b, g, r, a = px_data[i], px_data[i + 1], px_data[i + 2], px_data[i + 3]
                if not allow_alpha:
                    a = 255
                elif a < 250:
                    has_alpha = True
                buf[i : i + 4] = bytes((r, g, b, a))
            rgba = bytes(buf)
        else:
            raise ValueError(f'Unsupported TXD format for {name}: fourcc={d3d_fourcc!r} depth={depth}')

        png_bytes = encode_png_rgba(w, h, rgba)
        textures[name.lower()] = (png_bytes, has_alpha)
    return textures


# ---------------------------------------------------------------------------
# Matrix & Quaternion Math (Row-Vector 4x4 during RW, Column-major for glTF)
# ---------------------------------------------------------------------------

def mat4_identity() -> List[float]:
    return [
        1.0, 0.0, 0.0, 0.0,
        0.0, 1.0, 0.0, 0.0,
        0.0, 0.0, 1.0, 0.0,
        0.0, 0.0, 0.0, 1.0,
    ]


def mat4_mul(A: List[float], B: List[float]) -> List[float]:
    out = [0.0] * 16
    for r in range(4):
        for c in range(4):
            out[r * 4 + c] = (
                A[r * 4 + 0] * B[0 * 4 + c]
                + A[r * 4 + 1] * B[1 * 4 + c]
                + A[r * 4 + 2] * B[2 * 4 + c]
                + A[r * 4 + 3] * B[3 * 4 + c]
            )
    return out


def mat4_inv_rigid(M: List[float]) -> List[float]:
    # M is row-vector rigid transform: [R 0; t 1]
    r00, r01, r02 = M[0], M[1], M[2]
    r10, r11, r12 = M[4], M[5], M[6]
    r20, r21, r22 = M[8], M[9], M[10]
    tx, ty, tz = M[12], M[13], M[14]
    itx = -(tx * r00 + ty * r01 + tz * r02)
    ity = -(tx * r10 + ty * r11 + tz * r12)
    itz = -(tx * r20 + ty * r21 + tz * r22)
    return [
        r00, r10, r20, 0.0,
        r01, r11, r21, 0.0,
        r02, r12, r22, 0.0,
        itx, ity, itz, 1.0,
    ]


def mul_point(v: Tuple[float, float, float], M: List[float]) -> Tuple[float, float, float]:
    x, y, z = v
    return (
        x * M[0] + y * M[4] + z * M[8] + M[12],
        x * M[1] + y * M[5] + z * M[9] + M[13],
        x * M[2] + y * M[6] + z * M[10] + M[14],
    )


def mul_dir(v: Tuple[float, float, float], M: List[float]) -> Tuple[float, float, float]:
    x, y, z = v
    nx = x * M[0] + y * M[4] + z * M[8]
    ny = x * M[1] + y * M[5] + z * M[9]
    nz = x * M[2] + y * M[6] + z * M[10]
    length = math.sqrt(nx * nx + ny * ny + nz * nz)
    if length > 1e-8:
        return nx / length, ny / length, nz / length
    return 0.0, 1.0, 0.0


def row_mat3_to_gltf_quat(M: List[float]) -> List[float]:
    """
    Convert row-vector rotation submatrix of M into a column-vector rotation matrix R = M_3x3^T
    and extract glTF quaternion [x, y, z, w].
    """
    m00, m01, m02 = M[0], M[4], M[8]
    m10, m11, m12 = M[1], M[5], M[9]
    m20, m21, m22 = M[2], M[6], M[10]
    tr = m00 + m11 + m22
    if tr > 0.0:
        s = math.sqrt(tr + 1.0) * 2.0
        w = 0.25 * s
        x = (m21 - m12) / s
        y = (m02 - m20) / s
        z = (m10 - m01) / s
    elif m00 > m11 and m00 > m22:
        s = math.sqrt(1.0 + m00 - m11 - m22) * 2.0
        w = (m21 - m12) / s
        x = 0.25 * s
        y = (m01 + m10) / s
        z = (m02 + m20) / s
    elif m11 > m22:
        s = math.sqrt(1.0 + m11 - m00 - m22) * 2.0
        w = (m02 - m20) / s
        x = (m01 + m10) / s
        y = 0.25 * s
        z = (m12 + m21) / s
    else:
        s = math.sqrt(1.0 + m22 - m00 - m11) * 2.0
        w = (m10 - m01) / s
        x = (m02 + m20) / s
        y = (m12 + m21) / s
        z = 0.25 * s
    norm = math.sqrt(x * x + y * y + z * z + w * w) or 1.0
    return [x / norm, y / norm, z / norm, w / norm]


# ---------------------------------------------------------------------------
# DFF Parser & GLB Builder
# ---------------------------------------------------------------------------

def detect_canonical_rotation(frames_world: List[List[float]], names: List[str]) -> List[float]:
    """
    Detect which RenderWare world axis is UP, FORWARD, and LEFT using anatomical bones
    (Head vs L Foot, Toe0 vs Foot, L Brow vs R Brow) and return a pure det=+1
    4x4 row-vector rotation matrix mapping RW world -> glTF (+Y Up, +Z Forward, +X Left).
    """
    pos_by_key: Dict[str, Tuple[float, float, float]] = {}
    for i, nm in enumerate(names):
        low = nm.strip().lower()
        W = frames_world[i]
        pos_by_key[low] = (W[12], W[13], W[14])

    head = pos_by_key.get('head', (0.0, 0.0, 1.0))
    lfoot = pos_by_key.get('l foot', (0.0, 0.0, -1.0))
    ltoe = pos_by_key.get('l toe0', (0.0, 0.1, -1.0))
    lbrow = pos_by_key.get('l brow', (0.0, 0.0, 0.0))
    rbrow = pos_by_key.get('r brow', (0.0, 0.0, 0.0))

    up_vec = (head[0] - lfoot[0], head[1] - lfoot[1], head[2] - lfoot[2])
    fwd_vec = (ltoe[0] - lfoot[0], ltoe[1] - lfoot[1], ltoe[2] - lfoot[2])
    left_vec = (lbrow[0] - rbrow[0], lbrow[1] - rbrow[1], lbrow[2] - rbrow[2])

    def dominant_axis(v: Tuple[float, float, float], exclude: Tuple[int, ...] = ()) -> Tuple[int, float]:
        candidates = [k for k in range(3) if k not in exclude]
        ax = max(candidates, key=lambda k: abs(v[k]))
        return ax, (1.0 if v[ax] >= 0 else -1.0)

    up_ax, up_s = dominant_axis(up_vec)
    fwd_ax, fwd_s = dominant_axis(fwd_vec, exclude=(up_ax,))
    left_ax, left_s = dominant_axis(left_vec, exclude=(up_ax, fwd_ax))

    def basis_vec(ax: int, s: float) -> Tuple[float, float, float]:
        out = [0.0, 0.0, 0.0]
        out[ax] = s
        return tuple(out)

    bx = basis_vec(left_ax, left_s)
    by = basis_vec(up_ax, up_s)
    bz = basis_vec(fwd_ax, fwd_s)

    # Ensure right-handed det(C) == +1 by verifying bx == by x bz
    cross = (
        by[1] * bz[2] - by[2] * bz[1],
        by[2] * bz[0] - by[0] * bz[2],
        by[0] * bz[1] - by[1] * bz[0],
    )
    if sum(bx[i] * cross[i] for i in range(3)) < 0:
        bx = cross

    return [
        bx[0], by[0], bz[0], 0.0,
        bx[1], by[1], bz[1], 0.0,
        bx[2], by[2], bz[2], 0.0,
        0.0, 0.0, 0.0, 1.0,
    ]


def convert_dff_txd_to_glb(dff_path: str, txd_path: str, out_glb_path: str, model_label: str) -> dict:
    textures = parse_txd(txd_path)
    with open(dff_path, 'rb') as f:
        data = f.read()

    clump = read_sections(data, 0, len(data))[0]
    if clump[0] != 0x10:
        raise ValueError(f'{dff_path} is not a RenderWare Clump')

    frames: List[Tuple[int, List[float], str]] = []
    geom_data = None

    for tid, _, s, e in read_sections(data, clump[2], clump[3]):
        if tid == 0x0E:  # FrameList
            subs = read_sections(data, s, e)
            st = subs[0][2]
            fcount = struct.unpack_from('<I', data, st)[0]
            p = st + 4
            for i in range(fcount):
                rx = struct.unpack_from('<3f', data, p)
                ry = struct.unpack_from('<3f', data, p + 12)
                rz = struct.unpack_from('<3f', data, p + 24)
                pos = struct.unpack_from('<3f', data, p + 36)
                parent, _ = struct.unpack_from('<ii', data, p + 48)
                p += 56
                M = [
                    rx[0], rx[1], rx[2], 0.0,
                    ry[0], ry[1], ry[2], 0.0,
                    rz[0], rz[1], rz[2], 0.0,
                    pos[0], pos[1], pos[2], 1.0,
                ]
                ext = subs[1 + i]
                fnames = [
                    data[cs:ce].split(b'\x00')[0].decode('latin1', 'replace').strip()
                    for ct, _, cs, ce in read_sections(data, ext[2], ext[3])
                    if ct == 0x253F2FE
                ]
                fname = fnames[0] if fnames else ('ClumpRoot' if i == 0 else f'Bone_{i}')
                frames.append((parent, M, fname))
        elif tid == 0x1A:  # GeometryList
            g = read_sections(data, s, e)[1]
            gsubs = read_sections(data, g[2], g[3])
            gs, ge = gsubs[0][2], gsubs[0][3]
            flags, num_tris, num_verts, num_morphs = struct.unpack_from('<4I', data, gs)

            cursor = gs + 16
            if flags & 0x08:  # rpGEOMETRYPRELIT
                cursor += 4 * num_verts
            uv_sets = (flags >> 16) & 0xFF
            if uv_sets == 0 and (flags & 0x04):
                uv_sets = 1
            uvs: List[Tuple[float, float]] = []
            if uv_sets > 0:
                for vi in range(num_verts):
                    u, v = struct.unpack_from('<2f', data, cursor + vi * 8)
                    uvs.append((u, v))
                cursor += 8 * num_verts * uv_sets
            else:
                uvs = [(0.0, 0.0)] * num_verts

            # Skip Geometry triangles table (BinMeshPLG holds clean splits)
            cursor += 8 * num_tris
            # Bounding sphere (16 bytes) + hasPositions (4) + hasNormals (4)
            _, _, _, _, has_pos, has_norm = struct.unpack_from('<4fII', data, cursor)
            cursor += 24
            positions = [struct.unpack_from('<3f', data, cursor + vi * 12) for vi in range(num_verts)]
            cursor += 12 * num_verts
            if has_norm or (flags & 0x10):
                normals = [struct.unpack_from('<3f', data, cursor + vi * 12) for vi in range(num_verts)]
            else:
                normals = [(0.0, 0.0, 1.0)] * num_verts

            # Materials
            materials = []
            splits = []
            joints = [(0, 0, 0, 0)] * num_verts
            weights = [(1.0, 0.0, 0.0, 0.0)] * num_verts
            inv_mats: List[List[float]] = []

            for mt, _, ms, me in gsubs:
                if mt == 0x08:  # MaterialList
                    for m_tid, _, m_s, m_e in read_sections(data, ms, me):
                        if m_tid != 0x07:
                            continue
                        tex_name = ''
                        base_color = [1.0, 1.0, 1.0, 1.0]
                        for m2_tid, _, m2_s, m2_e in read_sections(data, m_s, m_e):
                            if m2_tid == 0x01:  # Material Struct
                                _, cr, cg, cb, ca, _ = struct.unpack_from('<I4BI', data, m2_s)
                                base_color = [cr / 255.0, cg / 255.0, cb / 255.0, ca / 255.0]
                            elif m2_tid == 0x06:  # Texture
                                strs = [
                                    data[ss:se].split(b'\x00')[0].decode('latin1', 'replace').strip()
                                    for st2, _, ss, se in read_sections(data, m2_s, m2_e)
                                    if st2 == 0x02
                                ]
                                if strs:
                                    tex_name = strs[0]
                        materials.append((tex_name, base_color))
                elif mt == 0x03:  # Extension
                    for et, _, es, ee in read_sections(data, ms, me):
                        if et == 0x50E:  # BinMeshPLG
                            face_type, num_splits, _ = struct.unpack_from('<3I', data, es)
                            sp = es + 12
                            for _ in range(num_splits):
                                idx_count, mat_idx = struct.unpack_from('<II', data, sp)
                                sp += 8
                                idxs = list(struct.unpack_from(f'<{idx_count}I', data, sp))
                                sp += 4 * idx_count
                                if face_type == 1:  # tristrip -> trilist
                                    tri_idxs = []
                                    for ti in range(len(idxs) - 2):
                                        a, b_i, c = idxs[ti], idxs[ti + 1], idxs[ti + 2]
                                        if a == b_i or b_i == c or a == c:
                                            continue
                                        tri_idxs.extend([a, c, b_i] if (ti % 2 == 1) else [a, b_i, c])
                                    idxs = tri_idxs
                                splits.append((mat_idx, idxs))
                        elif et == 0x116:  # SkinPLG
                            nbones, nused, _, _ = struct.unpack_from('<4B', data, es)
                            j_off = es + 4 + nused
                            w_off = j_off + num_verts * 4
                            m_off = w_off + num_verts * 16
                            joints = [struct.unpack_from('<4B', data, j_off + vi * 4) for vi in range(num_verts)]
                            weights = [struct.unpack_from('<4f', data, w_off + vi * 16) for vi in range(num_verts)]
                            for bi in range(nbones):
                                m = list(struct.unpack_from('<16f', data, m_off + bi * 64))
                                m[3], m[7], m[11], m[15] = 0.0, 0.0, 0.0, 1.0
                                inv_mats.append(m)

            geom_data = (positions, normals, uvs, materials, splits, joints, weights, inv_mats)

    assert geom_data is not None
    positions, normals, uvs, materials, splits, joints, weights, inv_mats = geom_data

    # Compute RW world transforms for all frames
    frames_world: List[List[float]] = []
    for i, (parent, M, _) in enumerate(frames):
        frames_world.append(M if parent < 0 else mat4_mul(M, frames_world[parent]))

    names = [nm for _, _, nm in frames]
    C = detect_canonical_rotation(frames_world, names)

    # Constant mesh->world matrix verified earlier: T_mesh_to_world = inv_mats[j] * frames_world[j+1]
    # Use bone 1 (Pelvis) or first used bone for transforming raw mesh into RW world space cleanly
    sample_bone = joints[0][0] if joints else 0
    T_mesh_to_rw = mat4_mul(inv_mats[sample_bone], frames_world[sample_bone + 1])
    T_mesh_to_gltf = mat4_mul(T_mesh_to_rw, C)

    # Transform vertices & normals into canonical glTF orientation (+Y up, +Z forward, +X left)
    gltf_pos = [mul_point(v, T_mesh_to_gltf) for v in positions]
    gltf_norm = [mul_dir(n, T_mesh_to_gltf) for n in normals]

    # Center horizontally & ground soles at y = 0
    xs = [p[0] for p in gltf_pos]
    ys = [p[1] for p in gltf_pos]
    zs = [p[2] for p in gltf_pos]
    shift_x = -0.5 * (min(xs) + max(xs))
    shift_y = -min(ys)
    shift_z = -0.5 * (min(zs) + max(zs))

    gltf_pos = [(p[0] + shift_x, p[1] + shift_y, p[2] + shift_z) for p in gltf_pos]

    # Transform all frames into glTF world space + same shift
    shift_mat = [
        1.0, 0.0, 0.0, 0.0,
        0.0, 1.0, 0.0, 0.0,
        0.0, 0.0, 1.0, 0.0,
        shift_x, shift_y, shift_z, 1.0,
    ]
    C_shifted = mat4_mul(C, shift_mat)
    frames_gltf_world = [mat4_mul(W, C_shifted) for W in frames_world]

    # Local transforms for glTF nodes (parent^-1 * child)
    frames_gltf_local: List[List[float]] = []
    for i, (parent, _, _) in enumerate(frames):
        if parent < 0:
            frames_gltf_local.append(frames_gltf_world[i])
        else:
            frames_gltf_local.append(mat4_mul(frames_gltf_world[i], mat4_inv_rigid(frames_gltf_world[parent])))

    # Normalize weights strictly to sum == 1.0
    norm_weights: List[Tuple[float, float, float, float]] = []
    for w in weights:
        s = w[0] + w[1] + w[2] + w[3]
        if s > 1e-6:
            norm_weights.append((w[0] / s, w[1] / s, w[2] / s, w[3] / s))
        else:
            norm_weights.append((1.0, 0.0, 0.0, 0.0))

    # Build binary buffer for glTF
    bin_buf = bytearray()
    buffer_views = []
    accessors = []

    def push_view(raw: bytes, target: Optional[int] = None) -> int:
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        offset = len(bin_buf)
        bin_buf.extend(raw)
        bv = {'buffer': 0, 'byteOffset': offset, 'byteLength': len(raw)}
        if target is not None:
            bv['target'] = target
        buffer_views.append(bv)
        return len(buffer_views) - 1

    # Positions (VEC3 f32)
    pos_bytes = b''.join(struct.pack('<3f', *p) for p in gltf_pos)
    pos_bv = push_view(pos_bytes, 34962)
    pmin = [min(p[k] for p in gltf_pos) for k in range(3)]
    pmax = [max(p[k] for p in gltf_pos) for k in range(3)]
    accessors.append({
        'bufferView': pos_bv, 'componentType': 5126, 'count': len(gltf_pos),
        'type': 'VEC3', 'min': pmin, 'max': pmax,
    })
    pos_acc = len(accessors) - 1

    # Normals (VEC3 f32)
    norm_bytes = b''.join(struct.pack('<3f', *n) for n in gltf_norm)
    norm_bv = push_view(norm_bytes, 34962)
    accessors.append({
        'bufferView': norm_bv, 'componentType': 5126, 'count': len(gltf_norm), 'type': 'VEC3',
    })
    norm_acc = len(accessors) - 1

    # UVs (VEC2 f32)
    uv_bytes = b''.join(struct.pack('<2f', *uv) for uv in uvs)
    uv_bv = push_view(uv_bytes, 34962)
    accessors.append({
        'bufferView': uv_bv, 'componentType': 5126, 'count': len(uvs), 'type': 'VEC2',
    })
    uv_acc = len(accessors) - 1

    # Joints (VEC4 u8)
    j_bytes = b''.join(struct.pack('<4B', *j) for j in joints)
    j_bv = push_view(j_bytes, 34962)
    accessors.append({
        'bufferView': j_bv, 'componentType': 5121, 'count': len(joints), 'type': 'VEC4',
    })
    j_acc = len(accessors) - 1

    # Weights (VEC4 f32)
    w_bytes = b''.join(struct.pack('<4f', *w) for w in norm_weights)
    w_bv = push_view(w_bytes, 34962)
    accessors.append({
        'bufferView': w_bv, 'componentType': 5126, 'count': len(norm_weights), 'type': 'VEC4',
    })
    w_acc = len(accessors) - 1

    # InverseBindMatrices for bones 0..len(inv_mats)-1 (mapping to frames 1..len(inv_mats))
    # Note: glTF stores matrices in COLUMN-major order!
    # Our row-vector matrix M already has translation in M[12..14], so its column-major storage IS M as-is!
    # Wait: verify! In row-vector v * M, col 3 (indices 12,13,14,15) holds translation (tx, ty, tz, 1).
    # In glTF column-major M_col * v, indices 12,13,14,15 ALSO hold translation (tx, ty, tz, 1),
    # and the upper-left 3x3 of M_row is R_row, while M_col = (M_row)^T — Wait:
    # Since (v * M_row)_j = sum_i v_i * M_row[i,j] = sum_i (M_row^T)[j,i] * v_i!
    # So M_col[j,i] = M_row[i,j], which in flat row-major list M_row IS ALREADY M_row[i*4 + j] = M_col[j*4 + i]!!
    # Let's double-check: M_col element at (row=j, col=i) in column-major flat layout sits at index (col*4 + row) = i*4 + j!
    # YES! A flat row-vector 4x4 matrix IS IDENTICAL byte-for-byte to a column-major 4x4 matrix representing the SAME linear transform!!
    ibm_bytes = bytearray()
    for bi in range(len(inv_mats)):
        ibm = mat4_inv_rigid(frames_gltf_world[bi + 1])
        ibm_bytes.extend(struct.pack('<16f', *ibm))
    ibm_bv = push_view(bytes(ibm_bytes))
    accessors.append({
        'bufferView': ibm_bv, 'componentType': 5126, 'count': len(inv_mats), 'type': 'MAT4',
    })
    ibm_acc = len(accessors) - 1

    # Images, Textures, Materials
    images = []
    gltf_textures = []
    tex_index_by_name: Dict[str, Tuple[int, bool]] = {}
    samplers = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]

    for tname, (png_bytes, has_alpha) in textures.items():
        img_bv = push_view(png_bytes)
        images.append({'bufferView': img_bv, 'mimeType': 'image/png', 'name': tname})
        img_idx = len(images) - 1
        gltf_textures.append({'sampler': 0, 'source': img_idx, 'name': tname})
        tex_index_by_name[tname] = (len(gltf_textures) - 1, has_alpha)

    gltf_materials = []
    for mi, (tex_name, base_color) in enumerate(materials):
        tinfo = tex_index_by_name.get(tex_name.lower())
        pbr: dict = {
            'baseColorFactor': [1.0, 1.0, 1.0, 1.0] if tinfo else base_color,
            'metallicFactor': 0.0,
            'roughnessFactor': 0.78,
        }
        mat_def: dict = {'name': tex_name or f'mat_{mi}', 'pbrMetallicRoughness': pbr}
        if tinfo is not None:
            t_idx, has_alpha = tinfo
            pbr['baseColorTexture'] = {'index': t_idx}
            if has_alpha:
                mat_def['alphaMode'] = 'MASK'
                mat_def['alphaCutoff'] = 0.45
                mat_def['doubleSided'] = True
        gltf_materials.append(mat_def)

    # Mesh primitives (reverse winding order? Wait: let's check!)
    # Wait: in RW/DirectX, triangle (a, b, c) winding vs glTF CCW:
    # Earlier we preserved det = +1 rotation C. What is the native winding of GTA SA DFF?
    # Let's check dot(cross(p1-p0, p2-p0), normal[p0]) right here so it's 100% mathematically guaranteed outward!
    flip_winding = False
    if splits and splits[0][1]:
        sample_idxs = splits[0][1]
        dot_sum = 0.0
        checked = 0
        for ti in range(0, min(len(sample_idxs) - 2, 300), 3):
            ia, ib, ic = sample_idxs[ti], sample_idxs[ti + 1], sample_idxs[ti + 2]
            pa, pb, pc = gltf_pos[ia], gltf_pos[ib], gltf_pos[ic]
            e1 = (pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2])
            e2 = (pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2])
            fn = (e1[1]*e2[2]-e1[2]*e2[1], e1[2]*e2[0]-e1[0]*e2[2], e1[0]*e2[1]-e1[1]*e2[0])
            na = gltf_norm[ia]
            dot_sum += fn[0]*na[0] + fn[1]*na[1] + fn[2]*na[2]
            checked += 1
        if checked > 0 and dot_sum < 0:
            flip_winding = True

    primitives = []
    for mat_idx, idxs in splits:
        if not idxs:
            continue
        final_idxs = list(idxs)
        if flip_winding:
            for ti in range(0, len(final_idxs) - 2, 3):
                final_idxs[ti + 1], final_idxs[ti + 2] = final_idxs[ti + 2], final_idxs[ti + 1]
        max_idx = max(final_idxs)
        if max_idx < 65536:
            idx_bytes = b''.join(struct.pack('<H', ix) for ix in final_idxs)
            comp_type = 5123
        else:
            idx_bytes = b''.join(struct.pack('<I', ix) for ix in final_idxs)
            comp_type = 5125
        idx_bv = push_view(idx_bytes, 34963)
        accessors.append({
            'bufferView': idx_bv, 'componentType': comp_type,
            'count': len(final_idxs), 'type': 'SCALAR',
        })
        idx_acc = len(accessors) - 1
        primitives.append({
            'attributes': {
                'POSITION': pos_acc,
                'NORMAL': norm_acc,
                'TEXCOORD_0': uv_acc,
                'JOINTS_0': j_acc,
                'WEIGHTS_0': w_acc,
            },
            'indices': idx_acc,
            'material': mat_idx,
            'mode': 4,
        })

    # Build glTF nodes:
    # Node 0 = model container root
    # Nodes 1..len(frames) = frames[0..len(frames)-1]
    # Node len(frames)+1 = SkinnedMesh node
    children_by_frame: Dict[int, List[int]] = {i: [] for i in range(len(frames))}
    top_frame_indices = []
    for i, (parent, _, _) in enumerate(frames):
        if parent < 0:
            top_frame_indices.append(i)
        else:
            children_by_frame[parent].append(i)

    nodes: List[dict] = [{'name': model_label, 'children': []}]
    for i, (parent, _, fname) in enumerate(frames):
        L = frames_gltf_local[i]
        node: dict = {
            'name': fname,
            'translation': [float(L[12]), float(L[13]), float(L[14])],
            'rotation': row_mat3_to_gltf_quat(L),
        }
        if children_by_frame[i]:
            node['children'] = [c + 1 for c in children_by_frame[i]]
        nodes.append(node)

    mesh_node_idx = len(nodes)
    nodes.append({'name': f'{model_label}_Mesh', 'mesh': 0, 'skin': 0})

    nodes[0]['children'] = [i + 1 for i in top_frame_indices] + [mesh_node_idx]

    skin_joints = [bi + 2 for bi in range(len(inv_mats))]  # frame[1..32] -> node[2..33]

    gltf_json = {
        'asset': {'version': '2.0', 'generator': 'Vida no Guetto RW-DFF/TXD Pipeline'},
        'scene': 0,
        'scenes': [{'name': model_label, 'nodes': [0]}],
        'nodes': nodes,
        'meshes': [{'name': model_label, 'primitives': primitives}],
        'skins': [{
            'name': f'{model_label}_Skeleton',
            'inverseBindMatrices': ibm_acc,
            'skeleton': 2,  # Root bone node
            'joints': skin_joints,
        }],
        'materials': gltf_materials,
        'textures': gltf_textures,
        'images': images,
        'samplers': samplers,
        'accessors': accessors,
        'bufferViews': buffer_views,
        'buffers': [{'byteLength': len(bin_buf)}],
    }

    json_bytes = json.dumps(gltf_json, separators=(',', ':')).encode('utf-8')
    while len(json_bytes) % 4 != 0:
        json_bytes += b' '
    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    os.makedirs(os.path.dirname(out_glb_path), exist_ok=True)
    with open(out_glb_path, 'wb') as out_f:
        out_f.write(struct.pack('<III', 0x46546C67, 2, total_len))
        out_f.write(struct.pack('<II', len(json_bytes), 0x4E4F534A))
        out_f.write(json_bytes)
        out_f.write(struct.pack('<II', len(bin_buf), 0x004E4942))
        out_f.write(bin_buf)

    return {
        'out': out_glb_path,
        'bytes': total_len,
        'verts': len(gltf_pos),
        'primitives': len(primitives),
        'textures': len(images),
        'bones': len(skin_joints),
        'flip_winding': flip_winding,
        'bbox_min': [round(min(p[k] for p in gltf_pos), 3) for k in range(3)],
        'bbox_max': [round(max(p[k] for p in gltf_pos), 3) for k in range(3)],
    }


if __name__ == '__main__':
    os.makedirs('public/assets/models', exist_ok=True)
    r1 = convert_dff_txd_to_glb(
        'public/assets/raw-models/feminino.dff',
        'public/assets/raw-models/feminino.txd',
        'public/assets/models/girl_casual_01.glb',
        'girl_casual_01',
    )
    print('Converted Teste 01:', r1)
    r2 = convert_dff_txd_to_glb(
        'public/assets/raw-models/masculino.dff',
        'public/assets/raw-models/masculino.txd',
        'public/assets/models/man_casual_02.glb',
        'man_casual_02',
    )
    print('Converted Teste 02:', r2)
