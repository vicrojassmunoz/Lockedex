// Lectura de una ROM de la 3.ª generación: qué juego es y dónde están las tablas que cambia el
// randomizer. Las tablas no se buscan en direcciones fijas (cambian con cada idioma y revisión) sino por
// su forma: un patrón conocido (los datos de Bulbasaur, la tabla de iniciales) o un recorrido que
// reconoce la estructura (cabeceras de encuentros, entrenadores). Así vale para cualquier versión.
import {
  JUEGOS,
  IDIOMAS,
  NUM_ESPECIES,
  TAM_BASE,
  TAM_ENTRENADOR,
  TAM_MIEMBRO,
  TAM_EVOLUCIONES,
  HUECOS,
  INICIALES,
  MAX_MOVIMIENTO,
  MT_ORIGINALES,
  NUM_MT,
  NUM_MO,
  TUTORES_ORIGINALES,
  NUM_TUTORES,
  NUM_OBJETOS,
  OBJ,
  esObjetoClave,
  esMO,
  especieValida
} from './constantes.js'
import { t } from '../idioma.js'
import { buscarTextoGradual, buscarTextoGradualRS } from './textoInstantaneo.js'
import { buscarListaMO } from './olvidarMO.js'
import { buscarMochila999 } from './mochila999.js'
import { buscarDivision } from './fisicoEspecial.js'

export const BASE_ROM = 0x08000000
export const u16 = (b, o) => b[o] | (b[o + 1] << 8)
export const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0
export const pon16 = (b, o, v) => {
  b[o] = v & 0xff
  b[o + 1] = (v >> 8) & 0xff
}
export const pon32 = (b, o, v) => {
  pon16(b, o, v & 0xffff)
  pon16(b, o + 2, (v >>> 16) & 0xffff)
}
const esPuntero = (b, p) => p >= BASE_ROM && p < BASE_ROM + b.length
const aOffset = (p) => p - BASE_ROM

// Todas las apariciones de un patrón de bytes (con el primer byte por indexOf: rápido en 16 MB)
export const buscarTodas = (b, patron, alineado = 1, max = 50) => {
  const out = []
  let i = b.indexOf(patron[0])
  while (i !== -1 && i <= b.length - patron.length) {
    let ok = i % alineado === 0
    for (let k = 1; ok && k < patron.length; k++) if (b[i + k] !== patron[k]) ok = false
    if (ok) {
      out.push(i)
      if (out.length >= max) break
    }
    i = b.indexOf(patron[0], i + 1)
  }
  return out
}
const bytes32 = (v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]

export const detectarJuego = (b) => {
  if (!b || b.length < 0x100000) return null
  const texto = (a, z) => String.fromCharCode(...b.slice(a, z)).replace(/\0+$/, '').trim()
  const codigo = texto(0xac, 0xb0)
  const j = JUEGOS[codigo.slice(0, 3)]
  return {
    codigo,
    titulo: texto(0xa0, 0xac),
    compatible: !!j,
    ...(j || {}),
    idioma: IDIOMAS[codigo[3]] || codigo[3] || '?',
    revision: b[0xbc]
  }
}

// Estadísticas base: Bulbasaur (45/49/49/45/65/65, Planta/Veneno) es la especie 1; delante va la 0, vacía
// En una ROM aleatoria (la de Lockedex no toca las estadísticas) los tipos ya no son esos: entonces se busca solo
// por las estadísticas de Bulbasaur, Ivysaur, Venusaur y Charmander
const buscarBase = (b) => {
  for (const o of buscarTodas(b, [45, 49, 49, 45, 65, 65, 12, 3])) {
    const t = o - TAM_BASE
    if (t >= 0 && b[o + TAM_BASE] === 60 && b[o + TAM_BASE + 1] === 62 && b[o + TAM_BASE + 2] === 63) return t
  }
  const iguales = (o, st) => st.every((v, k) => b[o + k] === v)
  for (const o of buscarTodas(b, [45, 49, 49, 45, 65, 65], 1, 2000)) {
    const t = o - TAM_BASE
    if (t >= 0 && iguales(o + TAM_BASE, [60, 62, 63, 60, 80, 80]) && iguales(o + 2 * TAM_BASE, [80, 82, 83, 80, 100, 100]) && iguales(o + 3 * TAM_BASE, [39, 52, 43, 65, 60, 50])) return t
  }
  return null
}

// Evoluciones: Bulbasaur → Ivysaur a nivel 16 (método 4) y, 40 bytes después, Ivysaur → Venusaur a nivel 32
const buscarEvoluciones = (b) => {
  for (const o of buscarTodas(b, [4, 0, 16, 0, 2, 0, 0, 0], 4)) {
    const sig = o + TAM_EVOLUCIONES
    if (b[sig] === 4 && b[sig + 2] === 32 && b[sig + 4] === 3) return o - TAM_EVOLUCIONES
  }
  return null
}

// Movimientos por nivel: el de Bulbasaur empieza por Placaje 1, Gruñido 4, Drenadoras 7 y Látigo Cepa 10;
// la tabla de punteros apunta a él desde la casilla 1
const buscarAprendizaje = (b) => {
  for (const o of buscarTodas(b, [0x21, 0x02, 0x2d, 0x08, 0x49, 0x0e, 0x16, 0x14], 2)) {
    for (const q of buscarTodas(b, bytes32(BASE_ROM + o), 4)) {
      const t = q - 4
      if (t >= 0 && esPuntero(b, u32(b, t)) && esPuntero(b, u32(b, t + 8))) return t
    }
  }
  return null
}

