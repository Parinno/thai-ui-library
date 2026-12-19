import hashlib
import json
import os

import pytest
from PIL import Image

from publisher import published_store
from publisher.publish_sample import publish_sample

SCREEN_ID = "krungsriasset.com__home__desktop__t0"


def run(capture_dir, tmp_path, face_finder):
    store = str(tmp_path / "store")
    library, report = publish_sample(capture_dir, store, face_finder)
    return store, library, report


def only_version(library):
    screens = [screen for screen in library["screens"] if screen["id"] == SCREEN_ID]
    assert len(screens) == 1
    return screens[0]["versions"][0]


def image_files(store):
    return [os.path.join(folder, name) for folder, _, names in os.walk(os.path.join(store, "images")) for name in names]


# Intent (THUL-15): new library images are stored as WebP.
def test_done_version_has_content_addressed_full_and_public_images(capture_dir, tmp_path, face_finder):
    store, library, report = run(capture_dir, tmp_path, face_finder)
    version = only_version(library)

    assert version["blurState"] == "done"
    assert version["facesBlurred"] >= 1
    for key, variant in ((version["imageKeyFull"], "full"), (version["imageKeyPublic"], "public")):
        assert key.startswith(f"images/{variant}/") and key.endswith(".webp")
        with open(os.path.join(store, key), "rb") as file:
            assert key == f"images/{variant}/{hashlib.sha256(file.read()).hexdigest()}.webp"
        with Image.open(os.path.join(store, key)) as image:
            assert image.format == "WEBP"
    assert library["sample"] is True
    assert json.load(open(os.path.join(store, "library.json"))) == library
    assert report["done"] == 1


def test_detector_failure_marks_version_failed_and_writes_no_image(capture_dir, tmp_path):
    def broken_detector(image):
        raise RuntimeError("model crashed")

    store, library, report = run(capture_dir, tmp_path, broken_detector)
    version = only_version(library)

    assert version["blurState"] == "failed"
    assert version["imageKeyFull"] is None and version["imageKeyPublic"] is None
    assert image_files(store) == []
    assert report["failed"] == 1
    assert report["problems"][0]["version"] == version["id"]
    assert "model crashed" in report["problems"][0]["error"]


def test_library_never_points_at_a_missing_image_when_a_write_fails(capture_dir, tmp_path, face_finder, monkeypatch):
    real_write = published_store.write_atomically

    def write_that_fails_for_public_images(path, data):
        if f"{os.sep}public{os.sep}" in path:
            raise OSError("disk full")
        real_write(path, data)

    monkeypatch.setattr(published_store, "write_atomically", write_that_fails_for_public_images)
    store, library, report = run(capture_dir, tmp_path, face_finder)
    version = only_version(library)

    assert version["blurState"] == "pending"
    assert version["imageKeyFull"] is None and version["imageKeyPublic"] is None
    assert report["pending"] == 1
    for screen in library["screens"]:
        for stored_version in screen["versions"]:
            for key in (stored_version["imageKeyFull"], stored_version["imageKeyPublic"]):
                assert key is None or os.path.exists(os.path.join(store, key))


def test_library_json_is_replaced_atomically(tmp_path, monkeypatch):
    store = str(tmp_path)
    published_store.write_library(store, {"sample": True, "screens": []})
    before = open(os.path.join(store, "library.json")).read()

    def failing_replace(source, destination):
        raise OSError("rename failed")

    monkeypatch.setattr(os, "replace", failing_replace)
    with pytest.raises(OSError):
        published_store.write_library(store, {"sample": True, "screens": ["half written"]})

    assert open(os.path.join(store, "library.json")).read() == before
    assert os.listdir(store) == ["library.json"]
