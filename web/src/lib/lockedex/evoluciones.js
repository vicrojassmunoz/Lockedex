// Cómo evoluciona cada Pokémon de una run de la 3.ª o la 4.ª generación, para su ficha: la tabla del juego
// (lx/evoluciones-gen3.json y lx/evoluciones-gen4.json, de pret) y los cambios del randomizer de Lockedex
// encima (registro.evoluciones: Kadabra al Nv. 37, Feebas al 20, Espeon con la Piedra Solar en RojoFuego…)
import { leerReglas } from './reglas.js'
import { cargar } from './datos.js'
import { leerRandom } from './random/registro.js'

const AMISTAD = 220
const NIVEL = [4, 8, 9, 10, 11, 12, 13, 14]
const POR_AMISTAD = [1, 2, 3]

// [{ a: alias del destino, nombre, como: texto, ya: si ya puede (con el nivel o la amistad del .sav) }]
// Con la regla «Evoluciones por intercambio desde el .sav», Feebas tiene además ese camino (evoIntercambio.js)
const desdeElSav = (alias, partidaId, es) => {
  const v = partidaId ? leerReglas(partidaId)?.evoIntercambio : ''
  if (alias !== 'feebas' || v === undefined || v === null || v === '' || v === false) return ''
  return es ? '; o desde Lockedex al Nv. 20 llevando Piedra Agua' : '; or from Lockedex at Lv. 20 holding a Water Stone'
}

export const evolucionesDe = async (alias, { partidaId = null, nivel = null, amistad = null, es = true, gen = 3, genero = null, forma = 0 } = {}) => {
  if (!alias) return []
  if (gen === 4) return evolucionesGen4(alias, { partidaId, nivel, amistad, es, genero, forma })
  if (gen !== 3) return []
  const [d, objetos, especies] = await Promise.all([cargar('evoluciones-gen3.json'), cargar('objetos.json'), cargar('especies.json')])
  const lista = (d?.especies?.[alias] || []).map((x) => [...x])
  try {
    for (const e of leerRandom(partidaId)?.evoluciones || []) {
      if (e.de !== alias) continue
      const x = lista.find((y) => y[2] === e.a)
      if (x) [x[0], x[1]] = e.ahora
    }
  } catch {}
  const obj = (id) => {
    const o = objetos?.[d?.objetos?.[id]]
    return o ? (es ? o.es : o.en) : `#${id}`
  }
  const t = (a, b) => (es ? a : b)
  const como = (m, p) =>
    ({
      1: t(`Amistad ${AMISTAD}`, `Friendship ${AMISTAD}`),
      2: t(`Amistad ${AMISTAD}, de día`, `Friendship ${AMISTAD}, by day`),
      3: t(`Amistad ${AMISTAD}, de noche`, `Friendship ${AMISTAD}, at night`),
      4: t(`Nv. ${p}`, `Lv. ${p}`),
      5: t('Intercambio', 'Trade'),
      6: t(`Intercambio con ${obj(p)}`, `Trade holding ${obj(p)}`),
      7: obj(p),
      8: t(`Nv. ${p}, con más Ataque que Defensa`, `Lv. ${p}, Attack > Defense`),
      9: t(`Nv. ${p}, con el mismo Ataque que Defensa`, `Lv. ${p}, Attack = Defense`),
      10: t(`Nv. ${p}, con menos Ataque que Defensa`, `Lv. ${p}, Attack < Defense`),
      11: t(`Nv. ${p} (uno u otro según el Pokémon)`, `Lv. ${p} (one or the other, depending on the Pokémon)`),
      12: t(`Nv. ${p} (uno u otro según el Pokémon)`, `Lv. ${p} (one or the other, depending on the Pokémon)`),
      13: t(`Nv. ${p}`, `Lv. ${p}`),
      14: t(`aparece al evolucionar a Ninjask si tienes hueco en el equipo y una Poké Ball`, `appears when it evolves into Ninjask if you have a free slot and a Poké Ball`),
      15: t('Belleza al máximo (Pokécubos)', 'Max beauty (Pokéblocks)') + desdeElSav(alias, partidaId, es)
    })[m] || t(`método ${m}`, `method ${m}`)
  return lista.map(([m, p, a]) => ({
    a,
    nombre: (es ? especies?.[a]?.es : especies?.[a]?.en) || a,
    como: como(m, p),
    ya: (NIVEL.includes(m) && m !== 14 && Number.isFinite(nivel) && nivel >= p) || (POR_AMISTAD.includes(m) && Number.isFinite(amistad) && amistad >= AMISTAD)
  }))
}

