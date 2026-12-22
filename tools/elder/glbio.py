"""Reads and writes the one mesh of a GLB as Meshy exports it. The arrays look straight into the file."""
import json
import struct

import numpy as np

SIZE = {"VEC2": 2, "VEC3": 3}


class GLB:
    def __init__(self, path):
        raw = open(path, "rb").read()
        length = struct.unpack("<I", raw[12:16])[0]
        self.json = json.loads(raw[20 : 20 + length])
        self.data = bytearray(raw[28 + length :])
        self.mesh = self.json["meshes"][0]["primitives"][0]

    def attribute(self, name):
        accessor = self.json["accessors"][self.mesh["attributes"][name]]
        view = self.json["bufferViews"][accessor["bufferView"]]
        size = SIZE[accessor["type"]]
        assert accessor["componentType"] == 5126 and view.get("byteStride", size * 4) == size * 4
        start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        return np.frombuffer(self.data, np.float32, accessor["count"] * size, start).reshape(-1, size)

    def image(self, texture):
        view = self.json["bufferViews"][self.json["images"][self.json["textures"][texture]["source"]]["bufferView"]]
        start = view.get("byteOffset", 0)
        return bytes(self.data[start : start + view["byteLength"]])

    def set_image(self, texture, jpeg):
        self.data = bytearray(self.data)
        self.data += b"\0" * (-len(self.data) % 4)
        self.json["bufferViews"].append({"buffer": 0, "byteOffset": len(self.data), "byteLength": len(jpeg)})
        self.data += jpeg + b"\0" * (-len(jpeg) % 4)
        self.json["images"][self.json["textures"][texture]["source"]].update(bufferView=len(self.json["bufferViews"]) - 1, mimeType="image/jpeg")
        self.json["buffers"][0]["byteLength"] = len(self.data)

    def save(self, path):
        bounds = self.json["accessors"][self.mesh["attributes"]["POSITION"]]
        P = self.attribute("POSITION")
        bounds["min"], bounds["max"] = P.min(0).tolist(), P.max(0).tolist()
        text = json.dumps(self.json).encode()
        text += b" " * (-len(text) % 4)
        with open(path, "wb") as out:
            out.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(self.data)))
            out.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
            out.write(struct.pack("<II", len(self.data), 0x004E4942) + bytes(self.data))
