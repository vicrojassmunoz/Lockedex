// Poder Oculto: su tipo (y hasta la 5.ª gen, su potencia) sale de los IVs.
// Tipo: el bit bajo de cada IV (PS, Ataque, Defensa, Velocidad, At. Esp., Def. Esp.) forma un número de 0 a
// 63; ×15/63 da uno de 16 tipos (de Lucha a Siniestro). Potencia (3.ª–5.ª gen): igual con el segundo bit,
// ×40/63 + 30, de 30 a 70. Desde la 6.ª gen la potencia es siempre 60.
export const PODER_OCULTO = 237 // número del movimiento
const TIPOS = ['fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel', 'fire', 'water', 'grass', 'electric', 'psychic', 'ice', 'dragon', 'dark']
const ORDEN = ['hp', 'atk', 'def', 'spe', 'spa', 'spd']

/** { tipo ('fire'…), potencia } o null si no se saben los IVs */
export const poderOculto = (ivs, gen = 3) => {
  if (!ivs || !ORDEN.every((k) => Number.isFinite(+ivs[k]))) return null
  let t = 0
  let p = 0
  ORDEN.forEach((k, i) => {
    t += (+ivs[k] & 1) << i
    p += ((+ivs[k] >> 1) & 1) << i
  })
  return { tipo: TIPOS[Math.floor((t * 15) / 63)], potencia: gen >= 6 ? 60 : Math.floor((p * 40) / 63) + 30 }
}

const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1)

/** Nombre del ataque para la calculadora de Smogon: «Hidden Power» → «Hidden Power Fire» con esos IVs */
export const nombreParaCalc = (en, ivs, gen = 3) => {
  if (en !== 'Hidden Power') return en
  const po = poderOculto(ivs, gen)
  return po ? `Hidden Power ${mayuscula(po.tipo)}` : en
}

/** Opciones de calc.Move: la potencia de verdad del Poder Oculto (la calculadora pone 70 hasta la 5.ª gen) */
// calc: solo si la ROM de la run separa físico y especial por movimiento (random/fisicoEspecial.js). La calculadora
// de la 3.ª gen decide por el tipo, así que se le da la categoría de la 4.ª, que es la del movimiento
export const opcionesMovCalc = (mov, atacante, gen = 3, calc = null) => {
  const overrides = {}
  if (calc && gen === 3) {
    const categoria = calc.Generations.get(4).moves.get(String(mov).toLowerCase().replace(/[^a-z0-9]/g, ''))?.category
    if (categoria) overrides.category = categoria
  }
  if (String(mov).startsWith('Hidden Power ') && gen < 6) {
    const po = poderOculto(atacante?.ivs, gen)
    if (po) overrides.basePower = po.potencia
  }
  return Object.keys(overrides).length ? { overrides } : undefined
}

const TIPO_ES = {
  fighting: 'Lucha', flying: 'Volador', poison: 'Veneno', ground: 'Tierra', rock: 'Roca', bug: 'Bicho', ghost: 'Fantasma', steel: 'Acero',
  fire: 'Fuego', water: 'Agua', grass: 'Planta', electric: 'Eléctrico', psychic: 'Psíquico', ice: 'Hielo', dragon: 'Dragón', dark: 'Siniestro'
}

/** El Poder Oculto de un Pokémon con sus IVs: el movimiento con su tipo, potencia y nombre («Poder Oculto (Fuego)») */
export const movimientoConTipo = (m, ivs, gen = 3) => {
  if (m?.id !== PODER_OCULTO) return m
  const po = poderOculto(ivs, gen)
  if (!po) return m
  return { ...m, tipo: po.tipo, potencia: po.potencia, en: `Hidden Power ${mayuscula(po.tipo)}`, es: `Poder Oculto (${TIPO_ES[po.tipo]})`, poderOculto: po }
}

/** Entradas «Hidden Power Fire»… para el diccionario de movimientos (para traducir y saber el tipo de los nombres
 *  de la calculadora). Sin id, para que nada que busque por número las confunda con el Poder Oculto normal */
export const entradasPoderOculto = (base) =>
  Object.fromEntries(
    TIPOS.map((tipo) => [
      `hiddenpower${tipo}`,
      { ...base, id: undefined, tipo, potencia: null, en: `Hidden Power ${mayuscula(tipo)}`, es: `Poder Oculto (${TIPO_ES[tipo]})` }
    ])
  )
