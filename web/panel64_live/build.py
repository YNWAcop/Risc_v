"""将 web/panel64_live、web/shared 与最新 RV32-Image.html 打包为 Live.html 与根目录 RV32-Photo64.html。"""
from pathlib import Path
import base64
import json

root = Path(__file__).resolve().parent
repo = root.parent.parent
shared = root.parent / "shared"


def read(p: Path) -> str:
    return p.read_text(encoding="utf-8-sig")


# 优先内嵌最新构建的 A+B 合并实验台 RV32-Image.html
original_html = repo / "RV32-Image.html"
if not original_html.exists():
    raise FileNotFoundError(f"请先运行 web/image_studio/build.py 生成 {original_html}")

html = read(root / "layout.html").replace(
    "<div class=cols>", read(root / "photo.html") + "<div class=cols>"
)
js = (
    read(shared / "sim.js")
    + "\n"
    + read(shared / "pixels.js")
    + "\nconst original="
    + json.dumps(read(original_html)).replace("</", "<\\/")
    + ";\n"
    + read(root / "live.js")
    + '\nconst catSource="data:image/png;base64,'
    + base64.b64encode((root / "assets" / "eurocat.png").read_bytes()).decode()
    + '";\n'
    + read(root / "photo.js")
)
out_html = html + "<script>" + js + "</script></body></html>"

board_live = repo / "board" / "unified" / "Live.html"
board_live.parent.mkdir(parents=True, exist_ok=True)
board_live.write_text(out_html, encoding="utf-8")
(repo / "RV32-Unified.html").write_text(out_html, encoding="utf-8")
print("Built:", board_live, "and", repo / "RV32-Unified.html")
