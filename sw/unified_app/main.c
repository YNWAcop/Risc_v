/**
 * 统一单模式 Zynq PS 端裸机主程序（A + B + C 全功能合一）
 *
 * 同一块 Zybo Z7-10、同一份 Bitstream、同一根 USB 串口 (115200 8N1) 同时支持：
 *   1. A + B 组串口动态加载核 (AXI UART Lite @ 0x42C00000):
 *      菜单 0..18，支持任意 64 条 RV32I 汇编/机器码、IF BHT+BTB 动态/静态分支预测、
 *      Packed Row 4..16 像素 ABI、32 拍滚动 Trace、DMEM 回读与 Vivado ILA。
 *   2. C 组 64x64 实体外设面板 (AXI GPIO @ 0x41200000):
 *      硬件 panel_0 随时独立响应 SW/BTN/LED/LD6 RGB 真单步、绘图、回读与四档分辨率；
 *      串口收到 '?' 立即返回一帧 RV3 实时快照，收到 0xA5 0x5C 接收 684B 四档图像帧。
 */

#include <stdio.h>
#include <stdint.h>
#include <xil_io.h>
#include <xparameters.h>
#include <xstatus.h>
#include <xuartlite.h>

extern char inbyte(void);
extern void outbyte(char c);

#ifdef XPAR_XUARTLITE_0_BASEADDR
#define UARTLITE_INIT_ARG XPAR_XUARTLITE_0_BASEADDR
#else
#define UARTLITE_INIT_ARG XPAR_AXI_UARTLITE_0_DEVICE_ID
#endif

#define PANEL_GPIO_BASE 0x41200000u
#define MAX_INSTRUCTIONS 64
#define CMD_LOAD_CODE    0x10
#define CMD_RUN          0x20
#define CMD_GET_RESULT   0x30
#define CMD_READ_DMEM    0x40
#define CMD_GET_STATS    0x50
#define CMD_GET_TRACE    0x51
#define ACK              0x06
#define DONE             0x0f

static XUartLite uart;
static u8 run_command;

/* ============================================================================
 * 一、C 组 64x64 实体外设面板通信（AXI GPIO @ 0x41200000）
 * ============================================================================ */

static u32 panel_read_word(int sel)
{
    Xil_Out32(PANEL_GPIO_BASE + 8u, (u32)sel);
    __asm__ volatile("dsb sy" ::: "memory");
    for (volatile int k = 0; k < 24; ++k) {
        __asm__ volatile("nop");
    }
    return Xil_In32(PANEL_GPIO_BASE);
}

static void panel_tx_hex(u32 x)
{
    static const char hex[] = "0123456789ABCDEF";
    outbyte(' ');
    for (int shift = 28; shift >= 0; shift -= 4) {
        outbyte(hex[(x >> shift) & 0xFu]);
    }
}

static void panel_send_rv3_frame(void)
{
    u32 frame[267];
    unsigned int words, i, j;
    u32 check = 0;

    /* 最多重试 3 次，确保采集到无撕裂的一致快照 */
    for (int retry = 0; retry < 3; ++retry) {
        panel_read_word(15);
        for (i = 0; i < 11; ++i) {
            frame[i] = panel_read_word((int)i);
        }
        if ((frame[6] & 4096u) || (frame[0] & (1u << 23))) {
            continue;
        }
        words = 2u << (2u * (frame[0] & 3u));
        for (i = 0; i < words; ++i) {
            u32 in_w = 0, out_w = 0;
            for (j = 0; j < 8; ++j) {
                u32 pair = panel_read_word(0x2000 + (int)(i * 8 + j));
                in_w = (in_w << 4) | ((pair >> 4) & 0xFu);
                out_w = (out_w << 4) | (pair & 0xFu);
            }
            frame[11 + i] = in_w;
            frame[11 + words + i] = out_w;
        }
        panel_read_word(15);
        if (panel_read_word(10) != frame[10] ||
            panel_read_word(0) != frame[0] ||
            panel_read_word(1) != frame[1]) {
            continue;
        }
        outbyte('R');
        outbyte('V');
        outbyte('3');
        for (i = 0; i < 11 + 2 * words; ++i) {
            panel_tx_hex(frame[i]);
            check ^= frame[i];
        }
        panel_tx_hex(check);
        outbyte('\n');
        return;
    }
}

