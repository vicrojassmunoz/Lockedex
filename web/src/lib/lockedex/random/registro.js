// Lo que el randomizer deja en la run (lockedex.random.<id>): ajustes, semilla y registro de lo que cambió.
// Con él la app vuelve a saber qué sale en cada zona, cuáles son los iniciales y qué llevan los jefes.
import { norm } from '../datos.js'
import { CLASES } from './constantes.js'

const clave = (id) => `lockedex.random.${id}`
export const leerRandom = (id) => {
  if (typeof localStorage === 'undefined' || !id) return null
  try {
    return JSON.parse(localStorage.getItem(clave(id)) || 'null')
  } catch {
    return null
  }
}
// Si no cabe, se quita lo que la app no usa (está entero en el registro de texto junto a la ROM)
const PRESCINDIBLE = ['dialogos', 'compat', 'tiendas', 'objetosSuelo', 'mtTodas']
export const guardarRandom = (id, r) => {
  const copia = { ...r }
  for (let k = 0; ; k++) {
    try {
      return localStorage.setItem(clave(id), JSON.stringify(copia))
    } catch (e) {
      if (k >= PRESCINDIBLE.length) throw e
      delete copia[PRESCINDIBLE[k]]
    }
  }
}
export const borrarRandom = (id) => localStorage.removeItem(clave(id))
// La ROM solo con mejoras de comodidad (sin aleatorizar) va aparte, para que nada la tome por aleatoria: aquí solo
// se apunta qué archivo es y qué lleva
const claveMejoras = (id) => `lockedex.mejoras.${id}`
export const leerMejoras = (id) => {
  if (typeof localStorage === 'undefined' || !id) return null
  try {
    return JSON.parse(localStorage.getItem(claveMejoras(id)) || 'null')
  } catch {
    return null
  }
}
// Nivel de «Más variocolores» de la ROM de esta run (0 = como siempre): lo apunta tanto la ROM aleatoria como la de
// solo mejoras. Con el nivel n, es variocolor lo que da menos de 8 << n
export const nivelVariocolor = (id) => {
  const n = +(leerMejoras(id)?.mejoras?.variocolores ?? leerRandom(id)?.mejoras?.variocolores ?? 0)
  return n > 0 && n <= 7 ? n : 0
}
// ¿La ROM de esta run separa físico y especial por movimiento? (mejora de 3.ª gen, fisicoEspecial.js). Se pregunta
// por cada movimiento que se pinta: se recuerda mientras no cambie lo guardado
let divisionVista = { id: null, a: null, b: null, v: false }
export const divisionRun = (id = idActivo()) => {
  if (typeof localStorage === 'undefined' || !id) return false
  const a = localStorage.getItem(claveMejoras(id))
  const b = localStorage.getItem(clave(id))
  if (divisionVista.id !== id || divisionVista.a !== a || divisionVista.b !== b)
    divisionVista = { id, a, b, v: !!(leerMejoras(id)?.mejoras?.fisicoEspecial ?? leerRandom(id)?.mejoras?.fisicoEspecial) }
  return divisionVista.v
}
export const guardarMejoras = (id, m) => localStorage.setItem(claveMejoras(id), JSON.stringify(m))
export const borrarMejoras = (id) => localStorage.removeItem(claveMejoras(id))
export const idActivo = () => (typeof localStorage === 'undefined' ? null : localStorage.getItem('nuzlocke'))
export const randomActivo = () => leerRandom(idActivo())

// Juegos de la run → tabla de mapas del .sav (web/static/lx/zonas-sav.json)
const ZONAS_DE = { ruby: 'rz', saph: 'rz', em: 'esmeralda', fr: 'rfvh', lg: 'rfvh' }
// Probabilidad de cada hueco (como en los juegos de la 3.ª gen)
const PROB = {
  tierra: [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1],
  agua: [60, 30, 5, 4, 1],
  roca: [60, 30, 5, 4, 1],
  pesca: [70, 30, 60, 20, 20, 40, 40, 15, 4, 1]
}
const metodo = (tipo, h) =>
  tipo === 'tierra' ? 'walk' : tipo === 'agua' ? 'surf' : tipo === 'roca' ? 'rock-smash' : h < 2 ? 'old-rod' : h < 5 ? 'good-rod' : 'super-rod'

let tablaMapas = null
const mapas = () =>
  (tablaMapas ||= fetch('/lx/zonas-sav.json')
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({})))

