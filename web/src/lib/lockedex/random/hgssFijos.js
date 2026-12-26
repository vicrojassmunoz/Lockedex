// HeartGold y SoulSilver: lo que dan o esperan quietos, los objetos, las tiendas, las MT y los fósiles. Los guiones y
// sus números salen de pret/pokeheartgold (files/fielddata/script/scr_seq, asm/macros/script.inc); las tablas del
// código, de src/scrcmd_mart.c, scrcmd_fossils.c, data/fieldmap/hidden_items.h e item.c. Todo se busca por su forma:
// lo que no sale exacto queda en null y no se toca.

const u16 = (b, o) => b[o] | (b[o + 1] << 8)
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0

// [guion, especie, nivel, tipo, lugar, banco de textos del mapa, órdenes que la nombran («orden:veces»)]
const FIJOS = [
  [11, 150, 70, 'fijo', 'Cerulean Cave', null, 'P:1 W:1'],
  [14, 144, 50, 'fijo', 'Seafoam Islands', null, 'P:1 W:1'],
  [21, 250, 45, 'fijo', 'Bell Tower', 58, 'VA:1'],
  [24, 245, 40, 'fijo', 'Burned Tower', 61, 'P:4 W:1'],
  [58, 131, 20, 'fijo', 'Union Cave', 89, 'P:1 W:1'],
  [90, 101, 23, 'fijo', 'Team Rocket HQ', 113, 'W:3'],
  [98, 236, 10, 'regalo', 'Mt. Mortar', 121, 'G:1'],
  [104, 249, 70, 'fijo', 'Whirl Islands', 125, 'VA:1'],
  [106, 146, 50, 'fijo', 'Mt. Silver Cave', null, 'P:1 W:1'],
  [112, 147, 15, 'regalo', "Dragon's Den", 130, 'G:1'],
  [133, 383, 50, 'fijo', 'Embedded Tower', 148, 'P:1 W:1'],
  [134, 382, 50, 'fijo', 'Embedded Tower', 149, 'P:1 W:1'],
  [135, 384, 50, 'fijo', 'Embedded Tower', 150, 'P:3 W:1'],
  [191, 145, 50, 'fijo', 'Route 10', 341, 'P:1 W:1'],
  [197, 143, 50, 'fijo', 'Route 11', 346, 'P:1 W:1'],
  [199, 143, 50, 'fijo', 'Route 12', 348, 'P:1 W:1'],
  [216, 245, 40, 'fijo', 'Route 25', 363, 'P:2 W:1'],
  [243, 185, 20, 'fijo', 'Route 36', 390, 'W:2'],
  [740, 1, 5, 'regalo', 'Pallet Town', 451, 'D:1 P:1 V4:1 C4:2'],
  [740, 7, 5, 'regalo', 'Pallet Town', 451, 'D:1 P:1 V4:1 C4:2'],
  [740, 4, 5, 'regalo', 'Pallet Town', 451, 'D:1 P:1 V4:1'],
  [750, 381, 40, 'fijo', 'Pewter City', 460, 'VA:1'],
  [750, 380, 40, 'fijo', 'Pewter City', 460, 'VA:1'],
  [804, 122, 15, 'regalo', 'Celadon City', 509, 'S2:1 C2:2'],
  [804, 133, 15, 'regalo', 'Celadon City', 509, 'S2:1 C2:2'],
  [804, 137, 15, 'regalo', 'Celadon City', 509, 'S2:1'],
  [837, 252, 5, 'regalo', 'Saffron City', 537, 'V4:1'],
  [837, 255, 5, 'regalo', 'Saffron City', 537, 'V4:1'],
  [837, 258, 5, 'regalo', 'Saffron City', 537, 'V4:1'],
  [860, 179, 1, 'huevo', 'Violet City', 559, 'E:1 B:1'],
  [860, 194, 1, 'huevo', 'Violet City', 559, 'E:1 B:1'],
  [860, 218, 1, 'huevo', 'Violet City', 559, 'E:1 B:1'],
  [878, 72, 15, 'regalo', 'Cianwood City', 575, 'G:1'],
  [892, 133, 5, 'regalo', 'Goldenrod City', 586, 'G:1'],
  [906, 63, 15, 'regalo', 'Goldenrod City', 599, 'S2:1 C2:2'],
  [906, 23, 15, 'regalo', 'Goldenrod City', 599, 'S2:1 C2:2'],
  [906, 147, 15, 'regalo', 'Goldenrod City', 599, 'S2:1'],
  [906, 27, 15, 'regalo', 'Goldenrod City', 599, 'S2:1 C2:2'],
  [910, 63, 15, 'regalo', 'Goldenrod City', 603, 'S2:1 C2:2'],
  [910, 23, 15, 'regalo', 'Goldenrod City', 603, 'S2:1 C2:2'],
  [910, 147, 15, 'regalo', 'Goldenrod City', 603, 'S2:1'],
  [910, 27, 15, 'regalo', 'Goldenrod City', 603, 'S2:1 C2:2'],
  [938, 130, 30, 'fijo', 'Lake of Rage', 626, 'P:1 W:1'],
]