static void panel_handle_mask_packet(void)
{
    static unsigned char data[681];
    unsigned int check = 0;
    unsigned char hdr2 = (unsigned char)inbyte();
    if (hdr2 != 0x5Cu) {
        return;
    }
    for (unsigned int i = 0; i < 681; ++i) {
        unsigned char c = (unsigned char)inbyte();
        data[i] = c;
        check ^= c;
    }
    unsigned char expected = (unsigned char)inbyte();
    if ((check & 0xFFu) != expected || data[680] > 31u) {
        return;
    }
    for (unsigned int i = 0; i < 680; ++i) {
        panel_read_word((int)(0x8000u | (i << 5) | (data[i] >> 4)));
        panel_read_word((int)(0x8010u | (i << 5) | (data[i] & 0xFu)));
    }
    panel_read_word((int)(0x4000u | data[680]));
    panel_read_word(0);
}

/* ============================================================================
 * 二、统一无缓冲 PS UART1 整数/协议解析（避免 scanf 与二进制帧冲突）
 * ============================================================================ */

static int read_decimal_after_first(int first_ch, long *out_val)
{
    int neg = 0;
    unsigned long acc = 0;
    int ch = first_ch;
    if (ch == '-') {
        neg = 1;
        ch = (unsigned char)inbyte();
    }
    if (ch < '0' || ch > '9') {
        while (ch != '\n' && ch != '\r') ch = (unsigned char)inbyte();
        return -1;
    }
    while (ch >= '0' && ch <= '9') {
        acc = acc * 10ul + (unsigned long)(ch - '0');
        ch = (unsigned char)inbyte();
    }
    while (ch != '\n' && ch != '\r' && ch != ' ' && ch != '\t') {
        ch = (unsigned char)inbyte();
    }
    *out_val = neg ? -(long)acc : (long)acc;
    return 0;
}

static int read_signed_dec(long *out_val)
{
    int ch;
    do {
        ch = (unsigned char)inbyte();
    } while (ch == ' ' || ch == '\t' || ch == '\r' || ch == '\n');
    return read_decimal_after_first(ch, out_val);
}

static int read_unsigned_dec(unsigned long *out_val)
{
    int ch;
    unsigned long acc = 0;
    do {
        ch = (unsigned char)inbyte();
    } while (ch == ' ' || ch == '\t' || ch == '\r' || ch == '\n');
    if (ch < '0' || ch > '9') {
        while (ch != '\n' && ch != '\r') ch = (unsigned char)inbyte();
        return -1;
    }
    while (ch >= '0' && ch <= '9') {
        acc = acc * 10ul + (unsigned long)(ch - '0');
        ch = (unsigned char)inbyte();
    }
    *out_val = acc;
    return 0;
}

/* 主循环统一分流：透明处理 C 组 '?' 快照查询 / 0xA5 图像下发，以及 A+B 组数字菜单 */
static int wait_menu_or_panel(long *choice)
{
    for (;;) {
        unsigned char c = (unsigned char)inbyte();
        if (c == 0xA5u) {
            panel_handle_mask_packet();
            continue;
        }
        if (c == '?') {
            panel_send_rv3_frame();
            continue;
        }
        if (c == ' ' || c == '\t' || c == '\r' || c == '\n') {
            continue;
        }
        if ((c >= '0' && c <= '9') || c == '-') {
            if (read_decimal_after_first((int)c, choice) == 0) {
                return 0;
            }
            printf("Enter a decimal number.\r\n");
            return -1;
        }
    }
}

/* ============================================================================
 * 三、A + B 组串口动态加载核交互（AXI UART Lite @ 0x42C00000）
 * ============================================================================ */

static void send_byte(u8 byte)
{
    while (XUartLite_Send(&uart, &byte, 1) == 0) { }
}

static u8 receive_byte(void)
{
    u8 byte;
    while (XUartLite_Recv(&uart, &byte, 1) == 0) { }
    return byte;
}

static u32 receive_word(void)
{
    u32 result = 0;
    for (unsigned int i = 0; i < 4; ++i)
        result |= (u32)receive_byte() << (8 * i);
    return result;
}

static u32 encode_r(unsigned int f7, unsigned int rs2, unsigned int rs1,
                    unsigned int f3, unsigned int rd)
{
    return (f7 << 25) | (rs2 << 20) | (rs1 << 15) |
           (f3 << 12) | (rd << 7) | 0x33u;
}

static u32 encode_i(int immediate, unsigned int rs1, unsigned int f3,
                    unsigned int rd, unsigned int opcode)
{
    return (((u32)immediate & 0xfffu) << 20) | (rs1 << 15) |
           (f3 << 12) | (rd << 7) | opcode;
}

