`timescale 1ns/1ps
module tb_photo;
 reg clk=0, reset=1; reg [31:0] sel=0;
 wire [31:0] mon;
 // Hardware path: CPU outputs -> real conv_ip -> CPU input, as in the BD.
 wire center, edge_out;
 wire [3:0] neighbors;
 conv_ip conv_ip_0(.center(center),.neighbors(neighbors),.edge_out(edge_out));
 photo dut(.clk(clk),.reset(reset),.sw(4'd0),.btn(4'd0),.sel(sel),.monitor(mon),
           .conv_center(center),.conv_neighbors(neighbors),.conv_edge(edge_out));
 integer hits=0, probe_log;
 always @(posedge clk) begin
   if (dut.clear) hits<=0;
   else if (dut.core.dbg_xlap_ex) begin
     hits<=hits+1;
     if (dut.core.dbg_alu !== {31'b0,edge_out} ||
         edge_out !== (center && neighbors!=15))
       $fatal(1,"invalid XLAP EX result");
     if(probe_log)$fdisplay(probe_log,"%0t %0d %b %04b %b %08h",$time,dut.cycles,center,neighbors,edge_out,dut.core.dbg_alu);
   end
 end
 // 10 fields then 64 IMEM slots, emitted by tests/xlap.cjs.
 task binary_cases;
   integer fixture, count, test_id, j;
   reg [31:0] vec[0:73];
   begin
     fixture=$fopen("xlap.hex","r");
     probe_log=$fopen("xlap-ex.txt","w");
     if(!fixture || !probe_log || $fscanf(fixture,"%h",count)!=1 || count<59)
       $fatal(1,"missing XLAP fixtures");
     for(test_id=0;test_id<count;test_id=test_id+1) begin
       for(j=0;j<74;j=j+1)
         if($fscanf(fixture,"%h",vec[j])!=1)$fatal(1,"short vector %d",test_id);
       send('h40000200 | (vec[1]<<8) | vec[0]);
       for(j=0;j<vec[0];j=j+1) begin
         send('h10000000 | vec[10+j][15:0]);
         send('h20000000 | (j<<16) | vec[10+j][31:16]);
       end
       send('h50000000);
       wait(dut.done || dut.timeout);
       @(negedge clk);sel='hc0000050;#1;
       if(dut.bad || dut.timeout || dut.x12!==vec[2] || mon!==vec[3] ||
          hits!==vec[4] || dut.cycles!==vec[5] || dut.retired!==vec[6] ||
          dut.stalls!==vec[7] || dut.fwds!==vec[8] || dut.reds!==vec[9])
         $fatal(1,"case=%0d x12=%h hi=%h hits=%d cycles=%d retired=%d stalls=%d fwds=%d redirects=%d",
           test_id,dut.x12,mon,hits,dut.cycles,dut.retired,dut.stalls,dut.fwds,dut.reds);
       $display("XLAP CASE %0d x12=%0d DMEM80=%0d EX=%0d cycles=%0d retired=%0d stalls=%0d",
                test_id,dut.x12,mon,hits,dut.cycles,dut.retired,dut.stalls);
       @(negedge clk);sel=0;
     end
     $fclose(fixture);
     $fclose(probe_log);probe_log=0;
     $display("XLAP RTL PASS %0d", count);
   end
 endtask
 always #10 clk=~clk;
 task send(input [31:0] v);
 begin @(negedge clk);sel=v;repeat(2) @(negedge clk);sel=0;end endtask
 reg [31:0] lab[0:1407];
 integer i,base,logs;
 task classroom;
 begin
  logs=$fopen("lab-traces.txt","w");
  $readmemh("lab.hex",lab);
  for(base=0;base<1408;base=base+88)begin
    send('h40000200|lab[base+1]);
    for(i=0;i<lab[base+1];i=i+1)begin
      send('h10000000|lab[base+8+i][15:0]);
      send('h20000000|(i<<16)|lab[base+8+i][31:16]);
    end
    send('h50000000);
    wait(dut.done||dut.timeout);
    @(negedge clk);
    if(dut.bad||dut.timeout||dut.x12!==lab[base+2]||dut.cycles!==lab[base+3]||
       dut.stalls!==lab[base+4]||dut.fwds!==lab[base+5]||dut.reds!==lab[base+6]||dut.retired!==lab[base+7])
      $fatal(1,"menu %d x12=%d cycles=%d",lab[base],dut.x12,dut.cycles);
    for(i=0;i<64;i=i+1)begin
      sel='hc0000000+i*4;#1;
      if(mon!==lab[base+24+i])$fatal(1,"DMEM %d: %d expected %d",i*4,mon,lab[base+24+i]);
    end
    for(i=0;i<dut.cycles;i=i+1)begin
      sel='ha0000000+i;#1;
      $fwrite(logs,"%0d %0d %08h ",lab[base],i,mon);
      sel='ha0000020+i;#1;
      $fdisplay(logs,"%08h",mon);
    end
    $display("LAB PASS menu=%0d cycles=%0d x12=%0d",lab[base],dut.cycles,dut.x12);
    @(negedge clk);sel=0;repeat(2)@(negedge clk);
  end
  $fclose(logs);
 end endtask
 reg [31:0] prog[0:37];
 reg [7:0] cat[0:4095]; integer source,fd; integer n,x,y,a,b,k,p,refval,mode,staticcycles;
 function integer sample(input integer r,c);
 begin sample=(r<0||c<0||r>=n||c>=n)?0:(source?cat[((2*r+1)*32/n)*64+(2*c+1)*32/n]:((17*r+7*c+r*c)%256));end endfunction
 // Use the photo interface, just as the PS does for a P command. Exercise all
 // four edges on a solid mask and sample the real 64x64 cat independently.
 function integer binary_at(input integer row,col,size,solid);
   if(row<0 || col<0 || row>=size || col>=size) binary_at=0;
   else if(solid) binary_at=1;
   else binary_at=cat[((2*row+1)*32/size)*64+(2*col+1)*32/size]<128;
 endfunction
 task binary_photos;
   integer fixture,total,id,j,size,xlap,pred,solid,row,col,response,edges;
   reg [31:0] vec[0:73];
   begin
     fixture=$fopen("xlap-photo.hex","r");
     if(!fixture || $fscanf(fixture,"%h",total)!=1 || total!=24)
       $fatal(1,"missing XLAP photo fixture");
     for(id=0;id<total;id=id+1)begin
       for(j=0;j<74;j=j+1)
         if($fscanf(fixture,"%h",vec[j])!=1)$fatal(1,"short photo vector %d",id);
       size=vec[0];xlap=vec[1];pred=vec[2];solid=vec[3];
       send('h40000000 | (pred<<8) | vec[4]);
       for(j=0;j<vec[4];j=j+1)begin
         send('h10000000 | vec[10+j][15:0]);
         send('h20000000 | (j<<16) | vec[10+j][31:16]);
       end
       for(row=0;row<size+2;row=row+1)
         for(col=0;col<size+2;col=col+1)
           send('h30000000 | ((row*66+col)<<8) | binary_at(row-1,col-1,size,solid));
       send('h50000000);
       wait(dut.done || dut.timeout);
       @(negedge clk);
       if(dut.bad || dut.timeout || dut.writes!==size*size || dut.x12!==size ||
          hits!==xlap*size*size || dut.cycles!==vec[5] || dut.retired!==vec[6] ||
          dut.stalls!==vec[7] || dut.fwds!==vec[8] || dut.misses!==vec[9] ||
          dut.branches!==size*(size+1))
         $fatal(1,"photo %d hits=%d cycles=%d writes=%d misses=%d",id,hits,dut.cycles,dut.writes,dut.misses);
       edges=0;
       for(row=0;row<size;row=row+1)for(col=0;col<size;col=col+1)begin
         response=4*binary_at(row,col,size,solid)
           -binary_at(row-1,col,size,solid)-binary_at(row+1,col,size,solid)
           -binary_at(row,col-1,size,solid)-binary_at(row,col+1,size,solid);
         sel='h90000000+row*size+col; #1;
         if(mon!==(response>0?255:0))$fatal(1,"photo %d pixel %d,%d value=%d",id,row,col,mon);
         if(mon==255)edges=edges+1;
       end
       $display("BINARY PASS N=%0d solid=%0d xlap=%0d predict=%0d pixels=%0d edges=%0d EX=%0d cycles=%0d retired=%0d stalls=%0d misses=%0d",
                size,solid,xlap,pred,dut.writes,edges,hits,dut.cycles,dut.retired,dut.stalls,dut.misses);
       @(negedge clk);sel=0;repeat(2)@(negedge clk);
     end
     $fclose(fixture);
   end
 endtask
 initial begin
  $readmemh("prog.hex",prog);
  repeat(5) @(negedge clk);reset=0;
  binary_cases;
  classroom;
  $readmemh("cat.hex",cat);
  binary_photos;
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
