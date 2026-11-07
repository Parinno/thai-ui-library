"""The public variant of a blurred tile: at most 720 px wide, with a repeating watermark."""
from PIL import Image, ImageDraw, ImageFont

MAX_WIDTH = 720
WATERMARK_TEXT = "thai-ui-library · sample"
WATERMARK_SPACING = 420  # distance between watermark rows and columns, in px


def make_public_variant(blurred_tile):
    """blurred_tile: PIL RGB image. Returns a new PIL RGB image."""
    image = blurred_tile
    if image.width > MAX_WIDTH:
        image = image.resize((MAX_WIDTH, round(image.height * MAX_WIDTH / image.width)), Image.LANCZOS)
    return add_watermark(image)


def add_watermark(image):
    font = ImageFont.load_default(size=26)
    stamp = Image.new("RGBA", (360, 56), (0, 0, 0, 0))
    ImageDraw.Draw(stamp).text(
        (8, 10), WATERMARK_TEXT, font=font, fill=(255, 255, 255, 150), stroke_width=2, stroke_fill=(0, 0, 0, 110)
    )
    stamp = stamp.rotate(20, expand=True, resample=Image.BICUBIC)
    layer = Image.new("RGBA", image.size, (0, 0, 0, 0))
    for row, top in enumerate(range(WATERMARK_SPACING // 2, image.height, WATERMARK_SPACING)):
        offset = (row % 2) * WATERMARK_SPACING // 2
        for left in range(offset, image.width, WATERMARK_SPACING):
            layer.paste(stamp, (left, top), stamp)
    return Image.alpha_composite(image.convert("RGBA"), layer).convert("RGB")
