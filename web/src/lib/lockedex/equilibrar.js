// Equipo equilibrado: de la Caja y el equipo (los vivos), los 6 que mejor se complementan.
//
// «General»: cobertura ofensiva con sus movimientos (los del .sav o los que aprenden por nivel), pocas
// debilidades compartidas, pocos tipos repetidos, mezcla de físicos y especiales, alguien rápido y
// Pokémon fuertes: sus estadísticas de verdad al nivel del combate (base, nivel, IVs, EVs y naturaleza),
// así que entre dos parecidos (Pidgeot o Noctowl, los dos Normal/Volador) gana el mejor.
// «Próximo jefe»: lo mismo con menos peso, más quién gana a cada Pokémon del jefe con la calculadora de
// daño (la misma del riesgo).
//
// Con 30–100 candidatos no se pueden probar todas las combinaciones de 6: se elige por pasos (el que más
// suma cada vez) y luego se prueban cambios de uno en uno hasta que ninguno mejora.
import { moveResistance } from '$utils/advice/advisor-types'
import { fetchData } from '$utils/fetchers'
import { movimientos, habilidades as cargarHabs, aprendizaje, clavePokemon, norm } from './datos.js'
import { efectividad, habilidadQueCuenta, cargarHabilidadesEspecie, habilidadesPara } from './tiposHabilidad.js'
import { leerSavGuardado, emparejar } from './equipo.js'
import { leerReglas, capDelCombate, ajustarEquipoJefe } from './reglas.js'
import { leerParejas, parejaDe } from './parejas.js'
import { cargarLiga } from './partida.js'
import { calcularRiesgo, probablesANivel } from './riesgo.js'
import { datosRun } from './random/datosRun.js'
import { jefeParaCalculo } from './jefes.js'
import { cargarObjetosJuego } from './objetosJuego.js'
import { efectoNaturaleza } from './naturalezas.js'

const TODOS = ['normal', 'fire', 'water', 'grass', 'electric', 'ice', 'fighting', 'poison', 'ground', 'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy']
export const tiposDeGen = (gen = 3) => TODOS.filter((t) => !(gen < 2 && ['dark', 'steel'].includes(t)) && !(gen < 6 && t === 'fairy'))

// Hasta la 3.ª gen la categoría (físico/especial) va por el tipo del movimiento
const ESPECIALES_GEN3 = ['fire', 'water', 'grass', 'electric', 'ice', 'psychic', 'dragon', 'dark']
const categoria = (m, gen) => (gen <= 3 ? (ESPECIALES_GEN3.includes(m.tipo) ? 'special' : 'physical') : m.clase)

// Físico o especial: la categoría de su mejor ataque (potencia, STAB y la estadística que usa)
const rol = (m) => {
  let mejor = null
  let v = -1
  for (const a of m.ataques) {
    const x = a.potencia * (m.types.includes(a.tipo) ? 1.5 : 1) * (a.clase === 'special' ? m.base.spa : m.base.atk)
    if (x > v) {
      v = x
      mejor = a
    }
  }
  return mejor ? mejor.clase : m.base.atk >= m.base.spa ? 'physical' : 'special'
}

const ef = (atq, def) => {
  try {
    return moveResistance(atq, def)
  } catch {
    return 1
  }
}
// Lo que recibe un miembro del equipo: con su habilidad (Levitación, Absorbe Agua, Sebo…)
const recibe = (x, m, gen) => efectividad(x, m.types, m.habilidades, gen)

/**
 * Candidatos de la run: los vivos (equipo y caja) con tipos, estadísticas base, nivel y movimientos.
 * Devuelve { candidatos, cap, jefe, reglas, notas, gen } (jefe = el próximo, con su equipo, si se sabe).
 */
