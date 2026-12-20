"""Verify a single-photo XLAP handoff without connecting to a board."""
from pathlib import Path
import json
import sys
import xml.etree.ElementTree as ET
from zipfile import ZipFile


def check(folder):
    with ZipFile(folder / 'riscv_unified.xsa') as xsa:
        assert xsa.read('riscv_unified.bit') == (folder / 'riscv_unified.bit').read_bytes(), 'BIT/XSA mismatch'
        assert xsa.read('ps7_init.tcl').splitlines() == (folder / 'ps7_init.tcl').read_bytes().splitlines(), 'PS init mismatch'
        hw = ET.fromstring(xsa.read('design_1.hwh'))

    modules = {m.get('INSTANCE'): m for m in hw.iter('MODULE')}
    assert modules['conv_ip_0'].get('VLNV') == 'team.local:user:conv_ip:1.0'
    def ports(instance):
        return {p.get('NAME'): p for p in modules[instance].findall('PORTS/PORT')}

    cpu, ip = ports('photo_0'), ports('conv_ip_0')
    assert cpu['clk'].get('CLKFREQUENCY') == '50000000'
    assert set(ip) == {'center', 'neighbors', 'edge_out'}
    for signal, pin, width, direction in [
        ('conv_center', 'center', 1, 'I'),
        ('conv_neighbors', 'neighbors', 4, 'I'),
        ('conv_edge', 'edge_out', 1, 'O'),
    ]:
        a, b = cpu[signal], ip[pin]
        assert a.get('SIGNAME') and a.get('SIGNAME') == b.get('SIGNAME'), signal
        assert a.get('DIR') != b.get('DIR') and b.get('DIR') == direction, signal
        for p in (a, b):
            assert int(p.get('LEFT', 0)) == width - 1 and int(p.get('RIGHT', 0)) == 0, signal

    ltx = json.loads((folder / 'debug_nets.ltx').read_text(encoding='utf8'))
    cores = ltx['ltx_root']['ltx_data'][0]['debug_cores']
    ila = next(core for core in cores if core['name'] == 'u_ila_0')
    probes = {p['name']: p for p in ila['pins']}
    for i, (name, width) in enumerate([('dbg_xlap_ex', 1), ('dbg_conv_center', 1),
                                       ('dbg_conv_neighbors', 4), ('dbg_conv_edge', 1)], 12):
        probe = probes[f'probe{i}']
        assert probe['type'] == 'DATA_TRIGGER'
        assert abs(probe['leftIndex'] - probe['rightIndex']) + 1 == width
        assert probe['nets'][0]['name'].endswith('/' + name), probe['nets']

    lines = (folder / 'timing_summary.rpt').read_text(encoding='utf8').splitlines()
    summary = next(i for i, line in enumerate(lines) if 'WNS(ns)' in line)
    values = lines[summary + 2].split()
    wns, whs = float(values[0]), float(values[4])
    assert min(wns, whs) >= 0 and values[2] == values[6] == '0'
    print(f'PASS: BIT/XSA, PS init, conv_ip_0 wiring, ILA 12-15, 50 MHz, WNS {wns} ns WHS {whs} ns')


if __name__ == '__main__':
    check(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / 'board/photo')
