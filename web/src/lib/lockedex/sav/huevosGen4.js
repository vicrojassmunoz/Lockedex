// Meter huevos en el PC de una partida de la 4.ª generación (Egglocke): Platino, HeartGold y SoulSilver.
//
// Cada huevo se crea como los de la Guardería (pret/pokeplatinum, Egg_SetInitialData y Egg_CreateEgg en
// src/overlay005/daycare.c, y UpdateBoxMonStatusAndTrainerInfo): Pokémon de nivel 1 con sus movimientos de
// nivel 1, del entrenador de la partida, en Poké Ball, IVs al azar, marcado como huevo (sin marca de mote),
// con el contador de eclosión en el byte de amistad y «Pareja Guardería» (lugar 2000) como sitio donde se
// recibió. Al eclosionar, el juego le pone el nombre de la especie, la fecha y el lugar.
// Estructuras: include/struct_defs/pokemon.h. Solo cambia el bloque del PC (y su CRC): un huevo no toca la
// Pokédex ni el bloque general. Después se vuelve a leer la partida y cada huevo.
//
// HeartGold y SoulSilver (pret/pokeheartgold): cada caja ocupa 0x1000, la Poké Ball va además en su campo propio
// y, sobre todo, al guardar el juego SOLO reescribe las cajas marcadas como cambiadas (src/save.c,
// Save_CalcPCBoxModifiedFlags). La marca va en la partida (0x12004 del bloque del PC): sin apuntar ahí las cajas
// con huevos, el siguiente guardado las dejaría como estaban en la otra copia y esa copia saldría dañada.
import { t } from '../idioma.js'
import { GENERAL, ORDENES_DS, crc16, descifrar, datosCartucho, bloquesBuenos, juegoDeDS } from './gen4.js'

const CAJAS = 18
const HUECOS = 30
const TAM_CAJA_MON = 136
const PIE = 0x14
const PIE_HGSS = 0x10
const CAJA_HGSS = 0x1000
const CAJAS_CAMBIADAS = 0x12004 // HGSS: un bit por caja
const PAREJA_GUARDERIA = 2000
const POKE_BALL = 4
// «originGame» (include/constants/versions.h): lo dice la propia partida (TrainerInfo.gameCode)
const CODIGO_JUEGO = { pt: [12], hgss: [7, 8] }
// En TrainerInfo, detrás del género: idioma, medallas, aspecto y juego
const IDIOMA = 1
const JUEGO = 4
// Mote del huevo según el idioma (solo se ve mientras es huevo)
const NOMBRE_HUEVO = { 1: 'タマゴ', 2: 'Egg', 3: 'Œuf', 4: 'Uovo', 5: 'Ei', 7: 'Huevo' }
// Sexo (include/constants/pokemon.h): proporciones fijas y valores
const SOLO_HEMBRA = 254
const SIN_SEXO = 255

const aleatorio32 = () => {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return a[0]
}

export const sexoDe = (proporcion, personalidad) => {
  if (proporcion === 0) return 0
  if (proporcion === SOLO_HEMBRA) return 1
  if (proporcion === SIN_SEXO) return 2
  return proporcion > (personalidad & 0xff) ? 1 : 0
}

const esVariocolor = (personalidad, id32) => ((id32 & 0xffff) ^ (id32 >>> 16) ^ (personalidad >>> 16) ^ (personalidad & 0xffff)) < 8
const personalidadVariocolor = (id32) => {
  const bajo = aleatorio32() & 0xffff
  const alto = ((id32 & 0xffff) ^ (id32 >>> 16) ^ bajo ^ (aleatorio32() & 7)) & 0xffff
  return ((alto << 16) | bajo) >>> 0
}

/** Nombre en la codificación de la 4.ª gen (respetando mayúsculas) o null si falta algún carácter */
export const codificarTexto = (texto, caracteres) => {
  const inversa = {}
  for (const [k, c] of Object.entries(caracteres || {})) if (!(c in inversa)) inversa[c] = +k
  const out = []
  for (const c of texto) {
    if (!(c in inversa)) return null
    out.push(inversa[c])
  }
  return out
}

const suma16 = (d) => {
  let s = 0
  for (let i = 0; i < d.byteLength; i += 2) s = (s + d.getUint16(i, true)) & 0xffff
  return s
}

/** Un hueco del PC descifrado: { vacio, bueno, personalidad, datos, A, B, C, D } */
export const leerHueco = (v, o) => {
  const personalidad = v.getUint32(o, true)
  const suma = v.getUint16(o + 6, true)
  const datos = descifrar(v, o + 8, 128, suma)
  const orden = ORDENES_DS[((personalidad >>> 13) & 31) % 24]
  const [A, B, C, D] = [...'ABCD'].map((l) => orden.indexOf(l) * 32)
  const bueno = suma16(datos) === suma && !(v.getUint16(o + 4, true) & 0x4)
  return { vacio: bueno && datos.getUint16(A, true) === 0, bueno, personalidad, datos, A, B, C, D }
}

