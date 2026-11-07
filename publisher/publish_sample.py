"""Builds the published sample store from the capture-20 dry-run shots (#19 slice).

    python -m publisher.publish_sample [capture dir]

Reads raw, unblurred shots. Writes only blurred images, under PUBLISHED_STORE
(default ~/thai-ui-library-data/published-sample/), then library.json last.
"""
import json
import os
import sys
from datetime import datetime, timezone

from PIL import Image

from publisher.blurred_version import publish_tile
from publisher.face_blur import YuNetFaceFinder
from publisher.published_store import write_atomically, write_library
from publisher.sample_metadata import PAGE_CHROME, flavor_id_for_screen, load_json, load_screen_flavors
from publisher.screen_cutter import cut_into_tiles

DEFAULT_CAPTURE_DIR = os.path.expanduser("~/thai-ui-library-data/captures/dry-run-20261106")
FLAVOR_NAMES_TH = os.path.join(os.path.dirname(__file__), "..", "data", "flavor-names-th.json")
DEFAULT_STORE = os.path.expanduser("~/thai-ui-library-data/published-sample")
SAMPLE_NOTE = (
    "Sample from the capture-20 prototype (2026-11-06), faces blurred with YuNet. "
    "Flavors are the flavor-rules prototype's tags (tagged by a model, not a library run); Thai names are hand-reviewed in data/flavor-names-th.json. "
    "Product names are domains, categories and tile text are not recorded, so thaiRatio and tileText are null."
)


def timestamp(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def group_pages(screens):
    pages = {}
    for screen in screens:
        pages.setdefault((screen["site"], screen["pageKind"], screen["width"]), []).append(screen)
    return pages


def publish_sample(capture_dir, store, find_faces):
    """Returns (library dict, run report dict). library.json is written last, atomically."""
    screens = load_json("screens.json")
    flavor_name_of_screen = load_screen_flavors()
    published_screens, report_lines = [], []
    flavor_names = {}

    for (site, page_kind, viewport), page_screens in group_pages(screens).items():
        shot_path = os.path.join(capture_dir, "shots", f"{site}__{page_kind}__{viewport}.jpg")
        if not os.path.exists(shot_path):
            continue  # the prototype tagged 20 sites; this capture holds 10 of them
        captured_at = timestamp(os.path.getmtime(shot_path))
        with Image.open(shot_path) as page_image:
            tiles = cut_into_tiles(page_image.convert("RGB"), viewport)
        expected_ids = [screen["id"] for screen in page_screens]
        cut_ids = [f"{site}__{page_kind}__{viewport}__t{tile_index}" for tile_index, _ in tiles]
        if cut_ids != expected_ids:
            raise RuntimeError(f"tile ids differ for {shot_path}: cut {cut_ids}, screens.json has {expected_ids}")
        for screen, (tile_index, tile) in zip(page_screens, tiles):
            fields, error = publish_tile(tile, find_faces, store)
            flavor_id = flavor_id_for_screen(flavor_name_of_screen[screen["id"]])
            if flavor_id != PAGE_CHROME:
                flavor_names[flavor_id] = flavor_name_of_screen[screen["id"]]
            version_id = f"{screen['id']}@{captured_at[:10]}"
            published_screens.append({
                "id": screen["id"], "productId": site, "flavor": flavor_id, "viewport": viewport,
                "pageUrl": screen["url"], "pageTitle": screen["title"], "tileIndex": tile_index,
                "versions": [{"id": version_id, "capturedAt": captured_at, "thaiRatio": None, "tileText": None, **fields}],
            })
            if error:
                report_lines.append({"version": version_id, "blurState": fields["blurState"], "error": error})

    with open(FLAVOR_NAMES_TH, encoding="utf-8") as file:
        names_th = json.load(file)
    library = {
        "sample": True,
        "sampleNote": SAMPLE_NOTE,
        "generatedAt": timestamp(datetime.now(timezone.utc).timestamp()),
        "products": [{"id": site, "name": site, "domain": site, "category": None} for site in sorted({s["productId"] for s in published_screens})],
        "flavors": [{"id": flavor_id, "name": name, "nameTh": names_th.get(flavor_id)} for flavor_id, name in sorted(flavor_names.items())],
        "screens": published_screens,
    }
    write_library(store, library)
    versions = [version for screen in published_screens for version in screen["versions"]]
    report = {
        "versions": len(versions),
        "done": sum(v["blurState"] == "done" for v in versions),
        "failed": sum(v["blurState"] == "failed" for v in versions),
        "pending": sum(v["blurState"] == "pending" for v in versions),
        "facesBlurred": sum(v["facesBlurred"] for v in versions),
        "problems": report_lines,
    }
    write_atomically(os.path.join(store, "run-report.json"), json.dumps(report, indent=2).encode("utf-8"))
    return library, report


def main():
    capture_dir = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_CAPTURE_DIR
    store = os.environ.get("PUBLISHED_STORE", DEFAULT_STORE)
    library, report = publish_sample(capture_dir, store, YuNetFaceFinder())
    print(json.dumps({**report, "store": store}, indent=2))
    if report["failed"] or report["pending"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
