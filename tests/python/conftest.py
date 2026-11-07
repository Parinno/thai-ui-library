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
