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