// Cómo es cada orden y dónde va en ella la especie (s): media palabra a media palabra
const ORDENES = {
  W: (s) => [589, s], // WildBattle especie, nivel, brillante
  G: (s) => [137, s], // GiveMon especie, nivel, objeto, forma, habilidad, resultado
  E: (s) => [138, s], // GiveEgg especie, lugar
  V4: (s) => [41, 0x8004, s], // SetVar
  VA: (s) => [41, 0x400a, s],
  S2: (s) => [43, 0x4002, s], // SetOrCopyVar
  C4: (s) => [17, 0x8004, s], // CompareVarToValue
  C2: (s) => [17, 0x4002, s],
  D: (s) => [452, s], // DrawPokemonPicFromSpecies
  P: (s) => [76, s, 0] // PlayCry
}

/** Los regalos y fijos con los sitios donde va escrita su especie, o null si alguno no sale como en el juego */
export function buscarFijosHGSS(guiones) {
  const out = []
  for (const [guion, especie, nivel, tipo, zona, texto, ordenes] of FIJOS) {
    const b = guiones.archivos[guion]
    if (!b) return null
    const sitios = []
    const dados = []
    for (const x of ordenes.split(' ')) {
      const [orden, veces] = x.split(':')
      if (orden === 'B') {
        // el nombre que dice el texto (BufferSpeciesName hueco, especie, 0, 0): el hueco es un byte y la especie cae impar
        const hay = []
        for (let o = 0; o + 8 <= b.length; o++) if (u16(b, o) === 202 && b[o + 2] < 8 && u16(b, o + 3) === especie && !b[o + 5] && !b[o + 6] && !b[o + 7]) hay.push(o + 3)
        if (hay.length !== +veces) return null
        sitios.push(...hay)
        continue
      }
      const forma = ORDENES[orden](especie)
      const hay = []
      // (seguido de «SetVar 0x8005», es el mismo número como objeto que te dan: no es la especie)
      const esObjeto = (o) => orden === 'V4' && u16(b, o + 6) === 41 && u16(b, o + 8) === 0x8005
      for (let o = 0; o + forma.length * 2 <= b.length; o++) if (forma.every((v, k) => u16(b, o + k * 2) === v) && !esObjeto(o)) hay.push(o + forma.indexOf(especie, 1) * 2)
      if (hay.length !== +veces) return null
      sitios.push(...hay)
      // el objeto que lleva el regalo (GiveMon): detrás del nivel
      if (orden === 'G') dados.push(...hay.filter((o) => u16(b, o + 4) === 0).map((o) => ({ guion, o: o + 4, inicial: false })))
    }
    out.push({ guion, especie, nivel, tipo, zona, texto, sitios, dados })
  }
  return out
}

// El objeto de los regalos cuya especie va en una variable (Kanto, Hoenn, el Casino, los fósiles): el de su GiveMon
// (especie variable, nivel, objeto 0). Una sola orden para todas las especies que puede dar
const VARIABLES = [0x8004, 0x4002, 0x407f]
export function buscarDadosHGSS(guiones, fijos) {
  const out = []
  for (const guion of new Set([...fijos.filter((x) => x.tipo === 'regalo').map((x) => x.guion), 755])) {
    const b = guiones.archivos[guion]
    if (!b) continue
    for (let o = 0; o + 14 <= b.length; o++) if (u16(b, o) === 137 && VARIABLES.includes(u16(b, o + 2)) && u16(b, o + 4) <= 100 && !u16(b, o + 6) && !u16(b, o + 8) && !u16(b, o + 10)) out.push({ guion, o: o + 6, inicial: false })
  }
  return out
}

// Objetos del suelo: el guion con un «SetVar 0x8008, objeto; SetVar 0x8009, cantidad» por Poké Ball
const SUELO = 141
export function buscarSueloHGSS(guiones) {
  const b = guiones.archivos[SUELO]
  if (!b) return null
  const out = []
  for (let o = 0; o + 12 <= b.length; o++) if (u16(b, o) === 41 && u16(b, o + 2) === 0x8008 && u16(b, o + 6) === 41 && u16(b, o + 8) === 0x8009) out.push({ guion: SUELO, o: o + 4 })
  return out.length > 200 ? out : null
}

