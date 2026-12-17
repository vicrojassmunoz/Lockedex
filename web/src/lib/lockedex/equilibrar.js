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
import { divisionRun } from './random/registro.js'
import { jefeParaCalculo } from './jefes.js'
import { cargarObjetosJuego } from './objetosJuego.js'
import { efectoNaturaleza } from './naturalezas.js'
import { movimientoConTipo } from './poderOculto.js'

const TODOS = ['normal', 'fire', 'water', 'grass', 'electric', 'ice', 'fighting', 'poison', 'ground', 'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy']
export const tiposDeGen = (gen = 3) => TODOS.filter((t) => !(gen < 2 && ['dark', 'steel'].includes(t)) && !(gen < 6 && t === 'fairy'))

// Hasta la 3.ª gen la categoría (físico/especial) va por el tipo del movimiento
const ESPECIALES_GEN3 = ['fire', 'water', 'grass', 'electric', 'ice', 'psychic', 'dragon', 'dark']
// (porMovimiento: la ROM de la run separa físico y especial por movimiento, random/fisicoEspecial.js)
const categoria = (m, gen, porMovimiento = false) => (gen <= 3 && !porMovimiento ? (ESPECIALES_GEN3.includes(m.tipo) ? 'special' : 'physical') : m.clase)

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

// Con memoria: el constructor en vivo prueba cientos de equipos en cada clic
const memoEf = new Map()
const ef = (atq, def) => {
  const k = `${atq}|${def.join('/')}`
  let v = memoEf.get(k)
  if (v === undefined) {
    try {
      v = moveResistance(atq, def)
    } catch {
      v = 1
    }
    memoEf.set(k, v)
  }
  return v
}
// Lo que recibe un miembro del equipo: con su habilidad (Levitación, Absorbe Agua, Sebo…)
const recibe = (x, m, gen) => {
  const memo = (m._recibe ||= {})
  const k = `${x}${gen}`
  if (!(k in memo)) memo[k] = efectividad(x, m.types, m.habilidades, gen)
  return memo[k]
}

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
      .map((id) => movimientoConTipo(movPorId[id], s?.ivs, gen))
      .filter((m) => m && m.clase !== 'status' && (m.potencia || 0) > 0)
      .map((m) => ({ tipo: m.tipo, potencia: m.potencia, clase: categoria(m, gen, divisionRun(partida.id)), clave: m.clave, es: m.es, en: m.en }))
    // ataques que aprenderá por nivel más adelante (para los consejos: «aprende Terremoto al Nv. 45»)
    const aprendeLuego = (porNivel[clavePokemon(p.alias || e.pokemon, porNivel)] || [])
      .filter(([nv]) => nv > nivelCalc && nv <= nivelCalc + 15)
      .map(([nv, k]) => ({ nivel: nv, m: movs[k] }))
      .filter(({ m }) => m && m.clase !== 'status' && (m.potencia || 0) >= 60 && !ataques.some((a) => a.clave === m.clave))
      .map(({ nivel: nv, m }) => ({ nivel: nv, tipo: m.tipo, potencia: m.potencia, clase: categoria(m, gen, divisionRun(partida.id)), es: m.es, en: m.en }))
      .slice(0, 8)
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
      aprendeLuego,
      estimado,
      naturaleza: s?.naturaleza,
      habilidad: s?.habilidad,
      ivs: s?.ivs,
      evs: s?.evs,
      objeto: objs?.deSav(s)?.en,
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
    return { jefe: m.jefe, stats: m.stats || null, pega: m.pega || null, duelos: t }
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
export const permitido = (equipo, c, ctx) => {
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
    // solo si la elección no era obvia: el de fuera se le acerca (un Pidgeot frente a un Noctowl, no un Rattata)
    const parecido = (ctx.candidatos || [])
      .filter((o) => !equipo.includes(o) && mismosTipos(o, m) && Number.isFinite(o.fuerza) && o.fuerza < m.fuerza && o.fuerza >= m.fuerza * 0.75)
      .sort((x, y) => y.fuerza - x.fuerza)[0]
    if (parecido) chips.push({ clave: 'mejorQue', nombres: [parecido.nombre] })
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

// --- Constructor en vivo: análisis completo y consejos -------------------------------------------
// Para el equipo que se está montando (cambia con cada clic): tipos, estadísticas, amenazas y consejos.
const NOMBRE_STAT = ['hp', 'atk', 'def', 'spa', 'spd', 'spe']
const golpe = (m, a) => (a.potencia || 0) * (m.types.includes(a.tipo) ? 1.5 : 1)
const mejorGolpe = (m, clase = null) => {
  let mejor = null
  for (const a of m.ataques) if ((!clase || a.clase === clase) && (!mejor || golpe(m, a) > golpe(m, mejor))) mejor = a
  return mejor
}
const media = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0)