static u32 encode_s(int offset, unsigned int rs2, unsigned int rs1)
{
    u32 value = (u32)offset & 0xfffu;
    return ((value >> 5) << 25) | (rs2 << 20) | (rs1 << 15) |
           (2u << 12) | ((value & 31u) << 7) | 0x23u;
}

static u32 encode_beq(int offset, unsigned int rs2, unsigned int rs1)
{
    u32 value = (u32)offset & 0x1fffu;
    return (((value >> 12) & 1u) << 31) | (((value >> 5) & 63u) << 25) |
           (rs2 << 20) | (rs1 << 15) | (((value >> 1) & 15u) << 8) |
           (((value >> 11) & 1u) << 7) | 0x63u;
}

static u32 encode_j(int offset)
{
    u32 value = (u32)offset & 0x1fffffu;
    return (((value >> 20) & 1u) << 31) | (((value >> 1) & 1023u) << 21) |
           (((value >> 11) & 1u) << 20) | (((value >> 12) & 255u) << 12) | 0x6fu;
}

static int read_range(const char *prompt, long minimum, long maximum, long *value)
{
    printf("%s (%ld..%ld):\r\n", prompt, minimum, maximum);
    if (read_signed_dec(value) != 0) {
        printf("Enter a decimal number.\r\n");
        return -1;
    }
    if (*value < minimum || *value > maximum) {
        printf("Input outside supported range.\r\n");
        return -1;
    }
    printf("Received %ld.\r\n", *value);
    return 0;
}

static int load_and_run(const u32 *program, unsigned int count)
{
    unsigned int index, byte_index;
    unsigned int byte_count = count * 4;
    printf("Loading %u instructions (%u bytes).\r\n", count, byte_count);
    for (index = 0; index < count; ++index)
        printf("  I%u at IMEM byte address %u: %lu (0x%08lX)\r\n",
               index + 1, index * 4, (unsigned long)program[index],
               (unsigned long)program[index]);

    send_byte(CMD_LOAD_CODE);
    send_byte((u8)byte_count);
    send_byte((u8)(byte_count >> 8));
    for (index = 0; index < count; ++index)
        for (byte_index = 0; byte_index < 4; ++byte_index)
            send_byte((u8)(program[index] >> (8 * byte_index)));
    if (receive_byte() != ACK) {
        printf("PL rejected LOAD.\r\n");
        return -1;
    }
    send_byte(run_command);
    if (receive_byte() != DONE) {
        printf("PL rejected RUN.\r\n");
        return -1;
    }
    return 0;
}

static int read_dmem(unsigned int byte_address, u32 *result)
{
    send_byte(CMD_READ_DMEM);
    send_byte((u8)byte_address);
    if (receive_byte() != ACK) return -1;
    *result = receive_word();
    return 0;
}

static void print_trace(u32 cycles)
{
    unsigned int count, sample, byte_index;
    u64 entries[32];
    send_byte(CMD_GET_TRACE);
    count = receive_byte();
    if (count > 32) {
        printf("Invalid trace length: %u\r\n", count);
        return;
    }
    for (sample = 0; sample < count; ++sample) {
        entries[sample] = 0;
        for (byte_index = 0; byte_index < 8; ++byte_index)
            entries[sample] |= (u64)receive_byte() << (8 * byte_index);
    }
    if (run_command != CMD_RUN)
        printf("Trace offset = %lu\r\n", (unsigned long)(cycles - count));
    printf("First %u CPU cycles (stage values are zero-based instruction indexes):\r\n", count);
    printf("cycle | IF ID EX MEM WB | stall fwdA fwdB jump\r\n");
    for (sample = 0; sample < count; ++sample) {
        u64 entry = entries[sample];
        unsigned int valid, stage, index[5];
        if (run_command != CMD_RUN)
            printf("BP %u %u\r\n", sample + 1, (unsigned int)((entry >> 41) & 15));
        valid = (unsigned int)((entry >> 30) & 31);
        for (stage = 0; stage < 5; ++stage)
            index[stage] = (unsigned int)((entry >> (6 * stage)) & 63);
        printf("%5u | ", sample + 1);
        for (stage = 0; stage < 5; ++stage) {
            if ((valid >> (4 - stage)) & 1) printf("%2u ", index[stage]);
            else printf(" - ");
        }
        printf("|   %u     %u     %u     %u\r\n",
               (unsigned int)((entry >> 35) & 1),
               (unsigned int)((entry >> 37) & 3),
               (unsigned int)((entry >> 39) & 3),
               (unsigned int)((entry >> 36) & 1));
    }
}

