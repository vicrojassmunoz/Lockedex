#!/usr/bin/env python3
"""Tablas para leer partidas de la 4.ª generación (NDS: Diamante, Perla, Platino, HeartGold, SoulSilver).

Uso: python3 generar_gen4.py <csv_pokeapi> <pokeplatinum> <carpeta_salida> <pokediamond>
Fuentes: PokeAPI (especies, crecimiento, habilidades, objetos por número del juego), pret/pokeplatinum
(tabla de caracteres de tools/msgenc/charmap.txt y nombres de lugares de res/text/*location_names.json) y
pret/pokediamond (zona de cada mapa de Diamante/Perla, de arm9/src/map_header.c e include/constants/map_sections.h).
Salidas: gen4.json y objetos-gen4.json (número de objeto de la 4.ª gen → clave de objetos.json).
"""
import csv
import glob
import json
import os
import re
import sys

POKEAPI, PLAT, SALIDA, DIAMANTE = sys.argv[1:5]


def leer(nombre):
    with open(os.path.join(POKEAPI, nombre + '.csv'), encoding='utf-8') as f:
        return list(csv.DictReader(f))


def norm(s):
    return re.sub(r'[^a-z0-9]', '', (s or '').lower())


# Especies: en la 4.ª gen el número interno es el de la Pokédex nacional (1–493)
pokemon_defecto = {r['species_id']: r['identifier'] for r in leer('pokemon') if r['is_default'] == '1'}
especies = [None] * 494
for r in leer('pokemon_species'):
    n = int(r['id'])
    if n <= 493:
        especies[n] = {'n': n, 'p': pokemon_defecto.get(r['id'], r['identifier']), 'c': int(r['growth_rate_id'])}

# Experiencia por nivel para cada ritmo de crecimiento (los mismos seis de la 3.ª gen)
experiencia = {}
for r in leer('experience'):
    experiencia.setdefault(r['growth_rate_id'], [0] * 101)[int(r['level'])] = int(r['experience'])

# Habilidades: la 4.ª gen guarda el número de la habilidad (1–123) en el propio Pokémon
habilidades = [''] * 124
for r in leer('abilities'):
    i = int(r['id'])
    if i < len(habilidades) and int(r['generation_id']) <= 4:
        habilidades[i] = norm(r['identifier'])

# Estadísticas base y habilidades de la 4.ª gen (de pret: PokeAPI trae las de ahora, como Gengar con
# Cuerpo Maldito), para evolucionar desde el .sav: b = [PS, Ataque, Defensa, Velocidad, At. Esp., Def. Esp.]
# (el orden del juego) y h = [habilidad 1, habilidad 2] por número (0 = ninguna)
num_habilidad = {h: i for i, h in enumerate(habilidades) if h}
for ruta in glob.glob(os.path.join(PLAT, 'res/pokemon/*/data.json')):
    datos = json.load(open(ruta, encoding='utf-8'))
    carpeta = norm(os.path.basename(os.path.dirname(ruta)))
    n = next((e['n'] for e in especies if e and norm(e['p'].split('-')[0] if e['p'] not in ('ho-oh', 'porygon-z', 'mr-mime', 'mime-jr', 'nidoran-f', 'nidoran-m') else e['p']) == carpeta), None)
    if not n or 'base_stats' not in datos:
        continue
    bs = datos['base_stats']
    especies[n]['b'] = [bs['hp'], bs['attack'], bs['defense'], bs['speed'], bs['special_attack'], bs['special_defense']]
    especies[n]['h'] = [num_habilidad.get(norm(a.replace('ABILITY_', '')), 0) for a in datos.get('abilities', [])][:2]
faltan = [e['p'] for e in especies if e and 'b' not in e]
assert not faltan, faltan[:20]

naturalezas = [''] * 25
for r in leer('natures'):
    naturalezas[int(r['game_index'])] = r['identifier']

# Caracteres: códigos de 16 bits (los de un solo carácter; los comandos {…} se saltan)
caracteres = {}
with open(os.path.join(PLAT, 'tools/msgenc/charmap.txt'), encoding='utf-8') as f:
    for linea in f:
        m = re.match(r'^([0-9A-F]{4})=(.*)$', linea.rstrip('\n'))
        if not m or m.group(2).startswith('{') or m.group(2).startswith('\\'):
            continue
        if len(m.group(2)) == 1:
            caracteres.setdefault(int(m.group(1), 16), m.group(2))

