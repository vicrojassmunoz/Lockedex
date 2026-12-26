// Evolucionar un Pokémon en una partida de 3.ª generación, como lo haría el juego al intercambiarlo
// (regla «Evoluciones por intercambio desde el .sav»).
//
// Lo que hace el juego al evolucionar (pret/pokeemerald y pokefirered, evolution_scene.c) y lo que se hace
// aquí, en la ranura de guardado más reciente (la que carga el juego):
//  · cambia la especie; si evoluciona con un objeto equipado, el objeto se gasta;
//  · si el mote es el nombre de la especie, pasa a ser el de la nueva;
//  · en el equipo, recalcula las estadísticas (CalculateMonStats, con los EVs de ahora) y suma a los PS
//    actuales lo que crecen los PS máximos; en el PC no hay estadísticas guardadas (se calculan al sacarlo);
//  · marca la nueva especie como vista y capturada en la Pokédex (las tres copias de «vista»: en
//    RojoFuego/VerdeHoja, si no coinciden, el juego borra la entrada).
// Luego cifra el Pokémon con su suma, recalcula la suma de cada sección tocada y lo vuelve a leer para
// comprobarlo. Si algo no cuadra, lanza un error y no devuelve nada que escribir.
import { t } from '../idioma.js'
import { TAM_SECCION, ORDENES, leerSecciones, sumaSeccion, tamanoDeSeccion } from './gen3.js'
import { juntarPC, repartirPC } from './huevosGen3.js'

const DATOS_SECCION = 3968
const TAM_BOX_MON = 80
const TAM_PARTY_MON = 100
const IDIOMA_JAPONES = 1
// Equipo dentro de SaveBlock1 (número de Pokémon y luego los 6 de 100 bytes)
const EQUIPO = { rfvh: 0x34, rz: 0x234, esmeralda: 0x234 }
// Pokédex: «capturado» y «visto» en SaveBlock2, y las otras dos copias de «visto» en SaveBlock1
const DEX_CAPTURADO = 0x28
const DEX_VISTO = 0x5c
const VISTOS_SB1 = { rfvh: [0x5f8, 0x3a18], esmeralda: [0x988, 0x3b24], rz: [0x938, 0x3a8c] }
// Orden de las estadísticas en el juego, el de los IVs, EVs y estadísticas del equipo
const STATS = ['hp', 'atk', 'def', 'spe', 'spa', 'spd']

/** Nombre en la codificación del juego (10 bytes como mucho), o null si tiene letras que no existen en él */
export const codificarNombre = (texto, caracteres) => {
  const inversa = {}
  for (const [b, c] of Object.entries(caracteres || {})) if (!(c in inversa)) inversa[c] = +b
  const out = []
  for (const c of String(texto || '').toUpperCase().replace(/[’']/g, "'")) {
    if (!(c in inversa)) return null
    out.push(inversa[c])
  }
  return out.length && out.length <= 10 ? Uint8Array.from(out) : null
}

export const descifrar = (v, o) => {
  const pv = v.getUint32(o, true)
  const clave = (pv ^ v.getUint32(o + 4, true)) >>> 0
  const datos = new DataView(new ArrayBuffer(48))
  for (let k = 0; k < 48; k += 4) datos.setUint32(k, (v.getUint32(o + 0x20 + k, true) ^ clave) >>> 0, true)
  let suma = 0
  for (let k = 0; k < 48; k += 2) suma = (suma + datos.getUint16(k, true)) & 0xffff
  const orden = ORDENES[pv % 24]
  const sub = (l) => orden.indexOf(l) * 12
  return { pv, clave, datos, sumaOk: suma === v.getUint16(o + 0x1c, true), g: sub('G'), a: sub('A'), e: sub('E'), m: sub('M') }
}
export const cifrar = (v, o, { clave, datos }) => {
  let suma = 0
  for (let k = 0; k < 48; k += 2) suma = (suma + datos.getUint16(k, true)) & 0xffff
  v.setUint16(o + 0x1c, suma, true)
  for (let k = 0; k < 48; k += 4) v.setUint32(o + 0x20 + k, (datos.getUint32(k, true) ^ clave) >>> 0, true)
}

// Estadística de la 3.ª gen (CalculateMonStats): naturaleza = personalidad % 25, sube la n/5 y baja la n%5
// de [Ataque, Defensa, Velocidad, At. Esp., Def. Esp.]
export const estadisticaGen3 = (k, base, iv, ev, nivel, pv) => {
  const x = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * nivel) / 100)
  if (k === 'hp') return base === 1 ? 1 : x + nivel + 10
  const n = pv % 25
  const i = STATS.indexOf(k) - 1
  const sube = Math.floor(n / 5) === i && n % 5 !== i
  const baja = n % 5 === i && Math.floor(n / 5) !== i
  return Math.floor(((x + 5) * (sube ? 110 : baja ? 90 : 100)) / 100)
}

