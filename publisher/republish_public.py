"""Rebuilds every public image in a published store from its blurred full image, with the current
public_variant rules, and points library.json at the new files.

    python -m publisher.republish_public <store> <key-map.json>

- Reads only images/full/ (already face-blurred). Never touches an unblurred tile.
- Writes the new public files next to the old ones and replaces library.json atomically, after a copy of
  the old one is saved as library.json.<timestamp>.bak. Old public files are left in place.
- Writes <key-map.json>: {old public key: new public key}, so other records of the same images (the data
  service's Postgres rows) can be pointed at the new files too.
"""
import io
import json
import os
import shutil
import sys
from datetime import datetime, timezone

from PIL import Image

from publisher.blurred_version import PUBLIC_JPEG_QUALITY, jpeg_bytes
from publisher.public_variant import make_public_variant
from publisher.published_store import write_atomically, write_image, write_library


def republish(store):
    library_path = os.path.join(store, "library.json")
    with open(library_path, encoding="utf-8") as file:
        library = json.load(file)

    key_map = {}
    for screen in library["screens"]:
        for version in screen["versions"]:
            full_key, old_key = version.get("imageKeyFull"), version.get("imageKeyPublic")
            if not full_key or not old_key:
                continue
            if old_key not in key_map:
                with Image.open(os.path.join(store, full_key)) as full:
                    public = make_public_variant(full.convert("RGB"))
                key_map[old_key] = write_image(store, "public", jpeg_bytes(public, PUBLIC_JPEG_QUALITY))
            version["imageKeyPublic"] = key_map[old_key]

    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    shutil.copy2(library_path, f"{library_path}.{stamp}.bak")
    write_library(store, library)
    return key_map


def main():
    store, key_map_path = sys.argv[1], sys.argv[2]
    key_map = republish(store)
    write_atomically(key_map_path, json.dumps(key_map, indent=2).encode("utf-8"))
    print(f"republished {len(key_map)} public images; key map at {key_map_path}")


if __name__ == "__main__":
    main()
