// Lector de partidas de 4.ª generación (NDS): Diamante, Perla, Platino, HeartGold y SoulSilver.
//
// Formato (comprobado con una partida real de Diamante y con pret/pokeplatinum):
//  · 512 KB en dos mitades de 256 KB. DeSmuME (.dsv) añade al final un pie de texto de 122 bytes.
//  · En cada mitad, el bloque general (0x0000, 0xC100 bytes en DP) y el del PC (0xC100, 0x121E0 bytes).
//    Cada bloque acaba con 0x14 bytes: contador global, contador del bloque, tamaño, firma 0x20060623, ?,
//    CRC-16 (CCITT, desde 0xFFFF) de lo de antes. El juego guarda cada bloque por su cuenta y elige cuál cargar
//    como SaveData_LoadCheck (pokeplatinum, src/savedata.c): ver bloquesBuenos.
//  · Pokémon: 136 bytes (236 en el equipo). Personalidad, suma (de las palabras de 16 bits de los bloques
//    sin cifrar) y cuatro bloques A–D de 32 bytes, barajados según (personalidad >> 13) & 31 y cifrados
//    con el generador del juego (x = x·0x41C64E6D + 0x6073, se usa x >> 16) desde la suma. Lo del equipo
//    (nivel, PS, estadísticas) va cifrado desde la personalidad. Estructuras de include/struct_defs/pokemon.h.

import { t } from '../idioma.js'
import { aliasDeForma } from './formas.js'

//  · HeartGold/SoulSilver (pret/pokeheartgold, src/save.c): los bloques tienen un pie de 0x10 (contador, tamaño,
//    firma, número de bloque y CRC), el del PC empieza en 0xF700 y cada caja ocupa 0x1000.

