"""Draw synthetic supplement labels for the label-reading eval (Pillow, dev only).

Every label is fictional. A case lists what is printed; style options imitate real photos:
a slight tilt, a glare patch over one row, small print, a list layout, low contrast.
"""

import io
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT_DIR = Path("C:/Windows/Fonts")
FONTS = {"regular": "msyh.ttc", "bold": "msyhbd.ttc"}


def _font(size, bold=False):
    path = FONT_DIR / FONTS["bold" if bold else "regular"]
    if path.exists():
        return ImageFont.truetype(str(path), size)
    return ImageFont.load_default(size)


def render(case, scale=1.0):
    """PNG bytes of one label case."""
    style = case.get("style", {})
    small = style.get("small", False)
    base = int((22 if small else 28) * scale)
    width, height = int(900 * scale), int(760 * scale)
    paper = (246, 243, 236) if style.get("low_contrast") else (255, 255, 255)
    ink = (120, 120, 120) if style.get("low_contrast") else (20, 20, 20)
    image = Image.new("RGB", (width, height), paper)
    draw = ImageDraw.Draw(image)
    margin = int(40 * scale)
    y = margin
    draw.text((margin, y), case["title"], font=_font(int(base * 1.4), bold=True), fill=ink)
    y += int(base * 2.2)
    english = case.get("lang") == "en"
    header = case.get("facts_title") or ("Supplement Facts" if english else "营养成分表")
    draw.text((margin, y), header, font=_font(int(base * 1.1), bold=True), fill=ink)
    y += int(base * 1.7)
    serving = case["serving"]
    serving_line = (
        f"Serving Size {serving[0]} {serving[1]}    Servings Per Container {case['per']}"
        if english
        else f"每份 {serving[0]} {serving[1]}    每瓶 {case['per']} 份"
    )
    draw.text((margin, y), serving_line, font=_font(base), fill=ink)
    y += int(base * 1.6)
    draw.line((margin, y, width - margin, y), fill=ink, width=max(2, int(3 * scale)))
    y += int(base * 0.8)
    if style.get("layout") != "list":
        head = ("", "Amount", "%DV") if english else ("项目", "每份含量", "NRV%")
        draw.text((margin, y), head[0], font=_font(base, bold=True), fill=ink)
        draw.text((int(width * 0.52), y), head[1], font=_font(base, bold=True), fill=ink)
        draw.text((int(width * 0.8), y), head[2], font=_font(base, bold=True), fill=ink)
        y += int(base * 1.6)
    glare_row = None
    for row in case["rows"]:
        name, amount, unit, dv = row["name"], row["amount"], row["unit"], row.get("dv")
        if style.get("layout") == "list":
            text = f"{name}  {amount} {unit}" + (f"  ({dv}%)" if dv else "")
            draw.text((margin, y), text, font=_font(base), fill=ink)
        else:
            draw.text((margin, y), name, font=_font(base), fill=ink)
            draw.text((int(width * 0.52), y), f"{amount} {unit}", font=_font(base), fill=ink)
            draw.text((int(width * 0.8), y), f"{dv}%" if dv else "—", font=_font(base), fill=ink)
        if row.get("obscured"):
            glare_row = y
        y += int(base * 1.8)
    if case.get("use"):
        y += int(base * 0.6)
        draw.text((margin, y), case["use"], font=_font(int(base * 0.9)), fill=ink)
    if glare_row is not None:
        # A soft white glare across the value columns of one row.
        glare = Image.new("L", (width, height), 0)
        g = ImageDraw.Draw(glare)
        g.ellipse(
            (
                int(width * 0.42),
                glare_row - int(base * 0.8),
                width - margin,
                glare_row + int(base * 1.8),
            ),
            fill=235,
        )
        glare = glare.filter(ImageFilter.GaussianBlur(int(10 * scale)))
        image = Image.composite(Image.new("RGB", (width, height), (255, 255, 255)), image, glare)
    # Crop the empty paper below the last line.
    image = image.crop((0, 0, width, min(height, y + int(base * 2.4))))
    if style.get("tilt"):
        image = image.rotate(style["tilt"], expand=True, fillcolor=(210, 205, 195))
    if style.get("noise"):
        rng = random.Random(case["id"])
        pixels = image.load()
        for _ in range(int(image.width * image.height * 0.01)):
            x, yy = rng.randrange(image.width), rng.randrange(image.height)
            pixels[x, yy] = (180, 180, 180)
    buffer = io.BytesIO()
    image.save(buffer, "PNG", optimize=True)
    return buffer.getvalue()


def to_jpeg(png_bytes, quality=86):
    image = Image.open(io.BytesIO(png_bytes)).convert("RGB")
    buffer = io.BytesIO()
    image.save(buffer, "JPEG", quality=quality)
    return buffer.getvalue()


def export_samples(directory):
    """The demo's sample labels (cases with a "sample" key) as PNG files for the app."""
    import json

    cases = json.loads(Path(__file__).with_name("label_cases.json").read_text("utf-8"))["cases"]
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    written = []
    for case in cases:
        if case.get("sample"):
            path = directory / f"sample-{case['sample']}.png"
            path.write_bytes(render(case, scale=0.8))
            written.append(path.name)
    return written


if __name__ == "__main__":
    import sys

    print(export_samples(sys.argv[1] if len(sys.argv) > 1 else "../frontend/public/labels"))
