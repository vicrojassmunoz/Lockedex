// Lo propio de HeartGold y SoulSilver para el Randomizer de DS (aleatorizarDS.js): qué archivos son, lo que va en el
// código comprimido (iniciales y tabla de cabeceras de mapa), los salvajes en su formato (con Golpe Cabeza y el
// Concurso de Bichos), los guiones que miran tu inicial y los textos de la pantalla de las tres Poké Balls.
// De momento solo salvajes, iniciales, entrenadores, objetos en los salvajes y capturas.
//
// Formatos (pret/pokeheartgold, comprobados con una ROM americana de HeartGold). Los archivos no tienen nombre: el
// número de include/filesystem_files_def.h es la ruta a/X/Y/Z.
//  · Estadísticas base a/0/0/2, evoluciones a/0/3/4, movimientos por nivel a/0/3/3, trdata a/0/5/5 y trpoke a/0/5/6:
//    como en Platino (con el sello de la Poké Ball al final de cada Pokémon); el segundo byte de cada uno fuerza
//    sexo y habilidad (trainer_data.c).
//  · Salvajes a/0/3/7 (HeartGold) y a/1/3/6 (SoulSilver), 196 bytes por tabla (include/wild_encounter.h): 6 ratios,
//    niveles de la hierba (12) y especies de mañana, día y noche, radio Hoenn y Sinnoh (2 + 2), surf (5), Golpe Roca
//    (2), tres cañas (5 cada una; nivel mínimo, máximo, especie) y enjambres y pesca nocturna (4 especies).
//  · Golpe Cabeza a/2/5/2, un archivo por mapa (include/field/headbutt.h): árboles normales y secretos (u16 cada
//    uno) y 18 huecos (especie, nivel mínimo, máximo); sin árboles, solo los dos números.
//  · Concurso de Bichos data/mushi/mushi_encount.bin (include/bug_contest_internal.h): 4 juegos de 10 (especie,
//    mínimo, máximo, ratio, puntos, —, —).
import { leerNARC, escribirNARC } from './nds.js'
import { leerTextos, escribirTextos, cambiarNombres, tablasTexto, textoACodigos } from './textoDS.js'
import { descomprimirBLZ, comprimirBLZ } from './blz.js'
import { t as tx } from '../idioma.js'

const u16 = (b, o) => b[o] | (b[o + 1] << 8)
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0
const pon16 = (b, o, x) => {
  b[o] = x & 0xff
  b[o + 1] = (x >>> 8) & 0xff
}
const pon32 = (b, o, x) => {
  pon16(b, o, x & 0xffff)
  pon16(b, o + 2, (x >>> 16) & 0xffff)
}

const NUM_ESPECIES = 494
const especie = (x) => x > 0 && x < NUM_ESPECIES
export const INICIALES_HGSS = [152, 155, 158] // Chikorita, Cyndaquil, Totodile (src/choose_starter.c)
const TAM_TABLA = 196

export const JUEGOS_HGSS = {
  IPK: { clave: 'hg', nombre: 'HeartGold', salvajes: 'a/0/3/7' },
  IPG: { clave: 'ss', nombre: 'SoulSilver', salvajes: 'a/1/3/6' }
}
const RUTAS = { personal: 'a/0/0/2', evo: 'a/0/3/4', aprendizaje: 'a/0/3/3', trdata: 'a/0/5/5', trpoke: 'a/0/5/6' }
const RUTA_GUIONES = 'a/0/1/2'
const RUTA_TEXTOS = 'a/0/2/7'
const RUTA_CABEZA = 'a/2/5/2'
const RUTA_CONCURSO = 'data/mushi/mushi_encount.bin'

