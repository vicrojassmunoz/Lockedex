// Cómo evoluciona cada Pokémon de una run de la 3.ª generación, para su ficha: la tabla del juego
// (lx/evoluciones-gen3.json, de pret) con los cambios del randomizer de Lockedex encima (registro.evoluciones:
// Kadabra al Nv. 37, Feebas al 20, Espeon con la Piedra Solar en RojoFuego…)
import { cargar } from './datos.js'
import { leerRandom } from './random/registro.js'

const AMISTAD = 220
const NIVEL = [4, 8, 9, 10, 11, 12, 13, 14]
const POR_AMISTAD = [1, 2, 3]

// [{ a: alias del destino, nombre, como: texto, ya: si ya puede (con el nivel o la amistad del .sav) }]
export const evolucionesDe = async (alias, { partidaId = null, nivel = null, amistad = null, es = true } = {}) => {
  if (!alias) return []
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
      15: t('Belleza al máximo (Pokécubos)', 'Max beauty (Pokéblocks)')
    })[m] || t(`método ${m}`, `method ${m}`)
  return lista.map(([m, p, a]) => ({
    a,
    nombre: (es ? especies?.[a]?.es : especies?.[a]?.en) || a,
    como: como(m, p),
    ya: (NIVEL.includes(m) && m !== 14 && Number.isFinite(nivel) && nivel >= p) || (POR_AMISTAD.includes(m) && Number.isFinite(amistad) && amistad >= AMISTAD)
  }))
}