// Lo que dan los personajes: «SetVar 0x8004, objeto; SetVar 0x8005, cantidad» y CallStd dar (2033) u obtener (2008).
// Unos lo dan a continuación; la mayoría mira antes si cabe («HasSpaceForItem», 127; «Compare», 17; «GoToIf», 28, que
// salta si no cabe o, al revés, si sí), así que se sigue el guion hasta la entrega. Los canjes de fichas o puntos usan
// otras órdenes y no entran (pret/pokeheartgold, files/fielddata/script/scr_seq)
const s32 = (b, o) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)
function acabaDando(b, o) {
  for (let paso = 0; paso < 8 && o >= 0 && o + 4 <= b.length; paso++) {
    const orden = u16(b, o)
    if (orden === 20) return [2033, 2008].includes(u16(b, o + 2))
    if (orden === 22) o += 6 + s32(b, o + 2)
    else if (orden === 127 && u16(b, o + 2) === 0x8004) o += 8
    else if (orden === 17) o += 6
    else if (orden === 28) o += 7 + (b[o + 2] === 5 ? s32(b, o + 3) : 0)
    else return false
  }
  return false
}

export function buscarRegalosHGSS(guiones, sinTocar) {
  const out = []
  guiones.archivos.forEach((b, guion) => {
    for (let o = 0; o + 16 <= b.length; o++)
      if (u16(b, o) === 41 && u16(b, o + 2) === 0x8004 && u16(b, o + 6) === 41 && u16(b, o + 8) === 0x8005 && acabaDando(b, o + 12)) {
        const objeto = u16(b, o + 4)
        // «trasMochila»: los que antes se escapaban; se reparten aparte para no cambiar los demás con la misma semilla
        if (objeto < 0x4000 && !sinTocar(objeto)) out.push({ guion, o: o + 4, ...(u16(b, o + 12) === 20 ? {} : { trasMochila: true }) })
      }
  })
  return out.length ? out : null
}

const unico = (b, forma, paso) => {
  let hallado = null
  for (let o = 0; o + forma.length * 2 <= b.length; o += paso) {
    if (u16(b, o) !== forma[0] || !forma.every((v, k) => u16(b, o + k * 2) === v)) continue
    if (hallado !== null) return null
    hallado = o
  }
  return hallado
}

// Fósiles (objeto, especie) × 7, como en DP, desde el Ámbar Viejo (Aerodactyl). En HGSS van en el overlay 21
const FOSILES = [103, 142, 101, 138, 102, 140, 99, 345, 100, 347, 104, 410, 105, 408]
export const posicionFosiles = (b) => unico(b, FOSILES, 2)

/** Las tablas del código (ARM9 ya descomprimido) */
export function buscarTablasHGSS(arm9, ram) {
  // MT: las diez primeras
  const oMT = unico(arm9, [264, 337, 352, 347, 46, 92, 258, 339, 331, 237], 2)
  // Objetos ocultos: {objeto, cantidad, —, 0, número}; los tres primeros de la tabla
  const oOc = unico(arm9, [17, 1, 0, 0, 92, 1, 0, 1, 92, 1, 0, 225], 4)
  let ocultos = null
  if (oOc !== null) {
    let n = 0
    const vale = (o) => u16(arm9, o) >= 1 && u16(arm9, o) < 537 && arm9[o + 2] >= 1 && arm9[o + 2] <= 10 && u16(arm9, o + 4) === 0 && u16(arm9, o + 6) < 256
    while (oOc + n * 8 + 8 <= arm9.length && vale(oOc + n * 8)) n++
    if (n >= 200 && n <= 240) ocultos = { o: oOc, n }
  }
  // Tiendas: la normal (objeto, tramo de medallas) y la tabla de 30 punteros a listas acabadas en 0xFFFF
  const oNormal = unico(arm9, [4, 1, 3, 3, 2, 4, 17, 1], 2)
  const lista = (ptr) => {
    const o = ptr - ram
    if (o < 0 || o + 2 > arm9.length || o % 2) return null
    for (let k = 0; k < 20; k++) {
      const x = u16(arm9, o + k * 2)
      if (x === 0xffff) return k ? { o, n: k } : null
      if (!x || x > 536) return null
    }
    return null
  }
  let tiendas = null
  if (oNormal !== null) {
    const tablas = []
    for (let o = 0; o + 120 <= arm9.length; o += 4) {
      const l0 = lista(u32(arm9, o))
      if (!l0 || l0.n !== 2 || u16(arm9, l0.o) !== 146 || u16(arm9, l0.o + 2) !== 14) continue
      const ls = Array.from({ length: 30 }, (_, k) => lista(u32(arm9, o + k * 4)))
      if (ls.every(Boolean)) tablas.push(ls)
    }
    let n = 0
    while (n < 40 && u16(arm9, oNormal + n * 4) && u16(arm9, oNormal + n * 4) < 537 && u16(arm9, oNormal + n * 4 + 2) <= 8) n++
    if (tablas.length === 1 && n === 19) tiendas = { normal: { o: oNormal, n }, especiales: tablas[0] }
  }
  return { mt: oMT === null ? null : { o: oMT }, ocultos, tiendas }
}
