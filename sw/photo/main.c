// Bare-metal Cortex-A9, OCM only. USB UART1 and a single AXI GPIO slave.
typedef unsigned int u32;
typedef unsigned char byte;
#define R(a) (*(volatile u32*)(a))
#define U(i) R(0xe0001000+(i))
#define GPIO 0x41200000
#define OP(n) ((u32)(n)<<28)
static byte image[4096],sample[4096],packet[4355];
static u32 code[64],len,n,pred,manual,page,pos,rev,old,lights=~0u;
static void tx(byte c){while(U(44)&16){} U(48)=c;}
static void select_bus(u32 x){
 R(GPIO+8)=x;
 __asm__ volatile("dsb sy":::"memory");
 for(int i=0;i<12;i++)__asm__ volatile("nop");
}
static void command(u32 x){select_bus(0);select_bus(x);select_bus(0);}
static u32 rd(u32 x){select_bus(x);return R(GPIO);}
static u32 stat(u32 i){return rd(OP(8)|i);}
static void load(int start){
 command(OP(4)|len|(pred<<8));
 for(u32 i=0;i<len;i++){
  u32 ins=i?code[i]:(n<<20)|0x613;
  command(OP(1)|(ins&65535));
  command(OP(2)|(i<<16)|(ins>>16));
 }
 for(u32 y=0;y<n+2;y++)for(u32 x=0;x<n+2;x++){
  u32 v=(x&&y&&x<=n&&y<=n)?sample[(y-1)*n+x-1]:0;
  command(OP(3)|((y*66+x)<<8)|v);
 }
 rev++;
 if(start)command(OP(5));
}
static void resize(u32 size){
 n=size;pos=0;
 for(u32 y=0;y<n;y++)for(u32 x=0;x<n;x++)
  sample[y*n+x]=image[(((2*y+1)*32/n)*64)+((2*x+1)*32/n)];
}
static u32 group(u32 out){
 u32 bits=0;
 for(u32 i=0;i<4;i++){
  u32 j=pos*4+i;
  bits=bits*2+(j<n*n && (out?rd(OP(9)|j):sample[j])>=128);
 }
 return bits;
}
// Quick XLAP panel. page 8 is armed, 15 retains a completed result after exit.
enum { ARMED=8, ENTERED, SEND, LOADED, CONFIRMED, STARTED, FINISHED, EXITED };
static void quick(u32 s,u32 k,u32 sw){
 if(page==STARTED && (s&25)){page=FINISHED;rev++;}
 if(k&8){
  if(page==ARMED||page==EXITED){manual=2;page=ENTERED;pos=0;}
  else {if(page==STARTED)command(OP(7));manual=0;page=page==FINISHED?EXITED:ARMED;pos=0;}
  rev++;
 }else if((k&4)&&manual==2&&page!=STARTED){
  page=SEND;pos=0;rev++;
 }else if((k&2)&&(page==LOADED||page==CONFIRMED||page==FINISHED)){
  if(sw && !(sw&(sw-1))){
   resize(8*sw);
   // Fixed template: penultimate ADDI x2,x2,66-N skips the padding.
   code[len-2]=((66-n)<<20)|0x10113;
   load(0);page=CONFIRMED;pos=sw;
  }else{page=LOADED;pos=16;}
  rev++;
 }else if((k&1)&&page==CONFIRMED){
  command(OP(5));page=STARTED;rev++;
 }
 u32 rgb=page==STARTED?0x20:(page==FINISHED||page==EXITED)?(s&24?0x40:0x70):0x10;
 u32 value=rgb|((page>=CONFIRMED&&page<=FINISHED)?pos:0);
 if(lights!=value){command(OP(11)|value);lights=value;}
}

