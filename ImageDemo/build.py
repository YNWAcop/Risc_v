"""Build a portable HTML file with all assets inline. Python 3, no packages."""
from pathlib import Path
import re
root = Path(__file__).resolve().parent
def read(name):
    return (root / name).read_text(encoding="utf-8")
page = re.sub(
    r'<link rel="stylesheet" href="([\w.-]+\.css)">',
    lambda match: '<style>\n' + read(match[1]) + '\n</style>',
    read('index.html'),
)
page = re.sub(r'<script src="([\w.]+)"></script>', lambda m:'<script>'+read(m[1])+'</script>', page)
(root/'RV32-Image.html').write_text(page,encoding="utf-8")

