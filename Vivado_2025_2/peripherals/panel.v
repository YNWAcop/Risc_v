// Board-only acceptance fixture. The team core is instantiated unchanged.
module panel #(parameter DB=750000)(
 input clk,reset,input [3:0] sw,btn,output [3:0] led,
 output [2:0] rgb, output [1:0] mode_req,output step_ce);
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
 reg [63:0] pic=64'h00247e7e7e3c1800;
 reg [3:0] pos=0;
 reg running=0,clear=1,image=0;
 wire [31:0] pc,addr,wd,x12,cycles,stalls,fwds,reds;
 wire done,we;
 reg [31:0] upper=0,word0=0;
 wire [63:0] result={upper,x12};
 wire [5:0] shift={~pos,2'b00};
 wire [63:0] mask=64'hf<<shift;
 wire [63:0] edited=((pic & ~mask)|({60'b0,s}<<shift)) & 64'h007e7e7e7e7e7e00;
 wire [3:0] view_bits=result>>shift;
 wire [3:0] input_bits=pic>>shift;
 assign mode_req=request;
 // BTN3 selects a page in DEBUG; in other pages it returns to DEBUG.
 always @(posedge clk) begin
   clear<=0;
   if(reset) begin
     page<=DEBUG;request<=0;running<=0;clear<=1;image<=0;pos<=0;
     pic<=64'h00247e7e7e3c1800;
   end else if(page==DEBUG) begin
     if(done) running<=0;
     if(key[3]) begin
       running<=0;page<=s[1:0];pos<=0;
       if(s[1:0]==DEBUG || s[1:0]==DRAW) begin
          clear<=1;image<=0;request<=s[3:2];
       end
     end else if(key[1]) running<=0;
     else if(key[0] && !done) running<=1;
   end else if(key[3]) begin page<=DEBUG; running<=0;end
   else case(page)
     DRAW: if(key[2]) begin pic<=0;pos<=0;end
       else if(key[1]) pos<=pos-1;
       else if(key[0]) begin pic<=edited;pos<=pos+1;end
     VIEW: if(key[0]) pos<=pos+1;else if(key[1]) pos<=pos-1;
       else if(key[2]) pos<=0;
     CONFIG: if(key[0] || key[1]) begin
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
     0: instr=32'h800113;
     1: instr=32'h4800193;
     2: instr=32'h613;
     3: instr=32'h693;
     4: instr=32'h14203;
     5: instr=32'hff814283;
     6: instr=32'h814303;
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
     17: instr=32'ha6e6b3;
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
 // Each DMEM word has four little-endian bytes. Byte 8 is the top left.
 wire [511:0] pixels;
 genvar i;
 generate for(i=0;i<64;i=i+1) begin:expand
    assign pixels[i*8+:8]={7'd0,pic[63-i]};
 end endgenerate
 wire [3:0] idx=addr[5:2]-2;
 wire [31:0] rd=image ? ((addr>=8 && addr<72)?pixels[idx*32+:32]:0) : word0;
 always @(posedge clk) begin
   if(reset || clear) begin word0<=0;upper<=0;end
   else if(we) begin
      if(addr==80) upper<=wd;
      if(addr==0) word0<=wd;
   end
 end
 rv32_pipeline dut(.clk(clk),.reset(reset|clear),.run(step_ce),
   .program_bytes(image?(request[1]?32'd160:32'd92):32'd16),.pc(pc),.instruction(instr),
   .data_address(addr),.store_data(wd),.mem_write(we),.load_data(rd),
   .result_x12(x12),.done(done),.cycle_count(cycles),.stall_count(stalls),
   .forward_count(fwds),.redirect_count(reds),.trace_read_addr(5'd0));
 assign led=page==DRAW?(stable[1]?input_bits:s):
            page==VIEW?(stable[2]?pos:view_bits):
            page==CONFIG?(stable[2]?timing_digit:{s[3:2],request}):
            stable[1]?cycles[3:0]:{|reds,|stalls,|fwds,done};
 // RGB order R,G,B. White = completed, not a claim of correctness.
 assign rgb=page==DRAW?3'b101:page==VIEW?3'b011:page==CONFIG?3'b110:
            done?3'b111:running?3'b010:3'b001;
endmodule
