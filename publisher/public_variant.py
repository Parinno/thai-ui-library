"""The public variant of a blurred tile: the same picture, at most 720 px wide. Nothing is drawn on it
(no watermark: the library has no member tier for a sample mark to point to, ADR 0006)."""
from PIL import Image

MAX_WIDTH = 720


def make_public_variant(blurred_tile):
    """blurred_tile: PIL RGB image. Returns a PIL RGB image."""
    image = blurred_tile
    if image.width > MAX_WIDTH:
        image = image.resize((MAX_WIDTH, round(image.height * MAX_WIDTH / image.width)), Image.LANCZOS)
    return image
