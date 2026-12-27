// Motor del randomizer de la 3.ª generación. Trabaja sobre una copia de la ROM y cambia los datos en su
// sitio; lo único que se escribe fuera es el equipo de los entrenadores con Pokémon extra, que va al
// espacio libre del final de la ROM (si lo hay).
//
// ajustes = {
//   semilla,
//   salvajes:     { modo: 'mantener' | 'unoAuno' | 'zona' | 'fuerza', mismaEtapa, sinLegendarios, subirNivel (%),
//                   objeto (todos los salvajes con un objeto de combate, el mismo por especie) },
//   iniciales:    { modo: 'mantener' | 'azar' | 'tresEtapas', triangulo: 'no' | 'clasico' | 'cualquiera', sinLegendarios,
//                   trianguloRepartido (con 'cualquiera': primero se sortean los tipos; false = como antes de la 1.62.1),
//                   rivalFuerte (con 'cualquiera': el rival lleva el que gana al tuyo),
//                   objeto (tu inicial lleva un objeto de combate), objetoRegalos (y los Pokémon de regalo) },
//   entrenadores: { modo: 'mantener' | 'azar' | 'fuerza', mismaEtapa, rivalInicial, sinLegendarios, subirNivel (%),
//                   tema: 'no' | 'clase' | 'azar' (un tipo por entrenador), jefes: 'original' | 'azar' | 'no' (tipo de
//                   líderes, Alto Mando y campeón), evolucionados (nivel desde el que van totalmente evolucionados; 0 = no),
//                   evoNivel (evolucionan por nivel: un Mudkip que llega al 20 ya es Marshtomp),
//                   mejorMoveset: 'no' | 'tope' | 'mejor' (los jefes, rivales y villanos llevan sus mejores movimientos de daño;
//                   'tope' limita la potencia según las medallas que se llevan; mejorMovesetRelleno no se usa),
//                   objetos: 'mantener' | 'jefes' | 'importantes' | 'todos', objetosClase: 'bayas' | 'sensatos',
//                   extraJefes, extraResto (Pokémon de más), nombres (mezclar los nombres) },
//   tipos:        { modo: 'mantener' | 'linea' | 'azar' },
//   habilidades:  { modo: 'mantener' | 'linea' | 'azar', sinSuperguarda, sinMalas, sinTrampa (las que impiden cambiar) },
//   movimientos:  { modo: 'mantener' | 'azar', mismoTipo (%), danino (% de ataques buenos), sinMalos },
//   mt:           { modo: 'mantener' | 'azar', danino (%), campo (mantener Excavar y Daño Secreto) },
//   tutores:      { modo: 'mantener' | 'azar' },
//   compat:       { modo: 'mantener' | 'tipo' | 'azar' | 'total', mo: 'original' | 'igual' | 'todos' },
//   objetosSuelo: { modo: 'mantener' | 'mezclar' | 'azar', ocultos, regalos (de personajes), pc (la Poción del PC) },
//   tiendas:      { modo: 'mantener' | 'azar', basicos },
//   evoluciones:  { imposibles (las de intercambio, por nivel o con piedra) }
//   capturas:     { modo: 'mantener' | 'facil' | 'muyFacil' | 'maximo', legendarios } (ratio de captura mínimo)
//   estaticos:    { modo: 'mantener' | 'azar' | 'fuerza', legendarios (legendario por legendario) }: regalos y fijos
// }
// datos = { especies (gen3.json: índice interno → { p: alias }), legendarios: Set de alias,
//           movimientos: { id → { tipo, potencia } }, caracteres (tabla de texto de gen3.json) }
import { crearAzar } from './azar.js'
// «t» con otro nombre: aquí «t» ya es un tipo o un texto en muchos sitios
import { t as tx } from '../idioma.js'
import {
  TIPOS,
  TIPOS_VALIDOS,
  HABILIDADES,
  SUPERGUARDA,
  HABILIDADES_MALAS,
  HABILIDADES_TRAMPA,
  NUM_ESPECIES,
  INICIALES,
  CLASES,
  MAX_MOVIMIENTO,
  TAM_BASE,
  TAM_MIEMBRO,
  TAM_ENTRENADOR,
  TAM_EVOLUCIONES,
  MT_ORIGINALES,
  NUM_MT,
  NUM_MO,
  MT_DE_CAMPO,
  MOVIMIENTOS_INUTILES,
  MOVIMIENTOS_MALOS,
  FORCEJEO,
  OBJ,
  esMT,
  esMO,
  esObjetoClave,
  GRUPOS_OBJETOS,
  PESOS_SUELO,
  PESOS_TIENDA,
  BASICOS_TIENDA,
  OBJETOS_DE_MISION,
  OBJETO_DE_TIPO,
  OBJETOS_BAYAS,
  OBJETOS_COMBATE,
  CINTA_ELECCION,
  especieValida, OBJETOS_PARA_LLEVAR, BALLS_DE_REGALO
} from './constantes.js'
import { leerBase, leerEvoluciones, leerAprendizaje, leerEntrenadores, leerEntrenador, pon16, pon32, u16, u32, BASE_ROM, TAM_OBJETO, buscarTodas } from './rom.js'
import { rutinaNueva } from './textoInstantaneo.js'
import { ponerOlvidarMO } from './olvidarMO.js'
import { aplicarDivision, TAM_RUTINA } from './fisicoEspecial.js'
import { elegirMoveset, topeDeMedallas } from './mejorMoveset.js'

// Tabla de tipos de la 3.ª gen: a quién pega fuerte cada tipo (para el triángulo de iniciales)
const FUERTE = {
  normal: [],
  fighting: ['normal', 'rock', 'steel', 'ice', 'dark'],
  flying: ['fighting', 'bug', 'grass'],
  poison: ['grass'],
  ground: ['poison', 'rock', 'steel', 'fire', 'electric'],
  rock: ['flying', 'bug', 'fire', 'ice'],
  bug: ['grass', 'psychic', 'dark'],
  ghost: ['ghost', 'psychic'],
  steel: ['rock', 'ice'],
  fire: ['bug', 'steel', 'grass', 'ice'],
  water: ['ground', 'rock', 'fire'],
  grass: ['ground', 'rock', 'water'],
  electric: ['flying', 'water'],
  psychic: ['fighting', 'poison'],
  ice: ['flying', 'ground', 'grass', 'dragon'],
  dragon: ['dragon'],
  dark: ['ghost', 'psychic']
}
const pegaFuerte = (a, b) => (FUERTE[a] || []).includes(b)

// Triángulo de iniciales. Sorteando tres especies hasta que cuadren salía casi siempre Planta, Fuego y Agua, que
// son los tipos con más líneas. Aquí se sortea primero un tipo (todos con la misma probabilidad), luego uno de los
// círculos en los que entra y al final las especies, mejor las que lo tienen como primer tipo. Cada una gana a la
// siguiente y esa no le gana a ella. Devuelve null si no hay ninguno. Con su propio azar
export const trianguloDeTipos = ({ candidatas, tiposDe, semilla }) => {
  const azar = crearAzar(`${semilla}|triangulo`)
  const gana = (x, y) => tiposDe(x).some((a) => tiposDe(y).some((c) => pegaFuerte(a, c)))
  const vence = (x, y) => x !== y && gana(x, y) && !gana(y, x)
  const tipos = Object.keys(FUERTE)
  const circulos = tipos.flatMap((a) => FUERTE[a].flatMap((b) => FUERTE[b].filter((c) => new Set([a, b, c]).size === 3 && pegaFuerte(c, a)).map((c) => [a, b, c])))
  const deTipo = (t) => {
    const suyas = azar.barajar(candidatas.filter((i) => tiposDe(i).includes(t)))
    return [...suyas.filter((i) => tiposDe(i)[0] === t), ...suyas.filter((i) => tiposDe(i)[0] !== t)]
  }
  for (const tipo of azar.barajar(tipos)) {
    for (const circulo of azar.barajar(circulos.filter((c) => c.includes(tipo)))) {
      const [as, bs, cs] = circulo.map(deTipo)
      for (const x of as)
        for (const y of bs) {
          if (!vence(x, y)) continue
          const z = cs.find((z) => vence(y, z) && vence(z, x))
          if (z !== undefined) return [x, y, z]
        }
    }
  }
  return null
}

const TOTAL = (e) => e.stats.reduce((s, x) => s + x, 0)

export const AJUSTES_POR_DEFECTO = {
  salvajes: { modo: 'unoAuno', mismaEtapa: true, sinLegendarios: true, subirNivel: 0, objeto: false },
  iniciales: { modo: 'tresEtapas', triangulo: 'clasico', sinLegendarios: true, rivalFuerte: true, trianguloRepartido: true, objeto: false, objetoRegalos: false },
  entrenadores: {
    modo: 'azar',
    mismaEtapa: true,
    tema: 'no',
    jefes: 'original',
    rivalInicial: true,
    sinLegendarios: true,
    subirNivel: 0,
    evolucionados: 0,
    evoNivel: false,
    mejorMoveset: 'no',
    mejorMovsTodos: false,
    mejorMovsSoloNivel: false,
    objetos: 'mantener',
    objetosClase: 'sensatos',
    extraJefes: 0,
    extraResto: 0,
    nombres: false
  },
  tipos: { modo: 'mantener' },
  habilidades: { modo: 'mantener', sinSuperguarda: true, sinMalas: true, sinTrampa: false },
  movimientos: { modo: 'mantener', mismoTipo: 40, danino: 60, sinMalos: true },
  mt: { modo: 'mantener', danino: 60, campo: true },
  tutores: { modo: 'mantener' },
  compat: { modo: 'mantener', mo: 'original' },
  objetosSuelo: { modo: 'mantener', ocultos: true, regalos: true, pc: true },
  tiendas: { modo: 'mantener', basicos: true },
  evoluciones: { imposibles: true },
  capturas: { modo: 'mantener', legendarios: false },
  estaticos: { modo: 'azar', legendarios: true, vagantes: false },
  // Mejoras de comodidad: no aleatorizan nada ni tiran del azar
  mejoras: { mtInfinitas: false, pcObjetos: false, pcCaramelos: false, textoInstantaneo: false, mochila999: false, recordador: false, variocolores: 0, movimientos: 0, fisicoEspecial: false, olvidarMO: false }
}

// El rival coge el inicial del hueco siguiente al tuyo, y en el juego original ese le gana al tuyo (pret:
// Planta, Fuego, Agua). El triángulo se busca al revés (cada hueco gana al siguiente), así que se les da la
// vuelta después de buscarlo, y el del hueco del centro no se mueve: una partida empezada con él se puede rehacer
// con su semilla. Los entrenadores se sortean con el orden de la búsqueda (`inicialesTirada`) y al final solo se
// cambia quien lleve un inicial movido: de otro modo el objeto o la rama de evolución del rival gastarían otras
// tiradas y cambiarían medio juego
export const ordenDelRival = ([x, y, z]) => [z, y, x]

// La especie que lleva quien en el original llevaba la línea del inicial `k`, sin tocar el azar principal: la misma
// etapa desde el inicial nuevo y, si toca evolucionarlo, la última (con su tipo, si el entrenador tiene uno). En las
// líneas que se ramifican, la rama sale de un azar propio y es la misma en todos sus combates
export const especieDelRival = ({ semilla, inicial, pasos, evolucionar, tema, hijos, tiposDe }) => {
  const avanzar = (x, n) => {
    for (let k = 0; k < n && hijos[x].length; k++) x = crearAzar(`${semilla}|rival|${x}`).elegir(hijos[x])
    return x
  }
  const n = avanzar(inicial, pasos)
  if (!evolucionar) return n
  const f = avanzar(n, 5)
  if (tema === null || tiposDe(f).includes(tema)) return f
  const hojas = (function recoger(x) {
    return hijos[x].length ? hijos[x].flatMap(recoger) : [x]
  })(n).filter((x) => tiposDe(x).includes(tema))
  return hojas[0] ?? f
}

// Ningún salvaje se queda como era: si el sorteo le da a una especie ella misma, se le busca otra de `lista` que
// no tenga nadie (`usadas`). Va con su propio azar y solo toca esos casos: el resto sale igual con la misma semilla
export const otraQueNoSea = (especie, lista, usadas, azar) => {
  const otras = lista.filter((i) => i !== especie)
  if (!otras.length) return especie
  const libres = otras.filter((i) => !usadas?.has(i))
  return azar.elegir(libres.length ? libres : otras)
}

// El triángulo clásico sortea cada hueco por su tipo, así que una especie de dos de ellos (Lotad, de Planta y Agua)
// puede salir dos veces. Solo se vuelve a sortear la repetida, con su propio azar
export const sinInicialRepetido = (elegidas, porTipo, semilla) => {
  const azar = crearAzar(`${semilla}|iniciales`)
  const out = [...elegidas]
  for (let k = 1; k < out.length; k++) {
    if (!out.slice(0, k).includes(out[k])) continue
    // si en su tipo no hay otra, se cambia la primera de las dos
    for (const j of [k, out.indexOf(out[k])]) {
      const libres = porTipo[j].filter((x) => !out.includes(x))
      if (!libres.length) continue
      out[j] = azar.elegir(libres)
      break
    }
  }
  return out
}

/**
 * De dónde salen los Pokémon de más de un entrenador: un pelín mejores que lo que ya lleva, entre la media del total de
 * sus estadísticas base y un 15 % más (si salen menos de 5, los 8 que más se acerquen). Con tema, de ese tipo.
 * Los legendarios no evolucionan y colaban como «primera etapa» hasta en el primer gimnasio: solo entran si su más
 * fuerte ya llega a 500, sin sacarle más de 100 puntos, y como mucho uno añadido por entrenador.
 *   equipo[0…desde−1]: los suyos · destino: especies posibles · leyendas: todos los legendarios ·
 *   vale(x, k): las que cuadran con su nivel
 */
export const candidatosRefuerzo = ({ equipo, desde, k, destino, leyendas, tema, tiposDe, total, legendario, vale }) => {
  const suyos = equipo.slice(0, desde).map((m) => m.esp)
  const normales = suyos.filter((x) => !legendario(x))
  const referencia = normales.length ? normales : suyos
  const media = referencia.reduce((s, x) => s + total(x), 0) / referencia.length
  const yaEstan = new Set(equipo.filter((_, j) => j !== k && j < Math.max(k, desde)).map((x) => x.esp))
  const sinLeyenda = destino.filter((x) => !legendario(x) && !yaEstan.has(x))
  let lista = sinLeyenda.filter((x) => vale(x, k))
  if (!lista.length) lista = sinLeyenda
  if (tema !== null) {
    const delTipo = lista.filter((x) => tiposDe(x).includes(tema))
    if (delTipo.length) lista = delTipo
  }
  const justos = lista.filter((x) => total(x) >= media && total(x) <= media * 1.15)
  const base = justos.length >= 5 ? justos : [...lista].sort((x, y) => Math.abs(total(x) - media * 1.07) - Math.abs(total(y) - media * 1.07)).slice(0, 8)
  const fuerte = Math.max(...suyos.map(total))
  if (fuerte < 500 || equipo.some((m, j) => j >= desde && j !== k && legendario(m.esp))) return base
  const leyendasJustas = leyendas.filter((x) => total(x) <= fuerte + 100 && !yaEstan.has(x) && vale(x, k) && (tema === null || tiposDe(x).includes(tema)))
  return [...base, ...leyendasJustas]
}

// El motor sortea los Pokémon de más como siempre y aquí se sustituyen, con un azar propio: así, con la misma semilla,
// el resto de la ROM sale igual que antes. Cambia equipo[desde…] en su sitio y devuelve esos huecos
export const cambiarRefuerzos = ({ azar, objetosDe, objetoDeTipo, ...de }) => {
  const { equipo, desde, tiposDe } = de
  const huecos = []
  for (let k = desde; k < equipo.length; k++) {
    const m = equipo[k]
    const lista = candidatosRefuerzo({ ...de, k })
    if (!lista.length) continue
    const viejo = m.esp
    m.esp = azar.elegir(lista)
    huecos.push(k)
    // el objeto, que le siga cuadrando: el de su tipo, por el del nuevo; uno que ya no le vale, por otro
    if (!m.objeto) continue
    if (tiposDe(viejo).some((x) => objetoDeTipo(x) === m.objeto)) m.objeto = objetoDeTipo(tiposDe(m.esp)[0]) || m.objeto
    else if (!objetosDe(m.esp).includes(m.objeto)) {
      const usados = new Set(equipo.map((x) => x.objeto))
      const libres = objetosDe(m.esp).filter((o) => !usados.has(o))
      if (libres.length) m.objeto = azar.elegir(libres)
    }
  }
  return huecos
}

