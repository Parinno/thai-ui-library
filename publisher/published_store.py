"""Writes the published store (docs/agents/gallery-contract.md). Every write goes to a temp file and is renamed into
place, so a reader never sees half a file. Image keys are the sha256 of the file's own bytes."""
import hashlib
import json
import os


def write_atomically(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    temp_path = f"{path}.{os.getpid()}.part"
    try:
        with open(temp_path, "wb") as file:
            file.write(data)
            file.flush()
            os.fsync(file.fileno())
        os.replace(temp_path, path)
    finally:
        if os.path.exists(temp_path):
            os.remove(temp_path)


def write_image(store, variant, jpeg_bytes):
    """variant: 'full' or 'public'. Returns the key, relative to the store, e.g. images/full/<sha256>.jpg."""
    key = f"images/{variant}/{hashlib.sha256(jpeg_bytes).hexdigest()}.jpg"
    write_atomically(os.path.join(store, key), jpeg_bytes)
    return key


def write_library(store, library):
    data = json.dumps(library, ensure_ascii=False, indent=2).encode("utf-8")
    write_atomically(os.path.join(store, "library.json"), data)
