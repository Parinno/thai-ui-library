import os

import pytest
from PIL import Image

FIXTURES = os.path.join(os.path.dirname(__file__), "..", "fixtures")


@pytest.fixture(scope="session")
def face_finder():
    from publisher.face_blur import YuNetFaceFinder
    return YuNetFaceFinder()


@pytest.fixture
def portrait():
    return Image.open(os.path.join(FIXTURES, "astronaut.jpg")).convert("RGB")


@pytest.fixture
def capture_dir(tmp_path, portrait):
    """A capture folder holding one page shot (one desktop tile) that has a Screen in screens.json."""
    shots = tmp_path / "capture" / "shots"
    shots.mkdir(parents=True)
    page = Image.new("RGB", (1440, 900), "white")
    page.paste(portrait, (400, 200))
    page.save(shots / "krungsriasset.com__home__desktop.jpg", quality=95)
    return str(tmp_path / "capture")
