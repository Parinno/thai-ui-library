"""Blur worker for the data service. Reads one JSON request per line on stdin, answers one JSON line each.

    PYTHONPATH=<dir holding the gallery-mvp `publisher` package> python scripts/blur_worker.py <published store>

Request:  {"rawPath": ".../raw/<sha>.jpg", "viewport": "desktop", "tileIndex": 0, "tileCount": 3}
Answer:   the fields publisher.blurred_version.publish_tile returns, plus "error" (null when blurState is "done").

The cutting, face blur, 720 px public variant and watermark are the publisher's own code, unchanged.
The unblurred tile is never written anywhere.
"""
import json
import sys

from PIL import Image

from publisher.blurred_version import publish_tile
from publisher.face_blur import YuNetFaceFinder
from publisher.screen_cutter import cut_into_tiles


def blur_one(request, find_faces, store):
    with Image.open(request["rawPath"]) as page_image:
        tiles = cut_into_tiles(page_image.convert("RGB"), request["viewport"])
    if len(tiles) != request["tileCount"]:
        return {"blurState": "failed", "error": f"cut {len(tiles)} tiles, ingest planned {request['tileCount']}"}
    fields, error = publish_tile(tiles[request["tileIndex"]][1], find_faces, store)
    return {**fields, "error": error}


def main():
    store = sys.argv[1]
    find_faces = YuNetFaceFinder()
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            answer = blur_one(json.loads(line), find_faces, store)
        except Exception as error:  # one bad shot must not stop the rest; it is reported as failed
            answer = {"blurState": "failed", "error": repr(error)}
        print(json.dumps(answer), flush=True)


if __name__ == "__main__":
    main()
