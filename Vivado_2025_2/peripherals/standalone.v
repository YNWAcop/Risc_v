module standalone(input sysclk,input [3:0] sw,btn,output [3:0] led,output led6_r,led6_g,led6_b);
 wire fb,locked,raw,clk;
 PLLE2_BASE #(.CLKIN1_PERIOD(8.0),.CLKFBOUT_MULT(8),.CLKOUT0_DIVIDE(20))
 pll(.CLKIN1(sysclk),.RST(1'b0),.PWRDWN(1'b0),.CLKFBIN(fb),.CLKFBOUT(fb),.CLKOUT0(raw),.LOCKED(locked));
 BUFG g(.I(raw),.O(clk));
 reg [3:0] rst=15;
 always @(posedge clk or negedge locked) if(!locked)rst<=15;else rst<={rst[2:0],1'b0};
 wire [2:0] rgb;
 panel panel0(.clk(clk),.reset(rst[3]),.sw(sw),.btn(btn),.led(led),.rgb(rgb));
 reg [7:0] pwm=0;
 always @(posedge clk) pwm<=pwm+1;
 assign {led6_r,led6_g,led6_b}=pwm<20?rgb:3'b000;
endmodule
