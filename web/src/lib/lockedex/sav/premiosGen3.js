// Premios de la ruleta por medalla en una partida de 3.ª gen: objetos al PC y cambios en un Pokémon (naturaleza,
// variocolor, habilidad, IV, un movimiento o curarlo). Como en evolucionGen3.js: se trabaja sobre una copia, en la
// ranura más reciente, se recalculan las sumas y se vuelve a leer antes de dar el resultado.
import { t } from '../idioma.js'
import { TAM_SECCION, ORDENES, leerSecciones, sumaSeccion, tamanoDeSeccion } from './gen3.js'
import { juntarPC, repartirPC, juegoDelSav } from './huevosGen3.js'
import { descifrar, cifrar, buscarEnSav, estadisticaGen3 } from './evolucionGen3.js'
import { nuevaPersonalidad } from './personalidad.js'

const EQUIPO = { rfvh: 0x34, rz: 0x234, esmeralda: 0x234 }
// Los objetos del PC, en SaveBlock1 (la sección 1), sin cifrar: { objeto, cantidad } (pret, include/global.h)
const PC_OBJETOS = { rfvh: { o: 0x298, n: 30 }, rz: { o: 0x498, n: 50 }, esmeralda: { o: 0x498, n: 50 } }
const STATS = ['hp', 'atk', 'def', 'spe', 'spa', 'spd']

const mal = () => new Error(t('La partida no cuadra con su comprobación: no se toca nada.', 'The save does not match its checksum: nothing is touched.'))

const abrir = (buffer) => {
  const bytes = new Uint8Array(buffer.slice(0))
  const secciones = leerSecciones(bytes.buffer, { estricto: true })
  if (!secciones) throw mal()
  return { bytes, v: new DataView(bytes.buffer), secciones, juego: juegoDelSav(bytes.buffer) }
}
const sumar = (v, o) => {
  const n = tamanoDeSeccion(v, o)
  if (!n) throw mal()
  return () => v.setUint16(o + TAM_SECCION - 0x0a, sumaSeccion(v, o, n), true)
}

/** Deja `cantidad` unidades del objeto en el PC del jugador. Devuelve { buffer } */
export const darObjetoGen3 = (buffer, id, cantidad = 1) => {
  const { bytes, v, secciones, juego } = abrir(buffer)
  const s1 = secciones[1]
  const sellar = sumar(v, s1)
  const { o, n } = PC_OBJETOS[juego]
  const huecos = Array.from({ length: n }, (_, i) => s1 + o + i * 4)
  const donde = huecos.find((h) => v.getUint16(h, true) === id && v.getUint16(h + 2, true) + cantidad <= 999) ?? huecos.find((h) => !v.getUint16(h, true) || !v.getUint16(h + 2, true))
  if (donde === undefined) throw new Error(t('El PC de objetos está lleno.', 'The item PC is full.'))
  const habia = v.getUint16(donde, true) === id ? v.getUint16(donde + 2, true) : 0
  v.setUint16(donde, id, true)
  v.setUint16(donde + 2, habia + cantidad, true)
  sellar()
  if (!tamanoDeSeccion(v, s1)) throw mal()
  return { buffer: bytes.buffer }
}

/**
 * Cambia un Pokémon. pedido: { personalidad, idEntrenador, naturaleza?, variocolor?, habilidadSlot? (0 o 1),
 * perfectos? (estadísticas a 31), movimiento? { hueco, id, pp }, curar?, quitarObjeto?, proporcion, umbral, base }
 * Devuelve { buffer, personalidad (la nueva, si ha cambiado) }
 */
