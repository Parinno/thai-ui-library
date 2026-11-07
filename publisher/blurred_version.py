"""Turns one tile into a Version: blur, then store both images, and only then report keys.
Blur state is pending -> done | failed (docs/agents/gallery-contract.md)."""
import io

import cv2
import numpy as np
from PIL import Image

from publisher.face_blur import blur_image
from publisher.public_variant import make_public_variant
from publisher.published_store import write_image

FULL_JPEG_QUALITY = 85
PUBLIC_JPEG_QUALITY = 80


def jpeg_bytes(image, quality):
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=quality)
    return buffer.getvalue()


def publish_tile(tile, find_faces, store):
    """tile: PIL RGB image (unblurred, never stored). Returns (fields for the Version, error text or None).

    - Detector error: blurState 'failed', nothing written.
    - Store write error: blurState 'pending' (blurred but not published), no keys.
    """
    unpublished = {"facesBlurred": 0, "imageKeyFull": None, "imageKeyPublic": None, "width": tile.width, "height": tile.height}
    try:
        blurred_bgr, faces_blurred = blur_image(cv2.cvtColor(np.array(tile), cv2.COLOR_RGB2BGR), find_faces)
    except Exception as error:
        return {**unpublished, "blurState": "failed"}, f"face detector failed: {error!r}"
    blurred = Image.fromarray(cv2.cvtColor(blurred_bgr, cv2.COLOR_BGR2RGB))
    try:
        key_full = write_image(store, "full", jpeg_bytes(blurred, FULL_JPEG_QUALITY))
        key_public = write_image(store, "public", jpeg_bytes(make_public_variant(blurred), PUBLIC_JPEG_QUALITY))
    except OSError as error:
        return {**unpublished, "blurState": "pending"}, f"store write failed: {error!r}"
    return {**unpublished, "blurState": "done", "facesBlurred": faces_blurred, "imageKeyFull": key_full, "imageKeyPublic": key_public}, None
