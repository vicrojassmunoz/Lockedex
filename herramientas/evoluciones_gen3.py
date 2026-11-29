#!/usr/bin/env python3
"""Cómo evoluciona cada especie en la 3.ª generación (la tabla gEvolutionTable de pret, igual en las cinco
ediciones), para la ficha de cada Pokémon en Lockedex.

Uso: python3 evoluciones_gen3.py <pokeemerald> <gen3.json> <salida.json>
Salida: { especies: { "bulbasaur": [[método, parámetro, "ivysaur"]], ... }, objetos: { número: clave } } con los métodos del juego (1 amistad,
2 amistad de día, 3 de noche, 4 nivel, 5 intercambio, 6 intercambio con objeto, 7 objeto, 8–10 nivel según
Ataque y Defensa, 11–12 Wurmple, 13–14 Nincada, 15 belleza) y el número del objeto cuando lo hay.
"""
import json
import os
import re
import sys

REPO, GEN3, SALIDA = sys.argv[1:4]


def defines(ruta, prefijo):
    out = {}
    with open(ruta, encoding='utf-8') as f:
        for linea in f:
            m = re.match(r'#define (' + prefijo + r'[A-Z0-9_]+)\s+(\d+)\b', linea)
            if m:
                out[m.group(1)] = int(m.group(2))
    return out


especies = defines(os.path.join(REPO, 'include/constants/species.h'), 'SPECIES_')


def enum_objetos(ruta):
    # en pokeemerald los objetos son un enum (ITEM_NONE = 0, ITEM_MASTER_BALL, …)
    texto = open(ruta, encoding='utf-8').read()
    i = texto.find('ITEM_NONE')
    bloque = texto[i:texto.find('};', i)]
    out, n = {}, 0
    for m in re.finditer(r'(ITEM_\w+)\s*(?:=\s*(\w+))?\s*,', bloque):
        if m.group(2):
            n = int(m.group(2)) if m.group(2).isdigit() else out.get(m.group(2), n)
        out[m.group(1)] = n
        n += 1
    return out


objetos = defines(os.path.join(REPO, 'include/constants/items.h'), 'ITEM_') or enum_objetos(os.path.join(REPO, 'include/constants/items.h'))
metodos = defines(os.path.join(REPO, 'include/constants/pokemon.h'), 'EVO_')
alias = [e.get('p') if e else None for e in json.load(open(GEN3, encoding='utf-8'))['especies']]

texto = open(os.path.join(REPO, 'src/data/pokemon/evolution.h'), encoding='utf-8').read()
out = {}
# los objetos que salen (piedras y objetos de intercambio), por su número de la 3.ª gen → clave de objetos.json
nombres = {}
for m in re.finditer(r'\[(SPECIES_\w+)\]\s*=\s*\{((?:\s*\{[^{}]*\}\s*,?)+)\s*\}', texto):
    de = especies.get(m.group(1))
    if de is None or de >= len(alias) or not alias[de]:
        continue
    for metodo, param, destino in re.findall(r'\{\s*(EVO_\w+)\s*,\s*(\w+)\s*,\s*(SPECIES_\w+)\s*\}', m.group(2)):
        n = metodos.get(metodo)
        p = int(param) if param.isdigit() else objetos.get(param, 0)
        if param.startswith('ITEM_'):
            nombres[str(p)] = param[5:].lower().replace('_', '')
        a = especies.get(destino)
        if n is None or a is None or a >= len(alias) or not alias[a]:
            print('Sin resolver:', m.group(1), metodo, param, destino, file=sys.stderr)
            continue
        out.setdefault(alias[de], []).append([n, p, alias[a]])

with open(SALIDA, 'w', encoding='utf-8') as f:
    json.dump({'especies': out, 'objetos': nombres}, f, ensure_ascii=False, separators=(',', ':'))
print(len(out), 'especies con evolución →', SALIDA)
