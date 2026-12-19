ENTRY(_start)
SECTIONS {
 . = 0x10000;
 .text : { *(.text.start) *(.text*) *(.rodata*) }
 .data : { *(.data*) }
 .bss : { bstart = .; *(.bss*) *(COMMON) . = ALIGN(4); bend = .; }
 ASSERT(. < 0x28000, "OCM overflow")
}