export const cambiarPokemonGen3 = (buffer, pedido) => {
  const { bytes, v, secciones, juego } = abrir(buffer)
  const donde = buscarEnSav(bytes.buffer, pedido.personalidad, pedido.idEntrenador)
  if (!donde) throw new Error(t('Ese Pokémon ya no está en la partida.', 'That Pokémon is no longer in the save.'))
  const enEquipo = 'equipo' in donde
  const sellar = enEquipo ? sumar(v, secciones[1]) : null
  if (!enEquipo) for (let i = 5; i < 14; i++) if (!tamanoDeSeccion(v, secciones[i])) throw mal()
  const pc = enEquipo ? null : juntarPC(bytes, secciones)
  const vm = enEquipo ? v : new DataView(pc.buffer)
  const o = enEquipo ? secciones[1] + EQUIPO[juego] + 4 + donde.equipo * 100 : 4 + (donde.caja * 30 + donde.hueco) * 80
  let mon = descifrar(vm, o)
  if (!mon.sumaOk || ((mon.datos.getUint32(mon.m + 4, true) >>> 30) & 1)) throw mal()

  const ivsDe = () => STATS.map((k, i) => (mon.datos.getUint32(mon.m + 4, true) >>> (i * 5)) & 31)
  const antes = { pv: mon.pv, ivs: ivsDe() }
  let genes = mon.datos.getUint32(mon.m + 4, true)
  for (const k of pedido.perfectos || []) genes = (genes | (31 << (STATS.indexOf(k) * 5))) >>> 0
  if (pedido.habilidadSlot !== undefined) genes = ((genes & 0x7fffffff) | (pedido.habilidadSlot << 31)) >>> 0
  mon.datos.setUint32(mon.m + 4, genes, true)
  if (pedido.movimiento) {
    const { hueco, id, pp } = pedido.movimiento
    mon.datos.setUint16(mon.a + hueco * 2, id, true)
    mon.datos.setUint8(mon.a + 8 + hueco, pp)
    // los «Más PP» eran del movimiento de antes
    mon.datos.setUint8(mon.g + 8, mon.datos.getUint8(mon.g + 8) & ~(3 << (hueco * 2)))
  }
  if (pedido.quitarObjeto) mon.datos.setUint16(mon.g + 2, 0, true)

  // Personalidad nueva: cambia la clave del cifrado y el orden de las cuatro partes
  let pv = mon.pv
  if (pedido.variocolor || (pedido.naturaleza !== undefined && pedido.naturaleza !== mon.pv % 25)) {
    pv = nuevaPersonalidad({ pv: mon.pv, id32: pedido.idEntrenador >>> 0, naturaleza: pedido.naturaleza, variocolor: pedido.variocolor, proporcion: pedido.proporcion, umbral: pedido.umbral })
    const datos = new Uint8Array(48)
    const orden = ORDENES[pv % 24]
    for (const [letra, ini] of [['G', mon.g], ['A', mon.a], ['E', mon.e], ['M', mon.m]]) datos.set(new Uint8Array(mon.datos.buffer, ini, 12), orden.indexOf(letra) * 12)
    vm.setUint32(o, pv, true)
    mon = { ...mon, pv, clave: (pv ^ vm.getUint32(o + 4, true)) >>> 0, datos: new DataView(datos.buffer) }
  }
  cifrar(vm, o, mon)

  if (enEquipo) {
    mon = descifrar(vm, o)
    const nivel = v.getUint8(o + 0x54)
    const evs = STATS.map((k, i) => mon.datos.getUint8(mon.e + i))
    const ivs = STATS.map((k, i) => (mon.datos.getUint32(mon.m + 4, true) >>> (i * 5)) & 31)
    const guardadas = STATS.map((k, i) => v.getUint16(o + 0x58 + i * 2, true))
    // solo si las guardadas salen de las bases conocidas (en otra ROM, el juego las pone al día al pasar por el PC)
    const cuadra = pedido.base && STATS.every((k, i) => guardadas[i] >= estadisticaGen3(k, pedido.base[k], antes.ivs[i], 0, nivel, antes.pv) && guardadas[i] <= estadisticaGen3(k, pedido.base[k], antes.ivs[i], evs[i], nivel, antes.pv))
    if (cuadra) {
      const nuevas = STATS.map((k, i) => estadisticaGen3(k, pedido.base[k], ivs[i], evs[i], nivel, pv))
      const ps = v.getUint16(o + 0x56, true)
      if (ps > 0) v.setUint16(o + 0x56, Math.max(1, ps + nuevas[0] - guardadas[0]), true)
      nuevas.forEach((x, i) => v.setUint16(o + 0x58 + i * 2, x, true))
    }
    if (pedido.curar) {
      v.setUint32(o + 0x50, 0, true)
      v.setUint16(o + 0x56, v.getUint16(o + 0x58, true), true)
    }
    sellar()
  } else repartirPC(bytes, secciones, pc)

  const ahora = buscarEnSav(bytes.buffer, pv, pedido.idEntrenador)
  if (!ahora) throw mal()
  const vm2 = enEquipo ? v : new DataView(juntarPC(bytes, leerSecciones(bytes.buffer)).buffer)
  if (!descifrar(vm2, o).sumaOk) throw mal()
  return { buffer: bytes.buffer, personalidad: pv }
}
