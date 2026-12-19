`timescale 1ns/1ps
module tb32;
reg clk=0,rst=1;
reg [3:0] s=0,k=0;
reg [15:0] sel=0;
wire [3:0] led;
panel #(.DB(3)) a(.clk(clk),.reset(rst),.sw(s),.btn(k),.led(led),.sel(sel));
always #10 clk=~clk;
task press(input [3:0] v);
begin k=v;repeat(9) @(negedge clk); k=0;repeat(9) @(negedge clk);end endtask
integer i,m,n;
reg [1023:0] src,expected;
initial begin
repeat(6)@(negedge clk);rst=0;
for(i=0;i<32;i=i+1)src[i*32+:32]=$random;
src=src&a.BORDER;expected=0;
for(i=33;i<991;i=i+1)expected[i]=src[i]&&!(src[i-32]&&src[i+32]&&src[i-1]&&src[i+1]);
for(i=0;i<128;i=i+1)begin sel=16'h8000|(i<<8)|src[i*8+:8];@(negedge clk);end
sel=16'h4008;repeat(6)@(negedge clk);sel=0;
if(a.pic!==src)$fatal(1,"input");
press(4);if(a.cycles!==1)$fatal(1,"step");
press(1);press(2);n=a.cycles;repeat(12)@(negedge clk);if(a.cycles!==n)$fatal(1,"pause");
for(m=0;m<4;m=m+1)begin
 if(m>0)begin s=(m<<2)|3;press(8);press(1);end
 press(1);repeat(21000)@(negedge clk);
 $display("mode %d cycles %d stall %d fwd %d jump %d",m,a.cycles,a.stalls,a.fwds,a.reds);
 if(!a.done||a.result!==expected)$fatal(1,"mask");
 s=2;press(8);
 for(i=0;i<256;i=i+1)begin if(led!==expected[1023-4*i-:4])$fatal(1,"LED");press(1);end
 press(8);
end
s=1;press(8);press(4);s=15;repeat(10)press(1);
if(a.pic[991-:8]!==8'h7f)$fatal(1,"draw");
press(8);s=0;press(8);press(1);repeat(20)@(negedge clk);
if(a.x12!==84)$fatal(1,"short");
$display("WIDE PASS");$finish;
end
endmodule
