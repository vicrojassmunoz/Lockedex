# Objetos de la 3.ª gen por su número en el juego (el que guarda el .sav o el registro del randomizer) →
# clave de objetos.json (nombre sin espacios ni símbolos, en minúsculas). Sale del enum de pokeemerald
# (RojoFuego y VerdeHoja usan los mismos números). Los huecos sin objeto («ITEM_034»…) van a null.
import json, os, re, sys

REPO = os.environ.get('POKEEMERALD', '/home/claude/sprites-pret/pokeemerald')
OBJETOS = os.path.join(os.path.dirname(__file__), '../web/static/lx/objetos.json')
SALIDA = os.path.join(os.path.dirname(__file__), '../web/static/lx/objetos-gen3.json')

texto = open(os.path.join(REPO, 'include/constants/items.h'), encoding='utf-8').read()
i = texto.find('ITEM_NONE')
bloque = texto[i:texto.find('};', i)]
nums, n = {}, 0
for m in re.finditer(r'(ITEM_\w+)\s*(?:=\s*(\w+))?\s*,', bloque):
    if m.group(2):
        n = int(m.group(2)) if m.group(2).isdigit() else nums.get(m.group(2), n)
    nums[m.group(1)] = n
    n += 1

conocidos = json.load(open(OBJETOS, encoding='utf-8'))
# nombres de pret que no coinciden con los de PokeAPI
ALIAS = {'stick': 'leek', 'xdefend': 'xdefense', 'xspecial': 'xspatk', 'itemfinder': 'dowsingmachine'}
tabla = [None] * (max(nums.values()) + 1)
sin = []
for nombre, i in nums.items():
    k = nombre[5:].lower().replace('_', '')
    if re.fullmatch(r'[0-9a-f]{3}', k) or k in ('none',):
        continue
    for c in (k, ALIAS.get(k)):
        if c and c in conocidos:
            tabla[i] = c
            break
    else:
        sin.append((i, k))
with open(SALIDA, 'w', encoding='utf-8') as f:
    json.dump(tabla, f, ensure_ascii=False, separators=(',', ':'))
print(sum(1 for x in tabla if x), 'objetos →', SALIDA)
print('Sin pareja en objetos.json:', sin, file=sys.stderr)