const TAM_MITAD = 0x40000
const FIRMA = 0x20060623
const PIE = 0x14
const PIE_HGSS = 0x10
const PC_HGSS = 0xf700 // el bloque del PC empieza en la siguiente página de 0x100 tras el general
const CAJA_HGSS = 0x1000 // 30 × 136 y 16 bytes de relleno (PC_BOX)
// Tamaño del bloque general y del PC de cada juego (para reconocerlos)
export const JUEGOS_DS = {
  dp: { general: 0xc100, pc: 0x121e0 },
  pt: { general: 0xcf2c, pc: 0x121e4 },
  hgss: { general: 0xf628, pc: 0x12310 }
}
// Bloque general de Diamante/Perla
export const DP = {
  nombre: 0x64,
  id: 0x74,
  idSecreto: 0x76,
  genero: 0x7c,
  medallas: 0x7e,
  horas: 0x86,
  minutos: 0x88,
  tamEquipo: 0x94,
  equipo: 0x98,
  // Dónde guardaste: el primero de los Location de FieldOverworldState (mapa, warp, x, z, cara)
  ubicacion: 0x1238,
  // El inicial elegido: variable 0x4030, con el número de la especie (en una ROM aleatoria, la nueva). Las
  // variables empiezan en 0xD9C (tras el equipo y la mochila, redondeados como SaveArray_sizeof) y van de 2 en 2
  // desde 0x4000 (pret/pokediamond: unk_0205F314.s, Save_VarsFlags_GetStarter; save.c; constants/vars.h).
  // Comprobado con una partida de Diamante (Turtwig) y una de Perla aleatoria (Gible)
  varInicial: 0xd9c + (0x4030 - 0x4000) * 2,
  // Lugar de captura con el que queda el inicial: Lago Veraz (comprobado en esas dos partidas)
  lugarInicial: 76
}
// Bloque general de Platino: los datos del entrenador y el equipo van 4 bytes más adelante
// (comprobado con una partida real: nombre, ID, idioma, juego, equipo y ubicación).
export const PT = {
  nombre: 0x68,
  id: 0x78,
  genero: 0x80,
  medallas: 0x82,
  horas: 0x8a,
  minutos: 0x8c,
  tamEquipo: 0x9c,
  equipo: 0xa0,
  // Location.mapHeaderID, el primero de FieldOverworldState (comprobado: Pueblo Arena y su Centro Pokémon)
  ubicacion: 0x1280,
  // VAR_PLAYER_STARTER (0x4030): la especie que devuelve la escena del maletín (pret/pokeplatinum:
  // scrcmd.c, ScrCmd_SaveChosenStarter; system_vars.c). Las variables empiezan en 0xDAC (tras el equipo y la
  // mochila, redondeados como SaveTableEntry_BodySize; savedata/save_table.c). Comprobado con partidas reales
  varInicial: 0xdac + (0x4030 - 0x4000) * 2,
  // Lugar de captura del inicial: Ruta 201 (comprobado en una partida real)
  lugarInicial: 16
}
// Bloque general de HeartGold/SoulSilver: las posiciones salen de los tamaños de pret/pokeheartgold
// (src/save_arrays.c: info del sistema, jugador, equipo, mochila, variables y posición en el mapa)
export const HGSS = {
  nombre: 0x64,
  id: 0x74,
  genero: 0x7c,
  medallas: 0x7e, // Johto; las de Kanto, aparte (PlayerProfile)
  medallasKanto: 0x83,
  pasado: 0x81, // bit 0: «gameClear», ya ganaste la Liga
  horas: 0x86,
  minutos: 0x88,
  tamEquipo: 0x94,
  equipo: 0x98,
  ubicacion: 0x1234,
  // VAR_PLAYER_STARTER (0x4030, con la especie); las variables empiezan en 0xDE4
  varInicial: 0xde4 + (0x4030 - 0x4000) * 2,
  lugarInicial: 126 // Pueblo Primavera
}
export const GENERAL = { dp: DP, pt: PT, hgss: HGSS }
// Bit de la medalla de cada gimnasio, por su orden en la historia (la app cuenta así a los líderes). El .sav
// guarda siempre Lignito, Bosque, Adoquín, Ciénaga, Reliquia… (generated/badges.txt de pokeplatinum), pero
// en Platino Fantina (Reliquia) es la tercera
const ORDEN_MEDALLAS = { dp: [0, 1, 2, 3, 4, 5, 6, 7], pt: [0, 1, 4, 2, 3, 5, 6, 7], hgss: [0, 1, 2, 3, 4, 5, 6, 7] }
// Los líderes de Kanto en el orden de la app (k1 Lt. Surge … k8 Azul) → su bit (include/constants/badge.h)
const MEDALLAS_KANTO = [2, 5, 3, 4, 1, 0, 6, 7]
// Huevos de regalo de la 4.ª gen: quién te lo dio (lugar especial del .sav) → la zona donde está
const HUEVOS_REGALO = {
  2009: 'Hearthome City', // el montañero de Ciudad Corazón (Happiny, DP)
  2010: 'Iron Island', // Riley (Riolu)
  2011: 'Eterna City' // Cynthia (Togepi, Platino)
}
// En HeartGold y SoulSilver los dos huevos de regalo se recogen en el Centro Pokémon de Ciudad Malva
const HUEVOS_REGALO_HGSS = {
  2013: 'Violet City', // Sr. Pokémon (Togepi)
  2014: 'Violet City' // Primo (Mareep, Wooper y Slugma)
}
// Edificios con zona propia que van dentro de una ciudad o ruta (para decir dónde estás)
const EDIFICIOS = {
  // los de Platino
  'Global Terminal': 'Jubilife City',
  'T.G. Eterna Bldg': 'Eterna City',
  "ROTOM's Room": 'Eterna City',
  Villa: 'Resort Area',
  Battleground: 'Survival Area',
  'Jubilife TV': 'Jubilife City',
  'Pokétch Co.': 'Jubilife City',
  GTS: 'Jubilife City',
  "Trainers' School": 'Jubilife City',
  'Mining Museum': 'Oreburgh City',
  'Flower Shop': 'Floaroma Town',
  'Cycle Shop': 'Eterna City',
  'Contest Hall': 'Hearthome City',
  'Poffin House': 'Hearthome City',
  'Foreign Building': 'Hearthome City',
  'Amity Square': 'Hearthome City',
  'Pokémon Day Care': 'Solaceon Town',
  'Veilstone Store': 'Veilstone City',
  'Game Corner': 'Veilstone City',
  'Galactic HQ': 'Veilstone City',
  'Canalave Library': 'Canalave City',
  'Vista Lighthouse': 'Sunyshore City',
  'Sunyshore Market': 'Sunyshore City',
  'Pokémon Mansion': 'Route 212',
  'Footstep House': 'Route 213',
  'Grand Lake': 'Route 213',
  Café: 'Route 210',
  Restaurant: 'Valor Lakefront',
  // los de HeartGold y SoulSilver
  'Radio Tower': 'Goldenrod City',
  'Goldenrod Tunnel': 'Goldenrod City',
  Lighthouse: 'Olivine City',
  'Team Rocket HQ': 'Rocket Hideout'
}
const CAJAS = 18
const HUECOS = 30
const TAM_CAJA_MON = 136
const TAM_EQUIPO_MON = 236
// Orden en que están guardados los bloques (A, B, C, D) según (personalidad >> 13) % 24 (BoxPokemon_GetDataBlock)
export const ORDENES_DS = [
  'ABCD', 'ABDC', 'ACBD', 'ACDB', 'ADBC', 'ADCB', 'BACD', 'BADC', 'BCAD', 'BCDA', 'BDAC', 'BDCA',
  'CABD', 'CADB', 'CBAD', 'CBDA', 'CDAB', 'CDBA', 'DABC', 'DACB', 'DBAC', 'DBCA', 'DCAB', 'DCBA'
]