export const analisisEquipo = (equipo, ctx) => {
  const gen = ctx.gen
  // Tipos: lo que pega (el mejor golpe del equipo contra ese tipo) y lo que recibe cada uno
  const tipos = tiposDeGen(gen).map((x) => {
    let pega = 0
    let quien = null
    let mov = null
    for (const m of equipo)
      for (const a of m.ataques) {
        const v = ef(a.tipo, [x])
        if (v > pega || (v === pega && mov && golpe(m, a) > golpe(quien, mov))) (pega = v), (quien = m), (mov = a)
      }
    const debiles = []
    const resisten = []
    const inmunes = []
    for (const m of equipo) {
      const v = recibe(x, m, gen)
      if (v === 0) inmunes.push(m)
      else if (v >= 2) debiles.push(m)
      else if (v <= 0.5) resisten.push(m)
    }
    return { tipo: x, pega, quien, mov, debiles, resisten, inmunes }
  })
  // Estadísticas: media de las base del equipo, la mediana de la Caja y quién destaca en cada una
  const todos = ctx.candidatos || equipo
  const stats = NOMBRE_STAT.map((k) => {
    const mejor = [...equipo].sort((x, y) => (y.stats?.[k] || 0) - (x.stats?.[k] || 0))[0]
    const caja = todos.map((c) => c.base?.[k] || 0).sort((x, y) => x - y)
    return { k, media: Math.round(media(equipo.map((m) => m.base?.[k] || 0))), caja: caja[Math.floor(caja.length / 2)] || 0, mejor, valor: mejor?.stats?.[k] || 0 }
  })
  const fisicos = equipo.filter((m) => m.ataques.length && rol(m) === 'physical')
  const especiales = equipo.filter((m) => m.ataques.length && rol(m) === 'special')
  // Amenazas por tipo: varios débiles y nadie que lo aguante, o media plantilla débil
  const amenazas = tipos
    .filter((x) => (x.debiles.length >= 2 && !x.resisten.length && !x.inmunes.length) || x.debiles.length >= 3)
    .sort((a, b) => b.debiles.length - a.debiles.length || a.resisten.length + a.inmunes.length - (b.resisten.length + b.inmunes.length))
  // Contra el próximo jefe: a cuántos de tu equipo gana cada uno de los suyos y tu mejor respuesta
  const rivales = (ctx.duelos || []).map(({ jefe, duelos: d, stats: st, pega }) => {
    const valor = (m) => d[m.lugar]?.valor ?? 0
    const pierden = equipo.filter((m) => valor(m) <= 0)
    const respuesta = [...equipo].sort((x, y) => valor(y) - valor(x))[0]
    // su lado flojo: la defensa claramente más baja de las dos
    const floja = st ? (st.def <= st.spd * 0.8 ? 'def' : st.spd <= st.def * 0.8 ? 'spd' : null) : null
    // lo que más daño te hace: a quién y cuánto (su mejor golpe contra cada uno de tu equipo)
    const peor = [...equipo].sort((x, y) => (d[y.lugar]?.recibe || 0) - (d[x.lugar]?.recibe || 0))[0]
    return {
      jefe,
      stats: st,
      pega,
      floja,
      pierden,
      respuesta: respuesta && valor(respuesta) >= 2 ? respuesta : null,
      duelo: respuesta ? d[respuesta.lugar] : null,
      peor: peor && d[peor.lugar]?.recibe ? { m: peor, recibe: d[peor.lugar].recibe, mov: d[peor.lugar].peligro } : null,
      ko: equipo.filter((m) => (d[m.lugar]?.recibe || 0) >= 1)
    }
  })
  // El equipo del jefe en conjunto: cuántos pegan físico o especial y cuántos tienen floja la Defensa o la
  // Def. Esp.; y lo que tu equipo tiene en lo que importa (defensa contra lo suyo, ataque contra su lado flojo)
  let jefe = null
  if (rivales.length && rivales.some((r) => r.stats)) {
    const n = rivales.length
    const pegaFis = rivales.filter((r) => r.pega === 'physical').length
    const pegaEsp = rivales.filter((r) => r.pega === 'special').length
    const flojaDef = rivales.filter((r) => r.floja === 'def').length
    const flojaSpd = rivales.filter((r) => r.floja === 'spd').length
    const tuyo = (k) => Math.round(media(equipo.map((m) => m.stats?.[k] || 0)))
    jefe = {
      n,
      pegaFis,
      pegaEsp,
      flojaDef,
      flojaSpd,
      // la que tiene que aguantar tu equipo: si casi todos pegan especial, la Def. Esp.
      defensa: pegaEsp >= Math.ceil(n * 0.6) ? 'spd' : pegaFis >= Math.ceil(n * 0.6) ? 'def' : null,
      // la que más le conviene usar a tu equipo: contra su lado flojo
      ataque: flojaDef >= Math.ceil(n * 0.6) ? 'atk' : flojaSpd >= Math.ceil(n * 0.6) ? 'spa' : null,
      suAtaque: Math.round(media(rivales.filter((r) => r.stats).map((r) => (r.pega === 'special' ? r.stats.spa : r.pega === 'physical' ? r.stats.atk : Math.max(r.stats.atk, r.stats.spa))))),
      tuyo: { def: tuyo('def'), spd: tuyo('spd'), atk: tuyo('atk'), spa: tuyo('spa') }
    }
  }
  return { tipos, stats, fisicos, especiales, amenazas, rivales, jefe }
}

