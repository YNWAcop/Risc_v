`timescale 1ns/1ps
module patterns;
 reg clk=0,reset=1;
 reg [3:0] s=0,k=0;
 wire [3:0] lights;
 panel #(.DB(3)) a(.clk(clk),.sel(16'd0),.reset(reset),.sw(s),.btn(k),.led(lights));
 always #10 clk=~clk;
 task press(input [3:0] key);
 begin
   repeat(4)@(negedge clk);k=key;repeat(10)@(negedge clk);k=0;repeat(10)@(negedge clk);
 end endtask
 integer i,j,m;
 reg [63:0] src,expected;
 initial begin
   repeat(10)@(negedge clk);reset=0;
   for(i=0;i<8;i=i+1)begin
     src=(i==0?64'd0:i==1?~64'd0:{$urandom,$urandom})&64'h007e7e7e7e7e7e00;
     expected=0;
     for(j=9;j<=54;j=j+1)expected[j]=src[j] && !(src[j-8] && src[j+8] && src[j-1] && src[j+1]);
     s=1;press(8);
     for(j=0;j<16;j=j+1)begin s=src>>(60-4*j);press(1);end
     if(a.pic!==src)$fatal(1,"draw");
     press(8);
     for(m=0;m<4;m=m+1)begin
       s=(m<<2)|3;press(8);press(1);press(1);repeat(1350)@(negedge clk);
       if(!a.done || a.result!==expected)$fatal(1,"input %h mode %d",src,m);
       s=2;press(8);
       for(j=0;j<16;j=j+1)begin
         if(lights!==expected[63-4*j-:4])$fatal(1,"display");
         press(1);
       end
       press(8);
     end
   end
   $display("32 PANEL PATTERN TESTS PASS");$finish;
 end
endmodule
