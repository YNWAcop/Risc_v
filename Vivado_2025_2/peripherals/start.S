.syntax unified
.arm
.section .text.start,"ax"
.global _start
_start:
 cpsid if
 ldr sp, =0x0002fff0
 bl test_main
 b .