export const prepararCandidatos = async (partida, resumen) => {
  const info = partida.info || {}
  const gen = info.gen || 3
  const reglas = leerReglas(partida.id)
  // ROM aleatoria de Lockedex: tipos, habilidades y movimientos por nivel de cada especie en la ROM
  const random = datosRun(partida.id)
  const [pk, movs, tabla, habs, tablaHabs] = await Promise.all([fetchData(), movimientos(), random ? random.aprendizaje(info.grupo) : aprendizaje(info.grupo), cargarHabs(), cargarHabilidadesEspecie()])
  // habilidad del .sav (su clave, «speed-boost», o su número) → clave de la tabla de habilidades
  const habPorId = {}
  for (const [k, h] of Object.entries(habs || {})) habPorId[h.id] = k
  const habDelSav = (h) => (h === undefined || h === null || h === '' ? null : habPorId[h] || (habs?.[norm(h)] ? norm(h) : null))
  const porNivel = tabla?.nivel || {}
  const movPorId = {}
  for (const [k, m] of Object.entries(movs || {})) movPorId[m.id] = { ...m, clave: k }
  const busca = (a) => pk?.aliasMap?.[norm(a)] || pk?.nameMap?.[norm(a)]
  const sav = leerSavGuardado(partida.id)
  const objs = sav ? await cargarObjetosJuego() : null
  const enSav = sav ? [...(sav.equipo || []), ...(sav.cajas || [])] : []
  const usados = new Set()

  // Próximo jefe y nivel máximo
  const sig = resumen.siguienteJefe
  let cap = null
  let jefe = null
  if (sig) {
    try {
      cap = await capDelCombate(partida, resumen, sig.value)
      const liga = await cargarLiga(partida.juego, partida.datos?.__starter || 'fire')
      const d = liga?.[sig.value]
      // el de la liga o, en Randomlocke, el apuntado o el del registro de la ROM (jefes.js)
      const deLiga = d?.pokemon?.length ? { ...d, pokemon: ajustarEquipoJefe(d.pokemon, reglas) } : null
      const j = await jefeParaCalculo({ partidaId: partida.id, valor: sig.value, nombre: d?.name || sig.name, liga: deLiga, gen, reglas })
      if (j?.pokemon?.length) jefe = { ...j, valor: sig.value }
    } catch (e) {
      console.error('[equilibrar] jefe', e)
    }
  }

  const enEquipo = new Set(resumen.equipo.map((e) => e.lugar))
  const notas = []
  let candidatos = resumen.vivos.map((e) => {
    const p = busca(e.pokemon) || {}
    const s = enSav.length ? emparejar(e, enSav, usados) : null
    if (s) usados.add(s)
    const nivel = s?.nivel || null
    const nivelCalc = nivel || cap || 50
    let ids = s?.movimientos?.length ? s.movimientos : null
    const estimado = !ids
    if (!ids) ids = probablesANivel(porNivel[clavePokemon(p.alias || e.pokemon, porNivel)], nivelCalc).map((k) => movs[k]?.id).filter(Boolean)
    const ataques = ids
      .map((id) => movPorId[id])
      .filter((m) => m && m.clase !== 'status' && (m.potencia || 0) > 0)
      .map((m) => ({ tipo: m.tipo, potencia: m.potencia, clase: categoria(m, gen), clave: m.clave, es: m.es, en: m.en }))
    return {
      lugar: e.lugar,
      nombre: e.nickname || p.name || e.pokemon,
      alias: p.alias || e.pokemon,
      especie: s?.especie || e.pokemon,
      imgId: p.imgId,
      types: ((random?.cambiaTipos && random.tipos(p.alias || e.pokemon)) || p.types || []).map((t) => t.toLowerCase()),
      // la habilidad del .sav si se sabe; si no, las que puede tener su especie en este juego (o en la ROM)
      habilidades:
        habDelSav(s?.habilidad) ? [habDelSav(s.habilidad)]
        : random?.cambiaHabilidades && random.habilidades(p.alias || e.pokemon)?.length ? random.habilidades(p.alias || e.pokemon).map(norm)
        : habilidadesPara(tablaHabs, p.alias || e.pokemon, gen, null),
      base: p.baseStats || { hp: 50, atk: 50, def: 50, spa: 50, spd: 50, spe: 50 },
      total: p.total || 300,
      nivel,
      nivelCalc,
      movimientos: ids,
      ataques,
      estimado,
      naturaleza: s?.naturaleza,
      habilidad: s?.habilidad,
      ivs: s?.ivs,
      evs: s?.evs,
      objeto: objs?.deGen3(s?.objeto)?.en,
      enEquipo: enEquipo.has(e.lugar),
      estado: +e.status
    }
  })
  for (const c of candidatos) c.stats = estadisticasReales(c)
  ponerFuerza(candidatos)

  // Reglas: monotipo y nivel máximo dejan fuera a quien no puede combatir
  if (reglas.monotipo) {
    const antes = candidatos.length
    candidatos = candidatos.filter((c) => c.types.includes(reglas.monotipo))
    if (candidatos.length < antes) notas.push({ clave: 'monotipo', tipo: reglas.monotipo, fuera: antes - candidatos.length })
  }
  if (reglas.nivelMax && cap) {
    const pasados = candidatos.filter((c) => c.nivel && c.nivel > cap)
    if (pasados.length) {
      candidatos = candidatos.filter((c) => !pasados.includes(c))
      notas.push({ clave: 'nivel', cap, nombres: pasados.map((c) => c.nombre) })
    }
  }
  const parejas = reglas.wedlocke ? leerParejas(partida.id) : []
  if (reglas.wedlocke) notas.push({ clave: 'wedlocke' })
  return { candidatos, cap, jefe, reglas, notas, gen, parejas, conSav: !!sav, random }
}