// Encuentros salvajes: cabeceras de 20 bytes { grupo, mapa, relleno, tierra*, agua*, roca*, pesca* }
// terminadas en el mapa 0xFF/0xFF. Cada puntero lleva a { tasa, relleno, especies* } y la lista de huecos
// { nivel mín., nivel máx., especie }
const leerInfo = (b, p, huecos) => {
  if (p === 0) return null
  if (!esPuntero(b, p)) return false
  const o = aOffset(p)
  if (o + 8 > b.length) return false
  const tasa = b[o]
  if (tasa === 0 || b[o + 1] || b[o + 2] || b[o + 3]) return false
  const pm = u32(b, o + 4)
  if (!esPuntero(b, pm)) return false
  const om = aOffset(pm)
  if (om + huecos * 4 > b.length) return false
  for (let k = 0; k < huecos; k++) {
    const min = b[om + k * 4], max = b[om + k * 4 + 1], esp = u16(b, om + k * 4 + 2)
    if (min < 1 || max < min || max > 100 || !especieValida(esp)) return false
  }
  return { info: o, tasa, mons: om, huecos }
}
const TIPOS_ENCUENTRO = ['tierra', 'agua', 'roca', 'pesca']
const leerCabecera = (b, h) => {
  if (h + 20 > b.length || b[h + 2] || b[h + 3]) return null
  const g = b[h], m = b[h + 1]
  if (g === 0xff && m === 0xff) return 'fin'
  if (g > 0x40) return null
  const ptrs = [u32(b, h + 4), u32(b, h + 8), u32(b, h + 12), u32(b, h + 16)]
  if (ptrs.every((p) => p === 0)) return null
  const c = { o: h, g, m }
  for (let k = 0; k < 4; k++) {
    const tipo = TIPOS_ENCUENTRO[k]
    const r = leerInfo(b, ptrs[k], HUECOS[tipo])
    if (r === false) return null
    c[tipo] = r
  }
  return c
}
const buscarSalvajes = (b) => {
  let mejor = null
  for (let h = 0; h + 20 <= b.length; h += 4) {
    // filtro rápido: relleno a cero y el primer puntero nulo o en la ROM
    if (b[h + 2] || b[h + 3] || (b[h + 7] !== 0x08 && b[h + 7] !== 0x09 && (b[h + 4] | b[h + 5] | b[h + 6] | b[h + 7]))) continue
    const primera = leerCabecera(b, h)
    if (!primera || primera === 'fin') continue
    const cabeceras = [primera]
    let p = h + 20
    let fin = false
    for (;;) {
      const c = leerCabecera(b, p)
      if (c === 'fin') {
        fin = true
        break
      }
      if (!c) break
      cabeceras.push(c)
      p += 20
    }
    if (fin) {
      if (!mejor || cabeceras.length > mejor.cabeceras.length) mejor = { tabla: h, cabeceras }
      h = p + 16
    }
  }
  return mejor && mejor.cabeceras.length >= 20 ? mejor : null
}

// Entrenadores: registros de 40 bytes (TRAINER_NONE, el 0, va vacío)
export const leerEntrenador = (b, o) => {
  const flags = b[o]
  const tam = b[o + 0x20]
  if (flags > 3 || b[o + 0x18] > 1 || b[o + 0x19] || b[o + 0x1a] || b[o + 0x1b] || b[o + 0x21] || b[o + 0x22] || b[o + 0x23]) return null
  if (u32(b, o + 0x1c) >= 0x40000000) return null
  let nombreOk = false
  for (let k = 4; k < 16; k++) if (b[o + k] === 0xff) nombreOk = true
  if (!nombreOk) return null
  const p = u32(b, o + 0x24)
  if (tam === 0) return p === 0 || esPuntero(b, p) ? { o, flags, clase: b[o + 1], tam, miembros: [] } : null
  if (tam > 6 || !esPuntero(b, p)) return null
  const om = aOffset(p)
  const paso = TAM_MIEMBRO[flags]
  if (om + tam * paso > b.length) return null
  const miembros = []
  for (let k = 0; k < tam; k++) {
    const mo = om + k * paso
    const nivel = b[mo + 2]
    const esp = u16(b, mo + 4)
    if (nivel < 1 || nivel > 100 || !especieValida(esp)) return null
    const conObjeto = flags & 2
    const conMovs = flags & 1
    miembros.push({
      o: mo,
      nivel,
      esp,
      objeto: conObjeto ? u16(b, mo + 6) : 0,
      movs: conMovs ? [0, 1, 2, 3].map((i) => u16(b, mo + (conObjeto ? 8 : 6) + i * 2)) : null,
      oMovs: conMovs ? mo + (conObjeto ? 8 : 6) : null
    })
  }
  return { o, flags, clase: b[o + 1], tam, miembros, nombre: b.slice(o + 4, o + 16) }
}
const buscarEntrenadores = (b) => {
  let mejor = null
  for (let o = 0; o + TAM_ENTRENADOR <= b.length; o += 4) {
    if (b[o] > 3 || b[o + 0x20] > 6 || b[o + 0x21] || b[o + 0x19]) continue
    if (!leerEntrenador(b, o)) continue
    let p = o
    let n = 0
    let conEquipo = 0
    for (;;) {
      const e = leerEntrenador(b, p)
      if (!e) break
      if (e.tam) conEquipo++
      n++
      p += TAM_ENTRENADOR
    }
    if (conEquipo >= 100) {
      if (!mejor || n > mejor.n) mejor = { tabla: o, n }
      o = p - 4
    }
  }
  // El primero (TRAINER_NONE) va vacío: si el recorrido empezó en el 1, se incluye
  while (mejor && mejor.tabla >= TAM_ENTRENADOR && leerEntrenador(b, mejor.tabla - TAM_ENTRENADOR)?.tam === 0) {
    mejor.tabla -= TAM_ENTRENADOR
    mejor.n++
    break
  }
  return mejor
}

// Iniciales. Rubí, Zafiro y Esmeralda: tabla de 3 especies (Treecko, Torchic, Mudkip). RojoFuego y
// VerdeHoja: en el guion del laboratorio de Oak, «setvar» de tu inicial y del del rival para cada Poké Ball
const buscarIniciales = (b, familia) => {
  if (familia === 'frlg') {
    // setvar VAR_TEMP_2 (0x4002) = tuyo, setvar VAR_TEMP_3 (0x4003) = el del rival
    const casos = []
    const pares = [
      [0, 1], // Bulbasaur → el rival elige Charmander
      [2, 0], // Squirtle → Bulbasaur
      [1, 2] // Charmander → Squirtle
    ]
    const ini = INICIALES.frlg
    for (const [tuyo, rival] of pares) {
      const patron = [0x16, 0x02, 0x40, ini[tuyo], 0x00, 0x16, 0x03, 0x40, ini[rival], 0x00]
      for (const o of buscarTodas(b, patron)) casos.push({ o, tuyo, rival })
    }
    return casos.length >= 3 ? { tipo: 'guion', casos } : null
  }
  const ini = INICIALES[familia]
  const offs = buscarTodas(b, ini.flatMap((e) => [e & 0xff, e >> 8]), 2)
  return offs.length && offs.length <= 3 ? { tipo: 'tabla', offsets: offs } : null
}