// El mejor cambio de uno (sacar a alguien del equipo y meter a uno de fuera) que cumpla una condición
export const mejorCambio = (equipo, ctx, cumple = () => true, { fijos = new Set(), quien = null } = {}) => {
  const base = puntuar(equipo, ctx)
  let mejor = null
  const fuera = (ctx.candidatos || []).filter((c) => !equipo.includes(c) && cumple(c))
  const huecos = equipo.length < 6 ? [-1] : []
  for (let i = 0; i < equipo.length; i++) if (!fijos.has(equipo[i].lugar) && (!quien || equipo[i] === quien)) huecos.push(i)
  for (const c of fuera)
    for (const i of huecos) {
      const resto = i < 0 ? equipo : equipo.filter((_, j) => j !== i)
      if (!permitido(resto, c, ctx)) continue
      const prueba = i < 0 ? [...equipo, c] : [...equipo.slice(0, i), c, ...equipo.slice(i + 1)]
      const d = puntuar(prueba, ctx) - base
      if (!mejor || d > mejor.delta) mejor = { entra: c, sale: i < 0 ? null : equipo[i], delta: d }
    }
  return mejor
}

// Lo que gana o pierde el equipo si ese candidato entra en el hueco i (o se añade si i es -1)
export const deltaCambio = (equipo, i, c, ctx) => {
  const prueba = i < 0 || i >= equipo.length ? [...equipo, c] : [...equipo.slice(0, i), c, ...equipo.slice(i + 1)]
  return puntuar(prueba, ctx) - puntuar(equipo, ctx)
}

