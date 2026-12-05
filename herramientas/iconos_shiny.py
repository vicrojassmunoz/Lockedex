"""Dónde está cada icono pequeño en la hoja variocolor.

La app pinta los iconos con web/src/routes/assets/[resource].css/_pokemon.css sobre pokemon-v6.png. La hoja
variocolor (img/pokemon-shiny.png) trae los mismos dibujos, pero colocados en otros sitios, así que aquí se busca
cada icono por su silueta (mismo ancho, alto y píxeles opacos). Solo vale si hay una única pareja posible: con
formas de silueta idéntica (Shellos Este y Oeste, las estaciones de Deerling, hembras como Hippopotas…) no se sabe
cuál es cuál. Los demás se quedan sin variocolor y la app enseña el icono normal.

Uso (desde la raíz del repo, necesita Pillow): python herramientas/iconos_shiny.py
Escribe web/static/lx/iconos-shiny.json: { alias: [x, y] }
"""
import json
import os
import re

from PIL import Image

RAIZ = os.path.join(os.path.dirname(__file__), '..', 'web')
ASSETS = os.path.join(RAIZ, 'src', 'routes', 'assets')


def silueta(nombre):
    hoja = Image.open(os.path.join(ASSETS, 'img', nombre)).convert('RGBA')
    return hoja.split()[3].point(lambda v: 1 if v > 127 else 0)


def iconos_normales():
    with open(os.path.join(ASSETS, '[resource].css', '_pokemon.css'), encoding='utf-8') as f:
        css = f.read()
    salida = {}
    for selector, cuerpo in re.findall(r'([^{}]*)\{([^}]*)\}', css):
        nombre = re.fullmatch(r'\s*(?:/\*.*?\*/\s*)*\.pkm\.pkm-([a-z0-9-]+)\s*', selector, re.S)
        ancho = re.search(r'width:\s*(\d+)px', cuerpo)
        alto = re.search(r'height:\s*(\d+)px', cuerpo)
        pos = re.search(r'background-position:\s*(-?\d+)(?:px)?\s+(-?\d+)', cuerpo)
        if nombre and ancho and alto and pos:
            salida[nombre[1]] = (int(ancho[1]), int(alto[1]), -int(pos[1]), -int(pos[2]))
    return salida


def main():
    normal = silueta('pokemon-v6.png')
    shiny = silueta('pokemon-shiny.png')
    total_ancho, total_alto = shiny.size
    filas = [shiny.crop((0, y, total_ancho, y + 1)).tobytes() for y in range(total_alto)]
    iconos = iconos_normales()
    tabla = {}
    siluetas = {}  # silueta del normal -> cuántos dibujos distintos la comparten
    colores = Image.open(os.path.join(ASSETS, 'img', 'pokemon-v6.png')).convert('RGBA')
    for ancho, alto, x, y in iconos.values():
        clave = (ancho, alto, normal.crop((x, y, x + ancho, y + alto)).tobytes())
        siluetas.setdefault(clave, set()).add(colores.crop((x, y, x + ancho, y + alto)).tobytes())
    for alias, (ancho, alto, x, y) in iconos.items():
        recorte = normal.crop((x, y, x + ancho, y + alto))
        dibujo = [recorte.crop((0, j, ancho, j + 1)).tobytes() for j in range(alto)]
        guia = max(range(alto), key=lambda j: sum(dibujo[j]))  # la fila más llena, para buscar deprisa
        hallados = []
        for arriba in range(total_alto - alto + 1):
            fila = filas[arriba + guia]
            i = fila.find(dibujo[guia])
            while i >= 0:
                if all(filas[arriba + j][i:i + ancho] == dibujo[j] for j in range(alto)):
                    hallados.append((i, arriba))
                i = fila.find(dibujo[guia], i + 1)
        if len(hallados) == 1 and len(siluetas[(ancho, alto, recorte.tobytes())]) == 1:
            tabla[alias] = list(hallados[0])
    destino = os.path.join(RAIZ, 'static', 'lx', 'iconos-shiny.json')
    with open(destino, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(tabla, f, separators=(',', ':'), sort_keys=True)
    print(f'{len(tabla)} de {len(iconos)} iconos con variocolor -> {os.path.normpath(destino)}')


if __name__ == '__main__':
    main()