export const crc16 = (bytes, desde, hasta) => {
  let c = 0xffff
  for (let i = desde; i < hasta; i++) {
    c ^= bytes[i] << 8
    for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff
  }
  return c
}

// Descifra n bytes desde o con la semilla dada (palabras de 16 bits)
export const descifrar = (v, o, n, semilla) => {
  const out = new DataView(new ArrayBuffer(n))
  let x = semilla >>> 0
  for (let i = 0; i < n; i += 2) {
    x = (Math.imul(x, 0x41c64e6d) + 0x6073) >>> 0
    out.setUint16(i, v.getUint16(o + i, true) ^ (x >>> 16), true)
  }
  return out
}

const texto = (d, o, max, tabla) => {
  let s = ''
  for (let i = 0; i < max; i++) {
    const c = d.getUint16(o + i * 2, true)
    if (c === 0xffff) break
    s += tabla[c] ?? ''
  }
  return s.trim()
}

const nivelPorExperiencia = (exp, tablaCrecimiento) => {
  if (!tablaCrecimiento) return null
  let nivel = 1
  for (let n = 1; n <= 100; n++) {
    if (exp >= tablaCrecimiento[n]) nivel = n
    else break
  }
  return nivel
}

// Quita el pie de DeSmuME u otros añadidos: los 512 KB del cartucho
export const datosCartucho = (buffer) => {
  if (buffer.byteLength < 2 * TAM_MITAD) return null
  return new Uint8Array(buffer, 0, 2 * TAM_MITAD)
}

// Bloque bueno: firma, tamaño y CRC. Devuelve { o, cuenta, enlace } o null
export const bloque = (b, v, o, tam, juego = 'dp') => {
  if (juego === 'hgss') {
    const pie = o + tam - PIE_HGSS
    if (o + tam > b.length) return null
    if (v.getUint32(pie + 0x08, true) !== FIRMA || v.getUint32(pie + 0x04, true) !== tam) return null
    if (crc16(b, o, pie) !== v.getUint16(pie + 0x0e, true)) return null
    const cuenta = v.getUint32(pie, true)
    return { o, cuenta, global: cuenta }
  }
  const pie = o + tam - PIE
  if (pie + PIE > b.length) return null
  if (v.getUint32(pie + 0x0c, true) !== FIRMA || v.getUint32(pie + 0x08, true) !== tam) return null
  if (crc16(b, o, pie) !== v.getUint16(pie + 0x12, true)) return null
  return { o, cuenta: v.getUint32(pie + 0x04, true), global: v.getUint32(pie, true) }
}

/**
 * Los bloques que carga el juego, como SaveData_LoadCheck: de cada tipo, el actual es el de contador global
 * más alto (si empatan, el de contador del bloque más alto). Si el general y el del PC actuales no tienen el
 * mismo contador global, el juego carga el general anterior (o, si solo hay un general bueno, el PC anterior).
 * Devuelve { g (inicio del general), pc ({ o, cuenta, global } o undefined), tamGeneral, tamPC }
 */
