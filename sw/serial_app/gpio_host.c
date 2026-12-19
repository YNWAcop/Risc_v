#include "board_io.h"
#include <assert.h>
#include <stdio.h>
uint32_t mock_gpio[4];
static void feed(unsigned v,int n){mock_gpio[0]=v;while(n--)board_io_tick_ms();}
int main(void){
 board_io_init();assert(mock_gpio[2]==1);
 feed(1,10);feed(0,5);assert(board_io_next_event()==BOARD_NONE);
 feed(0xa1,800);assert(board_io_switches()==10);
 assert(board_io_next_event()==BOARD_NEXT_VIEW && board_io_next_event()==BOARD_NONE);
 feed(0,16);feed(2,16);feed(0,16);feed(4,16);feed(0,16);feed(8,16);
 assert(board_io_next_event()==BOARD_PREV_VIEW);
 assert(board_io_next_event()==BOARD_RUN);assert(board_io_next_event()==BOARD_RESTORE);
 board_io_set_state(BOARD_BUSY);feed(4,25);assert(board_io_next_event()==BOARD_NONE);
 board_io_set_state(BOARD_PASS);feed(0,274);assert(mock_gpio[2]==2);
 feed(0,1);assert(mock_gpio[2]==4);
 board_io_set_state(BOARD_ERROR);assert(mock_gpio[2]==8);
 for(int i=0;i<17;i++){feed(0,20);feed(1,20);}
 assert(board_io_dropped()==2);
 board_io_init();feed(1,100);assert(board_io_next_event()==BOARD_NONE);
 board_panel_t p;board_panel_init(&p);
 assert(p.bits[10]==1);
 board_panel_input(&p,C_DRAW,BOARD_RUN,0);
 for(int i=0;i<16;i++)board_panel_input(&p,C_DRAW,BOARD_NEXT_VIEW,15);
 int n=0;for(int i=0;i<64;i++)n+=p.bits[i];
 assert(n==36 && p.cursor==0);
 assert(board_panel_input(&p,C_DEBUG,BOARD_RUN,0)==C_STEP);
 assert(board_panel_input(&p,C_MENU,BOARD_RUN,12)==C_START && p.mode==12);
 board_io_events(1,3,5,0);assert(mock_gpio[2]==7);
 board_io_status_view();assert(mock_gpio[2]==1);
 puts("GPIO PASS");
}