// Al rival se le pone su inicial después de sortear el equipo, así que un compañero (o el Pokémon de más) puede
// quedar con la misma especie o el mismo objeto que él. Solo se cambia a ese compañero, con un azar propio.
//   equipo: [{ esp, objeto }] ya corregido (se cambia en su sitio) · rivales: los huecos del inicial · puestas y
//   objetosPuestos: lo que ha escrito la corrección · sorteado(k): si ese hueco salió de un sorteo (los que se
//   mantienen no se tocan) · candidatas(k): las especies que valen en ese hueco, ya evolucionadas si toca
// Devuelve los huecos cambiados
export const sinRepetirAlRival = ({ azar, equipo, rivales, puestas, objetosPuestos, sorteado, candidatas, objetosDe, objetoDeTipo, tiposDe }) => {
  const cambiados = new Set()
  const deLosDemas = (k) => new Set(equipo.map((m, j) => (j === k ? 0 : m.objeto)).filter(Boolean))
  equipo.forEach((m, k) => {
    if (rivales.has(k) || !sorteado(k) || !puestas.has(m.esp)) return
    const enEquipo = new Set(equipo.map((x) => x.esp))
    const libres = candidatas(k).filter((x) => !enEquipo.has(x))
    if (!libres.length) return
    const viejo = m.esp
    m.esp = azar.elegir(libres)
    cambiados.add(k)
    // si llevaba el objeto de su tipo, el del tipo nuevo
    if (m.objeto && tiposDe(viejo).some((x) => objetoDeTipo(x) === m.objeto)) {
      const nuevo = objetoDeTipo(tiposDe(m.esp)[0])
      if (nuevo && !deLosDemas(k).has(nuevo)) m.objeto = nuevo
    }
  })
  equipo.forEach((m, k) => {
    if (rivales.has(k) || !m.objeto || !objetosPuestos.has(m.objeto)) return
    const usados = deLosDemas(k)
    const libres = objetosDe(m.esp).filter((o) => !usados.has(o))
    if (!libres.length) return
    m.objeto = azar.elegir(libres)
    cambiados.add(k)
  })
  return cambiados
}

// Los JSON de static/lx que no cargan llegan vacíos (datos.js): sin esta comprobación saldría otra ROM, sin quitar
// legendarios o sin cambiar movimientos, y nadie se enteraría. partes: { archivo[:parte]: lo que se ha leído de él }
export const exigirDatos = (partes) => {
  const hay = (v) => (v instanceof Set ? v.size : v ? Object.keys(v).length : 0) > 0
  const faltan = [...new Set(Object.entries(partes).filter(([, v]) => !hay(v)).map(([k]) => k.split(':')[0]))]
  if (faltan.length)
    throw new Error(
      tx(
        `No se han podido cargar datos de Lockedex (${faltan.join(', ')}), así que no se ha hecho nada. Vuelve a intentarlo.`,
        `Some Lockedex data could not be loaded (${faltan.join(', ')}), so nothing was done. Try again.`
      )
    )
}

// RojoFuego y VerdeHoja: con una sola MT en la lista, el juego pinta toda la tienda como de MT (pret/pokefirered,
// shop.c, MART_TYPE_TMHM) y para lo que no es MT busca un movimiento fuera de la tabla: pisa la memoria (sprites
// rayados y guardado roto). Una tienda de MT sigue vendiendo solo MT y en las demás no entra ninguna. Se corrige
// después del sorteo, con un azar propio por tienda: lo demás sale igual con la misma semilla
const deMezcla = (lista) => lista.some(esMT) && !lista.every(esMT)
export const tiendaSinMezcla = (antes, ahora, semilla, k) => {
  const deMT = antes.every(esMT)
  if (ahora.every((o) => esMT(o) === deMT)) return ahora
  const azar = crearAzar(`${semilla}|tiendas-mt|${k}`)
  const validos = Object.keys(PESOS_TIENDA).filter((g) => (g === 'mt') === deMT).flatMap((g) => GRUPOS_OBJETOS[g])
  const out = ahora.filter((o) => esMT(o) === deMT)
  while (out.length < ahora.length) {
    const o = azar.elegir(validos)
    if (!out.includes(o)) out.push(o)
  }
  return out.sort((x, y) => x - y)
}

// Ajustes completos: los que faltan (de versiones anteriores del registro), con su valor por defecto
export const completarAjustes = (entrada = {}) => {
  const out = { ...AJUSTES_POR_DEFECTO, ...entrada }
  for (const k of Object.keys(AJUSTES_POR_DEFECTO)) out[k] = { ...AJUSTES_POR_DEFECTO[k], ...(entrada?.[k] || {}) }
  // antes era una casilla: «Líderes y Alto Mando con su tipo»
  if (entrada?.entrenadores && !('jefes' in entrada.entrenadores) && entrada.entrenadores.lideresTipo === false) out.entrenadores.jefes = 'no'
  delete out.entrenadores.lideresTipo
  return out
}

// Los mismos ajustes con todo lo que sortea quieto: quedan las mejoras de comodidad, las capturas y la dificultad
// (subir niveles, evolucionar, Pokémon de más y objetos de los entrenadores). Es lo que se crea con «Aleatorizar: No»
export const sinAleatorizar = (ajustesEntrada) => {
  const a = completarAjustes(ajustesEntrada)
  const con = (k, v) => ({ ...a[k], ...v })
  const quieto = (k) => con(k, { modo: 'mantener' })
  return {
    ...a,
    salvajes: con('salvajes', { modo: 'mantener', objeto: false }),
    iniciales: con('iniciales', { modo: 'mantener', objeto: false, objetoRegalos: false }),
    entrenadores: con('entrenadores', { modo: 'mantener', nombres: false }),
    tipos: quieto('tipos'),
    habilidades: quieto('habilidades'),
    movimientos: quieto('movimientos'),
    mt: quieto('mt'),
    tutores: quieto('tutores'),
    compat: con('compat', { modo: 'mantener', mo: 'original' }),
    objetosSuelo: quieto('objetosSuelo'),
    tiendas: quieto('tiendas'),
    evoluciones: con('evoluciones', { imposibles: false }),
    estaticos: quieto('estaticos')
  }
}

// Dificultad: lo que sube la exigencia de la partida sin sortear nada (subir niveles de salvajes y entrenadores,
// evolucionar con el nivel o desde un nivel, Pokémon de más y objetos de los entrenadores)
export const hayDificultad = (ajustesEntrada) => {
  const a = completarAjustes(ajustesEntrada)
  const e = a.entrenadores
  return !!(+a.salvajes.subirNivel || +e.subirNivel || +e.evolucionados || e.evoNivel || (e.mejorMoveset && e.mejorMoveset !== 'no') || +e.extraJefes || +e.extraResto || e.objetos !== 'mantener')
}

// ¿Sortea algo? Todo lo que cambia qué sale o qué lleva: especies, tipos, habilidades, movimientos, MT, objetos,
// tiendas, nombres, evoluciones imposibles, objetos de los Pokémon salvajes y de los iniciales
export const haySorteo = (ajustesEntrada) => {
  const a = completarAjustes(ajustesEntrada)
  const quieto = (k) => a[k].modo === 'mantener'
  return !(
    ['salvajes', 'iniciales', 'entrenadores', 'tipos', 'habilidades', 'movimientos', 'mt', 'tutores', 'compat', 'objetosSuelo', 'tiendas', 'estaticos'].every(quieto) &&
    a.compat.mo === 'original' &&
    !a.evoluciones.imposibles &&
    !a.salvajes.objeto &&
    !a.iniciales.objeto &&
    !a.iniciales.objetoRegalos &&
    !a.entrenadores.nombres
  )
}

// ¿Los ajustes solo piden mejoras de comodidad (y capturas y dificultad)? Entonces la ROM no está aleatorizada y la
// run no se marca. Las capturas más fáciles y la dificultad cuentan como comodidad: no sortean nada
export const soloMejoras = (ajustesEntrada) => {
  const a = completarAjustes(ajustesEntrada)
  return !haySorteo(a) && (Object.values(a.mejoras).some(Boolean) || a.capturas.modo !== 'mantener' || hayDificultad(a))
}

// Lo que se añade al PC al empezar una partida nueva (en la 3.ª gen un hueco admite 999 de cada cosa)
const REPELENTE_MAXIMO = 84
const ULTRA_BALL = 2
const CARAMELO_RARO = 68
// Lo que cobra el recordador de movimientos: una Escama Corazón (RS y E) o dos Minisetas o una Seta Grande (FRLG)
const ESCAMA_CORAZON = 111
const SETA_GRANDE = 104
export const EXTRAS_PC = { pcObjetos: [[REPELENTE_MAXIMO, 999], [ULTRA_BALL, 999]], pcCaramelos: [[CARAMELO_RARO, 999]], recordador: [[ESCAMA_CORAZON, 999]] }
const extrasPC = (k, familia) => (k === 'recordador' && familia === 'frlg' ? [[SETA_GRANDE, 999]] : EXTRAS_PC[k])
// La tabla nueva (hasta cuatro objetos y el final) va cerca del final del espacio libre: los equipos con Pokémon
// de más lo llenan desde el principio, así que no se pisan y lo aleatorio no cambia de sitio
export const sitioTablaPC = (analisis) => (analisis.libre ? (analisis.libre.fin - 0x120) & ~15 : null)
const TAM_TABLA_PC = 32
// la rutina de la división físico/especial, justo antes
export const sitioDivision = (analisis) => (analisis.libre ? sitioTablaPC(analisis) - TAM_RUTINA : null)

// Qué mejoras admite esta ROM
// Más variocolores. Nivel 0: como siempre (8 de 65536, 1/8192). Del 1 al 7 se duplica la proporción cada vez: ×2
// (1/4096) … ×128 (1/64). El juego cuenta variocolor lo que da «(TID ^ SID ^ PID alto ^ PID bajo) < 8»; en cada
// sitio donde lo comprueba se cambia «cmp rX, #7» por «lsrs rX, rX, #(3 + nivel)»: el resultado es 0 (y el cero
// activa la bandera Z) justo cuando el valor es menor que 8 << nivel. El salto «bls» pasa a «beq» y «bhi» a «bne»
export const NIVELES_VARIOCOLOR = 7
export const umbralVariocolor = (nivel) => 8 << Math.max(0, Math.min(NIVELES_VARIOCOLOR, nivel | 0))
export const mejorasDisponibles = (analisis) => {
  // (la tabla del PC es igual en toda la 3.ª gen; en Rubí y Zafiro, como en Esmeralda: el gasto de MT y el variocolor
  // salen con el mismo código compilado; el texto instantáneo tiene su propia firma, porque su motor de texto es otro)
  const pc = !!(['frlg', 'e', 'rs'].includes(analisis?.juego?.familia) && analisis.objetoPC && analisis.libre)
  return { mtInfinitas: !!analisis?.gastoMT, olvidarMO: analisis?.listaMO !== null && analisis?.listaMO !== undefined, pcObjetos: pc, pcCaramelos: pc, recordador: pc, textoInstantaneo: !!analisis?.textoGradual, mochila999: !!analisis?.mochila999, variocolores: !!analisis?.variocolor, movimientos: analisis?.tablaMovs !== null && analisis?.tablaMovs !== undefined, fisicoEspecial: !!(analisis?.division && analisis.libre) }
}

// La tabla del PC no tiene sitio para más: se escribe otra y se cambia la dirección que usa el juego. Se conserva
// el objeto que hubiera (la Poción, o lo que le haya tocado en una ROM aleatoria)
const ponerObjetosPC = (b, analisis, extras) => {
  const vieja = analisis.objetoPC.o
  const nueva = sitioTablaPC(analisis)
  if (b.subarray(nueva, nueva + TAM_TABLA_PC).some((x) => x !== 0xff)) return false
  const u = (o) => b[o] | (b[o + 1] << 8)
  const habia = [u(vieja), u(vieja + 2)]
  const lista = [...(extras.some(([i]) => i === habia[0]) ? [] : [habia]), ...extras, [0, 0]]
  // las direcciones que apuntan a la tabla (a su principio o, según la edición, a las cantidades)
  const punteros = []
  for (let o = 0; o + 4 <= b.length; o += 4) {
    if (b[o + 3] !== 0x08) continue
    const d = (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) - vieja
    if (d === 0 || d === 2) punteros.push({ o, d })
  }
  if (!punteros.some((p) => p.d === 0)) return false
  lista.forEach(([i, n], k) => (pon16(b, nueva + k * 4, i), pon16(b, nueva + k * 4 + 2, n)))
  for (const p of punteros) {
    const dir = BASE_ROM + nueva + p.d
    b.set([dir & 0xff, (dir >> 8) & 0xff, (dir >> 16) & 0xff, dir >>> 24], p.o)
  }
  return true
}

// Actualizar movimientos: potencia (nivel 1) y también precisión y PP (nivel 2) de la tabla de movimientos de la ROM
// (12 bytes cada uno: efecto, potencia, tipo, precisión, PP…) a los valores actuales de movimientos.json (PokéAPI).
// Solo los ataques de daño normal: los de potencia 0 o 1 en la ROM (daño fijo, KO de un golpe, potencia variable:
// Gancho Alto, Retribución, Latigazo…) no se tocan. El tipo tampoco, y los 3.ª gen siguen sin la división físico/especial.
// Es idempotente (escribe lo mismo cada vez). Devuelve cuántos movimientos han cambiado
export const actualizarMovimientos = (b, analisis, movimientos, nivel) => {
  if (!nivel || analisis?.tablaMovs === null || analisis?.tablaMovs === undefined || !movimientos) return 0
  let n = 0
  for (const m of Object.values(movimientos)) {
    // (Corte Furia, 210, duplica su potencia en cada golpe seguido: con 40 en vez de 10 llegaría a 640)
    if (!m || m.id < 1 || m.id > 354 || m.id === 210) continue
    const o = analisis.tablaMovs + (m.id - 1) * 12
    const pot = +m.potencia
    if (b[o + 1] <= 1 || !(pot > 1) || pot > 255) continue
    let cambia = b[o + 1] !== pot
    b[o + 1] = pot
    if (nivel >= 2) {
      const prec = m.precision === null || m.precision === undefined ? null : +m.precision
      const pp = +m.pp
      if (prec !== null && prec >= 1 && prec <= 100) (cambia ||= b[o + 3] !== prec), (b[o + 3] = prec)
      if (pp >= 1 && pp <= 64) (cambia ||= b[o + 4] !== pp), (b[o + 4] = pp)
    }
    if (cambia) n++
  }
  return n
}

// Pone en `b` (la ROM, que se cambia en su sitio) las mejoras pedidas. Devuelve las que ha podido poner y los
// avisos de las que no
export const aplicarMejoras = (b, analisis, mejoras = {}, datos = null) => {
  const hechas = {}
  const avisos = []
  const nivelMovs = Math.max(0, Math.min(2, Math.round(+mejoras.movimientos || 0)))
  if (nivelMovs) {
    if (datos?.movimientos && analisis.tablaMovs !== null && analisis.tablaMovs !== undefined) {
      actualizarMovimientos(b, analisis, datos.movimientos, nivelMovs)
      hechas.movimientos = nivelMovs
    } else avisos.push(tx('No encuentro en esta ROM la tabla de movimientos: irán como siempre.', 'Cannot find the move table in this ROM: moves will be as usual.'))
  }
  if (mejoras.fisicoEspecial) {
    if (aplicarDivision(b, analisis.division, datos?.movimientos, sitioDivision(analisis), analisis.juego.idioma)) hechas.fisicoEspecial = true
    else avisos.push(tx('No he podido separar físico y especial en esta ROM: seguirá yendo por el tipo.', 'Could not split physical and special in this ROM: the type still decides.'))
  }
  if (mejoras.mtInfinitas) {
    if (analisis.gastoMT) {
      // se quita el «bl» que la saca de la mochila: dos «nop» (mov r8, r8)
      for (const o of analisis.gastoMT) b.set([0xc0, 0x46, 0xc0, 0x46], o)
      hechas.mtInfinitas = true
    } else avisos.push(tx('No encuentro en esta ROM dónde se gastan las MT: se gastarán como siempre.', 'Cannot find where TMs are used up in this ROM: they will be used up as usual.'))
  }
  if (mejoras.olvidarMO) {
    if (analisis.listaMO !== null && analisis.listaMO !== undefined) {
      ponerOlvidarMO(b, analisis.listaMO)
      hechas.olvidarMO = true
    } else avisos.push(tx('No encuentro en esta ROM la lista de MO: no se podrán olvidar.', 'Cannot find the HM list in this ROM: HMs cannot be forgotten.'))
  }
  const nivelVario = Math.max(0, Math.min(NIVELES_VARIOCOLOR, Math.round(+mejoras.variocolores || 0)))
  if (nivelVario) {
    if (analisis.variocolor) {
      for (const o of analisis.variocolor) {
        const r = (b[o + 1] & 7)
        const s = 3 + nivelVario
        b.set([(r << 3) | r | ((s & 3) << 6), 0x08 | (s >> 2)], o) // lsrs rX, rX, #s
        b[o + 3] = b[o + 3] === 0xd9 ? 0xd0 : 0xd1 // bls → beq, bhi → bne
      }
      hechas.variocolores = nivelVario
    } else avisos.push(tx('No encuentro en esta ROM dónde se decide el variocolor: saldrán como siempre.', 'Cannot find where shininess is decided in this ROM: shinies will be as usual.'))
  }
  const pedidos = Object.keys(EXTRAS_PC).filter((k) => mejoras[k])
  if (pedidos.length) {
    if (mejorasDisponibles(analisis).pcObjetos && ponerObjetosPC(b, analisis, pedidos.flatMap((k) => extrasPC(k, analisis.juego.familia)))) for (const k of pedidos) hechas[k] = true
    else avisos.push(tx('No he podido añadir objetos al PC en esta ROM.', 'Could not add items to the PC in this ROM.'))
  }
  if (mejoras.textoInstantaneo) {
    if (analisis.textoGradual) {
      b.set(rutinaNueva(analisis.textoGradual, b), analisis.textoGradual.o)
      hechas.textoInstantaneo = true
    } else avisos.push(tx('No encuentro en esta ROM la rutina que pinta el texto: irá como siempre.', 'Cannot find the text printing routine in this ROM: text will work as usual.'))
  }
  if (mejoras.mochila999) {
    if (analisis.mochila999) {
      for (const [o, bytes] of analisis.mochila999) b.set(bytes, o)
      hechas.mochila999 = true
    } else avisos.push(tx('No encuentro en esta ROM dónde se limita la mochila: seguirá en 99 por hueco.', 'Cannot find where the bag is limited in this ROM: it stays at 99 per slot.'))
  }
  return { hechas, avisos }
}

