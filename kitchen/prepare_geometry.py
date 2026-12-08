"""Export only geometry from the local Kitchen exhibit; never publish photo pixels."""
import argparse
import json
from pathlib import Path
import struct

import numpy as np
import trimesh


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input_glb", type=Path)
    parser.add_argument("output_glb", type=Path)
    args = parser.parse_args()
    source = trimesh.load_scene(args.input_glb, process=False)
    if set(source.graph.nodes_geometry) != {"Bulldozer", "Tabletop"}:
        raise ValueError("The release must have precisely two independently editable nodes.")
    public = trimesh.Scene()
    for name, c in (("Bulldozer", [180, 175, 166, 255]), ("Tabletop", [89, 101, 117, 255])):
        matrix, key = source.graph[name]
        model = source.geometry[key]
        # UV seam duplicates collapse to identical vertices. No tolerance-based
        # welding or coordinates from external geometry are used.
        idx, inverse = np.unique(model.vertices, axis=0, return_inverse=True)
        faces = inverse[model.faces]
        g = trimesh.Trimesh(vertices=idx, faces=faces, process=False)
        if name == "Bulldozer" and (not g.is_watertight or not g.is_winding_consistent):
            raise ValueError("Geometry-only export changed surface connectivity.")
        g.visual = trimesh.visual.TextureVisuals(
            material=trimesh.visual.material.PBRMaterial(name=f"{name} | Solid color",
                baseColorFactor=c, roughnessFactor=.9, metallicFactor=0.0))
        public.add_geometry(g, node_name=name, geom_name=name, transform=matrix)
    out = trimesh.exchange.gltf.export_glb(public, include_normals=True)
    _, _, _, header_len, _ = struct.unpack_from("<5I", out)
    manifest = json.loads(out[20:20+header_len])
    if (manifest.get("images") or manifest.get("textures") or any(
            "TEXCOORD_0" in p["attributes"] or "COLOR_0" in p["attributes"]
            for m in manifest["meshes"] for p in m["primitives"])):
        raise ValueError("The public GLB must not include photos, texture coordinates or captured colors.")
    args.output_glb.write_bytes(out)


if __name__ == "__main__":
    main()
