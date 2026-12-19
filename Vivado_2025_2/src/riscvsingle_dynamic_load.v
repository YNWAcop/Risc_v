// riscvsingle_dynamic_load.v
// 支持动态加载机器码的完整 RISC-V 处理器
// 基于 riscvsingle_fpga_forwarding.v，添加 UART 动态加载功能
// PC 通过 UART 发送机器码，RISC-V 加载执行并返回结果
// 顶层模块: fpga_top_dynamic
// 
// 版本: FPGA 硬件版本
// 说明: 
//   - 移除了仿真加速宏 (SIM_FAST)
//   - 使用实际波特率配置 (默认 115200@50MHz)
//   - 可通过参数调整波特率分频值
//
// 时钟要求: 50MHz (可配置)
// UART 配置: 115200, 8N1, 无流控

module fpga_top_dynamic (
    input wire sys_clk,
    input wire key,
    output wire [1:0] led,
    
    // UART signals for PS communication
    output wire uart_tx,           // RISC-V TX -> PS RX
    input wire uart_rx             // RISC-V RX <- PS TX
);
    wire reset = ~key;
    
    // 状态机状态
    localparam STATE_INIT       = 4'd0;   // 发送启动消息
    localparam STATE_IDLE       = 4'd1;   // 等待命令
    localparam STATE_LOAD_LEN   = 4'd2;   // 接收代码长度
    localparam STATE_LOAD_CODE  = 4'd3;   // 接收机器码
    localparam STATE_RUN        = 4'd4;   // 执行代码
    localparam STATE_SEND_DONE  = 4'd5;   // 发送完成信号
    localparam STATE_GET_RESULT = 4'd6;   // 发送结果
    
    // 命令定义
    localparam STATE_DMEM_ADDR  = 4'd7;
    localparam STATE_DMEM_REPLY = 4'd8;
    localparam STATE_TRACE_HEADER = 4'd9;
    localparam STATE_TRACE_BYTES  = 4'd10;

    localparam CMD_LOAD_CODE  = 8'h10;
    localparam CMD_RUN        = 8'h20;
    localparam CMD_GET_RESULT = 8'h30;
    localparam CMD_READ_DMEM  = 8'h40;
    localparam CMD_GET_STATS  = 8'h50;
    localparam CMD_GET_TRACE  = 8'h51;
    localparam NACK           = 8'h15;
    localparam ACK            = 8'h06;
    localparam DONE           = 8'h0F;
    
    reg [3:0] state;
    reg [15:0] code_length;       // 代码长度（字节）
    reg [15:0] bytes_received;    // 已接收字节数
    reg [5:0] instr_addr;         // 指令写入地址
    reg [31:0] instr_buffer;      // 指令缓冲
    reg [1:0] byte_index;         // 字节索引 (0-3)
    reg [2:0] init_step;          // 初始化步骤
    
    // CPU 控制
    reg cpu_run;                  // CPU 运行使能
    reg cpu_reset;                // CPU 复位
    wire cpu_done;                // CPU 执行完成 (流水线排空)
    
    // 指令内存写入接口
    reg imem_we;
    reg [5:0] imem_waddr;
    reg [31:0] imem_wdata;
    
    // UART 接口
    reg [7:0] tx_data;
    reg tx_start;
    wire tx_busy;
    wire [7:0] rx_data;
    wire rx_ready;
    
    // CPU 接口
    wire [31:0] cpu_pc;
    wire [31:0] cpu_instr;
    wire [31:0] result_reg;       // x12 寄存器的值作为结果
    wire cpu_mem_write;
    wire cpu_pcsrc;
    
    // 结果发送状态
    reg [1:0] result_byte_idx;
    reg [31:0] reply_word;
    reg program_finished;
    reg dmem_addr_ok;
    reg [5:0] peek_word_addr;
    wire [31:0] peek_word_data;
    wire [31:0] cycles, stalls, forwards, redirects, retired;
    reg predict_enable, trace_tail;
    wire [31:0] branches,misses,taken_count;
    wire [5:0] trace_count;
    reg [4:0] trace_read_addr;
    wire [63:0] trace_data;
    reg [2:0] trace_byte_index;
    reg [2:0] stats_index;
    reg stats_mode;
    
    // LED 显示状态
    assign led[0] = ~cpu_run;
    assign led[1] = ~cpu_pcsrc;

    //=========================================================================
    // 主状态机
    //=========================================================================
    always @(posedge sys_clk or posedge reset) begin
        if (reset) begin
            state <= STATE_INIT;
            code_length <= 16'b0;
            bytes_received <= 16'b0;
            instr_addr <= 6'b0;
            instr_buffer <= 32'b0;
            byte_index <= 2'b0;
            init_step <= 3'b0;
            cpu_run <= 1'b0;
            cpu_reset <= 1'b1;
            imem_we <= 1'b0;
            tx_data <= 8'b0;
            tx_start <= 1'b0;
            result_byte_idx <= 2'b0;
            reply_word <= 32'd0;
            program_finished <= 1'b0;
            dmem_addr_ok <= 1'b0;
            peek_word_addr <= 6'd0;
            trace_read_addr <= 0;
            trace_byte_index <= 0;
            stats_index <= 0;
            predict_enable <= 0;
            trace_tail <= 0;
            stats_mode <= 0;
        end else begin
            // 默认值
            tx_start <= 1'b0;
            imem_we <= 1'b0;
            
            case (state)
                //-------------------------------------------------------------
                // STATE_INIT: 发送启动消息 "RV\n"
                //-------------------------------------------------------------
                STATE_INIT: begin
                    cpu_reset <= 1'b1;
                    if (!tx_busy && !tx_start) begin
                        case (init_step)
                            3'd0: begin tx_data <= 8'h52; tx_start <= 1'b1; init_step <= 3'd1; end  // 'R'
                            3'd1: begin tx_data <= 8'h56; tx_start <= 1'b1; init_step <= 3'd2; end  // 'V'
                            3'd2: begin tx_data <= 8'h0A; tx_start <= 1'b1; init_step <= 3'd3; end  // '\n'
                            3'd3: begin state <= STATE_IDLE; end
                            default: init_step <= 3'd0;
                        endcase
                    end
                end
                
                //-------------------------------------------------------------
                // STATE_IDLE: 等待命令
                //-------------------------------------------------------------
                STATE_IDLE: begin
                    cpu_run <= 1'b0;
                    // 注意: 不要在这里复位 CPU，否则会清除结果寄存器
                    if (rx_ready) begin
                        case (rx_data)
                            CMD_LOAD_CODE: begin
                                program_finished <= 1'b0;
                                state <= STATE_LOAD_LEN;
                                bytes_received <= 16'b0;
                                instr_addr <= 6'b0;
                                byte_index <= 2'b0;
                                cpu_reset <= 1'b1;  // 加载新代码前复位 CPU
                            end
                            CMD_RUN, 8'h21, 8'h22: begin
                                predict_enable <= rx_data == 8'h21;
                                trace_tail <= rx_data != CMD_RUN;
                                program_finished <= 1'b0;
                                state <= STATE_RUN;
                                cpu_reset <= 1'b0;  // 释放 CPU 复位
                                cpu_run <= 1'b1;
                            end
                            CMD_GET_RESULT: begin
                                stats_mode <= 1'b0;
                                reply_word <= result_reg;
                                result_byte_idx <= 2'd0;
                                state <= STATE_GET_RESULT;
                            end
                            CMD_READ_DMEM: begin
                                stats_mode <= 1'b0;
                                state <= STATE_DMEM_ADDR;
                            end
                            8'h52, 8'h53, 8'h54: begin
                                stats_mode <= 0;
                                result_byte_idx <= 0;
                                case(rx_data)
                                    8'h52: reply_word <= branches;
                                    8'h53: reply_word <= misses;
                                    default: reply_word <= taken_count;
                                endcase
                                state <= STATE_GET_RESULT;
                            end
                            CMD_GET_STATS: begin
                                stats_mode <= 1'b1;
                                stats_index <= 0;
                                reply_word <= cycles;
                                result_byte_idx <= 0;
                                state <= STATE_GET_RESULT;
                            end
                            CMD_GET_TRACE: begin
                                trace_read_addr <= 0;
                                trace_byte_index <= 0;
                                state <= STATE_TRACE_HEADER;
                            end
                        endcase
                    end
                end
                
                //-------------------------------------------------------------
                // STATE_LOAD_LEN: 接收代码长度 (2字节, 小端)
                //-------------------------------------------------------------
                STATE_LOAD_LEN: begin
                    if (rx_ready) begin
                        if (bytes_received == 0) begin
                            code_length[7:0] <= rx_data;
                            bytes_received <= 16'd1;
                        end else begin
                            code_length[15:8] <= rx_data;
                            bytes_received <= 16'd0;
                            state <= STATE_LOAD_CODE;
                        end
                    end
                end
                
                //-------------------------------------------------------------
                // STATE_LOAD_CODE: 接收机器码
                //-------------------------------------------------------------
                STATE_LOAD_CODE: begin
                    if (rx_ready) begin
                        // 将字节放入缓冲区 (小端序)
                        case (byte_index)
                            2'd0: instr_buffer[7:0]   <= rx_data;
                            2'd1: instr_buffer[15:8]  <= rx_data;
                            2'd2: instr_buffer[23:16] <= rx_data;
                            2'd3: instr_buffer[31:24] <= rx_data;
                        endcase
                        
                        bytes_received <= bytes_received + 1;
                        
                        if (byte_index == 2'd3) begin
                            // 一条完整指令，写入指令内存
                            byte_index <= 2'd0;
                            imem_we <= 1'b1;
                            imem_waddr <= instr_addr;
                            imem_wdata <= {rx_data, instr_buffer[23:0]};
                            instr_addr <= instr_addr + 1;
                        end else begin
                            byte_index <= byte_index + 1;
                        end
                        
                        // 检查是否接收完毕
                        if (bytes_received + 1 >= code_length) begin
                            state <= STATE_SEND_DONE;
                            tx_data <= ACK;
                            tx_start <= 1'b1;
                        end
                    end
                end
                
                //-------------------------------------------------------------
                // STATE_SEND_DONE: 发送 ACK/DONE
                //-------------------------------------------------------------
                STATE_SEND_DONE: begin
                    if (!tx_busy && !tx_start) begin
                        state <= STATE_IDLE;
                    end
                end
                
                //-------------------------------------------------------------
                // STATE_RUN: 执行代码
                //-------------------------------------------------------------
                STATE_RUN: begin
                    cpu_reset <= 1'b0;
                    // 等待核心排空后报告完成；NOP 是普通指令
                    if (cpu_done) begin
                        cpu_run <= 1'b0;
                        program_finished <= 1'b1;
                        tx_data <= DONE;
                        tx_start <= 1'b1;
                        state <= STATE_SEND_DONE;
                    end
                end
                
                //-------------------------------------------------------------
                // 0x40, byte address -> ACK and a little-endian word, or NACK.
                //-------------------------------------------------------------
                STATE_DMEM_ADDR: begin
                    if (rx_ready) begin
                        // The 64 words occupy byte addresses 0 through 255.
                        peek_word_addr <= rx_data[7:2];
                        dmem_addr_ok <= program_finished && (rx_data[1:0] == 2'b00);
                        state <= STATE_DMEM_REPLY;
                    end
                end

                STATE_DMEM_REPLY: begin
                    if (!tx_busy && !tx_start) begin
                        tx_start <= 1'b1;
                        if (dmem_addr_ok) begin
                            tx_data <= ACK;
                            reply_word <= peek_word_data;
                            result_byte_idx <= 2'd0;
                            state <= STATE_GET_RESULT;
                        end else begin
                            tx_data <= NACK;
                            state <= STATE_SEND_DONE;
                        end
                    end
                end

                // Both x12 and DMEM reads use the same four-byte transmitter.
                STATE_GET_RESULT: begin
                    if (!tx_busy && !tx_start) begin
                        tx_data <= reply_word[8 * result_byte_idx +: 8];
                        tx_start <= 1'b1;
                        if (result_byte_idx == 2'd3) begin
                            result_byte_idx <= 0;
                            if (stats_mode && stats_index < 4) begin
                                stats_index <= stats_index + 1;
                                case (stats_index)
                                    0: reply_word <= stalls;
                                    1: reply_word <= forwards;
                                    2: reply_word <= redirects;
                                    3: reply_word <= retired;
                                endcase
                            end else begin
                                stats_mode <= 0;
                                state <= STATE_SEND_DONE;
                            end
                        end else
                            result_byte_idx <= result_byte_idx + 2'd1;
                    end
                end

                STATE_TRACE_HEADER: begin
                    if (!tx_busy && !tx_start) begin
                        tx_data <= {2'b0, trace_count};
                        tx_start <= 1'b1;
                        state <= trace_count == 0 ? STATE_SEND_DONE : STATE_TRACE_BYTES;
                    end
                end

                STATE_TRACE_BYTES: begin
                    if (!tx_busy && !tx_start) begin
                        tx_data <= trace_data[8 * trace_byte_index +: 8];
                        tx_start <= 1'b1;
                        if (trace_byte_index == 7) begin
                            trace_byte_index <= 0;
                            if ({1'b0, trace_read_addr} + 1 >= trace_count)
                                state <= STATE_SEND_DONE;
                            else
                                trace_read_addr <= trace_read_addr + 1;
                        end else begin
                            trace_byte_index <= trace_byte_index + 1;
                        end
                    end
                end

                default: state <= STATE_IDLE;
            endcase
        end
    end

    //=========================================================================
    // UART 收发器
    //=========================================================================
    uart_tx_simple uart_tx_inst (
        .clk(sys_clk),
        .reset(reset),
        .data(tx_data),
        .start(tx_start),
        .tx(uart_tx),
        .busy(tx_busy)
    );
    
    uart_rx_simple uart_rx_inst (
        .clk(sys_clk),
        .reset(reset),
        .rx(uart_rx),
        .data(rx_data),
        .ready(rx_ready)
    );

    //=========================================================================
    // 完整 RISC-V CPU 核心 (带数据前送、分支、load/store)
    //=========================================================================
    top_dynamic cpu (
        .clk(sys_clk),
        .reset(cpu_reset),
        .run(cpu_run),
        .program_bytes({16'b0, code_length}),
        .PC(cpu_pc),
        .Instr(cpu_instr),
        .MemWrite(cpu_mem_write),
        .PCSrc(cpu_pcsrc),
        .result_x12(result_reg),
        .done(cpu_done),
        // 指令内存写入接口
        .imem_we(imem_we),
        .imem_waddr(imem_waddr),
        .imem_wdata(imem_wdata),
        .peek_word_addr(peek_word_addr),
        .peek_word_data(peek_word_data),
        .cycles(cycles), .stalls(stalls), .forwards(forwards),
        .redirects(redirects), .retired(retired),
        .predict_enable(predict_enable),.trace_tail(trace_tail),
  .branches(branches),.misses(misses),.taken_count(taken_count),
  .trace_read_addr(trace_read_addr), .trace_count(trace_count),
        .trace_data(trace_data)
    );

endmodule

//=============================================================================
// 简单 UART 发送器
//=============================================================================
module uart_tx_simple (
    input wire clk,
    input wire reset,
    input wire [7:0] data,
    input wire start,
    output reg tx,
    output reg busy
);
    // 波特率分频参数
    // 计算公式: BAUD_DIV = 时钟频率 / 波特率
    // 例如: 50MHz / 115200 = 434
    //       100MHz / 115200 = 868
    //       50MHz / 9600 = 5208
    // 可在顶层模块实例化时重载此参数
    parameter BAUD_DIV = 434;  // 默认 115200@50MHz
    
    reg [15:0] baud_cnt;
    reg [3:0] bit_idx;
    reg [9:0] shift_reg;
    
    always @(posedge clk or posedge reset) begin
        if (reset) begin
            tx <= 1'b1;
            busy <= 1'b0;
            baud_cnt <= 0;
            bit_idx <= 0;
            shift_reg <= 10'h3FF;
        end else begin
            if (!busy) begin
                tx <= 1'b1;
                if (start) begin
                    busy <= 1'b1;
                    shift_reg <= {1'b1, data, 1'b0};
                    bit_idx <= 0;
                    baud_cnt <= 0;
                end
            end else begin
                if (baud_cnt == BAUD_DIV - 1) begin
                    baud_cnt <= 0;
                    tx <= shift_reg[0];
                    shift_reg <= {1'b1, shift_reg[9:1]};
                    if (bit_idx == 9) begin
                        busy <= 1'b0;
                    end else begin
                        bit_idx <= bit_idx + 1;
                    end
                end else begin
                    baud_cnt <= baud_cnt + 1;
                end
            end
        end
    end
endmodule

//=============================================================================
// 简单 UART 接收器
//=============================================================================
module uart_rx_simple (
    input wire clk,
    input wire reset,
    input wire rx,
    output reg [7:0] data,
    output reg ready
);
    // 波特率分频参数
    // 计算公式: BAUD_DIV = 时钟频率 / 波特率
    // 例如: 50MHz / 115200 = 434
    //       100MHz / 115200 = 868
    //       50MHz / 9600 = 5208
    // 可在顶层模块实例化时重载此参数
    parameter BAUD_DIV = 434;  // 默认 115200@50MHz
    
    // 同步器 (减少到2级，加快响应)
    reg [1:0] rx_sync;
    wire rx_in = rx_sync[1];
    
    reg [15:0] baud_cnt;
    reg [3:0] bit_idx;
    reg [7:0] shift_reg;
    reg receiving;
    
    always @(posedge clk or posedge reset) begin
        if (reset)
            rx_sync <= 2'b11;
        else
            rx_sync <= {rx_sync[0], rx};
    end
    
    always @(posedge clk or posedge reset) begin
        if (reset) begin
            data <= 0;
            ready <= 0;
            baud_cnt <= 0;
            bit_idx <= 0;
            shift_reg <= 0;
            receiving <= 0;
        end else begin
            ready <= 0;
            
            if (!receiving) begin
                if (rx_in == 0) begin  // 检测到起始位
                    receiving <= 1;
                    baud_cnt <= 0;
                    bit_idx <= 0;
                end
            end else begin
                baud_cnt <= baud_cnt + 1;
                
                // 在每个 bit 的中间采样
                if (bit_idx == 0 && baud_cnt == BAUD_DIV/2 - 1) begin
                    // 起始位中间，准备采样数据位
                    baud_cnt <= 0;
                    bit_idx <= 1;
                end else if (bit_idx >= 1 && bit_idx <= 8 && baud_cnt == BAUD_DIV - 1) begin
                    // 采样数据位
                    shift_reg <= {rx_in, shift_reg[7:1]};
                    baud_cnt <= 0;
                    bit_idx <= bit_idx + 1;
                end else if (bit_idx == 9 && baud_cnt == BAUD_DIV - 1) begin
                    // 停止位
                    if (rx_in == 1) begin
                        data <= shift_reg;
                        ready <= 1;
                    end
                    receiving <= 0;
                    baud_cnt <= 0;
                    bit_idx <= 0;
                end
            end
        end
    end
endmodule

//=============================================================================
// Top 模块 (支持动态加载)
//=============================================================================

module top_dynamic (
 input clk,reset,run, predict_enable,trace_tail,
 output [31:0] branches,misses,taken_count,
 input [31:0] program_bytes,
 output [31:0] PC,Instr,
 output MemWrite,PCSrc,
 output [31:0] result_x12,
 output done,
 input imem_we,
 input [5:0] imem_waddr,
 input [31:0] imem_wdata,
 input [5:0] peek_word_addr,
 output [31:0] peek_word_data,
 output [31:0] cycles,stalls,forwards,redirects,retired,
 input [4:0] trace_read_addr,
 output [5:0] trace_count,
 output [63:0] trace_data
);
 wire [31:0] addr,wd,rd;
 wire [3:0] be;
 wire stall;
 rv32_pipeline core(.clk(clk),.reset(reset),.run(run),.program_bytes(program_bytes),
  .pc(PC),.instruction(Instr),.data_address(addr),.store_data(wd),.byte_enable(be),
  .mem_write(MemWrite),.load_data(rd),.result_x12(result_x12),.done(done),
  .stall(stall),.redirect(PCSrc),
  .cycle_count(cycles),.stall_count(stalls),.forward_count(forwards),
  .redirect_count(redirects),.retired_count(retired),
  .predict_enable(predict_enable),.trace_tail(trace_tail),
  .branches(branches),.misses(misses),.taken_count(taken_count),
  .trace_read_addr(trace_read_addr),.trace_count(trace_count),.trace_data(trace_data));
 imem_dynamic imem(.clk(clk),.a(PC),.rd(Instr),.we(imem_we),.waddr(imem_waddr),.wdata(imem_wdata));
 dmem dmem(
  .clk(clk), .we(MemWrite), .a(addr), .wd(wd), .rd(rd), .be(be),
  .peek_word_addr(peek_word_addr), .peek_word_data(peek_word_data)
 );
endmodule
module imem_dynamic (
    input wire clk,
    input wire [31:0] a,
    output wire [31:0] rd,
    input wire we,
    input wire [5:0] waddr,
    input wire [31:0] wdata
);
    reg [31:0] RAM [63:0];
    
    integer j;
    initial begin
        for (j = 0; j < 64; j = j + 1) begin
            RAM[j] = 32'h00000013;  // 初始化为 NOP
        end
    end
    
    assign rd = RAM[a[7:2]];
    
    always @(posedge clk) begin
        if (we) begin
            RAM[waddr] <= wdata;
        end
    end
endmodule

//=============================================================================
// 数据内存
//=============================================================================
module dmem (
    input wire clk,
    input wire we,
    input wire [31:0] a,
    input wire [31:0] wd,
    output wire [31:0] rd,
    input wire [3:0] be,
    input wire [5:0] peek_word_addr,
    output wire [31:0] peek_word_data
);
    reg [31:0] RAM [63:0];
    
    integer j;
    initial begin
        for (j = 0; j < 64; j = j + 1) begin
            RAM[j] = 32'b0;
        end
    end
    
    assign rd = RAM[a[7:2]];
    assign peek_word_data = RAM[peek_word_addr];
    
    always @(posedge clk) begin
        if (we) begin
            if (be[3]) RAM[a[7:2]][31:24] <= wd[31:24];
            if (be[2]) RAM[a[7:2]][23:16] <= wd[23:16];
            if (be[1]) RAM[a[7:2]][15:8]  <= wd[15:8];
            if (be[0]) RAM[a[7:2]][7:0]   <= wd[7:0];
        end
    end
endmodule

//=============================================================================
