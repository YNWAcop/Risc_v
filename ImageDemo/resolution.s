.equ N, 8             # 边长 4～16，修改后重新运行
.image N              # 原图采样，展开为 LUI / ADDI / SW
addi x1, x0, 0        # 输入地址，每行 2 字节
addi x2, x0, N
slli x2, x2, 1        # 结束地址 2 × N
addi x3, x0, 128      # 输出地址，每行 4 字节
addi x5, x0, 0        # 上一行
row:
lhu x4, 0(x1)         # 中心行
lhu x6, 2(x1)         # 下一行，末行中心为零
slli x7, x4, 1
srli x8, x4, 1
and x7, x7, x8        # 左右均为前景
and x7, x7, x5
and x7, x7, x6        # 四邻均为前景
xori x7, x7, -1
and x9, x4, x7        # 保留轮廓
sw x9, 0(x3)
addi x5, x4, 0
addi x3, x3, 4
addi x1, x1, 2
bne x1, x2, row
lui x12, 5
addi x12, x12, 512
addi x12, x12, N      # 结果标记 0x5200 + N
