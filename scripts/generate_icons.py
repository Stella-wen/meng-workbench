from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
FONT = Path(r"C:\Windows\Fonts\msyhbd.ttc")


def make_icon(size: int, filename: str) -> None:
    scale = size / 512
    image = Image.new("RGB", (size, size), "#163d2b")
    draw = ImageDraw.Draw(image)
    margin = round(54 * scale)
    radius = round(92 * scale)
    border = max(2, round(8 * scale))

    draw.rounded_rectangle(
        (margin, margin, size - margin, size - margin),
        radius=radius,
        fill="#295a43",
        outline="#6f9d83",
        width=border,
    )

    font = ImageFont.truetype(str(FONT), round(238 * scale))
    label = "孟"
    bounds = draw.textbbox((0, 0), label, font=font)
    width = bounds[2] - bounds[0]
    height = bounds[3] - bounds[1]
    x = (size - width) / 2 - bounds[0]
    y = (size - height) / 2 - bounds[1] - round(8 * scale)
    draw.text((x, y), label, font=font, fill="#f5f8f6")
    image.save(PUBLIC / filename, format="PNG", optimize=True)


if __name__ == "__main__":
    make_icon(180, "apple-touch-icon.png")
    make_icon(192, "icon-192.png")
    make_icon(512, "icon-512.png")
