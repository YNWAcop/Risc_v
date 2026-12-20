`timescale 1ns/1ps
// Combinational four-neighbour binary Laplacian. Bit 0..3 = up/down/left/right.
module conv_ip(
    input  wire center,
    input  wire [3:0] neighbors,
    output wire edge_out
);
    assign edge_out = center && !(&neighbors);
endmodule
