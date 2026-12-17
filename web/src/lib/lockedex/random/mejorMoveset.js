// Mejor moveset de los jefes (3.ª gen): para cada Pokémon de un jefe, los cuatro movimientos de daño que más
// pegan entre todo lo que puede aprender hasta su nivel: por nivel, MT, tutor y movimiento huevo.
// Sin azar: la misma ROM da siempre el mismo resultado, y los gemelos (Bruno y Aura) salen iguales.
//
// Puntuación = potencia × precisión × STAB (1,5) × la estadística base de su categoría. En la 3.ª gen la categoría
// la decide el tipo del movimiento (físico: normal, lucha, volador, veneno, tierra, roca, bicho, fantasma y acero),
// como en jefes.js. Se elige de uno en uno y, cada vez que se repite un tipo, el siguiente de ese tipo vale menos:
// así sale algo de cobertura. Lo que no se puede elegir bien (golpes que no hacen daño normal, de dos turnos,
// que dependen de otra cosa o que se pagan con la vida) se deja fuera por su nombre.

const norm = (s = '') => String(s).toLowerCase().replace(/[^a-z0-9]/g, '')

// Fuera: autodestrucción, dos turnos, daño fijo o según la vida o la amistad, KO de un golpe, solo a veces útiles
// (Sueño Eterno, Puño Certero, Sorpresa, Ronquido), de varios turnos y de potencia variable
const EXCLUIDOS = new Set(
  [
    'selfdestruct', 'explosion', 'fly', 'dig', 'dive', 'bounce', 'solarbeam', 'skullbash', 'razorwind', 'skyattack', 'focuspunch',
    'dreameater', 'fakeout', 'snore', 'spitup', 'futuresight', 'doomdesire', 'hiddenpower', 'return', 'frustration', 'sheercold',
    'fissure', 'guillotine', 'horndrill', 'seismictoss', 'nightshade', 'dragonrage', 'sonicboom', 'psywave', 'superfang', 'bide',
    'counter', 'mirrorcoat', 'endeavor', 'flail', 'reversal', 'lowkick', 'magnitude', 'present', 'rollout', 'iceball', 'furycutter',
    'uproar', 'waterspout', 'eruption', 'beatup', 'triplekick', 'spite', 'revenge', 'avalanche', 'pursuit', 'wakeupslap', 'smellingsalts',
    'covet', 'thief', 'trick', 'struggle', 'sketch', 'mirrormove', 'metronome', 'assist', 'naturepower', 'secretpower', 'weatherball',
    'sleeptalk', 'nightmare', 'memento', 'sketch'
  ].map(norm)
)
// Valen menos: hay que descansar después, bajan sus propias estadísticas o dejan al usuario atrapado y confuso
const PENALIZADOS = new Map(
  [
    ['hyperbeam', 0.7], ['blastburn', 0.7], ['frenzyplant', 0.7], ['hydrocannon', 0.7], ['overheat', 0.8], ['superpower', 0.8],
    ['psychoboost', 0.8], ['outrage', 0.75], ['thrash', 0.75], ['petaldance', 0.75], ['doubleedge', 0.8], ['volttackle', 0.9],
    ['submission', 0.9], ['takedown', 0.9]
  ].map(([n, v]) => [norm(n), v])
)
// 4.ª gen (Diamante, Perla y Platino): los golpes nuevos de potencia variable, de dos turnos o que dependen de otra cosa
// (Gyro Ball, Trump Card…; su efecto está en el código del combate de pret/pokeplatinum) y los que cansan o pegan de
// rebote, que valen menos
const EXCLUIDOS_GEN4 = new Set(
  ['gyroball', 'trumpcard', 'punishment', 'crushgrip', 'wringout', 'naturalgift', 'fling', 'lastresort', 'payback', 'assurance', 'shadowforce', 'mefirst', 'copycat']
    .map(norm)
)
const PENALIZADOS_GEN4 = new Map(
  [
    ['gigaimpact', 0.7], ['rockwrecker', 0.7], ['roaroftime', 0.7], ['dracometeor', 0.8], ['leafstorm', 0.8], ['vcreate', 0.8],
    ['closecombat', 0.85], ['headsmash', 0.85], ['hammerarm', 0.9], ['flareblitz', 0.9], ['bravebird', 0.9], ['woodhammer', 0.9],
    ['wildcharge', 0.9]
  ].map(([n, v]) => [norm(n), v])
)
const TIPOS_FISICOS = ['normal', 'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel']

// Tope de potencia según las medallas que se llevan (0 a 8). Sin medallas, lo de un gimnasio de principio; con las
// ocho, sin tope (la Liga y el Campeón nunca lo tienen). Es el valor «Con tope» de «Mejor moveset»
export const TOPE_POR_MEDALLAS = [60, 70, 75, 80, 90, 100, 110, 120, Infinity]
export const topeDeMedallas = (medallas) => TOPE_POR_MEDALLAS[Math.max(0, Math.min(8, medallas | 0))]

export const esUtilizable = (m, gen4 = false) => !!m && +m.potencia >= 20 && !EXCLUIDOS.has(norm(m.en || m.nombre || '')) && !(gen4 && EXCLUIDOS_GEN4.has(norm(m.en || m.nombre || '')))

// pool: [{ id, tipo, potencia, precision, en }]; base: { tipos: [..nombres], atq, aep }; tope: potencia máxima (Infinity = sin tope)
// gen4: en DS la categoría la decide el movimiento (m.clase: 'physical' | 'special', como en movimientos.json) y no su tipo,
// y hay más golpes que dejar fuera o penalizar
// porMovimiento: ROM de 3.ª gen con la división físico/especial puesta (fisicoEspecial.js): la categoría también es la del movimiento
// relleno: movimientos de siempre (los últimos que sabría por nivel) por si no hay cuatro buenos
export const elegirMoveset = ({ pool, tipos, atq, aep, tope = Infinity, relleno = [], gen4 = false, porMovimiento = false }) => {
  const candidatos = pool.filter((m) => esUtilizable(m, gen4) && m.potencia <= tope)
  const puntuar = (m) => {
    const fisico = (gen4 || porMovimiento) && m.clase ? m.clase === 'physical' : TIPOS_FISICOS.includes(m.tipo)
    const stab = tipos.includes(m.tipo) ? 1.5 : 1
    return m.potencia * ((+m.precision || 100) / 100) * stab * (fisico ? atq : aep) * (PENALIZADOS.get(norm(m.en || '')) ?? (gen4 ? PENALIZADOS_GEN4.get(norm(m.en || '')) : undefined) ?? 1)
  }
  const elegidos = []
  const restantes = candidatos.map((m) => ({ m, puntos: puntuar(m) }))
  while (elegidos.length < 4 && restantes.length) {
    let mejor = 0
    for (let k = 1; k < restantes.length; k++) {
      const a = restantes[k]
      const b = restantes[mejor]
      if (a.puntos > b.puntos || (a.puntos === b.puntos && a.m.id < b.m.id)) mejor = k
    }
    const { m } = restantes.splice(mejor, 1)[0]
    elegidos.push(m)
    // cobertura: lo siguiente del mismo tipo vale menos
    for (const r of restantes) if (r.m.tipo === m.tipo) r.puntos *= 0.6
  }
  const out = elegidos.map((m) => m.id)
  for (const id of relleno) if (out.length < 4 && id && !out.includes(id)) out.push(id)
  while (out.length < 4) out.push(0)
  return out
}
