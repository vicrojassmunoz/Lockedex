#!/usr/bin/env python3
"""Datos del Randomizer de Platino que salen de pret/pokeplatinum y no hace falta buscar en la ROM.

Uso: python3 generar_random_pt.py <pokeplatinum> <carpeta_salida>
Salida: random-pt.json con
  · zonas: el nombre de la zona (la Torre Perdida cuenta como la Ruta 209, como en el juego) de cada tabla de fielddata/encountdata/pl_enc_data.narc (en el orden de
    res/field/encounters.order; cada «encounters_<mapa>» es la carpeta res/field/maps/<mapa>, y su
    header.json dice el lugar). Las tablas «unknown» no son de ningún mapa: sin zona.
  · comparaInicial: { número de guion de scr_seq.narc: [veces que se compara con Turtwig, Chimchar y Piplup] },
    de los «GoToIfEq/CallIfEq VAR, SPECIES_…» de res/field/maps/*/scripts.s (el número es la línea de
    res/field/scripts.order). El Parque Amistad se queda fuera: allí se mira la especie de tu equipo y la de tu
    acompañante, no tu inicial.
  · suelo: número del guion de las Poké Balls del suelo (scripts_visible_items).
  · ocultos: cuántas entradas tiene la tabla de objetos ocultos (include/data/field/hidden_items.h).
  · tiendas: cuántas listas especiales hay (include/data/mart_items.h, PokeMartSpecialties).
  · estaticos: los regalos, huevos y Pokémon fijos de los guiones (GivePokemon, GiveEgg, StartWildBattle,
    StartLegendaryBattle, StartGiratinaOriginBattle y StartFatefulEncounter con la especie escrita): guion, orden,
    especie, nivel, tipo, zona y banco de textos de su mapa (para los diálogos que la nombran).
También comprueba los guiones comunes de dar objetos, el guion del inicial, las clases de entrenador que aleatorizarDS.js y constantes.js dan por buenas.
"""
import glob
import json
import os
import re
import sys

PLAT, SALIDA = sys.argv[1:3]
INICIALES = ['SPECIES_TURTWIG', 'SPECIES_CHIMCHAR', 'SPECIES_PIPLUP']


def lineas(ruta):
    with open(os.path.join(PLAT, ruta), encoding='utf-8') as f:
        return f.read().splitlines()


def cargar(ruta):
    with open(os.path.join(PLAT, ruta), encoding='utf-8') as f:
        return json.load(f)


# Zona de cada tabla de salvajes
lugares = {m['id']: m['en_US'].replace('’', "'") for m in cargar('res/text/location_names.json')['messages']}
orden = [x for x in lineas('res/field/encounters.order') if x]
assert len(orden) == 183, len(orden)
zonas = []
for nombre in orden:
    mapa = nombre.removeprefix('encounters_')
    ruta = f'res/field/maps/{mapa}/header.json'
    if mapa == 'unknown':
        zonas.append('')
        continue
    assert os.path.exists(os.path.join(PLAT, ruta)), ruta
    zonas.append(lugares[cargar(ruta)['locationName']])
assert zonas[orden.index('encounters_route_201')] == 'Route 201'
assert zonas[orden.index('encounters_old_chateau')] == 'Old Chateau'
assert all(zonas[i] == 'Route 209' for i, n in enumerate(orden) if n.startswith('encounters_route_209'))

# Dónde miran los guiones tu inicial
guiones = [x for x in lineas('res/field/scripts.order') if x]
assert len(guiones) == 1124, len(guiones)
assert guiones.index('scripts_amity_square') == 274
compara = {}
patron = re.compile(r'^\s*(GoToIfEq|CallIfEq)\s+(VAR_\w+),\s*(SPECIES_(TURTWIG|CHIMCHAR|PIPLUP))\b')
for ruta in sorted(glob.glob(os.path.join(PLAT, 'res/field/maps/*/scripts.s'))):
    mapa = os.path.basename(os.path.dirname(ruta))
    if mapa == 'amity_square':
        continue
    cuenta = [0, 0, 0]
    with open(ruta, encoding='utf-8') as f:
        texto = f.read().splitlines()
    for i, linea in enumerate(texto):
        m = patron.match(linea)
        if not m:
            continue
        # la variable viene de mirar tu inicial (en el laboratorio de Arena, el primero de tu equipo)
        antes = '\n'.join(texto[max(0, i - 60):i])
        origen = 'GetPlayerStarterSpecies ' + m.group(2) in antes or (mapa == 'sandgem_town_pokemon_research_lab' and 'GetPartyMonSpecies' in antes)
        assert origen, (mapa, i + 1, linea)
        cuenta[INICIALES.index(m.group(3))] += 1
    if any(cuenta):
        compara[guiones.index('scripts_' + mapa)] = cuenta
assert len(compara) == 16, len(compara)

