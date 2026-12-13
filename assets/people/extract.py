"""从 Microsoft Rocketbox 的部分克隆中仅提取展示需要的源文件。"""
from pathlib import Path
import re
import subprocess
import sys

root = Path(sys.argv[1])
models = r"Avatars/Adults/(Female_Adult_(?:05|14)|Male_Adult_(?:02|08|09))/"
files = re.compile("Assets/(?:" + models + r"(?:Export/\1\.fbx|Textures/[^/]+_color\.tga)|"
                   r"Animations/all_animations_max_motextr_(?:xy/[fm]_(?:run|walk)_neutral|"
                   r"static/(?:[fm]_idle_breathe_01|f_sit_chair_breathe_01))\.max\.fbx)")
git = ["git", "-C", str(root)]
paths = subprocess.check_output([*git, "ls-tree", "-r", "--name-only", "HEAD", "Assets"], text=True)
for item in paths.splitlines():
    if files.fullmatch(item):
        path = root / item
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(subprocess.check_output([*git, "show", "HEAD:" + item]))
        print(item)
