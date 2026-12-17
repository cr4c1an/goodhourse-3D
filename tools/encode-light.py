"""将 CPU 烘焙器输出的四个数据通道无损封装为 PNG。"""
from pathlib import Path
from math import isqrt
from PIL import Image

data = Path('light.rgba').read_bytes()
size = isqrt(len(data) // 4)
Image.frombytes('RGBA', (size, size), data).save('light.png', compress_level=7)