// Clases de entrenador (include/constants/trainer_class.h)
export const CLASES_HGSS = {
  // Johto y Kanto (Blue incluido)
  lider: [66, 67, 70, 72, 73, 74, 75, 76, 98, 103, 104, 105, 106, 107, 108, 110],
  altoMando: [87, 88, 89, 112],
  campeon: [86, 109], // Lance y Rojo
  // Silver («???» la primera vez: clase 119, «Passerby»), Giovanni y los cuatro comandantes del Team Rocket
  importante: [23, 119, 124, 114, 116, 117, 118]
}
export const TIPO_JEFE_HGSS = { 66: 2, 67: 6, 70: 0, 72: 7, 75: 1, 74: 8, 73: 15, 76: 16, 87: 14, 89: 3, 112: 1, 88: 17, 86: 16, 98: 5, 103: 11, 104: 13, 105: 12, 106: 3, 107: 14, 108: 10 }
// Los que tienen nombre propio y no entran en la mezcla de nombres: Ethan y Lyra, Elder Li, las Kimono (47),
// compañeros de combate (90–96, 123: Lance) y Eusine (120)
export const SIN_NOMBRE_HGSS = [0, 1, 47, 90, 91, 92, 93, 94, 95, 96, 111, 120, 123]

/** Lo que de verdad se puede cambiar en HGSS: lo demás queda como está aunque venga de unos ajustes de otra ROM */
export const soloHGSS = (a) => ({
  ...a,
  tipos: { ...a.tipos, modo: 'mantener' },
  habilidades: { ...a.habilidades, modo: 'mantener' },
  movimientos: { ...a.movimientos, modo: 'mantener' },
  mt: { ...a.mt, modo: 'mantener' },
  tutores: { ...a.tutores, modo: 'mantener' },
  compat: { ...a.compat, modo: 'mantener', mo: 'original' },
  objetosSuelo: { ...a.objetosSuelo, modo: 'mantener', pc: false },
  tiendas: { ...a.tiendas, modo: 'mantener' },
  estaticos: { ...a.estaticos, modo: 'mantener', vagantes: false },
  evoluciones: { ...a.evoluciones, imposibles: false },
  iniciales: { ...a.iniciales, objeto: false, objetoRegalos: false },
  entrenadores: { ...a.entrenadores, evoNivel: false, mejorMoveset: 'no' }
})

// --- El código ---

/** El ARM9 descomprimido, o null. Los parámetros del módulo (tras el ARM9 en la ROM: 0xDEC00621 y su posición) dicen
 * en +0x14 dónde acaba lo comprimido (0 = no lo está) */
export function arm9HGSS(nds) {
  const rom = nds.rom
  const o = u32(rom, 0x20)
  const tam = u32(rom, 0x2c)
  const ram = u32(rom, 0x28)
  const comprimido = rom.slice(o, o + tam)
  if (u32(rom, o + tam) !== 0xdec00621) return null
  const params = u32(rom, o + tam + 4)
  if (params + 0x18 > tam) return null
  const fin = u32(comprimido, params + 0x14)
  if (!fin) return { datos: comprimido, cabeza: tam, comprimido: false }
  if (fin - ram !== tam) return null
  try {
    return { ...descomprimirBLZ(comprimido), comprimido: true }
  } catch {
    return null
  }
}

const overlayDe = (nds, ov) => {
  const b = nds.leer(ov.archivo)
  if (!ov.comprimido) return { datos: b, cabeza: b.length, comprimido: false }
  return { ...descomprimirBLZ(b), comprimido: true }
}

// los tres iniciales seguidos, en enteros de 32 bits (así están en el ARM9 y en el overlay de la pantalla)
const trios = (b) => {
  const out = []
  for (let o = 0; o + 12 <= b.length; o += 4) if (INICIALES_HGSS.every((e, k) => u32(b, o + k * 4) === e)) out.push(o)
  return out
}

/** Dónde están los iniciales: una vez en el ARM9 (los Pokémon que te dan, choose_starter.c) y otra en el overlay de
 * las tres Poké Balls (su grito, choose_starter_app.c). Los dibujos salen de los Pokémon del ARM9. Si no sale
 * exactamente así, null */
