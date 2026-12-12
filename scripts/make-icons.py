from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
size = 512
image = Image.new('RGBA', (size, size), (0, 0, 0, 0))
draw = ImageDraw.Draw(image)
draw.rounded_rectangle((8, 8, 504, 504), radius=116, fill=(76, 118, 105, 255))
cream = (255, 250, 240, 255)
tusk = (240, 203, 137, 255)
ink = (37, 52, 47, 255)
draw.ellipse((116, 82, 396, 378), fill=cream)
draw.ellipse((44, 178, 192, 330), fill=cream)
draw.ellipse((320, 178, 468, 330), fill=cream)
draw.rounded_rectangle((170, 286, 342, 414), radius=72, fill=cream)
draw.arc((112, 250, 252, 424), 100, 278, fill=tusk, width=36)
draw.arc((260, 250, 400, 424), 262, 80, fill=tusk, width=36)
draw.rounded_rectangle((225, 270, 289, 442), radius=31, fill=(214, 154, 74, 255))
draw.ellipse((189, 177, 219, 207), fill=ink)
draw.ellipse((293, 177, 323, 207), fill=ink)
for px in (16, 32, 48, 128):
    image.resize((px, px), Image.Resampling.LANCZOS).save(root / 'extension' / 'icons' / f'icon{px}.png')
