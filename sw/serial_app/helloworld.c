#include <stdio.h>
#include <xparameters.h>
#include <xstatus.h>
#include <xuartlite.h>
#ifdef USE_BOARD_IO
#include "board_io.h"
#endif

#ifdef XPAR_XUARTLITE_0_BASEADDR
#define UARTLITE_INIT_ARG XPAR_XUARTLITE_0_BASEADDR
#else
#define UARTLITE_INIT_ARG XPAR_AXI_UARTLITE_0_DEVICE_ID
#endif

#define MAX_INSTRUCTIONS 64
#define CMD_LOAD_CODE 0x10
#define CMD_RUN 0x20
#define CMD_GET_RESULT 0x30
#define CMD_READ_DMEM 0x40
#define CMD_GET_STATS 0x50
#define CMD_GET_TRACE 0x51
#define ACK 0x06
#define DONE 0x0f

static XUartLite uart;
static u8 run_command;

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
    unsigned int index;
    for (index = 0; index < 4; ++index)
        result |= (u32)receive_byte() << (8 * index);
    return result;
}

static u32 encode_r(unsigned int f7, unsigned int rs2, unsigned int rs1,
                    unsigned int f3, unsigned int rd)
{
    return (f7 << 25) | (rs2 << 20) | (rs1 << 15) |
           (f3 << 12) | (rd << 7) | 0x33;
}

static u32 encode_i(int immediate, unsigned int rs1, unsigned int f3,
                    unsigned int rd, unsigned int opcode)
{
    return (((u32)immediate & 0xfff) << 20) | (rs1 << 15) |
           (f3 << 12) | (rd << 7) | opcode;
}

static u32 encode_s(int offset, unsigned int rs2, unsigned int rs1)
{
    u32 value = (u32)offset & 0xfff;
    return ((value >> 5) << 25) | (rs2 << 20) | (rs1 << 15) |
           (2 << 12) | ((value & 31) << 7) | 0x23;
}

static u32 encode_beq(int offset, unsigned int rs2, unsigned int rs1)
{
    u32 value = (u32)offset & 0x1fff;
    return (((value >> 12) & 1) << 31) | (((value >> 5) & 63) << 25) |
           (rs2 << 20) | (rs1 << 15) | (((value >> 1) & 15) << 8) |
           (((value >> 11) & 1) << 7) | 0x63;
}

static u32 encode_j(int offset)
{
    u32 value = (u32)offset & 0x1fffff;
    return (((value >> 20) & 1) << 31) | (((value >> 1) & 1023) << 21) |
           (((value >> 11) & 1) << 20) | (((value >> 12) & 255) << 12) | 0x6f;
}

