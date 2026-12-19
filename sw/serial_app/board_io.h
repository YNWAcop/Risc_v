#ifndef RV_BOARD_IO_H
#define RV_BOARD_IO_H
#include <stdint.h>
#define BOARD_GPIO_BASE 0x41200000u
typedef enum { BOARD_NONE, BOARD_NEXT_VIEW, BOARD_PREV_VIEW, BOARD_RUN, BOARD_RESTORE } board_event_t;
typedef enum { BOARD_IDLE, BOARD_BUSY, BOARD_PASS, BOARD_ERROR } board_state_t;
void board_io_init(void);
/* Call once every millisecond. All API calls must be serialized. */
void board_io_tick_ms(void);
board_event_t board_io_next_event(void);
void board_io_set_state(board_state_t s);
uint8_t board_io_switches(void);
uint32_t board_io_dropped(void);
/* Optional adapter. Only call in the user-selected submode. */
typedef enum { C_MENU, C_DRAW, C_DEBUG } board_page_t;
typedef enum { C_NOOP, C_NEXT, C_PREV, C_START, C_RESTORE, C_CHANGED,
 C_SUBMIT, C_STEP, C_PAUSE, C_RESUME } board_action_t;
typedef struct { uint8_t bits[64],cursor,mode; } board_panel_t;
void board_panel_init(board_panel_t *p);
board_action_t board_panel_input(board_panel_t *p,board_page_t page,
                               board_event_t e,uint8_t switches);
void board_io_events(unsigned complete,unsigned forward,unsigned stall,unsigned redirect);
void board_io_status_view(void);
#endif
