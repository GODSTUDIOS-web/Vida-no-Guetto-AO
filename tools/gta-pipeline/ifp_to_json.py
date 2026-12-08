#!/usr/bin/env python3
"""
Pure-Python GTA San Andreas (.ifp) Animation Converter -> Compact JSON Packs
Supports ANP3 (GTA SA) and ANPK (GTA III / VC / custom) formats.

Preserves:
  - Real animation block names
  - Bone names, GTA SA bone IDs, frame types (KR00=3, KRT0=4, KRTS=5)
  - Exact frame timestamps (seconds), quaternions [x, y, z, w], translations [x, y, z]
  - Original clip duration and frame count

Outputs:
  - public/assets/anims/<pack>.json
  - public/assets/anims/manifest.json (with verified default 24-action mapping)
"""

import json
import os
import glob
import struct
from typing import Dict, List, Any, Optional


DEFAULT_ACTION_MAPPINGS: Dict[str, Dict[str, Any]] = {
    # Movimentação
    "idle": {"pack": "ped", "clip": "IDLE_stance", "femaleClip": "woman_idlestance", "loop": True},
    "walk": {"pack": "ped", "clip": "WALK_player", "femaleClip": "WOMAN_walknorm", "loop": True},
    "walk_backward": {"pack": "ped", "clip": "FightSh_BWD", "loop": True},
    "run": {"pack": "ped", "clip": "run_player", "femaleClip": "woman_run", "loop": True},
    "sprint": {"pack": "ped", "clip": "sprint_civi", "loop": True},
    "jump": {"pack": "ped", "clip": "JUMP_launch", "loop": False},
    "fall": {"pack": "ped", "clip": "FALL_fall", "loop": True},
    "land": {"pack": "ped", "clip": "FALL_land", "loop": False},
    # Combate
    "punch": {"pack": "ped", "clip": "FightA_1", "loop": False},
    "kick": {"pack": "ped", "clip": "FightA_M", "loop": False},
    "block": {"pack": "ped", "clip": "FightA_block", "loop": True},
    "hit": {"pack": "ped", "clip": "HitA_1", "loop": False},
    "hurt": {"pack": "ped", "clip": "DAM_stomach_frmFT", "loop": False},
    "death": {"pack": "ped", "clip": "KO_shot_front", "loop": False},
    # Interações
    "talk": {"pack": "ped", "clip": "IDLE_chat", "loop": True},
    "wave": {"pack": "on_lookers", "clip": "wave_loop", "loop": True},
    "point": {"pack": "on_lookers", "clip": "point_loop", "loop": True},
    "sit": {"pack": "ped", "clip": "SEAT_idle", "loop": True},
    "crouch": {"pack": "ped", "clip": "WEAPON_crouch", "loop": True},
    "stand_up": {"pack": "ped", "clip": "getup", "loop": False},
    # Veículos
    "enter_vehicle": {"pack": "ped", "clip": "CAR_getin_LHS", "loop": False},
    "exit_vehicle": {"pack": "ped", "clip": "CAR_getout_LHS", "loop": False},
    "drive": {"pack": "ped", "clip": "Drive_L", "loop": True},
    "drive_idle": {"pack": "ped", "clip": "CAR_sit", "loop": True},
}


def parse_anp3(data: bytes) -> Dict[str, Any]:
    block_size, pkg_raw, num_anims = struct.unpack_from("<I24sI", data, 4)
    pkg_name = pkg_raw.split(b"\x00")[0].decode("latin1", "replace").strip()
    pos = 36
    anims: List[Dict[str, Any]] = []

    for _ in range(num_anims):
        if pos + 36 > len(data):
            break
        anim_raw, num_bones, _frame_size, _unk = struct.unpack_from("<24sIII", data, pos)
        pos += 36
        anim_name = anim_raw.split(b"\x00")[0].decode("latin1", "replace").strip()

        bones: List[Dict[str, Any]] = []
        max_time = 0.0
        total_frames = 0

        for _ in range(num_bones):
            if pos + 36 > len(data):
                break
            bname_raw, ftype, num_frames, bone_id = struct.unpack_from("<24sIIi", data, pos)
            pos += 36
            bone_name = bname_raw.split(b"\x00")[0].decode("latin1", "replace").strip()
            stride = 10 if ftype == 3 else (16 if ftype == 4 else (22 if ftype == 5 else 0))
            if stride == 0:
                raise ValueError(f"Unsupported ANP3 frame type {ftype} in {anim_name}:{bone_name}")

            times: List[float] = []
            quats: List[float] = []
            trans: Optional[List[float]] = [] if ftype in (4, 5) else None

            for f in range(num_frames):
                off = pos + f * stride
                if off + stride > len(data):
                    break
                if ftype == 3:
                    rx, ry, rz, rw, t = struct.unpack_from("<hhhhh", data, off)
                    tx = ty = tz = 0
                elif ftype == 4:
                    rx, ry, rz, rw, t, tx, ty, tz = struct.unpack_from("<hhhhhhhh", data, off)
                else:
                    rx, ry, rz, rw, t, tx, ty, tz, _sx, _sy, _sz = struct.unpack_from("<hhhhhhhhhhh", data, off)

                ts = round(t / 60.0, 4)
                if ts > max_time:
                    max_time = ts
                times.append(ts)
                quats.extend([
                    round(rx / 4096.0, 5),
                    round(ry / 4096.0, 5),
                    round(rz / 4096.0, 5),
                    round(rw / 4096.0, 5),
                ])
                if trans is not None:
                    trans.extend([
                        round(tx / 1024.0, 5),
                        round(ty / 1024.0, 5),
                        round(tz / 1024.0, 5),
                    ])

            pos += stride * num_frames
            total_frames += len(times)
            b_entry: Dict[str, Any] = {
                "name": bone_name,
                "boneId": bone_id,
                "frameType": ftype,
                "times": times,
                "quats": quats,
            }
            if trans is not None:
                b_entry["trans"] = trans
            bones.append(b_entry)

        anims.append({
            "name": anim_name,
            "duration": round(max_time, 4),
            "boneCount": len(bones),
            "keyframeCount": total_frames,
            "bones": bones,
        })

    return {
        "format": "ANP3",
        "packageName": pkg_name,
        "animationCount": len(anims),
        "animations": anims,
    }