static int read_range(const char *prompt, long minimum, long maximum, long *value)
{
    printf("%s (%ld..%ld):\r\n", prompt, minimum, maximum);
    if (scanf("%ld", value) != 1) {
        int ch;
        do {
            ch = getchar();
        } while (ch != '\n' && ch != '\r' && ch != EOF);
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
    if (receive_byte() != ACK)
        return -1;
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
    // The PL streams every trace byte without waiting for terminal output.
    // Drain the whole reply before printf can block on the PC UART.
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
            if ((valid >> (4 - stage)) & 1)
                printf("%2u ", index[stage]);
            else
                printf(" - ");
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
    unsigned long signed_actual;
    unsigned int index;
    const char *names[5] = {"cycles", "stalls", "forwarded operands",
                            "redirects", "retired instructions"};

    send_byte(CMD_GET_RESULT);
    actual = receive_word();
    signed_actual = (unsigned long)actual;
    printf("x12 = %lu (signed %ld)", signed_actual, (long)actual);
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
    for (index = 0; index < 5; ++index)
        stats[index] = receive_word();
    for (index = 0; index < 5; ++index)
        printf("%s = %lu\r\n", names[index], (unsigned long)stats[index]);
#ifdef USE_BOARD_IO
    /* 驱动 Zybo Z7-10 板载 LD3..0 显示事件并回读实时拨码开关 SW3..0 */
    board_io_events(1u, stats[2], stats[1], stats[3]);
    printf("Board GPIO SW = 0x%X\r\n",
           (unsigned int)((*(volatile uint32_t *)BOARD_GPIO_BASE >> 4) & 0xFu));
#endif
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
    if (read_range("First operand", 0, 2047, first) != 0)
        return -1;
    *second = *first;
    if (choice == 11)
        return 0;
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
    unsigned int slot;
    unsigned int next = 0;
    long first, second, operation;

    print_operation_choices();
    for (slot = 0; slot < 2; ++slot) {
        unsigned int rs1 = 1 + 2 * slot;
        unsigned int rs2 = rs1 + 1;
        unsigned int rd = 12 + slot;
        int address = 4 * (int)slot;
        u32 *expected = slot == 0 ? expected_x12 : expected_memory;

        if (read_range(slot == 0 ? "First operation" : "Second operation",
                       2, 13, &operation) != 0)
            return -1;
        if (operation <= 11) {
            if (read_operands(operation, &first, &second) != 0)
                return -1;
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
            printf("Instruction %u, unsigned decimal (0..4294967295):\r\n", i + 1);
            {
                unsigned long input;
                if (scanf("%lu", &input) != 1) return -1;
                program[i] = (u32)input;
            }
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
        *count = 4;
        *expected_x12 = 8;
        return 0;
    }
    if (choice == 13) {
        program[0] = encode_j(8);
        program[1] = encode_i(99, 0, 0, 12, 0x13);
        program[2] = encode_i(8, 0, 0, 12, 0x13);
        program[3] = encode_i(0, 0, 0, 0, 0x13);
        *count = 4;
        *expected_x12 = 8;
        return 0;
    }
    if (choice == 15) {
        program[0] = encode_i(42, 0, 0, 1, 0x13);
        program[1] = encode_s(0, 1, 0);
        program[2] = encode_i(0, 0, 2, 2, 0x03);
        program[3] = encode_r(0, 2, 2, 0, 12);
        *count = 4;
        *expected_x12 = 84;
        *memory_address = 0;
        *expected_memory = 42;
        return 0;
    }
    if (choice == 16) {
        program[0] = encode_i(10, 0, 0, 1, 0x13);
        program[1] = encode_i(12, 0, 0, 2, 0x13);
        program[2] = encode_r(0, 2, 1, 7, 12);
        program[3] = encode_s(4, 12, 0);
        *count = 4;
        *expected_x12 = 8;
        *memory_address = 4;
        *expected_memory = 8;
        return 0;
    }

    if (choice < 2 || choice > 11) return -1;
    if (read_operands(choice, &first, &second) != 0) return -1;

    program[0] = encode_i((int)first, 0, 0, 1, 0x13);
    if (choice == 11) {
        program[1] = encode_s(0, 1, 0);
        program[2] = encode_i(0, 0, 2, 12, 0x03);
        program[3] = encode_i(0, 0, 0, 0, 0x13);
        *count = 4;
        *expected_x12 = (u32)first;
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
    printf("\r\nRISC-V demonstration menu\r\n");
    printf(" 0 Exit                 1 Raw machine code (1..64 instructions)\r\n");
    print_operation_choices();
    printf("14 Run two selected operations (2..13) in one program\r\n");
    printf("15 Load-use stall  16 Forwarding and memory\r\n");
    printf("17 Dynamic / 18 Static: raw program + predictor telemetry v2\r\n");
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
#ifdef USE_BOARD_IO
    board_io_init();
    board_io_set_state(BOARD_IDLE);
#endif
    printf("Waiting for PL startup...\r\n");
    while (receive_byte() != 'R') { }
    if (receive_byte() != 'V' || receive_byte() != '\n') return 1;
    printf("PL ready.\r\n");

    for (;;) {
        unsigned int count = 0;
        int has_expected_x12, memory_address;
        u32 expected_x12, expected_memory;
        menu();
        if (scanf("%ld", &choice) != 1) return 1;
        if (choice == 0) return 0;
        run_command = CMD_RUN;
        if (choice == 17 || choice == 18) {
            run_command = choice == 17 ? 0x21 : 0x22;
            choice = 1;
        }
        if (prepare_program(choice, program, &count, &has_expected_x12,
                            &expected_x12, &memory_address,
                            &expected_memory) != 0) {
            printf("Invalid selection or input.\r\n");
            continue;
        }
#ifdef USE_BOARD_IO
        board_io_set_state(BOARD_BUSY);
#endif
        if (load_and_run(program, count) != 0) {
#ifdef USE_BOARD_IO
            board_io_set_state(BOARD_ERROR);
#endif
            continue;
        }
#ifdef USE_BOARD_IO
        board_io_set_state(BOARD_PASS);
#endif
        show_results(has_expected_x12, expected_x12, memory_address,
                     expected_memory);
        if (choice >= 2 && choice <= 10) {
            u32 saved;
            u32 first = (program[0] >> 20) & 0xfff;
            u32 second = (program[1] >> 20) & 0xfff;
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
            // Packed row ABI: x12 = 0x5200 + side, one output word per row.
            if (run_command != CMD_RUN) {
                u32 tag;
                send_byte(CMD_GET_RESULT);
                tag = receive_word();
                if (tag >= 0x5204 && tag <= 0x5210) {
                    unsigned int row;
                    for (row = 0; row < (tag & 255); row += 2) {
                        u32 input;
                        if (read_dmem(2 * row, &input) != 0) break;
                        printf("DMEM[0x%02X] = %lu\r\n", 2 * row, (unsigned long)input);
                    }
                    for (row = 0; row < (tag & 255); ++row) {
                        unsigned int addr = 128 + 4 * row;
                        u32 word;
                        if (read_dmem(addr, &word) != 0) break;
                        printf("DMEM[0x%02X] = %lu\r\n", addr, (unsigned long)word);
                    }
                }
            }
            printf("Optional DMEM byte address to inspect (0..252, multiple of 4; -1 skip):\r\n");
            if (scanf("%ld", &address) != 1) return 1;
            if (address >= 0 && address <= 252 && address % 4 == 0) {
                u32 result;
                if (read_dmem((unsigned int)address, &result) == 0)
                    printf("DMEM[0x%02lX] = %lu\r\n", (unsigned long)address,
                           (unsigned long)result);
            }
        }
    }
}
