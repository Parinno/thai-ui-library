"""Image worker for the data service (the file keeps its old name; it no longer blurs anything).
Reads one JSON request per line on stdin, answers one JSON line each.

    PYTHONPATH=<dir holding the gallery-mvp `publisher` package> python scripts/blur_worker.py <published store>

Request:  {"rawPath": ".../raw/<sha>.jpg", "viewport": "desktop", "tileIndex": 0, "tileCount": 3}
Answer:   {"blurState", "facesBlurred", "imageKeyFull", "imageKeyPublic", "width", "height", "error"}
          ("blurState" is "done" when both files are written; "error" is null then.)

No face detection (ADR 0004, 2026-11-07): faces are published as captured, so this needs only Pillow.
It uses the publisher's tile cutting, 720 px public variant and content-addressed store, unchanged.
"""
import io
import json
import sys

from PIL import Image

from publisher.public_variant import make_public_variant
from publisher.published_store import write_image
from publisher.screen_cutter import cut_into_tiles

FULL_JPEG_QUALITY = 85  # same as publisher.blurred_version, which is not imported because it needs OpenCV
PUBLIC_JPEG_QUALITY = 80


def jpeg_bytes(image, quality):
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=quality)
    return buffer.getvalue()


def publish_one(request, store):
    with Image.open(request["rawPath"]) as page_image:
        tiles = cut_into_tiles(page_image.convert("RGB"), request["viewport"])
    if len(tiles) != request["tileCount"]:
        return {"blurState": "failed", "error": f"cut {len(tiles)} tiles, ingest planned {request['tileCount']}"}
    tile = tiles[request["tileIndex"]][1]
    unpublished = {"facesBlurred": 0, "imageKeyFull": None, "imageKeyPublic": None, "width": tile.width, "height": tile.height}
    try:
        key_full = write_image(store, "full", jpeg_bytes(tile, FULL_JPEG_QUALITY))
        key_public = write_image(store, "public", jpeg_bytes(make_public_variant(tile), PUBLIC_JPEG_QUALITY))
    except OSError as error:
        return {**unpublished, "blurState": "pending", "error": f"store write failed: {error!r}"}
    return {**unpublished, "blurState": "done", "imageKeyFull": key_full, "imageKeyPublic": key_public, "error": None}


def main():
    store = sys.argv[1]
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            answer = publish_one(json.loads(line), store)
        except Exception as error:  # one bad shot must not stop the rest; it is reported as failed
            answer = {"blurState": "failed", "error": repr(error)}
        print(json.dumps(answer), flush=True)


if __name__ == "__main__":
    main()
