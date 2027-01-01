import os

import pytest

from publisher import published_store


# Intent: library.json is replaced by rename, so a failed write leaves the old file whole (docs/agents/data-service-handoff.md, "replaced by rename after fsync").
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
