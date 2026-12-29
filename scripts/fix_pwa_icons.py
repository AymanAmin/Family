"""Validate the generated PWA icons.

Android Chrome silently refuses to mint a WebAPK when icons are palette PNGs or the
maskable icon has no safe zone, so the build fails here instead.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from PIL import Image, ImageChops

EXPECTED = {
    "icon-192.png": 192,
    "icon-512.png": 512,
    "maskable-192.png": 192,
    "maskable-512.png": 512,
    "apple-touch-icon.png": 180,
    "notification-badge.png": 96,
}
SAFE_ZONE_RADIUS = 0.40


def validate(path: Path, size: int) -> None:
    if not path.is_file():
        raise FileNotFoundError(f"Required icon not found: {path}")
    with Image.open(path) as image:
        image.load()
        if (image.format, image.mode, image.size) != ("PNG", "RGBA", (size, size)):
            raise ValueError(f"{path.name}: expected {size}x{size} RGBA PNG, found {image.size} {image.mode} {image.format}")
        if path.name.startswith("maskable"):
            validate_safe_zone(path.name, image, size)
    print(f"[OK] {path.name}: PNG / RGBA / {size}x{size}")


def validate_safe_zone(name: str, image: Image.Image, size: int) -> None:
    rgb = image.convert("RGB")
    if image.getchannel("A").getextrema()[0] != 255:
        raise ValueError(f"{name}: maskable icons must be fully opaque")
    background = Image.new("RGB", rgb.size, rgb.getpixel((0, 0)))
    artwork = ImageChops.difference(rgb, background).convert("L").point(lambda v: 255 if v > 24 else 0)
    pixels = artwork.load()
    center = (size - 1) / 2
    limit = (size * SAFE_ZONE_RADIUS + 1) ** 2
    for y in range(size):
        for x in range(size):
            if pixels[x, y] and (x - center) ** 2 + (y - center) ** 2 > limit:
                raise ValueError(f"{name}: artwork leaves the maskable safe zone at {x},{y}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--icons-dir", default="public/icons")
    icons_dir = Path(parser.parse_args().icons_dir).resolve()
    for name, size in EXPECTED.items():
        validate(icons_dir / name, size)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"PWA icon validation failed: {exc}", file=sys.stderr)
        raise SystemExit(1)