// Dónde se da el objeto de tu inicial. RojoFuego y VerdeHoja: «givemon VAR_TEMP_2, 5» y «copyvar VAR_STARTER_MON,
// VAR_TEMP_1» en el laboratorio de Oak (pret/pokefirered, PalletTown_ProfessorOaksLab_EventScript_ChoseStarter).
// Rubí, Zafiro y Esmeralda: es código (CB2_GiveStarter: «ScriptGiveMon(GetStarterPokemon(…), 5, ITEM_NONE, …)»).
// Se busca la función que lee la tabla de iniciales, quien la llama y, entre esa llamada y la siguiente, el
// «movs r1, 5» con un solo «movs r2, 0» (o «adds r2, rX, 0»): ese es el objeto. Si no sale así, no se toca
export const buscarObjetoInicial = (b, familia, iniciales) => {
  if (familia === 'frlg') {
    const out = []
    const patron = [0x79, 0x02, 0x40, 0x05, 0x00, 0x00, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    for (const o of buscarTodas(b, patron)) if (b[o + 15] === 0x19) out.push({ tipo: 'guion', o: o + 4 })
    return out.length === 1 ? out : null
  }
  if (iniciales?.tipo !== 'tabla') return null
  const literales = []
  for (const t of iniciales.offsets) literales.push(...buscarTodas(b, bytes32(0x08000000 + t), 4))
  if (!literales.length) return null
  // destino de un «bl» (dos medias palabras) en p, o null
  const destino = (p) => {
    const a = u16(b, p)
    const c = u16(b, p + 2)
    if ((a & 0xf800) !== 0xf000 || (c & 0xf800) !== 0xf800) return null
    let alto = a & 0x7ff
    if (alto & 0x400) alto -= 0x800
    return p + 4 + alto * 4096 + (c & 0x7ff) * 2
  }
  const out = []
  for (let p = 0; p + 40 <= Math.min(b.length, 0x400000); p += 2) {
    const d = destino(p)
    if (d === null || !literales.some((l) => l > d && l - d <= 48)) continue
    let cinco = false
    const ceros = []
    for (let q = p + 4; q < p + 36; q += 2) {
      const x = u16(b, q)
      if ((x & 0xf800) === 0xf000) {
        if (cinco && ceros.length === 1) out.push({ tipo: 'codigo', o: ceros[0] })
        break
      }
      if (x === 0x2105) cinco = true
      if (x === 0x2200 || (x & 0xffc7) === 0x1c02) ceros.push(q)
    }
  }
  return out.length === 1 ? out : null
}

const patron16 = (lista) => lista.flatMap((v) => [v & 0xff, v >> 8])
const patron32 = (lista) => lista.flatMap(bytes32)

// MT y MO: la lista de los 58 movimientos (RojoFuego y VerdeHoja la tienen dos veces: se cambian todas)
const buscarMT = (b) => {
  const offsets = buscarTodas(b, patron16(MT_ORIGINALES), 2, 8)
  return offsets.length ? { offsets } : null
}

// Compatibilidad con MT/MO: 8 bytes (64 bits) por especie; la 0 vacía y Bulbasaur e Ivysaur iguales
const COMPAT_BULBASAUR = [0x84350720, 0x00e41e08]
const buscarCompatMT = (b) => {
  for (const o of buscarTodas(b, patron32([0, 0, ...COMPAT_BULBASAUR, ...COMPAT_BULBASAUR]), 4)) {
    if (o + NUM_ESPECIES * 8 > b.length) continue
    let ok = true
    for (let i = 0; ok && i < NUM_ESPECIES; i++) if (u32(b, o + i * 8 + 4) >>> (NUM_MT + NUM_MO - 32)) ok = false
    if (ok) return o
  }
  return null
}

// Tutores: la lista de movimientos (una o más copias) y su compatibilidad (u32 en Esmeralda, u16 en RF/VH)
const TUTOR_COMPAT = {
  e: { tam: 4, inicio: [0, 0x25b4409a, 0x25b4409a, 0x25b4409a, 0x37b4e0ff] },
  frlg: { tam: 2, inicio: [0, 0x409a, 0x409a, 0x409a, 0x60ff] }
}
const buscarTutores = (b, familia) => {
  const n = NUM_TUTORES[familia]
  const c = TUTOR_COMPAT[familia]
  if (!n || !c) return null
  const movimientos = buscarTodas(b, patron16(TUTORES_ORIGINALES.slice(0, n)), 2, 8)
  if (!movimientos.length) return null
  let compat = null
  for (const o of buscarTodas(b, c.tam === 4 ? patron32(c.inicio) : patron16(c.inicio), c.tam)) {
    if (o + NUM_ESPECIES * c.tam > b.length) continue
    let ok = true
    for (let i = 0; ok && i < NUM_ESPECIES; i++) {
      const v = c.tam === 4 ? u32(b, o + i * 4) : u16(b, o + i * 2)
      if (v >>> n) ok = false
    }
    if (ok) {
      compat = o
      break
    }
  }
  return compat === null ? null : { n, movimientos, compat, tam: c.tam }
}

// Tabla de objetos: registros de 44 bytes { nombre[14], número, precio, …, descripción* (0x14) }; la
// Ultra Ball (2) cuesta 1200 en todas las ediciones
export const TAM_OBJETO = 44
const buscarObjetos = (b) => {
  for (const p of buscarTodas(b, [2, 0, 0xb0, 0x04], 2, 5000)) {
    const t = p - 14 - 2 * TAM_OBJETO
    if (t < 0 || t % 4) continue
    let n = 0
    while (n < NUM_OBJETOS && t + (n + 1) * TAM_OBJETO <= b.length && u16(b, t + n * TAM_OBJETO + 14) === n) n++
    if (n >= 340 && esPuntero(b, u32(b, t + OBJ.MT01 * TAM_OBJETO + 0x14))) return { tabla: t, n }
  }
  return null
}

// Descripciones de los movimientos (las del resumen del Pokémon): 354 punteros a textos que van uno
// detrás de otro. Sirven para que la descripción de cada MT diga lo que hace su movimiento nuevo
const largoTexto = (b, o, max = 260) => {
  for (let k = 0; k < max && o + k < b.length; k++) if (b[o + k] === 0xff) return k
  return -1
}

// Nombres de las especies (gSpeciesNames): textos de 11 bytes seguidos, el primero «??????????». Con ellos se
// calcula la naturaleza de los Pokémon de los entrenadores como lo hace el juego (en el idioma de la ROM)
const NADA = [0xac, 0xac, 0xac, 0xac, 0xac, 0xac, 0xac, 0xac, 0xac, 0xac, 0xff]
const esNombreEspecie = (b, o) => {
  if (b[o] < 0xbb || b[o] > 0xd4) return false // empieza por mayúscula
  const n = largoTexto(b, o, 11)
  return n > 0 && n <= 10
}
// Nombres de los movimientos (gMoveNames): textos de 13 bytes seguidos, el primero «-». Para cambiar en los
// diálogos de los tutores y de quien regala una MT el nombre del movimiento que enseñaban
const buscarNombresMov = (b) => {
  let i = b.indexOf(0xae)
  while (i !== -1 && i < b.length - 13 * 40) {
    if (b[i + 1] === 0xff) {
      let ok = true
      for (let k = 1; ok && k <= 30; k++) {
        const o = i + k * 13
        const n = largoTexto(b, o, 13)
        if (b[o] < 0xbb || b[o] > 0xd4 || n <= 0 || n > 12) ok = false
      }
      if (ok) return i
    }
    i = b.indexOf(0xae, i + 1)
  }
  return null
}
const buscarNombresEspecies = (b) => {
  for (const p of buscarTodas(b, NADA, 1, 300)) {
    let ok = true
    for (let k = 1; ok && k <= 30; k++) if (!esNombreEspecie(b, p + k * 11)) ok = false
    if (ok) return p
  }
  return null
}
const buscarDescripcionesMov = (b) => {
  const n = MAX_MOVIMIENTO
  // uno detrás de otro, en el orden de la tabla o al revés (el compilador de Rubí y Zafiro puede dejar los
  // textos en orden inverso), con hasta 3 bytes de relleno
  const seguido = (o, k) => {
    const a = aOffset(u32(b, o + k * 4))
    const c = aOffset(u32(b, o + (k + 1) * 4))
    const l = largoTexto(b, a)
    if (l < 4) return false
    if (c - (a + l + 1) >= 0 && c - (a + l + 1) <= 3) return true
    const lc = largoTexto(b, c)
    return lc >= 4 && a - (c + lc + 1) >= 0 && a - (c + lc + 1) <= 3
  }
  for (let o = 0; o + n * 4 <= b.length; o += 4) {
    if (b[o + 3] !== 0x08 || b[o + 7] !== 0x08 || b[o + 11] !== 0x08) continue
    if (!esPuntero(b, u32(b, o)) || !esPuntero(b, u32(b, o + 4)) || !esPuntero(b, u32(b, o + 8))) continue
    if (!seguido(o, 0) || !seguido(o, 1)) continue
    let ok = true
    for (let k = 0; ok && k < n - 1; k++) if (!esPuntero(b, u32(b, o + (k + 1) * 4)) || !seguido(o, k)) ok = false
    if (ok && largoTexto(b, aOffset(u32(b, o + (n - 1) * 4))) >= 4) return o
  }
  return null
}

// Objetos del suelo (las Poké Balls con objeto): su guion es «finditem»:
// setorcopyvar 0x8000, objeto · setorcopyvar 0x8001, cantidad · callstd 1
// (std 1 = encontrar un objeto; std 0 = «giveitem», lo que te regala un personaje, como la Poción del tour
// de Villa Raíz). En los regalos, si justo antes se mira si cabe en la mochila («checkitemspace» con el mismo
// objeto), también se guarda dónde, para cambiarlo a la vez
const buscarItemsDeGuion = (b, std, minimo) => {
  const out = []
  let i = b.indexOf(0x1a)
  while (i !== -1 && i + 12 <= b.length) {
    if (b[i + 1] === 0x00 && b[i + 2] === 0x80 && b[i + 5] === 0x1a && b[i + 6] === 0x01 && b[i + 7] === 0x80 && b[i + 9] === 0 && b[i + 10] === 0x09 && b[i + 11] === std) {
      const objeto = u16(b, i + 3)
      if (objeto >= 1 && objeto < NUM_OBJETOS && b[i + 8] >= 1) {
        let check = null
        if (std === 0)
          for (let k = i - 5; k >= Math.max(0, i - 40); k--)
            if (b[k] === 0x46 && u16(b, k + 1) === objeto && b[k + 4] === 0) {
              check = k + 1
              break
            }
        out.push({ o: i + 3, objeto, ...(check !== null ? { check } : {}) })
      }
    }
    i = b.indexOf(0x1a, i + 1)
  }
  return out.length >= minimo ? out : null
}
const buscarObjetosSuelo = (b) => buscarItemsDeGuion(b, 1, 20)

// Regalos con «additem» (44 objeto cantidad), sobre todo en RojoFuego y VerdeHoja: el dependiente de la Ruta 1,
// las MT de los líderes… Van con un «checkitemspace» (46) del mismo objeto poco antes; el nombre para el
// mensaje lo pone un «bufferitemname» (80 s objeto) entre los dos o, con giveitem_msg, un «msgreceiveditem»
// justo después (loadword 0, texto; setorcopyvar 0x8000, objeto…). Todos esos sitios cambian juntos (otros)
const buscarRegalosAdditem = (b) => {
  const out = []
  let i = b.indexOf(0x44)
  while (i !== -1 && i + 5 <= b.length) {
    const objeto = u16(b, i + 1)
    if (objeto >= 1 && objeto < NUM_OBJETOS && b[i + 3] >= 1 && b[i + 3] <= 99 && b[i + 4] === 0) {
      let check = null
      for (let k = i - 5; k >= Math.max(0, i - 80); k--)
        if (b[k] === 0x46 && u16(b, k + 1) === objeto && b[k + 4] === 0) {
          check = k
          break
        }
      if (check !== null) {
        const otros = []
        for (let k = check + 5; k + 4 <= i; k++) if ((b[k] === 0x80 || b[k] === 0xd4) && b[k + 1] <= 2 && u16(b, k + 2) === objeto) otros.push(k + 2)
        for (let k = i + 5; k < Math.min(b.length - 5, i + 16); k++)
          if (b[k] === 0x1a && b[k + 1] === 0x00 && b[k + 2] === 0x80 && u16(b, k + 3) === objeto) {
            otros.push(k + 3)
            break
          }
        out.push({ o: i + 1, objeto, check: check + 1, otros })
      }
    }
    i = b.indexOf(0x44, i + 1)
  }
  return out
}
// Pokémon regalados y fijos: «givemon» (79 especie nivel objeto y 9 ceros: el Magikarp del Centro Pokémon de la
// Ruta 4, Lapras, Eevee, los fósiles, Beldum…), «giveegg» (7A especie: el huevo de Togepi o de Wynaut) y
// «setwildbattle» (B6 especie nivel objeto) con el grito de la misma especie cerca (Snorlax, Voltorb, los
// legendarios…). Con cada uno, los sitios del guion cercanos que
// nombran esa especie (setvar, bufferspeciesname, showmonpic, playmoncry), que cambian con él (otros)
const buscarEstaticos = (b) => {
  const out = []
  const vale = (e) => e >= 1 && e < NUM_ESPECIES && especieValida(e)
  // Lo que nombra la misma especie cerca: «setvar» con ella (para el mote o «huyó») y su grito justo al lado; su nombre en un
  // texto («bufferspeciesname») y su foto («showmonpic») pueden ir en otro trozo del guion del mismo mapa
  const otrosDe = (i, e, propio) => {
    const otros = []
    for (let k = Math.max(0, i - 400); k < Math.min(b.length - 6, i + 400); k++) {
      if (k === propio) continue
      const cerca = k >= i - 64 && k < i + 96
      // «setvar VAR_0x8004, ZAPDOS» antes de «¡ZAPDOS huyó!» va un poco más lejos
      if (k >= i - 64 && k < i + 160 && b[k] === 0x16 && (b[k + 2] === 0x40 || b[k + 2] === 0x80) && u16(b, k + 3) === e) otros.push(k + 3)
      else if (b[k] === 0x7d && b[k + 1] <= 2 && u16(b, k + 2) === e) otros.push(k + 2)
      else if (b[k] === 0x75 && u16(b, k + 1) === e && b[k + 3] < 32 && b[k + 4] < 32) otros.push(k + 1)
      else if (cerca && b[k] === 0xa1 && u16(b, k + 1) === e && b[k + 4] === 0 && b[k + 3] <= 16) otros.push(k + 1)
    }
    return [...new Set(otros)].filter((q) => q !== propio)
  }
  const recorrer = (op, fn) => {
    let i = b.indexOf(op)
    while (i !== -1 && i + 16 <= b.length) {
      fn(i)
      i = b.indexOf(op, i + 1)
    }
  }
  recorrer(0x79, (i) => {
    const e = u16(b, i + 1)
    if (!vale(e) || b[i + 3] < 1 || b[i + 3] > 100 || u16(b, i + 4) >= NUM_OBJETOS) return
    for (let k = 6; k < 15; k++) if (b[i + k] !== 0) return
    // Detrás de un «givemon» de verdad nunca viene un 0 («nop»). Con un 0 es un dato que se le parece: en RojoFuego y
    // VerdeHoja españolas, el puntero 0x08007579 de una plantilla de lista («givemon Seadra, 8»), y cambiarlo dejaba
    // en negro el Saco de Bayas y colgaba la tienda. No se quita de la lista: gasta su tirada y la misma semilla da la
    // misma ROM en lo demás, pero no se escribe
    const falso = b[i + 15] === 0
    out.push({ o: i + 1, especie: e, nivel: b[i + 3], tipo: 'regalo', otros: otrosDe(i, e, i + 1), ...(u16(b, i + 4) === 0 ? { objetoEn: i + 4 } : {}), ...(falso ? { falso } : {}) })
  })
  recorrer(0x7a, (i) => {
    const e = u16(b, i + 1)
    // en pret va seguido de «release; end» (Rubí, Zafiro, Esmeralda) o de «textcolor; playfanfare» (RojoFuego, VerdeHoja)
    const sigue = (b[i + 3] === 0x6c && b[i + 4] === 0x02) || (b[i + 3] === 0xc7 && b[i + 4] <= 3 && b[i + 5] === 0x31)
    if (vale(e) && sigue) out.push({ o: i + 1, especie: e, nivel: 5, tipo: 'huevo', otros: otrosDe(i, e, i + 1) })
  })
  recorrer(0xb6, (i) => {
    const e = u16(b, i + 1)
    if (!vale(e) || b[i + 3] < 1 || b[i + 3] > 100 || u16(b, i + 4) >= NUM_OBJETOS) return
    // casi todos tocan el grito de la especie justo antes del combate (en pret, todos menos el Marowak fantasma y
    // Latias/Latios de Rubí y Zafiro): sin él no se toca, que B6 puede salir en cualquier dato
    // (el modo «de combate», 2: el Marowak fantasma de la Torre solo llora al final y no se puede capturar)
    const otros = otrosDe(i, e, i + 1)
    if (otros.some((q) => b[q - 1] === 0xa1 && b[q + 2] === 2)) out.push({ o: i + 1, especie: e, nivel: b[i + 3], tipo: 'fijo', otros })
  })
  // Regalos a elegir con la especie en una variable (el Dojo de Azafrán: «showmonpic HITMONLEE» y justo después
  // «setvar VAR_TEMP_1, HITMONLEE»; luego «givemon VAR_TEMP_1, 25» en un guion común)
  const vistos = new Set(out.flatMap((x) => [x.o, ...x.otros]))
  recorrer(0x75, (i) => {
    const e = u16(b, i + 1)
    if (!vale(e) || b[i + 3] >= 32 || b[i + 4] >= 32) return
    const k = i + 5
    if (b[k] !== 0x16 || (b[k + 2] !== 0x40 && b[k + 2] !== 0x80) || u16(b, k + 3) !== e || vistos.has(k + 3)) return
    // el «givemon» de esa variable cerca, para el nivel
    let nivel = null
    for (let q = Math.max(0, i - 400); q < Math.min(b.length - 15, i + 400) && nivel === null; q++)
      if (b[q] === 0x79 && b[q + 1] === b[k + 1] && b[q + 2] === b[k + 2] && b[q + 3] >= 1 && b[q + 3] <= 100) nivel = b[q + 3]
    if (nivel === null) return
    vistos.add(k + 3)
    out.push({ o: k + 3, especie: e, nivel, tipo: 'regalo', otros: otrosDe(i, e, k + 3) })
  })
  return out.length ? out : null
}
// RojoFuego y VerdeHoja: sin la Pokédex Nacional, la escena de evolución se cancela sola si el Pokémon va a
// evolucionar a uno de después de Mew (Golbat → Crobat y, en una ROM aleatoria, cualquiera de fuera de Kanto).
// Es esta comprobación de Task_EvolutionScene y de Task_TradeEvolutionScene (sacada del ensamblador de pret):
//   bl IsNationalPokedexEnabled; [mov r10, r4]; cmp r0, 0; bne fin; movs r1, 8; ldrsh r0, [rT, r1]
//   cmp r0, ESTADO; bne fin; movs rX, 0xC; ldrsh r0, [rT, rX]; cmp r0, 0x97 (Mew); ble fin
// Los tres saltos van al mismo sitio. Devuelve dónde está el byte alto de cada «ble» (DD: el «ble»; E0 si ya es
// un salto siempre, que es el arreglo: nunca se cancela)
const PATRONES_EVO_NACIONAL = [
  // escena de evolución: con «mov r10, r4» delante
  { bytes: [0xa2, 0x46, 0x00, 0x28, null, 0xd1, 0x08, 0x21, 0x68, 0x5e, 0x08, 0x28, null, 0xd1, 0x0c, 0x22, 0xa8, 0x5e, 0x97, 0x28, null, null], saltos: [4, 12, 20] },
  // escena de evolución por intercambio
  { bytes: [0x00, 0x28, null, 0xd1, 0x08, 0x21, 0x60, 0x5e, 0x07, 0x28, null, 0xd1, 0x0c, 0x23, 0xe0, 0x5e, 0x97, 0x28, null, null], saltos: [2, 10, 18] }
]
export const buscarEvoNacional = (b) => {
  const out = []
  for (const p of PATRONES_EVO_NACIONAL) {
    const fijo = p.bytes.indexOf(0x97) // el byte menos corriente del patrón, para buscar rápido
    const encontrados = []
    for (let i = b.indexOf(p.bytes[fijo]); i !== -1; i = b.indexOf(p.bytes[fijo], i + 1)) {
      const s = i - fijo
      if (s < 4 || s % 2 || s + p.bytes.length > b.length) continue
      if (!p.bytes.every((x, k) => x === null || b[s + k] === x)) continue
      // un «bl» justo antes
      if ((b[s - 3] & 0xf8) !== 0xf0 || (b[s - 1] & 0xf8) !== 0xf8) continue
      const ultimo = p.saltos[p.saltos.length - 1]
      if (b[s + ultimo + 1] !== 0xdd && b[s + ultimo + 1] !== 0xe0) continue
      // los tres saltos, hacia delante y al mismo sitio
      const destinos = p.saltos.map((k) => (b[s + k] < 0x80 ? s + k + 4 + b[s + k] * 2 : -1))
      if (destinos.some((d) => d < 0 || d !== destinos[0])) continue
      encontrados.push({ o: s + ultimo + 1, hecho: b[s + ultimo + 1] === 0xe0 })
    }
    // tiene que salir una sola vez
    if (encontrados.length !== 1) return null
    out.push(encontrados[0])
  }
  return out
}

// Dónde se gasta una MT al enseñarla (RojoFuego y VerdeHoja). En pret/pokefirered, party_menu.c hace
// «if (item < ITEM_HM01) RemoveBagItem(item, 1)» en tres sitios: CB2_UseItem, CB2_UseTMHMAfterForgettingMove y
// Task_LearnedMove. Compilado es: la constante 338 (ITEM_HM01 - 1) como «movs 0xA9; lsls 1», una comparación, un
// salto, «movs r1, #1» y el «bl». Tienen que salir justo tres y llamar a la misma rutina; si no, no se toca nada.
// Devuelve dónde está cada «bl» (4 bytes) y si ya está quitado no se reconoce: la ROM tiene que ser la original
export const buscarGastoMT = (b, sitios = 3) => {
  const out = []
  // destino de un «bl» (dos medias palabras) en p, o null
  const destino = (p) => {
    const x = u16(b, p)
    const y = u16(b, p + 2)
    if ((x & 0xf800) !== 0xf000 || (y & 0xf800) !== 0xf800) return null
    let d = ((x & 0x7ff) << 12) | ((y & 0x7ff) << 1)
    if (d & 0x400000) d -= 0x800000
    return p + 4 + d
  }
  for (let i = b.indexOf(0xa9); i !== -1 && i + 24 < b.length; i = b.indexOf(0xa9, i + 1)) {
    if (i % 2 || (b[i + 1] & 0xf8) !== 0x20 || (u16(b, i + 2) & 0xffc0) !== 0x0040) continue
    // comparación entre registros y salto «si es mayor» (bhi) o «mayor con signo» (bgt)
    if ((u16(b, i + 4) & 0xffc0) !== 0x4280 || (b[i + 7] !== 0xd8 && b[i + 7] !== 0xdc)) continue
    for (let p = i + 8; p <= i + 16; p += 2) {
      if (u16(b, p) !== 0x2101) continue
      const rutina = destino(p + 2)
      if (rutina !== null) out.push({ o: p + 2, rutina })
      break
    }
  }
  return out.length === sitios && out.every((x) => x.rutina === out[0].rutina) ? out.map((x) => x.o) : null
}

// Dónde se decide si un Pokémon es variocolor. En pret (pokemon.c) es «(TID ^ SID ^ PIDalto ^ PIDbajo) < SHINY_ODDS»
// con SHINY_ODDS = 8, y está compilado en cinco sitios (el reparto de la personalidad sin variocolor, la paleta de los
// sprites y el brillo del combate). Cada uno es la cadena de tres «eors», un «cmp rX, #7» y un salto: «bls»
// (variocolor si es menor) o «bhi» (lo contrario). Tienen que salir justo cinco; si no, no se toca nada.
// Devuelve la posición de cada «cmp». Ya cambiado no se reconoce: la ROM tiene que ser la original
export const buscarVariocolor = (b) => {
  const out = []
  for (let i = 8; i + 4 <= b.length; i += 2) {
    const c = u16(b, i)
    const r = (c >> 8) & 7
    if ((c & 0xf8ff) !== 0x2807 || (b[i + 3] !== 0xd9 && b[i + 3] !== 0xd8)) continue
    let eors = 0
    for (let k = i - 2; k >= i - 16; k -= 2) if ((u16(b, k) & 0xffc0) === 0x4040) eors++
    if (eors >= 3 && (u16(b, i - 2) & 0xffc0) === 0x4040 && (u16(b, i - 2) & 7) === r) out.push(i)
  }
  return out.length === 5 ? out : null
}

// Movimientos huevo (pret/pokeemerald, egg_moves.h): una lista de u16 donde cada especie va marcada como
// 20000 + su número (EGG_MOVES_SPECIES_OFFSET) y le siguen sus movimientos; termina en 0xFFFF
// (EGG_MOVES_TERMINATOR). Se busca la tirada más larga bien formada (con 100 especies o más, en orden); si no
// sale, null. Devuelve { especie: [movimientos] } con el número interno de la especie
export const buscarMovsHuevo = (b) => {
  let mejor = null
  for (let o = 0; o + 4 <= b.length; o += 2) {
    const v = u16(b, o)
    if (v < 20001 || v > 20411 || u16(b, o + 2) >= 600) continue
    // solo el principio de una tirada: lo anterior no es parte de ella
    const antes = o >= 2 ? u16(b, o - 2) : 0
    if ((antes >= 20001 && antes <= 20411) || (antes > 0 && antes < 600 && o >= 4 && u16(b, o - 4) >= 20001)) continue
    const tabla = {}
    let esp = 0
    let ultima = 0
    let n = 0
    let p = o
    for (; p + 2 <= b.length; p += 2) {
      const x = u16(b, p)
      if (x >= 20001 && x <= 20411) {
        esp = x - 20000
        if (esp <= ultima) break
        ultima = esp
        tabla[esp] = []
        n++
      } else if (x > 0 && x < 600 && esp) tabla[esp].push(x)
      else break
    }
    if (n >= 100 && u16(b, p) === 0xffff && (!mejor || n > mejor.n)) mejor = { n, tabla }
  }
  return mejor?.tabla || null
}

// Tabla de datos de los movimientos (pret/pokeemerald, battle_moves.h): 12 bytes por movimiento (efecto, potencia, tipo,
// precisión, PP…), el 0 vacío. Se busca por Destructor (40, normal, 100, 35 PP) seguido de Golpe Kárate (50, lucha, 100,
// 25 PP) tras 12 ceros. Devuelve el offset del movimiento 1, o null. Las potencias de la 3.ª gen no son las de hoy
// (Rayo 95, Danza Pétalo 70…), así que el mejor moveset las lee de aquí
export const buscarTablaMovs = (b) => {
  for (let o = 12; o + 40 < b.length; o += 4) {
    if (b[o] === 0 && b[o + 1] === 40 && b[o + 2] === 0 && b[o + 3] === 100 && b[o + 4] === 35 && b[o + 13] === 50 && b[o + 14] === 1 && b[o + 15] === 100 && b[o + 16] === 25) {
      let ceros = true
      for (let k = o - 12; k < o; k++) if (b[k]) ceros = false
      if (ceros) return o
    }
  }
  return null
}

const buscarRegalos = (b) => {
  const todos = [...(buscarItemsDeGuion(b, 0, 0) || []), ...buscarRegalosAdditem(b)]
  return todos.length >= 10 ? todos : null
}

// Objetos ocultos (los del Buscaobjetos): están en los eventos de fondo de cada mapa. Se buscan las
// cabeceras de eventos { 4 contadores, 4 punteros } con sus listas bien formadas; un evento de fondo
// ocupa 12 bytes { x, y, altura, tipo, relleno, … } y el tipo 7 es un objeto oculto (objeto en +8)
const buscarObjetosOcultos = (b) => {
  const vistos = new Set()
  const out = []
  for (let o = 0; o + 20 <= b.length; o += 4) {
    const cs = [b[o], b[o + 1], b[o + 2], b[o + 3]]
    if (!cs[3] || cs[0] > 64 || cs[1] > 64 || cs[2] > 64 || cs[3] > 64) continue
    if ((cs[0] && b[o + 7] !== 0x08) || (cs[1] && b[o + 11] !== 0x08) || b[o + 19] !== 0x08) continue
    let ok = true
    const ps = cs.map((c, k) => u32(b, o + 4 + k * 4))
    for (let k = 0; ok && k < 4; k++) if (cs[k] ? !esPuntero(b, ps[k]) || ps[k] % 4 : ps[k] !== 0) ok = false
    if (!ok) continue
    const bg = aOffset(ps[3])
    if (bg + cs[3] * 12 > b.length) continue
    const ocultos = []
    for (let k = 0; ok && k < cs[3]; k++) {
      const e = bg + k * 12
      const tipo = b[e + 5]
      if (tipo > 8 || b[e + 6] || b[e + 7] || u16(b, e) > 1023 || u16(b, e + 2) > 1023) ok = false
      else if (tipo <= 4 && !esPuntero(b, u32(b, e + 8))) ok = false
      else if (tipo === 7) {
        const objeto = u16(b, e + 8)
        if (objeto < 1 || objeto >= NUM_OBJETOS) ok = false
        else ocultos.push({ o: e + 8, objeto })
      }
    }
    // y las salidas: { x, y, altura, salida, mapa, grupo }
    if (ok && cs[1]) {
      const w = aOffset(ps[1])
      for (let k = 0; ok && k < cs[1]; k++) if (u16(b, w + k * 8) > 1023 || u16(b, w + k * 8 + 2) > 1023 || b[w + k * 8 + 7] > 64) ok = false
    }
    if (!ok) continue
    for (const x of ocultos) if (!vistos.has(x.o)) vistos.add(x.o) && out.push(x)
  }
  return out.length >= 10 ? out : null
}

// La Poción que hay en el PC al empezar: una tabla { objeto, cantidad } × 2 = { Poción, 1 }, { nada, 0 }.
// Esos 8 bytes salen en más sitios; vale el único al que apunta el código (un puntero en la ROM)
const buscarObjetoPC = (b) => {
  const candidatos = buscarTodas(b, [0x0d, 0, 1, 0, 0, 0, 0, 0], 2, 5000)
  if (!candidatos.length) return null
  const quieren = new Set(candidatos.map((o) => BASE_ROM + o))
  const apuntados = new Set()
  for (let o = 0; o + 4 <= b.length; o += 4) if (b[o + 3] === 0x08 && quieren.has(u32(b, o))) apuntados.add(u32(b, o) - BASE_ROM)
  return apuntados.size === 1 ? { o: [...apuntados][0], objeto: 13 } : null
}

// Tiendas: «pokemart lista» (0x86 + puntero) y la lista de objetos que termina en 0. En las cinco
// ediciones, detrás va siempre «msgbox» (loadword 0, texto · callstd): así no se confunde con otros datos
const buscarTiendas = (b) => {
  const vistas = new Map()
  let i = b.indexOf(0x86)
  while (i !== -1 && i + 12 <= b.length) {
    const p = u32(b, i + 1)
    const msgbox = b[i + 5] === 0x0f && b[i + 6] === 0x00 && esPuntero(b, u32(b, i + 7)) && b[i + 11] === 0x09
    if (msgbox && esPuntero(b, p) && p % 2 === 0) {
      const o = aOffset(p)
      if (!vistas.has(o)) {
        const objetos = []
        let ok = false
        for (let k = 0; k < 40 && o + k * 2 + 2 <= b.length; k++) {
          const v = u16(b, o + k * 2)
          if (v === 0) {
            ok = objetos.length >= 2
            break
          }
          if (v >= NUM_OBJETOS || esObjetoClave(v) || esMO(v) || objetos.includes(v)) break
          objetos.push(v)
        }
        if (ok) vistas.set(o, { o, objetos })
      }
    }
    i = b.indexOf(0x86, i + 1)
  }
  const out = [...vistas.values()]
  return out.length >= 5 ? out : null
}

// Espacio libre: el tramo más largo de 0xFF (lo que sobra al final de la ROM). Hace falta para dar
// Pokémon extra a los entrenadores, porque sus equipos no caben en su sitio
const buscarEspacioLibre = (b) => {
  let mejor = null
  let inicio = -1
  for (let o = 0; o <= b.length; o += 4) {
    const libre = o < b.length && b[o] === 0xff && b[o + 1] === 0xff && b[o + 2] === 0xff && b[o + 3] === 0xff
    if (libre && inicio < 0) inicio = o
    if (!libre && inicio >= 0) {
      if (!mejor || o - inicio > mejor.fin - mejor.inicio) mejor = { inicio, fin: o }
      inicio = -1
    }
  }
  if (!mejor || mejor.fin - mejor.inicio < 0x4000) return null
  // un margen por si lo anterior termina con bytes 0xFF que sí se usan
  return { inicio: (mejor.inicio + 0x100 + 15) & ~15, fin: mejor.fin }
}

export const analizarRom = (b) => {
  const juego = detectarJuego(b)
  if (!juego) return { juego: null, problemas: [t('No parece una ROM de Game Boy Advance.', 'This does not look like a Game Boy Advance ROM.')] }
  if (!juego.compatible) return { juego, problemas: [t(`«${juego.titulo}» (${juego.codigo}) no es Rubí, Zafiro, Esmeralda, RojoFuego ni VerdeHoja.`, `“${juego.titulo}” (${juego.codigo}) is not Ruby, Sapphire, Emerald, FireRed or LeafGreen.`)] }
  const r = {
    juego,
    base: buscarBase(b),
    evoluciones: buscarEvoluciones(b),
    aprendizaje: buscarAprendizaje(b),
    salvajes: buscarSalvajes(b),
    entrenadores: buscarEntrenadores(b),
    iniciales: buscarIniciales(b, juego.familia),
    objetoInicial: buscarObjetoInicial(b, juego.familia, buscarIniciales(b, juego.familia)),
    mt: buscarMT(b),
    compatMT: buscarCompatMT(b),
    tutores: buscarTutores(b, juego.familia),
    objetos: buscarObjetos(b),
    descripcionesMov: buscarDescripcionesMov(b),
    nombresEspecies: buscarNombresEspecies(b),
    nombresMov: buscarNombresMov(b),
    objetosSuelo: buscarObjetosSuelo(b),
    objetosOcultos: buscarObjetosOcultos(b),
    regalos: buscarRegalos(b),
    estaticos: buscarEstaticos(b),
    evoNacional: juego.familia === 'frlg' ? buscarEvoNacional(b) : null,
    // RojoFuego y VerdeHoja gastan la MT en tres sitios; Esmeralda (party_menu.c, Task_LearnedMove), en uno
    gastoMT: juego.familia === 'frlg' ? buscarGastoMT(b) : juego.familia === 'e' || juego.familia === 'rs' ? buscarGastoMT(b, 1) : null,
    textoGradual: juego.familia === 'frlg' || juego.familia === 'e' ? buscarTextoGradual(b) : juego.familia === 'rs' ? buscarTextoGradualRS(b) : null,
    mochila999: buscarMochila999(b, juego.familia),
    listaMO: ['frlg', 'e', 'rs'].includes(juego.familia) ? buscarListaMO(b) : null,
    variocolor: juego.familia === 'frlg' || juego.familia === 'e' || juego.familia === 'rs' ? buscarVariocolor(b) : null,
    movsHuevo: buscarMovsHuevo(b),
    tablaMovs: buscarTablaMovs(b),
    // división físico/especial por movimiento (fisicoEspecial.js)
    division: ['frlg', 'e', 'rs'].includes(juego.familia) ? buscarDivision(b, buscarTablaMovs(b)) : null,
    objetoPC: buscarObjetoPC(b),
    tiendas: buscarTiendas(b),
    libre: buscarEspacioLibre(b),
    problemas: []
  }
  if (r.base === null) r.problemas.push(t('No encuentro las estadísticas de las especies.', 'Species base stats not found.'))
  if (r.evoluciones === null) r.problemas.push(t('No encuentro las evoluciones.', 'Evolutions not found.'))
  if (r.aprendizaje === null) r.problemas.push(t('No encuentro los movimientos por nivel.', 'Level-up moves not found.'))
  if (!r.salvajes) r.problemas.push(t('No encuentro los Pokémon salvajes.', 'Wild Pokémon not found.'))
  if (!r.entrenadores) r.problemas.push(t('No encuentro los entrenadores.', 'Trainers not found.'))
  if (!r.iniciales) r.problemas.push(t('No encuentro los iniciales.', 'Starters not found.'))
  return r
}

// --- Lectura de las tablas (para el motor y para el registro) ---

export const leerBase = (b, base) =>
  Array.from({ length: NUM_ESPECIES }, (_, i) => {
    const o = base + i * TAM_BASE
    return {
      o,
      stats: [b[o], b[o + 1], b[o + 2], b[o + 3], b[o + 4], b[o + 5]], // PS, Atq, Def, Vel, AtE, DfE
      tipos: [b[o + 6], b[o + 7]],
      habilidades: [b[o + 22], b[o + 23]]
    }
  })

export const leerEvoluciones = (b, tabla) =>
  Array.from({ length: NUM_ESPECIES }, (_, i) => {
    const out = []
    for (let k = 0; k < 5; k++) {
      const o = tabla + i * TAM_EVOLUCIONES + k * 8
      const metodo = u16(b, o)
      if (metodo) out.push({ metodo, param: u16(b, o + 2), destino: u16(b, o + 4) })
    }
    return out
  })

export const leerAprendizaje = (b, tabla) =>
  Array.from({ length: NUM_ESPECIES }, (_, i) => {
    const p = u32(b, tabla + i * 4)
    if (!esPuntero(b, p)) return { o: null, lista: [] }
    const o = aOffset(p)
    const lista = []
    for (let k = 0; k < 64; k++) {
      const v = u16(b, o + k * 2)
      if (v === 0xffff) break
      lista.push([v >> 9, v & 0x1ff])
    }
    return { o, lista }
  })

export const leerEntrenadores = (b, tabla, n) => Array.from({ length: n }, (_, i) => ({ i, ...leerEntrenador(b, tabla + i * TAM_ENTRENADOR) }))