function buscarIniciales(nds, arm9) {
  if (!arm9) return null
  const enArm9 = trios(arm9.datos)
  if (enArm9.length !== 1) return null
  const enOverlay = []
  for (const ov of nds.overlays) {
    let x
    try {
      x = overlayDe(nds, ov)
    } catch {
      return null
    }
    for (const o of trios(x.datos)) enOverlay.push({ archivo: ov.archivo, id: ov.id, o, comprimido: x.comprimido })
  }
  if (enOverlay.length !== 1) return null
  return { arm9: enArm9[0], overlay: enOverlay[0] }
}

/**
 * Cambia los iniciales en el código y lo vuelve a comprimir en su mismo tamaño. Devuelve { arm9, overlay: { archivo,
 * datos } } (el ARM9 entero, tal como va en la ROM) o null si algo no cabe
 */
export function ponerInicialesHGSS(nds, hallazgo, iniciales) {
  const arm9 = arm9HGSS(nds)
  const ov = nds.overlays.find((x) => x.archivo === hallazgo.overlay.archivo)
  if (!arm9 || !ov) return null
  const x = overlayDe(nds, ov)
  iniciales.forEach((e, k) => {
    pon32(arm9.datos, hallazgo.arm9 + k * 4, e)
    pon32(x.datos, hallazgo.overlay.o + k * 4, e)
  })
  const cerrar = (m, tam) => {
    if (!m.comprimido) return m.datos
    const original = m.cabeza
    const out = comprimirBLZ(m.datos, tam, original)
    if (!out) return null
    // ida y vuelta: lo que descomprima la consola tiene que ser exactamente lo que se quería
    const vuelta = descomprimirBLZ(out).datos
    return vuelta.length === m.datos.length && vuelta.every((v, i) => v === m.datos[i]) ? out : null
  }
  const a = cerrar(arm9, u32(nds.rom, 0x2c))
  const o = cerrar(x, nds.archivos[ov.archivo].fin - nds.archivos[ov.archivo].inicio)
  return a && o ? { arm9: a, overlay: { archivo: ov.archivo, datos: o } } : null
}

// Zona de cada tabla de salvajes: la tabla de cabeceras de mapa del ARM9 (include/map_header.h, 24 bytes por mapa; +0
// la tabla de salvajes, 255 ninguna; +18 el lugar). Se encuentra porque la columna de lugares tiene que ser entera la
// de gen4.json (mapasHG)
function tablaDeMapas(arm9, mapas) {
  if (!arm9 || !mapas?.length) return -1
  const b = arm9.datos
  let hallada = -1
  for (let x = 0; x + mapas.length * 24 <= b.length; x += 4) {
    if (b[x + 24 * 60 + 18] !== (mapas[60] & 0xff)) continue
    if (!mapas.every((s, i) => b[x + i * 24 + 18] === (s & 0xff))) continue
    if (hallada >= 0) return -1
    hallada = x
  }
  return hallada
}

// Los guiones eligen el equipo de tu rival comparando tu inicial (orden 0x00CE, GetStarterChoice):
// «CE var; Compare var, 152; GoToIfNe …; Compare var, 155; GoToIfNe …» y lo que queda es Totodile. Son ocho guiones
// (res: files/fielddata/script/scr_seq); si no salen los ocho, no se toca ninguno
const GUIONES_CON_INICIAL = 8
export function buscarComparacionesHGSS(narc) {
  const out = []
  let guiones = 0
  narc.archivos.forEach((b, guion) => {
    let aqui = 0
    const compara = (o, v, e) => u16(b, o) === 0x11 && u16(b, o + 2) === v && u16(b, o + 4) === e && u16(b, o + 6) === 0x1c
    for (let o = 0; o + 12 <= b.length; o++) {
      if (u16(b, o) !== 0xce) continue
      const v = u16(b, o + 2)
      if (!compara(o + 4, v, 152)) continue
      for (let p = o + 12; p < o + 48 && p + 8 <= b.length; p++) {
        if (!compara(p, v, 155)) continue
        out.push({ guion, o: o + 8, k: 0 }, { guion, o: p + 4, k: 1 })
        aqui++
        break
      }
    }
    if (aqui) guiones++
  })
  return guiones === GUIONES_CON_INICIAL ? out : []
}