// Zona de cada regalo y Pokémon fijo de las ROM originales (por la especie de antes; los nombres, los de la lista
// de zonas de la app). Los dos Snorlax o los Kecleon de dos rutas pasan a ser la misma especie: sale en las dos
const ZONAS_ESTATICO = {
  frlg: {
    magikarp: ['Route 4'], eevee: ['Celadon City'], lapras: ['Saffron City'], hitmonlee: ['Saffron City'], hitmonchan: ['Saffron City'],
    omanyte: ['Cinnabar Island'], kabuto: ['Cinnabar Island'], aerodactyl: ['Cinnabar Island'], togepi: ['Five Island'],
    snorlax: ['Route 12', 'Route 16'], electrode: ['Power Plant'], zapdos: ['Power Plant'], moltres: ['One Island'],
    articuno: ['Seafoam Islands'], mewtwo: ['Cerulean Cave'], hypno: ['Three Island']
  },
  hoenn: {
    chikorita: ['Littleroot Town'], cyndaquil: ['Littleroot Town'], totodile: ['Littleroot Town'], lileep: ['Rustboro City'],
    anorith: ['Rustboro City'], wynaut: ['Lavaridge Town'], castform: ['Route 119'], beldum: ['Mossdeep City'],
    kecleon: ['Route 119', 'Route 120'], electrode: ['Lilycove City'], voltorb: ['New Mauville'], sudowoodo: ['Battle Frontier'],
    regirock: ['Route 111'], regice: ['Route 105'], registeel: ['Route 120'], kyogre: ['Cave of Origin'], groudon: ['Cave of Origin'],
    rayquaza: ['Sky Pillar']
  }
}
const METODO_ESTATICO = { regalo: 'gift', huevo: 'gift-egg', fijo: 'static' }

// Encuentros de cada zona con el formato de encuentros.js: { zona: { alias normalizado: [[método, mín, máx, prob, []]] } }
// y la lista de especies de cada zona (alias tal cual, para las sugerencias de la fila)
const cache = new Map()
export const encuentrosDeRegistro = async (r) => {
  if (!r) return { zonas: {}, especies: {} }
  const k = `${r.semilla}|${r.fecha}`
  if (cache.has(k)) return cache.get(k)
  if (r.formato === 'nds') {
    const ds = encuentrosDS(r)
    cache.set(k, ds)
    return ds
  }
  const tabla = (await mapas())[ZONAS_DE[r.juego?.clave]] || {}
  const sumas = {} // zona → alias → método → { min, max, prob }
  const cabeceras = {} // zona → método → nº de mapas con ese método (para promediar las probabilidades)
  const especies = {}
  for (const s of r.salvajes || []) {
    const zona = tabla[s.mapa]
    if (!zona) continue
    sumas[zona] ||= {}
    cabeceras[zona] ||= {}
    especies[zona] ||= []
    for (const tipo of ['tierra', 'agua', 'roca', 'pesca']) {
      const vistos = new Set()
      ;(s[tipo] || []).forEach(([min, max, alias], h) => {
        const m = metodo(tipo, h)
        vistos.add(m)
        const a = norm(alias)
        if (!especies[zona].includes(alias)) especies[zona].push(alias)
        sumas[zona][a] ||= {}
        const f = (sumas[zona][a][m] ||= { min, max, prob: 0 })
        f.min = Math.min(f.min, min)
        f.max = Math.max(f.max, max)
        f.prob += PROB[tipo][h] || 0
      })
      for (const m of vistos) cabeceras[zona][m] = (cabeceras[zona][m] || 0) + 1
    }
  }
  const zonas = {}
  for (const [zona, porAlias] of Object.entries(sumas)) {
    zonas[zona] = {}
    for (const [a, porMetodo] of Object.entries(porAlias))
      zonas[zona][a] = Object.entries(porMetodo).map(([m, f]) => [m, f.min, f.max, Math.round(f.prob / (cabeceras[zona][m] || 1)), []])
  }
  // los regalos y fijos, en su zona
  const deEstaticos = ZONAS_ESTATICO[['fr', 'lg'].includes(r.juego?.clave) ? 'frlg' : 'hoenn']
  for (const x of r.estaticos || []) {
    for (const zona of deEstaticos[x.antes] || []) {
      especies[zona] ||= []
      if (!especies[zona].includes(x.ahora)) especies[zona].push(x.ahora)
      const a = norm(x.ahora)
      const m = METODO_ESTATICO[x.tipo] || 'gift'
      zonas[zona] ||= {}
      zonas[zona][a] ||= []
      if (!zonas[zona][a].some((f) => f[0] === m)) zonas[zona][a].push([m, x.nivel || 5, x.nivel || 5, 100, []])
    }
  }
  if (r.iniciales?.length) {
    especies.Starter = [...r.iniciales]
    zonas.Starter = Object.fromEntries(r.iniciales.map((a) => [norm(a), [['gift', 5, 5, 33, []]]]))
  }
  const out = { zonas, especies }
  cache.set(k, out)
  return out
}