// Las mejoras que esta ROM no admite van apagadas al motor (como lo que DS aún no cambia): unos ajustes
// heredados de otra ROM no deben dar avisos ni quedar apuntados como puestos
export const mejorasPosibles = (ajustes, analisis) => {
  const hay = mejorasDisponibles(analisis)
  return { ...ajustes, mejoras: Object.fromEntries(Object.entries(completarAjustes(ajustes).mejoras).map(([k, v]) => [k, hay[k] ? (typeof v === 'number' ? v : !!v) : typeof v === 'number' ? 0 : false])) }
}

// Capturas más fáciles: un ratio de captura mínimo (byte 8 de las estadísticas base; 255 es el de Zigzagoon o
// Caterpie, 45 el de un inicial, 3 el de un legendario). No usa el azar. Devuelve el modo puesto, o null
const MINIMOS_CAPTURA = { facil: 120, muyFacil: 200, maximo: 255 }
const subirCapturas = (b, base, especies, esLegendario, capturas) => {
  const minimo = MINIMOS_CAPTURA[capturas?.modo]
  if (!minimo) return null
  for (const i of especies) {
    if (esLegendario(i) && !capturas.legendarios) continue
    if (b[base[i].o + 8] < minimo) b[base[i].o + 8] = minimo
  }
  return capturas.modo
}

// La ROM de siempre con las mejoras de comodidad (y las capturas) y nada más
export const crearRomMejoras = (rom, analisis, ajustesEntrada, datos) => {
  const ajustes = completarAjustes(ajustesEntrada)
  // con dificultad (niveles, evoluciones, Pokémon de más…) lo hace el motor entero, con todo lo que sortea quieto
  if (hayDificultad(ajustes)) {
    const r = aleatorizar(rom, analisis, mejorasPosibles(sinAleatorizar(ajustes), analisis), datos)
    const hechas = { ...(r.registro.mejoras || {}), ...(ajustes.capturas.modo !== 'mantener' ? { capturas: ajustes.capturas.modo } : {}), dificultad: true }
    return { rom: r.rom, hechas, avisos: r.registro.avisos || [], registro: r.registro }
  }
  const b = new Uint8Array(rom)
  let capturas = null
  if (ajustes.capturas.modo !== 'mantener') {
    exigirDatos({ 'gen3.json': datos?.especies, 'especies.json': datos?.legendarios })
    const esLegendario = (i) => datos.legendarios.has(datos.especies?.[i]?.p || `#${i}`)
    capturas = subirCapturas(b, leerBase(b, analisis.base), Array.from({ length: NUM_ESPECIES }, (_, i) => i).filter(especieValida), esLegendario, ajustes.capturas)
  }
  const { hechas, avisos } = aplicarMejoras(b, analisis, mejorasPosibles(ajustes, analisis).mejoras, datos)
  return { rom: b, hechas: { ...hechas, ...(capturas ? { capturas } : {}) }, avisos }
}

