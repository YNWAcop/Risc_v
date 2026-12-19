// Board-only acceptance fixture. The team core is instantiated unchanged.
module panel #(parameter DB=750000)(
 input clk,reset,input [3:0] sw,btn,output [3:0] led,
 output [2:0] rgb, output [1:0] mode_req,output step_ce,input [15:0] sel,output [31:0] monitor,output led6_r,led6_g,led6_b);
 (* ASYNC_REG="TRUE" *) reg [7:0] sync0=0,sync1=0;
 reg [3:0] stable=0,prev=0;
 reg [19:0] debounce=0;
 always @(posedge clk) begin
   sync0<={sw,btn}; sync1<=sync0; prev<=stable;
   if(reset) begin stable<=0;prev<=0;debounce<=0;end
   else if(sync1[3:0]==stable) debounce<=0;
   else if(debounce==DB-1) begin stable<=sync1[3:0];debounce<=0;end
   else debounce<=debounce+1;
 end
 wire [3:0] key=stable & ~prev, s=sync1[7:4];
 localparam DEBUG=0,DRAW=1,VIEW=2,CONFIG=3;
 reg [1:0] page=DEBUG,request=0;
 reg [1:0] size=0;
 wire wide=|size;
 wire big=size==3;
 reg [9:0] pos=0;
 reg running=0,clear=1,image=0;
 wire [31:0] pc,addr,wd,x12,cycles,stalls,fwds,reds;
 wire done,we;
 reg [31:0] upper=0,word0=0;
 // Four independent banks, indexed in four-pixel groups. Stage on inactive half.
 wire [10:0] offset=size==0?0:size==1?16:size==2?80:336;
 wire [9:0] last=size==0?15:size==1?63:size==2?255:1023;
 wire [9:0] advance=(pos+10'd1)&last;
 wire [9:0] retreat=(pos-10'd1)&last;
 wire [9:0] rowmask=size==0?1:size==1?3:size==2?7:15;
 wire [3:0] draw_data=(pos<=rowmask || pos>=last-rowmask)?0:
          s & (((pos & rowmask)==0)?4'h7:((pos&rowmask)==rowmask)?4'he:4'hf);
 reg active=0,latched=0,erasing=0;
 reg [9:0] erase_pos=0;
 reg [2:0] ack=0;
 wire commit=sel[15:14]==2'b01 && !latched && !running && !erasing;
 wire cycle_size=page==CONFIG && s[1:0]==3 && key[2];
 wire [11:0] start={active,offset};
 (* ram_style="distributed" *) reg [3:0] picture [0:4095];
 (* ram_style="distributed" *) reg [3:0] result_mem [0:1023];
 localparam [63:0] HEART=64'h00247e7e7e3c1800;
 integer a0;
 initial begin
   for(a0=0;a0<4096;a0=a0+1) picture[a0]=0;
   for(a0=0;a0<16;a0=a0+1) picture[a0]=HEART[63-4*a0-:4];
   for(a0=0;a0<1024;a0=a0+1) result_mem[a0]=0;
 end
 wire [3:0] input_bits=picture[start+pos];
 wire [63:0] heart_result={upper,x12};
 wire [3:0] view_bits=done&&image?(wide?result_mem[pos]:heart_result[63-4*pos[3:0]-:4]):0;
 reg [11:0] count=0;
 reg [2:0] partial=0;
 assign mode_req=request;
 always @(posedge clk) begin
    latched<=sel[15:14]==2'b01;
    if(reset)begin ack<=0;active<=0;erasing<=0;end
    else if(commit) begin ack<=ack+1;active<=!active;end
    else if(erasing) begin
       if(erase_pos==last) erasing<=0;
       erase_pos<=erase_pos+1;
    end else if(page==DRAW && key[2] && !key[3])begin erasing<=1;erase_pos<=0;end
 end
 always @(posedge clk) begin
    if(sel[15]) picture[{~active,sel[14:4]}]<=sel[3:0];
    else if(erasing) picture[start+erase_pos]<=0;
    else if(page==DRAW && key==1 && !commit)picture[start+pos]<=draw_data;
    if(reset||clear)begin count<=0;partial<=0;end
    else if(we && image && addr==84) begin
       count<=count+1;
       partial<={partial[1:0],wd[0]};
       if(count[1:0]==3)result_mem[count[11:2]]<={partial,wd[0]};
    end
 end
 // BTN3 selects a page in DEBUG; in other pages it returns to DEBUG.
 always @(posedge clk) begin
   clear<=0;
   if(reset) begin
     page<=DEBUG;request<=0;running<=0;clear<=1;image<=0;pos<=0;
     size<=0;
   end else if(commit) begin
     size<=sel[4:3];
     page<=DEBUG;request<=sel[1:0];running<=sel[2];clear<=1;image<=1;pos<=0;
   end else if(erasing) begin running<=0; end else if(page==DEBUG) begin
     if(done && !clear) running<=0;
     if(key[3]) begin
       running<=0;page<=s[1:0];pos<=0;
       if(s[1:0]==DEBUG || s[1:0]==DRAW) begin
          clear<=1;image<=0;request<=s[3:2];
       end
     end else if(key[1]) running<=0;
     else if(key[0] && !done) running<=1;
   end else if(key[3]) begin page<=DEBUG; running<=0;end
   else case(page)
     DRAW: if(key[2]) begin pos<=0;end
       else if(key[1]) pos<=retreat;
       else if(key[0]) begin pos<=advance;end
     VIEW: if(key[0]) pos<=advance;else if(key[1]) pos<=retreat;
       else if(key[2]) pos<=0;
     CONFIG: if(cycle_size)begin
       size<=size+1;image<=1;clear<=1;pos<=0;
     end else if(key[0] || key[1]) begin
       request<=s[3:2];image<=key[0];clear<=1;running<=0;page<=DEBUG;
     end
   endcase
 end
 assign step_ce=!reset && !clear && !done && page==DEBUG &&
                !key[3] && !key[1] && (running || key[2]);
 // A fixture ROM adapter. Repeat the 17-body words twice before BNE,
 // or move ADDI x2 before the final independent OR to hide the ID wait.
 wire [5:0] slot=pc[7:2];
 wire [5:0] body_slot=(request[1] && slot>=21)?slot-6'd17:slot;
 wire [5:0] rom_index=!request[0]?body_slot:
    body_slot==19?6'd20:body_slot==20?6'd19:body_slot;
 wire [3:0] timing_digit=cycles >> {s[1:0],2'b00};
 reg [31:0] instr;
 always @* begin
   instr=0;
   if(image) case(rom_index)
     0: instr=big?32'h00000113:32'h800113;
     1: instr=big?32'h000011b7:size==1?32'h10800193:wide?32'h40800193:32'h4800193;
     2: instr=32'h613;
     3: instr=32'h693;
     4: instr=32'h14203;
     5: instr=big?32'hfc014283:size==1?32'hff014283:wide?32'hfe014283:32'hff814283;
     6: instr=big?32'h04014303:size==1?32'h01014303:wide?32'h02014303:32'h814303;
     7: instr=32'hfff14383;
     8: instr=32'h114403;
     9: instr=32'h221213;
     10: instr=32'h40520233;
     11: instr=32'h40620233;
     12: instr=32'h40720233;
     13: instr=32'h40820233;
     14: instr=32'h4024b3;
     15: instr=32'h1f65513;
     16: instr=32'h169693;
     17: instr=wide?32'h04902a23:32'ha6e6b3;
     18: instr=32'h161613;
     19: instr=32'h966633;
     20: instr=32'h110113;
     21: instr=request[1]?32'hf6311ce3:32'hfa311ee3;
     22: instr=32'h4d02823;
     default: instr=0;
   endcase
   else case(pc[7:2])
     0: instr=32'h02a00093;
     1: instr=32'h00102023;
     2: instr=32'h00002103;
     3: instr=32'h00210633;
     default: instr=0;
   endcase
 end
 // Read an aligned group of 4 zero-extended pixel bytes.
 wire [9:0] group_id=addr[11:2]-(big?10'd0:10'd2);
 wire [3:0] pix4=picture[start+group_id];
 wire [31:0] pixels={7'd0,pix4[0],7'd0,pix4[1],7'd0,pix4[2],7'd0,pix4[3]};
 wire valid=big?(addr<4096):(addr>=8 && addr<(size==2?1032:size==1?264:72));
 wire [31:0] rd=image ? (valid?pixels:0) : word0;
 always @(posedge clk) begin
   if(reset || clear) begin word0<=0;upper<=0;end
   else if(we) begin
      if(addr==80) upper<=wd;
      if(addr==0) word0<=wd;
   end
 end
 // 实例化统一核心 hw/core/rv32_pipeline.v（当前固定关闭预测以保持 16 组基线周期口径；后续可直接接入模式开关）
 rv32_pipeline dut(.clk(clk),.reset(reset|clear),.run(step_ce),
   .program_bytes(image?(request[1]?32'd160:32'd92):32'd16),
   .predict_enable(1'b0),.trace_tail(1'b0),
   .pc(pc),.instruction(instr),
   .data_address(addr),.store_data(wd),.mem_write(we),.load_data(rd),
   .result_x12(x12),.done(done),.cycle_count(cycles),.stall_count(stalls),
   .forward_count(fwds),.redirect_count(reds),.trace_read_addr(5'd0));
 assign led=page==DRAW?(stable[1]?input_bits:s):
            page==VIEW?(stable[2]?pos[3:0]:view_bits):
            page==CONFIG?(s[1:0]==3?(4'b0001<<size):stable[2]?timing_digit:{s[3:2],request}):
            stable[1]?cycles[3:0]:{|reds,|stalls,|fwds,done};
 // RGB order R,G,B. White = completed, not a claim of correctness.
 assign rgb=page==DRAW?3'b101:page==VIEW?3'b011:page==CONFIG?3'b110:
            done?3'b111:running?3'b010:3'b001;
// 15 is the snapshot strobe; 0..10 select frozen words.
reg [31:0] snap [0:10];

reg [7:0] seq=0;
reg [3:0] lastbtn=0;
reg [7:0] brightness=0;
wire [3:0] lamps=led;
always @(posedge clk) begin
 brightness<=brightness+1;
 if(reset)begin seq<=0;lastbtn<=0;end
 else if(|key)begin seq<=seq+1;lastbtn<=key;end
 if(sel==15)begin
  
  snap[0]<={1'b1,ack,rgb,done,running,image,request,page,pos[3:0],stable,s,lamps,size};
  snap[1]<=cycles; snap[2]<=stalls; snap[3]<=fwds; snap[4]<=reds;
  snap[5]<={22'b0,pos}; snap[6]<={19'b0,erasing,count};
  snap[7]<=upper; snap[8]<=x12; snap[9]<=word0;
  snap[10]<={pc[15:0],pos[7:4],seq,lastbtn};
 end
end
wire [9:0] q=sel[9:0];
wire [3:0] qi=picture[start+q];
wire [3:0] qo=done && image?(wide?result_mem[q]:heart_result[63-4*q[3:0]-:4]):0;
assign monitor=sel<11?snap[sel[3:0]]:{24'd0,qi,qo};
assign {led6_r,led6_g,led6_b}=brightness<20?rgb:0;
endmodule


