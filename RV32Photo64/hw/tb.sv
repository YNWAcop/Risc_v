`timescale 1ns/1ps
module tb;
reg clk=0,rst=1;
reg [3:0] s=0,k=0;
wire [3:0] led;
panel #(.DB(4)) a(.clk(clk),.sel(16'd0),.reset(rst),.sw(s),.btn(k),.led(led));
always #10 clk=~clk;
task press(input [3:0] v);
begin
 repeat(5) @(negedge clk);k=v;
 repeat(14) @(negedge clk);k=0;
 repeat(12) @(negedge clk);
end endtask
integer n,writes=0;
always @(posedge clk) if(a.we) writes=writes+1;
initial begin
 repeat(8) @(negedge clk);rst=0;
 k=4;repeat(2) @(negedge clk);k=0;repeat(12) @(negedge clk);
 if(a.cycles!==0)$fatal(1,"bounce");
 for(n=1;n<=10;n=n+1) begin
   press(4); if(a.cycles!==n)$fatal(1,"step");
 end
 if(a.x12!==84 || a.word0!==42 || writes!=1 || led!==7)$fatal(1,"menu 15");
 $display("STEP PASS x12=%d cycles=%d stores=%d",a.x12,a.cycles,writes);
 s=3;press(8);press(1); if(a.request!==0)$fatal(1,"config");
 press(1);repeat(100) @(negedge clk);press(2); n=a.cycles;repeat(12)@(negedge clk);
 if(a.cycles!==n || a.done)$fatal(1,"pause");
 press(1); repeat(2000) @(negedge clk);
 $display("HEART %h cycles=%d redirects=%d",a.result,a.cycles,a.reds);
 if(!a.done || a.result!==64'h00245a4242241800 || a.reds!==63)$fatal(1,"heart");
  for(n=1;n<4;n=n+1)begin
   s=(n<<2)|3;press(8);press(1);press(1);repeat(1800)@(negedge clk);
   $display("MODE %d result %h cycles=%d stalls=%d redirects=%d",n,a.result,a.cycles,a.stalls,a.reds);
   if(!a.done || a.result!==64'h00245a4242241800 || a.reds!==((n>=2)?31:63) || a.stalls!==((n&1)?0:((n>=2)?32:64)))$fatal(1,"modes");
 end
 s=2;press(8);press(1);press(1);if(led!==2)$fatal(1,"view");
 press(8);s=1;press(8);press(4);s=0;press(1);press(1);s=4;press(1);
 if(a.pic!==64'h0040000000000000)$fatal(1,"paint");
 press(8);s=3;press(8);press(1);press(1);repeat(2000)@(negedge clk);
 if(a.result!==64'h0040000000000000)$fatal(1,"pixel");
 $display("ALL PANEL TESTS PASS");$finish;
end
endmodule