// HeartGold y SoulSilver (pret/pokeheartgold, encounter_check.c): las tres cañas reparten igual y Golpe Roca, 80/20
const PROB_HGSS = { tierra: PROB.tierra, agua: [60, 30, 5, 4, 1], roca: [80, 20], vieja: [40, 30, 15, 10, 5], buena: [40, 30, 15, 10, 5], super: [40, 30, 15, 10, 5] }

// El hueco de cada caña que de noche ocupa otra especie (la de día sale las otras dos terceras partes)
const HUECO_NOCHE = { 'good-rod': 3, 'super-rod': 1 }

// DS (aleatorizarDS.js; Diamante, Perla, Platino, HGSS): cada tabla trae sus zonas por nombre. Hierba (con la de día y la de noche en los huecos
// 3 y 4, 10 % cada una), surf y las tres cañas (5 huecos cada una); el enjambre, el Pokéradar y la ranura de GBA
// no salen (hacen falta la tele, el Pokéradar o un cartucho de GBA)
const PROB_DS = { tierra: PROB.tierra, agua: [60, 30, 5, 4, 1], vieja: [60, 30, 5, 4, 1], buena: [40, 40, 15, 4, 1], super: [40, 40, 15, 4, 1] }
const encuentrosDS = (r) => {
  const zonas = {}
  const especies = {}
  const sumar = (zona, alias, m, min, max, prob) => {
    if (!alias || alias.startsWith('#')) return
    especies[zona] ||= []
    if (!especies[zona].includes(alias)) especies[zona].push(alias)
    const a = norm(alias)
    zonas[zona] ||= {}
    zonas[zona][a] ||= []
    const f = zonas[zona][a].find((x) => x[0] === m)
    if (f) {
      f[1] = Math.min(f[1], min)
      f[2] = Math.max(f[2], max)
      f[3] += prob
    } else zonas[zona][a].push([m, min, max, prob, []])
  }
  const hgss = ['hg', 'ss'].includes(r.juego?.clave)
  const prob = hgss ? PROB_HGSS : PROB_DS
  // En HGSS, una zona con varias tablas (varios mapas): la media de las que tienen ese método, para que no pase del 100 %
  const metodos = (s) => [(s.tierra || s.dia) && 'walk', s.roca && 'rock-smash', s.agua && 'surf', ...['old-rod', 'good-rod', 'super-rod'].map((m, k) => s.pesca?.[k]?.length && m)].filter(Boolean)
  const tablas = {}
  if (hgss) for (const s of r.salvajes || []) for (const zona of s.zonas || []) for (const m of metodos(s)) tablas[`${zona}|${m}`] = (tablas[`${zona}|${m}`] || 0) + 1
  for (const s of r.salvajes || [])
    for (const zona of s.zonas || []) {
      // en HGSS, la hierba de mañana, de día y de noche: cada hora, un tercio
      const horas = s.tierraDia ? [s.tierra, s.tierraDia, s.tierraNoche] : [s.tierra]
      for (const lista of horas) (lista || []).forEach(([min, max, a], h) => sumar(zona, a, 'walk', min, max, (prob.tierra[h] || 0) / horas.length))
      if (hgss) (s.roca || []).forEach(([min, max, a], h) => sumar(zona, a, 'rock-smash', min, max, prob.roca[h] || 0))
      const nivel3 = s.tierra?.[2]
      for (const a of [...(s.dia || []), ...(s.noche || [])]) if (nivel3) sumar(zona, a, 'walk', nivel3[0], nivel3[1], 5)
      ;(s.agua || []).forEach(([min, max, a], h) => sumar(zona, a, 'surf', min, max, prob.agua[h] || 0))
      ;['old-rod', 'good-rod', 'super-rod'].forEach((m, k) => (s.pesca?.[k] || []).forEach(([min, max, a], h) => sumar(zona, a, m, min, max, (prob[['vieja', 'buena', 'super'][k]][h] || 0) * (hgss && s.nocturno && HUECO_NOCHE[m] === h ? 2 / 3 : 1))))
    }
  // Feebas, la miel, el Jardín Trofeo y el Gran Pantano (en HGSS: Golpe Cabeza, Concurso de Bichos y pesca nocturna)
  for (const x of r.especiales || []) for (const zona of x.zonas) sumar(zona, x.alias, x.metodo, x.min, x.max, x.prob)
  // HGSS: media entre las tablas de la zona y redondeo al final (redondeando antes, lo raro se quedaba sin porcentaje)
  if (hgss)
    for (const [zona, porAlias] of Object.entries(zonas))
      for (const lista of Object.values(porAlias)) for (const f of lista) if (f[3] > 0) f[3] = Math.max(1, Math.round(f[3] / (tablas[`${zona}|${f[0]}`] || 1)))
  // regalos y fijos en su zona (el primer combate no: no se puede capturar)
  for (const x of r.estaticos || []) if (x.zona && x.tipo !== 'primero') sumar(x.zona, x.ahora, METODO_ESTATICO[x.tipo] || 'gift', x.tipo === 'huevo' ? 1 : x.nivel, x.tipo === 'huevo' ? 1 : x.nivel, 100)
  if (r.iniciales?.length) {
    especies.Starter = [...r.iniciales]
    zonas.Starter = Object.fromEntries(r.iniciales.map((a) => [norm(a), [['gift', 5, 5, 33, []]]]))
  }
  return { zonas, especies }
}
export const encuentrosRandom = async () => encuentrosDeRegistro(randomActivo())

