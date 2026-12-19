from pathlib import Path
import json,base64
def read(s):return Path(s).read_text(encoding='utf-8-sig')
html=read('layout.html').replace('<div class=cols>',read('photo.html')+'<div class=cols>')
js=read('sim.js')+'\n'+read('pixels.js')+'\nconst original='+json.dumps(read('Original.html')).replace('</','<\\/')+';\n'+read('live.js')
js+='\nconst catSource="data:image/png;base64,'+base64.b64encode(Path('eurocat.png').read_bytes()).decode()+'";\n'+read('photo.js')
Path('Live.html').write_text(html+'<script>'+js+'</script></body></html>',encoding='utf8')
