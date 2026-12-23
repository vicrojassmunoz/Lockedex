// Lector de partidas de 3.ª generación (Rubí, Zafiro, Esmeralda, RojoFuego, VerdeHoja)
// Formato documentado por la comunidad (Bulbapedia, pret/pokeemerald).

import { t } from '../idioma.js'
import { aliasDeForma, formaDeoxysGen3 } from './formas.js'

export const TAM_SECCION = 0x1000
const FIRMA = 0x08012025
const TAM_RANURA = TAM_SECCION * 14
// Tamaño útil de cada sección del PC (secciones 5 a 13)
export const TAM_PC = [3968, 3968, 3968, 3968, 3968, 3968, 3968, 3968, 2000]
const DATOS_SECCION = 3968

// Banderas de SaveBlock1: dónde empieza la tabla, la de la 1.ª medalla (las 8 van seguidas) y la del Salón de la Fama
const BANDERAS = {
  rfvh: { inicio: 0xee0, medalla: 0x820, campeon: 0x82c },
  rz: { inicio: 0x1220, medalla: 0x807, campeon: 0x804 },
  esmeralda: { inicio: 0x1270, medalla: 0x867, campeon: 0x864 }
}

// El inicial elegido: VAR_STARTER_MON guarda cuál de las tres Poké Balls fue (0, 1 o 2), no la especie. Las
// variables van en SaveBlock1, de 2 en 2 desde 0x4000: desde 0x1340 en Rubí/Zafiro, 0x139C en Esmeralda y 0x1000
// en RojoFuego/VerdeHoja (include/global.h y constants/vars.h de pret/pokeruby, pokeemerald y pokefirered).
// `orden` pasa la Ball a la posición en la lista planta, fuego, agua (la de `registro.iniciales`): en RojoFuego
// las Balls van Bulbasaur, Squirtle, Charmander (PalletTown_ProfessorOaksLab/scripts.inc). `lugar` es el de
// captura del inicial: Ruta 101 o Pueblo Paleta. Esmeralda, comprobado con un Randomlocke real
const INICIAL = {
  rz: { variable: 0x1340 + (0x4023 - 0x4000) * 2, orden: [0, 1, 2], lugar: 16 },
  esmeralda: { variable: 0x139c + (0x4023 - 0x4000) * 2, orden: [0, 1, 2], lugar: 16 },
  rfvh: { variable: 0x1000 + (0x4031 - 0x4000) * 2, orden: [0, 2, 1], lugar: 88 }
}

// Orden de las subestructuras según personalidad % 24 (G=0, A=1, E=2, M=3)
export const ORDENES = [
  'GAEM', 'GAME', 'GEAM', 'GEMA', 'GMAE', 'GMEA', 'AGEM', 'AGME', 'AEGM', 'AEMG', 'AMGE', 'AMEG',
  'EGAM', 'EGMA', 'EAGM', 'EAMG', 'EMGA', 'EMAG', 'MGAE', 'MGEA', 'MAGE', 'MAEG', 'MEGA', 'MEAG'
]

const u16 = (v, o) => v.getUint16(o, true)
const u32 = (v, o) => v.getUint32(o, true)