static void show_results(int has_expected_x12, u32 expected_x12,
                         int memory_address, u32 expected_memory)
{
    u32 actual, memory;
    u32 stats[5];
    unsigned int index;
    const char *names[5] = {"cycles", "stalls", "forwarded operands",
                            "redirects", "retired instructions"};

    send_byte(CMD_GET_RESULT);
    actual = receive_word();
    printf("x12 = %lu (signed %ld)", (unsigned long)actual, (long)actual);
    if (has_expected_x12)
        printf(", expected %lu: %s", (unsigned long)expected_x12,
               actual == expected_x12 ? "PASS" : "FAIL");
    printf("\r\n");

    if (memory_address >= 0) {
        if (read_dmem((unsigned int)memory_address, &memory) == 0)
            printf("DMEM[0x%02X] = %lu, expected %lu: %s\r\n",
                   (unsigned int)memory_address, (unsigned long)memory,
                   (unsigned long)expected_memory,
                   memory == expected_memory ? "PASS" : "FAIL");
        else
            printf("DMEM read rejected.\r\n");
    }

    send_byte(CMD_GET_STATS);
    for (index = 0; index < 5; ++index) stats[index] = receive_word();
    for (index = 0; index < 5; ++index)
        printf("%s = %lu\r\n", names[index], (unsigned long)stats[index]);

    /* 同步读取 panel_0 当前拨码与模式快照 */
    panel_read_word(15);
    {
        u32 st0 = panel_read_word(0);
        printf("Panel SW = 0x%X (size=%u)\r\n",
               (unsigned int)((st0 >> 6) & 0xFu),
               (unsigned int)(st0 & 3u));
    }

    if (run_command != CMD_RUN) {
        u32 counts[3];
        for (index = 0; index < 3; ++index) {
            send_byte((u8)(0x52 + index));
            counts[index] = receive_word();
        }
        printf("Predictor %u %lu %lu %lu\r\n", run_command == 0x21,
               (unsigned long)counts[0], (unsigned long)counts[1], (unsigned long)counts[2]);
    }
    print_trace(stats[0]);
}

static int read_operands(long choice, long *first, long *second)
{
    if (read_range("First operand", 0, 2047, first) != 0) return -1;
    *second = *first;
    if (choice == 11) return 0;
    return read_range("Second operand", 0,
                      choice == 7 || choice == 8 ? 31 : 2047, second);
}

static unsigned int emit_alu(long choice, long first, long second,
                             unsigned int rs1, unsigned int rs2, unsigned int rd,
                             u32 *program, u32 *expected)
{
    unsigned int f3 = 0, f7 = 0;
    switch (choice) {
        case 2: f3 = 7; *expected = (u32)first & (u32)second; break;
        case 3: f3 = 6; *expected = (u32)first | (u32)second; break;
        case 4:
            *expected = ~((u32)first | (u32)second);
            program[0] = encode_r(0, rs2, rs1, 6, rd);
            program[1] = encode_i(-1, rd, 4, rd, 0x13);
            return 2;
        case 5: *expected = (u32)first + (u32)second; break;
        case 6: f7 = 0x20; *expected = (u32)first - (u32)second; break;
        case 7: f3 = 1; *expected = (u32)first << second; break;
        case 8: f3 = 5; *expected = (u32)first >> second; break;
        case 9: f3 = 2; *expected = first < second; break;
        case 10:
            *expected = (u32)first + (u32)second;
            program[0] = encode_i((int)second, rs1, 0, rd, 0x13);
            return 1;
    }
    program[0] = encode_r(f7, rs2, rs1, f3, rd);
    return 1;
}

static void print_operation_choices(void)
{
    printf(" 2 AND  3 OR  4 NOR    5 ADD   6 SUB   7 SLL   8 SRL\r\n");
    printf(" 9 SLT 10 ADDI 11 LW/SW 12 BEQ 13 J\r\n");
}

