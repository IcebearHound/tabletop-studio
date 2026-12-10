"""Recolor the local Kitchen reconstruction without embedding any source photographs."""
import argparse
from io import BytesIO
import json
from pathlib import Path
import struct

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


ORIGIN = "https://jonbarron.info/mipnerf360/"
TERMS = "https://smerf-3d.github.io/#data"
LICENSE = "https://creativecommons.org/licenses/by/4.0/"
AUTHORS = "Jonathan T. Barron, Ben Mildenhall, Dor Verbin, Pratul P. Srinivasan, Peter Hedman"
CHANGES = "Course reconstruction; resynthesized color and PBR surface maps; procedural tabletop."
USAGE = "仅作计算机图形学课程作业 · 非商业展示 / Non-commercial coursework demonstration"


def glb(path):
    data = path.read_bytes()
    magic, version, total, size, kind = struct.unpack_from("<4sIII4s", data)
    if (magic, version, total, kind) != (b"glTF", 2, len(data), b"JSON"):
        raise ValueError("Expected a self-contained glTF 2.0 binary file")
    nbytes, kind = struct.unpack_from("<I4s", data, 20 + size)
    if kind != b"BIN\0" or 28 + size + nbytes != total:
        raise ValueError("Expected a single embedded binary chunk")
    return json.loads(data[20:20 + size]), memoryview(data)[28 + size:]


ATLAS_SIZE = 2048


def vehicle_maps(reference, blade_uv):
    """Use the local atlas only to estimate weights for four authored finishes."""
    rgb = np.asarray(reference.convert("RGB").resize((ATLAS_SIZE, ATLAS_SIZE), Image.Resampling.LANCZOS),
                     dtype=np.int16)
    r, g, b = rgb.transpose(2, 0, 1)
    def weight(signal, lo, hi):
        return np.clip((signal - lo) / (hi - lo), 0, 1).astype(np.float32)

    yellow = weight(g - b, 12, 42) * weight(g, 46, 93) * weight(g - .46 * r, 0, 18)
    # Suppress isolated reflections on charcoal rubber without turning warm shadows gray.
    coverage = Image.fromarray(np.uint8(yellow * 255)).filter(ImageFilter.MedianFilter(5))
    yellow *= .2 + .8 * weight(np.asarray(coverage, dtype=np.float32), 0, 160)
    red = weight(r - g, 30, 62) * weight(r - 1.65 * g, 0, 24) * weight(r - 1.65 * b, 0, 24)
    # The red table mat reflected in the yellow blade; keep red for actual accents.
    blade = np.asarray(blade_uv, dtype=bool)
    yellow[blade] = np.maximum(yellow[blade], red[blade])
    red[blade] = 0
    gray = weight(.25 * r + .50 * g + .25 * b, 46, 123)
    # Quantized masks keep the blend stable and discard source photograph pixels.
    yellow, red, gray = (np.round(m * 12) / 12 for m in (yellow, red, gray))
    weights = np.stack(((1-yellow)*(1-red)*(1-gray), yellow*(1-red),
                        (1-yellow)*(1-red)*gray, red), axis=-1)
    # Charcoal track, molded yellow plastic, satin gray hardware, red cap.
    palette = np.float32([[33, 39, 46], [235, 161, 22], [122, 135, 147], [180, 38, 32]])
    roughness = np.float32([225, 130, 140, 117])
    metalness = np.float32([0, 0, 68, 0])
    rng = np.random.default_rng(264)
    tooth = rng.integers(-1, 2, yellow.shape, dtype=np.int16)
    color = np.uint8(np.rint(weights @ palette + tooth[..., None]))
    orm = np.empty_like(color)
    orm[..., 0] = 255
    orm[..., 1] = np.rint(weights @ roughness + tooth)
    orm[..., 2] = np.rint(weights @ metalness)
    return color, orm


def tabletop_map():
    # A quiet graphite weave behind the vehicle. No tabletop photo is opened.
    u, v = np.meshgrid(np.arange(1024), np.arange(1024))
    warp = np.cos(u * np.pi / 3) * (1 + .35 * np.cos(v * np.pi / 3))
    weft = np.sin(v * np.pi / 3) * (1 - .35 * np.cos(u * np.pi / 3))
    texture = np.round(2.5 * (warp + weft))
    return np.uint8(np.array([44, 53, 62]) + texture[..., None])


