#!/usr/bin/env python3
"""Cómo evoluciona cada especie en la 4.ª generación (res/pokemon/*/data.json de pret/pokeplatinum; Diamante y
Perla son iguales), para la ficha de cada Pokémon en Lockedex.

Uso: python3 evoluciones_gen4.py <pokeplatinum> <csv_pokeapi> <salida.json>
Salida: { especies: { "turtwig": [["LEVEL", 18, "grotle"]], ... } } con el método de pret sin «EVO_» y el
parámetro ya traducido a claves de Lockedex: objeto (clave de objetos.json), movimiento (clave de
movimientos.json), especie (alias) o número (nivel, belleza).
"""
import csv
import glob
import json
import os
import re
import sys

PLAT, POKEAPI, SALIDA = sys.argv[1:4]


def norm(s):
    return re.sub(r'[^a-z0-9]', '', (s or '').lower())


# alias de Lockedex (el Pokémon por defecto de PokeAPI: wormadam-plant, giratina-altered…) por nombre de especie
defecto = {}
with open(os.path.join(POKEAPI, 'pokemon.csv'), encoding='utf-8') as f:
    for r in csv.DictReader(f):
        if r['is_default'] == '1':
            defecto[r['species_id']] = r['identifier']
alias = {}
with open(os.path.join(POKEAPI, 'pokemon_species.csv'), encoding='utf-8') as f:
    for r in csv.DictReader(f):
        if int(r['id']) <= 493:
            alias[norm(r['identifier'])] = defecto.get(r['id'], r['identifier'])

objetos = json.load(open(os.path.join(os.path.dirname(__file__), '../web/static/lx/objetos.json'), encoding='utf-8'))
movimientos = json.load(open(os.path.join(os.path.dirname(__file__), '../web/static/lx/movimientos.json'), encoding='utf-8'))


def especie(c):
    k = alias.get(norm(c.replace('SPECIES_', '')))
    assert k, c
    return k


def parametro(p):
    if isinstance(p, int):
        return p
    if p.startswith('ITEM_'):
        k = norm(p[5:])
        assert k in objetos, p
        return k
    if p.startswith('MOVE_'):
        k = norm(p[5:])
        assert k in movimientos, p
        return k
    if p.startswith('SPECIES_'):
        return especie(p)
    raise ValueError(p)


out = {}
for ruta in sorted(glob.glob(os.path.join(PLAT, 'res/pokemon/*/data.json'))):
    carpeta = os.path.basename(os.path.dirname(ruta))
    de = alias.get(norm(carpeta))
    if not de:
        continue  # huevo, formas aparte…
    evos = json.load(open(ruta, encoding='utf-8')).get('evolutions') or []
    lista = []
    for e in evos:
        metodo = e[0].replace('EVO_', '')
        if metodo == 'NONE':
            continue
        if len(e) == 2:
            lista.append([metodo, None, especie(e[1])])
        else:
            lista.append([metodo, parametro(e[1]), especie(e[2])])
    if lista:
        out[de] = lista

json.dump({'especies': out}, open(SALIDA, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
metodos = sorted({m for v in out.values() for m, _, _ in v})
print(len(out), 'especies que evolucionan;', 'métodos:', metodos)
