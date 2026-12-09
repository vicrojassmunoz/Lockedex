// Estadísticas de todas las runs para el Perfil y para los logros.
// Antes vivían dentro de perfil/+page.svelte; se sacaron aquí para que el aviso de logros nuevos
// (AvisoLogros.svelte, en el layout) pueda calcular lo mismo desde cualquier pantalla.
import { leerPartidas, leerPartida, cargarRutas, resumirPartida } from './partida.js'
import { traducirNombre } from './idioma.js'
import { leerReglas } from './reglas.js'
import { leerEstado, leerHistorial } from './derrotas.js'
import { evaluarLogros } from './logros.js'

const CAPTURADO = [1, 2, 3, 5, 6] // estados que cuentan como captura (incluye los que luego murieron)

const reglasDe = (id) => {
  try {
    return leerReglas(id) || {}
  } catch {
    return {}
  }
}

export const calcularPerfil = async (es = true) => {
  const lista = leerPartidas()
  // Cada run por separado: si una falla, se salta y el resto se muestra
  const resultados = await Promise.all(
    lista.map(async (p) => {
      try {
        const completa = leerPartida(p.id)
        if (!completa) return null
        const rutas = await cargarRutas(completa?.info?.lid)
        return { ...completa, resumen: resumirPartida(completa, Array.isArray(rutas) ? rutas : []) }
      } catch (e) {
        console.error('[perfil] run ignorada', p.id, e)
        return null
      }
    })
  )
  const runs = resultados.filter(Boolean)
  runs.sort((a, b) => b.actualizada - a.actualizada)

  const muertes = runs.flatMap((r) => r.resumen.muertos.map((m) => ({ ...m, run: r })))
  const asesinos = {}
  for (const m of muertes) {
    const d = m.death || {}
    let quien = null
    // { type, trainer: { name } } (o { tab, result } en las muertes apuntadas con versiones antiguas)
    const tipo = d.type || d.tab
    // Con nombre y apellidos cuando se apuntó: «Misty», «Cazabichos Rick», «Rattata salvaje»
    const nombreDe = (o) => (typeof o === 'string' ? o : o?.name || null)
    if (tipo === 'boss') quien = d.trainer?.name || d.result?.name || d.result?.boss || (typeof d.result === 'string' ? d.result : null)
    else if (tipo === 'trainer') quien = nombreDe(d.trainer) || (es ? 'Entrenadores de ruta' : 'Route trainers')
    else if (tipo === 'encounter') quien = nombreDe(d.opponent) ? (es ? `${traducirNombre(nombreDe(d.opponent))} salvaje` : `Wild ${nombreDe(d.opponent)}`) : es ? 'Pokémon salvajes' : 'Wild Pokémon'
    if (quien) asesinos[quien] = (asesinos[quien] || 0) + 1
  }
  // Derrotas contra jefes (las de la run actual y las de intentos anteriores) también cuentan como verdugo
  const derrotasDe = (r) => [...leerEstado(r.id).derrotas, ...leerHistorial(r.id).map((h) => h.fin).filter(Boolean)]
  for (const r of runs) for (const d of derrotasDe(r)) if (d?.jefe?.nombre) asesinos[d.jefe.nombre] = (asesinos[d.jefe.nombre] || 0) + 1
  const perdidas = runs.reduce((a, r) => a + leerHistorial(r.id).filter((h) => h.fin).length + (leerEstado(r.id).fin ? 1 : 0), 0)
  const levantado = runs.some((r) => leerHistorial(r.id).some((h) => h.fin))
  const topAsesino = Object.entries(asesinos).sort((a, b) => b[1] - a[1])[0]
  const capturas = runs.reduce((a, r) => a + r.resumen.encuentros.filter((e) => CAPTURADO.includes(+e.status)).length, 0)
  const muertos = muertes.length
  const completadas = runs.filter((r) => r.resumen.campeon).length
  const medallas = runs.reduce((a, r) => a + r.resumen.medallas, 0)
  const intentos = runs.reduce((a, r) => a + (r.intentos || 1), 0)
  const sinMuertes = runs.some((r) => r.resumen.campeon && !r.resumen.muertos.length)
  const juegos = new Set(runs.map((r) => r.info?.titulo)).size
  const variocolor = runs.some((r) => r.resumen.encuentros.some((e) => +e.status === 6))
  const todasMedallas = runs.some((r) => r.resumen.totalMedallas && r.resumen.medallas >= r.resumen.totalMedallas)
  const equipoCompleto = runs.some((r) => (r.resumen.equipo || []).length >= 6)
  const jefesVencidos = runs.reduce((a, r) => a + (r.resumen.jefes || []).filter((j) => j.derrotado).length, 0)
  const randomlocke = runs.some((r) => !!reglasDe(r.id).randomlocke)
  // Campeón en el primer intento y campeón con la regla Monotipo (logros ocultos)
  const campeonPrimerIntento = runs.some((r) => r.resumen.campeon && (r.intentos || 1) === 1)
  const monotipoCampeon = runs.some((r) => r.resumen.campeon && !!reglasDe(r.id).monotipo)

  // Estadísticas por juego: todas las runs de un mismo juego juntas
  const porJuego = {}
  for (const r of runs) {
    const k = r.juego || r.info?.titulo
    const g = (porJuego[k] ||= { juego: r.juego, titulo: r.info?.titulo || r.juego, runs: 0, intentos: 0, capturas: 0, muertos: 0, ligas: 0, medallas: 0, total: r.resumen.totalMedallas || 0 })
    g.runs++
    g.intentos += r.intentos || 1
    g.capturas += r.resumen.encuentros.filter((e) => CAPTURADO.includes(+e.status)).length
    g.muertos += r.resumen.muertos.length
    g.ligas += r.resumen.campeon ? 1 : 0
    g.medallas = Math.max(g.medallas, r.resumen.medallas)
    g.derrotas = (g.derrotas || 0) + leerEstado(r.id).derrotas.length + leerHistorial(r.id).reduce((n, h) => n + (h.derrotas || 0), 0)
  }
  const estJuegos = Object.values(porJuego).sort((a, b) => b.runs - a.runs || b.capturas - a.capturas)

  const logros = evaluarLogros(
    { runs: runs.length, completadas, capturas, muertos, medallas, intentos, juegos, sinMuertes, variocolor, todasMedallas, equipoCompleto, jefesVencidos, randomlocke, levantado, campeonPrimerIntento, monotipoCampeon },
    es
  )

  // Una entrada por run con lo que necesita el desbloqueo de personajes (personajes.js)
  const partidas = runs.map((r) => ({ juego: r.juego, campeon: !!r.resumen.campeon, monotipo: reglasDe(r.id).monotipo || '', bajas: r.resumen.muertos.length, equipo: (r.resumen.equipo || []).map((e) => String(e.pokemon || '').toLowerCase()) }))

  const est = { runs: runs.length, completadas, capturas, muertos, supervivencia: capturas ? Math.round(((capturas - muertos) / capturas) * 100) : 0, medallas, intentos, perdidas, topAsesino, juegos, logros }
  return { runs, est, estJuegos, partidas }
}
