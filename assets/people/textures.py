"""将 Rocketbox 色彩图转为 glTF 可嵌入的 JPEG / PNG。"""
from base64 import b64encode
from io import BytesIO
from pathlib import Path
import sys

from PIL import Image

for filename in sys.argv[1:]:
    path = Path(filename)
    alpha = "opacity" in path.stem
    kind = "png" if alpha else "jpeg"
    with Image.open(path) as image:
        image.thumbnail((512, 512) if alpha else (768, 768), Image.Resampling.LANCZOS)
        if alpha:
            image = image.quantize(colors=256)
        buf = BytesIO()
        image.save(buf, kind, quality=87)
        print(f"data:image/{kind};base64," + b64encode(buf.getvalue()).decode("ascii"))