const texto = (bytes, tabla) => {
  let s = ''
  for (const b of bytes) {
    if (b === 0xff) break
    s += tabla[b] ?? ''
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

// Cuántos bytes cuenta la suma de cada sección según el juego (pret, sSaveSlotLayout): el juego pone el resto a cero
const TAMANOS_SUMA = [DATOS_SECCION, 0xf2c, 0xf24, 0x890, 0xf08, 0xee8, 0xc40, 2000]

// Suma de comprobación de una sección: palabras de 32 bits sumadas, mitades plegadas a 16 bits
export const sumaSeccion = (v, o, n) => {
  let suma = 0
  for (let k = 0; k < n; k += 4) suma = (suma + u32(v, o + k)) >>> 0
  return ((suma >>> 16) + (suma & 0xffff)) & 0xffff
}

// Cuántos bytes cuenta la suma de esta sección (la que da la suma guardada) o null si está mal
export const tamanoDeSeccion = (v, o) => {
  const guardada = u16(v, o + 0xff6)
  return TAMANOS_SUMA.find((n) => sumaSeccion(v, o, n) === guardada) ?? null
}

// Busca la ranura de guardado más reciente y devuelve sus secciones por ID. Como el juego (GetSaveValidStatus), una
// ranura vale si tiene las 14 secciones, cada una una vez, con su suma bien; si la última está a medias o dañada, se
// lee la anterior. Sin ninguna entera, al leer se usa la más reciente con sus 14 secciones (hacks que guardan de otra
// forma); con `estricto` (para escribir en la partida), null
export const leerSecciones = (buffer, { estricto = false } = {}) => {
  const v = new DataView(buffer)
  const ranuras = []
  for (let r = 0; r < 2; r++) {
    const base = r * TAM_RANURA
    if (base + TAM_RANURA > buffer.byteLength) continue
    const secciones = {}
    let indice = -1
    let entera = true
    for (let i = 0; i < 14; i++) {
      const o = base + i * TAM_SECCION
      if (u32(v, o + 0xff8) !== FIRMA) continue
      const id = u16(v, o + 0xff4)
      if (id > 13) continue
      secciones[id] = o
      indice = Math.max(indice, u32(v, o + 0xffc))
      if (tamanoDeSeccion(v, o) === null) entera = false
    }
    if (Object.keys(secciones).length === 14) ranuras.push({ secciones, indice, entera })
  }
  const enteras = ranuras.filter((r) => r.entera)
  const validas = enteras.length || estricto ? enteras : ranuras
  if (!validas.length) return null
  validas.sort((a, b) => b.indice - a.indice)
  return validas[0].secciones
}

const leerPokemon = (v, o, completo, tablas, juego) => {
  const personalidad = u32(v, o)
  const idEntrenador = u32(v, o + 4)
  if (!personalidad && !idEntrenador) return null

  // Descifrar las 4 subestructuras (48 bytes)
  const clave = (personalidad ^ idEntrenador) >>> 0
  const datos = new DataView(new ArrayBuffer(48))
  for (let i = 0; i < 48; i += 4) datos.setUint32(i, (u32(v, o + 0x20 + i) ^ clave) >>> 0, true)

  const orden = ORDENES[personalidad % 24]
  const sub = (letra) => orden.indexOf(letra) * 12

  const g = sub('G'), a = sub('A'), e = sub('E'), m = sub('M')
  const especieInterna = u16(datos, g)
  const esp = tablas.especies[especieInterna]
  if (!esp) return null

  const genes = u32(datos, m + 4) // IVs, huevo y habilidad: bytes 4–7 de la subestructura M (los 8–11 son las cintas)
  if ((genes >>> 30) & 1) return null // huevo

  const movimientos = [0, 2, 4, 6].map((d) => u16(datos, a + d)).filter((x) => x > 0 && x < 400)
  const pp = [8, 9, 10, 11].map((d) => datos.getUint8(a + d))
  const experiencia = u32(datos, g + 4)
  const origen = u16(datos, m + 2)

  const ivs = {
    hp: genes & 31,
    atk: (genes >>> 5) & 31,
    def: (genes >>> 10) & 31,
    spe: (genes >>> 15) & 31,
    spa: (genes >>> 20) & 31,
    spd: (genes >>> 25) & 31
  }
  const evs = {
    hp: datos.getUint8(e),
    atk: datos.getUint8(e + 1),
    def: datos.getUint8(e + 2),
    spe: datos.getUint8(e + 3),
    spa: datos.getUint8(e + 4),
    spd: datos.getUint8(e + 5)
  }

  const tid = idEntrenador & 0xffff
  const sid = idEntrenador >>> 16
  // el valor que decide si es variocolor (menor que 8 en el juego original). Una ROM con «Más variocolores» usa un
  // umbral mayor, y lo aplica equipo.js al leer la partida guardada
  const valorVariocolor = tid ^ sid ^ (personalidad >>> 16) ^ (personalidad & 0xffff)
  const variocolor = valorVariocolor < 8
  const lugares = juego === 'rfvh' ? tablas.lugaresRFVH : tablas.lugaresRSE
  const lugarCaptura = datos.getUint8(m + 1)

  const p = {
    pv: personalidad, // personalidad e ID de entrenador: para volver a encontrarlo en el .sav (evoluciones desde el .sav)
    otid: idEntrenador,
    especie: esp.p,
    // Entrada de la Pokédex con los datos de su forma (solo Deoxys, que en la 3.ª gen depende del juego)
    aliasForma: aliasDeForma(esp.p, esp.p === 'deoxys-normal' ? formaDeoxysGen3(juego) : 0),
    numero: esp.n,
    mote: texto(new Uint8Array(v.buffer, o + 8, 10), tablas.caracteres),
    nivel: completo ? v.getUint8(o + 0x54) : nivelPorExperiencia(experiencia, tablas.experiencia[esp.c]),
    experiencia,
    naturaleza: tablas.naturalezas[personalidad % 25],
    habilidad: esp.h[(genes >>> 31) & 1] || esp.h[0],
    habilidadSlot: (genes >>> 31) & 1, // cuál de las dos de su especie (en una ROM aleatoria, otras)
    objeto: u16(datos, g + 2) || null,
    movimientos,
    pp: pp.slice(0, movimientos.length),
    ivs,
    evs,
    amistad: datos.getUint8(g + 9),
    variocolor,
    valorVariocolor,
    nivelCaptura: origen & 0x7f,
    lugarCaptura: lugares[lugarCaptura] || null,
    idLugarCaptura: lugarCaptura
  }

  if (completo) {
    p.ps = u16(v, o + 0x56)
    p.psMax = u16(v, o + 0x58)
    p.estadisticas = {
      hp: p.psMax,
      atk: u16(v, o + 0x5a),
      def: u16(v, o + 0x5c),
      spe: u16(v, o + 0x5e),
      spa: u16(v, o + 0x60),
      spd: u16(v, o + 0x62)
    }
    p.debilitado = p.ps === 0
  }
  return p
}

export const leerPartidaGen3 = (buffer, tablas) => {
  // Algunos emuladores añaden 16 bytes de reloj al final; no afectan
  if (buffer.byteLength < TAM_RANURA) throw new Error(t('El archivo es demasiado pequeño para ser una partida de GBA.', 'The file is too small to be a GBA save.'))
  const secciones = leerSecciones(buffer)
  if (!secciones) throw new Error(t('No parece una partida de Rubí, Zafiro, Esmeralda, RojoFuego o VerdeHoja.', 'This does not look like a Ruby, Sapphire, Emerald, FireRed or LeafGreen save.'))

  const v = new DataView(buffer)
  const s0 = secciones[0]
  const s1 = secciones[1]

  // Tipo de juego: el valor en 0xAC de la sección 0 es 1 en RojoFuego/VerdeHoja,
  // 0 en Rubí/Zafiro y una clave aleatoria en Esmeralda
  const codigo = u32(v, s0 + 0xac)
  const juego = codigo === 1 ? 'rfvh' : codigo === 0 ? 'rz' : 'esmeralda'
  const desplazEquipo = juego === 'rfvh' ? 0x34 : 0x234

  const entrenador = {
    nombre: texto(new Uint8Array(buffer, s0, 7), tablas.caracteres),
    genero: v.getUint8(s0 + 8) ? 'chica' : 'chico',
    id: u16(v, s0 + 0xa),
    horas: u16(v, s0 + 0xe),
    minutos: v.getUint8(s0 + 0x10)
  }

  // Dónde estás: SaveBlock1 empieza con la posición (4 bytes) y el mapa actual (grupo y número);
  // la sección 1 es el principio de SaveBlock1 en los cinco juegos
  const ubicacion = { grupo: v.getUint8(s1 + 4), mapa: v.getUint8(s1 + 5) }

  // Medallas y Salón de la Fama: banderas del sistema dentro de SaveBlock1, que ocupa las secciones 1–4
  // (3968 bytes de datos cada una). Posiciones de los decomps de pret (include/global.h y constants/flags.h)
  const ban = BANDERAS[juego]
  const bandera = (n) => {
    const x = ban.inicio + (n >> 3)
    const o = secciones[1 + Math.floor(x / DATOS_SECCION)]
    return o === undefined ? false : !!((v.getUint8(o + (x % DATOS_SECCION)) >> (n & 7)) & 1)
  }
  const medallas = Array.from({ length: 8 }, (_, i) => bandera(ban.medalla + i))
  const campeon = bandera(ban.campeon)

  const tamEquipo = Math.min(6, u32(v, s1 + desplazEquipo))
  const equipo = []
  for (let i = 0; i < tamEquipo; i++) {
    const p = leerPokemon(v, s1 + desplazEquipo + 4 + i * 100, true, tablas, juego)
    if (p) equipo.push({ ...p, posicion: i })
  }

  // PC: secciones 5–13 seguidas
  const pc = new Uint8Array(TAM_PC.reduce((a, b) => a + b, 0))
  let pos = 0
  for (let i = 0; i < 9; i++) {
    const o = secciones[5 + i]
    pc.set(new Uint8Array(buffer, o, TAM_PC[i]), pos)
    pos += TAM_PC[i]
  }
  const vpc = new DataView(pc.buffer)
  const cajas = []
  const huevos = [] // huevos sin abrir (el lector no los cuenta como Pokémon): dónde están
  for (let c = 0; c < 14; c++) {
    for (let i = 0; i < 30; i++) {
      const o = 4 + (c * 30 + i) * 80
      const p = leerPokemon(vpc, o, false, tablas, juego)
      if (p) cajas.push({ ...p, caja: c + 1, hueco: i + 1 })
      // byte 0x13 de BoxPokemon (sin cifrar): bit 1 «tiene especie», bit 2 «es huevo»
      else if ((vpc.getUint8(o + 0x13) & 0x06) === 0x06) huevos.push({ caja: c + 1, hueco: i + 1 })
    }
  }
  // Nombres de las cajas: 14 de 9 bytes justo después de los Pokémon (4 + 14·30·80)
  const nombresCajas = Array.from({ length: 14 }, (_, c) => texto(new Uint8Array(pc.buffer, 4 + 14 * 30 * 80 + c * 9, 9), tablas.caracteres) || `CAJA ${c + 1}`)

  // otid: ID e ID secreto del jugador. Antes de elegir, la variable vale 0 (la primera Ball), pero entonces
  // tampoco hay ningún Pokémon que marcar
  let inicial = null
  const ini = INICIAL[juego]
  if (ini) {
    const o = secciones[1 + Math.floor(ini.variable / DATOS_SECCION)]
    const indice = o === undefined ? null : u16(v, o + (ini.variable % DATOS_SECCION))
    if (indice !== null && indice < 3) inicial = { indice: ini.orden[indice], lugar: ini.lugar, otid: u32(v, s0 + 0xa) }
  }

  return { juego, entrenador, ubicacion, medallas, campeon, equipo, cajas, huevos, nombresCajas, inicial }
}
