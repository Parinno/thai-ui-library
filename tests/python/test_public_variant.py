from PIL import Image

from publisher.public_variant import MAX_WIDTH, make_public_variant


def test_public_variant_is_the_blurred_tile_scaled_down_with_nothing_drawn_on_it():
    tile = Image.new("RGB", (1440, 900), (40, 120, 200))
    public = make_public_variant(tile)
    assert public.size == (MAX_WIDTH, 450)
    assert public.getcolors() == [(MAX_WIDTH * 450, (40, 120, 200))]


def test_a_narrow_tile_keeps_its_size_and_pixels():
    tile = Image.new("RGB", (390, 844), (250, 250, 250))
    public = make_public_variant(tile)
    assert public.size == (390, 844)
    assert public.getcolors() == [(390 * 844, (250, 250, 250))]
