#!/usr/bin/env python3
"""Datos para crear huevos en partidas de la 4.ª gen → web/static/lx/huevos-gen4.json

Por número de la Pokédex nacional (el interno de la 4.ª gen): ciclos de eclosión, proporción de sexo,
movimientos que sabe a nivel 1 (como BoxPokemon_SetDefaultMoves: se aprenden en orden y, si ya hay
cuatro, el nuevo echa al más antiguo) y movimientos huevo. Y los PP de cada movimiento en la 4.ª gen.
Todo de pret/pokeplatinum: generated/{species,moves,gender_ratios}.txt, res/pokemon/*/data.json y
res/moves/*/data.json.

Uso: python3 herramientas/huevos_gen4.py <carpeta de pokeplatinum>
"""
import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
PT = Path(sys.argv[1])


def lineas(nombre):
    """Las constantes de generated/*.txt valen su número de línea (desde 0)."""
    return [x.strip() for x in (PT / 'generated' / nombre).read_text().splitlines() if x.strip()]


especies = lineas('species.txt')
movimientos = {m: i for i, m in enumerate(lineas('moves.txt'))}
sexos = dict((a.strip(), int(b)) for a, b in (x.split('=') for x in lineas('gender_ratios.txt')))

ciclos = [0] * 494
genero = [0] * 494
nivel1 = [[] for _ in range(494)]
huevo = [[] for _ in range(494)]
for n in range(1, 494):
    carpeta = especies[n].removeprefix('SPECIES_').lower()
    datos = json.loads((PT / 'res/pokemon' / carpeta / 'data.json').read_text(encoding='utf-8'))
    ciclos[n] = datos['hatch_cycles']
    genero[n] = sexos[datos['gender_ratio']]
    sabe = []
    for nivel, mov in datos['learnset']['by_level']:
        if nivel > 1:
            break
        m = movimientos[mov]
        if m not in sabe:
            sabe = (sabe + [m])[-4:]
    nivel1[n] = sabe
    huevo[n] = [movimientos[m] for m in datos['learnset'].get('egg_moves', [])]

pp = [0] * movimientos['MAX_MOVES']
for nombre, i in movimientos.items():
    ruta = PT / 'res/moves' / nombre.removeprefix('MOVE_').lower() / 'data.json'
    if i and nombre != 'MAX_MOVES':
        pp[i] = json.loads(ruta.read_text(encoding='utf-8'))['pp']

destino = RAIZ / 'web/static/lx/huevos-gen4.json'
destino.write_text(
    json.dumps({'ciclos': ciclos, 'genero': genero, 'nivel1': nivel1, 'huevo': huevo, 'pp': pp}, separators=(',', ':')),
    newline='\n',
)
print('especies', sum(1 for x in nivel1 if x), 'de 493 con movimientos a nivel 1 | movimientos', len(pp) - 1)
print('togepi', ciclos[175], genero[175], nivel1[175], huevo[175][:4], '| ->', destino.relative_to(RAIZ))
