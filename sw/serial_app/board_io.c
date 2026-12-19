#include "board_io.h"
#ifdef BOARD_HOST
extern uint32_t mock_gpio[4];
#define REG(i) mock_gpio[i]
#else
#define REG(i) (*(volatile uint32_t *)(BOARD_GPIO_BASE+4u*(i)))
#endif
static board_event_t fifo[16];
static unsigned event_view;
static unsigned head,tail,hold,count[8];
static uint32_t dropped;
static uint8_t stable;
static board_state_t state;
static void lights(void){
 if(event_view)return;
 REG(2)=1u<<(hold?BOARD_BUSY:state);
}
void board_io_init(void){
 event_view=0;head=tail=hold=dropped=0;
 for(unsigned i=0;i<8;i++)count[i]=0;
 state=BOARD_IDLE;
 REG(1)=255; REG(3)=0;
 stable=(uint8_t)REG(0);
 lights();
}
void board_io_set_state(board_state_t s){
 if((unsigned)s>BOARD_ERROR)s=BOARD_ERROR;
 if(s==BOARD_BUSY)hold=300;
 if(s==BOARD_ERROR)hold=0;
 state=s;lights();
}
uint8_t board_io_switches(void){return stable>>4;}
uint32_t board_io_dropped(void){return dropped;}
board_event_t board_io_next_event(void){
 while(head!=tail){
   board_event_t e=fifo[tail];tail=(tail+1)&15;
   if(e!=BOARD_RUN || state!=BOARD_BUSY)return e;
 }
 return BOARD_NONE;
}
void board_io_tick_ms(void){
 uint8_t raw=(uint8_t)REG(0);
 if(hold && --hold==0)lights();
 for(unsigned i=0;i<8;i++){
   unsigned bit=1u<<i;
   if(!((stable^raw)&bit)){count[i]=0;continue;}
   if(++count[i]<15)continue;
   stable^=bit;count[i]=0;
   if(i>=4 || !(stable&bit) || (i==2 && state==BOARD_BUSY))continue;
   unsigned next=(head+1)&15;
   if(next==tail){dropped++;continue;}
   fifo[head]=(board_event_t)(i+1);head=next;
 }
}

void board_io_events(unsigned done,unsigned fwd,unsigned stall,unsigned redirect){
 event_view=1;
 REG(2)=(!!done)|((!!fwd)<<1)|((!!stall)<<2)|((!!redirect)<<3);
}
void board_io_status_view(void){event_view=0;lights();}
void board_panel_init(board_panel_t *p){
 const uint8_t heart[8]={0,36,126,126,126,60,24,0};
 p->cursor=p->mode=0;
 for(unsigned i=0;i<64;i++)p->bits[i]=(heart[i/8]>>(7-i%8))&1;
}
board_action_t board_panel_input(board_panel_t *p,board_page_t page,
                               board_event_t e,uint8_t switches){
 if(e==BOARD_NONE || (unsigned)e>BOARD_RESTORE)return C_NOOP;
 if(page==C_DRAW){
   if(e==BOARD_NEXT_VIEW){
     for(unsigned j=0;j<4;j++){
       unsigned i=4*p->cursor+j;
       p->bits[i]=(i<8 || i>=56 || i%8==0 || i%8==7)?0:((switches>>(3-j))&1);
     }
     p->cursor=(p->cursor+1)&15;
   }else if(e==BOARD_PREV_VIEW)p->cursor=(p->cursor+15)&15;
   else if(e==BOARD_RUN){
     for(unsigned i=0;i<64;i++)p->bits[i]=0;
     p->cursor=0;
   }else return C_SUBMIT;
   return C_CHANGED;
 }
 if(page==C_DEBUG){
   static const board_action_t a[]={C_NOOP,C_RESUME,C_PAUSE,C_STEP,C_RESTORE};
   return a[e];
 }
 if(e==BOARD_RUN)p->mode=switches&15;
 static const board_action_t m[]={C_NOOP,C_NEXT,C_PREV,C_START,C_RESTORE};
 return m[e];
}