// Tipo de la casilla del inicial elegido (planta, fuego o agua: el rival depende de ella)
export const tipoInicialRandom = (especie, r = randomActivo()) => {
  if (!r?.iniciales?.length || !especie) return null
  const k = r.iniciales.findIndex((a) => norm(a) === norm(especie))
  return k >= 0 ? ['grass', 'fire', 'water'][k] : null
}

// Equipos de los jefes según el registro, con el formato de jefes.js ({ especie, nivel, movimientos })
// para el inicial que tenga la run (el rival cambia con él)
export const equiposDelRandom = (r, inicial = 'fire', nombreMov = (id) => id) => {
  const jefes = r?.jefes?.[inicial] || r?.jefes?.fire || null
  if (!jefes) return {}
  const out = {}
  for (const [valor, i] of Object.entries(jefes)) {
    const equipo = [].concat(i).flatMap((k) => r.entrenadores?.[k]?.equipo || [])
    if (!equipo.length) continue
    out[valor] = equipo.map((m) => ({
      especie: m.especie,
      nivel: m.nivel,
      ...(Number.isFinite(m.iv) ? { iv: m.iv } : {}),
      ...(m.nat ? { nat: m.nat } : {}),
      ...(m.movimientos?.length ? { movimientos: m.movimientos.map(nombreMov).filter(Boolean) } : {}),
      ...(m.objeto && r.nombresObjetos?.[m.objeto] ? { objeto: r.nombresObjetos[m.objeto] } : {}),
      // el número del objeto en la 3.ª gen, para la calculadora (el nombre es el de la ROM, en su idioma)
      ...(m.objeto && !m.objetoClave ? { objetoId: m.objeto } : {}),
      // en DS, la clave de objetos.json (los números de la 4.ª gen son otros)
      ...(m.objetoClave ? { objetoClave: m.objetoClave } : {})
    }))
  }
  return out
}

// Tipo de cada jefe en la ROM aleatoria (si el randomizer le dio uno)
export const tiposDelRandom = (r, inicial = 'fire') => {
  const jefes = r?.jefes?.[inicial] || r?.jefes?.fire || null
  if (!jefes) return {}
  const out = {}
  for (const [valor, i] of Object.entries(jefes)) {
    const tipo = r.entrenadores?.[[].concat(i)[0]]?.tipo
    if (tipo) out[valor] = tipo
  }
  return out
}