/**
 * Crea los 136 bytes de un huevo.
 * huevo: { numero, experiencia, movimientos: [{ id, pp }], ciclos, habilidades: [1.ª, 2.ª], proporcionSexo, variocolor }
 * entrenador: { id32, nombre (16 bytes tal cual), chica, idioma, juego }
 * fecha: Date; nombreHuevo: códigos del mote
 */
export const crearHuevo = (huevo, entrenador, nombreHuevo, fecha) => {
  const id32 = entrenador.id32 >>> 0
  let personalidad = huevo.variocolor ? personalidadVariocolor(id32) : aleatorio32()
  const orden = ORDENES_DS[((personalidad >>> 13) & 31) % 24]
  const [A, B, C, D] = [...'ABCD'].map((l) => orden.indexOf(l) * 32)
  const d = new DataView(new ArrayBuffer(128))

  d.setUint16(A, huevo.numero, true)
  d.setUint32(A + 0x04, id32, true)
  d.setUint32(A + 0x08, huevo.experiencia >>> 0, true)
  d.setUint8(A + 0x0c, Math.max(0, Math.min(255, huevo.ciclos)))
  const [h1, h2] = huevo.habilidades || []
  d.setUint8(A + 0x0d, (h2 && personalidad & 1 ? h2 : h1) || 0)
  d.setUint8(A + 0x0f, entrenador.idioma)

  ;(huevo.movimientos || []).slice(0, 4).forEach((m, i) => {
    d.setUint16(B + i * 2, m.id, true)
    d.setUint8(B + 0x08 + i, m.pp)
  })
  let genes = 0
  for (let k = 0; k < 6; k++) genes |= (aleatorio32() % 32) << (k * 5)
  d.setUint32(B + 0x10, (genes | (1 << 30)) >>> 0, true)
  d.setUint8(B + 0x18, sexoDe(huevo.proporcionSexo, personalidad) << 1)
  d.setUint16(B + 0x1c, PAREJA_GUARDERIA, true) // lugar del huevo (campo de Platino)

  for (let i = 0; i < 11; i++) d.setUint16(C + i * 2, i < nombreHuevo.length ? nombreHuevo[i] : 0xffff, true)
  d.setUint8(C + 0x17, entrenador.juego)

  new Uint8Array(d.buffer).set(entrenador.nombre.subarray(0, 16), D)
  d.setUint8(D + 0x10, fecha.getFullYear() % 100)
  d.setUint8(D + 0x11, fecha.getMonth() + 1)
  d.setUint8(D + 0x12, fecha.getDate())
  d.setUint16(D + 0x16, PAREJA_GUARDERIA, true) // el mismo lugar, en el campo de Diamante/Perla
  d.setUint8(D + 0x1b, POKE_BALL)
  d.setUint8(D + 0x1c, entrenador.chica ? 0x80 : 0) // nivel de captura 0 y género del entrenador
  if (CODIGO_JUEGO.hgss.includes(entrenador.juego)) d.setUint8(D + 0x1e, POKE_BALL) // la Ball de HGSS

  const out = new Uint8Array(TAM_CAJA_MON)
  const v = new DataView(out.buffer)
  const suma = suma16(d)
  v.setUint32(0, personalidad, true)
  v.setUint16(6, suma, true)
  const cifrado = descifrar(d, 0, 128, suma) // el cifrado es un XOR: la misma operación en los dos sentidos
  for (let i = 0; i < 128; i += 2) v.setUint16(8 + i, cifrado.getUint16(i, true), true)
  return { bytes: out, personalidad }
}

// «todos»: también Diamante y Perla (los premios de la ruleta; huevos, aún no)
export const abrir = (buffer, { todos = false } = {}) => {
  const juego = juegoDeDS(buffer)
  if (!CODIGO_JUEGO[juego] && !(todos && juego === 'dp')) throw new Error(t('De momento solo puedo meter huevos en partidas de Platino, HeartGold y SoulSilver.', 'For now I can only put eggs into Platinum, HeartGold and SoulSilver saves.'))
  const b = datosCartucho(buffer)
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const bloques = bloquesBuenos(b, v, juego)
  if (!bloques.pc) throw new Error(t('La parte del PC de la partida está dañada: no se toca nada.', 'The PC part of the save is damaged: nothing was touched.'))
  return { juego, b, v, ...bloques }
}