static int prepare_pair(u32 *program, unsigned int *count,
                        u32 *expected_x12, u32 *expected_memory)
{
    unsigned int slot, next = 0;
    long first, second, operation;
    print_operation_choices();
    for (slot = 0; slot < 2; ++slot) {
        unsigned int rs1 = 1 + 2 * slot, rs2 = rs1 + 1, rd = 12 + slot;
        int address = 4 * (int)slot;
        u32 *expected = slot == 0 ? expected_x12 : expected_memory;
        if (read_range(slot == 0 ? "First operation" : "Second operation",
                       2, 13, &operation) != 0) return -1;
        if (operation <= 11) {
            if (read_operands(operation, &first, &second) != 0) return -1;
            program[next++] = encode_i((int)first, 0, 0, rs1, 0x13);
            if (operation == 11) {
                program[next++] = encode_s(address, rs1, 0);
                program[next++] = encode_i(address, 0, 2, rd, 0x03);
                *expected = (u32)first;
            } else {
                if (operation != 10)
                    program[next++] = encode_i((int)second, 0, 0, rs2, 0x13);
                next += emit_alu(operation, first, second, rs1, rs2, rd,
                                 &program[next], expected);
            }
        } else {
            if (operation == 12) {
                program[next++] = encode_i(1, 0, 0, rs1, 0x13);
                program[next++] = encode_beq(8, rs1, rs1);
            } else {
                program[next++] = encode_j(8);
            }
            program[next++] = encode_i(99, 0, 0, rd, 0x13);
            program[next++] = encode_i(8, 0, 0, rd, 0x13);
            *expected = 8;
        }
    }
    program[next++] = encode_s(4, 13, 0);
    *count = next;
    printf("Operation 1 result: x12. Operation 2 result: x13 -> DMEM[4].\r\n");
    return 0;
}

static int prepare_program(long choice, u32 *program, unsigned int *count,
                           int *has_expected_x12, u32 *expected_x12,
                           int *memory_address, u32 *expected_memory)
{
    long first, second;
    *has_expected_x12 = 1;
    *memory_address = -1;

    if (choice == 1) {
        long requested;
        unsigned int i;
        if (read_range("How many machine-code instructions", 1, MAX_INSTRUCTIONS,
                       &requested) != 0) return -1;
        *count = (unsigned int)requested;
        *has_expected_x12 = 0;
        for (i = 0; i < *count; ++i) {
            unsigned long input;
            printf("Instruction %u, unsigned decimal (0..4294967295):\r\n", i + 1);
            if (read_unsigned_dec(&input) != 0) return -1;
            program[i] = (u32)input;
        }
        return 0;
    }
    if (choice == 14) {
        *memory_address = 4;
        return prepare_pair(program, count, expected_x12, expected_memory);
    }
    if (choice == 12) {
        program[0] = encode_i(1, 0, 0, 1, 0x13);
        program[1] = encode_beq(8, 1, 1);
        program[2] = encode_i(99, 0, 0, 12, 0x13);
        program[3] = encode_i(8, 0, 0, 12, 0x13);
        *count = 4; *expected_x12 = 8;
        return 0;
    }
    if (choice == 13) {
        program[0] = encode_j(8);
        program[1] = encode_i(99, 0, 0, 12, 0x13);
        program[2] = encode_i(8, 0, 0, 12, 0x13);
        program[3] = encode_i(0, 0, 0, 0, 0x13);
        *count = 4; *expected_x12 = 8;
        return 0;
    }
    if (choice == 15) {
        program[0] = encode_i(42, 0, 0, 1, 0x13);
        program[1] = encode_s(0, 1, 0);
        program[2] = encode_i(0, 0, 2, 2, 0x03);
        program[3] = encode_r(0, 2, 2, 0, 12);
        *count = 4; *expected_x12 = 84; *memory_address = 0; *expected_memory = 42;
        return 0;
    }
    if (choice == 16) {
        program[0] = encode_i(10, 0, 0, 1, 0x13);
        program[1] = encode_i(12, 0, 0, 2, 0x13);
        program[2] = encode_r(0, 2, 1, 7, 12);
        program[3] = encode_s(4, 12, 0);
        *count = 4; *expected_x12 = 8; *memory_address = 4; *expected_memory = 8;
        return 0;
    }
    if (choice < 2 || choice > 11) return -1;
    if (read_operands(choice, &first, &second) != 0) return -1;
    program[0] = encode_i((int)first, 0, 0, 1, 0x13);
    if (choice == 11) {
        program[1] = encode_s(0, 1, 0);
        program[2] = encode_i(0, 0, 2, 12, 0x03);
        program[3] = encode_i(0, 0, 0, 0, 0x13);
        *count = 4; *expected_x12 = (u32)first;
        printf("Input: x1 -> DMEM[0] -> x12.\r\n");
    } else {
        program[1] = encode_i((int)second, 0, 0, 2, 0x13);
        program[2] = encode_s(4, 1, 0);
        program[3] = encode_s(8, 2, 0);
        *count = 4 + emit_alu(choice, first, second, 1, 2, 12,
                              &program[4], expected_x12);
        program[(*count)++] = encode_s(0, 12, 0);
        printf("Inputs: x1 -> DMEM[4], x2 -> DMEM[8]; result: x12 -> DMEM[0].\r\n");
    }
    *memory_address = 0;
    *expected_memory = *expected_x12;
    return 0;
}

