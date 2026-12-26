"""Local-only board transport. No computation of output pixels on the PC."""
import base64
import functools
import json
import operator
import pathlib
import struct
import time
import threading
lock=threading.Lock()
import webbrowser
import http.server
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
HOST = '127.0.0.1:8765'
FILES = {'/lab':'photo/lab.html','/lab.js':'photo/lab.js','/lab.css':'photo/lab.css',
         '/pixels.js':'shared/pixels.js', '/binary.js':'photo/binary.js',
         '/memory.js':'photo/memory.js','/menu.js':'photo/menu.js','/menu.css':'photo/menu.css',
         '/wave.js':'image_studio/wave.js','/sim.js':'shared/sim.js','/': 'photo/index.html', '/studio.js': 'photo/studio.js',
         '/style.css': 'photo/style.css', '/kernel.s': 'photo/kernel.s',
         '/assembler.js': 'image_studio/assembler.js', '/2cat.jpg': 'photo/2cat.jpg', '/cat.png': 'panel64_live/assets/chelsea.png'}
FIELDS = 'status cycles branches misses taken stalls forwards redirects retired x12 writes n rev manual page pos'.split()
port = None


def xor(data):
    return functools.reduce(operator.xor, data, 0)


def pack(job):
    words = job['words']
    n = job['n']
    if not (type(n) is int and 8 <= n <= 64 and 1 <= len(words) <= 64
            and words[0] == (n << 20 | 0x613)):
        raise ValueError('首条指令应为 addi x12,x0,N，N 为 8～64')
    if job['manual'] and n not in (8,16,32,64):
        raise ValueError('手动模式请选择 8、16、32 或 64')
    image = base64.b64decode(job['gray'], validate=True)
    if len(image) != 4096:
        raise ValueError('照片长度错误')
    flags = bool(job['predict']) + 2*bool(job['manual'])
    data = bytes([n,len(words),flags]) + struct.pack('<64I',*(words+[0]*(64-len(words)))) + image
    return b'P'+data+bytes([xor(data)])


def pack_lab(job):
    words=job['words']
    if not isinstance(words,list) or not 1<=len(words)<=64 or not all(
            type(w) is int and 0<=w<=0xffffffff for w in words):
        raise ValueError('需要 1～64 条 32 位机器码')
    payload=bytes([len(words),bool(job.get('predict'))])+struct.pack('<64I',*(words+[0]*(64-len(words))))
    return b'L'+payload+bytes([xor(payload)])


def memory(job):
    address=job['address']
    if type(address) is not int or not 0<=address<=252 or address%4:
        raise ValueError('DMEM 字节地址应为 0～252 的 4 的倍数')
    if not port:
        raise ValueError('开发板未连接')
    port.reset_input_buffer()
    port.write(bytes([77,address,address]))
    if receive(1)!=b'M':
        raise ValueError('请先完成一次课堂实验或通用程序')
    data=receive(9)
    a,rev,value=struct.unpack('<BII',data)
    if xor(data)!=receive(1)[0] or a!=address:
        raise ValueError('读回地址或校验错误')
    if job.get('rev')!=rev:
        raise ValueError('开发板已执行其他程序，请重新运行本次实验')
    return dict(address=a,rev=rev,value=value)


def receive(n):
    data = port.read(n)
    if len(data) != n:
        raise TimeoutError('串口超时，请确认已下载单核版 BIT 和 ELF')
    return data


def snapshot(full):
    port.write(b'F' if full else b'?')
    if receive(2) != b'R5':
        raise ValueError('串口协议不匹配')
    data = receive(64)
    result = dict(zip(FIELDS,struct.unpack('<16I',data)))
    count = result['n']**2
    if result['status']>>16 != 0x5256 or count > 4096:
        raise ValueError('PL 标识或分辨率错误')
    if full:
        block = receive(count*2+256)
        data += block
        result.update(gray=list(block[:count]), pixels=list(block[count:count*2]),
                      trace=list(struct.unpack('<32Q',block[count*2:])))
    if xor(data) != receive(1)[0]:
        raise ValueError('回读校验失败')
    return result


def keys(job):
    if not port:
        raise ValueError('未连接开发板')
    mode=job.get('action')
    if mode=='send':
        data=b'Q'+pack(job)[1:]
    elif mode in ('arm','leave'):
        data=b'Y' if mode=='arm' else b'Z'
    else:
        raise ValueError('未知按键操作')
    port.reset_input_buffer()
    port.write(data)
    if receive(1)!=b'K':
        raise ValueError('请确认新版 ELF 和按键步骤')
    return snapshot(False)


def board(job,lab=False):
    if not port:
        raise ValueError('未连接开发板，仅可预览输入和编译')
    port.reset_input_buffer()
    if job is not None:
        port.write(pack_lab(job) if lab else pack(job))
        if receive(1) != b'K':
            raise ValueError('固件拒绝程序或照片')
        if lab or not job['manual']:
            deadline = time.monotonic()+2
            while not snapshot(False)['status'] & 9:
                if time.monotonic()>deadline:
                    raise TimeoutError('等待执行超时')
    r=snapshot(True)
    if lab and (r["status"] & 0x5f)!=0x41:
        raise ValueError("程序未完成、超时或 SW 地址越界，请检查字对齐及新版位流")
    return r


class Handler(http.server.BaseHTTPRequestHandler):
    def answer(self, data, mime='application/json'):
        self.send_response(200)
        self.send_header('Content-Type', mime)
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def handle_request(self, post):
        if self.headers.get('Host') != HOST:
            return self.send_error(403)
        if post and (self.path not in ('/run','/execute','/memory','/keys') or self.headers.get('Origin')!='http://'+HOST
                     or self.headers.get_content_type()!='application/json'):
            return self.send_error(403)
        try:
            if post:
                length=int(self.headers['Content-Length'])
                if not 0<length<12000:
                    raise ValueError('请求长度无效')
                job=json.loads(self.rfile.read(length))
                with lock:
                    result=keys(job) if self.path=='/keys' else memory(job) if self.path=='/memory' else board(job,self.path=='/execute')
            elif self.path in FILES:
                f=ROOT/'web'/FILES[self.path]
                self.answer(f.read_bytes(),{'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
                      '.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.s':'text/plain; charset=utf-8'}[f.suffix])
                return
            elif self.path=='/state':
                with lock: result=snapshot(False) if port else {'error':'预览模式 · 未连接开发板'}
            elif self.path=='/read':
                with lock: result=board(None)
            else:
                return self.send_error(404)
        except Exception as exc:
            result={'error':str(exc)}
        self.answer(json.dumps(result).encode())

    def do_GET(self):
        self.handle_request(False)

    def do_POST(self):
        self.handle_request(True)

    def log_message(self,*args):
        pass


if __name__=='__main__':
    if '--preview' not in sys.argv:
        import serial
        import serial.tools.list_ports
        names=[p.device for p in serial.tools.list_ports.comports() if (p.vid,p.pid)==(0x403,0x6010)]
        if len(names)!=1:
            sys.exit('Expected one Digilent UART, found '+str(names))
        port=serial.Serial(names[0],115200, timeout=2, write_timeout=2)
    with http.server.ThreadingHTTPServer(('127.0.0.1',8765),Handler) as server:
        print('http://'+HOST, port.name if port else 'PREVIEW', flush=True)
        if '--quiet' not in sys.argv:
            webbrowser.open('http://'+HOST)
        server.serve_forever()
