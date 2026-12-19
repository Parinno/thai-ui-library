"""Writes the published store (docs/agents/gallery-contract.md). Every write goes to a temp file and is renamed into
place, so a reader never sees half a file. Image keys are the sha256 of the file's own bytes."""
import hashlib
import io
import json
import os

WEBP_QUALITY = {"full": 80, "public": 75}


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


# The name says the format on purpose: a worker paired with a publisher folder that still writes .jpg fails at import
# instead of storing WebP bytes under a .jpg key.
def write_webp(store, variant, image):
    """variant: 'full' or 'public'. image: PIL image. Returns the key relative to the store, images/full/<sha256>.webp."""
    buffer = io.BytesIO()
    image.save(buffer, format="WEBP", quality=WEBP_QUALITY[variant])
    data = buffer.getvalue()
    key = f"images/{variant}/{hashlib.sha256(data).hexdigest()}.webp"
    write_atomically(os.path.join(store, key), data)
    return key


def write_library(store, library):
    data = json.dumps(library, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    write_atomically(os.path.join(store, "library.json"), data)
