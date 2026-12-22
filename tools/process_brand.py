"""Build Dex Eyes brand images and official token logos from the supplied originals.

Usage: python3 tools/process_brand.py <folder with originals>
Expected files: dexeyes.jpg, eyes_banner.jpg, pleko.jpg, wikicat.jpg, gracia.jpg, snowcat.jpg
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFilter

SRC = sys.argv[1] if len(sys.argv) > 1 else "."
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BRAND = os.path.join(ROOT, "assets/brand")
TOK = os.path.join(ROOT, "assets/tokens")


def circle(im, cx, cy, r, out_size):
    im = im.convert("RGB").crop((cx - r, cy - r, cx + r, cy + r))
    big = Image.new("L", (im.width * 4, im.height * 4), 0)
    ImageDraw.Draw(big).ellipse((0, 0, big.width - 1, big.height - 1), fill=255)
    mask = big.resize(im.size, Image.LANCZOS)
    out = im.convert("RGBA")
    out.putalpha(mask)
    out = out.resize((out_size, out_size), Image.LANCZOS)
    return out.filter(ImageFilter.UnsharpMask(radius=1.2, percent=60, threshold=2))


def main():
    os.makedirs(BRAND, exist_ok=True)
    os.makedirs(TOK, exist_ok=True)
    o = lambda n: Image.open(os.path.join(SRC, n))

    logo = o("dexeyes.jpg").convert("RGB")
    logo.save(os.path.join(BRAND, "dexeyes-logo.jpg"), quality=92, optimize=True)
    # Owl mark: circle around the gold ring on the left of the wordmark
    mark = circle(logo, 182, 180, 168, 512)
    mark.save(os.path.join(BRAND, "dexeyes-mark.png"), optimize=True)
    mark.resize((192, 192), Image.LANCZOS).save(os.path.join(BRAND, "icon-192.png"), optimize=True)
    mark.resize((64, 64), Image.LANCZOS).save(os.path.join(BRAND, "favicon.png"), optimize=True)
    mark.resize((180, 180), Image.LANCZOS).save(os.path.join(BRAND, "apple-touch-icon.png"), optimize=True)
    # Square icon on black (for app icons / social)
    sq = Image.new("RGB", (1024, 1024), (0, 0, 0))
    m = mark.resize((820, 820), Image.LANCZOS)
    sq.paste(m, (102, 102), m)
    sq.save(os.path.join(BRAND, "icon-1024.png"), optimize=True)

    banner = o("eyes_banner.jpg").convert("RGB")
    banner.save(os.path.join(BRAND, "eyes-banner.jpg"), quality=90, optimize=True)

    circle(banner, 540, 292, 262, 256).save(os.path.join(TOK, "eyes.png"), optimize=True)
    circle(o("pleko.jpg"), 205, 104, 101, 256).save(os.path.join(TOK, "pleko.png"), optimize=True)
    circle(o("wikicat.jpg"), 188, 128, 120, 256).save(os.path.join(TOK, "wkc.png"), optimize=True)
    circle(o("gracia.jpg"), 200, 200, 197, 256).save(os.path.join(TOK, "gracia.png"), optimize=True)
    circle(o("snowcat.jpg"), 200, 200, 197, 256).save(os.path.join(TOK, "snowcat.png"), optimize=True)
    print("ok")


if __name__ == "__main__":
    main()