const SAFARI = 'Safari Zone'

const concursoValido = (b) => b.length === 320 && Array.from({ length: 40 }, (_, k) => u16(b, k * 8)).every(especie)

/** El análisis de una ROM de HeartGold o SoulSilver, con la forma del de analizarDS. datos = { mapasHG, lugaresHG } */
export function analizarHGSS(nds, datos, idioma) {
  const codigo = nds.cabecera.codigo
  const j = JUEGOS_HGSS[codigo.slice(0, 3)]
  const mal = () => new Error(tx('No reconozco los datos de esta ROM de HeartGold o SoulSilver. Usa la original.', 'I do not recognise the data in this HeartGold or SoulSilver ROM. Use the original one.'))
  const id = (ruta) => {
    const k = nds.porRuta(ruta)
    if (k === null) throw mal()
    return k
  }
  const archivos = { salvajes: id(j.salvajes), ...Object.fromEntries(Object.entries(RUTAS).map(([k, r]) => [k, id(r)])) }
  const narc = (k) => leerNARC(nds.leer(archivos[k])).archivos
  const personal = narc('personal')
  const salvajes = narc('salvajes')
  const trdata = narc('trdata')
  if (personal.length < NUM_ESPECIES || personal[1].length !== 44 || !salvajes.length || salvajes.some((b) => b.length !== TAM_TABLA) || trdata.some((b) => b.length !== 20)) throw mal()
  const guiones = id(RUTA_GUIONES)
  const textos = id(RUTA_TEXTOS)

  const arm9 = arm9HGSS(nds)
  const iniciales = buscarIniciales(nds, arm9)
  const zonas = {}
  const tabla = tablaDeMapas(arm9, datos.mapasHG)
  if (tabla >= 0)
    datos.mapasHG.forEach((lugar, i) => {
      const w = arm9.datos[tabla + i * 24]
      const nombre = datos.lugaresHG?.[lugar]
      // «Safari Zone» es aquí el exterior de la entrada: los Pokémon del Safari van aparte (a/2/3/0) y no se tocan
      if (w !== 0xff && w < salvajes.length && nombre && nombre !== SAFARI) (zonas[w] ||= []).includes(nombre) || zonas[w].push(nombre)
    })

  // Golpe Cabeza va por mapa, sin pasar por el código
  let cabeza = null
  const idCabeza = nds.porRuta(RUTA_CABEZA)
  if (idCabeza !== null) {
    const a = leerNARC(nds.leer(idCabeza)).archivos
    if (a.length === datos.mapasHG?.length && a.every((b) => b.length === 4 || b.length >= 76)) cabeza = { archivo: idCabeza, zonas: datos.mapasHG.map((l) => (datos.lugaresHG?.[l] !== SAFARI && datos.lugaresHG?.[l]) || null), n: a.filter((b) => b.length >= 76).length }
  }
  const idConcurso = nds.porRuta(RUTA_CONCURSO)
  const concurso = idConcurso !== null && concursoValido(nds.leer(idConcurso)) ? idConcurso : null

  return {
    formato: 'nds',
    juego: { codigo, clave: j.clave, nombre: j.nombre, idioma, familia: 'hgss' },
    archivos,
    iniciales,
    zonas,
    cabeza,
    concurso,
    guiones,
    textos,
    comparaInicial: buscarComparacionesHGSS(leerNARC(nds.leer(guiones))),
    salvajes: { n: salvajes.length, conZona: Object.keys(zonas).length },
    entrenadores: { n: trdata.length },
    // lo que en HGSS todavía no se cambia
    maletin: null,
    mt: null,
    variocolor: null,
    mtInfinitas: null,
    mochila: null,
    vagantes: null,
    nombresInicial: null,
    demo: null,
    cuevaVeraz: null,
    dialgaPalkia: null,
    tablaMovs: null,
    movsHuevo: null,
    tutoresMovs: null,
    especiales: null,
    textoGradual: null,
    objetosSuelo: null,
    tiendas: null,
    estaticos: null,
    dados: [],
    regalos: null,
    ocultos: null,
    fosiles: null
  }
}