// --- Fuerza: estadísticas de verdad ----------------------------------------------------------------
// Al nivel del combate, con los IVs, EVs y naturaleza del .sav (si no se saben: IVs medios, sin EVs y neutra)
const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe']
export const estadisticasReales = (c) => {
  const n = c.nivelCalc || c.nivel || 50
  const st = {}
  for (const k of STATS) {
    const b = c.base?.[k] || 50
    const iv = Number.isFinite(c.ivs?.[k]) ? c.ivs[k] : 15
    const ev = Number.isFinite(c.evs?.[k]) ? c.evs[k] : 0
    const x = Math.floor(((2 * b + iv + Math.floor(ev / 4)) * n) / 100)
    st[k] = k === 'hp' ? (b === 1 ? 1 : x + n + 10) : Math.floor((x + 5) * (1 + 0.1 * efectoNaturaleza(c.naturaleza, k)))
  }
  return st
}
// Lo que pega (su mejor ataque: potencia, STAB y la estadística que usa), lo que aguanta y su velocidad,
// cada cosa frente a la mediana de los candidatos (1 = normalito)
const pegada = (c) => {
  let v = 0
  for (const a of c.ataques) v = Math.max(v, (a.potencia || 0) * (c.types.includes(a.tipo) ? 1.5 : 1) * (a.clase === 'special' ? c.stats.spa : c.stats.atk))
  return v || Math.max(c.stats.atk, c.stats.spa) * 40
}
const aguante = (c) => Math.sqrt((c.stats.hp * (c.stats.def + c.stats.spd)) / 2)
const mediana = (xs) => {
  const s = xs.filter((x) => x > 0).sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)] || 1
}
export const ponerFuerza = (candidatos) => {
  if (!candidatos.length) return
  const mP = mediana(candidatos.map(pegada))
  const mA = mediana(candidatos.map(aguante))
  const mV = mediana(candidatos.map((c) => c.stats.spe))
  for (const c of candidatos) c.fuerza = 0.45 * Math.min(2.5, pegada(c) / mP) + 0.35 * Math.min(2.5, aguante(c) / mA) + 0.2 * Math.min(2.5, c.stats.spe / mV)
}

// --- Puntuación «general» -----------------------------------------------------------------------
export const analizarEquipo = (equipo, gen = 3) => {
  const tipos = tiposDeGen(gen)
  // Ofensiva: contra cada tipo, el mejor golpe del equipo (con STAB vale un poco más)
  const cobertura = {}
  for (const x of tipos) {
    let mejor = 0
    for (const m of equipo) for (const a of m.ataques) mejor = Math.max(mejor, ef(a.tipo, [x]) * (m.types.includes(a.tipo) ? 1.15 : 1))
    cobertura[x] = mejor
  }
  // Defensiva: cuántos son débiles y cuántos resisten cada tipo de ataque
  const defensa = {}
  for (const x of tipos) {
    let debiles = 0
    let resisten = 0
    for (const m of equipo) {
      const v = recibe(x, m, gen)
      if (v >= 2) debiles++
      else if (v <= 0.5) resisten++
    }
    defensa[x] = { debiles, resisten }
  }
  const cuenta = {}
  for (const m of equipo) for (const t of m.types) cuenta[t] = (cuenta[t] || 0) + 1
  const fisicos = equipo.filter((m) => rol(m) === 'physical').length
  const especiales = equipo.length - fisicos
  const rapidos = equipo.filter((m) => m.base.spe >= 85).length
  return { cobertura, defensa, cuenta, fisicos, especiales, rapidos, tipos }
}

