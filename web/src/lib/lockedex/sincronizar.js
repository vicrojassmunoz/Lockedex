// Qué cambia en la run con los datos de la partida del emulador (.sav). Lo usan la página de Importar
// (lista con casillas) y la sincronización automática al guardar en el emulador (Sincronizacion.svelte).
//   actualizar: evoluciones (la especie del .sav es otra de la misma línea), mote y naturaleza
//   caido:      un Pokémon del equipo con 0 PS en el .sav (en un Nuzlocke, debilitado = caído)
//   nuevo:      capturas del .sav que no están en la run, por su lugar de captura (el inicial, a su zona)
//   eclosion:   Pokémon nacidos de un huevo (nivel al conocerlo 0) que no están en la run: no son capturas
//               de la zona donde nacieron; en Egglocke son lo que salió de algún huevo (se apuntan en la Caja)
import { norm } from './datos.js'
import { emparejar, emparejarRun, emparejarTodos } from './equipo.js'
import { leerReglas } from './reglas.js'
import { leerRandom } from './random/registro.js'
import { mismoLugar, zonaDeLaLista, lugarDeEncuentro, esHuevoRegalo } from './lugares.js'
import { huevosPorNacer } from './ruleta.js'
import { t } from './idioma.js'

const VIVOS = [1, 2, 3, 6]
// El mismo Pokémon del .sav (las listas guardan copias, así que no vale comparar referencias)
const mismo = (a, b) => {
  if (!a || !b) return false
  // con personalidad y entrenador no hay duda, aunque haya dos iguales
  if (a.pv !== undefined && b.pv !== undefined) return a.pv === b.pv && a.otid === b.otid
  return a.mote === b.mote && a.especie === b.especie && a.nivel === b.nivel && a.lugarCaptura === b.lugarCaptura
}

