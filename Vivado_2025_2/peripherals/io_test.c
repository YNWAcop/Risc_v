/* Dedicated Cortex-A9 #0 test only. No UART or application BSP required. */
#include "board_io.h"
#define TIMER(i) (*(volatile unsigned *)(0xf8f00600u+4u*(i)))
volatile unsigned last_switches;
void test_main(void){
 board_io_init();
 TIMER(2)=0; TIMER(0)=333332; TIMER(3)=1; TIMER(2)=3;
 unsigned remaining=0;
 for(;;){
   if(!(TIMER(3)&1))continue;
   TIMER(3)=1;
   board_io_tick_ms();
   last_switches=board_io_switches();
   if(remaining && !--remaining)board_io_set_state(BOARD_PASS);
   switch(board_io_next_event()){
    case BOARD_NEXT_VIEW: remaining=0;board_io_set_state(BOARD_PASS);break;
    case BOARD_PREV_VIEW: remaining=0;board_io_set_state(BOARD_ERROR);break;
    case BOARD_RUN: remaining=700;board_io_set_state(BOARD_BUSY);break;
    case BOARD_RESTORE: remaining=0;board_io_set_state(BOARD_IDLE);break;
    default: break;
   }
 }
}