export const aleatorizar = (rom, analisis, ajustesEntrada, datos) => {
  const ajustes = completarAjustes(ajustesEntrada)
  exigirDatos({ 'gen3.json': datos?.especies, 'gen3.json:caracteres': datos?.caracteres, 'especies.json': datos?.legendarios, 'movimientos.json': datos?.movimientos })
  for (const [k, es, en] of [['base', 'las estadísticas', 'the base stats'], ['evoluciones', 'las evoluciones', 'the evolutions'], ['aprendizaje', 'los movimientos por nivel', 'the level-up moves']])
    if (analisis[k] === null || analisis[k] === undefined) throw new Error(tx(`No se puede aleatorizar: no encuentro ${es} en la ROM.`, `Cannot randomize: ${en} could not be found in the ROM.`))
  const b = new Uint8Array(rom) // copia: la original no se toca
  const azar = crearAzar(ajustes.semilla)
  const familia = analisis.juego.familia
  const alias = (i) => datos.especies?.[i]?.p || `#${i}`
  const legendario = (i) => datos.legendarios?.has(alias(i))
  const avisos = []

  // --- Datos de la ROM ---
  const base = leerBase(b, analisis.base)
  const tiposOriginales = base.map((e) => [...e.tipos])
  const evos = leerEvoluciones(b, analisis.evoluciones)
  const apr = leerAprendizaje(b, analisis.aprendizaje)
  const todas = Array.from({ length: NUM_ESPECIES }, (_, i) => i).filter(especieValida)

  // Familias: padre de cada especie, etapa (1 = básica) y hijos
  const padre = []
  const hijos = Array.from({ length: NUM_ESPECIES }, () => [])
  evos.forEach((lista, i) =>
    lista.forEach((e) => {
      if (especieValida(e.destino) && padre[e.destino] === undefined) {
        padre[e.destino] = i
        if (!hijos[i].includes(e.destino)) hijos[i].push(e.destino)
      }
    })
  )
  const raiz = (i) => {
    let r = i
    for (let n = 0; n < 5 && padre[r] !== undefined; n++) r = padre[r]
    return r
  }
  const etapa = (i) => {
    let n = 1
    for (let r = i; padre[r] !== undefined && n < 5; r = padre[r]) n++
    return n
  }
  const profundidad = (i) => (hijos[i].length ? 1 + Math.max(...hijos[i].map(profundidad)) : 1)
  // n pasos de evolución desde x (si se ramifica, una rama al azar) y la última etapa de su línea
  const avanzar = (x, n) => {
    for (let k = 0; k < n && hijos[x].length; k++) x = azar.elegir(hijos[x])
    return x
  }
  const final = (x) => avanzar(x, 5)
  // Evolución con el nivel (pret/pokeemerald, constants/pokemon.h): EVO_LEVEL 4; Tyrogue según Ataque y Defensa 8, 9 y 10
  // (mayor, igual, menor); Wurmple a Silcoon 11 o a Cascoon 12; Nincada a Ninjask 13. El 14 (Shedinja) no es una evolución
  // sino un extra de la de Nincada: no se usa. Si una especie tiene varias, Tyrogue va por sus estadísticas base y
  // Wurmple se sortea con un azar propio (el principal no se toca). Se repite mientras el nivel llegue a la siguiente
  const METODOS_NIVEL = [4, 8, 9, 10, 11, 12, 13]
  const evoPorNivel = (esp, nivel, clave, tema = null) => {
    for (let paso = 0; paso < 4; paso++) {
      const c = (evos[esp] || []).filter((e) => METODOS_NIVEL.includes(e.metodo) && e.param > 0 && e.param <= nivel && especieValida(e.destino) && (tema === null || base[e.destino].tipos.includes(tema)))
      if (!c.length) break
      let e = c[0]
      if (c.length > 1) {
        const [, atq, def] = base[esp].stats
        const metodo = atq > def ? 8 : atq < def ? 10 : 9
        e = c.find((x) => x.metodo === metodo) || crearAzar(`${ajustes.semilla}|evoNivel|${clave}|${paso}`).elegir(c)
      }
      esp = e.destino
    }
    return esp
  }
  const nombreTipo = (t) => TIPOS[t] || 'normal'
  // Etapa «relativa» para cambiar básicos por básicos y finales por finales
  const categoria = (i) => (padre[i] === undefined ? (hijos[i].length ? 'basica' : 'unica') : hijos[i].length ? 'media' : 'final')
  const deSuEtapa = (orig, lista) => {
    const c = categoria(orig)
    const misma = lista.filter((x) => categoria(x) === c)
    if (misma.length) return misma
    const parecida = lista.filter((x) => (c === 'unica' ? categoria(x) === 'final' : c === 'final' ? categoria(x) === 'unica' : false))
    return parecida.length ? parecida : lista
  }

  // --- 0. Evoluciones imposibles sin intercambiar ---
  // Solo por intercambio → nivel 37. Intercambio con objeto: en la 3.ª gen el Revestimiento Metálico, la Roca
  // del Rey… no se pueden usar desde la mochila (el juego no tiene ese efecto para ellos), así que van por nivel
  // (37; la segunda rama de Clamperl, 30) o con la Piedra Agua si la especie ya evoluciona por nivel (Slowpoke)
  // o tiene dos ramas así (Clamperl). En RojoFuego y VerdeHoja, sin reloj: Espeon con Piedra Solar, Umbreon con
  // Piedra Lunar, y Milotic (belleza, sin Pokécubos) al nivel 35
  const registroEvos = []
  if (ajustes.evoluciones.imposibles && analisis.evoluciones) {
    const PIEDRA_AGUA = 97
    for (const i of todas) {
      const lista = evos[i]
      const conObjeto = lista.filter((e) => e.metodo === 6)
      lista.forEach((e, k) => {
        let nuevo = null
        // Porygon evoluciona dos veces por intercambio (la segunda, desde la 4.ª gen): la primera, pronto
        if (alias(i) === 'porygon' && e.metodo === 6) nuevo = { metodo: 4, param: 18 }
        else if (e.metodo === 5) nuevo = { metodo: 4, param: 37 }
        else if (e.metodo === 6) {
          if (lista.some((x) => x.metodo === 4)) nuevo = { metodo: 7, param: PIEDRA_AGUA }
          else if (conObjeto.length > 1) nuevo = conObjeto[0] === e ? { metodo: 4, param: 30 } : { metodo: 7, param: PIEDRA_AGUA }
          else nuevo = { metodo: 4, param: 37 }
        } else if (familia === 'frlg' && e.metodo === 2) nuevo = { metodo: 7, param: 93 }
        else if (familia === 'frlg' && e.metodo === 3) nuevo = { metodo: 7, param: 94 }
        // Feebas → Milotic por belleza: en RojoFuego y VerdeHoja no se puede, y en el resto pide Pokécubos; al Nv. 20,
        // como Magikarp
        else if (e.metodo === 15) nuevo = { metodo: 4, param: 20 }
        if (!nuevo) return
        const o = analisis.evoluciones + i * TAM_EVOLUCIONES + k * 8
        pon16(b, o, nuevo.metodo)
        pon16(b, o + 2, nuevo.param)
        registroEvos.push({ de: alias(i), a: alias(e.destino), antes: [e.metodo, e.param], ahora: [nuevo.metodo, nuevo.param] })
        e.metodo = nuevo.metodo
        e.param = nuevo.param
      })
    }
  }

  // --- 1. Tipos ---
  if (ajustes.tipos.modo !== 'mantener') {
    const nuevos = []
    const unTipo = (evitar) => {
      let t
      do t = azar.elegir(TIPOS_VALIDOS)
      while (t === evitar)
      return t
    }
    for (const i of todas) {
      const e = base[i]
      const doble = e.tipos[0] !== e.tipos[1]
      if (ajustes.tipos.modo === 'azar' || padre[i] === undefined) {
        const t1 = unTipo(-1)
        nuevos[i] = [t1, doble ? unTipo(t1) : t1]
      }
    }
    // En línea: cada evolución hereda los de su preevolución; si en el original gana un segundo tipo, otro al azar
    if (ajustes.tipos.modo === 'linea') {
      const orden = [...todas].sort((a, c) => etapa(a) - etapa(c))
      for (const i of orden) {
        if (padre[i] === undefined) continue
        const p = nuevos[padre[i]] || base[padre[i]].tipos
        const gana = base[i].tipos[0] !== base[i].tipos[1] && base[padre[i]].tipos[0] === base[padre[i]].tipos[1]
        nuevos[i] = gana ? [p[0], unTipo(p[0])] : [...p]
      }
    }
    for (const i of todas) {
      if (!nuevos[i]) continue
      base[i].tipos = nuevos[i]
      b[base[i].o + 6] = nuevos[i][0]
      b[base[i].o + 7] = nuevos[i][1]
    }
  }

  // --- 2. Habilidades ---
  if (ajustes.habilidades.modo !== 'mantener') {
    const permitidas = HABILIDADES.map((h, i) => (h ? i : 0)).filter(
      (i) => i && !(ajustes.habilidades.sinSuperguarda && i === SUPERGUARDA) && !(ajustes.habilidades.sinMalas && HABILIDADES_MALAS.includes(i)) && !(ajustes.habilidades.sinTrampa && HABILIDADES_TRAMPA.includes(i))
    )
    const elegir = (n) => {
      const a = azar.elegir(permitidas)
      if (n < 2) return [a, 0]
      let c
      do c = azar.elegir(permitidas)
      while (c === a)
      return [a, c]
    }
    const nuevas = []
    const orden = [...todas].sort((a, c) => etapa(a) - etapa(c))
    for (const i of orden) {
      const n = base[i].habilidades[1] && base[i].habilidades[1] !== base[i].habilidades[0] ? 2 : 1
      if (ajustes.habilidades.modo === 'linea' && padre[i] !== undefined && nuevas[padre[i]]) {
        const p = nuevas[padre[i]]
        nuevas[i] = n === 2 ? [p[0], p[1] || elegir(2)[1]] : [p[0], p[1] || p[0]]
      } else nuevas[i] = elegir(n)
    }
    // El segundo hueco nunca queda vacío: el juego no tiene plan B (GetAbilityBySpecies lee el hueco del bit de
    // habilidad tal cual) y un Pokémon con el bit a 1 que evoluciona a una especie sin segunda habilidad se
    // quedaba sin ninguna («(?)», «Ninguna en particular»). Game Freak repite la primera (Granbull: Intimidación
    // dos veces); aquí igual
    for (const i of todas) {
      if (!nuevas[i][1]) nuevas[i] = [nuevas[i][0], nuevas[i][0]]
      base[i].habilidades = nuevas[i]
      b[base[i].o + 22] = nuevas[i][0]
      b[base[i].o + 23] = nuevas[i][1]
    }
  }

  // --- 2b. Capturas más fáciles (no usa el azar) ---
  subirCapturas(b, base, todas, legendario, ajustes.capturas)

  // --- 3. Movimientos por nivel ---
  const movs = Object.entries(datos.movimientos || {})
    .map(([id, m]) => ({ id: +id, tipo: m.tipo === 'fairy' ? 'normal' : m.tipo, potencia: +m.potencia || 0, precision: +m.precision || 100 }))
    .filter((m) => m.id >= 1 && m.id <= MAX_MOVIMIENTO && m.id !== 165) // sin Forcejeo
  // Los que se pueden aprender por nivel: sin los malos si se pide (Salpicadura, Canto Mortal, Autodestrucción…)
  const movsNivel = ajustes.movimientos.sinMalos ? movs.filter((m) => !MOVIMIENTOS_MALOS.includes(m.id)) : movs
  const danino = movsNivel.filter((m) => m.potencia > 1)
  // Ataques «buenos» para el nivel en que se aprenden: ni flojos (Chupavidas, Constricción…) ni, al principio,
  // demasiado fuertes, y que no fallen mucho
  const buenos = (nivel) => {
    const [min, max] = nivel < 20 ? [35, 75] : nivel < 35 ? [55, 100] : [70, 999]
    return danino.filter((m) => m.potencia >= min && m.potencia <= max && m.precision >= 70)
  }
  if (ajustes.movimientos.modo === 'azar') {
    const pct = Math.max(0, Math.min(100, +ajustes.movimientos.mismoTipo || 0)) / 100
    // parte de los movimientos, ataques buenos (con 0 se elige como antes de la 1.33.3: misma ROM con la misma semilla)
    const pctDanino = Math.max(0, Math.min(100, +ajustes.movimientos.danino || 0)) / 100
    for (const i of todas) {
      const a = apr[i]
      if (!a.o || !a.lista.length) continue
      const tipos = base[i].tipos.map(nombreTipo)
      const usados = new Set()
      const nueva = a.lista.map(([nivel]) => {
        let m
        for (let k = 0; k < 20; k++) {
          let donde = movsNivel
          if (pctDanino > 0 && azar.prob(pctDanino)) donde = buenos(nivel).length ? buenos(nivel) : danino
          const lista = azar.prob(pct) ? donde.filter((x) => tipos.includes(x.tipo)) : donde
          m = azar.elegir(lista.length ? lista : donde)
          if (!usados.has(m.id)) break
        }
        usados.add(m.id)
        return [nivel, m.id]
      })
      // Al menos un ataque que haga daño desde el primer nivel
      const primero = Math.min(...nueva.map(([n]) => n))
      if (!nueva.some(([n, id]) => n === primero && danino.some((d) => d.id === id))) {
        const delTipo = danino.filter((d) => tipos.includes(d.tipo) && d.potencia <= 60)
        const k = nueva.findIndex(([n]) => n === primero)
        nueva[k] = [primero, azar.elegir(delTipo.length ? delTipo : danino.filter((d) => d.potencia <= 60)).id]
      }
      nueva.forEach(([nivel, id], k) => pon16(b, a.o + k * 2, (nivel << 9) | id))
      a.lista = nueva
    }
  }
  // Los 4 últimos movimientos que sabe a ese nivel (para los entrenadores con movimientos propios)
  const movimientosA = (esp, nivel) => {
    const lista = (apr[esp]?.lista || []).filter(([n]) => n <= nivel).map(([, id]) => id)
    const out = []
    for (let k = lista.length - 1; k >= 0 && out.length < 4; k--) if (!out.includes(lista[k])) out.unshift(lista[k])
    while (out.length < 4) out.push(0)
    return out
  }

  // Especies que pueden salir según «sin legendarios»
  const pool = (sinLeg) => todas.filter((i) => !(sinLeg && legendario(i)))
  const parecidas = (i, lista, usadas) => {
    const t = TOTAL(base[i])
    for (const margen of [0.1, 0.2, 0.35, 1]) {
      const c = lista.filter((x) => Math.abs(TOTAL(base[x]) - t) <= t * margen)
      const libres = usadas ? c.filter((x) => !usadas.has(x)) : c
      if (libres.length) return libres
      if (c.length && margen === 1) return c
    }
    return lista
  }

  // --- 4. Iniciales ---
  const inicialesOriginales = INICIALES[familia]
  let iniciales = [...inicialesOriginales]
  let inicialesTirada = null // el orden de la búsqueda, si luego se le da la vuelta
  if (ajustes.iniciales.modo !== 'mantener') {
    const sinLeg = ajustes.iniciales.sinLegendarios
    let candidatas = pool(sinLeg)
    if (ajustes.iniciales.modo === 'tresEtapas') candidatas = candidatas.filter((i) => padre[i] === undefined && profundidad(i) === 3)
    const tiposDe = (i) => [...new Set(base[i].tipos.map(nombreTipo))]
    const tiene = (i, t) => tiposDe(i).includes(t)
    let elegidas = null
    if (ajustes.iniciales.triangulo === 'clasico') {
      // Planta, Fuego y Agua en el sitio de las de siempre
      const orden = familia === 'frlg' ? ['grass', 'fire', 'water'] : ['grass', 'fire', 'water']
      const porTipo = orden.map((t) => candidatas.filter((i) => tiene(i, t)))
      if (porTipo.every((l) => l.length)) {
        elegidas = porTipo.map((l) => azar.elegir(l))
        const limpias = sinInicialRepetido(elegidas, porTipo, ajustes.semilla)
        // los entrenadores se sortean con lo que salió (mismas tiradas) y al final se corrige a quien lleve el cambiado
        if (limpias.some((x, k) => x !== elegidas[k])) {
          inicialesTirada = elegidas
          elegidas = limpias
        }
      } else avisos.push(tx('No hay iniciales de Planta, Fuego y Agua con esas opciones: van al azar.', 'There are no Grass, Fire and Water starters with those options: they are random.'))
    } else if (ajustes.iniciales.triangulo === 'cualquiera') {
      // A le gana a B, B a C y C a A (por alguno de sus tipos)
      const gana = (x, y) => tiposDe(x).some((a) => tiposDe(y).some((c) => pegaFuerte(a, c)))
      // false: una ROM de antes de la 1.62.1, que se rehace con el sorteo de entonces
      const repartido = ajustes.iniciales.trianguloRepartido !== false
      if (repartido) elegidas = trianguloDeTipos({ candidatas, tiposDe, semilla: ajustes.semilla })
      for (let intento = 0; !repartido && intento < 4000 && !elegidas; intento++) {
        const [x, y, z] = [azar.elegir(candidatas), azar.elegir(candidatas), azar.elegir(candidatas)]
        if (new Set([x, y, z]).size === 3 && gana(x, y) && gana(y, z) && gana(z, x) && !gana(y, x) && !gana(z, y) && !gana(x, z)) elegidas = [x, y, z]
      }
      if (!elegidas) avisos.push(tx('No encontré un triángulo de tipos con esas opciones: van al azar.', 'No type triangle found with those options: starters are random.'))
      else if (ajustes.iniciales.rivalFuerte) {
        inicialesTirada = elegidas
        elegidas = ordenDelRival(elegidas)
      }
    }
    if (!elegidas) elegidas = azar.barajar(candidatas).slice(0, 3)
    iniciales = elegidas
    const ini = analisis.iniciales
    if (!ini) {
      // Sin ellos en la ROM, se quedan los de siempre, como en DS. El sorteo ya está hecho (así lo demás sale igual
      // con la misma semilla): la corrección del final le devuelve al rival su línea
      avisos.push(tx('No encuentro los iniciales en la ROM: se quedan los de siempre.', 'Starters not found in the ROM: they stay the original ones.'))
      inicialesTirada ||= iniciales
      iniciales = [...inicialesOriginales]
    }
    if (ini?.tipo === 'tabla') for (const o of ini.offsets) iniciales.forEach((e, k) => pon16(b, o + k * 2, e))
    else if (ini?.tipo === 'guion')
      for (const c of ini.casos) {
        pon16(b, c.o + 3, iniciales[c.tuyo])
        pon16(b, c.o + 8, iniciales[c.rival])
      }
  }

  // --- 5. Salvajes ---
  const sal = analisis.salvajes
  const registroSalvajes = []
  if (sal) {
    const { modo, sinLegendarios, subirNivel, mismaEtapa } = ajustes.salvajes
    const destino = pool(sinLegendarios)
    const azarMismo = crearAzar(`${ajustes.semilla}|mismo`)
    let global = null
    if (modo === 'unoAuno' || modo === 'fuerza') {
      global = new Map()
      const usadas = new Set()
      // 1 a 1: cada especie, la siguiente de una lista barajada (de su etapa, si se respeta)
      const barajadas = {}
      const siguiente = {}
      const turno = (o) => {
        const c = mismaEtapa ? categoria(o) : 'todas'
        barajadas[c] ||= azar.barajar(mismaEtapa ? deSuEtapa(o, destino) : destino)
        siguiente[c] = (siguiente[c] || 0) + 1
        return barajadas[c][(siguiente[c] - 1) % barajadas[c].length]
      }
      const originales = new Set()
      for (const c of sal.cabeceras)
        for (const tipo of ['tierra', 'agua', 'roca', 'pesca']) {
          const t = c[tipo]
          if (!t) continue
          for (let h = 0; h < t.huecos; h++) originales.add(b[t.mons + h * 4 + 2] | (b[t.mons + h * 4 + 3] << 8))
        }
      for (const o of originales) {
        let n
        if (modo === 'fuerza') n = azar.elegir(parecidas(o, mismaEtapa ? deSuEtapa(o, destino) : destino, usadas))
        else n = turno(o)
        usadas.add(n)
        global.set(o, n)
      }
      // al final, con todo repartido: así la nueva no es la de ningún otro
      for (const [o, n] of global) {
        if (n !== o) continue
        let lista = (mismaEtapa ? deSuEtapa(o, destino) : destino).filter((i) => i !== o)
        if (modo === 'fuerza') lista = parecidas(o, lista, usadas)
        const otra = otraQueNoSea(o, lista, usadas, azarMismo)
        usadas.add(otra)
        global.set(o, otra)
      }
    }
    const mult = 1 + (Math.max(0, +subirNivel || 0) / 100)
    for (const c of sal.cabeceras) {
      const local = new Map()
      const reg = { mapa: `${c.g}.${c.m}` }
      for (const tipo of ['tierra', 'agua', 'roca', 'pesca']) {
        const t = c[tipo]
        if (!t) continue
        reg[tipo] = []
        for (let h = 0; h < t.huecos; h++) {
          const o = t.mons + h * 4
          const orig = b[o + 2] | (b[o + 3] << 8)
          let n = orig
          if (modo === 'zona') {
            if (!local.has(orig)) {
              const lista = mismaEtapa ? deSuEtapa(orig, destino) : destino
              const sorteada = azar.elegir(lista)
              local.set(orig, sorteada === orig ? otraQueNoSea(orig, lista, null, azarMismo) : sorteada)
            }
            n = local.get(orig)
          } else if (global) n = global.get(orig) ?? orig
          pon16(b, o + 2, n)
          if (mult > 1) {
            b[o] = Math.min(100, Math.round(b[o] * mult))
            b[o + 1] = Math.min(100, Math.max(b[o], Math.round(b[o + 1] * mult)))
          }
          reg[tipo].push([b[o], b[o + 1], alias(n)])
        }
      }
      registroSalvajes.push(reg)
    }
  }

  // Espacio libre del final de la ROM: para los equipos con Pokémon de más y los textos que crecen
  const libre = analisis.libre ? { ...analisis.libre } : null
  // (sin llegar a la tabla del PC de las mejoras, que va cerca del final: libre.fin - 0x120)
  const topeLibre = libre ? Math.min(libre.fin, mejorasPosibles(ajustes, analisis).mejoras.fisicoEspecial ? sitioDivision(analisis) : sitioTablaPC(analisis)) : 0
  const reservar = (n) => {
    if (!libre || libre.inicio + n > topeLibre) return null
    const o = libre.inicio
    libre.inicio = (libre.inicio + n + 3) & ~3
    return o
  }

  // --- 6. Entrenadores ---
  const registroEntrenadores = []
  let nivelOriginalEnt = []
  const nombresObjetos = {}
  if (analisis.entrenadores) {
    const cfg = ajustes.entrenadores
    const { tabla, n: nEnt } = analisis.entrenadores
    const clases = CLASES[familia]
    const claseJefe = new Set([...clases.lider, ...clases.altoMando, ...clases.campeon])
    const claseImportante = new Set(clases.importante || [])
    const esJefe = (e) => claseJefe.has(e.clase)
    const esImportante = (e) => esJefe(e) || claseImportante.has(e.clase)
    const conObjetos = (e) => cfg.objetos === 'todos' || (cfg.objetos === 'importantes' && esImportante(e)) || (cfg.objetos === 'jefes' && esJefe(e))
    const extraDe = (e) => Math.max(0, Math.min(6 - e.tam, esImportante(e) ? +cfg.extraJefes || 0 : +cfg.extraResto || 0))
    const originales = leerEntrenadores(b, tabla, nEnt) // antes de tocar nada (para los tipos de cada uno)
    const tamOriginal = originales.map((e) => e.tam || 0)
    nivelOriginalEnt = originales.map((e) => Math.max(0, ...(e.miembros || []).map((m) => m.nivel)))

    // 6a. Pokémon extra y hueco para el objeto. Un equipo con objeto ocupa lo mismo que sin él (el objeto
    // va en el relleno), así que eso se cambia en su sitio; con Pokémon de más, el equipo se copia al
    // espacio libre y el entrenador apunta allí
    const compartido = new Map() // equipo → entrenadores que lo usan
    for (const e of originales)
      if (e.tam) {
        const p = u32(b, e.o + 0x24)
        compartido.set(p, [...(compartido.get(p) || []), e.o])
      }
    const escribirMiembro = (o, flags, d) => {
      pon16(b, o, d.iv)
      b[o + 2] = d.nivel
      b[o + 3] = 0
      pon16(b, o + 4, d.esp)
      pon16(b, o + 6, flags & 2 ? d.objeto || 0 : 0)
      if (flags & 1) {
        const k = flags & 2 ? 8 : 6
        ;[0, 1, 2, 3].forEach((j) => pon16(b, o + k + j * 2, d.movs?.[j] || 0))
        if (!(flags & 2)) pon16(b, o + 14, 0)
      }
    }
    let sinEspacio = 0
    for (let i = 0; i < nEnt; i++) {
      const e = leerEntrenador(b, tabla + i * TAM_ENTRENADOR) // otra vez: otro que lo comparte puede haberlo cambiado
      if (!e?.tam) continue
      e.clase = b[e.o + 1]
      let extra = extraDe(e)
      const objeto = conObjetos(e) && !(e.flags & 2)
      if (!extra && !objeto) continue
      const flags = objeto ? e.flags | 2 : e.flags
      const datosEq = e.miembros.map((m) => ({ iv: u16(b, m.o), nivel: m.nivel, esp: m.esp, objeto: m.objeto, movs: m.movs }))
      let destino = null
      if (extra) {
        destino = reservar((e.tam + extra) * TAM_MIEMBRO[flags])
        if (destino === null) {
          sinEspacio++
          extra = 0
          if (!objeto) continue
        }
      }
      const p = u32(b, e.o + 0x24)
      if (extra) {
        const fuerte = datosEq.reduce((a, c) => (c.nivel > a.nivel ? c : a))
        for (let k = 0; k < extra; k++) datosEq.push({ ...fuerte, objeto: 0, movs: fuerte.movs ? [...fuerte.movs] : null })
        pon32(b, e.o + 0x24, BASE_ROM + destino)
        b[e.o + 0x20] = e.tam + extra
        b[e.o] = flags
      } else {
        // en su sitio: cambia el formato para todos los que comparten ese equipo
        destino = p - BASE_ROM
        for (const otro of compartido.get(p) || [e.o]) if (u32(b, otro + 0x24) === p) b[otro] = flags
      }
      datosEq.forEach((d, k) => escribirMiembro(destino + k * TAM_MIEMBRO[flags], flags, d))
    }
    if (sinEspacio) avisos.push(tx(`No hay espacio libre en la ROM para los Pokémon extra de ${sinEspacio} entrenadores: llevan los de siempre.`, `Not enough free space in the ROM for the extra Pokémon of ${sinEspacio} trainers: they keep their usual teams.`))

    // 6b. El tipo de cada entrenador (con los tipos originales de las especies, no los aleatorizados)
    // el tipo que más se repite (a igualdad, el que más va de primer tipo), si lo lleva más de la mitad
    const dominante = (miembros, minimo = Math.floor(miembros.length / 2) + 1) => {
      const cuenta = {}
      const primero = {}
      for (const m of miembros) {
        for (const t of new Set(tiposOriginales[m.esp])) cuenta[t] = (cuenta[t] || 0) + 1
        primero[tiposOriginales[m.esp][0]] = (primero[tiposOriginales[m.esp][0]] || 0) + 1
      }
      const [t, n] = Object.entries(cuenta).sort((x, y) => y[1] - x[1] || (primero[y[0]] || 0) - (primero[x[0]] || 0))[0] || []
      return n >= minimo ? +t : null
    }
    const identidad = (e) => `${e.clase}|${Array.from(e.nombre || []).join(',')}`
    const temaClase = {}
    if (cfg.tema === 'clase') {
      const porClase = {}
      for (const e of originales) if (e.miembros?.length) (porClase[e.clase] ||= []).push(...e.miembros)
      for (const [c, miembros] of Object.entries(porClase)) {
        const t = dominante(miembros, Math.max(3, Math.ceil(miembros.length / 2)))
        if (t !== null) temaClase[c] = t
      }
    }
    const tipoPorIdentidad = new Map()
    const tiposJefe = azar.barajar(TIPOS_VALIDOS)
    const temaDe = (e) => {
      const orig = originales[e.i]
      if (esJefe(e)) {
        if (cfg.jefes === 'original') return dominante(orig.miembros)
        if (cfg.jefes === 'azar') {
          // cada líder (con sus revanchas) un tipo distinto mientras queden
          const k = identidad(e)
          if (!tipoPorIdentidad.has(k)) tipoPorIdentidad.set(k, tiposJefe.length ? tiposJefe.shift() : azar.elegir(TIPOS_VALIDOS))
          return tipoPorIdentidad.get(k)
        }
        return null
      }
      if (claseImportante.has(e.clase)) return null
      if (cfg.tema === 'clase') return temaClase[e.clase] ?? (orig.miembros.length >= 2 ? dominante(orig.miembros) : null)
      if (cfg.tema === 'azar') {
        const k = 'r' + identidad(e)
        if (!tipoPorIdentidad.has(k)) tipoPorIdentidad.set(k, azar.elegir(TIPOS_VALIDOS))
        return tipoPorIdentidad.get(k)
      }
      return null
    }

    // 6c. Cada Pokémon del equipo
    const ent = leerEntrenadores(b, tabla, nEnt)
    const { modo, rivalInicial, sinLegendarios, subirNivel, mismaEtapa } = cfg
    const destino = pool(sinLegendarios)
    // el rival lleva la línea de su inicial: familia original de cada inicial → el inicial nuevo
    const raicesIni = inicialesOriginales.map(raiz)
    const mult = 1 + Math.max(0, +subirNivel || 0) / 100
    const evolucionados = +cfg.evolucionados || 0
    const elegirObjeto = (esp, usados) => {
      let lista = OBJETOS_BAYAS
      if (cfg.objetosClase !== 'bayas') {
        const delTipo = OBJETO_DE_TIPO[nombreTipo(azar.elegir(base[esp].tipos))]
        if (delTipo && !usados.has(delTipo) && azar.prob(0.35)) return delTipo
        lista = OBJETOS_COMBATE.filter((o) => o !== CINTA_ELECCION || base[esp].stats[1] >= base[esp].stats[4])
      }
      const libres = lista.filter((o) => !usados.has(o))
      return azar.elegir(libres.length ? libres : lista)
    }
    // Gemelos: el rival chico y la rival chica (Bruno y Aura) tienen el mismo equipo en cada combate y
    // solo te toca uno según tu personaje; los dos reciben el mismo equipo aleatorio
    const gemelos = new Map()
    for (const e of ent) {
      if (!e.miembros?.length) {
        registroEntrenadores.push(null)
        continue
      }
      const tema = temaDe(e)
      const enEquipo = new Set()
      const usadosObj = new Set()
      const firma = claseImportante.has(e.clase) ? `${e.clase}|${e.miembros.length}|${(originales[e.i].miembros || []).map((m) => `${m.esp}:${m.nivel}`).join(',')}` : null
      const gemelo = firma ? gemelos.get(firma) : null
      const antes = e.miembros.map((m) => m.esp)
      const tirada = inicialesTirada || iniciales
      if (gemelo) {
        e.miembros.forEach((m, k) => {
          const g = gemelo[k]
          b[m.o + 2] = g.nivel
          pon16(b, m.o + 4, g.esp)
          if (e.flags & 2) pon16(b, m.o + 6, g.objeto || 0)
          if (m.oMovs !== null) (g.movs || movimientosA(g.esp, g.nivel)).forEach((id, j) => pon16(b, m.oMovs + j * 2, id || 0))
          Object.assign(m, { esp: g.esp, nivel: g.nivel, objeto: e.flags & 2 ? g.objeto || 0 : m.objeto, movs: m.oMovs !== null ? g.movs || movimientosA(g.esp, g.nivel) : m.movs })
        })
      }
      e.miembros.forEach((m, k) => {
        if (gemelo) return
        const nuevo = k >= tamOriginal[e.i]
        let n = m.esp
        const kIni = rivalInicial && !nuevo && esImportante(e) ? raicesIni.indexOf(raiz(m.esp)) : -1
        if (kIni >= 0 && ajustes.iniciales.modo !== 'mantener') {
          // la misma etapa que en el original, contando desde el inicial nuevo
          n = avanzar(tirada[kIni], etapa(m.esp) - etapa(inicialesOriginales[kIni]))
        } else if ((modo !== 'mantener' || nuevo) && kIni < 0) {
          let lista = destino
          if (tema !== null) {
            const delTipo = destino.filter((x) => base[x].tipos.includes(tema))
            if (delTipo.length) lista = delTipo
          }
          if (mismaEtapa) lista = deSuEtapa(m.esp, lista)
          if (modo === 'fuerza' || (modo === 'mantener' && nuevo)) lista = parecidas(m.esp, lista)
          // sin repetir especie en el mismo equipo, si se puede
          const sinRepetir = lista.filter((x) => !enEquipo.has(x))
          n = azar.elegir(sinRepetir.length ? sinRepetir : lista)
        }
        if (mult > 1) b[m.o + 2] = Math.min(100, Math.round(m.nivel * mult))
        m.nivel = b[m.o + 2]
        if (cfg.evoNivel) n = evoPorNivel(n, m.nivel, `${e.i}|${k}`, kIni < 0 && (modo !== 'mantener' || nuevo) ? tema : null)
        if (evolucionados && m.nivel >= evolucionados) {
          let f = final(n)
          // si al evolucionar pierde el tipo del entrenador: otra rama que lo conserve o un final de ese tipo
          if (tema !== null && kIni < 0 && !base[f].tipos.includes(tema)) {
            const hojas = (function recoger(x) {
              return hijos[x].length ? hijos[x].flatMap(recoger) : [x]
            })(n).filter((x) => base[x].tipos.includes(tema))
            const finales = destino.filter((x) => !hijos[x].length && base[x].tipos.includes(tema))
            if (hojas.length) f = azar.elegir(hojas)
            else if (finales.length) f = azar.elegir(parecidas(f, finales))
          }
          n = f
        }
        const cambia = n !== m.esp
        if (cambia) pon16(b, m.o + 4, n)
        m.esp = n
        enEquipo.add(n)
        if (conObjetos(e) && e.flags & 2) {
          m.objeto = elegirObjeto(n, usadosObj)
          pon16(b, m.o + 6, m.objeto)
        }
        if (m.objeto) usadosObj.add(m.objeto)
        // Con movimientos propios: los que sabría a su nivel la especie nueva (con lo aleatorizado)
        if (m.oMovs !== null && (cambia || nuevo || ajustes.movimientos.modo !== 'mantener' || mult > 1)) {
          m.movs = movimientosA(n, m.nivel)
          m.movs.forEach((id, j) => pon16(b, m.oMovs + j * 2, id))
        }
      })
      // los Pokémon de más (el gemelo ya los copia cambiados)
      const refuerzo = {
        equipo: e.miembros,
        desde: tamOriginal[e.i],
        destino,
        leyendas: todas.filter(legendario),
        tema,
        tiposDe: (i) => base[i].tipos,
        total: (i) => TOTAL(base[i]),
        legendario,
        vale: (x, k) => (!cfg.evoNivel || evoPorNivel(x, e.miembros[k].nivel, `${e.i}|${k}`, tema) === x) && !(evolucionados && e.miembros[k].nivel >= evolucionados && hijos[x].length)
      }
      if (!gemelo && e.miembros.length > tamOriginal[e.i])
        cambiarRefuerzos({
          ...refuerzo,
          azar: crearAzar(`${ajustes.semilla}|refuerzo|${e.i}`),
          objetosDe: (esp) => (cfg.objetosClase === 'bayas' ? OBJETOS_BAYAS : OBJETOS_COMBATE.filter((o) => o !== CINTA_ELECCION || base[esp].stats[1] >= base[esp].stats[4])),
          objetoDeTipo: (x) => OBJETO_DE_TIPO[nombreTipo(x)]
        }).forEach((k) => {
          const m = e.miembros[k]
          pon16(b, m.o + 4, m.esp)
          if (e.flags & 2) pon16(b, m.o + 6, m.objeto || 0)
          if (m.oMovs === null) return
          m.movs = movimientosA(m.esp, m.nivel)
          m.movs.forEach((id, j) => pon16(b, m.oMovs + j * 2, id))
        })
      // el rival se queda el inicial que gana al tuyo (el gemelo ya lo copia hecho)
      if (inicialesTirada && !gemelo && rivalInicial && esImportante(e)) {
        const rivales = new Set()
        const puestas = new Set()
        const objetosPuestos = new Set()
        const escribirMovs = (m) => {
          if (m.oMovs === null) return
          m.movs = movimientosA(m.esp, m.nivel)
          m.movs.forEach((id, j) => pon16(b, m.oMovs + j * 2, id))
        }
        e.miembros.forEach((m, k) => {
          const kIni = k < tamOriginal[e.i] ? raicesIni.indexOf(raiz(antes[k])) : -1
          if (kIni >= 0) rivales.add(k)
          if (kIni < 0 || iniciales[kIni] === tirada[kIni]) return
          const viejo = m.esp
          m.esp = especieDelRival({ semilla: ajustes.semilla, inicial: iniciales[kIni], pasos: etapa(antes[k]) - etapa(inicialesOriginales[kIni]), evolucionar: !!evolucionados && m.nivel >= evolucionados, tema, hijos, tiposDe: (i) => base[i].tipos })
          if (cfg.evoNivel) m.esp = evoPorNivel(m.esp, m.nivel, `${e.i}|${k}|rival`)
          pon16(b, m.o + 4, m.esp)
          // el objeto de su tipo, por el del tipo nuevo
          if (conObjetos(e) && e.flags & 2 && base[viejo].tipos.some((x) => OBJETO_DE_TIPO[nombreTipo(x)] === m.objeto)) {
            m.objeto = OBJETO_DE_TIPO[nombreTipo(base[m.esp].tipos[0])] || m.objeto
            pon16(b, m.o + 6, m.objeto)
            objetosPuestos.add(m.objeto)
          }
          puestas.add(m.esp)
          escribirMovs(m)
        })
        // que ningún compañero repita lo que se le acaba de poner (con los mismos filtros que en el sorteo)
        if (puestas.size)
          sinRepetirAlRival({
            azar: crearAzar(`${ajustes.semilla}|companero|${e.i}`),
            equipo: e.miembros,
            rivales,
            puestas,
            objetosPuestos,
            sorteado: (k) => modo !== 'mantener' || k >= tamOriginal[e.i],
            candidatas: (k) => {
              if (k >= tamOriginal[e.i]) return candidatosRefuerzo({ ...refuerzo, k })
              let lista = destino
              if (tema !== null) {
                const delTipo = destino.filter((x) => base[x].tipos.includes(tema))
                if (delTipo.length) lista = delTipo
              }
              if (mismaEtapa) lista = deSuEtapa(antes[k], lista)
              if (modo === 'fuerza') lista = parecidas(antes[k], lista)
              const alNivel = (l) => (cfg.evoNivel ? l.map((x) => evoPorNivel(x, e.miembros[k].nivel, `${e.i}|${k}|cand`, tema)) : l)
              if (!evolucionados || e.miembros[k].nivel < evolucionados) return alNivel(lista)
              return alNivel(lista.map((x) => especieDelRival({ semilla: ajustes.semilla, inicial: x, pasos: 0, evolucionar: true, tema, hijos, tiposDe: (i) => base[i].tipos })))
            },
            objetosDe: (esp) => (cfg.objetosClase === 'bayas' ? OBJETOS_BAYAS : OBJETOS_COMBATE.filter((o) => o !== CINTA_ELECCION || base[esp].stats[1] >= base[esp].stats[4])),
            objetoDeTipo: (x) => OBJETO_DE_TIPO[nombreTipo(x)],
            tiposDe: (i) => base[i].tipos
          }).forEach((k) => {
            const m = e.miembros[k]
            pon16(b, m.o + 4, m.esp)
            if (conObjetos(e) && e.flags & 2) pon16(b, m.o + 6, m.objeto)
            escribirMovs(m)
          })
      }
      if (firma && !gemelo) gemelos.set(firma, e.miembros.map((m) => ({ esp: m.esp, nivel: m.nivel, objeto: m.objeto, movs: m.movs ? [...m.movs] : null })))
      registroEntrenadores.push({
        i: e.i,
        nombre: texto(e.nombre, datos.caracteres),
        clase: e.clase,
        jefe: esJefe(e),
        ...(tema !== null ? { tipo: nombreTipo(tema) } : {}),
        equipo: e.miembros.map((m) => ({
          especie: alias(m.esp),
          nivel: m.nivel,
          // IV de todas sus estadísticas (el juego guarda 0–255 y lo pasa a 0–31)
          iv: Math.floor((u16(b, m.o) * 31) / 255),
          ...(m.movs ? { movimientos: m.movs.filter(Boolean) } : {}),
          ...(m.objeto ? { objeto: m.objeto } : {})
        }))
      })
    }

    // 6d. Nombres mezclados entre los entrenadores normales del mismo género (los jefes y los de la
    // historia se nombran en los diálogos: esos no). Las revanchas de uno siguen llamándose igual
    if (cfg.nombres) {
      for (const mujer of [0, 0x80]) {
        const grupo = ent.filter((e) => e.miembros?.length && !esImportante(e) && !b[e.o + 0x18] && e.nombre?.[0] !== 0xff && (b[e.o + 2] & 0x80) === mujer)
        const ids = [...new Set(grupo.map(identidad))]
        const nombreDe = new Map(grupo.map((e) => [identidad(e), Array.from(e.nombre)]))
        const barajados = azar.barajar(ids)
        const nuevoNombre = new Map(ids.map((k, j) => [k, nombreDe.get(barajados[j])]))
        for (const e of grupo) {
          const nom = nuevoNombre.get(identidad(e))
          b.set(nom, e.o + 4)
          const r = registroEntrenadores[e.i]
          if (r) r.nombre = texto(nom, datos.caracteres)
        }
      }
    }

    // 6e. Naturaleza de cada Pokémon de los entrenadores, como la calcula el juego (CreateNPCTrainerParty de
    // pret): personalidad = base + (hash << 8), con base 0x80 en combates dobles, 0x78 si es entrenadora y 0x88
    // si no; el hash acumula, Pokémon a Pokémon, los caracteres del nombre del entrenador y los del nombre de la
    // especie (en la ROM, en su idioma). Naturaleza = personalidad % 25. La habilidad siempre es la primera (el
    // bit bajo de la personalidad es 0 con las tres bases)
    if (Number.isInteger(analisis.nombresEspecies)) {
      const suma = (o, max) => {
        let t = 0
        for (let k = 0; k < max && b[o + k] !== 0xff; k++) t += b[o + k]
        return t
      }
      for (const e of ent) {
        const r = registroEntrenadores[e.i]
        if (!r || !e.miembros?.length) continue
        const base = b[e.o + 0x18] ? 0x80 : b[e.o + 2] & 0x80 ? 0x78 : 0x88
        const deNombre = suma(e.o + 4, 12)
        let h = 0
        e.miembros.forEach((m, k) => {
          h = (h + deNombre + suma(analisis.nombresEspecies + m.esp * 11, 11)) >>> 0
          const pv = (base + ((h << 8) >>> 0)) >>> 0
          if (r.equipo[k]) r.equipo[k].nat = NATURALEZAS[pv % 25]
        })
      }
    }
  }

  // Los movimientos actualizados antes de nada que lea sus potencias (el mejor moveset de los jefes); aplicarMejoras
  // vuelve a ponerlos al final, que da lo mismo
  actualizarMovimientos(b, analisis, datos.movimientos, mejorasPosibles(ajustes, analisis).mejoras.movimientos)

  // --- 7. MT, tutores y compatibilidad ---
  const movPorId = new Map(movs.map((m) => [m.id, m]))
  const leer16s = (o, n) => Array.from({ length: n }, (_, k) => u16(b, o + k * 2))
  const mtMovs = analisis.mt ? leer16s(analisis.mt.offsets[0], NUM_MT + NUM_MO) : [...MT_ORIGINALES]
  const mtAntes = [...mtMovs]
  const moMovs = mtMovs.slice(NUM_MT)
  const pctDanino = Math.max(0, Math.min(100, +ajustes.mt.danino || 0)) / 100
  // n movimientos distintos que no estén en «prohibidos»; un porcentaje de ataques de potencia 50 o más
  const elegirMovimientos = (n, prohibidos) => {
    const otros = movs.filter((m) => !prohibidos.has(m.id) && !MOVIMIENTOS_INUTILES.includes(m.id))
    const buenos = otros.filter((m) => m.potencia >= 50)
    const out = []
    const usados = new Set()
    for (let k = 0; k < n; k++) {
      let m
      for (let t = 0; t < 60; t++) {
        const lista = azar.prob(pctDanino) && buenos.length ? buenos : otros
        m = azar.elegir(lista)
        if (!usados.has(m.id)) break
      }
      usados.add(m.id)
      out.push(m.id)
    }
    return out
  }
  let mtCambiadas = false
  if (analisis.mt && ajustes.mt.modo === 'azar') {
    const fijos = ajustes.mt.campo ? MT_DE_CAMPO : []
    const nuevos = elegirMovimientos(NUM_MT, new Set([...moMovs, ...fijos.map((k) => mtMovs[k]), FORCEJEO]))
    for (let k = 0, j = 0; k < NUM_MT; k++) if (!fijos.includes(k)) mtMovs[k] = nuevos[j++]
    for (const o of analisis.mt.offsets) mtMovs.forEach((id, k) => pon16(b, o + k * 2, id))
    mtCambiadas = true
    // La descripción de cada MT en la mochila: la del movimiento nuevo
    if (analisis.objetos && analisis.descripcionesMov !== null && analisis.descripcionesMov !== undefined) {
      for (let k = 0; k < NUM_MT; k++)
        pon32(b, analisis.objetos.tabla + (OBJ.MT01 + k) * TAM_OBJETO + 0x14, u32(b, analisis.descripcionesMov + (mtMovs[k] - 1) * 4))
    } else avisos.push(tx('Las MT enseñan sus movimientos nuevos, pero su descripción en la mochila es la de antes.', 'TMs teach their new moves, but their bag description is the old one.'))
  }
  const tut = analisis.tutores
  const tutMovs = tut ? leer16s(tut.movimientos[0], tut.n) : []
  const tutAntes = [...tutMovs]
  let tutCambiados = false
  if (tut && ajustes.tutores.modo === 'azar') {
    const nuevos = elegirMovimientos(tut.n, new Set([...mtMovs, FORCEJEO]))
    nuevos.forEach((id, k) => (tutMovs[k] = id))
    for (const o of tut.movimientos) tutMovs.forEach((id, k) => pon16(b, o + k * 2, id))
    tutCambiados = true
  }
  // Compatibilidad: una lista de casillas (MT01…MO08, tutores) por especie
  const compat = ajustes.compat
  const conCompatMT = analisis.compatMT !== null && analisis.compatMT !== undefined
  const leerBits = (lo, hi, n) => Array.from({ length: n }, (_, k) => (k < 32 ? (lo >>> k) & 1 : (hi >>> (k - 32)) & 1) === 1)
  const bitsMT = conCompatMT ? Array.from({ length: NUM_ESPECIES }, (_, i) => leerBits(u32(b, analisis.compatMT + i * 8), u32(b, analisis.compatMT + i * 8 + 4), NUM_MT + NUM_MO)) : null
  const leerTutor = (i) => (tut.tam === 4 ? u32(b, tut.compat + i * 4) : u16(b, tut.compat + i * 2))
  const bitsTut = tut ? Array.from({ length: NUM_ESPECIES }, (_, i) => leerBits(leerTutor(i), 0, tut.n)) : null
  let compatCambiada = false
  // Lo que casi todos aprenden en el juego original (Tóxico, Protección, Descanso…)
  const UNIVERSALES = new Set([92, 237, 182, 218, 216, 104, 263, 290, 156, 213, 164, 102, 203, 214, 173, 207])
  const tira = (i, id) => {
    if (compat.modo === 'total') return true
    if (compat.modo === 'azar') return azar.prob(0.45)
    const t = movPorId.get(id)?.tipo
    if (UNIVERSALES.has(id)) return azar.prob(0.9)
    if (base[i].tipos.map(nombreTipo).includes(t)) return azar.prob(0.8)
    return azar.prob(t === 'normal' ? 0.5 : 0.22)
  }
  if (conCompatMT && (compat.modo !== 'mantener' || compat.mo === 'todos')) {
    const orden = [...todas].sort((a, c) => etapa(a) - etapa(c))
    for (const i of orden) {
      const p = padre[i]
      // una evolución puede todo lo que podía su preevolución
      const deMT = (k) => (compat.modo !== 'mantener' && (k < NUM_MT || compat.mo === 'igual') ? tira(i, mtMovs[k]) || (p !== undefined && bitsMT[p][k]) : bitsMT[i][k])
      bitsMT[i] = bitsMT[i].map((_, k) => (k >= NUM_MT && compat.mo === 'todos' ? true : deMT(k)))
      if (bitsTut && compat.modo !== 'mantener') bitsTut[i] = bitsTut[i].map((_, k) => tira(i, tutMovs[k]) || (p !== undefined && bitsTut[p][k]))
    }
    const aU32 = (bits, desde) => bits.slice(desde, desde + 32).reduce((v, x, k) => (x ? v | (1 << k) : v), 0) >>> 0
    for (const i of todas) {
      pon32(b, analisis.compatMT + i * 8, aU32(bitsMT[i], 0))
      pon32(b, analisis.compatMT + i * 8 + 4, aU32(bitsMT[i], 32))
      if (bitsTut && compat.modo !== 'mantener') {
        const v = aU32(bitsTut[i], 0)
        if (tut.tam === 4) pon32(b, tut.compat + i * 4, v)
        else pon16(b, tut.compat + i * 2, v)
      }
    }
    compatCambiada = true
  }

  // Textos que nombran algo (un movimiento, una especie) cerca de un guion: se cambia el nombre por el nuevo, con
  // los nombres de la tabla de la ROM (en su idioma). Se miran los textos (loadword 0 = 0F 00 puntero) de una
  // ventana y solo se tocan los que lo nombran. Si el texto crece, se copia al espacio libre y los guiones que lo
  // usaban apuntan a la copia
  const SEPARADOR = new Set([0x00, 0xfe, 0xfa, 0xfb]) // espacio y saltos de línea
  const esLetra = (c) => c !== undefined && ((c >= 0x01 && c <= 0x2f) || (c >= 0xa1 && c <= 0xaa) || (c >= 0xbb && c <= 0xee))
  const leerTexto = (o) => {
    const out = []
    for (let k = 0; k < 1000 && o + k < b.length; k++) {
      out.push(b[o + k])
      if (b[o + k] === 0xff) return out
    }
    return null
  }
  const reemplazar = (txt, viejo, nuevo) => {
    const out = []
    let n = 0
    for (let i = 0; i < txt.length; ) {
      let ok = viejo.length > 0 && i + viejo.length <= txt.length && !esLetra(txt[i - 1]) && !esLetra(txt[i + viejo.length])
      for (let k = 0; ok && k < viejo.length; k++) ok = viejo[k] === 0x00 ? SEPARADOR.has(txt[i + k]) : txt[i + k] === viejo[k]
      // el nombre nuevo va como una pieza aparte, para que otro cambio no lo vuelva a cambiar
      if (ok) {
        out.push({ bytes: nuevo })
        i += viejo.length
        n++
      } else out.push(txt[i++])
    }
    return n ? out : null
  }
  const nombreDeTabla = (tabla, tam) => (id) => {
    const o = tabla + id * tam
    const out = []
    for (let k = 0; k < tam - 1 && b[o + k] !== 0xff; k++) out.push(b[o + k])
    return out
  }
  const cambiosDeTexto = (nombreDe) => {
    const textos = new Map() // offset del texto → { original, nuevo, cambios }
    const mirar = (desde, hasta, antes, ahora) => {
      const viejo = nombreDe(antes)
      const nuevo = nombreDe(ahora)
      if (!viejo.length || !nuevo.length) return
      for (let q = Math.max(0, desde); q < Math.min(b.length - 6, hasta); q++) {
        if (b[q] !== 0x0f || b[q + 1] !== 0x00 || (b[q + 5] !== 0x08 && b[q + 5] !== 0x09)) continue
        const t = u32(b, q + 2) - BASE_ROM
        if (t < 0 || t >= b.length) continue
        let x = textos.get(t)
        if (!x) {
          const original = leerTexto(t)
          if (!original) continue
          x = { original, nuevo: original, cambios: [] }
        }
        const r = reemplazar(x.nuevo, viejo, nuevo)
        if (!r) continue
        x.nuevo = r
        x.cambios.push([antes, ahora])
        textos.set(t, x)
      }
    }
    // escribe los textos cambiados; devuelve los cambios de cada uno y cuántos no cabían
    const escribir = () => {
      const hechos = []
      let sinSitio = 0
      for (const [t, x] of textos) {
        const final = x.nuevo.flatMap((c) => (typeof c === 'object' ? c.bytes : [c]))
        let destino = t
        if (final.length > x.original.length) {
          destino = reservar(final.length)
          if (destino === null) {
            sinSitio++
            continue
          }
          // los guiones que lo usaban (loadword 0) apuntan a la copia
          const p = BASE_ROM + t
          for (const q of buscarTodas(b, [p & 0xff, (p >>> 8) & 0xff, (p >>> 16) & 0xff, (p >>> 24) & 0xff], 1, 200)) if (b[q - 2] === 0x0f && b[q - 1] === 0x00) pon32(b, q, BASE_ROM + destino)
        }
        b.set(final, destino)
        hechos.push({ cambios: x.cambios, movido: destino !== t })
      }
      return { hechos, sinSitio }
    }
    return { mirar, escribir }
  }

  // 7b. Diálogos: quien regala una MT y los tutores nombran en sus textos el movimiento que enseñaban («Esa MT
  // contiene TUMBA ROCAS»). Se miran los textos cerca de cada «giveitem» de una MT cambiada y de cada
  // «setvar VAR_0x8005, n» de un tutor cambiado
  const dialogos = []
  const conNombresMov = Number.isInteger(analisis.nombresMov)
  if ((mtCambiadas || tutCambiados) && !conNombresMov) avisos.push(tx('No encuentro los nombres de los movimientos: los tutores y quien regala MT nombran en sus diálogos el movimiento de antes.', 'Move names not found: tutors and TM givers still mention the old move in their dialogue.'))
  if ((mtCambiadas || tutCambiados) && conNombresMov) {
    const { mirar, escribir } = cambiosDeTexto(nombreDeTabla(analisis.nombresMov, 13))
    if (mtCambiadas && analisis.regalos)
      for (const g of analisis.regalos) {
        const k = g.objeto - OBJ.MT01
        if (k >= 0 && k < NUM_MT + NUM_MO && mtAntes[k] !== mtMovs[k]) mirar(g.o - 220, g.o + 140, mtAntes[k], mtMovs[k])
      }
    if (tutCambiados)
      for (const q of buscarTodas(b, [0x16, 0x05, 0x80], 1, 5000)) {
        const k = u16(b, q + 3)
        if (k < tut.n && tutAntes[k] !== tutMovs[k]) mirar(q - 320, q + 80, tutAntes[k], tutMovs[k])
      }
    const { hechos, sinSitio } = escribir()
    dialogos.push(...hechos)
    if (sinSitio) avisos.push(tx(`No hay espacio libre para ${sinSitio} diálogos de MT o tutores con el nombre del movimiento nuevo (más largo): nombran el de antes.`, `No free space for ${sinSitio} TM or tutor dialogues with the new (longer) move name: they mention the old one.`))
  }


  // --- 7b. Mejor moveset de los jefes (sin azar) ---
  // Ya con las MT, los tutores y quién aprende qué como van a quedar. «Jefes» = líderes, Alto Mando, Campeón, el rival y
  // el jefe del equipo malo. Un equipo sin movimientos propios ocupa 8 bytes por Pokémon y con ellos 16: se copia al
  // espacio libre. Los movimientos nuevos se apuntan también en el registro, que es lo que lee el riesgo
  const modoMoveset = ajustes.entrenadores.mejorMoveset
  if (analisis.entrenadores && (modoMoveset === 'tope' || modoMoveset === 'mejor')) {
    const { tabla, n: nEnt } = analisis.entrenadores
    const clasesJ = CLASES[familia]
    const lideres = new Set(clasesJ.lider)
    const sinTope = new Set([...clasesJ.altoMando, ...clasesJ.campeon])
    const todosLosEntrenadores = !!ajustes.entrenadores.mejorMovsTodos
    const soloNivel = !!ajustes.entrenadores.mejorMovsSoloNivel
    const esDeJefes = (c) => todosLosEntrenadores || lideres.has(c) || sinTope.has(c) || (clasesJ.importante || []).includes(c)
    const aprFinal = leerAprendizaje(b, analisis.aprendizaje)
    const infoMov = new Map()
    for (const [id, m] of Object.entries(datos.movimientos || {})) {
      // potencia y precisión de la ROM (las de la 3.ª gen), si se encuentra su tabla
      const oM = analisis.tablaMovs !== null && analisis.tablaMovs !== undefined && +id >= 1 && +id < 355 ? analisis.tablaMovs + (+id - 1) * 12 : null
      infoMov.set(+id, { id: +id, en: m.en, tipo: m.tipo === 'fairy' ? 'normal' : m.tipo, clase: m.clase, potencia: oM !== null ? b[oM + 1] : +m.potencia || 0, precision: oM !== null ? b[oM + 3] || 100 : +m.precision || 100 })
    }
    // medallas que se llevan: los líderes originales (uno por nombre) con menos nivel que este entrenador
    const nivelesLideres = new Map()
    for (let i = 0; i < nEnt; i++) {
      const e = leerEntrenador(b, tabla + i * TAM_ENTRENADOR)
      if (e?.miembros?.length && lideres.has(b[e.o + 1])) {
        // las revanchas (Esmeralda) comparten nombre y clase: vale la primera, la de menos nivel
        const nombre = Array.from(b.slice(e.o + 4, e.o + 16)).join(',')
        nivelesLideres.set(nombre, Math.min(nivelesLideres.get(nombre) ?? 999, nivelOriginalEnt[i] || 999))
      }
    }
    const lideresOrdenados = [...nivelesLideres.values()].sort((x, y) => x - y)
    const medallasDe = (i, clase) => (sinTope.has(clase) ? 8 : Math.min(8, lideresOrdenados.filter((n) => n < (nivelOriginalEnt[i] || 0)).length))
    const poolDe = (esp, nivel) => {
      const ids = new Set()
      for (const [n, id] of aprFinal[esp]?.lista || []) if (n <= nivel) ids.add(id)
      if (soloNivel) return [...ids].map((id) => infoMov.get(id)).filter(Boolean)
      if (bitsMT) bitsMT[esp].forEach((si, k) => si && ids.add(mtMovs[k]))
      if (bitsTut) bitsTut[esp].forEach((si, k) => si && ids.add(tutMovs[k]))
      for (const id of analisis.movsHuevo?.[raiz(esp)] || []) ids.add(id)
      return [...ids].map((id) => infoMov.get(id)).filter(Boolean)
    }
    const comparten = new Map()
    for (let i = 0; i < nEnt; i++) {
      const p = u32(b, tabla + i * TAM_ENTRENADOR + 0x24)
      comparten.set(p, (comparten.get(p) || 0) + 1)
    }
    let sinSitio = 0
    for (let i = 0; i < nEnt; i++) {
      const e = leerEntrenador(b, tabla + i * TAM_ENTRENADOR)
      if (!e?.miembros?.length || !esDeJefes(b[e.o + 1])) continue
      const clase = b[e.o + 1]
      const tope = modoMoveset === 'tope' ? topeDeMedallas(medallasDe(i, clase)) : Infinity
      const datosEq = e.miembros.map((m) => {
        const tipos = base[m.esp].tipos.map(nombreTipo)
        const nuevo = elegirMoveset({ pool: poolDe(m.esp, m.nivel), tipos, atq: base[m.esp].stats[1], aep: base[m.esp].stats[4], tope, relleno: m.movs || movimientosA(m.esp, m.nivel), porMovimiento: mejorasPosibles(ajustes, analisis).mejoras.fisicoEspecial })
        return { iv: u16(b, m.o), nivel: m.nivel, esp: m.esp, objeto: m.objeto, movs: nuevo }
      })
      const flags = e.flags | 1
      const p = u32(b, e.o + 0x24)
      let destino = p - BASE_ROM
      // con movimientos propios y un equipo que no comparte nadie se cambia en su sitio; si no, se copia
      if (!(e.flags & 1) || comparten.get(p) > 1) {
        destino = reservar(e.tam * TAM_MIEMBRO[flags])
        if (destino === null) {
          sinSitio++
          continue
        }
        pon32(b, e.o + 0x24, BASE_ROM + destino)
        comparten.set(p, comparten.get(p) - 1)
      }
      b[e.o] = flags
      datosEq.forEach((d, k) => {
        const o = destino + k * TAM_MIEMBRO[flags]
        pon16(b, o, d.iv)
        b[o + 2] = d.nivel
        b[o + 3] = 0
        pon16(b, o + 4, d.esp)
        pon16(b, o + 6, flags & 2 ? d.objeto || 0 : 0)
        const m0 = flags & 2 ? 8 : 6
        d.movs.forEach((id, j) => pon16(b, o + m0 + j * 2, id))
        if (!(flags & 2)) pon16(b, o + 14, 0)
      })
      const r = registroEntrenadores[i]
      if (r?.equipo) datosEq.forEach((d, k) => r.equipo[k] && (r.equipo[k].movimientos = d.movs.filter(Boolean)))
    }
    if (sinSitio) avisos.push(tx(`No hay espacio libre en la ROM para el mejor moveset de ${sinSitio} entrenadores: llevan los de siempre.`, `Not enough free space in the ROM for the best moveset of ${sinSitio} trainers: they keep their usual moves.`))
  }

  // --- 8. Objetos del suelo ---
  const objetoAlAzar = (pesos) => {
    const grupos = Object.entries(pesos)
    let r = azar.real() * grupos.reduce((s, [, p]) => s + p, 0)
    for (const [g, p] of grupos) if ((r -= p) < 0) return azar.elegir(GRUPOS_OBJETOS[g])
    return azar.elegir(GRUPOS_OBJETOS[grupos[0][0]])
  }
  const registroSuelo = []
  const cfgSuelo = ajustes.objetosSuelo
  if (cfgSuelo.modo !== 'mantener') {
    // Las Poké Balls del suelo y, si se quiere, los ocultos, los regalos de los personajes y la Poción del PC.
    // Los objetos clave, las MO y la Sal y Concha Cardumen (las piden para la Campana Concha) no se mueven
    const fuentes = [
      ...(analisis.objetosSuelo || []).map((x) => ({ ...x, tipo: 'suelo' })),
      ...(cfgSuelo.ocultos ? analisis.objetosOcultos || [] : []).map((x) => ({ ...x, tipo: 'oculto' })),
      ...(cfgSuelo.regalos ? analisis.regalos || [] : []).map((x) => ({ ...x, tipo: 'regalo' })),
      ...(cfgSuelo.pc && analisis.objetoPC ? [{ ...analisis.objetoPC, tipo: 'pc' }] : [])
    ]
    const elegibles = fuentes.filter((x) => !esObjetoClave(x.objeto) && !esMO(x.objeto) && !OBJETOS_DE_MISION.includes(x.objeto))
    let nuevos
    if (ajustes.objetosSuelo.modo === 'mezclar') nuevos = azar.barajar(elegibles.map((x) => x.objeto))
    else {
      // al azar, pero una MT sigue siendo una MT (otra, sin repetir mientras queden)
      const mts = azar.barajar(GRUPOS_OBJETOS.mt)
      // sin Poké Balls: no hacen falta (las tiendas las siguen vendiendo); con el mismo número de tiradas que antes
      const { mt, balls, ...sinMT } = PESOS_SUELO
      nuevos = elegibles.map((x) => (esMT(x.objeto) ? mts.pop() ?? azar.elegir(GRUPOS_OBJETOS.mt) : objetoAlAzar(sinMT)))
    }
    // Lo que dan los personajes conserva su clase: una MT, otra MT; una ball, otra ball distinta; la Master Ball se
    // queda. Se corrige después del sorteo, con su propio azar: el suelo, los ocultos y las tiendas salen igual
    {
      const azarC = crearAzar(`${ajustes.semilla}|regalos-clase`)
      const esBall = (i) => BALLS_DE_REGALO.includes(i)
      const conClase = (x) => x.tipo === 'regalo' && (esMT(x.objeto) || esBall(x.objeto) || x.objeto === OBJ.MASTER_BALL)
      const dadas = new Set()
      elegibles.forEach((x, k) => {
        if (!conClase(x)) return
        const misma = x.objeto === OBJ.MASTER_BALL ? (i) => i === OBJ.MASTER_BALL : esMT(x.objeto) ? esMT : esBall
        // al mezclar, quien tenía una de su clase se queda con lo que le había tocado a este (nada se pierde)
        if (cfgSuelo.modo === 'mezclar' && !misma(nuevos[k])) {
          const j = elegibles.findIndex((y, q) => !conClase(y) && misma(nuevos[q]))
          if (j >= 0) nuevos[j] = nuevos[k]
        }
        if (x.objeto === OBJ.MASTER_BALL) nuevos[k] = x.objeto
        else if (esBall(x.objeto)) nuevos[k] = azarC.elegir(BALLS_DE_REGALO.filter((i) => i !== x.objeto))
        else if (cfgSuelo.modo === 'mezclar' || !esMT(nuevos[k]) || nuevos[k] === x.objeto) {
          const libres = GRUPOS_OBJETOS.mt.filter((i) => i !== x.objeto && !dadas.has(i))
          nuevos[k] = azarC.elegir(libres)
        }
        if (esMT(nuevos[k])) dadas.add(nuevos[k])
      })
    }
    // Ninguno acaba siendo una Poké Ball (ni los que se mezclan ni los regalos de los personajes que lo eran): se
    // cambia por otro objeto útil, con su propio azar para que el resto salga igual. La Master Ball de regalo se queda
    {
      const azarB = crearAzar(`${ajustes.semilla}|sin-balls`)
      const { mt: _mt, balls: _balls, ...sinMTni } = PESOS_SUELO
      const esBallCualquiera = (i) => GRUPOS_OBJETOS.balls.includes(i) || BALLS_DE_REGALO.includes(i)
      const otro = () => {
        const grupos = Object.entries(sinMTni)
        let r = azarB.real() * grupos.reduce((s, [, p]) => s + p, 0)
        for (const [g, p] of grupos) if ((r -= p) < 0) return azarB.elegir(GRUPOS_OBJETOS[g])
        return azarB.elegir(GRUPOS_OBJETOS[grupos[0][0]])
      }
      elegibles.forEach((x, k) => {
        if (esBallCualquiera(nuevos[k])) nuevos[k] = otro()
      })
    }
    elegibles.forEach((x, k) => {
      pon16(b, x.o, nuevos[k])
      if (x.check !== undefined) pon16(b, x.check, nuevos[k])
      for (const q of x.otros || []) pon16(b, q, nuevos[k]) // el nombre del objeto en el mensaje (additem)
      registroSuelo.push([x.objeto, nuevos[k], x.tipo])
    })
  }

  // --- 9. Tiendas ---
  const registroTiendas = []
  if (analisis.tiendas && ajustes.tiendas.modo === 'azar') {
    for (const [k, t] of analisis.tiendas.entries()) {
      let nuevos = ajustes.tiendas.basicos ? t.objetos.filter((o) => BASICOS_TIENDA.includes(o)) : []
      for (let intento = 0; nuevos.length < t.objetos.length && intento < 200; intento++) {
        const o = objetoAlAzar(PESOS_TIENDA)
        if (!nuevos.includes(o)) nuevos.push(o)
      }
      while (nuevos.length < t.objetos.length) nuevos.push(t.objetos[nuevos.length])
      nuevos.sort((x, y) => x - y)
      if (familia === 'frlg') nuevos = tiendaSinMezcla(t.objetos, nuevos, ajustes.semilla, k)
      nuevos.forEach((o, j) => pon16(b, t.o + j * 2, o))
      registroTiendas.push({ antes: t.objetos, ahora: nuevos })
    }
  }

  // --- 10. Regalos y Pokémon fijos (el Magikarp de la Ruta 4, Lapras, los fósiles, Snorlax, los legendarios…) ---
  // Lo último que usa el azar, para que una ROM de antes con su semilla salga igual en todo lo demás. Cada especie
  // pasa a ser siempre la misma (los tres Voltorb de Nueva Malvalona, los dos Snorlax), con la etapa y los
  // legendarios como en los salvajes; un legendario, por otro legendario si se pide
  const registroEstaticos = []
  if (ajustes.estaticos.modo !== 'mantener' && analisis.estaticos?.length) {
    const cambio = new Map()
    const usadas = new Set()
    const normales = pool(ajustes.salvajes.sinLegendarios).filter((i) => !legendario(i))
    const legendarios = todas.filter(legendario)
    for (const x of analisis.estaticos) {
      if (!cambio.has(x.especie)) {
        const esLeg = legendario(x.especie)
        let lista = esLeg && ajustes.estaticos.legendarios ? legendarios : normales
        if (!(esLeg && ajustes.estaticos.legendarios) && ajustes.salvajes.mismaEtapa) {
          const misma = lista.filter((i) => etapa(i) === etapa(x.especie))
          if (misma.length) lista = misma
        }
        if (ajustes.estaticos.modo === 'fuerza') lista = parecidas(x.especie, lista, usadas)
        const libres = lista.filter((i) => !usadas.has(i) && i !== x.especie)
        const n = azar.elegir(libres.length ? libres : lista)
        usadas.add(n)
        cambio.set(x.especie, n)
      }
      const n = cambio.get(x.especie)
      if (x.falso) continue
      pon16(b, x.o, n)
      for (const q of x.otros || []) pon16(b, q, n)
      registroEstaticos.push({ antes: alias(x.especie), ahora: alias(n), tipo: x.tipo, nivel: x.nivel })
    }
    // y los textos de cerca que la nombran («¡Te vendo un MAGIKARP por solo 500 ¥!», «¿Quieres a HITMONLEE?»)
    if (Number.isInteger(analisis.nombresEspecies)) {
      const { mirar, escribir } = cambiosDeTexto(nombreDeTabla(analisis.nombresEspecies, 11))
      for (const x of analisis.estaticos) if (!x.falso) mirar(x.o - 400, x.o + 400, x.especie, cambio.get(x.especie))
      const { sinSitio } = escribir()
      if (sinSitio) avisos.push(tx(`No hay espacio libre para ${sinSitio} diálogos de regalos con el nombre del Pokémon nuevo (más largo): nombran el de antes.`, `No free space for ${sinSitio} gift dialogues with the new (longer) Pokémon name: they mention the old one.`))
    }
  }

  // --- 11. RojoFuego y VerdeHoja: evolucionar sin la Pokédex Nacional ---
  // Sin ella, el juego cancela la evolución a cualquier Pokémon de después de Mew. En una ROM aleatoria eso es
  // casi todo (Aron → Lairon, Horsea → Seadra si Seadra es de Johto…): se quita la comprobación. Sin azar
  let evoNacional = false
  if (analisis.juego.familia === 'frlg' && haySorteo(ajustes)) {
    if (analisis.evoNacional) {
      for (const x of analisis.evoNacional) b[x.o] = 0xe0
      evoNacional = true
    } else avisos.push(tx('No encuentro dónde el juego impide evolucionar sin la Pokédex Nacional: hasta tenerla, los Pokémon que evolucionan a uno de después de Mew no podrán.', 'Cannot find where the game blocks evolving without the National Dex: until you get it, Pokémon that evolve into one after Mew will not be able to.'))
  }

  // --- Objetos que llevan los Pokémon, con su propio azar (apagado, no cambia nada de lo demás) ---
  const equipados = {}
  // Salvajes: el mismo objeto en los dos huecos de las estadísticas base (bytes 12–15) = lo llevan siempre
  // (pret/pokeemerald, SetWildMonHeldItem)
  if (ajustes.salvajes.objeto) {
    const azarE = crearAzar(`${ajustes.semilla}|equipados`)
    equipados.salvajes = {}
    for (const i of todas) {
      const objeto = azarE.elegir(OBJETOS_PARA_LLEVAR)
      pon16(b, analisis.base + i * TAM_BASE + 12, objeto)
      pon16(b, analisis.base + i * TAM_BASE + 14, objeto)
      equipados.salvajes[alias(i)] = objeto
    }
  }
  if (ajustes.iniciales.objeto) {
    const objeto = crearAzar(`${ajustes.semilla}|inicial-equipado`).elegir(OBJETOS_PARA_LLEVAR)
    if (analisis.objetoInicial?.length) {
      // en RojoFuego y VerdeHoja, el campo de 16 bits de «givemon»; en Rubí, Zafiro y Esmeralda, el «movs r2, 0»
      // con el que el código pasa el objeto (todos los de la lista caben en un byte)
      for (const x of analisis.objetoInicial) {
        if (x.tipo === 'guion') pon16(b, x.o, objeto)
        else pon16(b, x.o, 0x2200 | objeto)
      }
      equipados.inicial = objeto
    } else avisos.push(tx('No encuentro dónde el juego te da el inicial: irá sin objeto.', 'Cannot find where the game gives you the starter: it will hold no item.'))
  }
  if (ajustes.iniciales.objetoRegalos) {
    const azarR = crearAzar(`${ajustes.semilla}|regalo-equipado`)
    for (const x of analisis.estaticos || []) {
      if (x.objetoEn === undefined) continue
      const objeto = azarR.elegir(OBJETOS_PARA_LLEVAR)
      if (x.falso) continue
      pon16(b, x.objetoEn, objeto)
      ;(equipados.regalos ||= []).push(objeto)
    }
  }

  // Nombres de los objetos que salen en el registro, sacados de la propia ROM (en su idioma)
  if (analisis.objetos) {
    const usados = new Set([
      ...registroEntrenadores.flatMap((e) => (e ? e.equipo.map((m) => m.objeto).filter(Boolean) : [])),
      ...registroSuelo.flatMap(([a, c]) => [a, c]),
      ...Object.values(equipados.salvajes || {}),
      ...(equipados.inicial ? [equipados.inicial] : []),
      ...(equipados.regalos || []),
      ...registroTiendas.flatMap((t) => [...t.antes, ...t.ahora]),
      ...registroEvos.flatMap((e) => [e.antes, e.ahora]).filter(([m]) => m === 6 || m === 7).map(([, p]) => p)
    ])
    for (const i of usados) if (i < analisis.objetos.n) nombresObjetos[i] = texto(b.slice(analisis.objetos.tabla + i * TAM_OBJETO, analisis.objetos.tabla + i * TAM_OBJETO + 14), datos.caracteres)
  }

  // --- Mejoras de comodidad ---
  const mejoras = aplicarMejoras(b, analisis, ajustes.mejoras, datos)
  avisos.push(...mejoras.avisos)

  // --- Registro ---
  const registro = {
    version: 2,
    fecha: Date.now(),
    juego: { codigo: analisis.juego.codigo, clave: analisis.juego.clave, nombre: analisis.juego.nombre, idioma: analisis.juego.idioma },
    semilla: ajustes.semilla,
    ajustes,
    avisos,
    iniciales: iniciales.map(alias),
    salvajes: registroSalvajes,
    entrenadores: registroEntrenadores,
    // 1.33.1: el segundo hueco de habilidad nunca vacío (las ROM de antes se arreglan desde el Randomizer)
    ...(ajustes.habilidades.modo !== 'mantener' ? { habilidadesDobladas: true } : {})
  }
  if (ajustes.tipos.modo !== 'mantener' || ajustes.habilidades.modo !== 'mantener') {
    registro.especies = {}
    for (const i of todas)
      registro.especies[alias(i)] = {
        tipos: [...new Set(base[i].tipos.map(nombreTipo))],
        habilidades: base[i].habilidades.filter(Boolean).map((h) => HABILIDADES[h])
      }
  }
  if (ajustes.movimientos.modo !== 'mantener') {
    registro.aprendizaje = {}
    for (const i of todas) if (apr[i].lista.length) registro.aprendizaje[alias(i)] = apr[i].lista
  }
  if (mtCambiadas) registro.mt = mtMovs.slice(0, NUM_MT)
  if (tutCambiados) registro.tutores = tutMovs
  if (dialogos.length) registro.dialogos = dialogos.map((d) => d.cambios)
  if (registroEstaticos.length) registro.estaticos = registroEstaticos
  if (evoNacional) registro.evoNacional = true
  if (Object.keys(mejoras.hechas).length) registro.mejoras = mejoras.hechas
  if (Object.keys(equipados).length) registro.equipados = equipados
  if (compatCambiada) {
    registro.compat = {}
    for (const i of todas)
      registro.compat[alias(i)] = {
        mt: bitsMT[i].map((x, k) => (x ? k : -1)).filter((k) => k >= 0),
        ...(bitsTut ? { tutor: bitsTut[i].map((x, k) => (x ? k : -1)).filter((k) => k >= 0) } : {})
      }
  }
  if (compatCambiada || mtCambiadas) registro.mtTodas = mtMovs
  if (registroSuelo.length) registro.objetosSuelo = registroSuelo
  if (registroEvos.length) registro.evoluciones = registroEvos
  if (registroTiendas.length) registro.tiendas = registroTiendas
  if (Object.keys(nombresObjetos).length) registro.nombresObjetos = nombresObjetos
  return { rom: b, registro }
}