const genesYEsfuerzo = ({ datos, m, e }) => {
  const genes = datos.getUint32(m + 4, true)
  const ivs = {}
  const evs = {}
  STATS.forEach((k, i) => {
    ivs[k] = (genes >>> (i * 5)) & 31
    evs[k] = datos.getUint8(e + i)
  })
  return { ivs, evs }
}

/**
 * Dónde está un Pokémon en la partida (por su personalidad y su ID de entrenador):
 * { equipo: 0–5 } o { caja: 0–13, hueco: 0–29 }, o null
 */
export const buscarEnSav = (buffer, personalidad, idEntrenador) => {
  const secciones = leerSecciones(buffer)
  if (!secciones) return null
  const v = new DataView(buffer)
  const juego = juegoDe(v, secciones)
  const base = secciones[1] + EQUIPO[juego]
  const n = Math.min(6, v.getUint32(base, true))
  for (let i = 0; i < n; i++) {
    const o = base + 4 + i * TAM_PARTY_MON
    if (v.getUint32(o, true) === personalidad >>> 0 && v.getUint32(o + 4, true) === idEntrenador >>> 0) return { equipo: i }
  }
  const pc = juntarPC(new Uint8Array(buffer), secciones)
  const vpc = new DataView(pc.buffer)
  for (let c = 0; c < 14; c++)
    for (let h = 0; h < 30; h++) {
      const o = 4 + (c * 30 + h) * TAM_BOX_MON
      if (vpc.getUint32(o, true) === personalidad >>> 0 && vpc.getUint32(o + 4, true) === idEntrenador >>> 0) return { caja: c, hueco: h }
    }
  return null
}

const juegoDe = (v, secciones) => {
  const codigo = v.getUint32(secciones[0] + 0xac, true)
  return codigo === 1 ? 'rfvh' : codigo === 0 ? 'rz' : 'esmeralda'
}

/**
 * Evoluciona un Pokémon de la partida. Devuelve una copia nueva del .sav y lo que se ha hecho, o lanza un error.
 * pedido: {
 *   personalidad, idEntrenador: para encontrarlo (de 32 bits, los del propio Pokémon)
 *   de, a: especie interna de antes y de después
 *   numeroA: número de la Pokédex nacional de la nueva (para marcarla)
 *   objeto: id del objeto que tiene que llevar equipado y que se gasta (o null)
 *   moteDe, moteA: nombres de las dos especies en la codificación del juego (codificarNombre)
 *   baseDe, baseA: estadísticas base de la 3.ª gen de las dos especies ({ hp, atk, def, spa, spd, spe })
 * }
 */
