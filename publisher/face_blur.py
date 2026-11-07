"""Face blur (ADR 0004): find faces with OpenCV's YuNet detector and blur each one strongly.

A missed face is worse than an extra blur, so the score threshold is low and every tile is
searched at three sizes (half, normal, double): big faces fit the half-size pass, small
faces the double-size pass.
"""
import hashlib
import os
import urllib.request

import cv2
import numpy as np

MODEL_URL = "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx"
MODEL_SHA256 = "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4"
DEFAULT_MODEL_DIR = os.path.expanduser("~/thai-ui-library-data/models")

SCORE_THRESHOLD = 0.5
SEARCH_SCALES = (0.5, 1.0, 2.0)
FACE_PADDING = 0.45  # each side grows by this share of the larger face side


def model_path():
    """The YuNet model file, downloaded on first use. It never goes into git."""
    folder = os.environ.get("YUNET_MODEL_DIR", DEFAULT_MODEL_DIR)
    path = os.path.join(folder, os.path.basename(MODEL_URL))
    if os.path.exists(path):
        return path
    os.makedirs(folder, exist_ok=True)
    temp_path = path + ".part"
    urllib.request.urlretrieve(MODEL_URL, temp_path)
    with open(temp_path, "rb") as file:
        downloaded_hash = hashlib.sha256(file.read()).hexdigest()
    if downloaded_hash != MODEL_SHA256:
        os.remove(temp_path)
        raise RuntimeError(f"YuNet model download has the wrong checksum ({downloaded_hash})")
    os.replace(temp_path, path)
    return path


class YuNetFaceFinder:
    """Callable: BGR image -> list of (x, y, width, height) face boxes in that image's pixels."""

    def __init__(self, path=None, score_threshold=SCORE_THRESHOLD):
        self.detector = cv2.FaceDetectorYN.create(path or model_path(), "", (320, 320), score_threshold)

    def __call__(self, image):
        boxes = []
        for scale in SEARCH_SCALES:
            resized = cv2.resize(image, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)
            self.detector.setInputSize((resized.shape[1], resized.shape[0]))
            _, found = self.detector.detect(resized)
            for row in (found if found is not None else []):
                boxes.append(tuple(float(value) / scale for value in row[:4]))
        return merge_same_faces(boxes)


def merge_same_faces(boxes):
    """The three search sizes find one face up to three times. Boxes whose centres fall inside each other are one face."""
    merged = []
    for box in boxes:
        for index, other in enumerate(merged):
            if centre_inside(box, other) or centre_inside(other, box):
                merged[index] = union(box, other)
                break
        else:
            merged.append(box)
    return merged


def centre_inside(box, other):
    x, y, width, height = box
    other_x, other_y, other_width, other_height = other
    return other_x <= x + width / 2 <= other_x + other_width and other_y <= y + height / 2 <= other_y + other_height


def union(box, other):
    left, top = min(box[0], other[0]), min(box[1], other[1])
    right, bottom = max(box[0] + box[2], other[0] + other[2]), max(box[1] + box[3], other[1] + other[3])
    return (left, top, right - left, bottom - top)


def blur_faces(image, boxes):
    """Return a copy of the image with a strong Gaussian blur over each padded face box."""
    blurred = image.copy()
    height, width = image.shape[:2]
    for x, y, box_width, box_height in boxes:
        pad = FACE_PADDING * max(box_width, box_height)
        left, top = max(int(x - pad), 0), max(int(y - pad), 0)
        right, bottom = min(int(x + box_width + pad), width), min(int(y + box_height + pad), height)
        if right <= left or bottom <= top:
            continue
        region = blurred[top:bottom, left:right]
        kernel = int(max(right - left, bottom - top) / 2) | 1
        spread = max(box_width, box_height) / 4
        blurred[top:bottom, left:right] = cv2.GaussianBlur(region, (kernel, kernel), spread)
    return blurred


def blur_image(image, find_faces):
    """Returns (blurred image, number of faces blurred). A detector error is raised, never hidden."""
    boxes = find_faces(image)
    return blur_faces(image, boxes), len(boxes)
