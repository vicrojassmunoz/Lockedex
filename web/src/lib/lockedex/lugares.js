// Lugares de captura del .sav (los nombres de pret) frente a las zonas de la lista de la app. No siempre se
// escriben igual (la lista dice «Vermillion City» y «Fuschia City»), y los sitios de las Islas Sete o algunas
// cuevas de Hoenn van dentro de una zona más grande (Camino Ascuas → Isla Prima). Sin esto, una captura
// en Ciudad Carmín se apuntaba en una entrada aparte, «Vermilion City», además de la de la lista.
import { norm } from './datos.js'

const ALIAS = {
  'Vermilion City': ['Vermillion City'],
  'Vermillion City': ['Vermilion City'],
  'Fuchsia City': ['Fuschia City'],
  'Fuschia City': ['Fuchsia City'],
  // Diamante y Perla: la lista de la app los escribe de otra forma
  'Old Chateau': ['The Old Chateau'],
  'Ruin Maniac Cave': ["Ruin Maniac's Cave"],
  'Maniac Tunnel': ["Ruin Maniac's Tunnel"],
  'Route 219': ['Routes 219'],
  // HeartGold y SoulSilver
  'Team Rocket HQ': ['Rocket Hideout'],
  'Mt. Silver Cave': ['Mt. Silver'],
  'Goldenrod Tunnel': ['Goldenrod City'],
  'Magma Hideout': ['Team Magma Hideout'],
  'Aqua Hideout': ['Team Aqua Hideout'],
  // Islas Sete (RojoFuego y VerdeHoja)
  'Kindle Road': ['One Island'],
  'Treasure Beach': ['One Island'],
  'Mt. Ember': ['One Island'],
  'Ember Spa': ['One Island'],
  'Cape Brink': ['Two Island'],
  'Three Isle Port': ['Three Island'],
  'Three Isle Path': ['Three Island'],
  'Bond Bridge': ['Three Island'],
  'Berry Forest': ['Three Island'],
  'Icefall Cave': ['Four Island'],
  'Resort Gorgeous': ['Five Island'],
  'Water Labyrinth': ['Five Island'],
  'Five Isle Meadow': ['Five Island'],
  'Memorial Pillar': ['Five Island'],
  'Lost Cave': ['Five Island'],
  'Rocket Warehouse': ['Five Island'],
  'Outcast Island': ['Six Island'],
  'Green Path': ['Six Island'],
  'Water Path': ['Six Island'],
  'Ruin Valley': ['Six Island'],
  'Pattern Bush': ['Six Island'],
  'Dotted Hole': ['Six Island'],
  'Altering Cave': ['Six Island'],
  'Trainer Tower': ['Seven Island'],
  'Canyon Entrance': ['Seven Island'],
  'Sevault Canyon': ['Seven Island'],
  'Tanoby Ruins': ['Seven Island'],
  'Tanoby Chambers': ['Seven Island'],
  'Monean Chamber': ['Seven Island'],
  'Liptoo Chamber': ['Seven Island'],
  'Weepth Chamber': ['Seven Island'],
  'Dilford Chamber': ['Seven Island'],
  'Scufib Chamber': ['Seven Island'],
  'Rixy Chamber': ['Seven Island'],
  'Viapois Chamber': ['Seven Island'],
  // Hoenn: cuevas y ruinas de una ruta
  'Desert Ruins': ['Route 111'],
  'Island Cave': ['Route 105'],
  'Ancient Tomb': ['Route 120'],
  'Scorched Slab': ['Route 120'],
  'Sealed Chamber': ['Route 134'],
  'Marine Cave': ['Cave of Origin'],
  'Terra Cave': ['Cave of Origin']
}

/** El lugar y sus otros nombres posibles en la lista de zonas */
export const nombresDeLugar = (lugar) => (lugar ? [lugar, ...(ALIAS[lugar] || [])] : [])

/** Si el lugar de captura del .sav es esa entrada de la run */
// Regla «Huevos de regalo» de la run activa: '' donde te lo dan, 'eclosion' donde nace, 'no' no cuentan
// (se lee aquí directamente: reglas.js importa equipo.js, que importa este archivo)
export const modoHuevosRegalo = () => {
  try {
    const id = localStorage.getItem('nuzlocke')
    return (id && JSON.parse(localStorage.getItem(`lockedex.reglas.${id}`) || '{}')?.huevosRegalo) || ''
  } catch {
    return ''
  }
}

/** ¿Es un huevo de regalo que cuenta como encuentro (según la regla)? La regla solo se lee (y se lee cada vez,
 *  para que un cambio se note) con los Pokémon que salieron de uno, no en cada comparación de lugares */