// 4.ª gen: métodos de pret/pokeplatinum (sin «EVO_») con el parámetro ya en claves de Lockedex
const NIVEL_GEN4 = ['LEVEL', 'LEVEL_ATK_GT_DEF', 'LEVEL_ATK_EQ_DEF', 'LEVEL_ATK_LT_DEF', 'LEVEL_PID_LOW', 'LEVEL_PID_HIGH', 'LEVEL_NINJASK', 'LEVEL_MALE', 'LEVEL_FEMALE']
const AMISTAD_GEN4 = ['LEVEL_HAPPINESS', 'LEVEL_HAPPINESS_DAY', 'LEVEL_HAPPINESS_NIGHT']
const SOLO_MACHO = ['LEVEL_MALE', 'USE_ITEM_MALE']
const SOLO_HEMBRA = ['LEVEL_FEMALE', 'USE_ITEM_FEMALE']
// El registro del randomizer de DS guarda el método nuevo con su número (pret/pokeplatinum, métodos de
// evolución; random/aleatorizarDS.js): 4, por nivel; 19, subir de nivel de noche llevando el mismo objeto
const CAMBIOS_GEN4 = { 4: 'LEVEL', 19: 'LEVEL_WITH_HELD_ITEM_NIGHT' }

// Burmy evoluciona a la Wormadam del manto que lleve puesto. El manto llega en el alias (burmy-sandy) o, desde el
// PC del juego, en el número de forma del .sav (formas.js)
const MANTOS = [['', ''], ['-sandy', ' (manto arena)', ' (Sandy Cloak)'], ['-trash', ' (manto basura)', ' (Trash Cloak)']]