const NATURALEZAS = ['hardy', 'lonely', 'brave', 'adamant', 'naughty', 'bold', 'docile', 'relaxed', 'impish', 'lax', 'timid', 'hasty', 'serious', 'jolly', 'naive', 'modest', 'mild', 'quiet', 'bashful', 'rash', 'calm', 'gentle', 'sassy', 'careful', 'quirky']

const texto = (bytes, tabla) => {
  if (!bytes || !tabla) return ''
  let s = ''
  for (const c of bytes) {
    if (c === 0xff) break
    s += tabla[c] ?? ''
  }
  return s.trim()
}

const NOMBRES_MEJORAS = { mtInfinitas: ['MT infinitas', 'infinite TMs'], olvidarMO: ['las MO se pueden olvidar', 'HMs can be forgotten'], pcObjetos: ['999 Repelentes Máximos y 999 Ultra Balls en el PC', '999 Max Repels and 999 Ultra Balls in the PC'], pcCaramelos: ['999 Caramelos Raros en el PC', '999 Rare Candies in the PC'], recordador: ['objetos para el recordador de movimientos', 'items for the move reminder'], textoInstantaneo: ['texto instantáneo', 'instant text'], mochila999: ['999 objetos por hueco en la mochila', '999 items per bag slot'], variocolores: ['más variocolores', 'more shinies'], movimientos: ['movimientos actualizados', 'updated moves'], fisicoEspecial: ['físico/especial por movimiento', 'physical/special per move'] }

