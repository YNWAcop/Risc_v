import http.server as http, pathlib, serial, serial.tools.list_ports, threading, time, webbrowser, sys
root=pathlib.Path(__file__).resolve().parent
ports=[p.device for p in serial.tools.list_ports.comports() if (p.vid,p.pid)==(0x403,0x6010)]
if len(ports)!=1: sys.exit('Expected one Digilent UART. Found '+str(ports))
port=serial.Serial(ports[0],115200,timeout=.3)
lock=threading.Lock()
frame=(0,b'')
def receive():
 global frame
 try:
  while True:
   line=port.readline(2600).strip()
   if line.startswith(b'RV3 '): frame=time.monotonic(),line
 except serial.SerialException: print('USB disconnected. Restart after reconnecting.')
class Handler(http.BaseHTTPRequestHandler):
 def do_POST(self):
  if self.path!='/mask' or self.headers.get('Host')!='127.0.0.1:8765' or self.headers.get('Origin')!='http://127.0.0.1:8765' or self.headers.get('Content-Type')!='application/octet-stream' or self.headers.get('Content-Length')!='684':return self.send_error(403)
  import functools,operator
  msg=self.rfile.read(684)
  if len(msg)!=684 or msg[:2]!=bytes([165,92]) or msg[682]>31 or functools.reduce(operator.xor,msg[2:]):return self.send_error(400)
  with lock: port.write(msg)
  self.send_response(204)
  self.end_headers()
 def do_GET(self):
  if self.headers.get('Host')!='127.0.0.1:8765': return self.send_error(403)
  if self.path=='/':
   data=(root/'Live.html').read_bytes()
   mime='text/html; charset=utf-8'
  elif self.path=='/frame':
   stamp,line=frame
   data=line if time.monotonic()-stamp<.6 else b''
   mime='text/plain'
  else: return self.send_error(404)
  self.send_response(200)
  self.send_header('Cache-Control','no-store')
  self.send_header('Content-Type',mime)
  self.send_header('Content-Length',str(len(data)))
  self.end_headers()
  self.wfile.write(data)
 def log_message(self,*args): pass
server=http.ThreadingHTTPServer(('127.0.0.1',8765),Handler)
threading.Thread(target=receive,daemon=True).start()
print(ports[0],'http://127.0.0.1:8765  Ctrl+C to close',flush=True)
if '--quiet' not in sys.argv:webbrowser.open('http://127.0.0.1:8765')
try: server.serve_forever()
finally: port.close()