export const calcularCambiosSav = ({ partida, resumen, sav, pkdx }) => {
  if (!partida || !sav || !resumen) return []
  const info = (especie) => pkdx?.aliasMap?.[norm(especie)] || pkdx?.nameMap?.[norm(especie)]
  const linea = (especie) => info(especie)?.evoline || null
  const egglocke = !!leerReglas(partida.id)?.egglocke
  const primerRival = !!leerReglas(partida.id)?.primerRival
  const sinMote = (s) => !s.mote || norm(s.mote) === norm(s.especie) || norm(s.mote) === norm(info(s.especie)?.name)
  const usados = new Set()
  const lista = []
  const todos = [...(sav.equipo || []).map((p) => ({ ...p, enEquipo: true })), ...(sav.cajas || [])]

  const pares = emparejarTodos(resumen.encuentros, todos, linea, usados, { egglocke })
  for (const e of resumen.encuentros) {
    if (!pares.has(e)) continue
    // «dudoso»: reconocido solo por el mote o por la especie; no se aplica sin que lo confirmes
    const { s, fuerte } = pares.get(e)
    const dudoso = !fuerte
    const parche = {}
    if (!e.nickname && !sinMote(s)) parche.nickname = s.mote
    // la naturaleza no cambia en el juego: manda la del .sav (en Egglocke, la del que salió del huevo,
    // no la del que capturaste)
    if (s.naturaleza && e.nature !== s.naturaleza) parche.nature = s.naturaleza
    if (norm(e.pokemon) !== norm(s.especie) && info(s.especie)) parche.pokemon = info(s.especie).alias
    // Egglocke: si en la partida nació de un huevo (nivel al conocerlo 0), en la run también salió de uno
    if (egglocke && +s.nivelCaptura === 0 && !e.cambio && [1, 6].includes(+e.status) && e.lugar !== 'Starter')
      parche.cambio = { de: null, tipo: 'huevo', fecha: Date.now() }
    if (Object.keys(parche).length) lista.push({ tipo: 'actualizar', lugar: e.lugar, antes: e, s, parche, dudoso })
    // Primer combate del rival (regla «primerRival»): si cae el inicial y no hay apuntada ninguna otra captura, no es una baja
    const primerCombate = primerRival && e.lugar === 'Starter' && !resumen.encuentros.some((x) => x !== e && x.pokemon && ([...VIVOS, 5].includes(+x.status)))
    if (s.enEquipo && s.debilitado && VIVOS.includes(+e.status) && !primerCombate)
      lista.push({ tipo: 'caido', lugar: e.lugar, antes: e, s, parche: { status: 5 }, dudoso })
  }

  // El inicial: en muchos juegos su lugar de captura es una ruta o un pueblo (en Esmeralda, la Ruta 101;
  // en RojoFuego, Pueblo Paleta), no la zona «Starter» de la lista. Se reconoce por ser de la línea de
  // uno de los iniciales del juego y haberlo conocido a nivel 5
  // En una ROM aleatoria de Lockedex, solo los iniciales de la ROM (el registro dice cuáles son): un Piplup
  // salvaje de una cueva ya no es «el inicial». Y solo hay uno: si ya está apuntado, otro de su línea conocido a
  // nivel 5 es una captura normal de su zona
  const zonaInicial = (resumen.lugares || []).find((l) => l.name === 'Starter')
  const delRandom = leerRandom(partida.id)?.iniciales || []
  const lineasIniciales = new Set((delRandom.length ? delRandom : zonaInicial?.encounters || []).map((x) => linea(x)).filter(Boolean))
  const esInicial = (s) => !!zonaInicial && lineasIniciales.has(linea(s.especie)) && +s.nivelCaptura === 5
  let inicialVisto = !!(partida.datos || {}).Starter?.pokemon

  // Los caídos (y fallidos) que siguen en la partida, en una caja del PC: no se emparejan como vivos, pero
  // tampoco son capturas nuevas. Se reconocen por el mote, por el lugar de captura con la misma línea o, el
  // inicial, por ser de su línea y conocido a nivel 5
  for (const e of resumen.encuentros) {
    if (![4, 5, 7].includes(+e.status)) continue
    const familia = linea(e.pokemon)
    const deLinea = (c) => norm(c.especie) === norm(e.pokemon) || (!!familia && linea(c.especie) === familia)
    const c = todos.find(
      (x) =>
        !usados.has(x) &&
        ((e.nickname && norm(x.mote) === norm(e.nickname) && deLinea(x)) ||
          (mismoLugar(lugarDeEncuentro(x), e.lugar) && deLinea(x)) ||
          (e.lugar === 'Starter' && +x.nivelCaptura === 5 && deLinea(x)))
    )
    if (c) usados.add(c)
  }

  // El inicial que ya no está en la casilla «Starter» (cambiado por lo que salió de un huevo o llegó por
  // Intercambio Prodigioso): sigue en la partida y no es una captura de la ruta donde te lo dieron. Se aparta
  // sin emparejarlo con la casilla, que ahora es de otro Pokémon
  const casilla = (partida.datos || {}).Starter
  const original = casilla?.cambio?.de ? linea(casilla.cambio.de) : null
  if (casilla?.pokemon && (original || !lineasIniciales.has(linea(casilla.pokemon)))) {
    const s = todos.find((x) => !usados.has(x) && +x.nivelCaptura === 5 && (original ? linea(x.especie) === original : esInicial(x)))
    if (s) usados.add(s)
  }

  // Capturas que no están en la run, por lugar de captura
  const nombresZonas = (resumen.lugares || []).map((l) => l.name).filter(Boolean)
  const libres = new Set()
  // huevos cobrados en la ruleta por medalla que aún no están en la run
  const deRuleta = huevosPorNacer(partida.id, partida.datos || {})
  for (const s of todos) {
    if (usados.has(s) || !s.lugarCaptura) continue
    // nacido de un huevo de la Guardería (los de regalo, como el Riolu de Riley, cuentan donde diga la regla)
    if (+s.nivelCaptura === 0 && s.lugarCaptura && !esHuevoRegalo(s)) {
      // El de la ruleta sí entra en la run (si no, no se podría poner en el equipo): como regalo, en su propia zona.
      // Los cobrados antes de apuntar la especie valen con cualquiera, salvo en Egglocke (se confundiría con los demás)
      const i = info(s.especie) ? deRuleta.findIndex((r) => (r.especie ? linea(r.especie) === linea(s.especie) : !egglocke)) : -1
      if (i >= 0) {
        const [{ medalla }] = deRuleta.splice(i, 1)
        const lugar = `Ruleta ${medalla}`
        lista.push({
          tipo: 'nuevo',
          lugar,
          s,
          zona: { type: 'custom', name: t('Ruleta', 'Wheel'), id: lugar, index: 1 },
          parche: { pokemon: info(s.especie).alias, status: 2, nickname: sinMote(s) ? '' : s.mote, nature: s.naturaleza, location: lugar }
        })
      } else if (info(s.especie)) lista.push({ tipo: 'eclosion', lugar: null, s })
      continue
    }
    // con el nombre de la zona en la lista de la run («Vermillion City», «One Island»…)
    let lugar = zonaDeLaLista(lugarDeEncuentro(s), nombresZonas)
    if (!inicialVisto && esInicial(s)) {
      inicialVisto = true
      lugar = 'Starter'
    }
    if (resumen.encuentros.find((e) => norm(e.lugar) === norm(lugar) || mismoLugar(lugarDeEncuentro(s), e.lugar))) continue
    if ((partida.datos || {})[lugar]?.pokemon) continue
    if (libres.has(lugar)) continue
    libres.add(lugar)
    if (info(s.especie))
      lista.push({
        tipo: 'nuevo',
        lugar,
        s,
        // sin mote si es el nombre de la especie (así salen en el juego los que no tienen mote)
        // los huevos de regalo, como «Regalo» (con la Cláusula de regalos no gastan el encuentro de la zona)
        parche: { pokemon: info(s.especie).alias, status: esHuevoRegalo(s) ? 2 : 1, nickname: sinMote(s) ? '' : s.mote, nature: s.naturaleza, location: lugar }
      })
  }
  return lista
}