// Registro en texto, para guardarlo junto a la ROM
export const registroEnTexto = (r, nombre = (a) => a, nombreMapa = (m) => m, nombreMov = (id) => `#${id}`) => {
  const obj = (i) => r.nombresObjetos?.[i] || `#${i}`
  const mt = (k) => (k < NUM_MT ? `${tx('MT', 'TM')}${String(k + 1).padStart(2, '0')}` : `${tx('MO', 'HM')}${String(k - NUM_MT + 1).padStart(2, '0')}`)
  const L = []
  L.push(`Lockedex · Randomizer`, `${r.juego.nombre} (${r.juego.codigo}, ${r.juego.idioma}) · ${tx('semilla', 'seed')} ${r.semilla}`, `${tx('Generado el', 'Created on')} ${new Date(r.fecha).toLocaleString(tx('es-ES', 'en-GB'))}`, '')
  for (const a of r.avisos || []) L.push(`${tx('Aviso', 'Warning')}: ${a}`)
  const mejoras = Object.keys(r.mejoras || {}).map((k) => NOMBRES_MEJORAS[k] && tx(...NOMBRES_MEJORAS[k])).filter(Boolean)
  if (mejoras.length) L.push(`${tx('Mejoras', 'Improvements')}: ${mejoras.join(', ')}`)
  if (r.equipados) {
    L.push('', tx('== OBJETOS QUE LLEVAN ==', '== HELD ITEMS =='))
    if (r.equipados.inicial) L.push(`${tx('Tu inicial', 'Your starter')}: ${obj(r.equipados.inicial)}`)
    if (r.equipados.regalos) L.push(`${tx('Pokémon de regalo', 'Gift Pokémon')}: ${r.equipados.regalos.map(obj).join(', ')}`)
    if (r.equipados.salvajes) for (const [a, o] of Object.entries(r.equipados.salvajes)) L.push(`${tx('', 'Wild ')}${nombre(a)}${tx(' salvaje', '')}: ${obj(o)}`)
    L.push('')
  }
  L.push(tx('== INICIALES ==', '== STARTERS =='), r.iniciales.map(nombre).join(' · '), '')
  if (r.salvajes?.length) {
    L.push(tx('== SALVAJES ==', '== WILD =='))
    for (const s of r.salvajes) {
      const partes = ['tierra', 'agua', 'roca', 'pesca'].filter((t) => s[t]).map((t) => `${tx(t, { tierra: 'grass', agua: 'water', roca: 'rock', pesca: 'fishing' }[t])}: ${[...new Set(s[t].map((x) => nombre(x[2])))].join(', ')}`)
      L.push(`${nombreMapa(s.mapa)}  ${partes.join(' | ')}`)
    }
    L.push('')
  }
  if (r.entrenadores?.length) {
    L.push(tx('== ENTRENADORES ==', '== TRAINERS =='))
    r.entrenadores.forEach(
      (e) =>
        e &&
        L.push(
          `${String(e.i).padStart(3)} ${e.nombre || '?'}${e.jefe ? ' ★' : ''}${e.tipo ? ` [${e.tipo}]` : ''}: ${e.equipo
            .map((m) => `${nombre(m.especie)} ${tx('Nv.', 'Lv.')}${m.nivel}${m.objeto ? ` @${obj(m.objeto)}` : ''}`)
            .join(', ')}`
        )
    )
    L.push('')
  }
  if (r.especies) {
    L.push(tx('== TIPOS Y HABILIDADES ==', '== TYPES AND ABILITIES =='))
    for (const [a, e] of Object.entries(r.especies)) L.push(`${nombre(a)}: ${e.tipos.join('/')} · ${[...new Set(e.habilidades)].join(' / ')}`)
    L.push('')
  }
  if (r.mt) {
    L.push(tx('== MT ==', '== TMS =='))
    r.mt.forEach((id, k) => L.push(`${mt(k)} ${nombreMov(id)}`))
    L.push('')
  }
  if (r.tutores) {
    L.push(tx('== TUTORES ==', '== TUTORS =='))
    r.tutores.forEach((id, k) => L.push(`${String(k + 1).padStart(2)} ${nombreMov(id)}`))
    L.push('')
  }
  if (r.estaticos?.length) {
    const TIPO = { regalo: tx('regalo', 'gift'), huevo: tx('huevo', 'egg'), fijo: tx('combate fijo', 'static battle') }
    L.push(tx('== REGALOS Y POKÉMON FIJOS ==', '== GIFTS AND STATIC POKÉMON =='))
    for (const x of r.estaticos) L.push(`${nombre(x.antes)} → ${nombre(x.ahora)} (${TIPO[x.tipo] || x.tipo}, ${tx('Nv.', 'Lv.')} ${x.nivel})`)
    L.push('')
  }
  if (r.dialogos?.length) {
    L.push(tx('== DIÁLOGOS CON EL MOVIMIENTO NUEVO ==', '== DIALOGUES WITH THE NEW MOVE =='))
    for (const c of r.dialogos) L.push(c.map(([x, y]) => `${nombreMov(x)} → ${nombreMov(y)}`).join(', '))
    L.push('')
  }
  if (r.compat) {
    L.push(tx('== QUÉ MT, MO Y TUTORES PUEDE APRENDER CADA UNO ==', '== TMS, HMS AND TUTORS EACH ONE CAN LEARN =='))
    for (const [a, c] of Object.entries(r.compat)) {
      const tut = c.tutor?.length && r.tutores ? ` · ${tx('tutores', 'tutors')}: ${c.tutor.map((k) => nombreMov(r.tutores[k])).join(', ')}` : c.tutor?.length ? ` · ${tx('tutores', 'tutors')}: ${c.tutor.map((k) => k + 1).join(', ')}` : ''
      L.push(`${nombre(a)}: ${c.mt.map(mt).join(' ') || '—'}${tut}`)
    }
    L.push('')
  }
  if (r.evoluciones?.length) {
    const METODO = (m, p) =>
      ({ 1: tx('amistad', 'friendship'), 2: tx('amistad (de día)', 'friendship (day)'), 3: tx('amistad (de noche)', 'friendship (night)'), 4: `${tx('nivel', 'level')} ${p}`, 5: tx('intercambio', 'trade'), 6: `${tx('intercambio con', 'trade holding')} ${obj(p)}`, 7: `${tx('usando', 'using')} ${obj(p)}`, 15: tx('belleza', 'beauty') })[m] || `${tx('método', 'method')} ${m}`
    L.push(tx('== EVOLUCIONES CAMBIADAS ==', '== CHANGED EVOLUTIONS =='))
    r.evoluciones.forEach((e) => L.push(`${nombre(e.de)} → ${nombre(e.a)}: ${METODO(...e.antes)} → ${METODO(...e.ahora)}`))
    L.push('')
  }
  if (r.objetosSuelo?.length) {
    L.push(tx('== OBJETOS DEL SUELO ==', '== FIELD ITEMS =='))
    const DONDE = { oculto: tx(' (oculto)', ' (hidden)'), regalo: tx(' (regalo)', ' (gift)'), pc: ' (PC)' }
    r.objetosSuelo.forEach(([antes, ahora, tipo]) => L.push(`${obj(antes)} → ${obj(ahora)}${DONDE[tipo] || ''}`))
    L.push('')
  }
  if (r.tiendas?.length) {
    L.push(tx('== TIENDAS ==', '== SHOPS =='))
    r.tiendas.forEach((t, k) => L.push(`${tx('Tienda', 'Shop')} ${k + 1} (${tx('antes', 'before')}: ${t.antes.map(obj).join(', ')})`, `   ${tx('ahora', 'now')}: ${t.ahora.map(obj).join(', ')}`))
    L.push('')
  }
  return L.join('\n')
}

