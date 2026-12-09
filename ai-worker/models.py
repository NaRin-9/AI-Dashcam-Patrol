import os
import sys
from pathlib import Path

import cv2
import numpy as np
import torch
from transformers import SegformerForSemanticSegmentation
from ultralytics import YOLO

root = Path(os.environ.get("AI_MODEL_DIR") or Path(__file__).with_name("weights")).resolve()
sys.path.insert(0, str(root / "depth_anything_pilot"))
from depth_anything_v2.dpt import DepthAnythingV2

device = "cuda" if torch.cuda.is_available() else "cpu"
device_label = f"GPU ({torch.cuda.get_device_name(0)})" if device == "cuda" else "CPU"
print(f"AI device: {device_label}", flush=True)
scene = (
    SegformerForSemanticSegmentation.from_pretrained(
        root / "overlap_pilot/segformer", local_files_only=True
    )
    .to(device)
    .eval()
)
detector = YOLO(str(root / "best.pt"))
wire_model = YOLO(str(root / "wire_segmentation/training/weights/best.pt"))
depth_model = DepthAnythingV2(
    encoder="vits", features=64, out_channels=[48, 96, 192, 384]
)
depth_model.load_state_dict(
    torch.load(
        root / "depth_anything_pilot/depth_anything_v2_vits.pth",
        map_location="cpu",
        weights_only=True,
    )
)
depth_model.to(device).eval()
mean = torch.tensor([0.485, 0.456, 0.406], device=device).view(1, 3, 1, 1)
std = torch.tensor([0.229, 0.224, 0.225], device=device).view(1, 3, 1, 1)
lsd = cv2.createLineSegmentDetector()
w, h = 960, 540


@torch.inference_mode()
def parse_scene(img):
    rgb = cv2.cvtColor(cv2.resize(img, (768, 448)), cv2.COLOR_BGR2RGB)
    t = torch.from_numpy(rgb).to(device).permute(2, 0, 1).unsqueeze(0).float() / 255.0
    logits = scene(pixel_values=(t - mean) / std).logits
    return (
        torch.nn.functional.interpolate(
            logits, size=(h, w), mode="bilinear", align_corners=False
        )
        .argmax(1)[0]
        .byte()
        .cpu()
        .numpy()
    )


def objects(img, labels):
    pole = detector.predict(
        img, imgsz=416, conf=0.25, device=device, verbose=False, classes=[0]
    )[0]
    for b in pole.boxes.xyxy.cpu().numpy().astype(int):
        x, y, r, v = b
        if r <= x or v <= y:
            continue
        observed = np.zeros((h, w), np.uint8)
        observed[y:v, x:r] = labels[y:v, x:r] == 5
        if observed.sum() < 10:
            continue
        # Fill short vertical interruptions in a supported pole silhouette.
        filled = cv2.morphologyEx(observed, cv2.MORPH_CLOSE, np.ones((19, 3), np.uint8))
        yield "pole", observed, filled
    result = wire_model.predict(img, imgsz=640, conf=0.25, device=device, verbose=False)[0]
    if result.masks is None:
        return
    raw = lsd.detect(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY))[0]
    if raw is None:
        return
    lines = raw.reshape(-1, 4)
    for poly in result.masks.xy:
        if len(poly) < 3:
            continue
        region = np.zeros((h, w), np.uint8)
        cv2.fillPoly(region, [poly.round().astype(np.int32)], 1)
        strokes = np.zeros_like(region)
        for x, y, u, v in lines:
            if np.hypot(x - u, y - v) < 18 or abs(u - x) < 0.3 * abs(v - y):
                continue
            midx, midy = int((x + u) / 2), int((y + v) / 2)
            if region[midy, midx]:
                cv2.line(strokes, (round(x), round(y)), (round(u), round(v)), 1, 1)
        strokes &= region
        if strokes.any():
            yield "wire", strokes, strokes

