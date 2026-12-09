from collections import defaultdict

import cv2
import numpy as np
import models as review


def contacts(img, labels, vegetation):
    _, ids, stats, _ = cv2.connectedComponentsWithStats(vegetation)
    for kind, observed, support in review.objects(img, labels):
        for region in np.unique(ids[support.astype(bool)]):
            if not region or stats[region, cv2.CC_STAT_AREA] < 40:
                continue
            ys, xs = np.where(support & (ids == region))
            if len(xs) < 6:
                continue
            k = np.argmin((xs - xs.mean()) ** 2 + (ys - ys.mean()) ** 2)
            x, y = int(xs[k]), int(ys[k])
            if kind == "wire":
                sy, sx = slice(max(0, y - 45), y + 46), slice(max(0, x - 45), x + 46)
                _, parts = cv2.connectedComponents(observed[sy, sx])
                part = parts == parts[y - sy.start, x - sx.start]
                if np.count_nonzero(part & (labels[sy, sx] == 10)) < 8:
                    continue
            yield kind, x, y


def analyze(path, start_seconds=0, end_seconds=None):
    cap = cv2.VideoCapture(str(path))
    try:
        fps = cap.get(cv2.CAP_PROP_FPS)
        count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        if fps <= 0 or count <= 0:
            raise ValueError("Video cannot be decoded")
        start = round(start_seconds * fps)
        end = min(count, round(end_seconds * fps)) if end_seconds else count
        cap.set(cv2.CAP_PROP_POS_FRAMES, start)
        return process(cap, fps, start, end)
    finally:
        cap.release()


def track_regions(vegetation, previous, next_id):
    current = {}
    owners = {}
    for side, left in [("left", 0), ("right", 480)]:
        _, ids, stats, _ = cv2.connectedComponentsWithStats(
            vegetation[:, left : left + 480]
        )
        owners[side] = ids
        for region in np.flatnonzero(stats[1:, cv2.CC_STAT_AREA] >= 40) + 1:
            mask = ids[::4, ::4] == region
            if mask.any():
                current[side, region] = mask
    matches = []
    for key, mask in current.items():
        for (side, track), old in previous.items():
            if side != key[0]:
                continue
            inter = np.count_nonzero(old & mask)
            if inter:
                iou = inter / np.count_nonzero(old | mask)
                if iou >= 0.3:
                    matches.append((iou, key, track))
    tracks = {}
    used = set()
    for _, key, track in sorted(matches, reverse=True):
        if key not in tracks and track not in used:
            tracks[key] = track
            used.add(track)
    for key in current:
        if key not in tracks:
            tracks[key] = next_id
            next_id += 1
    previous = {(k[0], tracks[k]): m for k, m in current.items()}
    return owners, tracks, previous, next_id


def scene_depth(img, labels):
    depth = review.depth_model.infer_image(img, input_size=518)
    scene_pixels = labels != 10
    scene_pixels[432:] = False
    cutoff = np.percentile(depth[scene_pixels], 40) if scene_pixels.any() else np.inf
    return depth, cutoff


def is_near(vegetation, depth, cutoff, x, y):
    yy, xx = slice(max(0, y - 15), y + 16), slice(max(0, x - 15), x + 16)
    local_depth = depth[yy, xx][vegetation[yy, xx].astype(bool)]
    return local_depth.size >= 25 and np.median(local_depth) >= cutoff


def evidence_image(img, region_mask, left, x, y):
    pic = img.copy()
    contour, _ = cv2.findContours(
        region_mask.astype(np.uint8),
        cv2.RETR_EXTERNAL,
        cv2.CHAIN_APPROX_SIMPLE,
        offset=(left, 0),
    )
    cv2.drawContours(pic, contour, -1, (60, 200, 70), 1)
    cv2.circle(pic, (x, y), 8, (0, 180, 255), 2)
    ok, encoded = cv2.imencode(".jpg", cv2.resize(pic, (640, 360)))
    assert ok
    return encoded.tobytes()


def process(cap, fps, start, end):
    previous = {}
    cases = defaultdict(dict)
    hit_frames = defaultdict(set)

    next_id = 1

    for frame in range(start, end):
        if not cap.grab():
            raise ValueError(f"Unreadable frame {frame}")
        if frame % 10:
            continue
        ok, raw = cap.retrieve()
        assert ok
        img = cv2.resize(raw, (960, 540), interpolation=cv2.INTER_AREA)
        labels = review.parse_scene(img)
        vegetation = (labels == 8).astype(np.uint8)
        owners, tracks, previous, next_id = track_regions(vegetation, previous, next_id)
        depth = None
        for kind, x, y in contacts(img, labels, vegetation):
            side, left = ("right", 480) if x >= 480 else ("left", 0)
            key = side, owners[side][y, x - left]
            if key not in tracks:
                continue
            if depth is None:
                depth, cutoff = scene_depth(img, labels)
            if not is_near(vegetation, depth, cutoff, x, y):
                continue

            tag = kind
            case = cases[tracks[key], side]
            hit_frames[tracks[key], side].add(frame)

            if tag in case:
                case[tag][1] = frame
                continue
            case[tag] = [
                frame,
                frame,
                evidence_image(img, owners[side] == key[1], left, x, y),
            ]

    results = []
    for key, tags in cases.items():
        hits = sorted(hit_frames[key])
        if any(b - a <= fps for a, b in zip(hits, hits[1:])):
            results.append(
                (
                    key,
                    {
                        tag: (
                            round(begin * 1000 / fps),
                            round(last * 1000 / fps),
                            image,
                        )
                        for tag, (begin, last, image) in tags.items()
                    },
                )
            )
    return results