// Apunta en cada entrada la personalidad y el entrenador de su Pokémon, para reconocerlo la próxima vez aunque
// cambie de especie o de mote. Solo con los cambios que se aplican y con los reconocimientos seguros: recordar
// uno dudoso dejaría el error fijo
const recordarQuienEs = ({ datos, partida, sav, cambios, linea }) => {
  const poner = (lugar, s) => {
    if (s?.pv === undefined) return
    const actual = datos[lugar] || (partida.datos || {})[lugar]
    // «nacido»: la personalidad apuntada es la de lo que salió del huevo, no la de un capturado anterior
    const nacido = +s.nivelCaptura === 0
    if (!actual || (actual.pv === s.pv && actual.otid === s.otid && !!actual.nacido === nacido)) return
    datos[lugar] = { ...actual, ...datos[lugar], pv: s.pv, otid: s.otid, nacido }
  }
  cambios.forEach((c) => c.lugar && poner(c.lugar, c.s))
  const juntos = { ...(partida.datos || {}), ...datos }
  const entradas = Object.entries(juntos)
    .filter(([k, e]) => !k.startsWith('__') && e?.pokemon)
    .map(([lugar, e]) => ({ ...e, lugar }))
  const todos = [...(sav.equipo || []), ...(sav.cajas || [])]
  const elegidos = new Set(cambios.map((c) => c.lugar))
  const egglocke = !!leerReglas(partida.id)?.egglocke
  for (const [e, { s, fuerte }] of emparejarTodos(entradas, todos, linea, new Set(), { egglocke })) if (fuerte && !elegidos.has(e.lugar)) poner(e.lugar, s)
}

// Junta los cambios elegidos en un parche para la run (varios cambios del mismo lugar se suman) y deja
// el equipo como el del emulador, sin los caídos
export const parcheCambiosSav = ({ partida, resumen, sav, cambios, linea }) => {
  const datos = {}
  for (const c of cambios) {
    const actual = datos[c.lugar] || (partida.datos || {})[c.lugar] || {}
    datos[c.lugar] = { ...actual, ...c.parche }
  }
  const caidos = new Set(cambios.filter((c) => c.tipo === 'caido').map((c) => c.lugar))
  recordarQuienEs({ datos, partida, sav, cambios, linea })
  // las zonas propias de los que llegan (la ruleta) se añaden a las de la run
  const zonas = partida.datos?.__custom || []
  const nuevas = cambios.filter((c) => c.zona && !zonas.some((z) => z.id === c.zona.id)).map((c) => c.zona)
  if (nuevas.length) datos.__custom = [...zonas, ...nuevas]
  // Quién es cada uno del equipo del emulador en la run: el del cambio si lo hay; si no, el mismo
  // emparejado que usa el resto de Lockedex (cada Pokémon del .sav con una sola entrada de la run)
  const asignados = emparejarRun(sav, { ...(partida.datos || {}), ...datos }, linea)
  const lugarDe = (s) => {
    for (const [l, x] of asignados) if (mismo(x, s)) return l
    return null
  }
  const equipoLugares = (sav.equipo || [])
    .map((s) => {
      const c = cambios.find((x) => mismo(x.s, s))
      if (c?.lugar) return c.lugar
      return lugarDe(s) || resumen.encuentros.find((e) => emparejar(e, [s], new Set(), linea))?.lugar
    })
    .filter((l) => l && !caidos.has(l))
  if (equipoLugares.length || caidos.size) datos.__team = [...new Set(equipoLugares)].slice(0, 6)
  return datos
}

// Lo que la sincronización automática guarda cada vez que llega el .sav: los cambios seguros y el equipo
// del emulador. El equipo va siempre (antes solo si había otro cambio, y al guardar sin evoluciones ni
// motes nuevos la barra del equipo no se enteraba), pero solo si es distinto del de la run
export const parcheAutomatico = ({ partida, resumen, sav, cambios, linea }) => {
  const parche = parcheCambiosSav({ partida, resumen, sav, cambios, linea })
  const antes = ((partida.datos || {}).__team || []).filter(Boolean)
  if (parche.__team && parche.__team.length === antes.length && parche.__team.every((l, i) => l === antes[i])) delete parche.__team
  return parche
}