// --- Salvajes ---
const rango = (n, f) => Array.from({ length: n }, (_, k) => f(k))
const HIERBA = [20, 44, 68] // mañana, día, noche
const RADIO = [92, 94, 96, 98]
const AGUA = { agua: [100, 5], roca: [120, 2], vieja: [128, 5], buena: [148, 5], supercana: [168, 5] }
const ENJAMBRE = [188, 190, 194] // hierba, surf y pesca
const NOCTURNO = 192
// sitios con especie (desplazamientos), en el orden en que se sortean
const HUECOS = [
  ...HIERBA.flatMap((o) => rango(12, (k) => o + k * 2)),
  ...RADIO,
  ...Object.values(AGUA).flatMap(([o, n]) => rango(n, (k) => o + k * 4 + 2)),
  188,
  190,
  192,
  194
]
const PROB_CABEZA = [50, 15, 15, 10, 5, 5]

/**
 * Salvajes de HGSS. tablas: los archivos del NARC de salvajes (se cambian en su sitio). cambiadorDe() da la función
 * «especie de antes → la nueva» de cada tabla (con el mismo criterio que en DP) o null si no se cambian.
 * Devuelve { salvajes, especiales (para las sugerencias), cambiados }
 */
export function salvajesHGSS(nds, an, { tablas, cambiados, cambiadorDe, originales, mult, alias, zonaApp, lista }) {
  const registro = []
  const especiales = []
  const subir = (x) => Math.min(100, Math.round(x * mult))
  const cabeza = an.cabeza ? leerNARC(nds.leer(an.cabeza.archivo)) : null
  const concurso = an.concurso !== null ? nds.leer(an.concurso) : null
  const sitiosCabeza = (b) => (b.length >= 76 ? rango(18, (k) => 4 + k * 4) : [])

  // todas las especies de antes, para el reparto «1 a 1» y «por fuerza»
  const todas = new Set()
  for (const t of tablas) for (const o of HUECOS) if (especie(u16(t, o))) todas.add(u16(t, o))
  for (const b of cabeza?.archivos || []) for (const o of sitiosCabeza(b)) if (especie(u16(b, o))) todas.add(u16(b, o))
  if (concurso) for (let k = 0; k < 40; k++) todas.add(u16(concurso, k * 8))
  if (cambiadorDe) originales(todas)

  const cambiar = (b, sitios) => {
    if (!cambiadorDe) return
    const nuevo = cambiadorDe()
    for (const o of sitios) {
      const era = u16(b, o)
      if (especie(era)) pon16(b, o, nuevo(era))
    }
  }

  tablas.forEach((t, w) => {
    cambiar(t, HUECOS)
    if (mult > 1) {
      for (let k = 0; k < 12; k++) if (t[8 + k]) t[8 + k] = subir(t[8 + k])
      for (const [o, n] of Object.values(AGUA))
        for (let k = 0; k < n; k++) {
          const p = o + k * 4
          if (!u16(t, p + 2)) continue
          t[p + 1] = subir(t[p + 1])
          t[p] = Math.min(t[p + 1], subir(t[p]))
        }
    }
    const zonas = [...new Set((an.zonas[w] || []).map(zonaApp))]
    const reg = { tabla: w, zonas }
    // los ratios: andando, surf, Golpe Roca y las tres cañas; sin ratio, esos huecos no salen nunca
    const huecos = ([o, n]) => rango(n, (k) => [t[o + k * 4], t[o + k * 4 + 1], alias(u16(t, o + k * 4 + 2))])
    if (t[0]) [reg.tierra, reg.tierraDia, reg.tierraNoche] = HIERBA.map((o) => rango(12, (k) => [t[8 + k], t[8 + k], alias(u16(t, o + k * 2))]))
    if (t[1]) reg.agua = huecos(AGUA.agua)
    if (t[2]) reg.roca = huecos(AGUA.roca)
    if (t[3] || t[4] || t[5]) reg.pesca = [AGUA.vieja, AGUA.buena, AGUA.supercana].map((x, k) => (t[3 + k] ? huecos(x) : []))
    const nombres = (sitios) => [...new Set(sitios.map((o) => u16(t, o)).filter(especie).map(alias))]
    if (t[0]) reg.radio = nombres(RADIO)
    reg.enjambre = nombres(ENJAMBRE)
    // la pesca nocturna sustituye de noche al 4.º hueco de la caña buena y al 2.º de la supercaña (encounter_check.c)
    const noche = u16(t, NOCTURNO)
    if (especie(noche) && zonas.length) {
      for (const [metodo, rate, base, k, prob] of [['good-rod', t[4], AGUA.buena[0], 3, 10 / 3], ['super-rod', t[5], AGUA.supercana[0], 1, 30 / 3]]) {
        if (!rate) continue
        reg.nocturno = alias(noche)
        especiales.push({ zonas, metodo, alias: alias(noche), min: t[base + k * 4], max: t[base + k * 4 + 1], prob })
      }
    }
    registro.push(reg)
  })

  if (cabeza) {
    // Cada mapa tiene tres grupos de seis huecos (según el árbol), cada uno de 100 %: el de una zona es la media de
    // los grupos que tienen algo, en todos sus mapas
    const zonaDe = (mapa) => (an.cabeza.zonas[mapa] ? zonaApp(an.cabeza.zonas[mapa]) : null)
    const conAlgo = (b, k) => sitiosCabeza(b).slice(k * 6, k * 6 + 6).some((o) => especie(u16(b, o)))
    const grupos = {}
    cabeza.archivos.forEach((b, mapa) => {
      const zona = zonaDe(mapa)
      if (zona) grupos[zona] = (grupos[zona] || 0) + [0, 1, 2].filter((k) => conAlgo(b, k)).length
    })
    cabeza.archivos.forEach((b, mapa) => {
      const sitios = sitiosCabeza(b)
      if (!sitios.length) return
      cambiar(b, sitios)
      const zona = zonaDe(mapa)
      sitios.forEach((o, k) => {
        if (mult > 1 && u16(b, o)) {
          b[o + 3] = subir(b[o + 3])
          b[o + 2] = Math.min(b[o + 3], subir(b[o + 2]))
        }
        if (zona && especie(u16(b, o))) especiales.push({ zonas: [zona], metodo: 'headbutt', alias: alias(u16(b, o)), min: b[o + 2], max: b[o + 3], prob: PROB_CABEZA[k % 6] / grupos[zona] })
      })
    })
    if (cambiadorDe || mult > 1) cambiados.set(an.cabeza.archivo, escribirNARC(cabeza))
  }

  if (concurso) {
    const parque = zonaApp('National Park')
    for (let juego = 0; juego < 4; juego++) {
      cambiar(concurso, rango(10, (k) => (juego * 10 + k) * 8))
      let antes = 100
      for (let k = 0; k < 10; k++) {
        const o = (juego * 10 + k) * 8
        if (mult > 1) {
          concurso[o + 3] = subir(concurso[o + 3])
          concurso[o + 2] = Math.min(concurso[o + 3], subir(concurso[o + 2]))
        }
        // sale el primero cuyo ratio no supera la tirada (0–99): cada uno, lo que va desde el anterior
        // (hay cuatro listas, según si se tiene la Pokédex Nacional y el día: la media, para que no pase del 100 %)
        const prob = Math.max(0, antes - concurso[o + 4]) / 4
        antes = concurso[o + 4]
        if (especie(u16(concurso, o))) especiales.push({ zonas: [parque], metodo: 'bug-contest', alias: alias(u16(concurso, o)), min: concurso[o + 2], max: concurso[o + 3], prob })
      }
    }
    if (cambiadorDe || mult > 1) cambiados.set(an.concurso, concurso)
  }
  return { salvajes: registro, especiales }
}

