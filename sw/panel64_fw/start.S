.syntax unified
.arm
.section .text.start,"ax"
.global _start
_start:
 cpsid if
 ldr sp, =0x0002fff0
 ldr r0, =bstart
 ldr r1, =bend
 mov r2, #0
1: cmp r0,r1
 strlo r2,[r0],#4
 blo 1b
 bl test_main
 b .