export const esHuevoRegalo = (s, modo) => !!s?.lugarHuevoRegalo && +s.nivelCaptura === 0 && (modo ?? modoHuevosRegalo()) !== 'no'

/** Dónde cuenta el encuentro de un Pokémon del .sav: donde se capturó o, si salió de un huevo de regalo
 *  (Riolu de Riley…), donde diga la regla «Huevos de regalo» (por defecto, la zona donde te lo dieron) */
export const lugarDeEncuentro = (s, modo) => {
  if (s?.lugarHuevoRegalo && +s.nivelCaptura === 0) {
    const m = modo ?? modoHuevosRegalo()
    if (m !== 'no' && m !== 'eclosion') return s.lugarHuevoRegalo
  }
  return s?.lugarCaptura || null
}

export const mismoLugar = (lugarSav, lugarRun) => !!lugarRun && nombresDeLugar(lugarSav).some((x) => norm(x) === norm(lugarRun))

/** La zona de la lista (nombres) que corresponde al lugar del .sav; si no hay, el lugar tal cual */
export const zonaDeLaLista = (lugar, nombres = []) => {
  const n = new Map(nombres.map((x) => [norm(x), x]))
  for (const x of nombresDeLugar(lugar)) if (n.has(norm(x))) return n.get(norm(x))
  return lugar
}

// Nombres que son el mismo sitio escrito de otra forma. Los demás de ALIAS son partes de una zona más grande
// (Camino Ascuas y Monte Ascuas dentro de Isla Prima…): ahí pudo haber dos capturas distintas
const RENOMBRES = ['Vermilion City', 'Vermillion City', 'Fuchsia City', 'Fuschia City', 'Old Chateau', 'Ruin Maniac Cave', 'Maniac Tunnel', 'Route 219', 'Magma Hideout', 'Aqua Hideout']

const vivo = (e) => !e.status || [1, 2, 3, 6].includes(+e.status)
const distintos = (a, b) => !!norm(a) && !!norm(b) && norm(a) !== norm(b)

/** Arregla las entradas que se apuntaron con el nombre del .sav en vez del de la lista («Vermilion City»
 *  junto a «Vermillion City»): si la de la lista está vacía, la entrada pasa a ella; si las dos son sin duda el
 *  mismo Pokémon, se juntan. Ante la duda se dejan las dos: no se pierde ningún encuentro. Es el mismo si
 *  coinciden personalidad y entrenador; sin ellos, solo entre dos formas de escribir un sitio, con la misma
 *  especie o línea y sin que mote, naturaleza o estado digan otra cosa. Devuelve el parche para la run, o null */
export const parcheLugaresDelSav = (datos = {}, nombres = [], linea = () => null) => {
  const enLista = new Set(nombres.map(norm))
  const parche = {}
  let equipo = [...(datos.__team || [])]
  const mismoPokemon = (a, b, renombre) => {
    if (distintos(a.nickname, b.nickname) || vivo(a) !== vivo(b) || (!vivo(a) && +a.status !== +b.status)) return false
    if (a.pv !== undefined && b.pv !== undefined) return a.pv === b.pv && a.otid === b.otid
    const especie = norm(a.pokemon) === norm(b.pokemon) || (!!linea(a.pokemon) && linea(a.pokemon) === linea(b.pokemon))
    return renombre && especie && !distintos(a.nature, b.nature)
  }
  for (const [k, e] of Object.entries(datos)) {
    if (k.startsWith('__') || !e?.pokemon || enLista.has(norm(k)) || !ALIAS[k]) continue
    const zona = zonaDeLaLista(k, nombres)
    // si la zona acaba de recibir otra entrada, esta es de otro sitio de ella: se queda donde está
    if (zona === k || parche[zona]) continue
    const ya = datos[zona]
    if (!ya?.pokemon && !ya?.status && !ya?.nickname) parche[zona] = { ...e, location: zona }
    else if (ya.pokemon && mismoPokemon(ya, e, RENOMBRES.includes(k))) {
      // lo que solo tenía la entrada que sobra (mote, naturaleza, personalidad…) pasa a la que queda
      const suyo = Object.fromEntries(Object.entries(ya).filter(([, v]) => v !== '' && v !== null && v !== undefined))
      parche[zona] = { ...e, ...suyo, location: zona }
    } else continue
    parche[k] = undefined // JSON.stringify la quita
    equipo = equipo.map((l) => (l === k ? zona : l))
  }
  if (!Object.keys(parche).length) return null
  if (datos.__team) parche.__team = [...new Set(equipo)]
  return parche
}
