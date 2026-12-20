`timescale 1ns/1ps
// Five stages, asynchronous instruction/data read, synchronous data write.
// Teaching subset: integer ALU, aligned loads/stores, branches, JAL/JALR,
// LUI/AUIPC. No traps/CSR/interrupts; unsupported encodings are inert.
module rv32_pipeline(
 input clk, reset, run,
 output wire conv_center,
 output wire [3:0] conv_neighbors,
 input wire conv_edge,
 input [31:0] program_bytes,
 input predict_enable, trace_tail,
 output reg [31:0] branches, misses, taken_count,
 output reg [31:0] pc,
 input [31:0] instruction,
 output [31:0] data_address, store_data,
 output [3:0] byte_enable,
 output mem_write,
 input [31:0] load_data,
 output [31:0] result_x12,
 output reg done,
 output stall, redirect,
 output reg [31:0] cycle_count, stall_count, forward_count,
 output reg [31:0] redirect_count, retired_count,
 input [4:0] trace_read_addr,
 output [5:0] trace_count,
 output [63:0] trace_data
);
 reg [31:0] rf[0:31];
 // D = IF/ID, E = ID/EX, M = EX/MEM, W = MEM/WB.
 reg d_valid, e_valid, m_valid, w_valid;
 reg [31:0] d_pc,d_instr;
 reg [31:0] e_pc,e_a,e_b,e_imm;
 reg [4:0] e_rs1,e_rs2,e_rd;
 reg e_rw,e_load,e_store,e_as_pc,e_as_zero,e_bs_imm,e_link;
 reg [3:0] e_op;
 reg [2:0] e_f3;
 reg [31:0] m_pc,m_result,m_store;
 reg [4:0] m_rd;
 reg m_rw,m_load,m_store_en;
 reg [2:0] m_f3;
 reg [31:0] w_pc,w_result;
 reg [4:0] w_rd;
 reg w_rw;
 wire fetch_valid=(pc < program_bytes) && (pc < 256) && (pc[1:0]==0);
 wire [6:0] opcode=d_instr[6:0];
 wire [2:0] f3=d_instr[14:12];
 wire [6:0] f7=d_instr[31:25];
 wire [4:0] rs1=d_instr[19:15],rs2=d_instr[24:20],rd=d_instr[11:7];
 reg [31:0] imm;
 reg rw,ld,st,use1,use2,as_pc,as_zero,bs_imm,link,branch,jal,jalr,legal;
 localparam [3:0] OP_XLAP = 4'd10;
 reg [3:0] op;
 always @* begin
  imm=0; rw=0;ld=0;st=0;use1=0;use2=0;as_pc=0;as_zero=0;
  bs_imm=0;link=0;branch=0;jal=0;jalr=0;op=0;legal=1;
  case(opcode)
   7'h0b: begin
    if(f3==0 && f7==0) begin rw=1;use1=1;use2=1;op=OP_XLAP;end
    else legal=0;
   end
   7'h33,7'h13: begin
    rw=1;use1=1;use2=(opcode==7'h33);bs_imm=(opcode==7'h13);
    imm={{20{d_instr[31]}},d_instr[31:20]};
    case(f3)
     0: begin op=(opcode==7'h33 && f7==7'h20)?1:0;
       if(opcode==7'h33 && f7!=0 && f7!=7'h20) legal=0; end
     1: begin op=5;if(f7!=0) legal=0;end
     2: begin op=8;if(opcode==7'h33 && f7!=0) legal=0;end
     3: begin op=9;if(opcode==7'h33 && f7!=0) legal=0;end
     4: begin op=4;if(opcode==7'h33 && f7!=0) legal=0;end
     5: begin op=(f7==7'h20)?7:6;if(f7!=0 && f7!=7'h20) legal=0;end
     6: begin op=3;if(opcode==7'h33 && f7!=0) legal=0;end
     7: begin op=2;if(opcode==7'h33 && f7!=0) legal=0;end
    endcase
   end
   7'h03: begin rw=1;ld=1;use1=1;bs_imm=1;imm={{20{d_instr[31]}},d_instr[31:20]};
    if(f3!=0 && f3!=1 && f3!=2 && f3!=4 && f3!=5) legal=0;end
   7'h23: begin st=1;use1=1;use2=1;bs_imm=1;
    imm={{20{d_instr[31]}},d_instr[31:25],d_instr[11:7]};if(f3>2) legal=0;end
   7'h63: begin branch=1;use1=1;use2=1;
    imm={{19{d_instr[31]}},d_instr[31],d_instr[7],d_instr[30:25],d_instr[11:8],1'b0};
    if(f3==2 || f3==3) legal=0;end
   7'h6f: begin rw=1;link=1;jal=1;
    imm={{11{d_instr[31]}},d_instr[31],d_instr[19:12],d_instr[20],d_instr[30:21],1'b0};end
   7'h67: begin rw=1;link=1;jalr=1;use1=1;
    imm={{20{d_instr[31]}},d_instr[31:20]};if(f3!=0) legal=0;end
   7'h37: begin rw=1;as_zero=1;bs_imm=1;imm={d_instr[31:12],12'b0};end
   7'h17: begin rw=1;as_pc=1;bs_imm=1;imm={d_instr[31:12],12'b0};end
   default: legal=0;
  endcase
  if(!legal) begin rw=0;ld=0;st=0;branch=0;jal=0;jalr=0;use1=0;use2=0;end
 end
 // Same-edge WB-to-ID bypass is necessary with posedge register-file writes.
 wire [31:0] da=rs1==0?0:((w_valid && w_rw && w_rd==rs1)?w_result:rf[rs1]);
 wire [31:0] db=rs2==0?0:((w_valid && w_rw && w_rd==rs2)?w_result:rf[rs2]);
 wire e_dep=e_valid && e_rw && e_rd!=0 && ((use1 && e_rd==rs1)||(use2 && e_rd==rs2));
 wire m_dep=m_valid && m_rw && m_rd!=0 && ((use1 && m_rd==rs1)||(use2 && m_rd==rs2));
 // ID branches/JALR wait for an EX producer or a MEM load producer.
 assign stall=d_valid && ((e_load && e_dep) || ((branch || jalr) && (e_dep || (m_load && m_dep))));
 wire [31:0] ba=(m_valid && m_rw && !m_load && m_rd!=0 && m_rd==rs1)?m_result:da;
 wire [31:0] bb=(m_valid && m_rw && !m_load && m_rd!=0 && m_rd==rs2)?m_result:db;
 reg taken;
 always @* begin
  case(f3)
   0:taken=(ba==bb);1:taken=(ba!=bb);
   4:taken=($signed(ba)<$signed(bb));5:taken=($signed(ba)>=$signed(bb));
   6:taken=(ba<bb);7:taken=(ba>=bb);default:taken=0;
  endcase
 end
 // The 64 aligned instruction slots map one-to-one to predictor entries.
 // A new run invalidates all slots; a cold counter starts weakly not taken.
 reg [63:0] learned;
 reg [1:0] bht[0:63];
 reg [31:0] btb[0:63];
 reg d_predicted;
 reg [31:0] d_next;
 wire [5:0] fi=pc[7:2], di=d_pc[7:2];
 wire predicted=fetch_valid && predict_enable && learned[fi] && bht[fi][1];
 wire [31:0] next_fetch=predicted ? btb[fi] : pc+4;
 wire [1:0] history=learned[di] ? bht[di] : 2'b01;
 wire resolved=run && !done && d_valid && branch && !stall;
 wire wrong_direction=resolved && (d_predicted!=taken);
 wire [31:0] target=jalr?((ba+imm)&32'hfffffffe):(d_pc+imm);
 wire [31:0] correct_next=(branch && !taken) ? d_pc+4 : target;
 assign redirect=run && !done && d_valid && !stall &&
                 (jal || jalr || (branch && d_next!=correct_next));
 // Forwarding priority: newest value in M, then W, then captured ID value.
 wire [1:0] forward_a=(m_valid && m_rw && !m_load && m_rd!=0 && m_rd==e_rs1)?2:
                          (w_valid && w_rw && w_rd!=0 && w_rd==e_rs1)?1:0;
 wire [1:0] forward_b=(m_valid && m_rw && !m_load && m_rd!=0 && m_rd==e_rs2)?2:
                          (w_valid && w_rw && w_rd!=0 && w_rd==e_rs2)?1:0;
 wire [31:0] ea=(e_rs1==0)?0:(forward_a==2?m_result:(forward_a==1?w_result:e_a));
 wire [31:0] eb=(e_rs2==0)?0:(forward_b==2?m_result:(forward_b==1?w_result:e_b));
 // Both operands come from the existing EX forwarding muxes.
 assign conv_center = ea[0];
 assign conv_neighbors = eb[3:0];
 (* mark_debug = "true" *) wire dbg_xlap_ex = run && !done && e_valid && e_op==OP_XLAP;
 (* mark_debug = "true" *) wire dbg_conv_center = conv_center;
 (* mark_debug = "true" *) wire [3:0] dbg_conv_neighbors = conv_neighbors;
 (* mark_debug = "true" *) wire dbg_conv_edge = conv_edge;
 wire [31:0] a=e_as_zero?0:(e_as_pc?e_pc:ea);
 wire [31:0] b=e_bs_imm?e_imm:eb;
 reg [31:0] alu_result;
 always @* begin
  case(e_op)
   0:alu_result=a+b;1:alu_result=a-b;2:alu_result=a&b;3:alu_result=a|b;
   4:alu_result=a^b;5:alu_result=a<<b[4:0];6:alu_result=a>>b[4:0];
   7:alu_result=$signed(a)>>>b[4:0];8:alu_result=($signed(a)<$signed(b))?1:0;
   9:alu_result=(a<b)?1:0;
   OP_XLAP:alu_result={31'b0,conv_edge};
   default:alu_result=0;
  endcase
 end
 wire [31:0] shifted_load=load_data >> (8*m_result[1:0]);
 reg [31:0] load_value;
 always @* begin
  case(m_f3)
   0:load_value={{24{shifted_load[7]}},shifted_load[7:0]};
   1:load_value={{16{shifted_load[15]}},shifted_load[15:0]};
   4:load_value={24'b0,shifted_load[7:0]};5:load_value={16'b0,shifted_load[15:0]};
   default:load_value=load_data;
  endcase
 end
 assign data_address=m_result;
 assign store_data=m_store << (8*m_result[1:0]);
 assign byte_enable=m_f3==0?(4'b0001<<m_result[1:0]):m_f3==1?(4'b0011<<m_result[1:0]):4'b1111;
 assign mem_write=run && !done && m_valid && m_store_en;
 assign result_x12=rf[12];
 // 指令编号：字节地址除以 4。0、1、2、3 对应 0x00、0x04、0x08、0x0C。
(* mark_debug = "true" *) wire [5:0] dbg_if  = pc[7:2];
(* mark_debug = "true" *) wire [5:0] dbg_id  = d_pc[7:2];
(* mark_debug = "true" *) wire [5:0] dbg_ex  = e_pc[7:2];
(* mark_debug = "true" *) wire [5:0] dbg_mem = m_pc[7:2];
(* mark_debug = "true" *) wire [5:0] dbg_wb  = w_pc[7:2];

// 从左到右对应 IF、ID、EX、MEM、WB。
(* mark_debug = "true" *) wire [4:0] dbg_valid =
    {run && fetch_valid, d_valid, e_valid, m_valid, w_valid};

// 第三条指令进入 EX 时，触发 ILA。
(* mark_debug = "true" *) wire dbg_and_ex =
    e_valid && (e_pc == 32'h00000008);

(* mark_debug = "true" *) wire [1:0]  dbg_fwd_a = forward_a;
(* mark_debug = "true" *) wire [1:0]  dbg_fwd_b = forward_b;
(* mark_debug = "true" *) wire [31:0] dbg_alu   = alu_result;
(* mark_debug = "true" *) wire [31:0] dbg_x12   = result_x12;
 // [7:6] pre-update BHT, [5] stall, [4] redirect, [3] direction miss,
 // [2] taken, [1] predicted taken in ID, [0] resolved conditional branch.
 (* mark_debug = "true" *) wire [7:0] dbg_predict =
   {history, stall, redirect, wrong_direction, taken && resolved, d_predicted && resolved, resolved};
 // Each trace entry records the stage occupancy before the active clock edge.
 reg [63:0] trace_ram [0:31];
 reg [5:0] trace_used;
 assign trace_count = trace_used;
 wire [4:0] trace_base=(trace_tail && trace_used==32) ? cycle_count[4:0] : 0;
 wire [4:0] trace_index=trace_base+trace_read_addr;
 assign trace_data = trace_ram[trace_index];
 wire [63:0] trace_entry = {
  19'b0, taken && resolved, resolved, d_predicted && d_valid, predicted, forward_b, forward_a, redirect, stall, dbg_valid,
  dbg_wb, dbg_mem, dbg_ex, dbg_id, dbg_if
 };
 integer i;
 always @(posedge clk or posedge reset) begin
  if(reset) begin
   learned<=0;d_predicted<=0;d_next<=0;
   branches<=0;misses<=0;taken_count<=0;
   pc<=0;done<=0;d_valid<=0;e_valid<=0;m_valid<=0;w_valid<=0;
   d_pc<=0;d_instr<=0;e_pc<=0;e_a<=0;e_b<=0;e_imm<=0;
   e_rs1<=0;e_rs2<=0;e_rd<=0;e_rw<=0;e_load<=0;e_store<=0;
   e_as_pc<=0;e_as_zero<=0;e_bs_imm<=0;e_link<=0;e_op<=0;e_f3<=0;
   m_pc<=0;m_result<=0;m_store<=0;m_rd<=0;m_rw<=0;m_load<=0;m_store_en<=0;m_f3<=0;
   w_pc<=0;w_result<=0;w_rd<=0;w_rw<=0;
   cycle_count<=0;stall_count<=0;forward_count<=0;
   redirect_count<=0;retired_count<=0;trace_used<=0;
   for(i=0;i<32;i=i+1) rf[i]<=0;
  end else if(run && !done) begin
   cycle_count<=cycle_count+1;
   if(stall) stall_count<=stall_count+1;
   if(e_valid) forward_count<=forward_count+(forward_a!=0)+(forward_b!=0);
   if(redirect) redirect_count<=redirect_count+1;
   if(w_valid) retired_count<=retired_count+1;
   if(resolved) begin
    branches<=branches+1;
    if(wrong_direction) misses<=misses+1;
    if(taken) taken_count<=taken_count+1;
    learned[di]<=1;
   end
   if(trace_used<32) trace_used<=trace_used+1;
   if(w_valid && w_rw && w_rd!=0) rf[w_rd]<=w_result;
   w_valid<=m_valid;w_pc<=m_pc;w_rd<=m_rd;w_rw<=m_rw;
   w_result<=m_load?load_value:m_result;
   m_valid<=e_valid;m_pc<=e_pc;m_rd<=e_rd;m_rw<=e_rw;m_load<=e_load;
   m_store_en<=e_store;m_f3<=e_f3;m_result<=e_link?(e_pc+4):alu_result;m_store<=eb;
   e_valid<=d_valid && !stall;
   if(!stall) begin
    e_pc<=d_pc;e_a<=da;e_b<=db;e_imm<=imm;e_rs1<=use1?rs1:0;e_rs2<=use2?rs2:0;
    e_rd<=rd;e_rw<=rw;e_load<=ld;e_store<=st;e_as_pc<=as_pc;e_as_zero<=as_zero;
    e_bs_imm<=bs_imm;e_link<=link;e_op<=op;e_f3<=f3;
   end
   if(redirect) begin pc<=correct_next;d_valid<=0;end
   else if(!stall) begin
    d_valid<=fetch_valid;
    if(fetch_valid) begin
     d_instr<=instruction; d_pc<=pc; pc<=next_fetch;
     d_next<=next_fetch; d_predicted<=predicted;
    end
   end
   // Out-of-range fetch is reversible: an older ID branch may redirect back.
   if(!fetch_valid && !d_valid && !e_valid && !m_valid && !w_valid) done<=1;
  end
 end
 // Unreset arrays infer distributed memory. Only valid slots can be read.
 always @(posedge clk) begin
  if(!reset && resolved) begin
   btb[di]<=target;
   if(taken) bht[di]<=history==3 ? 2'd3 : history+1'b1;
   else bht[di]<=history==0 ? 2'd0 : history-1'b1;
  end
  if(!reset && run && !done && (trace_tail || trace_used<32))
   trace_ram[cycle_count[4:0]]<=trace_entry;
 end
endmodule