const evolucionesGen4 = async (aliasForma, { partidaId, nivel, amistad, es, genero, forma }) => {
  const esBurmy = /^burmy(-|$)/.test(aliasForma)
  const alias = esBurmy ? 'burmy' : aliasForma
  const manto = esBurmy ? MANTOS.find(([sufijo]) => sufijo && aliasForma.endsWith(sufijo)) || MANTOS[forma] || MANTOS[0] : MANTOS[0]
  const [d, objetos, movimientos, especies] = await Promise.all([cargar('evoluciones-gen4.json'), cargar('objetos.json'), cargar('movimientos.json'), cargar('especies.json')])
  const t = (a, b) => (es ? a : b)
  const nom = (dic, k) => (es ? dic?.[k]?.es : dic?.[k]?.en) || k
  const como = (m, p) =>
    ({
      LEVEL: t(`Nv. ${p}`, `Lv. ${p}`),
      LEVEL_HAPPINESS: t(`Amistad ${AMISTAD}`, `Friendship ${AMISTAD}`),
      LEVEL_HAPPINESS_DAY: t(`Amistad ${AMISTAD}, de día`, `Friendship ${AMISTAD}, by day`),
      LEVEL_HAPPINESS_NIGHT: t(`Amistad ${AMISTAD}, de noche`, `Friendship ${AMISTAD}, at night`),
      LEVEL_ATK_GT_DEF: t(`Nv. ${p}, con más Ataque que Defensa`, `Lv. ${p}, Attack > Defense`),
      LEVEL_ATK_EQ_DEF: t(`Nv. ${p}, con el mismo Ataque que Defensa`, `Lv. ${p}, Attack = Defense`),
      LEVEL_ATK_LT_DEF: t(`Nv. ${p}, con menos Ataque que Defensa`, `Lv. ${p}, Attack < Defense`),
      LEVEL_PID_LOW: t(`Nv. ${p} (uno u otro según el Pokémon)`, `Lv. ${p} (one or the other, depending on the Pokémon)`),
      LEVEL_PID_HIGH: t(`Nv. ${p} (uno u otro según el Pokémon)`, `Lv. ${p} (one or the other, depending on the Pokémon)`),
      LEVEL_NINJASK: t(`Nv. ${p}`, `Lv. ${p}`),
      LEVEL_SHEDINJA: t('aparece al evolucionar a Ninjask si tienes hueco en el equipo y una Poké Ball', 'appears when it evolves into Ninjask if you have a free slot and a Poké Ball'),
      LEVEL_BEAUTY: t('Belleza alta (Pokochos)', 'High beauty (Poffins)') + desdeElSav(alias, partidaId, es),
      LEVEL_WITH_HELD_ITEM_DAY: t(`Subir de nivel de día llevando ${nom(objetos, p)}`, `Level up by day holding ${nom(objetos, p)}`),
      LEVEL_WITH_HELD_ITEM_NIGHT: t(`Subir de nivel de noche llevando ${nom(objetos, p)}`, `Level up at night holding ${nom(objetos, p)}`),
      LEVEL_KNOW_MOVE: t(`Subir de nivel sabiendo ${nom(movimientos, p)}`, `Level up knowing ${nom(movimientos, p)}`),
      LEVEL_SPECIES_IN_PARTY: t(`Subir de nivel con ${nom(especies, p)} en el equipo`, `Level up with ${nom(especies, p)} in the party`),
      LEVEL_MALE: t(`Nv. ${p}, si es macho`, `Lv. ${p}, if male`),
      LEVEL_FEMALE: t(`Nv. ${p}, si es hembra`, `Lv. ${p}, if female`),
      LEVEL_MAGNETIC_FIELD: t('Subir de nivel en el Monte Corona', 'Level up at Mt. Coronet'),
      LEVEL_MOSS_ROCK: t('Subir de nivel junto a la Roca Musgo (Bosque Vetusto)', 'Level up near the Moss Rock (Eterna Forest)'),
      LEVEL_ICE_ROCK: t('Subir de nivel junto a la Roca Hielo (Ruta 217)', 'Level up near the Ice Rock (Route 217)'),
      TRADE: t('Intercambio', 'Trade'),
      TRADE_WITH_HELD_ITEM: t(`Intercambio con ${nom(objetos, p)}`, `Trade holding ${nom(objetos, p)}`),
      USE_ITEM: nom(objetos, p),
      USE_ITEM_MALE: t(`${nom(objetos, p)}, si es macho`, `${nom(objetos, p)}, if male`),
      USE_ITEM_FEMALE: t(`${nom(objetos, p)}, si es hembra`, `${nom(objetos, p)}, if female`)
    })[m] || m
  const lista = (d?.especies?.[alias] || []).map((x) => [...x])
  try {
    for (const e of leerRandom(partidaId)?.evoluciones || []) {
      const x = e.de === alias && CAMBIOS_GEN4[e.ahora?.[0]] && lista.find((y) => y[2] === e.a && ['TRADE', 'TRADE_WITH_HELD_ITEM', 'LEVEL_BEAUTY', 'LEVEL_KNOW_MOVE', 'LEVEL_SPECIES_IN_PARTY'].includes(y[0]))
      if (!x) continue
      x[0] = CAMBIOS_GEN4[e.ahora[0]]
      // el nivel viene en el registro; el objeto es el de siempre (aquí por su clave, en la ROM por su número)
      if (x[0] === 'LEVEL') x[1] = e.ahora[1]
    }
  } catch {}
  return lista
    // con el sexo del .sav (DS), solo las que le tocan: Burmy hembra → Wormadam, Kirlia macho → Gallade…
    .filter(([m]) => !(genero === 'f' && SOLO_MACHO.includes(m)) && !(genero === 'm' && SOLO_HEMBRA.includes(m)))
    .map(([m, p, a]) => ({
      a,
      nombre: ((es ? especies?.[a]?.es : especies?.[a]?.en) || a) + (a === 'wormadam-plant' ? (es ? manto[1] : manto[2]) || '' : ''),
      como: como(m, p),
      ya: (NIVEL_GEN4.includes(m) && Number.isFinite(nivel) && nivel >= p) || (AMISTAD_GEN4.includes(m) && Number.isFinite(amistad) && amistad >= AMISTAD)
    }))
}
