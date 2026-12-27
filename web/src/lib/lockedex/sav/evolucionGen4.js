// Evolucionar un Pokémon en una partida de Diamante, Perla, Platino, HeartGold o SoulSilver, como lo hace el juego (pret/pokeplatinum,
// src/evolution.c y src/pokemon.c; Pokédex de pret/pokediamond, arm9/src/pokedex.c, y de include/pokedex.h
// de pokeplatinum: la misma estructura en otra posición):
//  · especie nueva; si evoluciona con un objeto equipado, el objeto se gasta;
//  · habilidad: la 1.ª o la 2.ª de la nueva especie según el bit bajo de la personalidad (CalcAbility);
//  · en el equipo, estadísticas recalculadas con los EVs de ahora y los PS actuales suben lo que suben los máximos;
//  · si no tiene mote (bit 31 de los IVs), el nombre de la nueva especie;
//  · Pokédex: capturado y visto, y el sexo visto (SetSeenCaughtGender / SetSeenGender).
// Se cambia el bloque general más reciente (y el del PC si está en una caja) con su CRC, y se vuelve a leer.
// HeartGold y SoulSilver: otro pie de bloque, las cajas con relleno y la marca de caja cambiada (pret/pokeheartgold);
// su Pokédex es la misma estructura y se busca por su firma.
import { t } from '../idioma.js'
import { GENERAL, ORDENES_DS, crc16, descifrar, datosCartucho, bloquesBuenos, juegoDeDS, leerPartidaGen4 } from './gen4.js'
import { sitio as sitioDeCaja } from './huevosGen4.js'

const TAM_CAJA_MON = 136
const TAM_EQUIPO_MON = 236
// Posición de la Pokédex en el bloque general; empieza por 0xBEEFCAFE
const POKEDEX = { dp: 0x12dc, pt: 0x1328 }
const FIRMA_POKEDEX = 0xbeefcafe
// HeartGold solo vuelve a guardar las cajas marcadas aquí (bloque del PC)
const CAJAS_CAMBIADAS = 0x12004
const CAPTURADO = 0x04
const VISTO = 0x44
const SEXO_1 = 0x84
const SEXO_2 = 0xc4
const STATS = ['hp', 'atk', 'def', 'spe', 'spa', 'spd'] // orden del juego (y de `b` en gen4.json)
// Idiomas en los que el nombre de la especie es el inglés (en francés y alemán es otro)
const NOMBRE_INGLES = [2, 4, 7] // inglés, italiano, español

const cifrar = (datos, semilla) => descifrar(new DataView(datos.buffer, datos.byteOffset, datos.byteLength), 0, datos.byteLength, semilla)
const suma16 = (d) => {
  let s = 0
  for (let i = 0; i < d.byteLength; i += 2) s = (s + d.getUint16(i, true)) & 0xffff
  return s
}

// Estadística de la 4.ª gen (Pokemon_CalcStats): la misma fórmula que en la 3.ª
const estadistica = (k, base, iv, ev, nivel, pv) => {
  const x = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * nivel) / 100)
  if (k === 'hp') return base === 1 ? 1 : x + nivel + 10
  const n = pv % 25
  const i = STATS.indexOf(k) - 1
  const sube = Math.floor(n / 5) === i && n % 5 !== i
  const baja = n % 5 === i && Math.floor(n / 5) !== i
  return Math.floor(((x + 5) * (sube ? 110 : baja ? 90 : 100)) / 100)
}

/** Nombre en la codificación de la 4.ª gen (11 caracteres como mucho) o null */
export const codificarNombreDS = (texto, caracteres) => {
  const inversa = {}
  for (const [k, c] of Object.entries(caracteres || {})) if (!(c in inversa)) inversa[c] = +k
  const out = []
  for (const c of String(texto || '').toUpperCase()) {
    if (!(c in inversa)) return null
    out.push(inversa[c])
  }
  return out.length && out.length <= 10 ? out : null
}

/**
 * pedido: { personalidad, idEntrenador, de, a (números nacionales), objeto (id de la 4.ª gen que tiene que
 * llevar y se gasta, o null), nombreA (codificarNombreDS), habilidadesA ([1.ª, 2.ª] por número),
 * baseDe, baseA ([PS, At, Def, Vel, AtE, DfE]) }. tablas: las de leerPartidaGen4 (para comprobar al final).
 */