export const bloquesBuenos = (b, v, juego = 'dp') => {
  const tams = JUEGOS_DS[juego]
  if (juego === 'hgss') {
    // Save_GetSaveFilesStatus: vale la mitad más nueva cuyo general y PC llevan el mismo contador
    const mitades = [0, TAM_MITAD].map((m) => ({ g: bloque(b, v, m, tams.general, juego), pc: bloque(b, v, m + PC_HGSS, tams.pc, juego) }))
    const enteras = mitades.filter((x) => x.g && x.pc && x.g.cuenta === x.pc.cuenta).sort((x, y) => y.g.cuenta - x.g.cuenta)
    if (!enteras.length) throw new Error(t('La partida está dañada: ninguna copia cuadra con su comprobación.', 'The save is damaged: no copy passes its check.'))
    return { g: enteras[0].g.o, pc: enteras[0].pc, tamGeneral: tams.general, tamPC: tams.pc }
  }
  const orden = (x, y) => y.global - x.global || y.cuenta - x.cuenta
  const generales = [0, TAM_MITAD].map((m) => bloque(b, v, m, tams.general)).filter(Boolean).sort(orden)
  const pcs = [0, TAM_MITAD].map((m) => bloque(b, v, m + tams.general, tams.pc)).filter(Boolean).sort(orden)
  if (!generales.length) throw new Error(t('La partida está dañada: ninguna copia de los datos del entrenador cuadra con su comprobación.', 'The save is damaged: no copy of the trainer data passes its check.'))
  let [g, gAnterior] = generales
  let [pc, pcAnterior] = pcs
  if (pc && g.global !== pc.global) {
    if (gAnterior) g = gAnterior
    else if (pcAnterior && pcAnterior.global === g.global) pc = pcAnterior
  }
  return { g: g.o, pc, tamGeneral: tams.general, tamPC: tams.pc }
}

/** Juego de una partida de DS ('dp', 'pt', 'hgss') o null si no lo parece */
export const juegoDeDS = (buffer) => {
  const b = datosCartucho(buffer)
  if (!b) return null
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  for (const [juego, t] of Object.entries(JUEGOS_DS))
    for (const mitad of [0, TAM_MITAD]) {
      // HeartGold/SoulSilver: firma y tamaño 4 bytes antes en un pie 4 bytes más corto
      const pie = mitad + t.general - (juego === 'hgss' ? PIE_HGSS : PIE)
      const [firma, tam] = juego === 'hgss' ? [0x08, 0x04] : [0x0c, 0x08]
      if (v.getUint32(pie + firma, true) === FIRMA && v.getUint32(pie + tam, true) === t.general) return juego
    }
  return null
}