// Consejos para el equipo que se está montando. Cada uno: { clave, tono ('mal' | 'ojo' | 'bien'), …datos,
// cambio?: { sale, entra } } (el cambio que lo arregla, para probarlo con un clic)
export const consejosEquipo = (equipo, ctx, { fijos = new Set() } = {}) => {
  const out = []
  if (!equipo.length) return out
  const a = analisisEquipo(equipo, ctx)
  const gen = ctx.gen
  const conCambio = (c, cumple, quien = null) => {
    // solo si el cambio no empeora el equipo (sacar a tu mejor respuesta para meter a un Pineco, no)
    const x = mejorCambio(equipo, ctx, cumple, { fijos, quien })
    if (x && x.delta > -0.25) c.cambio = x
    out.push(c)
  }
  // 1. El mejor cambio posible, si mejora de verdad
  const top = mejorCambio(equipo, ctx, () => true, { fijos })
  if (top && top.delta >= 0.8) out.push({ clave: 'mejorCambio', tono: 'bien', cambio: top })
  // 2. Amenazas por tipo
  for (const x of a.amenazas.slice(0, 3))
    conCambio({ clave: 'debilidad', tono: x.debiles.length >= 3 ? 'mal' : 'ojo', tipo: x.tipo, debiles: x.debiles }, (c) => recibe(x.tipo, c, gen) <= 0.5)
  // 3. Tipos a los que nadie pega ni neutro
  for (const x of a.tipos.filter((x) => equipo.length >= 3 && x.pega < 1).slice(0, 2))
    conCambio({ clave: 'sinRespuesta', tono: 'ojo', tipo: x.tipo }, (c) => c.ataques.some((at) => ef(at.tipo, [x.tipo]) >= 2))
  // 4. Ataques que no van con sus estadísticas
  // (solo con los movimientos del .sav: sin él son una suposición; y si su mejor estadística de ataque es buena)
  for (const m of equipo) {
    if (!m.stats || !m.ataques.length || m.estimado || Math.max(m.base?.atk || 0, m.base?.spa || 0) < 70) continue
    const clase = m.stats.atk >= m.stats.spa * 1.2 ? 'physical' : m.stats.spa >= m.stats.atk * 1.2 ? 'special' : null
    if (!clase) continue
    const suyo = mejorGolpe(m, clase)
    const otro = mejorGolpe(m, clase === 'physical' ? 'special' : 'physical')
    const luego = (m.aprendeLuego || []).find((x) => x.clase === clase)
    if (!suyo) out.push({ clave: 'sinGolpe', tono: 'mal', m, clase, otro, luego })
    else if (golpe(m, suyo) < 75 && otro && golpe(m, otro) > golpe(m, suyo)) out.push({ clave: 'golpeFlojo', tono: 'ojo', m, clase, mov: suyo, otro, luego })
  }
  // 5. Sin ataques de su tipo
  for (const m of equipo)
    if (!m.estimado && m.ataques.length && !m.ataques.some((at) => m.types.includes(at.tipo)))
      out.push({ clave: 'sinStab', tono: 'ojo', m, luego: (m.aprendeLuego || []).find((x) => m.types.includes(x.tipo)) })
  // 6. Reparto físico / especial
  if (equipo.length >= 4 && !a.especiales.length) conCambio({ clave: 'sinEspeciales', tono: 'ojo' }, (c) => c.ataques.length && rol(c) === 'special')
  if (equipo.length >= 4 && !a.fisicos.length) conCambio({ clave: 'sinFisicos', tono: 'ojo' }, (c) => c.ataques.length && rol(c) === 'physical')
  // 7. Velocidad
  if (equipo.length >= 4 && !equipo.some((m) => (m.base?.spe || 0) >= 85)) conCambio({ clave: 'lento', tono: 'ojo' }, (c) => (c.base?.spe || 0) >= 85)
  // 8. Muy por debajo de nivel
  const niveles = equipo.map((m) => m.nivel).filter(Boolean)
  const nivelMedio = media(niveles)
  for (const m of equipo) if (m.nivel && niveles.length >= 3 && m.nivel <= nivelMedio - 8) out.push({ clave: 'nivelBajo', tono: 'ojo', m, nivelMedio: Math.round(nivelMedio) })
  // 9. Sin ataques todavía
  for (const m of equipo) if (!m.ataques.length && !m.estimado) out.push({ clave: 'sinAtaques', tono: 'mal', m })
  // 10. Contra el jefe: los suyos que ganan a medio equipo
  for (const [i, r] of a.rivales.entries())
    if (r.pierden.length >= Math.ceil(equipo.length / 2) && out.filter((c) => c.clave === 'rival').length < 2)
      conCambio({ clave: 'rival', tono: 'mal', rival: r.jefe, indice: i, pierden: r.pierden }, (c) => (ctx.duelos[i]?.duelos[c.lugar]?.valor || 0) >= 2)
  // 11. Contra el jefe, por estadísticas: con qué pega su equipo y por dónde flojea
  if (a.jefe?.defensa) {
    const k = a.jefe.defensa
    const caja = mediana((ctx.candidatos || []).map((c) => c.stats?.[k] || 0))
    const bajo = a.jefe.tuyo[k] < caja * 0.95
    conCambio(
      { clave: 'jefeDefensa', tono: bajo ? 'ojo' : 'bien', defensa: k, n: k === 'spd' ? a.jefe.pegaEsp : a.jefe.pegaFis, total: a.jefe.n, media: a.jefe.tuyo[k], caja: Math.round(caja), bajo },
      (c) => bajo && (c.stats?.[k] || 0) >= caja * 1.15
    )
  }
  if (a.jefe?.ataque) {
    const k = a.jefe.ataque
    const clase = k === 'atk' ? 'physical' : 'special'
    const tuyos = equipo.filter((m) => m.ataques.length && rol(m) === clase)
    conCambio(
      { clave: 'jefeFloja', tono: tuyos.length >= 2 ? 'bien' : 'ojo', ataque: k, n: k === 'atk' ? a.jefe.flojaDef : a.jefe.flojaSpd, total: a.jefe.n, tuyos },
      (c) => tuyos.length < 2 && c.ataques.length && rol(c) === clase && (c.stats?.[k] || 0) >= mediana((ctx.candidatos || []).map((x) => x.stats?.[k] || 0))
    )
  }
  // los que llevan arreglo primero, luego por gravedad
  const peso = { mal: 0, ojo: 1, bien: 2 }
  return out.sort((x, y) => (x.clave === 'mejorCambio' ? -1 : y.clave === 'mejorCambio' ? 1 : peso[x.tono] - peso[y.tono]))
}
