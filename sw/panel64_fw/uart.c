typedef unsigned int u32;
#define R(a) (*(volatile u32*)(a))
#define U(i) R(0xe0001000+(i))
#define T(i) R(0xf8f00600+(i))
static void receive(void);
static void tx(unsigned c){receive();while(U(44)&16){} U(48)=c;}
static void hex(u32 x){
 tx(' ');
 for(int i=28;i>=0;i-=4)tx("0123456789ABCDEF"[(x>>i)&15]);
}
static u32 read_word(int i){
 R(0x41200008)=i;
 __asm__ volatile("dsb sy":::"memory");
 for(int k=0;k<24;k++)__asm__ volatile("nop");
 return R(0x41200000);
}
static void receive(void){
 static unsigned char data[681];
 static unsigned n,check;
 while(!(U(44)&2)){
  unsigned c=U(48)&255;
  if(n==0){if(c==165)n++;continue;}
  if(n==1){n=c==92?2:c==165;check=0;continue;}
  if(n<683){data[n-2]=c;check^=c;n++;continue;}
  n=0;
  if(check!=c || data[680]>31)continue;
  for(unsigned i=0;i<680;i++){
   read_word(0x8000|(i<<5)|(data[i]>>4));
   read_word(0x8010|(i<<5)|(data[i]&15));
  }
  read_word(0x4000|data[680]);
  read_word(0);
 }
}
void test_main(void){
 U(0)=40;U(0)=43;while(U(0)&3){}
 U(4)=32;U(24)=62;U(52)=13;U(0)=20;
 T(8)=0;T(0)=25000000;T(12)=1;T(8)=3;
 for(;;){
  while(!(T(12)&1)){receive();} T(12)=1;
  u32 frame[267];
  read_word(15);
  for(unsigned i=0;i<11;i++)frame[i]=read_word(i);
  if((frame[6]&4096)||(frame[0]&(1u<<23)))continue;
  unsigned words=2u<<(2*(frame[0]&3));
  for(unsigned i=0;i<words;i++){
    u32 in=0,out=0;
    for(unsigned j=0;j<8;j++){
      unsigned pair=read_word(0x2000+i*8+j);
      in=(in<<4)|(pair>>4);out=(out<<4)|(pair&15);
    }
    frame[11+i]=in;frame[11+words+i]=out;
  }
  read_word(15);
  if(read_word(10)!=frame[10]||read_word(0)!=frame[0]||read_word(1)!=frame[1])continue;
  tx('R');tx('V');tx('3');
  u32 check=0;
  for(unsigned i=0;i<11+2*words;i++){hex(frame[i]);check^=frame[i];}
  hex(check);tx(10);
 }
}
