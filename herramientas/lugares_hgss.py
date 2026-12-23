#!/usr/bin/env python3
"""Lugares de HeartGold y SoulSilver para el lector de partidas: se añaden a gen4.json (pasar después de
generar_gen4.py, que no los escribe).

Uso: python3 lugares_hgss.py <pokeheartgold> <web/static/lx>
Fuentes (pret/pokeheartgold): nombres de lugares de files/msgdata/msg/msg_0279.json (0–234: los de Sinnoh y
desde el 126 los de Johto y Kanto) y msg_0281.json (los especiales, desde 2000), y la zona de cada mapa de
src/data/map_headers.h con los números de include/constants/maps.h.
Añade a gen4.json: lugaresHG, lugaresEspecialesHG y mapasHG (número de mapa → número de lugar).
"""
import json
import os
import re
import sys

HG, SALIDA = sys.argv[1:3]


def leer(*ruta):
    with open(os.path.join(HG, *ruta), encoding='utf-8') as f:
        return f.read()


def mensajes(archivo):
    textos = []
    for m in json.loads(leer('files/msgdata/msg', archivo))['messages']:
        t = m.get('en_US') or ''
        textos.append(''.join(t if isinstance(t, list) else [t]).replace('’', "'"))
    return textos


secciones = {n: int(v) for n, v in re.findall(r'#define (MAPSEC_\w+)\s+(\d+)', leer('include/constants/map_sections.h'))}
mapas = {n: int(v) for n, v in re.findall(r'#define (MAP_\w+)\s+(\d+)', leer('include/constants/maps.h'))}
por_mapa = dict(re.findall(r'\[(MAP_\w+)\]\s*=\s*\{.*?\.mapsec\s*=\s*(MAPSEC_\w+)', leer('src/data/map_headers.h'), re.S))
tabla = [0] * (max(mapas[m] for m in por_mapa) + 1)
for mapa, seccion in por_mapa.items():
    tabla[mapas[mapa]] = secciones[seccion]

lugares = mensajes('msg_0279.json')
assert len(por_mapa) == 540 and lugares[126] == 'New Bark Town', (len(por_mapa), lugares[126])
assert lugares[tabla[mapas['MAP_NEW_BARK']]] == 'New Bark Town'

ruta = os.path.join(SALIDA, 'gen4.json')
with open(ruta, encoding='utf-8') as f:
    datos = json.load(f)
datos.update({'lugaresHG': lugares, 'lugaresEspecialesHG': mensajes('msg_0281.json'), 'mapasHG': tabla})
with open(ruta, 'w', encoding='utf-8') as f:
    json.dump(datos, f, ensure_ascii=False, separators=(',', ':'))
print('gen4.json:', os.path.getsize(ruta) // 1024, 'KB;', len(lugares), 'lugares;', len(tabla), 'mapas')