# Objetos: el guion de los del suelo, la tabla de los ocultos y las tiendas
suelo = guiones.index('scripts_visible_items')
texto = chr(10).join(lineas('include/data/field/hidden_items.h'))
ocultos = len(re.findall(r'^\s*HIDDEN_ITEM_ENTRY\(ITEM_', texto, re.M))
assert ocultos > 200 and re.search(r'gHiddenItems\[\] = \{\s*HIDDEN_ITEM_ENTRY\(ITEM_MAX_ELIXIR,\s*1, 2,', texto), ocultos
texto = chr(10).join(lineas('include/data/mart_items.h'))
bloque = re.search(r'\*PokeMartSpecialties\[\] = \{(.*?)\};', texto, re.S).group(1)
tiendas = bloque.count('[MART_SPECIALTIES_ID_')
assert tiendas == 20, tiendas
comunes = [x.split()[1] for x in lineas('res/field/scripts/common.s') if x.strip().startswith('ScriptEntry ')]
assert comunes.index('CommonScript_AddItemQuantity') == 0x7FC - 2000 and comunes.index('CommonScript_AddItemQuantityNoLineFeed') == 0x7E0 - 2000
assert any('GivePokemon VAR_0x8000, 5, ITEM_NONE, VAR_RESULT' in x for x in lineas('res/field/maps/route_201/scripts.s'))

# Regalos y Pokémon fijos. El número de cada orden es su puesto en include/data/scripts/scrcmd.h
# (por la función, la segunda columna: una de las órdenes tiene mal escrito el nombre de la primera)
ordenes = [m.group(1) for m in (re.match(r'ScriptCommand\(\w+,\s+ScrCmd_(\w+)\)', x) for x in lineas('include/data/scripts/scrcmd.h')) if m]
FIJOS = {'GivePokemon': 'regalo', 'GiveEgg': 'huevo', 'StartWildBattle': 'fijo', 'StartLegendaryBattle': 'fijo',
         'StartGiratinaOriginBattle': 'fijo', 'StartFatefulEncounter': 'fijo'}
numero = {n: ordenes.index(n) for n in FIJOS}
assert numero['GivePokemon'] == 0x96 and numero['GiveEgg'] == 0x97 and numero['StartWildBattle'] == 0x124 and numero['StartLegendaryBattle'] == 0x2BD, numero
assert numero['StartFatefulEncounter'] == 0x318 and numero['StartGiratinaOriginBattle'] == 0x319, numero
especies = lineas('generated/species.txt')
bancos = lineas('generated/text_banks.txt')
assert bancos.index('TEXT_BANK_SPECIES_NAME') == 412 and bancos.index('TEXT_BANK_NPC_TRAINER_NAMES') == 618
estaticos = []
orden_fijo = re.compile(r'^\s*(' + '|'.join(FIJOS) + r')\s+(SPECIES_\w+),\s*(\w+)')
for ruta in sorted(glob.glob(os.path.join(PLAT, 'res/field/maps/*/scripts.s'))):
    mapa = os.path.basename(os.path.dirname(ruta))
    with open(ruta, encoding='utf-8') as f:
        for linea in f.read().splitlines():
            m = orden_fijo.match(linea)
            if not m:
                continue
            nombre, especie, segundo = m.groups()
            cabecera = cargar(f'res/field/maps/{mapa}/header.json')
            estaticos.append({'guion': guiones.index('scripts_' + mapa), 'op': numero[nombre], 'especie': especies.index(especie),
                              'nivel': 1 if nombre == 'GiveEgg' else int(segundo), 'tipo': FIJOS[nombre],
                              'zona': lugares[cabecera['locationName']], 'texto': bancos.index(cabecera['textBank'])})
estaticos.sort(key=lambda x: (x['guion'], x['op'], x['especie']))
assert len(estaticos) == 21, len(estaticos)

# Clases de entrenador (el número es la línea, desde 0)
clases = [x for x in lineas('generated/trainer_classes.txt') if x]
for nombre, n in {'LEADER_ROARK': 62, 'RIVAL': 63, 'LEADER_BYRON': 64, 'ELITE_FOUR_AARON': 65, 'ELITE_FOUR_BERTHA': 66,
                  'ELITE_FOUR_FLINT': 67, 'ELITE_FOUR_LUCIAN': 68, 'CHAMPION_CYNTHIA': 69, 'COMMANDER_MARS': 72,
                  'LEADER_GARDENIA': 74, 'LEADER_WAKE': 75, 'LEADER_MAYLENE': 76, 'LEADER_FANTINA': 77,
                  'LEADER_CANDICE': 78, 'LEADER_VOLKNER': 79, 'GALACTIC_BOSS': 86, 'COMMANDER_JUPITER': 87,
                  'COMMANDER_SATURN': 88, 'TRAINER_CHERYL': 90, 'TRAINER_RILEY': 91, 'TRAINER_MARLEY': 92,
                  'TRAINER_BUCK': 93, 'TRAINER_MIRA': 94, 'DP_PLAYER_MALE': 95, 'DP_PLAYER_FEMALE': 96}.items():
    assert clases[n] == 'TRAINER_CLASS_' + nombre, (n, clases[n], nombre)

ruta = os.path.join(SALIDA, 'random-pt.json')
with open(ruta, 'w', encoding='utf-8', newline='\n') as f:
    json.dump({'zonas': zonas, 'comparaInicial': {str(k): v for k, v in sorted(compara.items())}, 'suelo': suelo, 'ocultos': ocultos, 'tiendas': tiendas, 'estaticos': estaticos}, f, ensure_ascii=False, separators=(',', ':'))
print('random-pt.json:', os.path.getsize(ruta), 'bytes;', sum(1 for z in zonas if z), 'tablas con zona;', len(compara), 'guiones')
