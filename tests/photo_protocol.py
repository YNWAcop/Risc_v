"""Protocol and RTL fixture checks. No serial device required."""
import sys
from pathlib import Path
import base64
import struct
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'board/photo'))
import bridge

def gray(path):
    return bytes(int(x,16) for x in (ROOT/'tests'/path).read_text().split())
cat=gray('cat64.hex')
pixels=gray('cat64-rtl.hex')
assert len(cat)==len(pixels)==4096
def at(y,x):
    return cat[64*y+x] if 0<=x<64 and 0<=y<64 else 0
for i,p in enumerate(pixels):
    y,x=divmod(i,64)
    v=9*cat[i]-sum(at(y+j,x+k) for j in (-1,0,1) for k in (-1,0,1))
    assert p==255*(abs(v)>48)
packet=bridge.pack(dict(n=64,manual=False,predict=True,words=[64<<20|0x613],gray=base64.b64encode(cat)))
assert len(packet)==4357 and packet[0:4]==b'P@\x01\x01' and bridge.xor(packet[1:])==0 and packet[260:-1]==cat
class Port:
    def write(self,v):
        assert v==b'F'
    def read(self,n):
        out,self.data=self.data[:n],self.data[n:]
        return out
bridge.port=Port()
body=struct.pack('<16I',0x52560021,119244,4160,67,4095,0,0,67,0,64,4096,64,1,0,0,0)+cat+pixels+bytes(256)
bridge.port.data=b'R5'+body+bytes([bridge.xor(body)])
r=bridge.snapshot(True)
assert r['n']==64 and bytes(r['pixels'])==pixels and r['misses']==67
print('PASS: packet, readback and 4096 real-photo XSim output pixels')
lab=bridge.pack_lab({'words':[0x02a00093,0x102023,0x2103,0x210633]})
assert len(lab)==260 and lab[:3]==b'L\x04\x00' and bridge.xor(lab[1:])==0
assert struct.unpack_from('<I',lab,3)[0]==0x02a00093
class Query(Port):
    def reset_input_buffer(self): self.data=b""
    def write(self,v):
        assert v==bytes([77,252,252])
        data=struct.pack('<BII',252,17,7)
        self.data=b'M'+data+bytes([bridge.xor(data)])
bridge.port=Query()
assert bridge.memory({'address':252,'rev':17})['value']==7
for addr,rev in [(252,16),(-4,17),(256,17),(3,17),(True,17)]:
    try:
        bridge.memory({'address':addr,'rev':rev})
        raise AssertionError('invalid query accepted')
    except ValueError:
        pass
print('PASS: program encoding, DMEM address, bounds, alignment and run revision')
