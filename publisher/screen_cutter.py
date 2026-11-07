"""Cuts a full-page shot into Screen tiles, with the same rule that produced the tile ids in
prototypes/flavor-rules/data/screens.json (make_screens.py): 2,576 px tall tiles measured in
image pixels, at most 4 desktop / 6 mobile, a tail under 400 px dropped.

src/screen-cutter.mjs measures the same numbers in CSS px and multiplies by the device scale.
For mobile shots (2x) that gives fewer tiles than the prototype ids, so it is not used here.
"""
TILE_HEIGHT = 2576
MAX_TILES = {"desktop": 4, "mobile": 6}
MIN_TAIL_HEIGHT = 400


def cut_into_tiles(page_image, viewport):
    """page_image: PIL image. Returns [(tile_index, PIL tile)]."""
    tiles = []
    for tile_index, top in enumerate(range(0, page_image.height, TILE_HEIGHT)):
        if tile_index >= MAX_TILES[viewport]:
            break
        height = min(TILE_HEIGHT, page_image.height - top)
        if tile_index > 0 and height < MIN_TAIL_HEIGHT:
            break
        tiles.append((tile_index, page_image.crop((0, top, page_image.width, top + height))))
    return tiles