const puntuarGeneral = (equipo, gen) => {
  if (!equipo.length) return 0
  const a = analizarEquipo(equipo, gen)
  let p = 0
  for (const x of a.tipos) {
    const c = a.cobertura[x]
    p += c >= 2 ? 1 : c >= 1 ? 0.35 : 0
    const { debiles, resisten } = a.defensa[x]
    p += resisten ? 0.45 + (resisten >= 2 ? 0.15 : 0) : 0
    if (debiles >= 2) p -= 0.6 * (debiles - 1)
    if (debiles >= 3) p -= 0.8
  }
  for (const n of Object.values(a.cuenta)) if (n > 1) p -= 0.6 * (n - 1)
  if (equipo.length >= 4 && (!a.fisicos || !a.especiales)) p -= 0.8
  if (Math.abs(a.fisicos - a.especiales) >= 4) p -= 0.5
  if (!a.rapidos) p -= 0.6
  // Fuerza: sus estadísticas de verdad al nivel del combate (ya cuentan el nivel)
  for (const m of equipo) {
    p += Number.isFinite(m.fuerza) ? m.fuerza * 3 : (m.total / 100) * 0.9 + 0.8
    if (!m.ataques.length) p -= 1.5
  }
  return p
}

// --- Puntuación contra el próximo jefe ---------------------------------------------------------
// valor de un duelo: 3 gana con margen, 2 gana, 1 ajustado, 0 pierde; −0,5 si le hacen KO de un golpe
const valorDuelo = (f) => (f.ganas ? (f.margen >= 1 ? 3 : 2) : f.tu <= f.el + 1 && f.tu < 99 ? 1 : 0) - (f.recibe >= 1 ? 0.5 : 0)

export const duelosContraJefe = async (jefe, candidatos, { gen, cap, grupo, random = null }) => {
  const r = await calcularRiesgo({
    jefe,
    equipo: candidatos.map((c) => ({
      nombre: c.nombre,
      alias: c.alias,
      especie: c.especie,
      types: c.types,
      nivel: c.nivelCalc,
      movimientos: c.movimientos,
      naturaleza: c.naturaleza,
      habilidad: c.habilidad,
      ivs: c.ivs,
      evs: c.evs,
      objeto: c.objeto,
      lugar: c.lugar
    })),
    gen,
    cap,
    grupo,
    random
  })
  // tabla[índice del Pokémon del jefe][lugar] = duelo
  return (r?.matriz || []).map((m) => {
    const t = {}
    for (const f of m.filas || []) t[f.y.lugar] = { ...f, valor: valorDuelo(f) }
    return { jefe: m.jefe, duelos: t }
  })
}

const puntuarJefe = (equipo, duelos) => {
  let p = 0
  for (const { duelos: d } of duelos) {
    const vals = equipo.map((m) => d[m.lugar]?.valor ?? 0).sort((a, b) => b - a)
    p += (vals[0] || 0) * 2 + (vals[1] || 0) * 0.4
  }
  // Los que caen de un golpe contra media plantilla del jefe estorban
  for (const m of equipo) {
    const ko = duelos.filter(({ duelos: d }) => (d[m.lugar]?.recibe || 0) >= 1).length
    if (duelos.length && ko >= Math.ceil(duelos.length / 2)) p -= 1
  }
  return p
}

export const puntuar = (equipo, ctx) =>
  ctx.modo === 'jefe' && ctx.duelos?.length ? puntuarJefe(equipo, ctx.duelos) + puntuarGeneral(equipo, ctx.gen) * 0.4 : puntuarGeneral(equipo, ctx.gen)

// --- Búsqueda -------------------------------------------------------------------------------------
// Wedlocke: nunca los dos de una pareja en el equipo
const permitido = (equipo, c, ctx) => {
  if (!ctx.parejas?.length) return true
  const otra = parejaDe(ctx.parejas, c.lugar)
  return !otra || !equipo.some((m) => m.lugar === otra)
}

export const buscarEquipo = (candidatos, ctx, fijos = new Set()) => {
  const tam = Math.min(6, candidatos.length)
  let equipo = candidatos.filter((c) => fijos.has(c.lugar)).slice(0, 6)
  // 1. Por pasos: el que más suma cada vez
  while (equipo.length < tam) {
    let mejor = null
    let pMejor = -Infinity
    for (const c of candidatos) {
      if (equipo.includes(c) || !permitido(equipo, c, ctx)) continue
      const p = puntuar([...equipo, c], ctx)
      if (p > pMejor) {
        pMejor = p
        mejor = c
      }
    }
    if (!mejor) break
    equipo.push(mejor)
  }
  // 2. Cambios de uno en uno hasta que ninguno mejora
  let actual = puntuar(equipo, ctx)
  for (let vuelta = 0; vuelta < 12; vuelta++) {
    let cambio = null
    for (let i = 0; i < equipo.length; i++) {
      if (fijos.has(equipo[i].lugar)) continue
      const resto = equipo.filter((_, j) => j !== i)
      for (const c of candidatos) {
        if (equipo.includes(c) || !permitido(resto, c, ctx)) continue
        const prueba = [...resto.slice(0, i), c, ...resto.slice(i)]
        const p = puntuar(prueba, ctx)
        if (p > actual + 1e-6 && (!cambio || p > cambio.p)) cambio = { p, equipo: prueba }
      }
    }
    if (!cambio) break
    equipo = cambio.equipo
    actual = cambio.p
  }
  return { equipo, puntos: actual }
}