static void panel(void){
 u32 s=stat(0),buttons=(s>>8)&15,k=buttons&~old,sw=(s>>12)&15;
 old=buttons;
 if(page>=ARMED){quick(s,k,sw);return;}
 if(!manual||!len)k=0;
 if(k){
  if(page==0){
   if(k&8){
    command(OP(7));page=sw&3;pos=0;
    if(page==0)load(0);
    if(page==1)command(OP(4)|len|(pred<<8));
    if(page==3){resize(8u<<(sw>>2));load(0);}
   }else if(k&2)command(OP(7));
   else if(k&4){if(!(s&3))command(OP(6));}
   else if(k&1){if(s&9)load(1);else command(OP(5));}
  }else if(k&8){
   if(page==1||page==3)load(0);
   page=0;
  }else if(page==3){
   if(k&4){resize(n>=64?8:n*2);load(0);}
   else if(k&1){load(0);page=0;}
  }else{
   u32 groups=(n*n+3)/4;
   if(k&4){pos=0;if(page==1)for(u32 i=0;i<n*n;i++)sample[i]=0;}
   else if(k&2)pos=pos?pos-1:groups-1;
   else if(k&1){
    if(page==1)for(u32 i=0;i<4;i++) if(pos*4+i<n*n)sample[pos*4+i]=(sw&(8>>i))?255:0;
    pos=pos+1==groups?0:pos+1;
   }
  }
  rev++;
 }
 u32 value;
 if(page==1)value=0x50|group(0);
 else if(page==2)value=0x30|((s&1)?group(1):0);
 else if(page==3)value=0x60|(n==8?1:n==16?2:n==32?4:8);
 else value=(s&24?0x40:s&1?0x70:s&2?0x20:0x10)|
   (buttons&2?stat(1)&15:((!!stat(7))<<3)|((!!stat(5))<<2)|((!!stat(6))<<1)|(s&1));
 if(!manual)value&=0x70;
 if(value!=lights){command(OP(11)|value);lights=value;}
}
static byte check;
static void put(byte b){check^=b;tx(b);}
static void word(u32 v){for(int i=0;i<4;i++)put(v>>(8*i));}
static void reply(int full){
 u32 s=stat(0);
 tx('R');tx('5');check=0;
 word(s);
 for(int i=1;i<=10;i++)word(stat(i));
 word(n);word(rev);word(manual);word(page);word(pos);
 if(full){
  for(u32 i=0;i<n*n;i++)put(sample[i]);
  for(u32 i=0;i<n*n;i++)put((s&1)?rd(OP(9)|i):0);
  for(int i=0;i<32;i++){word(rd(OP(10)|i));word(rd(OP(10)|32|i));}
 }
 tx(check);
}
static int accept(int keys){
 u32 size=packet[0],count=packet[1],flags=packet[2];
 if(keys&&(manual!=2||page!=SEND||size!=64||count!=26||flags>1))return 0;
 if(size<8||size>64||!count||count>64||flags>3)return 0;
 if((flags&2)&&size!=8&&size!=16&&size!=32&&size!=64)return 0;
 for(u32 i=0;i<count;i++){
  u32 v=0;
  for(int j=0;j<4;j++)v|=(u32)packet[3+4*i+j]<<(8*j);
  if(i==0 && v!=((size<<20)|0x613))return 0;
 }
 for(u32 i=0;i<count;i++){
  u32 v=0;
  for(int j=0;j<4;j++)v|=(u32)packet[3+4*i+j]<<(8*j);
  code[i]=v;
 }
 for(u32 i=0;i<4096;i++)image[i]=packet[259+i];
 if(keys){
  pred=flags&1;len=count;resize(64);page=LOADED;rev++;
  return 1;
 }
 pred=flags&1;manual=flags>>1;len=count;page=0;resize(size);load(!manual);
 return 1;
}
// L packet: count, prediction flag, 64 little-endian instructions.
// The photo sampler and the x12 dimension convention are bypassed here.
static int load_lab(void){
 u32 count=packet[0];
 if(!count||count>64||packet[1]>1)return 0;
 manual=0;page=0;n=0;len=0;pos=0;rev++;
 command(OP(4)|512|count|((u32)packet[1]<<8));
 for(u32 i=0;i<count;i++){
  const byte *p=packet+2+4*i;
  command(OP(1)|p[0]|((u32)p[1]<<8));
  command(OP(2)|(i<<16)|p[2]|((u32)p[3]<<8));
 }
 command(OP(5));
 return 1;
}
static void read_lab(void){
 u32 s=stat(0),a=packet[0];
 if((s&0x5f)!=0x41 || (a&3)){tx('E');return;}
 tx('M');check=0;put(a);word(rev);word(rd(OP(12)|a));tx(check);
}
void test_main(void){
 U(0)=40;U(0)=43;while(U(0)&3){}
 U(4)=32;U(24)=62;U(52)=13;U(0)=20;
 select_bus(0);
 for(;;){
  if(!(U(44)&2)){
   byte b=U(48);
   if(b=='Y'||b=='Z'){
    if(b=='Y'){if(page<ARMED){manual=0;page=ARMED;pos=0;rev++;}}
    else if(page>=ARMED){manual=0;page=0;pos=0;rev++;}
    tx('K');
   }else if(b=='Q'||b=='P'||b=='L'||b=='M'){
    u32 size=b=='M'?1:b=='L'?258:sizeof packet;
    byte sum=0;u32 i=0;
    for(;i<=size;i++){
     u32 limit=3000000;
     while((U(44)&2)&&--limit){}
     if(!limit)break;
     byte c=U(48);sum^=c;
     if(i<size)packet[i]=c;
    }
    if(i!=size+1||sum)tx('E');
    else if(b=='M')read_lab();
    else tx((b=='L'?load_lab():accept(b=='Q'))?'K':'E');
   }else if(b=='?'||b=='F')reply(b=='F');
  }
  panel();
 }
}