// ¿Es esta ROM la aleatoria de este registro? Compara los salvajes de cada zona (siempre van en el registro)
export const esLaRomDelRegistro = (b, analisis, registro, datos) => {
  if (!analisis?.salvajes || !registro?.salvajes?.length || analisis.juego?.clave !== registro.juego?.clave) return false
  const alias = (i) => datos.especies?.[i]?.p || `#${i}`
  // en el mismo orden que el registro (un mapa puede tener más de una cabecera)
  let iguales = 0
  let mirados = 0
  for (const [i, c] of analisis.salvajes.cabeceras.entries()) {
    const r = registro.salvajes[i]
    if (!r || r.mapa !== `${c.g}.${c.m}`) continue
    for (const tipo of ['tierra', 'agua', 'roca', 'pesca']) {
      const t = c[tipo]
      if (!t || !r[tipo]) continue
      for (let h = 0; h < t.huecos && h < r[tipo].length; h++) {
        mirados++
        if (alias(u16(b, t.mons + h * 4 + 2)) === r[tipo][h][2]) iguales++
      }
    }
  }
  return mirados >= 50 && iguales / mirados >= 0.95
}

// ¿Se parecen los tipos y la primera habilidad de cada especie de la ROM a los del registro?
const especiesDelRegistro = (b, tabla, registro, datos) => {
  const base = leerBase(b, tabla)
  let iguales = 0
  let miradas = 0
  for (let i = 1; i < NUM_ESPECIES; i++) {
    const e = registro?.especies?.[datos.especies?.[i]?.p]
    if (!e) continue
    miradas++
    const tipos = [...new Set(base[i].tipos.map((t) => TIPOS[t] || 'normal'))].join('/')
    if (tipos === e.tipos.join('/') && HABILIDADES[base[i].habilidades[0]] === e.habilidades[0]) iguales++
  }
  return miradas > 50 && iguales / miradas >= 0.9
}