// Dónde va el hueco i (0–539) del PC
export const sitio = (pc, i, juego) => (juego === 'hgss' ? pc.o + Math.floor(i / HUECOS) * CAJA_HGSS + (i % HUECOS) * TAM_CAJA_MON : pc.o + 4 + i * TAM_CAJA_MON)

/** Huecos libres del PC: [{ caja (0–17), hueco (0–29) }] */
export const huecosLibres = (buffer) => {
  const { v, pc, juego } = abrir(buffer)
  const libres = []
  for (let i = 0; i < CAJAS * HUECOS; i++) if (leerHueco(v, sitio(pc, i, juego)).vacio) libres.push({ caja: Math.floor(i / HUECOS), hueco: i % HUECOS })
  return libres
}

/** Los datos del entrenador que lleva cada huevo, sacados de la partida */
export const entrenadorDe = (buffer) => {
  const { juego, b, v, g } = abrir(buffer)
  const D = GENERAL[juego]
  const entrenador = {
    id32: v.getUint32(g + D.id, true),
    nombre: b.slice(g + D.nombre, g + D.nombre + 16),
    chica: !!v.getUint8(g + D.genero),
    idioma: v.getUint8(g + D.genero + IDIOMA),
    juego: v.getUint8(g + D.genero + JUEGO)
  }
  if (!CODIGO_JUEGO[juego].includes(entrenador.juego)) throw new Error(t('No reconozco la versión del juego de esta partida: no se toca nada.', 'I do not recognise the game version of this save: nothing was touched.'))
  return entrenador
}

/**
 * Mete los huevos en los primeros huecos libres desde la caja «desdeCaja» (0–17).
 * tablas: las de leerPartidaGen4 (para la codificación del mote).
 * Devuelve { buffer (copia nueva, con el pie de DeSmuME si lo tenía), colocados: [{ caja, hueco, indice }] }.
 */
export const meterHuevos = (buffer, huevos, tablas, { desdeCaja = 0, fecha = new Date() } = {}) => {
  const copia = new Uint8Array(buffer.slice(0))
  const { v, b, pc, tamPC, juego } = abrir(copia.buffer)
  const entrenador = entrenadorDe(copia.buffer)
  const nombreHuevo = codificarTexto(NOMBRE_HUEVO[entrenador.idioma] || NOMBRE_HUEVO[2], tablas.caracteres)
  if (!nombreHuevo) throw new Error(t('No sé escribir el nombre del huevo en el idioma de esta partida.', 'I cannot write the egg name in the language of this save.'))
  const libres = huecosLibres(copia.buffer).filter((h) => h.caja >= desdeCaja)
  if (libres.length < huevos.length) throw new Error(t(`Solo hay ${libres.length} huecos libres desde esa caja y son ${huevos.length} huevos.`, `There are only ${libres.length} free slots from that box and there are ${huevos.length} eggs.`))

  const colocados = huevos.map((h, indice) => {
    const donde = libres[indice]
    const { bytes, personalidad } = crearHuevo(h, entrenador, nombreHuevo, fecha)
    b.set(bytes, sitio(pc, donde.caja * HUECOS + donde.hueco, juego))
    return { ...donde, indice, personalidad }
  })
  const hgss = juego === 'hgss'
  if (hgss) {
    const marcas = colocados.reduce((m, c) => m | (1 << c.caja), v.getUint32(pc.o + CAJAS_CAMBIADAS, true))
    v.setUint32(pc.o + CAJAS_CAMBIADAS, marcas >>> 0, true)
  }
  const pie = pc.o + tamPC - (hgss ? PIE_HGSS : PIE)
  v.setUint16(pie + (hgss ? 0x0e : 0x12), crc16(b, pc.o, pie), true)

  // Comprobación: la partida se vuelve a abrir y cada huevo tiene que estar donde se puso
  const nueva = abrir(copia.buffer)
  if (nueva.pc.o !== pc.o) throw new Error(t('La comprobación de la partida ha fallado: no se guarda nada.', 'The save check failed: nothing was saved.'))
  for (const c of colocados) {
    const h = leerHueco(nueva.v, sitio(nueva.pc, c.caja * HUECOS + c.hueco, juego))
    const huevo = h.bueno && !!((h.datos.getUint32(h.B + 0x10, true) >>> 30) & 1)
    if (!huevo || h.personalidad !== c.personalidad || h.datos.getUint16(h.A, true) !== huevos[c.indice].numero)
      throw new Error(t('La comprobación del huevo escrito ha fallado: no se guarda nada.', 'The check of the written egg failed: nothing was saved.'))
  }
  return { buffer: copia.buffer, colocados }
}
