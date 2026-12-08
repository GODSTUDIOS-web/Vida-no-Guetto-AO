"""
Blender + DragonFF batch converter for Vida no Guetto
Converts authorized GTA San Andreas .dff + .txd (+ optional .ifp) character mods
into Three.js-ready .glb files preserving skeletons, bones, materials, and textures.

Usage (Blender 3.6+ with DragonFF addon installed):
  blender --background --python tools/gta-pipeline/convert_dff_to_glb.py -- \
    --input-dir ./raw_mods \
    --output-dir ./public/assets/models
"""
import argparse
import os
import sys

try:
    import bpy
except ImportError:
    print("Execute este script dentro do Blender: blender --background --python convert_dff_to_glb.py")
    sys.exit(1)

MODELS = [
    ("girl_casual_01", "girl_casual_01.dff", "girl_casual_01.txd"),
    ("man_casual_02", "man_casual_02.dff", "man_casual_02.txd"),
]


def convert_one(model_id: str, dff_path: str, txd_path: str, out_path: str):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if not os.path.exists(dff_path):
        print(f"[SKIP] DFF não encontrado: {dff_path}")
        return

    # Requires DragonFF addon enabled in Blender
    bpy.ops.import_scene.dff(filepath=dff_path)

    # Ensure textures are packed inside the GLB
    if os.path.exists(txd_path):
        print(f"[INFO] TXD detectado: {txd_path} (vincule PNGs extraídos caso DragonFF não leia TXD diretamente)")
    bpy.ops.file.pack_all()

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_skins=True,
        export_animations=True,
        export_materials="EXPORT",
        export_yup=True,
    )
    print(f"[OK] Exportado: {out_path}")


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--input-dir", default="./raw_mods")
    parser.add_argument("--output-dir", default="./public/assets/models")
    args = parser.parse_args(argv)

    os.makedirs(args.output_dir, exist_ok=True)
    for model_id, dff_name, txd_name in MODELS:
        convert_one(
            model_id,
            os.path.join(args.input_dir, dff_name),
            os.path.join(args.input_dir, txd_name),
            os.path.join(args.output_dir, f"{model_id}.glb"),
        )


if __name__ == "__main__":
    main()