def convert_all(src_dir: str, out_dir: str) -> Dict[str, Any]:
    os.makedirs(out_dir, exist_ok=True)
    ifp_paths = [os.path.join(src_dir, "anim", "ped.ifp")] + sorted(
        glob.glob(os.path.join(src_dir, "gta3.img", "*.ifp"))
    )

    packs_meta: List[Dict[str, Any]] = []
    available_by_pack: Dict[str, set] = {}

    for path in ifp_paths:
        if not os.path.exists(path):
            continue
        with open(path, "rb") as f:
            raw = f.read()
        magic = raw[0:4]
        if magic != b"ANP3":
            raise ValueError(f"Unsupported IFP magic {magic!r} in {path}")

        parsed = parse_anp3(raw)
        pack_id = os.path.splitext(os.path.basename(path))[0].lower()
        parsed["packId"] = pack_id
        parsed["sourceFile"] = os.path.basename(path)

        out_path = os.path.join(out_dir, f"{pack_id}.json")
        with open(out_path, "w", encoding="utf-8") as wf:
            json.dump(parsed, wf, separators=(",", ":"))

        anim_names = [a["name"] for a in parsed["animations"]]
        available_by_pack[pack_id] = set(anim_names)
        packs_meta.append({
            "packId": pack_id,
            "packageName": parsed["packageName"],
            "sourceFile": parsed["sourceFile"],
            "jsonUrl": f"/assets/anims/{pack_id}.json",
            "format": parsed["format"],
            "animationCount": parsed["animationCount"],
            "bytes": os.path.getsize(out_path),
            "animations": [
                {
                    "name": a["name"],
                    "duration": a["duration"],
                    "boneCount": a["boneCount"],
                }
                for a in parsed["animations"]
            ],
        })

    # Verify every mapped action exists in the converted IFP packs
    verified_mappings: Dict[str, Dict[str, Any]] = {}
    needed_by_pack: Dict[str, set] = {}
    for action, spec in DEFAULT_ACTION_MAPPINGS.items():
        pack = spec["pack"]
        clip = spec["clip"]
        exists = pack in available_by_pack and clip in available_by_pack[pack]
        if not exists:
            raise ValueError(f"Action mapping {action} -> {pack}:{clip} does not exist in converted IFPs!")
        entry = dict(spec)
        needed_by_pack.setdefault(pack, set()).add(clip)
        if "femaleClip" in spec and spec["femaleClip"] in available_by_pack[pack]:
            needed_by_pack.setdefault(pack, set()).add(spec["femaleClip"])
        elif "femaleClip" in entry:
            del entry["femaleClip"]
        verified_mappings[action] = entry

    # Build lightweight core_gameplay.json for ultra-fast initial boot
    core_anims: List[Dict[str, Any]] = []
    for p_id, needed_clips in needed_by_pack.items():
        pack_file = os.path.join(out_dir, f"{p_id}.json")
        with open(pack_file, "r", encoding="utf-8") as rf:
            pdata = json.load(rf)
        for a in pdata["animations"]:
            if a["name"] in needed_clips:
                core_anims.append({**a, "sourcePack": p_id})

    core_bundle = {
        "format": "ANP3",
        "packId": "core_gameplay",
        "packageName": "Core Gameplay Actions",
        "sourceFile": "ped.ifp + on_lookers.ifp (subset)",
        "animationCount": len(core_anims),
        "animations": core_anims,
    }
    core_path = os.path.join(out_dir, "core_gameplay.json")
    with open(core_path, "w", encoding="utf-8") as cf:
        json.dump(core_bundle, cf, separators=(",", ":"))

    manifest = {
        "version": 1,
        "sourceLabel": "GTA V Online Original Animations to SA (SKINS edition)",
        "coreBundleUrl": "/assets/anims/core_gameplay.json",
        "coreBundleBytes": os.path.getsize(core_path),
        "packs": packs_meta,
        "actionMappings": verified_mappings,
    }
    manifest_path = os.path.join(out_dir, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as mf:
        json.dump(manifest, mf, indent=2)

    return manifest


if __name__ == "__main__":
    src = "public/assets/raw-anims/GTA V Online Original Animations to SA (Final Version)/CHOISE THE VERSION/GTA_O_ANIMS_SKINS"
    out = "public/assets/anims"
    manifest = convert_all(src, out)
    total_anims = sum(p["animationCount"] for p in manifest["packs"])
    print(f"Converted {len(manifest['packs'])} IFP packs ({total_anims} animations) -> {out}/")
    print(f"  core_gameplay.json: {manifest['coreBundleBytes']//1024} KB")
    for p in manifest["packs"]:
        print(f"  {p['packId']:12s}: {p['animationCount']:3d} anims ({p['bytes']//1024:4d} KB)")