export const evolucionarEnSavDS = (buffer, pedido, tablas) => {
  const copia = new Uint8Array(buffer.slice(0))
  const juego = juegoDeDS(copia.buffer)
  const D = GENERAL[juego]
  if (!D) throw new Error(t('No reconozco esta partida de DS: no se toca nada.', 'I don\'t recognise this DS save: nothing is touched.'))
  const hgss = juego === 'hgss'
  const b = datosCartucho(copia.buffer)
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const { g, pc, tamGeneral, tamPC } = bloquesBuenos(b, v, juego)

  // Buscar el Pokémon: la personalidad está a la vista; el ID del entrenador, cifrado en el bloque A
  const huecos = []
  const tam = Math.min(6, v.getUint32(g + D.tamEquipo, true))
  for (let i = 0; i < tam; i++) huecos.push({ o: g + D.equipo + i * TAM_EQUIPO_MON, equipo: i })
  if (pc) for (let i = 0; i < 18 * 30; i++) huecos.push({ o: sitioDeCaja(pc, i, juego), caja: Math.floor(i / 30), hueco: i % 30 })
  let sitio = null
  let d = null
  let orden = null
  for (const h of huecos) {
    if (v.getUint32(h.o, true) !== pedido.personalidad >>> 0) continue
    const datos = descifrar(v, h.o + 8, 128, v.getUint16(h.o + 6, true))
    const ord = ORDENES_DS[((pedido.personalidad >>> 13) & 31) % 24]
    if (datos.getUint32(ord.indexOf('A') * 32 + 4, true) !== pedido.idEntrenador >>> 0) continue
    sitio = h
    d = datos
    orden = ord
    break
  }
  if (!sitio) throw new Error(t('Ese Pokémon ya no está en la partida (¿lo has liberado o cambiado?).', 'That Pokémon is no longer in the save (did you release or trade it?).'))
  const o = sitio.o
  if (suma16(d) !== v.getUint16(o + 6, true) || v.getUint16(o + 4, true) & 0x4) throw new Error(t('Los datos de ese Pokémon no cuadran con su suma de verificación: no se toca nada.', 'That Pokémon\'s data does not match its checksum: nothing is touched.'))
  const A = orden.indexOf('A') * 32, B = orden.indexOf('B') * 32, C = orden.indexOf('C') * 32
  const genes = d.getUint32(B + 0x10, true)
  if ((genes >>> 30) & 1) throw new Error(t('Ese Pokémon es un huevo.', 'That Pokémon is an Egg.'))
  if (d.getUint16(A, true) !== pedido.de) throw new Error(t('Ese Pokémon ya no es de la especie que se iba a evolucionar (¿ha evolucionado ya?).', 'That Pokémon is no longer the species that was going to evolve (did it evolve already?).'))
  if (pedido.objeto && d.getUint16(A + 2, true) !== pedido.objeto) throw new Error(t('Ese Pokémon ya no lleva equipado el objeto que hace falta.', 'That Pokémon is no longer holding the required item.'))

  // Los bloques que se van a tocar tienen que estar bien antes de empezar
  const pie = (inicio, tamano) => inicio + tamano - (hgss ? 0x10 : 0x14)
  const CRC = hgss ? 0x0e : 0x12
  const crcBien = (inicio, tamano) => crc16(b, inicio, pie(inicio, tamano)) === v.getUint16(pie(inicio, tamano) + CRC, true)
  if (!crcBien(g, tamGeneral) || (sitio.caja !== undefined && !crcBien(pc.o, tamPC))) throw new Error(t('La partida no cuadra con su comprobación: no se toca nada.', 'The save does not match its checksum: nothing is touched.'))
  let dex = g + POKEDEX[juego]
  if (hgss) {
    const firmas = []
    for (let o2 = g; o2 < g + tamGeneral - 0x100; o2 += 4) if (v.getUint32(o2, true) === FIRMA_POKEDEX) firmas.push(o2)
    // una sola, y con la especie de antes ya capturada: si no, no es la Pokédex
    const x = pedido.de - 1
    dex = firmas.length === 1 && b[firmas[0] + CAPTURADO + (x >> 3)] & (1 << (x & 7)) ? firmas[0] : null
  }
  if (dex === null || v.getUint32(dex, true) !== FIRMA_POKEDEX) throw new Error(t('No encuentro la Pokédex en la partida: no se toca nada.', 'I can\'t find the Pokédex in the save: nothing is touched.'))

  // Especie, objeto, habilidad y nombre
  d.setUint16(A, pedido.a, true)
  if (pedido.objeto) d.setUint16(A + 2, 0, true)
  const [h1, h2] = pedido.habilidadesA || []
  if (h1) d.setUint8(A + 0x0d, h2 && pedido.personalidad & 1 ? h2 : h1)
  let nombre = false
  if (!((genes >>> 31) & 1) && pedido.nombreA && NOMBRE_INGLES.includes(d.getUint8(A + 0x0f))) {
    for (let i = 0; i < 11; i++) d.setUint16(C + i * 2, i < pedido.nombreA.length ? pedido.nombreA[i] : 0xffff, true)
    nombre = true
  }
  const suma = suma16(d)
  v.setUint16(o + 6, suma, true)
  const cifrado = cifrar(new Uint8Array(d.buffer), suma)
  for (let i = 0; i < 128; i += 2) v.setUint16(o + 8 + i, cifrado.getUint16(i, true), true)

  // Estadísticas (equipo): las guardadas tienen que salir de las bases de antes (entre sin EVs y con los de
  // ahora, que el juego solo recalcula al subir de nivel); si no, se dejan y el juego las pone al día luego
  let estadisticas = null
  if (sitio.equipo !== undefined) {
    estadisticas = 'pendientes'
    const e = descifrar(v, o + 0x88, 100, pedido.personalidad)
    const nivel = e.getUint8(4)
    const E = A + 0x10
    const ivs = STATS.map((k, i) => (genes >>> (i * 5)) & 31)
    const evs = STATS.map((k, i) => d.getUint8(E + i))
    const guardadas = STATS.map((k, i) => e.getUint16(8 + i * 2, true))
    const cuadra =
      pedido.baseDe &&
      pedido.baseA &&
      nivel >= 1 &&
      nivel <= 100 &&
      STATS.every((k, i) => {
        const min = estadistica(k, pedido.baseDe[i], ivs[i], 0, nivel, pedido.personalidad)
        const max = estadistica(k, pedido.baseDe[i], ivs[i], evs[i], nivel, pedido.personalidad)
        return guardadas[i] >= min && guardadas[i] <= max
      })
    if (cuadra) {
      const nuevas = STATS.map((k, i) => estadistica(k, pedido.baseA[i], ivs[i], evs[i], nivel, pedido.personalidad))
      const ps = e.getUint16(6, true)
      if (ps !== 0) e.setUint16(6, ps + nuevas[0] - guardadas[0], true)
      nuevas.forEach((x, i) => e.setUint16(8 + i * 2, x, true))
      const ext = cifrar(new Uint8Array(e.buffer), pedido.personalidad)
      for (let i = 0; i < 100; i += 2) v.setUint16(o + 0x88 + i, ext.getUint16(i, true), true)
      estadisticas = 'nuevas'
    }
  }

  // Pokédex: capturado y visto; el sexo como al capturarlo (sin sexo cuenta como macho)
  const n = pedido.a - 1
  const byte = n >> 3
  const bit = 1 << (n & 7)
  const sexo = d.getUint8(B + 0x18) & 0x2 && !(d.getUint8(B + 0x18) & 0x4) ? 1 : 0
  const poner = (off, valor) => (b[dex + off + byte] = (b[dex + off + byte] & ~bit) | (valor ? bit : 0))
  if (!(b[dex + VISTO + byte] & bit)) {
    poner(SEXO_2, sexo)
    poner(SEXO_1, sexo)
  } else if (((b[dex + SEXO_1 + byte] & bit) ? 1 : 0) !== sexo) poner(SEXO_2, sexo)
  b[dex + CAPTURADO + byte] |= bit
  b[dex + VISTO + byte] |= bit

  if (hgss && sitio.caja !== undefined) v.setUint32(pc.o + CAJAS_CAMBIADAS, (v.getUint32(pc.o + CAJAS_CAMBIADAS, true) | (1 << sitio.caja)) >>> 0, true)

  // CRC de los bloques tocados
  v.setUint16(pie(g, tamGeneral) + CRC, crc16(b, g, pie(g, tamGeneral)), true)
  if (sitio.caja !== undefined) v.setUint16(pie(pc.o, tamPC) + CRC, crc16(b, pc.o, pie(pc.o, tamPC)), true)

  // Comprobación: se vuelve a leer la partida entera y tiene que salir de la nueva especie
  const leido = leerPartidaGen4(copia.buffer, tablas)
  const ahora = [...leido.equipo, ...leido.cajas].find((p) => p.pv === pedido.personalidad >>> 0 && p.otid === pedido.idEntrenador >>> 0)
  if (ahora?.numero !== pedido.a) throw new Error(t('La comprobación de la partida ha fallado: no se guarda nada.', 'The save check failed: nothing is saved.'))
  return { buffer: copia.buffer, juego, mote: nombre, estadisticas, objetoGastado: !!pedido.objeto, ahora }
}
