import cv2
import numpy as np

from publisher.face_blur import blur_image

FACE_BOX = (178, 63, 90, 113)  # x, y, width, height of the face in astronaut.jpg


def region(image, x, y, width, height):
    return image[y:y + height, x:x + width].astype(int)


def test_face_region_is_blurred_and_a_far_region_is_untouched(face_finder, portrait):
    before = cv2.cvtColor(np.array(portrait), cv2.COLOR_RGB2BGR)
    after, faces_blurred = blur_image(before, face_finder)

    assert faces_blurred == 1
    x, y, width, height = FACE_BOX
    face_change = np.abs(region(before, x, y, width, height) - region(after, x, y, width, height)).mean()
    assert face_change > 8
    far_corner = (0, 362, 150, 150)
    assert np.array_equal(region(before, *far_corner), region(after, *far_corner))


def test_image_without_a_face_comes_back_unchanged(face_finder):
    blank = np.full((400, 400, 3), 200, dtype=np.uint8)
    after, faces_blurred = blur_image(blank, face_finder)

    assert faces_blurred == 0
    assert np.array_equal(blank, after)
