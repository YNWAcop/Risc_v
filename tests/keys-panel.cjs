// Host-side state-machine checkPanel. No actual GPIO or UART access.
const fs=require('fs'),cp=require('child_process'),path=require('path'),os=require('os'),assert=require('assert/strict');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rv-keys-'));
const binary=require('../web/photo/binary');
require('../web/shared/sim');
const words=binary.compile('heart',null,'xlap',64).words;
let src=fs.readFileSync('sw/photo/main.c','utf8').replace(/static void tx[\s\S]*?static void load\(/,`
static u32 status,last;
static void command(u32 v){last=v;}
static u32 rd(u32 x){return 0;}
static u32 stat(u32 i){return status;}
static void tx(byte v){}
static void load(`).split('void test_main')[0];
src+='\n#define assert(x) if(!(x)) return -1;\n'+`
int checkPanel(int sw){
 u32 w[]={${words.join(',')}};
 {
  page=ARMED;manual=0;status=0;quick(0,8,0);assert(page==ENTERED&&!(lights&15));
  quick(0,4,0);assert(page==SEND);packet[0]=64;packet[1]=26;packet[2]=1;
  for(int j=0;j<sizeof w;j++)packet[3+j]=((byte*)w)[j];assert(accept(1));assert(page==LOADED);
  quick(0,1,sw);assert(page==LOADED);
  quick(0,2,sw);
  if(!sw||(sw&(sw-1))){assert(page==LOADED&&!(lights&15));return 0;}
  assert(page==CONFIRMED&&(lights&15)==sw&&n==8*sw);
  
  quick(0,1,sw);assert(page==STARTED);quick(1,0,sw);assert(page==FINISHED);
  quick(1,8,sw);assert(page==EXITED&&!manual&&!(lights&15));
 }
 return code[len-2];
}`;
src+='\nint main(void){for(int i=0;i<16;i++){int valid=i&&!(i&(i-1));int expected=valid?(((66-i*8)<<20)|0x10113):0;if(checkPanel(i)!=expected)return 1+i;}return 0;}';
const f=path.join(dir,'panel.c'),out=path.join(dir,'panel.exe');fs.writeFileSync(f,src);
const llvm=process.env.LLVM_BIN||'D:/vivado/2025.2/tps/llvm/7.0/win64/bin/';
cp.execFileSync(llvm+'clang.exe',['-O1','-ffreestanding','-emit-llvm','-c',f,'-o',out+'.bc']);
cp.execFileSync(llvm+'lli.exe',[out+'.bc']);
for(const sw of [1,2,4,8]){
 const n=sw*8,step=((66-n)<<20)|0x10113;
 const w=words.slice();w[0]=(n<<20)|0x613;w[w.length-2]=step;
 const bits=Array.from({length:n*n},(_,i)=>+(i%7!==0));
 const r=Sim.run({choice:1,words:w,predict:true,photo:{n,bits}});
 assert.deepEqual(r.pixels,require('../web/shared/pixels').reference(bits,n).map(v=>255*v));
 console.log('PASS',n,r.pixels.length);
}

