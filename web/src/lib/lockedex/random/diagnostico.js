// Diagnóstico de una ROM aleatoria: la compara byte a byte con la original y explica cada cambio por lo que lo
// escribió (estadísticas base, salvajes, entrenadores, regalos…), con lo que encuentra el análisis de la ROM
// original. Lo que no se explica sale con su contexto en hexadecimal: ahí suele estar lo que rompe el juego
// (un «regalo» o un «Pokémon fijo» que en realidad no era un guion, por ejemplo).
// El informe es texto, sin la ROM: solo trocitos de bytes alrededor de cada cambio.
import { analizarRom, u16, u32, BASE_ROM, TAM_OBJETO } from './rom.js'
import { NUM_ESPECIES, TAM_BASE, TAM_EVOLUCIONES, TAM_MIEMBRO, TAM_ENTRENADOR, NUM_MT, NUM_MO } from './constantes.js'
import { sitioTablaPC } from './aleatorizar.js'

const CATEGORIAS = [
  '',
  'estadísticas base',
  'evoluciones',
  'aprendizaje por nivel',
  'salvajes',
  'entrenadores',
  'lista de MT',
  'compatibilidad de MT',
  'tutores',
  'tabla de objetos',
  'objetos del suelo',
  'regalos de objetos',
  'objetos ocultos',
  'Poción del PC',
  'tiendas',
  'regalos y Pokémon fijos',
  'iniciales',
  'evolución sin Pokédex Nacional',
  'espacio libre',
  'puntero al espacio libre',
  'texto de un diálogo',
  'MT infinitas',
  'objetos del PC (mejora)',
  'texto instantáneo',
  '999 en la mochila',
  'olvidar MO'
]
const C = Object.fromEntries(CATEGORIAS.map((c, i) => [c, i]))
// los que salen de buscar patrones de guion por toda la ROM: si alguno no era de verdad, rompe algo
const HEURISTICOS = new Set([C['objetos del suelo'], C['regalos de objetos'], C['objetos ocultos'], C['tiendas'], C['regalos y Pokémon fijos'], C['iniciales']])

const hex = (b, o, n) =>
  Array.from({ length: Math.max(0, n) }, (_, k) => (o + k >= 0 && o + k < b.length ? b[o + k].toString(16).padStart(2, '0') : '··')).join(' ')
const h6 = (o) => '0x' + o.toString(16).toUpperCase().padStart(6, '0')