const leerPokemon = (v, o, completo, tablas, huevosRegalo = HUEVOS_REGALO) => {
  const pv = v.getUint32(o, true)
  const suma = v.getUint16(o + 6, true)
  const banderas = v.getUint16(o + 4, true)
  const d = descifrar(v, o + 8, 128, suma)
  let s = 0
  for (let i = 0; i < 128; i += 2) s = (s + d.getUint16(i, true)) & 0xffff
  if (s !== suma || banderas & 0x4) return null // mal cifrado o «huevo malo»
  const orden = ORDENES_DS[((pv >>> 13) & 31) % 24]
  const A = orden.indexOf('A') * 32, B = orden.indexOf('B') * 32, C = orden.indexOf('C') * 32, D = orden.indexOf('D') * 32
  const numero = d.getUint16(A, true)
  const esp = tablas.especies[numero]
  if (!numero || !esp) return null
  const genes = d.getUint32(B + 0x10, true)
  const huevo = !!((genes >>> 30) & 1)

  const otid = d.getUint32(A + 4, true)
  const tid = otid & 0xffff
  const sid = otid >>> 16
  const movimientos = [0, 2, 4, 6].map((k) => d.getUint16(B + k, true)).filter((x) => x > 0 && x < 468)
  const pp = [8, 9, 10, 11].map((k) => d.getUint8(B + k))
  const experiencia = d.getUint32(A + 8, true)
  const ivs = { hp: genes & 31, atk: (genes >>> 5) & 31, def: (genes >>> 10) & 31, spe: (genes >>> 15) & 31, spa: (genes >>> 20) & 31, spd: (genes >>> 25) & 31 }
  const evs = { hp: d.getUint8(A + 0x10), atk: d.getUint8(A + 0x11), def: d.getUint8(A + 0x12), spe: d.getUint8(A + 0x13), spa: d.getUint8(A + 0x14), spd: d.getUint8(A + 0x15) }
  // Lugar: Platino y HGSS lo guardan en el bloque B; Diamante y Perla, en el D
  const lugarPt = d.getUint16(B + 0x1e, true)
  const idLugar = lugarPt || d.getUint16(D + 0x18, true)
  const nombreLugar = (id) => (id >= 2000 && id < 3000 ? tablas.lugaresEspeciales[id - 2000] : tablas.lugares[id])
  const lugar = nombreLugar(idLugar)
  // Dónde te dieron el huevo (en los nacidos de huevo): en los regalos, la zona del encuentro
  const idHuevo = d.getUint16(B + 0x1c, true) || d.getUint16(D + 0x16, true)
  const objeto = d.getUint16(A + 2, true) || null

  // Giratina con la Esfera Gris encima es Origen aunque el byte de forma diga lo contrario (la decide el objeto:
  // pret/pokeplatinum, src/pokemon.c, Pokemon_SetGiratinaForm)
  const objetoClave = objeto ? tablas.objetos?.[objeto] || null : null
  const forma = esp.p === 'giratina-altered' && objetoClave === 'griseous-orb' ? 1 : d.getUint8(B + 0x18) >>> 3

  const p = {
    pv,
    otid,
    especie: esp.p,
    numero,
    mote: texto(d, C, 11, tablas.caracteres),
    nivel: nivelPorExperiencia(experiencia, tablas.experiencia[esp.c]),
    experiencia,
    naturaleza: tablas.naturalezas[pv % 25],
    habilidad: tablas.habilidades[d.getUint8(A + 0x0d)] || null,
    objeto,
    objetoClave,
    movimientos,
    pp: pp.slice(0, movimientos.length),
    ivs,
    evs,
    amistad: d.getUint8(A + 0x0c),
    // el valor que decide si es variocolor (menor que 8 en el juego original): con «Más variocolores» la ROM usa un umbral mayor y
    // equipo.js (conVariocolorDeLaRom) vuelve a decidirlo con el nivel que apunta la run, igual que en la 3.ª gen
    valorVariocolor: tid ^ sid ^ (pv >>> 16) ^ (pv & 0xffff),
    variocolor: (tid ^ sid ^ (pv >>> 16) ^ (pv & 0xffff)) < 8,
    forma, // número de forma (formas.js); aliasForma: su entrada en la Pokédex
    aliasForma: aliasDeForma(esp.p, forma),
    genero: d.getUint8(B + 0x18) & 0x4 ? null : d.getUint8(B + 0x18) & 0x2 ? 'f' : 'm', // bit 1 hembra, bit 2 sin sexo
    nivelCaptura: d.getUint8(D + 0x1c) & 0x7f,
    lugarCaptura: lugar && lugar !== '----' ? lugar : null,
    idLugarCaptura: idLugar,
    idLugarHuevo: idHuevo || null,
    lugarHuevoRegalo: huevosRegalo[idHuevo] || (idHuevo > 0 && idHuevo < 2000 ? nombreLugar(idHuevo) || null : null),
    huevo
  }
  if (completo) {
    const e = descifrar(v, o + 0x88, 0x14, pv)
    p.nivel = e.getUint8(4) || p.nivel
    p.ps = e.getUint16(6, true)
    p.psMax = e.getUint16(8, true)
    p.estadisticas = { hp: p.psMax, atk: e.getUint16(10, true), def: e.getUint16(12, true), spe: e.getUint16(14, true), spa: e.getUint16(16, true), spd: e.getUint16(18, true) }
    p.debilitado = p.ps === 0
  }
  return p
}

/**
 * Lee una partida de DS. tablas: lx/gen4.json, con `objetos` = lx/objetos-gen4.json.
 * Devuelve lo mismo que leerPartidaGen3 ({ juego, entrenador, medallas, campeon, equipo, cajas, huevos,
 * nombresCajas }) con gen: 4.
 */
