`timescale 1ns/1ps
// 硬件级验证统一核心 hw/core/rv32_pipeline.v 的静态 vs 动态 (BHT+BTB) 分支预测正确性
module tb_predict;
 reg clk = 0;
 reg reset = 1;
 reg run = 0;
 reg predict_enable = 0;
 wire [31:0] pc, addr, wd, x12, cycles, stalls, fwds, reds, retired, branches, misses, taken_cnt;
 wire [3:0] be;
 wire we, done, stall, redirect;
 wire [5:0] trace_count;
 wire [63:0] trace_data;

 // 测试程序（4 条指令，64 次循环）：
 // 0x00: ADDI x1, x0, 0      -> 0x00000093
 // 0x04: ADDI x2, x0, 64     -> 0x04000113
 // 0x08: ADDI x1, x1, 1      -> 0x00108093
 // 0x0C: ADD  x12, x12, x1   -> 0x00160633 (填充指令，避免 ADDI->BNE 停顿)
 // 0x10: BNE  x1, x2, -8     -> 0xFE209CE3 (跳回 0x08)
 // 0x14: ADDI x12, x12, 1    -> 0x00160613 (退出循环后的收尾指令)
 reg [31:0] imem [0:7];
 initial begin
  imem[0] = 32'h00000093;
  imem[1] = 32'h04000113;
  imem[2] = 32'h00108093;
  imem[3] = 32'h00160633;
  imem[4] = 32'hFE209CE3;
  imem[5] = 32'h00160613;
  imem[6] = 32'h00000013;
  imem[7] = 32'h00000013;
 end

 wire [31:0] instr = imem[pc[4:2]];

 rv32_pipeline dut (
  .clk(clk), .reset(reset), .run(run),
  .program_bytes(32'd24),
  .predict_enable(predict_enable), .trace_tail(1'b1),
  .branches(branches), .misses(misses), .taken_count(taken_cnt),
  .pc(pc), .instruction(instr),
  .data_address(addr), .store_data(wd), .byte_enable(be), .mem_write(we), .load_data(32'd0),
  .result_x12(x12), .done(done), .stall(stall), .redirect(redirect),
  .cycle_count(cycles), .stall_count(stalls), .forward_count(fwds),
  .redirect_count(reds), .retired_count(retired),
  .trace_read_addr(5'd0), .trace_count(trace_count), .trace_data(trace_data)
 );

 always #10 clk = ~clk;

 integer static_cycles, dynamic_cycles;

 task run_once(input en);
 begin
  predict_enable = en;
  run = 0;
  reset = 1;
  repeat (4) @(negedge clk);
  reset = 0;
  run = 1;
  wait (done == 1);
  @(negedge clk);
  run = 0;
 end
 endtask

 initial begin
  // 1. 静态顺序取指模式
  run_once(1'b0);
  static_cycles = cycles;
  if (x12 !== 32'd2081) $fatal(1, "Static sum mismatch: %d", x12);
  if (branches !== 32'd64 || misses !== 32'd63 || taken_cnt !== 32'd63)
   $fatal(1, "Static predictor counters mismatch: b=%d m=%d t=%d", branches, misses, taken_cnt);
  $display("PASS STATIC  x12=%0d cycles=%0d branches=%0d misses=%0d", x12, cycles, branches, misses);

  // 2. 动态 BHT + BTB 分支预测模式
  run_once(1'b1);
  dynamic_cycles = cycles;
  if (x12 !== 32'd2081) $fatal(1, "Dynamic sum mismatch: %d", x12);
  if (branches !== 32'd64 || misses !== 32'd2 || taken_cnt !== 32'd63)
   $fatal(1, "Dynamic predictor counters mismatch: b=%d m=%d t=%d", branches, misses, taken_cnt);
  if (static_cycles - dynamic_cycles !== 61)
   $fatal(1, "Expected 61 cycles saved, got %0d", static_cycles - dynamic_cycles);
  $display("PASS DYNAMIC x12=%0d cycles=%0d branches=%0d misses=%0d saved=%0d",
           x12, cycles, branches, misses, static_cycles - dynamic_cycles);
  $display("PREDICT ALL PASS");
  $finish;
 end
endmodule