# Lugares de captura: 0–125 los de Sinnoh (Platino amplía la lista de Diamante y Perla), 2000–2012 los especiales
def mensajes(archivo):
    return [m['en_US'].replace('’', "'") for m in json.load(open(os.path.join(PLAT, 'res/text', archivo), encoding='utf-8'))['messages']]


lugares = mensajes('location_names.json')
especiales = mensajes('special_met_location_names.json')

# Dónde estás en Diamante/Perla: el .sav guarda el número de mapa; cada mapa tiene su zona (MAPSEC), que es
# el mismo número que el lugar de captura. Las zonas de 0 a 111 coinciden con la lista de Platino.
secciones = {}
for linea in open(os.path.join(DIAMANTE, 'include/constants/map_sections.h'), encoding='utf-8'):
    m = re.match(r'#define MAPSEC_(\w+)\s+(\d+)', linea)
    if m:
        secciones[m.group(1)] = int(m.group(2))
for nombre, n in secciones.items():
    assert norm(lugares[n].replace('é', 'e')) == norm(nombre.replace('_', '')), (nombre, lugares[n])
mapas_dp = []
for linea in open(os.path.join(DIAMANTE, 'arm9/src/map_header.c'), encoding='utf-8'):
    m = re.search(r'MAPSEC_(\w+)\s*,.*\},\s*//\s*MAP_\w+', linea)
    if m:
        mapas_dp.append(secciones[m.group(1)])
assert len(mapas_dp) == 559, len(mapas_dp)

# Lo mismo en Platino: el número de mapa es la línea de generated/map_headers.txt y su zona, el
# «locationName» de res/field/maps/<mapa>/header.json (los mapas sin carpeta quedan en la zona 0)
ids_lugar = [m['id'] for m in json.load(open(os.path.join(PLAT, 'res/text/location_names.json'), encoding='utf-8'))['messages']]
mapas_pt = []
for linea in open(os.path.join(PLAT, 'generated/map_headers.txt'), encoding='utf-8'):
    constante = linea.split()[0] if linea.strip() else ''
    if constante == 'MAP_HEADER_COUNT' or not constante:
        break
    ruta = os.path.join(PLAT, 'res/field/maps', constante.removeprefix('MAP_HEADER_').lower(), 'header.json')
    nombre = json.load(open(ruta, encoding='utf-8'))['locationName'] if os.path.exists(ruta) else None
    mapas_pt.append(ids_lugar.index(nombre) if nombre else 0)

# Objetos por su número en la 4.ª gen
conocidos = json.load(open(os.path.join(os.path.dirname(__file__), '../web/static/lx/objetos.json'), encoding='utf-8'))
ident = {r['id']: norm(r['identifier']) for r in leer('items')}
ALIAS = {'xdefense': 'xdefense', 'xspatk': 'xspatk', 'dowsingmachine': 'dowsingmachine'}
objetos = {}
sin = []
for r in leer('item_game_indices'):
    if r['generation_id'] != '4':
        continue
    k = ident.get(r['item_id'])
    k = ALIAS.get(k, k)
    if k in conocidos:
        objetos[int(r['game_index'])] = k
    else:
        sin.append((r['game_index'], k))
tabla = [None] * (max(objetos) + 1)
for i, k in objetos.items():
    tabla[i] = k

json.dump(
    {
        'especies': especies,
        'experiencia': experiencia,
        'naturalezas': naturalezas,
        'habilidades': habilidades,
        'caracteres': {str(k): v for k, v in sorted(caracteres.items())},
        'lugares': lugares,
        'lugaresEspeciales': especiales,
        'mapasDP': mapas_dp,
        'mapasPt': mapas_pt
    },
    open(os.path.join(SALIDA, 'gen4.json'), 'w', encoding='utf-8'),
    ensure_ascii=False,
    separators=(',', ':')
)
json.dump(tabla, open(os.path.join(SALIDA, 'objetos-gen4.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('gen4.json:', os.path.getsize(os.path.join(SALIDA, 'gen4.json')) // 1024, 'KB;', len(objetos), 'objetos')
print('Objetos sin pareja en objetos.json:', sin[:40], file=sys.stderr)
