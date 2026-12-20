`timescale 1ns/1ps
// Single command/readback port on one dual-channel AXI GPIO.
// The PS pulses commands by returning to zero between writes.
module photo #(parameter DB=750000)(
 output wire conv_center,
 output wire [3:0] conv_neighbors,
 input wire conv_edge,
 input clk,reset,input [3:0] sw,btn,output [3:0] led,
 input [31:0] sel,output reg [31:0] monitor,output led6_r,led6_g,led6_b);
 (* ASYNC_REG="TRUE" *) reg [7:0] sync0=0,sync1=0;
 reg [3:0] stable=0;
 reg [19:0] debounce=0;
 reg [6:0] lights=0;
 assign {led6_r,led6_g,led6_b,led}=lights;
 always @(posedge clk) begin
   sync0<={sw,btn}; sync1<=sync0;
   if(reset) begin stable<=0;debounce<=0;end
   else if(sync1[3:0]==stable) debounce<=0;
   else if(debounce==DB-1) begin stable<=sync1[3:0];debounce<=0;end
   else debounce<=debounce+1;
 end
 wire [3:0] op=sel[31:28];
 reg [3:0] prev=0;
 wire fire=prev==0 && op!=0;
 reg [15:0] low;
 (* ram_style="distributed" *) reg [31:0] imem [0:63];
 (* ram_style="distributed" *) reg [7:0] gray [0:4355];
 (* ram_style="distributed" *) reg [7:0] pixels [0:4095];
 reg [6:0] length;
 reg running=0, clear=1, predict=0, step=0;
 wire [31:0] pc,addr,wd,x12,cycles,stalls,fwds,reds,retired,branches,misses,taken;
 wire [3:0] be;
 wire done,we;
 wire timeout=cycles>=2000000 && !done;
 wire go=(running||step)&&!clear&&!timeout&&!done;
 wire [7:0] gray_byte=gray[addr[12:0]];
 // Small word-addressable classroom DMEM; valid bits give deterministic
 // zeroes in unwritten words without resetting the distributed RAM.
 reg lab=0;
 reg [63:0] valid_words=0;
 (* ram_style="distributed" *) reg [31:0] dmem [0:63];
 wire [5:0] idx=go?addr[7:2]:sel[7:2];
 wire [31:0] word_data=valid_words[idx]?dmem[idx]:0;
 wire [31:0] load=lab?word_data:{4{gray_byte}};
 always @(posedge clk) begin
   if(reset || (clear && lab)) valid_words<=0;
   else if(we && lab && addr<256 && addr[1:0]==0 && be==15)begin
     dmem[addr[7:2]]<=wd;
     valid_words[addr[7:2]]<=1;
   end
 end
 wire [63:0] trace;
 reg [12:0] writes=0;
 reg bad=0;
 wire [7:0] pixel=be[0]?wd[7:0]:be[1]?wd[15:8]:be[2]?wd[23:16]:wd[31:24];
 always @(posedge clk) begin
   prev<=op;
   step<=0;
   if(reset) begin running<=0;clear<=1;lights<=0;lab<=0;length<=0;predict<=0;end
   else begin
     if(done||timeout) running<=0;
     if(fire) case(op)
      1:if(clear) low<=sel[15:0];
      2:if(clear) imem[sel[21:16]]<={sel[15:0],low};
      3:if(clear && sel[20:8]<4356) gray[sel[20:8]]<=sel[7:0];
      4:begin clear<=1;running<=0;lab<=sel[9];length<=sel[6:0];predict<=sel[8];end
      5:begin clear<=0;running<=1;end
      6:begin clear<=0;running<=0;step<=1;end
      7:running<=0;
      11:lights<=sel[6:0];
      default: ;
     endcase
   end
   if(clear||reset) begin writes<=0;bad<=0;end
   else if(we) begin
     if(lab)begin
       if(addr>=256 || addr[1:0]!=0 || be!=15) bad<=1;
       else writes<=writes+1;
     end else if(addr==32'h2000+writes && writes<4096 && (be==1||be==2||be==4||be==8)) begin
       pixels[addr[11:0]]<=pixel;
       writes<=writes+1;
     end else bad<=1;
   end
 end
 always @* begin
   case(op)
     12:monitor=word_data;
     9:monitor={24'b0,pixels[sel[11:0]]};
     10:monitor=sel[5]?trace[63:32]:trace[31:0];
     default:case(sel[3:0])
      0:monitor={16'h5256,sync1[7:4],stable,1'b0,lab,predict,bad,timeout,clear,running,done};
      1:monitor=cycles;
      2:monitor=branches;
      3:monitor=misses;
      4:monitor=taken;
      5:monitor=stalls;
      6:monitor=fwds;
      7:monitor=reds;
      8:monitor=retired;
      9:monitor=x12;
      10:monitor=writes;
      default:monitor=0;
     endcase
   endcase
 end
 rv32_pipeline core(.clk(clk),.reset(reset|clear),.run(go),
   .conv_center(conv_center),.conv_neighbors(conv_neighbors),.conv_edge(conv_edge),
   .program_bytes({23'b0,length,2'b0}),.predict_enable(predict),.trace_tail(1'b1),
   .pc(pc),.instruction(imem[pc[7:2]]),.data_address(addr),.load_data(load),
   .store_data(wd),.byte_enable(be),.mem_write(we),.result_x12(x12),
   .branches(branches),.misses(misses),.taken_count(taken),.done(done),
   .cycle_count(cycles),.stall_count(stalls),.forward_count(fwds),
   .redirect_count(reds),.retired_count(retired),.trace_read_addr(sel[4:0]),.trace_data(trace));
endmodule