export const leerPartidaGen4 = (buffer, tablas) => {
  const b = datosCartucho(buffer)
  if (!b) throw new Error(t('El archivo es demasiado pequeño para ser una partida de DS.', 'The file is too small to be a DS save.'))
  const juego = juegoDeDS(buffer)
  if (!juego) throw new Error(t('No parece una partida de Pokémon de DS.', 'This does not look like a DS Pokémon save.'))
  const D = GENERAL[juego]
  const hgss = juego === 'hgss'
  // HGSS tiene su propia lista de lugares (la de Sinnoh más Johto y Kanto) y sus lugares especiales
  if (hgss) tablas = { ...tablas, lugares: tablas.lugaresHG, lugaresEspeciales: tablas.lugaresEspecialesHG }
  const huevosRegalo = hgss ? HUEVOS_REGALO_HGSS : HUEVOS_REGALO
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const { g, pc } = bloquesBuenos(b, v, juego)

  const entrenador = {
    nombre: texto(v, g + D.nombre, 8, tablas.caracteres),
    genero: v.getUint8(g + D.genero) ? 'chica' : 'chico',
    id: v.getUint16(g + D.id, true),
    horas: v.getUint16(g + D.horas, true),
    minutos: v.getUint8(g + D.minutos)
  }
  // Dónde estás: número de mapa → su zona (tablas de pret/pokediamond y pret/pokeplatinum)
  const mapa = v.getUint32(g + D.ubicacion, true)
  const zona = tablas.lugares?.[{ dp: tablas.mapasDP, pt: tablas.mapasPt, hgss: tablas.mapasHG }[juego]?.[mapa]]
  const ubicacion = zona && zona !== 'Mystery Zone' ? { mapa, lugar: EDIFICIOS[zona] || zona } : null

  const bits = v.getUint8(g + D.medallas)
  const medallas = ORDEN_MEDALLAS[juego].map((bit) => !!((bits >> bit) & 1))
  if (hgss) {
    const kanto = v.getUint8(g + D.medallasKanto)
    medallas.push(...MEDALLAS_KANTO.map((bit) => !!((kanto >> bit) & 1)))
  }
  const campeon = hgss && !!(v.getUint8(g + D.pasado) & 1)

  const equipo = []
  const tam = Math.min(6, v.getUint32(g + D.tamEquipo, true))
  for (let i = 0; i < tam; i++) {
    const p = leerPokemon(v, g + D.equipo + i * TAM_EQUIPO_MON, true, tablas, huevosRegalo)
    if (p && !p.huevo) equipo.push({ ...p, posicion: i })
  }

  const cajas = []
  const huevos = []
  const nombresCajas = []
  if (pc) {
    for (let c = 0; c < CAJAS; c++)
      for (let i = 0; i < HUECOS; i++) {
        const o = hgss ? pc.o + c * CAJA_HGSS + i * TAM_CAJA_MON : pc.o + 4 + (c * HUECOS + i) * TAM_CAJA_MON
        const p = leerPokemon(v, o, false, tablas, huevosRegalo)
        if (!p) continue
        if (p.huevo) huevos.push({ caja: c + 1, hueco: i + 1 })
        else cajas.push({ ...p, caja: c + 1, hueco: i + 1 })
      }
    // los nombres: tras las cajas (en HGSS, tras la caja abierta y la marca de cajas cambiadas)
    const o = hgss ? pc.o + CAJAS * CAJA_HGSS + 8 : pc.o + 4 + CAJAS * HUECOS * TAM_CAJA_MON
    for (let c = 0; c < CAJAS; c++) nombresCajas.push(texto(v, o + c * 40, 20, tablas.caracteres) || `CAJA ${c + 1}`)
  }

  // El inicial que elegiste (null si aún no hay ninguno). otid: ID e ID secreto del jugador, juntos como en
  // cada Pokémon suyo. Cuál es en concreto lo decide inicialDelSav (equipo.js)
  const numeroInicial = v.getUint16(g + D.varInicial, true)
  const especieInicial = numeroInicial ? tablas.especies[numeroInicial]?.p : null
  const inicial = especieInicial ? { especie: especieInicial, lugar: D.lugarInicial, otid: v.getUint32(g + D.id, true) } : null

  return { gen: 4, juego, entrenador, ubicacion, medallas, campeon, equipo, cajas, huevos, nombresCajas, inicial }
}
