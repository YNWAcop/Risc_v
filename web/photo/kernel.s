.equ N, 32
.equ LIMIT, 48
# 第一条机器指令设定边长。每行含左右边界，步长固定为 66。
addi x12, x0, N
addi x2, x0, LIMIT
addi x3, x0, 67
lui x4, 2
mv x5, x12
row:
mv x6, x12
mv x7, x3
pixel:
# 3×3 Laplacian: [-1 -1 -1 / -1 8 -1 / -1 -1 -1]
lbu x8, 0(x7)
lbu x9, -67(x7)
lbu x10, -66(x7)
slli x8, x8, 3
sub x8, x8, x9
sub x8, x8, x10
lbu x9, -65(x7)
lbu x10, -1(x7)
sub x8, x8, x9
sub x8, x8, x10
lbu x9, 1(x7)
lbu x10, 65(x7)
sub x8, x8, x9
sub x8, x8, x10
lbu x9, 66(x7)
lbu x10, 67(x7)
sub x8, x8, x9
sub x8, x8, x10
# abs(response) > LIMIT 时输出 255，否则 0
srai x9, x8, 31
xor x8, x8, x9
sub x8, x8, x9
sltu x8, x2, x8
sub x8, x0, x8
sb x8, 0(x4)
addi x4, x4, 1
addi x7, x7, 1
addi x6, x6, -1
bne x6, x0, pixel
addi x3, x3, 66
addi x5, x5, -1
bne x5, x0, row
