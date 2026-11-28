// Modo sin spoilers: un solo sitio que dice qué se puede enseñar en la run activa.
//
// Ajuste de la partida (posición 8 de sus ajustes):
//   0 = mostrar todo
//   1 = sin spoilers: ni los equipos de jefes y rivales, ni los Pokémon que salen en cada ruta, ni nada
//       que se saque de ellos (consejos que los nombran, «gana a…», el duelo, el buscador por especie…)
//   2 = además, quién es cada jefe (nombre e imagen)
// Lo vencido se ve siempre, y lo que el usuario revela a propósito (botón «Revelar») se recuerda por
// partida en lockedex.revelados.<id> = { jefes: { [valor]: 1 }, zonas: { [zona]: 1 } }.
import { derived, writable, get } from 'svelte/store'
import { savedGames, activeGame, parse } from '$lib/store'
import { settingsDefault, getSetting } from '$lib/components/Settings/_data'

const POS = getSetting('spoilers')
const leerNivel = (ajustes) => Math.max(0, Math.min(2, +String(ajustes || settingsDefault)[POS] || 0))

// Nivel de una partida, sin stores (para código que no es un componente)
export const nivelSpoilers = (id) => {
  if (typeof localStorage === 'undefined') return 0
  id ||= localStorage.getItem('nuzlocke')
  if (!id) return 0
  let ajustes = null
  parse((saves) => (ajustes = saves[id]?.settings))(localStorage.getItem('nuzlocke.saves') || '')
  return leerNivel(ajustes)
}

// Juego de la run activa (clave de games.json), sin stores
export const juegoActivo = () => {
  if (typeof localStorage === 'undefined') return null
  const id = localStorage.getItem('nuzlocke')
  let juego = null
  parse((saves) => (juego = saves[id]?.game || null))(localStorage.getItem('nuzlocke.saves') || '')
  return juego
}

// Nivel de la run activa, reactivo (cambia al tocar el ajuste o al cambiar de run)
export const spoilers = derived([savedGames, activeGame], ([g, a], set) => {
  parse((saves) => set(leerNivel(saves[a]?.settings)))(g || '')
}, 0)

// Lo revelado a propósito
const clave = (id) => `lockedex.revelados.${id}`
export const leerRevelados = (id) => {
  if (typeof localStorage === 'undefined') return { jefes: {}, zonas: {} }
  id ||= localStorage.getItem('nuzlocke')
  try {
    const r = JSON.parse(localStorage.getItem(clave(id)) || '{}') || {}
    return { jefes: r.jefes || {}, zonas: r.zonas || {} }
  } catch {
    return { jefes: {}, zonas: {} }
  }
}
export const revelados = writable({ jefes: {}, zonas: {} })
if (typeof window !== 'undefined') {
  activeGame.subscribe((id) => revelados.set(leerRevelados(id)))
  // otra ventana (la compacta) también revela
  window.addEventListener('storage', (e) => {
    const id = get(activeGame)
    if (e.key === clave(id)) revelados.set(leerRevelados(id))
  })
}
export const revelar = (tipo, valor, id) => {
  if (typeof localStorage === 'undefined') return
  id ||= localStorage.getItem('nuzlocke')
  const r = leerRevelados(id)
  r[tipo] = { ...(r[tipo] || {}), [String(valor)]: 1 }
  localStorage.setItem(clave(id), JSON.stringify(r))
  if (id === get(activeGame)) revelados.set(r)
}

// ¿Se puede enseñar? (nivel, revelados, …)
export const verEquipo = (nivel, rev, valor, vencido = false) => nivel < 1 || !!vencido || !!rev?.jefes?.[String(valor)]
export const verJefe = (nivel, rev, valor, vencido = false) => nivel < 2 || !!vencido || !!rev?.jefes?.[String(valor)]
export const verZona = (nivel, rev, zona) => nivel < 1 || !!rev?.zonas?.[String(zona)]

// Lo mismo, leyendo la run activa en ese momento (sin stores)
export const equipoVisible = (valor, vencido, id) => verEquipo(nivelSpoilers(id), leerRevelados(id), valor, vencido)
export const jefeVisible = (valor, vencido, id) => verJefe(nivelSpoilers(id), leerRevelados(id), valor, vencido)
export const zonaVisible = (zona, id) => verZona(nivelSpoilers(id), leerRevelados(id), zona)

// Nombre de un jefe para enseñarlo: el suyo, o «el jefe de <lugar>» si está oculto
// (j = una entrada de resumirPartida().jefes o de la ruta: { value, boss, name, pasado })
export const nombreJefe = (j, { nivel, rev, es = true, traducir = (x) => x } = {}) => {
  if (!j) return ''
  if (nivel === undefined) nivel = nivelSpoilers()
  if (rev === undefined) rev = leerRevelados()
  if (verJefe(nivel, rev, j.value, j.pasado || j.derrotado)) return traducir(j.boss || j.name || '')
  return j.name && j.boss ? (es ? `el jefe de ${traducir(j.name)}` : `the ${traducir(j.name)} boss`) : '???'
}
