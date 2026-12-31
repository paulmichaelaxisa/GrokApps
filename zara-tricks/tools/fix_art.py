#!/usr/bin/env python3
"""Prepare Zara's Tricks runtime art from /workspace/zara-avatar.

Fixes the known art nits:
  * rope-play: soften the pale patch in her mouth (reads as a tooth)
  * rope-play: remove the hard baked floor shadow between/under the front legs
  * sit: soften the flat cut at the bottom of the front paw (the tip is missing
    from the source art; a grafted tip left visible seams, so the cut edge is
    faded into the floor instead)
Writes optimised WebP files into ../art/ and prints pose metadata.
"""
from PIL import Image
import numpy as np, cv2, os, json

SRC = "/workspace/zara-avatar"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "art")
os.makedirs(OUT, exist_ok=True)
meta = {}

def load(p):
    return np.array(Image.open(p).convert("RGBA")).astype(np.float32)

def save_webp(arr, name, quality=86, max_side=None):
    im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    if max_side and max(im.size) > max_side:
        s = max_side / max(im.size)
        im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    path = os.path.join(OUT, name)
    im.save(path, "WEBP", quality=quality, method=6)
    print(name, im.size, os.path.getsize(path))
    return im

def trim(arr, pad=4, alpha_min=12):
    al = arr[..., 3]
    ys, xs = np.where(al > alpha_min)
    x0 = max(0, xs.min() - pad); x1 = min(arr.shape[1], xs.max() + 1 + pad)
    y0 = max(0, ys.min() - pad); y1 = min(arr.shape[0], ys.max() + 1 + pad)
    return arr[y0:y1, x0:x1]

def fix_mouth(a):
    H, W = a.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    cx, cy, rx, ry = 268.0, 253.0, 10.5, 7.5
    d = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
    m = np.clip((1.15 - d) / 0.45, 0, 1)
    lum = a[..., :3].mean(axis=2)
    m = m * np.clip((lum - 70) / 50, 0, 1)
    m = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.2)
    target = np.array([78, 50, 36], np.float32)
    k = (m * 0.82)[..., None]
    a[..., :3] = a[..., :3] * (1 - k) + target * k
    return a

def fix_shadow(a):
    H, W = a.shape[:2]
    rgb = a[..., :3]; al = a[..., 3]
    R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(axis=2); sat = (mx - rgb.min(axis=2)) / np.maximum(mx, 1)
    yy, xx = np.mgrid[0:H, 0:W]
    L = 0.3 * R + 0.59 * G + 0.11 * B
    roi = (yy > 340) & (xx < 560) & (xx > 60)
    shadow = roi & (al > 20) & (sat < 0.42) & (L < 212)
    rope_col = roi & (al > 20) & (((R > G + 40) & (R > B + 30)) | ((G > R + 5) & (G > B + 20)))
    rope_col = cv2.dilate(rope_col.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    shadow = (shadow & ~rope_col).astype(np.uint8)
    shadow = cv2.morphologyEx(shadow, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(shadow)
    keep = np.zeros_like(shadow)
    for o in range(1, n):
        if stats[o, 4] > 250:
            keep[lab == o] = 1
    keep = cv2.morphologyEx(keep, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    soft = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 1.6)
    soft = np.where(rope_col, 0, soft)
    a[..., 3] = al * (1 - soft)
    return a

def soften_sit_paw(a):
    H, W = a.shape[:2]
    yy = np.arange(H)[:, None]; xx = np.arange(W)[None, :]
    region = (xx >= 400) & (xx <= 456)
    f = np.clip((1000 - yy) / (1000 - 982), 0, 1)
    f = f * f * (3 - 2 * f)
    a[..., 3] = np.where(region, a[..., 3] * f, a[..., 3])
    return a

poses = {
    "play": "zara_pose_play_rope.png",
    "sit": "zara_pose_sit.png",
    "lie": "zara_pose_lie_down.png",
    "sleep": "zara_pose_sleep.png",
    "jump": "zara_pose_jump.png",
    "shake": "zara_pose_shake_hands.png",
    "stand": "zara_pose_stand.png",
}
for key, fn in poses.items():
    a = load(f"{SRC}/cutouts/{fn}")
    if key == "play":
        a = fix_shadow(fix_mouth(a))
    if key == "sit":
        a = soften_sit_paw(a)
    a = trim(a)
    im = save_webp(a, f"zara_{key}.webp", 86, 1000)
    meta[key] = {"w": im.width, "h": im.height}

buttons = {"play": "play", "sit": "sit", "lie": "lie_down", "sleep": "sleep", "jump": "jump", "shake": "shake_hands", "stand": "stand"}
for key, fn in buttons.items():
    a = load(f"{SRC}/buttons/zara_button_{fn}.png")
    save_webp(a, f"btn_{key}.webp", 88, 320)

json.dump(meta, open(os.path.join(OUT, "poses.json"), "w"), indent=1)
print(meta)