// --- Textos de la pantalla de las tres Poké Balls (banco 190 de a/0/2/7) ---
// «So, you like CHIKORITA, the Grass-type Pokémon?»: el nombre (banco 237), el color de su tipo y, en inglés, la
// palabra del tipo, que va escrita en la frase
const BANCO_NOMBRES = 237
const BANCO_ESCENA = 190
const COLOR_TIPO = { grass: 3, bug: 3, fire: 1, water: 2, ice: 2 }
const INGLES = { normal: 'Normal', fighting: 'Fighting', flying: 'Flying', poison: 'Poison', ground: 'Ground', rock: 'Rock', bug: 'Bug', ghost: 'Ghost', steel: 'Steel', fire: 'Fire', water: 'Water', grass: 'Grass', electric: 'Electric', psychic: 'Psychic', ice: 'Ice', dragon: 'Dragon', dark: 'Dark' }

/** Devuelve { msg (el NARC nuevo), tipoViejo (quedan frases con el tipo de antes) } o null si no se reconocen */
export function textosInicialesHGSS(msg, iniciales, tipoDe, idioma, caracteres) {
  const narc = leerNARC(msg)
  const nombres = narc.archivos[BANCO_NOMBRES] && leerTextos(narc.archivos[BANCO_NOMBRES]).textos
  const escena = narc.archivos[BANCO_ESCENA] && leerTextos(narc.archivos[BANCO_ESCENA])
  if (!nombres || !escena || nombres.length < NUM_ESPECIES) return null
  const contiene = (cs, v) => v.length > 0 && cs.some((_, i) => v.every((c, k) => cs[i + k] === c))
  if (escena.textos.length > 16 || !INICIALES_HGSS.every((e) => escena.textos.some((cs) => contiene(cs, nombres[e])))) return null
  const tablas = idioma === 'en' && caracteres ? tablasTexto(caracteres) : null
  let tipoViejo = false
  escena.textos = escena.textos.map((cs) => {
    const k = INICIALES_HGSS.findIndex((e) => contiene(cs, nombres[e]))
    if (k < 0) return cs
    const tipo = tipoDe(iniciales[k])[0]
    const cambios = [[nombres[INICIALES_HGSS[k]], nombres[iniciales[k]]]]
    const viejo = tablas && textoACodigos(`${['Grass', 'Fire', 'Water'][k]}-type`, tablas)
    const nuevo = tablas && textoACodigos(`${INGLES[tipo] || 'Normal'}-type`, tablas)
    if (viejo && nuevo) cambios.push([viejo, nuevo])
    else tipoViejo = true
    const c = cambiarNombres(cs, cambios).codigos
    // el color (FFFE FF00, 1 parámetro, color ≠ 0) por el tipo del nuevo
    const color = tipoDe(iniciales[k]).map((x) => COLOR_TIPO[x]).find(Boolean) || 0
    for (let i = 0; i + 3 < c.length; i++) if (c[i] === 0xfffe && c[i + 1] === 0xff00 && c[i + 2] === 1 && c[i + 3] !== 0) c[i + 3] = color
    return c
  })
  narc.archivos[BANCO_ESCENA] = escribirTextos(escena)
  return { msg: escribirNARC(narc), tipoViejo }
}
