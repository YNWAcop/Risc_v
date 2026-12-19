module tb_photo;
 reg clk=0, reset=1; reg [31:0] sel=0;
 wire [31:0] mon;
 photo dut(.clk(clk),.reset(reset),.sw(4'd0),.btn(4'd0),.sel(sel),.monitor(mon));
 always #10 clk=~clk;
 task send(input [31:0] v);
 begin @(negedge clk);sel=v;repeat(2) @(negedge clk);sel=0;end endtask
 reg [31:0] prog[0:37];
 reg [7:0] cat[0:4095]; integer source,fd; integer n,i,x,y,a,b,k,p,refval,mode,staticcycles;
 function integer sample(input integer r,c);
 begin sample=(r<0||c<0||r>=n||c>=n)?0:(source?cat[((2*r+1)*32/n)*64+(2*c+1)*32/n]:((17*r+7*c+r*c)%256));end endfunction
 initial begin
  $readmemh("prog.hex",prog);
  repeat(5) @(negedge clk);reset=0;
  $readmemh("cat.hex",cat);
  for(source=0;source<=1;source=source+1)for(n=8;n<=64;n=n*2)begin
   for(mode=0;mode<2;mode=mode+1)begin
    send('h40000026 | (mode<<8));
    prog[0]=(n<<20)|'h613;
    for(i=0;i<38;i=i+1)begin
     send('h10000000|prog[i][15:0]);send('h20000000|(i<<16)|prog[i][31:16]);
    end
    for(i=0;i<4356;i=i+1)send('h30000000|(i<<8)|sample(i/66-1,i%66-1));
    send('h60000000);repeat(4)@(negedge clk);
    if(dut.cycles!==1)$fatal(1,"step");
    send('h50000000);
    wait(dut.done||dut.timeout);
    @(negedge clk);
    if(dut.bad||dut.timeout||dut.writes!==n*n||dut.x12!==n||dut.branches!==n*n+n)$fatal(1,"counters");
    if(source && mode && n==64)fd=$fopen("result.hex","w");
    for(y=0;y<n;y=y+1)for(x=0;x<n;x=x+1)begin
     refval=9*sample(y,x);
     for(a=-1;a<=1;a=a+1)for(b=-1;b<=1;b=b+1)refval=refval-sample(y+a,x+b);
     sel='h90000000+y*n+x; #1;
     if(source && mode && n==64)$fdisplay(fd,"%02h",mon[7:0]);
     if(mon!==((refval>48||refval< -48)?255:0))$fatal(1,"pixel %d %d %d %d",y,x,mon,refval);
    end
    if(source && mode && n==64)$fclose(fd);
    @(negedge clk);sel=0;repeat(2)@(negedge clk);
    if(!mode)staticcycles=dut.cycles;
    if(mode && dut.cycles>=staticcycles)$fatal(1,"predictor");
    $display("PASS N=%d image=%d dynamic=%d cycles=%d branches=%d misses=%d",n,source,mode,dut.cycles,dut.branches,dut.misses);
   end
  end
  $finish;
 end
 initial #60000000 $fatal(1,"timeout");
endmodule