// Qué entrenador de la ROM es cada jefe de Lockedex: el de equipo original más parecido (especies y
// niveles). No depende del idioma de la ROM. liga = { valor: { pokemon: [{ name, level }] } }
// Qué entrenador de la ROM es cada jefe de Lockedex: el que lleva los mismos Pokémon (±1 nivel). A
// igualdad: más niveles exactos, la clase que le toca (líder, Alto Mando, rival…), el mismo nombre (ROM en
// inglés) y, para el rival, el de género contrario al tuyo (en Rubí, Zafiro y Esmeralda hay un rival chico y
// una chica con el mismo equipo y solo te toca uno). Antes, con nombres en español, Blasco (Ralts Nv. 16)
// salía emparejado con otro entrenador que lleva un Ralts Nv. 17.
// originales[i] = { equipo: [{ especie, nivel }], clase, mujer }; opciones = { nombresRom, familia, generoJugador }
export const emparejarJefes = (liga, entrenadoresOriginales, opciones = []) => {
  const { nombresRom = [], familia = null, generoJugador = null, grupos = {} } = Array.isArray(opciones) ? { nombresRom: opciones } : opciones
  // el grupo de cada jefe (de las rutas de Lockedex) o, si no se sabe, por su clave: 1–8 gimnasios, e1… Alto
  // Mando, c Campeón, r… y w… rivales (Blasco), y el resto equipos malvados
  const grupoDe = (valor) =>
    grupos[valor] || (/^\d+$/.test(valor) ? 'gym-leader' : /^e\d|^c$/.test(valor) ? 'elite-four' : /^[rw]\d/.test(valor) ? 'rival' : 'evil-team')
  const clases = familia ? CLASES[familia] : null
  const deSuClase = (grupo, clase) => {
    if (!clases || clase === undefined) return false
    if (grupo === 'gym-leader') return clases.lider.includes(clase)
    if (grupo === 'elite-four') return clases.altoMando.includes(clase) || clases.campeon.includes(clase)
    if (grupo === 'rival' || grupo === 'evil-team') return clases.importante.includes(clase)
    return false
  }
  const out = {}
  const usados = new Set()
  // En la Columna Lanza de Platino, Mars y Jupiter (Venus y Ceres en español) luchan juntos y Lockedex los apunta como un solo jefe («mnj»):
  // son dos entrenadores de la ROM, cada uno con la mitad del equipo
  // Igual con las Chicas Kimono de HGSS («kimono»): cinco entrenadoras con un Pokémon cada una
  const lista = Object.entries(liga || {}).flatMap(([valor, jefe]) => {
    if (familia === 'hgss' && valor === 'kimono' && jefe?.pokemon?.length) return jefe.pokemon.map((p) => [valor, { ...jefe, pokemon: [p] }])
    if (familia !== 'pt' || valor !== 'mnj' || !jefe?.pokemon?.length) return [[valor, jefe]]
    const mitad = Math.ceil(jefe.pokemon.length / 2)
    return [[valor, { ...jefe, pokemon: jefe.pokemon.slice(0, mitad) }], [valor, { ...jefe, pokemon: jefe.pokemon.slice(mitad) }]]
  })
  for (const [valor, jefe] of lista) {
    const suyo = (jefe?.pokemon || []).map((p) => [norm(p.name), parseInt(p.level, 10) || 0])
    if (!suyo.length) continue
    let mejor = null
    // En HGSS, una de las tres variantes de Silver en Trigal (la de Feraligatr) va dos niveles por debajo de las otras
    // dos: con ±1 se cogería la de Meganium
    const margen = familia === 'hgss' && grupoDe(valor) === 'rival' ? 2 : 1
    entrenadoresOriginales.forEach((e, i) => {
      if (!e?.equipo?.length) return
      const libres = e.equipo.map((m) => [norm(m.especie), m.nivel])
      let iguales = 0
      let exactos = 0
      for (const [a, n] of suyo) {
        const k = libres.findIndex(([b, m]) => b === a && Math.abs(m - n) <= margen)
        if (k >= 0) {
          iguales++
          if (libres[k][1] === n) exactos++
          libres.splice(k, 1)
        }
      }
      const mismoNombre = nombresRom[i] && norm(nombresRom[i]) && norm(jefe.name || '').startsWith(norm(nombresRom[i])) ? 0.01 : 0
      const grupo = grupoDe(valor)
      const clase = deSuClase(grupo, e.clase) ? 0.03 : 0
      const genero = grupo === 'rival' && generoJugador && e.mujer !== undefined && e.mujer === (generoJugador === 'chico') ? 0.02 : 0
      const nota = iguales / Math.max(suyo.length, e.equipo.length) + exactos * 0.002 + clase + genero + mismoNombre - (usados.has(i) ? 0.05 : 0)
      if (!mejor || nota > mejor.nota) mejor = { i, nota }
    })
    if (mejor && mejor.nota >= 0.6) {
      // un jefe de dos entrenadores: [i, j]
      out[valor] = out[valor] === undefined ? mejor.i : [].concat(out[valor], mejor.i)
      usados.add(mejor.i)
    }
  }
  return out
}
