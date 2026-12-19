`timescale 1ns/1ps
module tb64;
reg clk=0,rst=1;
reg [3:0] s=0,k=0;
reg [15:0] sel=0;
wire [3:0] led;
panel #(.DB(3)) dut(.clk(clk),.reset(rst),.sw(s),.btn(k),.led(led),.sel(sel));
always #10 clk=~clk;
task press(input [3:0] v);
begin k=v;repeat(9) @(negedge clk); k=0;repeat(9) @(negedge clk);end endtask
integer i,j,m,n,d,off,cycles;
reg [5439:0] src,expected;
initial begin
repeat(6)@(negedge clk);rst=0;
src=0; expected=0; off=0;
for(d=0;d<4;d=d+1)begin
 n=8<<d;
 for(i=0;i<n*n;i=i+1)if(i>=n&&i<n*n-n&&i%n!=0&&i%n!=n-1)src[off+i]=$random;
 for(i=n;i<n*n-n;i=i+1)expected[off+i]=src[off+i]&&!(src[off+i-1]&&src[off+i+1]&&src[off+i-n]&&src[off+i+n]);
 off=off+n*n;
end
for(i=0;i<1360;i=i+1)begin sel=16'h8000|(i<<4)|{src[i*4],src[i*4+1],src[i*4+2],src[i*4+3]};@(negedge clk);end
sel=16'h4018;repeat(6)@(negedge clk);sel=0;
off=0;
for(d=0;d<4;d=d+1)begin
 n=8<<d;
 for(m=0;m<4;m=m+1)begin
  s=(m<<2)|3;press(8);if(m==0)press(4);
  if(dut.size!==d||led!==(1<<d))$fatal(1,"switch");
  press(1);press(4);if(dut.cycles!==1)$fatal(1,"step");
  press(1);press(2);cycles=dut.cycles;repeat(12)@(negedge clk);if(dut.cycles!==cycles)$fatal(1,"pause");
  press(1);repeat(21*n*n+30)@(negedge clk);
  if(!dut.done)$fatal(1,"timeout");
  s=2;press(8);
  for(i=0;i<n*n/4;i=i+1)begin
   for(j=0;j<4;j=j+1)if(led[3-j]!==expected[off+i*4+j])$fatal(1,"mismatch at %d n=%d",i,n);
   press(1);
  end
  if(dut.pos!==0)$fatal(1,"wrap");
  press(8);
  $display("PASS n=%d m=%d cycles=%d",n,m,dut.cycles);
 end
 off=off+n*n;
end
s=1;press(8);press(4);repeat(1050)@(negedge clk);s=15;repeat(17)press(1);sel=16'h2010;@(negedge clk);if(dut.monitor[7:4]!==7)$fatal(1,"draw");
press(8);s=0;press(8);press(1);repeat(20)@(negedge clk);
if(dut.x12!==84)$fatal(1,"short");
$display("ALL PASS");$finish;
end
endmodule