export const evolucionarEnSav = (buffer, pedido) => {
  const bytes = new Uint8Array(buffer.slice(0))
  const v = new DataView(bytes.buffer)
  const secciones = leerSecciones(bytes.buffer, { estricto: true })
  if (!secciones) throw new Error(t('No parece una partida de Rubí, Zafiro, Esmeralda, RojoFuego o VerdeHoja.', 'This does not look like a Ruby, Sapphire, Emerald, FireRed or LeafGreen save.'))
  const juego = juegoDe(v, secciones)
  const donde = buscarEnSav(bytes.buffer, pedido.personalidad, pedido.idEntrenador)
  if (!donde) throw new Error(t('Ese Pokémon ya no está en la partida (¿lo has liberado o cambiado?).', 'That Pokémon is no longer in the save (did you release or trade it?).'))

  // Las secciones que se van a tocar tienen que estar bien antes de empezar
  const sb1 = (x) => ({ id: 1 + Math.floor(x / DATOS_SECCION), o: x % DATOS_SECCION })
  const dex = pedido.numeroA >= 1 && pedido.numeroA <= 386 ? pedido.numeroA - 1 : null
  const tocadas = new Set([0])
  if (dex !== null) for (const x of VISTOS_SB1[juego]) tocadas.add(sb1(x + (dex >> 3)).id)
  if ('equipo' in donde) tocadas.add(1)
  const tamanos = {}
  for (const id of tocadas) {
    tamanos[id] = tamanoDeSeccion(v, secciones[id])
    if (!tamanos[id]) throw new Error(t(`La sección ${id} de la partida no cuadra con su suma de verificación: no se toca nada.`, `Section ${id} of the save does not match its checksum: nothing is touched.`))
  }

  // El Pokémon: en el equipo, directamente en el .sav; en el PC, en el bloque de las secciones 5–13 juntas
  const enEquipo = 'equipo' in donde
  const pc = enEquipo ? null : juntarPC(bytes, secciones)
  const vm = enEquipo ? v : new DataView(pc.buffer)
  const o = enEquipo ? secciones[1] + EQUIPO[juego] + 4 + donde.equipo * TAM_PARTY_MON : 4 + (donde.caja * 30 + donde.hueco) * TAM_BOX_MON
  const mon = descifrar(vm, o)
  if (!mon.sumaOk) throw new Error(t('Los datos de ese Pokémon no cuadran con su suma de verificación: no se toca nada.', 'That Pokémon\'s data does not match its checksum: nothing is touched.'))
  if ((vm.getUint8(o + 0x13) & 0x07) !== 0x02 || ((mon.datos.getUint32(mon.m + 4, true) >>> 30) & 1)) throw new Error(t('Ese Pokémon es un huevo o está dañado.', 'That Pokémon is an Egg or is damaged.'))
  const especie = mon.datos.getUint16(mon.g, true)
  if (especie !== pedido.de) throw new Error(t('Ese Pokémon ya no es de la especie que se iba a evolucionar (¿ha evolucionado ya?).', 'That Pokémon is no longer the species that was going to evolve (did it evolve already?).'))
  const objeto = mon.datos.getUint16(mon.g + 2, true)
  if (pedido.objeto && objeto !== pedido.objeto) throw new Error(t('Ese Pokémon ya no lleva equipado el objeto que hace falta.', 'That Pokémon is no longer holding the required item.'))

  // Especie y objeto
  mon.datos.setUint16(mon.g, pedido.a, true)
  if (pedido.objeto) mon.datos.setUint16(mon.g + 2, 0, true)
  cifrar(vm, o, mon)

  // Mote: si es el nombre de la especie (y no es japonés, que se escribe con otras letras), el de la nueva
  let mote = false
  if (pedido.moteDe && pedido.moteA && vm.getUint8(o + 0x12) !== IDIOMA_JAPONES) {
    const actual = []
    for (let k = 0; k < 10 && vm.getUint8(o + 8 + k) !== 0xff; k++) actual.push(vm.getUint8(o + 8 + k))
    if (actual.length === pedido.moteDe.length && actual.every((b, k) => b === pedido.moteDe[k])) {
      for (let k = 0; k < 10; k++) vm.setUint8(o + 8 + k, k < pedido.moteA.length ? pedido.moteA[k] : 0xff)
      mote = true
    }
  }

  // Estadísticas (solo en el equipo). Primero se comprueba que las guardadas salen de las bases de antes
  // (entre sin EVs y con los EVs de ahora: el juego no las recalcula hasta que sube de nivel); si no, la ROM
  // tiene otras bases y se dejan como están (el juego las recalcula al dejarlo y sacarlo del PC o al subir de nivel)
  let estadisticas = null
  if (enEquipo) {
    estadisticas = 'pendientes'
    const nivel = v.getUint8(o + 0x54)
    const { ivs, evs } = genesYEsfuerzo(mon)
    const guardadas = STATS.map((k, i) => v.getUint16(o + 0x58 + i * 2, true))
    const cuadra =
      pedido.baseDe &&
      pedido.baseA &&
      nivel >= 1 &&
      nivel <= 100 &&
      STATS.every((k, i) => {
        const min = estadisticaGen3(k, pedido.baseDe[k], ivs[k], 0, nivel, mon.pv)
        const max = estadisticaGen3(k, pedido.baseDe[k], ivs[k], evs[k], nivel, mon.pv)
        return guardadas[i] >= min && guardadas[i] <= max
      })
    if (cuadra) {
      const nuevas = STATS.map((k) => estadisticaGen3(k, pedido.baseA[k], ivs[k], evs[k], nivel, mon.pv))
      const ps = v.getUint16(o + 0x56, true)
      if (ps > 0) v.setUint16(o + 0x56, Math.max(1, Math.min(nuevas[0], ps + nuevas[0] - guardadas[0])), true)
      nuevas.forEach((x, i) => v.setUint16(o + 0x58 + i * 2, x, true))
      estadisticas = 'nuevas'
    }
  }

  // Pokédex: vista y capturada
  if (dex !== null) {
    const i = dex
    const bit = 1 << (i & 7)
    const s0 = secciones[0]
    bytes[s0 + DEX_CAPTURADO + (i >> 3)] |= bit
    bytes[s0 + DEX_VISTO + (i >> 3)] |= bit
    for (const x of VISTOS_SB1[juego]) {
      const { id, o: d } = sb1(x + (i >> 3))
      bytes[secciones[id] + d] |= bit
    }
  }

  // Sumas de las secciones
  if (pc) repartirPC(bytes, secciones, pc)
  for (const id of tocadas) {
    v.setUint16(secciones[id] + TAM_SECCION - 0x0a, sumaSeccion(v, secciones[id], tamanos[id]), true)
  }

  // Comprobación: la partida se vuelve a leer y el Pokémon tiene que ser de la nueva especie con la suma bien
  const secciones2 = leerSecciones(bytes.buffer)
  if (!secciones2 || Object.keys(secciones).some((id) => secciones[id] !== secciones2[id])) throw new Error(t('La comprobación de la partida ha fallado: no se guarda nada.', 'The save check failed: nothing is saved.'))
  for (let id = 0; id < 14; id++) if (tocadas.has(id) && !tamanoDeSeccion(v, secciones2[id])) throw new Error(t('La comprobación de la partida ha fallado: no se guarda nada.', 'The save check failed: nothing is saved.'))
  const pc2 = enEquipo ? null : juntarPC(bytes, secciones2)
  if (pc2) for (let i = 5; i < 14; i++) if (!tamanoDeSeccion(v, secciones2[i])) throw new Error(t('La comprobación del PC ha fallado: no se guarda nada.', 'The PC check failed: nothing is saved.'))
  const vm2 = enEquipo ? v : new DataView(pc2.buffer)
  const despues = descifrar(vm2, o)
  if (!despues.sumaOk || despues.datos.getUint16(despues.g, true) !== pedido.a) throw new Error(t('La comprobación del Pokémon ha fallado: no se guarda nada.', 'The Pokémon check failed: nothing is saved.'))

  return { buffer: bytes.buffer, donde, juego, mote, estadisticas, objetoGastado: !!pedido.objeto }
}