// --- Explicaciones -------------------------------------------------------------------------------
// Chips de cada miembro: lo que aporta que nadie más del equipo aporta
export const motivos = (equipo, ctx) => {
  const a = analizarEquipo(equipo, ctx.gen)
  const masRapido = [...equipo].sort((x, y) => y.base.spe - x.base.spe)[0]
  const masFuerte = [...equipo].sort((x, y) => (y.fuerza ?? y.total / 450) - (x.fuerza ?? x.total / 450))[0]
  // de los que se quedan fuera, el mejor con sus mismos tipos: «Mejor que Noctowl»
  const mismosTipos = (x, y) => [...x.types].sort().join('/') === [...y.types].sort().join('/')
  return equipo.map((m) => {
    const chips = []
    // Cubre: tipos a los que solo él pega supereficaz
    const cubre = a.tipos.filter((x) => {
      const suyo = Math.max(0, ...m.ataques.map((at) => ef(at.tipo, [x])))
      if (suyo < 2) return false
      return !equipo.some((o) => o !== m && o.ataques.some((at) => ef(at.tipo, [x]) >= 2))
    })
    if (cubre.length) chips.push({ clave: 'cubre', tipos: cubre.slice(0, 3) })
    // Resiste: tipos que pegan supereficaz a alguien del equipo y solo él resiste
    const soloEl = a.tipos.filter((x) => a.defensa[x].debiles >= 1 && recibe(x, m, ctx.gen) <= 0.5 && a.defensa[x].resisten === 1)
    // Lo que debe a su habilidad va aparte: «Inmune a Tierra (Levitación)»
    const porHabilidad = soloEl.filter((x) => habilidadQueCuenta(x, m.types, m.habilidades, ctx.gen))
    const resiste = soloEl.filter((x) => !porHabilidad.includes(x))
    if (porHabilidad.length)
      chips.push({ clave: 'habilidad', tipos: porHabilidad.slice(0, 2), habilidad: habilidadQueCuenta(porHabilidad[0], m.types, m.habilidades, ctx.gen), inmune: recibe(porHabilidad[0], m, ctx.gen) === 0 })
    if (resiste.length) chips.push({ clave: 'resiste', tipos: resiste.slice(0, 3) })
    if (m === masRapido) chips.push({ clave: 'rapido' })
    if (m === masFuerte) chips.push({ clave: 'fuerte' })
    const parecidos = (ctx.candidatos || []).filter((o) => !equipo.includes(o) && mismosTipos(o, m) && Number.isFinite(o.fuerza) && o.fuerza < m.fuerza)
    if (parecidos.length) chips.push({ clave: 'mejorQue', nombres: parecidos.sort((x, y) => y.fuerza - x.fuerza).slice(0, 2).map((o) => o.nombre) })
    if (ctx.modo === 'jefe' && ctx.duelos?.length) {
      const gana = ctx.duelos.filter(({ duelos: d }) => (d[m.lugar]?.valor || 0) >= 2 && equipo.every((o) => (d[o.lugar]?.valor || 0) <= d[m.lugar].valor)).map(({ jefe }) => jefe.name)
      if (gana.length) chips.push({ clave: 'gana', nombres: gana.slice(0, 3) })
    }
    if (!m.ataques.length) chips.push({ clave: 'sinAtaques' })
    return chips
  })
}

// Resumen de un equipo para comparar el actual con la propuesta
export const resumenEquipo = (equipo, gen) => {
  const a = analizarEquipo(equipo, gen)
  return {
    cubiertos: a.tipos.filter((x) => a.cobertura[x] >= 2).length,
    total: a.tipos.length,
    sinRespuesta: a.tipos.filter((x) => a.cobertura[x] < 1),
    compartidas: a.tipos.filter((x) => a.defensa[x].debiles >= 2).map((x) => ({ tipo: x, n: a.defensa[x].debiles })),
    fisicos: a.fisicos,
    especiales: a.especiales,
    rapidos: a.rapidos
  }
}