export const diagnosticarRom = ({ original, aleatoria, registro, datos }) => {
  const L = []
  const a = analizarRom(original)
  L.push('DIAGNÓSTICO DE ROM ALEATORIA (Lockedex)')
  L.push(`ROM original: ${a.juego?.nombre || '?'} (${a.juego?.codigo || '?'}), ${original.length} bytes`)
  L.push(`ROM aleatoria: ${aleatoria.length} bytes`)
  if (registro) L.push(`Registro: versión ${registro.version ?? '?'}, ${new Date(registro.fecha || 0).toISOString()}, semilla ${registro.semilla}, juego ${registro.juego?.clave}`)
  if (registro?.ajustes) L.push(`Ajustes: ${JSON.stringify(registro.ajustes)}`)
  L.push('')
  if (original.length !== aleatoria.length) L.push('⚠ Las dos ROM no miden lo mismo.')

  // 1. Qué ha encontrado el análisis en la original
  const cuenta = (x) => (Array.isArray(x) ? x.length : x ? 'sí' : 'no')
  L.push('== LO QUE ENCUENTRA EL ANÁLISIS EN LA ORIGINAL ==')
  for (const k of ['base', 'evoluciones', 'aprendizaje', 'compatMT', 'objetos', 'nombresEspecies', 'nombresMov', 'descripcionesMov', 'libre'])
    L.push(`${k}: ${a[k] === null || a[k] === undefined ? 'no' : typeof a[k] === 'number' ? h6(a[k]) : JSON.stringify(a[k])}`)
  L.push(`salvajes: ${a.salvajes?.cabeceras?.length ?? 'no'} cabeceras · entrenadores: ${a.entrenadores ? `${a.entrenadores.n} en ${h6(a.entrenadores.tabla)}` : 'no'}`)
  L.push(`MT: ${a.mt?.offsets?.map(h6).join(', ') || 'no'} · tutores: ${a.tutores ? `${a.tutores.n}, lista en ${a.tutores.movimientos.map(h6).join(', ')}` : 'no'}`)
  L.push(`objetos del suelo: ${cuenta(a.objetosSuelo)} · regalos: ${cuenta(a.regalos)} · ocultos: ${cuenta(a.objetosOcultos)} · PC: ${a.objetoPC ? h6(a.objetoPC.o) : 'no'} · tiendas: ${cuenta(a.tiendas)}`)
  L.push(`regalos y fijos: ${cuenta(a.estaticos)} · iniciales: ${a.iniciales ? JSON.stringify(a.iniciales).slice(0, 200) : 'no'} · evoNacional: ${JSON.stringify(a.evoNacional)}`)
  L.push('')
  L.push('-- Regalos y Pokémon fijos encontrados (oferta: offset, especie, tipo, nivel; contexto −16..+24) --')
  for (const x of a.estaticos || [])
    L.push(`${h6(x.o)} ${datos?.especies?.[x.especie]?.p || x.especie} ${x.tipo} Nv.${x.nivel} otros=[${(x.otros || []).map(h6).join(' ')}]\n    ${hex(original, x.o - 16, 40)}`)
  L.push('')

  // 2. Cada byte que el motor puede escribir, con su categoría
  const etq = new Uint8Array(original.length)
  const marcar = (o, n, c) => {
    if (o === null || o === undefined || o < 0) return
    for (let k = Math.max(0, o); k < Math.min(original.length, o + n); k++) if (!etq[k]) etq[k] = c
  }
  const aOff = (p) => (p >= BASE_ROM && p < BASE_ROM + original.length ? p - BASE_ROM : -1)
  // los heurísticos primero: así se ven aunque caigan dentro de otra tabla
  for (const x of a.objetosSuelo || []) (marcar(x.o, 2, C['objetos del suelo']), marcar(x.check, 2, C['objetos del suelo']))
  for (const x of a.regalos || []) {
    marcar(x.o, 2, C['regalos de objetos'])
    marcar(x.check, 2, C['regalos de objetos'])
    for (const q of x.otros || []) marcar(q, 2, C['regalos de objetos'])
  }
  for (const x of a.objetosOcultos || []) marcar(x.o, 2, C['objetos ocultos'])
  if (a.objetoPC) marcar(a.objetoPC.o, 4, C['Poción del PC'])
  for (const x of a.tiendas || []) marcar(x.o, (x.objetos.length + 1) * 2, C['tiendas'])
  for (const x of a.estaticos || []) {
    marcar(x.o, 2, C['regalos y Pokémon fijos'])
    for (const q of x.otros || []) marcar(q, 2, C['regalos y Pokémon fijos'])
  }
  if (a.iniciales?.tipo === 'guion') for (const x of a.iniciales.casos) marcar(x.o, 10, C['iniciales'])
  if (a.iniciales?.tipo === 'tabla') for (const o of a.iniciales.offsets) marcar(o, 6, C['iniciales'])
  for (const x of a.evoNacional || []) marcar(x.o - 1, 2, C['evolución sin Pokédex Nacional'])
  for (const o of a.gastoMT || []) marcar(o, 4, C['MT infinitas'])
  for (const o of a.variocolor || []) marcar(o, 4, C['texto instantáneo'])
  if (a.listaMO !== null && a.listaMO !== undefined) marcar(a.listaMO, 2, C['olvidar MO'])
  if (a.textoGradual) marcar(a.textoGradual.o, a.textoGradual.n, C['texto instantáneo'])
  for (const [o, bytes] of a.mochila999 || []) marcar(o, bytes.length, C['999 en la mochila'])
  if (a.objetoPC && a.libre) {
    marcar(sitioTablaPC(a), 32, C['objetos del PC (mejora)'])
    for (let o = 0; o + 4 <= original.length; o += 4) {
      const d = u32(original, o) - BASE_ROM - a.objetoPC.o
      if (d === 0 || d === 2) marcar(o, 4, C['objetos del PC (mejora)'])
    }
  }
  marcar(a.base, NUM_ESPECIES * TAM_BASE, C['estadísticas base'])
  marcar(a.evoluciones, NUM_ESPECIES * TAM_EVOLUCIONES, C['evoluciones'])
  if (Number.isInteger(a.aprendizaje)) {
    marcar(a.aprendizaje, NUM_ESPECIES * 4, C['aprendizaje por nivel'])
    for (let i = 0; i < NUM_ESPECIES; i++) {
      const o = aOff(u32(original, a.aprendizaje + i * 4))
      if (o < 0) continue
      let n = 0
      while (n < 64 && u16(original, o + n * 2) !== 0xffff) n++
      marcar(o, n * 2 + 2, C['aprendizaje por nivel'])
    }
  }
  for (const c of a.salvajes?.cabeceras || []) {
    marcar(c.o, 20, C['salvajes'])
    for (const t of ['tierra', 'agua', 'roca', 'pesca'])
      if (c[t]) {
        marcar(c[t].info, 8, C['salvajes'])
        marcar(c[t].mons, c[t].huecos * 4, C['salvajes'])
      }
  }
  if (a.entrenadores) {
    marcar(a.entrenadores.tabla, a.entrenadores.n * TAM_ENTRENADOR, C['entrenadores'])
    for (let i = 0; i < a.entrenadores.n; i++) {
      const o = a.entrenadores.tabla + i * TAM_ENTRENADOR
      const p = aOff(u32(original, o + 0x24))
      if (p >= 0 && original[o + 0x20] <= 6) marcar(p, original[o + 0x20] * (TAM_MIEMBRO[original[o] & 3] || 16), C['entrenadores'])
    }
  }
  for (const o of a.mt?.offsets || []) marcar(o, (NUM_MT + NUM_MO) * 2, C['lista de MT'])
  if (Number.isInteger(a.compatMT)) marcar(a.compatMT, NUM_ESPECIES * 8, C['compatibilidad de MT'])
  if (a.tutores) {
    for (const o of a.tutores.movimientos) marcar(o, a.tutores.n * 2, C['tutores'])
    marcar(a.tutores.compat, NUM_ESPECIES * a.tutores.tam, C['tutores'])
  }
  if (a.objetos) marcar(a.objetos.tabla, a.objetos.n * TAM_OBJETO, C['tabla de objetos'])
  if (a.libre) marcar(a.libre.inicio - 0x100, a.libre.fin - a.libre.inicio + 0x100, C['espacio libre'])

  // textos que usan los guiones (loadword 0 = 0F 00 puntero, con callstd detrás)
  const textos = new Set()
  for (let q = 0; q + 6 < original.length; q++)
    if (original[q] === 0x0f && original[q + 1] === 0x00 && (original[q + 5] === 0x08 || original[q + 5] === 0x09)) {
      const t = aOff(u32(original, q + 2))
      if (t >= 0) textos.add(t)
    }
  const inicios = [...textos].sort((x, y) => x - y)
  const enTexto = (o) => {
    let lo = 0
    let hi = inicios.length - 1
    let mejor = -1
    while (lo <= hi) {
      const m = (lo + hi) >> 1
      if (inicios[m] <= o) (mejor = inicios[m]), (lo = m + 1)
      else hi = m - 1
    }
    if (mejor < 0) return -1
    for (let k = mejor; k < Math.min(original.length, mejor + 1000); k++) {
      if (k === o) return mejor
      if (original[k] === 0xff) return -1
    }
    return -1
  }
  const libre = a.libre ? [a.libre.inicio - 0x100, a.libre.fin] : [0, 0]
  const alLibre = (o) => {
    for (let k = o - 3; k <= o; k++) {
      if (k < 0 || k + 4 > aleatoria.length) continue
      const v = u32(aleatoria, k) - BASE_ROM
      if (v >= libre[0] && v < libre[1]) return true
    }
    return false
  }
  const texto = (b, o, n = 80) => {
    let s = ''
    for (let k = 0; k < n && o + k < b.length && b[o + k] !== 0xff; k++) s += datos?.caracteres?.[b[o + k]] ?? `[${b[o + k].toString(16)}]`
    return s
  }

  // 3. Las diferencias, por tramos
  const tramos = []
  for (let i = 0; i < Math.min(original.length, aleatoria.length); i++) {
    if (original[i] === aleatoria[i]) continue
    const ult = tramos[tramos.length - 1]
    if (ult && i - ult.fin <= 3) ult.fin = i + 1
    else tramos.push({ ini: i, fin: i + 1 })
  }
  const porCat = new Map()
  const sinExplicar = []
  const deTexto = []
  for (const t of tramos) {
    const cats = new Set()
    let sin = 0
    for (let k = t.ini; k < t.fin; k++) if (original[k] !== aleatoria[k]) etq[k] ? cats.add(etq[k]) : sin++
    let cat
    if (!sin) cat = [...cats][0]
    else {
      const ti = enTexto(t.ini)
      if (ti >= 0) {
        cat = C['texto de un diálogo']
        deTexto.push({ ...t, ti })
      } else if (alLibre(t.ini) || alLibre(t.fin - 1)) cat = C['puntero al espacio libre']
      else cat = 0
    }
    t.cat = cat
    const x = porCat.get(cat) || { tramos: 0, bytes: 0 }
    x.tramos++
    x.bytes += t.fin - t.ini
    porCat.set(cat, x)
    if (!cat) sinExplicar.push(t)
  }
  L.push(`== DIFERENCIAS: ${tramos.length} tramos ==`)
  for (const [c, x] of [...porCat].sort((p, q) => q[1].bytes - p[1].bytes)) L.push(`${c ? CATEGORIAS[c] : 'SIN EXPLICAR'}: ${x.tramos} tramos, ${x.bytes} bytes`)
  L.push('')

  L.push(`== SIN EXPLICAR (${sinExplicar.length}) — antes / después, con 16 bytes de contexto a cada lado ==`)
  for (const t of sinExplicar.slice(0, 400)) {
    const n = Math.min(t.fin - t.ini, 48)
    L.push(`${h6(t.ini)} (${t.fin - t.ini} bytes)`)
    L.push(`  antes:   ${hex(original, t.ini - 16, 16)} | ${hex(original, t.ini, n)} | ${hex(original, t.ini + n, 16)}`)
    L.push(`  después: ${hex(aleatoria, t.ini - 16, 16)} | ${hex(aleatoria, t.ini, n)} | ${hex(aleatoria, t.ini + n, 16)}`)
  }
  if (sinExplicar.length > 400) L.push(`… y ${sinExplicar.length - 400} más`)
  L.push('')

  L.push('== CAMBIOS EN SITIOS ENCONTRADOS POR PATRÓN (por si alguno no era un guion de verdad) ==')
  for (const t of tramos.filter((t) => HEURISTICOS.has(t.cat)).slice(0, 600))
    L.push(`${h6(t.ini)} ${CATEGORIAS[t.cat]}: ${hex(original, t.ini - 12, 12)} | ${hex(original, t.ini, t.fin - t.ini)} → ${hex(aleatoria, t.ini, t.fin - t.ini)} | ${hex(original, t.fin, 12)}`)
  L.push('')

  L.push(`== TEXTOS CAMBIADOS (${deTexto.length}) ==`)
  for (const t of deTexto.slice(0, 200)) L.push(`${h6(t.ti)}: «${texto(original, t.ti)}» → «${texto(aleatoria, t.ti)}»`)
  return L.join('\n')
}
