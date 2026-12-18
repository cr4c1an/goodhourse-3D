"""将 CPU 烘焙器输出的四个数据通道无损封装为 PNG。"""
from pathlib import Path
from math import isqrt
from PIL import Image

for name in ('light', 'bounce', 'chroma'):
    data = Path(name + '.rgba').read_bytes()
    size = isqrt(len(data) // 4)
    Image.frombytes('RGBA', (size, size), data).save(name + '.png', compress_level=7)
