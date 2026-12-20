`timescale 1ns/1ps
module tb_conv;
    reg center;
    reg [3:0] neighbors;
    wire edge_out;
    conv_ip dut(.*);
    integer c, n, response;
    initial begin
        for (c=0; c<2; c=c+1)
            for (n=0; n<16; n=n+1) begin
                center=c;
                neighbors=n;
                #1;
                response=4*c;
                for (int i=0; i<4; i++) response=response-neighbors[i];
                if (edge_out !== (response>0))
                    $fatal(1,"center=%b neighbors=%b response=%0d edge=%b",
                           center,neighbors,response,edge_out);
            end
        $display("CONV PASS 32/32");
        $finish;
    end
endmodule