// Prueba de que la ROM no es la original: algo que el registro cambió y que está en ella. Los salvajes solos no
// bastan, porque en una ROM aleatoria sin salvajes cambiados la original los tiene idénticos. Sin ninguna prueba
// no se toca nada, aunque pudiera ser la buena
const seDistingueDeLaOriginal = (b, analisis, registro, datos) => {
  const cambio = (k) => !!registro.ajustes?.[k]?.modo && registro.ajustes[k].modo !== 'mantener'
  const alias = (i) => datos.especies?.[i]?.p || `#${i}`
  if (cambio('salvajes')) return true // ya comprobados por esLaRomDelRegistro
  if ((cambio('tipos') || cambio('habilidades')) && analisis.base && especiesDelRegistro(b, analisis.base, registro, datos)) return true
  if (registro.evoluciones?.length && analisis.evoluciones) {
    const porAlias = new Map(leerEvoluciones(b, analisis.evoluciones).map((lista, i) => [alias(i), lista]))
    if (registro.evoluciones.every((r) => porAlias.get(r.de)?.some((x) => alias(x.destino) === r.a && x.metodo === r.ahora[0] && x.param === r.ahora[1]))) return true
  }
  if (cambio('entrenadores') && analisis.entrenadores) {
    let iguales = 0
    let mirados = 0
    for (const e of leerEntrenadores(b, analisis.entrenadores.tabla, analisis.entrenadores.n))
      registro.entrenadores?.[e.i]?.equipo.forEach((m, k) => {
        mirados++
        if (e.miembros?.[k] && alias(e.miembros[k].esp) === m.especie) iguales++
      })
    if (mirados >= 100 && iguales / mirados >= 0.95) return true
  }
  return false
}

// «Arreglar mi ROM»: lo que les falta a las ROM aleatorias de versiones anteriores, en la propia ROM (el .sav
// sigue valiendo). Antes comprueba que es la de este registro.
//   habilidades: (antes de la 1.33.1) el segundo hueco de las especies con una sola habilidad quedaba a 0
//   evoNacional: (antes de la 1.35.2, RojoFuego y VerdeHoja) sin la Pokédex Nacional no evolucionaban a nada
//                de después de Mew
//   menus: (antes de la 1.60.2, RojoFuego y VerdeHoja españolas) un puntero tomado por un «givemon Seadra» y
//                cambiado: el Saco de Bayas se quedaba en negro y la tienda se colgaba
const esElFalsoRegalo = (x) => x?.tipo === 'regalo' && x.antes === 'seadra' && x.nivel === 8
//   tiendas: (antes de la 1.60.2, RojoFuego y VerdeHoja) MT mezcladas con otros objetos en una tienda
export const necesitaArreglo = (registro) => ({
  tiendas: ['fr', 'lg'].includes(registro?.juego?.clave) && !!registro?.tiendas?.some((t) => deMezcla(t.ahora)),
  menus: ['fr', 'lg'].includes(registro?.juego?.clave) && !!registro?.estaticos?.some(esElFalsoRegalo),
  habilidades: !!registro?.especies && !!registro?.ajustes?.habilidades?.modo && registro.ajustes.habilidades.modo !== 'mantener' && !registro.habilidadesDobladas,
  evoNacional: ['fr', 'lg'].includes(registro?.juego?.clave) && !registro?.evoNacional
})
export const arreglarRom = (rom, analisis, registro, datos) => {
  exigirDatos({ 'gen3.json': datos?.especies })
  const b = new Uint8Array(rom)
  const falta = necesitaArreglo(registro)
  const suya = esLaRomDelRegistro(b, analisis, registro, datos)
  const distinta = suya && seDistingueDeLaOriginal(b, analisis, registro, datos)
  // indistinguible: cuadra con el registro, pero nada demuestra que no sea la original
  const out = { rom: b, coincide: distinta, indistinguible: suya && !distinta, habilidades: 0, evoNacional: 0, sinEvoNacional: false, menus: 0, tiendas: 0, listas: null }
  if (!out.coincide) return out
  if (falta.tiendas && analisis.tiendas) {
    // cada lista mezclada del registro se busca en la ROM por lo que vende (en el mismo orden) y se deja como saldría ahora
    const libres = [...analisis.tiendas]
    out.listas = registro.tiendas.map((t, k) => {
      const i = libres.findIndex((x) => x.objetos.length === t.ahora.length && x.objetos.every((o, j) => o === t.ahora[j]))
      if (i < 0) return t
      const [sitio] = libres.splice(i, 1)
      const nuevos = tiendaSinMezcla(t.antes, t.ahora, registro.semilla, k)
      if (nuevos === t.ahora) return t
      nuevos.forEach((o, j) => pon16(b, sitio.o + j * 2, o))
      out.tiendas++
      return { ...t, ahora: nuevos }
    })
  }
  if (falta.menus) {
    // El puntero pisado: en palabra alineada, tras «0, puntero» y con ceros detrás, con la especie que dice el registro
    const puesta = registro.estaticos.find(esElFalsoRegalo).ahora
    const especie = Object.keys(datos.especies).map(Number).find((i) => datos.especies[i]?.p === puesta)
    const sitios = []
    for (let i = 8; i + 16 <= b.length; i += 4)
      if (b[i] === 0x79 && b[i + 3] === 8 && u16(b, i + 1) === especie && !u32(b, i - 8) && b[i - 1] === 8 && b.subarray(i + 6, i + 16).every((x) => !x)) sitios.push(i)
    if (sitios.length === 1) {
      pon16(b, sitios[0] + 1, 117) // Seadra: 0x08007579, como estaba
      pon16(b, sitios[0] + 4, 0)
      out.menus = 1
    }
  }
  if (falta.habilidades && analisis.base)
    for (let i = 1; i < NUM_ESPECIES; i++) {
      const o = analisis.base + i * 28
      if (b[o + 22] && !b[o + 23]) {
        b[o + 23] = b[o + 22]
        out.habilidades++
      }
    }
  if (falta.evoNacional) {
    if (!analisis.evoNacional) out.sinEvoNacional = true
    else for (const x of analisis.evoNacional) if (b[x.o] !== 0xe0) (b[x.o] = 0xe0), out.evoNacional++
  }
  return out
}

// Arreglo para las ROM aleatorias hechas antes de la 1.33.1: el segundo hueco de habilidad de las especies con
// una sola habilidad se quedaba a 0, y un Pokémon con el bit de la segunda que evolucionaba a una de ellas no
// tenía ninguna («(?)»). Pone en ese hueco la primera, como hace el juego original. Antes comprueba que la ROM
// es la de este registro (tipos y primera habilidad de cada especie). No toca nada más.
export const arreglarHabilidades = (rom, analisis, registro, datos) => {
  const b = new Uint8Array(rom)
  if (!analisis?.base) return { rom: b, coincide: false, arregladas: 0 }
  const coincide = especiesDelRegistro(b, analisis.base, registro, datos)
  let arregladas = 0
  if (coincide)
    for (let i = 1; i < NUM_ESPECIES; i++) {
      const o = analisis.base + i * TAM_BASE
      if (b[o + 22] && !b[o + 23]) {
        b[o + 23] = b[o + 22]
        arregladas++
      }
    }
  return { rom: b, coincide, arregladas }
}
