// Premios de la ruleta por medalla en una partida de 4.ª gen (Diamante, Perla, Platino, HeartGold y SoulSilver):
// objetos a la mochila y cambios en un Pokémon. Como en evolucionGen4.js: sobre una copia, en los bloques más
// recientes, con su CRC, y se vuelve a leer.
import { t } from '../idioma.js'
import { GENERAL, ORDENES_DS, crc16, descifrar } from './gen4.js'
import { abrir, sitio, leerHueco } from './huevosGen4.js'
import { nuevaPersonalidad } from './personalidad.js'

// La mochila, en el bloque general: cada bolsillo son huecos { objeto, cantidad } de 2 bytes cada uno (pret,
// bag.h: objetos, clave, MT, cartas, medicinas, bayas, balls y combate, seguidos tras el equipo; HeartGold tiene
// 24 huecos de balls en vez de 15)
export const BOLSILLOS = {
  dp: { objetos: [0x624, 165], mt: [0x980, 100], medicinas: [0xb40, 40], bayas: [0xbe0, 64], balls: [0xce0, 15], combate: [0xd1c, 30] },
  pt: { objetos: [0x630, 165], mt: [0x98c, 100], medicinas: [0xb4c, 40], bayas: [0xbec, 64], balls: [0xcec, 15], combate: [0xd28, 30] },
  hgss: { objetos: [0x644, 165], mt: [0x9a0, 101], medicinas: [0xb64, 40], bayas: [0xc04, 64], balls: [0xd04, 24], combate: [0xd64, 30] }
}
const EQUIPO_MON = 236
const CAJAS_CAMBIADAS = 0x12004
const STATS = ['hp', 'atk', 'def', 'spe', 'spa', 'spd']

const mal = () => new Error(t('La partida no cuadra con su comprobación: no se toca nada.', 'The save does not match its checksum: nothing is touched.'))

const abrirCopia = (buffer) => {
  const copia = new Uint8Array(buffer.slice(0))
  const s = abrir(copia.buffer, { todos: true })
  const hgss = s.juego === 'hgss'
  const pie = (o, n) => o + n - (hgss ? 0x10 : 0x14)
  const crc = hgss ? 0x0e : 0x12
  const bien = (o, n) => crc16(s.b, o, pie(o, n)) === s.v.getUint16(pie(o, n) + crc, true)
  const sellar = (o, n) => s.v.setUint16(pie(o, n) + crc, crc16(s.b, o, pie(o, n)), true)
  return { ...s, copia, bien, sellar }
}

// El bolsillo de cada objeto (fieldPocket en pret/pokeheartgold, item_data.csv): en otro, el juego no lo encuentra
const TRAMOS = [[1, 16, 'balls'], [17, 54, 'medicinas'], [55, 67, 'combate'], [149, 212, 'bayas'], [328, 427, 'mt'], [492, 500, 'balls']]
export const bolsilloDe = (id) => TRAMOS.find(([a, b]) => id >= a && id <= b)?.[2] || 'objetos'

export const darObjetoGen4 = (buffer, id, cantidad = 1) => {
  const { v, g, tamGeneral, juego, copia, bien, sellar } = abrirCopia(buffer)
  if (!bien(g, tamGeneral)) throw mal()
  const [ini, n] = BOLSILLOS[juego][bolsilloDe(id)]
  const huecos = Array.from({ length: n }, (_, i) => g + ini + i * 4)
  const donde = huecos.find((h) => v.getUint16(h, true) === id) ?? huecos.find((h) => !v.getUint16(h, true))
  if (donde === undefined) throw new Error(t('No cabe en la mochila.', 'It does not fit in the bag.'))
  const habia = v.getUint16(donde, true) === id ? v.getUint16(donde + 2, true) : 0
  v.setUint16(donde, id, true)
  v.setUint16(donde + 2, Math.min(bolsilloDe(id) === 'mt' ? 99 : 999, habia + cantidad), true)
  sellar(g, tamGeneral)
  return { buffer: copia.buffer }
}

const estadistica = (i, base, iv, ev, nivel, pv) => {
  const x = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * nivel) / 100)
  if (i === 0) return base === 1 ? 1 : x + nivel + 10
  const n = pv % 25
  const sube = Math.floor(n / 5) === i - 1 && n % 5 !== i - 1
  const baja = n % 5 === i - 1 && Math.floor(n / 5) !== i - 1
  return Math.floor(((x + 5) * (sube ? 110 : baja ? 90 : 100)) / 100)
}
const suma16 = (d) => {
  let s = 0
  for (let i = 0; i < d.byteLength; i += 2) s = (s + d.getUint16(i, true)) & 0xffff
  return s
}

