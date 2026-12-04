// Zona actual según el .sav importado: el mapa donde guardaste (grupo y número) pasado a la zona de la
// app con web/static/lx/zonas-sav.json (lo genera herramientas/zonas_sav.py desde los decomps de pret).
// RojoFuego/VerdeHoja, Rubí/Zafiro y Esmeralda (en los hacks los mapas no coinciden). En Diamante, Perla y Platino
// el lector del .sav ya da el nombre (sav/gen4.js).
import { leerSavGuardado } from './equipo.js'

const JUEGOS = { rfvh: ['fr', 'lg'], rz: ['ruby', 'saph'], esmeralda: ['em'], dp: ['d', 'p'], pt: ['pt'] }
let tabla = null
const cargar = () =>
  (tabla ||= fetch('/lx/zonas-sav.json')
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({})))

/** { zona, clave } de la run (o null si no hay .sav, el juego no tiene tabla o el mapa no es una zona) */
export const zonaDelSav = async (partida) => {
  const sav = partida?.id ? leerSavGuardado(partida.id) : null
  const u = sav?.ubicacion
  if (!u || !JUEGOS[sav.juego]?.includes(partida.juego)) return null
  // DS: el lector ya trae el nombre de la zona (puede no estar en la lista de la run: una ciudad sin encuentros)
  if (u.lugar) return { zona: u.lugar, clave: `${u.mapa}|${sav.importado || ''}` }
  const clave = `${u.grupo}.${u.mapa}`
  const zona = (await cargar())?.[sav.juego]?.[clave] || null
  return { zona, clave: `${clave}|${sav.importado || ''}` }
}