static void menu(void)
{
    printf("\r\n=== RV32 Unified A+B+C Mode ===\r\n");
    printf(" 0 Exit  1 Raw machine code (1..64 instructions)\r\n");
    print_operation_choices();
    printf("14 Run two selected operations (2..13) in one program\r\n");
    printf("15 Load-use stall  16 Forwarding and memory\r\n");
    printf("17 Dynamic / 18 Static: raw program + predictor telemetry v2\r\n");
    printf("(? = Panel64 RV3 snapshot | 0xA5 0x5C = Panel64 684B image frame)\r\n");
    printf("Select a number:\r\n");
}

int main(void)
{
    u32 program[MAX_INSTRUCTIONS];
    long choice;

    if (XUartLite_Initialize(&uart, UARTLITE_INIT_ARG) != XST_SUCCESS) {
        printf("AXI UART Lite initialization failed.\r\n");
        return 1;
    }
    printf("Waiting for PL startup...\r\n");
    while (receive_byte() != 'R') { }
    if (receive_byte() != 'V' || receive_byte() != '\n') return 1;
    printf("PL ready.\r\n");
    menu();

    for (;;) {
        unsigned int count = 0;
        int has_expected_x12, memory_address;
        u32 expected_x12, expected_memory;

        if (wait_menu_or_panel(&choice) != 0) {
            menu();
            continue;
        }
        if (choice == 0) {
            printf("Restarting menu...\r\n");
            menu();
            continue;
        }
        run_command = CMD_RUN;
        if (choice == 17 || choice == 18) {
            run_command = choice == 17 ? 0x21 : 0x22;
            choice = 1;
        }
        if (prepare_program(choice, program, &count, &has_expected_x12,
                            &expected_x12, &memory_address,
                            &expected_memory) != 0) {
            printf("Invalid selection or input.\r\n");
            menu();
            continue;
        }
        if (load_and_run(program, count) != 0) {
            menu();
            continue;
        }
        show_results(has_expected_x12, expected_x12, memory_address, expected_memory);
        if (choice >= 2 && choice <= 10) {
            u32 saved;
            u32 first = (program[0] >> 20) & 0xfffu;
            u32 second = (program[1] >> 20) & 0xfffu;
            if (read_dmem(4, &saved) == 0)
                printf("Input A DMEM[4] = %lu, expected %lu: %s\r\n",
                       (unsigned long)saved, (unsigned long)first,
                       saved == first ? "PASS" : "FAIL");
            if (read_dmem(8, &saved) == 0)
                printf("Input B DMEM[8] = %lu, expected %lu: %s\r\n",
                       (unsigned long)saved, (unsigned long)second,
                       saved == second ? "PASS" : "FAIL");
        }
        if (choice == 1) {
            long address;
            if (run_command != CMD_RUN) {
                u32 tag;
                send_byte(CMD_GET_RESULT);
                tag = receive_word();
                if (tag >= 0x5204u && tag <= 0x5210u) {
                    unsigned int row;
                    for (row = 0; row < (tag & 255u); row += 2) {
                        u32 input;
                        if (read_dmem(2 * row, &input) != 0) break;
                        printf("DMEM[0x%02X] = %lu\r\n", 2 * row, (unsigned long)input);
                    }
                    for (row = 0; row < (tag & 255u); ++row) {
                        unsigned int addr = 128 + 4 * row;
                        u32 word;
                        if (read_dmem(addr, &word) != 0) break;
                        printf("DMEM[0x%02X] = %lu\r\n", addr, (unsigned long)word);
                    }
                }
            }
            printf("Optional DMEM byte address to inspect (0..252, multiple of 4; -1 skip):\r\n");
            if (read_signed_dec(&address) != 0) {
                menu();
                continue;
            }
            if (address >= 0 && address <= 252 && address % 4 == 0) {
                u32 word;
                if (read_dmem((unsigned int)address, &word) == 0)
                    printf("DMEM[0x%02lX] = %lu\r\n", address, (unsigned long)word);
                else
                    printf("DMEM read rejected.\r\n");
            }
        }
        menu();
    }
}