/** Como cambiarPokemonGen3, con habilidad (su número) en vez de hueco y las bases [PS, At, Def, Vel, AtE, DfE] */
export const cambiarPokemonGen4 = (buffer, pedido) => {
  const { v, g, pc, tamGeneral, tamPC, juego, copia, bien, sellar } = abrirCopia(buffer)
  const D = GENERAL[juego]
  const huecos = []
  for (let i = 0; i < Math.min(6, v.getUint32(g + D.tamEquipo, true)); i++) huecos.push({ o: g + D.equipo + i * EQUIPO_MON, equipo: true })
  for (let i = 0; i < 540; i++) huecos.push({ o: sitio(pc, i, juego), caja: Math.floor(i / 30) })
  let lugar = null
  let mon = null
  for (const h of huecos) {
    if (v.getUint32(h.o, true) !== pedido.personalidad >>> 0) continue
    const m = leerHueco(v, h.o)
    if (m.vacio || !m.bueno || m.datos.getUint32(m.A + 4, true) !== pedido.idEntrenador >>> 0) continue
    lugar = h
    mon = m
    break
  }
  if (!lugar) throw new Error(t('Ese Pokémon ya no está en la partida.', 'That Pokémon is no longer in the save.'))
  const [bloque, tam] = lugar.equipo ? [g, tamGeneral] : [pc.o, tamPC]
  if (!bien(bloque, tam)) throw mal()
  const o = lugar.o
  const d = mon.datos
  if ((d.getUint32(mon.B + 0x10, true) >>> 30) & 1) throw mal()

  const ivsDe = () => STATS.map((k, i) => (d.getUint32(mon.B + 0x10, true) >>> (i * 5)) & 31)
  const antes = ivsDe()
  let genes = d.getUint32(mon.B + 0x10, true)
  for (const k of pedido.perfectos || []) genes = (genes | (31 << (STATS.indexOf(k) * 5))) >>> 0
  d.setUint32(mon.B + 0x10, genes, true)
  if (pedido.habilidad) d.setUint8(mon.A + 0x0d, pedido.habilidad)
  if (pedido.movimiento) {
    const { hueco, id, pp } = pedido.movimiento
    d.setUint16(mon.B + hueco * 2, id, true)
    d.setUint8(mon.B + 8 + hueco, pp)
    d.setUint8(mon.B + 12 + hueco, 0)
  }
  if (pedido.quitarObjeto) d.setUint16(mon.A + 2, 0, true)

  // la parte del equipo (nivel, PS y estadísticas) va cifrada con la personalidad: se abre con la de antes
  const extra = lugar.equipo ? descifrar(v, o + 0x88, 100, pedido.personalidad >>> 0) : null
  let pv = pedido.personalidad >>> 0
  let datos = d
  if (pedido.variocolor || (pedido.naturaleza !== undefined && pedido.naturaleza !== pv % 25)) {
    pv = nuevaPersonalidad({ pv, id32: pedido.idEntrenador >>> 0, naturaleza: pedido.naturaleza, variocolor: pedido.variocolor, proporcion: pedido.proporcion, umbral: pedido.umbral })
    // otra personalidad, otro orden de los cuatro bloques
    const nuevo = new Uint8Array(128)
    const orden = ORDENES_DS[((pv >>> 13) & 31) % 24]
    for (const [letra, ini] of [['A', mon.A], ['B', mon.B], ['C', mon.C], ['D', mon.D]]) nuevo.set(new Uint8Array(d.buffer, ini, 32), orden.indexOf(letra) * 32)
    datos = new DataView(nuevo.buffer)
    v.setUint32(o, pv, true)
  }
  const suma = suma16(datos)
  v.setUint16(o + 6, suma, true)
  const cifrado = descifrar(datos, 0, 128, suma)
  for (let i = 0; i < 128; i += 2) v.setUint16(o + 8 + i, cifrado.getUint16(i, true), true)

  if (extra) {
    const orden = ORDENES_DS[((pv >>> 13) & 31) % 24]
    const A = orden.indexOf('A') * 32
    const B = orden.indexOf('B') * 32
    const nivel = extra.getUint8(4)
    const evs = STATS.map((k, i) => datos.getUint8(A + 0x10 + i))
    const ivs = STATS.map((k, i) => (datos.getUint32(B + 0x10, true) >>> (i * 5)) & 31)
    const guardadas = STATS.map((k, i) => extra.getUint16(8 + i * 2, true))
    const vieja = pedido.personalidad >>> 0
    const cuadra = pedido.base && STATS.every((k, i) => guardadas[i] >= estadistica(i, pedido.base[i], antes[i], 0, nivel, vieja) && guardadas[i] <= estadistica(i, pedido.base[i], antes[i], evs[i], nivel, vieja))
    if (cuadra) {
      const nuevas = STATS.map((k, i) => estadistica(i, pedido.base[i], ivs[i], evs[i], nivel, pv))
      const ps = extra.getUint16(6, true)
      if (ps > 0) extra.setUint16(6, Math.max(1, ps + nuevas[0] - guardadas[0]), true)
      nuevas.forEach((x, i) => extra.setUint16(8 + i * 2, x, true))
    }
    if (pedido.curar) {
      extra.setUint32(0, 0, true)
      extra.setUint16(6, extra.getUint16(8, true), true)
    }
    const ext = descifrar(extra, 0, 100, pv)
    for (let i = 0; i < 100; i += 2) v.setUint16(o + 0x88 + i, ext.getUint16(i, true), true)
  } else if (juego === 'hgss') {
    // HeartGold solo reescribe las cajas marcadas como cambiadas (huevosGen4.js)
    v.setUint32(pc.o + CAJAS_CAMBIADAS, (v.getUint32(pc.o + CAJAS_CAMBIADAS, true) | (1 << lugar.caja)) >>> 0, true)
  }
  sellar(bloque, tam)

  const leido = leerHueco(v, o)
  if (!leido.bueno || leido.personalidad !== pv || !bien(bloque, tam)) throw mal()
  return { buffer: copia.buffer, personalidad: pv }
}