def export(source_path, output_path):
    src, payload = glb(source_path)
    if {n["name"] for n in src["nodes"]} != {"Bulldozer", "Tabletop"}:
        raise ValueError("Expected the two editable Kitchen mesh nodes")
    original = [p for m in src["meshes"] for p in m["primitives"]]
    if len(original) != 2 or any(set(p["attributes"]) != {"POSITION", "NORMAL", "TEXCOORD_0"}
                                  or p.get("mode", 4) != 4 for p in original):
        raise ValueError("Expected a triangle primitive with position, UV and normal for each node")

    # Whitelist geometry, transforms, and newly generated maps. No source image,
    # material, extension, metadata, or unused bytes are copied to the output.
    doc = {k: src[k] for k in ("scene", "scenes", "nodes")}
    doc["asset"] = {"version": "2.0", "generator": "Tabletop Studio course materials",
                    "copyright": f"Mip-NeRF 360 (Kitchen), {AUTHORS} (CVPR 2022), CC BY 4.0",
                    "extras": {"source": ORIGIN, "licenseStatement": TERMS, "license": LICENSE,
                               "modifications": CHANGES, "presentation": USAGE}}
    for key in ("meshes", "bufferViews", "accessors", "images", "textures", "materials"):
        doc[key] = []
    binary = bytearray()

    def add_view(raw, *, target=None):
        binary.extend(b"\0" * (-len(binary) % 4))
        view = {"buffer": 0, "byteOffset": len(binary), "byteLength": len(raw)}
        if target is not None:
            view["target"] = target
        binary.extend(raw)
        doc["bufferViews"].append(view)
        return len(doc["bufferViews"]) - 1

    def view_bytes(index):
        view = src["bufferViews"][index]
        start = view.get("byteOffset", 0)
        return payload[start:start + view["byteLength"]]

    def array(index, width):
        a = src["accessors"][index]
        dtype = {5125: "<u4", 5126: "<f4"}[a["componentType"]]
        return np.frombuffer(view_bytes(a["bufferView"]), dtype=dtype,
                             offset=a.get("byteOffset", 0),
                             count=a["count"] * {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[a["type"]]
                             ).reshape(-1, width)

    def blade_uv_mask(primitive):
        # Select the reconstructed scoop by height and forward distance in this scene.
        attr = primitive["attributes"]
        position = array(attr["POSITION"], 3)
        uv = array(attr["TEXCOORD_0"], 2)
        faces = array(primitive["indices"], 3)
        offset = next(n["matrix"][12:15] for n in src["nodes"] if n["name"] == "Bulldozer")
        x, y, z = (position[faces].mean(axis=1) + offset).T
        blade = (y < .17) & (.731 * x + .682 * z > .32)
        mask = Image.new("L", (ATLAS_SIZE, ATLAS_SIZE))
        draw = ImageDraw.Draw(mask)
        for triangle in (uv[faces[blade]] * ATLAS_SIZE).tolist():
            draw.polygon([tuple(corner) for corner in triangle], fill=255)
        # Extend into nearby atlas padding for bilinear and mip sampling at seams.
        return mask.filter(ImageFilter.MaxFilter(3))

    def accessor(index, target):
        attr = dict(src["accessors"][index])
        old_view = attr["bufferView"]
        attr["bufferView"] = add_view(view_bytes(old_view), target=target)
        if "byteStride" in src["bufferViews"][old_view]:
            doc["bufferViews"][-1]["byteStride"] = src["bufferViews"][old_view]["byteStride"]
        doc["accessors"].append(attr)
        return len(doc["accessors"]) - 1

    def texture(pixels, name):
        png = BytesIO()
        Image.fromarray(pixels).save(png, format="PNG", compress_level=6)
        view = add_view(png.getvalue())
        doc["images"].append({"bufferView": view, "mimeType": "image/png", "name": name})
        doc["textures"].append({"source": len(doc["images"]) - 1})
        return {"index": len(doc["textures"]) - 1}

    for old_mesh in src["meshes"]:
        name = old_mesh["name"]
        old = old_mesh["primitives"][0]
        new = {"attributes": {k: accessor(i, 34962) for k, i in old["attributes"].items()},
               "indices": accessor(old["indices"], 34963), "mode": 4,
               "material": len(doc["materials"])}
        doc["meshes"].append({"name": name, "primitives": [new]})
        if name == "Bulldozer":
            old_tex = src["materials"][old["material"]]["pbrMetallicRoughness"]["baseColorTexture"]
            old_img = src["images"][src["textures"][old_tex["index"]]["source"]]
            with Image.open(BytesIO(view_bytes(old_img["bufferView"]))) as reference:
                color, orm = vehicle_maps(reference, blade_uv_mask(old))
            pbr = {"baseColorTexture": texture(color, "Course palette"),
                   "metallicRoughnessTexture": texture(orm, "Surface roughness and metalness"),
                   "roughnessFactor": 1, "metallicFactor": 1}
            finish = "Four finishes | Molded plastic, rubber, satin hardware, red cap"
        elif name == "Tabletop":
            pbr = {"baseColorTexture": texture(tabletop_map(), "Procedural graphite weave"),
                   "roughnessFactor": .95, "metallicFactor": 0}
            finish = "Graphite weave | Procedural fabric"
        else:
            raise ValueError(f"Unrecognized mesh: {name}")
        doc["materials"].append({"name": finish, "pbrMetallicRoughness": pbr})

    binary.extend(b"\0" * (-len(binary) % 4))
    doc["buffers"] = [{"byteLength": len(binary)}]
    header = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    header += b" " * (-len(header) % 4)
    with output_path.open("wb") as out:
        out.write(struct.pack("<4sIII4s", b"glTF", 2, 28 + len(header) + len(binary),
                              len(header), b"JSON"))
        out.write(header)
        out.write(struct.pack("<I4s", len(binary), b"BIN\0"))
        out.write(binary)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input_glb", type=Path)
    parser.add_argument("output_glb", type=Path)
    args = parser.parse_args()
    export(args.input_glb, args.output_glb)
