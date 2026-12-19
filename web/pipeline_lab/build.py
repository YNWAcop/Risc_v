"""将 web/pipeline_lab 与 web/shared/sim.js 打包为根目录单文件 RV32-Lab.html。"""
from pathlib import Path
import re

root = Path(__file__).resolve().parent
repo = root.parent.parent


def read(rel_path: str) -> str:
    return (root / rel_path).read_text(encoding="utf-8")


page = re.sub(
    r'<link rel="stylesheet" href="([^"]+\.css)">',
    lambda m: "<style>\n" + read(m[1]) + "\n</style>",
    read("index.html"),
)
page = re.sub(
    r'<script src="([^"]+\.js)"></script>',
    lambda m: "<script>" + read(m[1]) + "</script>",
    page,
)
(repo / "RV32-Lab.html").write_text(page, encoding="utf-8")
print("Built:", repo / "RV32-Lab.html")
