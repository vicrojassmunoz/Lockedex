// Reglas del Nuzlocke de cada run (se guardan aparte de los ajustes originales)
import { writable } from 'svelte/store'
import { especies, clavePokemon, norm } from './datos.js'
import { idioma, traducirNombre } from './idioma.js'
import { nombreJefe } from './spoilers.js'
import { claveSav } from './equipo.js'
import { nivelMaximo, cargarLiga } from './partida.js'
import { leerParejas, parejaDe } from './parejas.js'
import { datosRun } from './random/datosRun.js'

const es = () => idioma() === 'es'
const clave = (id) => `lockedex.reglas.${id}`

// Avisos de reglas por fila de encuentro (lugar → textos), para marcar la fila que rompe una regla.
// Lo rellena AvisosReglas.svelte y lo lee pokemon-selector.svelte.
export const avisosFila = writable({})

// Catálogo de reglas. tipo: 'si' (activable) o 'tipo' (elige un tipo)
export const REGLAS = [
  { id: 'regalos', grupo: 'clausulas', es: 'Cláusula de regalos', en: 'Gift clause', desc: ['Los Pokémon de regalo no gastan el encuentro de la zona: puedes añadir un encuentro extra desde el menú ⋮ de esa zona.', 'Gift Pokémon do not use up the area encounter: add an extra encounter from that area’s ⋮ menu.'] },
  { id: 'variocolor', grupo: 'clausulas', es: 'Cláusula variocolor', en: 'Shiny clause', desc: ['Un shiny siempre se puede capturar, aunque ya tuvieras encuentro en esa zona (menú ⋮ → variocolor extra).', 'A shiny can always be caught, even if you already had an encounter there (⋮ menu → extra shiny).'] },
  { id: 'variocolorCambio', grupo: 'clausulas', es: 'Variocolor intercambiable', en: 'Swappable shiny', desc: ['Para ROM con más variocolores, en lugar de la cláusula variocolor: un shiny no es un encuentro extra, pero puedes cambiarlo por el Pokémon normal de esa zona mientras no haya muerto (menú ⋮ → «Cambiar por variocolor»). El normal queda como «cambiado».', 'For ROMs with more shinies, instead of the shiny clause: a shiny is not an extra encounter, but you may swap it for the normal Pokémon of that area as long as it has not died (⋮ menu → “Swap for shiny”). The normal one is marked as swapped.'] },
  { id: 'huevosRegalo', grupo: 'clausulas', tipo: 'opciones', opciones: [['', 'Donde te lo dan', 'Where you get it'], ['eclosion', 'Donde nace', 'Where it hatches'], ['no', 'No cuentan', 'They do not count']], es: 'Huevos de regalo', en: 'Gift eggs', desc: ['Dónde cuenta el encuentro de un huevo regalado (el Riolu de Riley en la Isla Hierro…) al leer el .sav: en la zona donde te lo dan, en la que nace, o en ninguna (como los de la Guardería; en Egglocke, eliges en la Caja de qué huevo salió). Se apunta como regalo. Por ahora en Diamante, Perla y Platino: el .sav de GBA no guarda de dónde es el huevo.', 'Where a gifted egg (Riley’s Riolu on Iron Island…) counts when reading the .sav: in the area where you get it, where it hatches, or nowhere (like Day Care eggs; in Egglocke, pick in the Box which egg it came from). It is logged as a gift. For now in Diamond, Pearl and Platinum: GBA saves do not store where the egg came from.'] },
  { id: 'estaticos', grupo: 'clausulas', es: 'Estáticos aparte', en: 'Static clause', desc: ['Los encuentros estáticos y legendarios no gastan el encuentro de la zona.', 'Static and legendary encounters do not use up the area encounter.'] },
  { id: 'primerRival', grupo: 'clausulas', es: 'Primer combate del rival libre', en: 'First rival battle is free', desc: ['Si tu inicial cae antes de que hayas apuntado otra captura, se entiende que fue el primer combate contra el rival (obligatorio) y no cuenta como baja.', 'If your starter faints before you have logged another catch, it is taken as the first rival battle (forced) and does not count as a death.'] },
  { id: 'especie', grupo: 'clausulas', es: 'Cláusula de especie', en: 'Species clause', desc: ['Una captura por línea evolutiva: en el buscador se marcan como «repetido» los Pokémon cuya línea ya tienes, y avisa si capturas uno.', 'One catch per evolution line: the search marks Pokémon whose line you already have as «dupe», and warns if you catch one.'] },
  { id: 'revivir', grupo: 'clausulas', tipo: 'opciones', opciones: [['', 'No', 'Off'], ['medalla', '1 por medalla', '1 per badge'], ['1', '1 en toda la run', '1 per run'], ['3', '3 en toda la run', '3 per run']], es: 'Cláusula de revivir', en: 'Revive clause', desc: ['Permite revivir Pokémon caídos desde el cementerio (botón «Revivir»): uno por cada medalla o un número fijo en toda la run.', 'Fainted Pokémon can be revived from the graveyard («Revive» button): one per badge or a fixed number per run.'] },
  { id: 'vidas', grupo: 'dificultad', tipo: 'opciones', opciones: [['', 'No', 'Off'], ['3', '3 vidas', '3 lives'], ['5', '5 vidas', '5 lives'], ['10', '10 vidas', '10 lives'], ['20', '20 vidas', '20 lives']], es: 'Modo con vidas', en: 'Lives mode', desc: ['Cada Pokémon caído, cada derrota contra un jefe y cada revivido gastan una vida; sin vidas, game over.', 'Each fainted Pokémon, boss defeat and revive costs a life; out of lives, game over.'] },
  { id: 'nivelMax', grupo: 'dificultad', es: 'Nivel máximo obligatorio', en: 'Hard level caps', desc: ['Avisa si tu equipo supera el nivel máximo del próximo jefe: en los avisos de la partida, en el VS y en la ventana compacta (necesita tu .sav importado o vinculado).', 'Warns if your team is above the next boss’s level cap: in the run warnings, the VS window and the compact window (needs your .sav imported or linked).'] },
  { id: 'capLiga', grupo: 'dificultad', tipo: 'opciones', opciones: [['', 'El del Campeón', 'The Champion’s'], ['media', 'Media de la Liga', 'League average'], ['cada', 'El de cada combate', 'Each battle’s own']], es: 'Nivel máximo en la Liga', en: 'League level cap', desc: ['Qué nivel máximo vale para el Alto Mando y el Campeón: el del Campeón (por defecto), la media de los niveles máximos del Alto Mando y el Campeón, o el de cada combate por separado. Se usa en la barra, la ventana compacta, los avisos y el VS.', 'Which level cap applies to the Elite Four and Champion: the Champion’s (default), the average of their level caps, or each battle’s own. Used in the bar, compact window, warnings and VS window.'] },
  { id: 'sinObjetos', grupo: 'dificultad', tipo: 'opciones', opciones: [['', 'Sin límite', 'No limit'], ['0', 'Prohibidos', 'Banned'], ['1', '1 por combate', '1 per battle'], ['2', '2 por combate', '2 per battle'], ['3', '3 por combate', '3 per battle']], es: 'Objetos en combate', en: 'Items in battle', desc: ['Prohibidos o limitados a unos pocos por combate contra un jefe. Con límite, la ventana compacta lleva la cuenta de los que gastas.', 'Banned, or limited to a few per boss battle. With a limit, the compact window counts the ones you use.'] },
  { id: 'set', grupo: 'dificultad', es: 'Modo Set', en: 'Set mode', desc: ['Sin cambio gratis cuando debilitas a un Pokémon del rival (en los juegos, «Estilo: Fijo»). Recordatorio en el asistente, el VS y la ventana compacta.', 'No free switch after knocking out a foe (the games’ «Battle style: Set»). Reminder in the assistant, the VS window and the compact window.'] },
  { id: 'sacrificio', grupo: 'dificultad', es: 'Sacrificio por medalla', en: 'Progression sacrifice', desc: ['Tras cada medalla, la app elige al azar a uno de tu equipo y va al cementerio. Las medallas que ya tenías al activarla no cuentan.', 'After each badge, the app picks a random team member who goes to the graveyard. Badges you already had when turning it on do not count.'] },
  { id: 'ruleta', grupo: 'variantes', es: 'Ruleta de premio por medalla', en: 'Badge prize wheel', desc: ['Tras cada gimnasio, la app tira una ruleta y escribe el premio en tu partida: objetos, MT, huevos, naturaleza, habilidad, IV, variocolor o revivir a un caído. Las medallas que ya tenías no cuentan.', 'After each gym the app spins a wheel and writes the prize into your save: items, TMs, eggs, nature, ability, IVs, shiny or a revival. Badges you already had do not count.'] },
  { id: 'ruletaCruel', grupo: 'variantes', depende: 'ruleta', es: 'Ruleta cruel', en: 'Cruel wheel', desc: ['La ruleta también puede darte premios malos: una naturaleza al azar o perder un objeto.', 'The wheel can also give bad prizes: a random nature or a lost item.'] },
  { id: 'gameover', grupo: 'dificultad', es: 'Game over si cae todo el equipo', en: 'Game over on wipe', desc: ['Si cae todo tu equipo, la app te propone dar la run por perdida (puedes seguir si no fue así) y avisa si no te queda ningún Pokémon vivo.', 'If your whole team faints, the app offers to end the run (you can keep playing if it did not) and warns if no Pokémon are left alive.'] },
  { id: 'sinLegendarios', grupo: 'variantes', es: 'Sin legendarios', en: 'No legendaries', desc: ['Avisa si capturas un legendario o singular.', 'Warns if you catch a legendary or mythical.'] },
  { id: 'wedlocke', grupo: 'variantes', es: 'Wedlocke (parejas)', en: 'Wedlocke (pairs)', desc: ['Cada Pokémon va en pareja con otro (se elige en la Caja) y en cada combate solo puede salir uno de los dos. Si uno cae, el otro puede buscar pareja nueva. El asistente y el VS lo recuerdan.', 'Each Pokémon is paired with another (set in the Box) and only one of each pair may fight in a battle. If one faints, the other can find a new partner. The assistant and VS window remind you.'] },
  { id: 'egglocke', grupo: 'variantes', es: 'Egglocke (huevos)', en: 'Egglocke (eggs)', desc: ['Cada captura se cambia por un huevo y usas lo que sale. Apunta qué ha salido en el detalle del PC (Caja): el Pokémon de la zona pasa a ser el del huevo y se guarda qué habías capturado.', 'Every catch is swapped for an egg and you use what hatches. Log it in the PC detail (Box): the area’s Pokémon becomes the hatched one and the original catch is kept.'] },
  { id: 'wonderlocke', grupo: 'variantes', es: 'Wonderlocke (Intercambio Prodigioso)', en: 'Wonderlocke (Wonder Trade)', desc: ['Cada captura se manda por Intercambio Prodigioso (juegos de la 6.ª gen en adelante) y usas lo que te llega. Se apunta en el detalle del PC, como el Egglocke.', 'Every catch is sent via Wonder Trade (Gen 6 games onwards) and you use what you get. Log it in the PC detail, like the Egglocke.'] },
  { id: 'evoIntercambio', grupo: 'variantes', tipo: 'opciones', lista: 'evoIntercambio', opciones: [['', 'No', 'Off'], ['0', 'A cualquier nivel', 'At any level'], ['30', 'Desde el Nv. 30', 'From Lv. 30'], ['36', 'Desde el Nv. 36', 'From Lv. 36'], ['37', 'Desde el Nv. 37', 'From Lv. 37'], ['40', 'Desde el Nv. 40', 'From Lv. 40'], ['45', 'Desde el Nv. 45', 'From Lv. 45']], es: 'Evoluciones por intercambio desde el .sav', en: 'Trade evolutions from the .sav', desc: ['Los que evolucionan por intercambio pueden evolucionar sin intercambiarlos: Lockedex cambia la especie en tu .sav desde su ficha (Caja o PC del juego), con el juego cerrado y con copia de seguridad. Kadabra, Machoke, Graveler y Haunter, desde el nivel elegido; los que necesitan un objeto, llevándolo equipado (se gasta). Y Feebas, desde el Nv. 20 llevando una Piedra Agua, sin subirle la belleza. GBA, Diamante, Perla, Platino, HeartGold y SoulSilver, en la app de escritorio.', 'Pokémon that evolve by trade can evolve without trading: Lockedex changes the species in your .sav from its card (Box or in-game PC), with the game closed and a backup. Kadabra, Machoke, Graveler and Haunter from the chosen level; those that need an item, while holding it (it is used up). And Feebas, from Lv. 20 holding a Water Stone, without raising its beauty. GBA, Diamond, Pearl, Platinum, HeartGold and SoulSilver, desktop app.'] },
  { id: 'genlocke', grupo: 'variantes', es: 'Genlocke (varios juegos)', en: 'Genlocke (several games)', desc: ['Varias partidas seguidas. Al vencer al Campeón, el Salón de la Fama te deja empezar el siguiente juego con las mismas reglas, y tu equipo campeón pasa a la nueva run como herencia.', 'Several games in a row. After beating the Champion, the Hall of Fame lets you start the next game with the same rules, and your champion team carries over as an inheritance.'] },
  { id: 'monotipo', grupo: 'variantes', tipo: 'tipo', es: 'Monotipo', en: 'Monotype', desc: ['Solo Pokémon del tipo elegido. Avisa si capturas uno que no lo es.', 'Only Pokémon of the chosen type. Warns otherwise.'] },
  { id: 'randomlocke', grupo: 'variantes', es: 'Randomlocke (juego aleatorizado)', en: 'Randomlocke (randomized game)', desc: ['Puedes registrar cualquier Pokémon en cada ruta y no se muestran sugerencias de encuentros.', 'Any Pokémon can be logged on each route and encounter suggestions are off.'] },
  { id: 'entrenadoresAleatorios', grupo: 'variantes', depende: 'randomlocke', es: 'Entrenadores también aleatorizados', en: 'Trainers randomized too', desc: ['Oculta los equipos de los jefes; puedes apuntar el equipo real cuando lo veas.', 'Hides boss teams; you can log the real team when you see it.'] },
  { id: 'nivelesJefes', grupo: 'dificultad', tipo: 'opciones', opciones: [['', 'Como el original', 'As original'], ['10', '+10 %', '+10%'], ['20', '+20 %', '+20%'], ['30', '+30 %', '+30%'], ['50', '+50 %', '+50%']], es: 'Niveles de los jefes', en: 'Boss levels', desc: ['Si la ROM tiene los niveles de los entrenadores subidos (con el randomizer o con «Dificultad»): el nivel máximo, la barra de EXP, los equipos y el riesgo usan el nivel ajustado.', 'If the ROM has trainer levels raised (by the randomizer or by “Difficulty”): level caps, the EXP bar, teams and risk use the adjusted level.'] },
  { id: 'datosAleatorios', grupo: 'variantes', depende: 'randomlocke', es: 'Tipos, habilidades o movimientos aleatorizados', en: 'Types, abilities or moves randomized', desc: ['El riesgo y el asistente de combate salen de los datos de cada especie; con esto activado no se calculan (no serían fiables). Con una ROM del randomizer de Lockedex sí: usan los tipos, habilidades y movimientos de la ROM.', 'Risk and the battle assistant come from species data; with this on they are not calculated (they would be wrong). With a ROM from the Lockedex randomizer they are: they use the ROM types, abilities and moves.'] }
]

// ROM con niveles de jefes cambiados (Randomlocke o dificultad): factor y ajuste de un nivel o de un equipo de jefe
export const factorNiveles = (reglas) => (+reglas?.nivelesJefes ? 1 + +reglas.nivelesJefes / 100 : 1)
export const ajustarNivel = (n, reglas) => {
  const f = factorNiveles(reglas)
  if (f === 1 || n == null || n === '' || isNaN(+n)) return n
  return Math.min(100, Math.round(+n * f))
}
export const ajustarEquipoJefe = (pokemon, reglas) =>
  factorNiveles(reglas) === 1
    ? pokemon
    : (pokemon || []).map((p) => (/^[+-]/.test('' + p?.level) || isNaN(parseInt(p?.level, 10)) ? p : { ...p, level: '' + ajustarNivel(parseInt(p.level, 10), reglas) }))
// Nivel máximo del Nuzlocke desde un jefe (posición `desde` en resumen.jefes): el del próximo líder de
// gimnasio. Si lo próximo es la Liga, según la regla capLiga: el del Campeón (por defecto), la media de
// los niveles máximos del Alto Mando y el Campeón, o el de cada combate. Ajustado al Randomlocke.
// Devuelve { nivel, fuente, modo } (fuente = el jefe del que sale; en la media, el Campeón) o null.
export const capTramo = (lista = [], desde, liga, reglas) => {
  if (desde < 0 || !liga) return null
  const sig = lista.slice(desde).find((j) => j.group === 'gym-leader' || j.group === 'elite-four')
  if (!sig) return null
  const max = (j) => nivelMaximo(liga[j.value])
  if (sig.group === 'gym-leader') {
    const nivel = ajustarNivel(max(sig), reglas)
    return nivel ? { nivel, fuente: sig, modo: 'gimnasio' } : null
  }
  // La Liga: el Alto Mando entre el gimnasio de antes y el de después (en HGSS sigue Kanto)
  const pos = lista.indexOf(sig)
  let a = pos
  let b = pos
  while (a > 0 && lista[a - 1].group !== 'gym-leader') a--
  while (b < lista.length - 1 && lista[b + 1].group !== 'gym-leader') b++
  const bloque = lista.slice(a, b + 1).filter((j) => j.group === 'elite-four')
  // El Campeón: c, ch2, ec, ca, cn, champ_c… (los del Alto Mando empiezan por e). Algunos hacks tienen
  // varias Ligas seguidas (Glazed: Tunod y Johto): vale la del primer Campeón que queda por delante
  const campeones = bloque.filter((j) => /^(c|ec)/i.test(String(j.value)))
  const campeon = campeones.find((j) => lista.indexOf(j) >= pos) || campeones[campeones.length - 1] || bloque[bloque.length - 1]
  const ci = bloque.indexOf(campeon)
  const anterior = campeones.filter((j) => bloque.indexOf(j) < ci).pop()
  const miembros = bloque.slice(anterior ? bloque.indexOf(anterior) + 1 : 0, ci + 1)
  const modo = ['media', 'cada'].includes(reglas?.capLiga) ? reglas.capLiga : 'campeon'
  let nivel = null
  let fuente = campeon
  if (modo === 'cada') {
    nivel = max(sig)
    fuente = sig
  } else if (modo === 'media') {
    const niveles = miembros.map(max).filter((n) => n != null)
    nivel = niveles.length ? Math.round(niveles.reduce((x, y) => x + y, 0) / niveles.length) : null
  } else nivel = max(campeon)
  nivel = ajustarNivel(nivel, reglas)
  return nivel ? { nivel, fuente, modo } : null
}
export const posicionJefe = (lista = [], valor) => lista.findIndex((j) => String(j.value) === String(valor))

// Texto de dónde sale el nivel máximo (para los títulos), o '' si es el del propio jefe
export const origenCap = (c, valorJefe, esp = es()) => {
  if (!c) return ''
  if (c.modo === 'media') return esp ? 'Media de los niveles máximos de la Liga' : 'League level cap average'
  if (String(c.fuente?.value) === String(valorJefe)) return ''
  const nombre = nombreJefe(c.fuente, { es: esp, traducir: traducirNombre })
  if (c.modo === 'campeon') return (esp ? 'Nivel máximo del Campeón: ' : "Champion's level cap: ") + nombre
  if (c.modo === 'cada') return (esp ? 'Nivel máximo de: ' : 'Level cap of: ') + nombre
  return (esp ? 'Nivel máximo del próximo gimnasio: ' : 'Level cap of the next gym: ') + traducirNombre(c.fuente.name)
}

// El del combate contra un jefe. Es el que usan el asistente, el VS y «Equilibrar equipo». null si no se sabe.
export const capDelCombate = async (partida, resumen, valorJefe) => {
  const lista = resumen?.jefes || []
  const desde = posicionJefe(lista, valorJefe)
  if (desde < 0) return null
  const liga = await cargarLiga(partida.juego, partida.datos?.__starter || 'fire')
  return capTramo(lista, desde, liga, leerReglas(partida.id))?.nivel || null
}

// Con tipos, habilidades o movimientos aleatorizados, los cálculos con datos de las especies no valen… salvo
// que la ROM sea del randomizer de Lockedex: su registro dice cómo es cada especie (random/datosRun.js)
export const sinCalculos = (reglas, partidaId = null) => !!(reglas?.randomlocke && reglas?.datosAleatorios) && !datosRun(partidaId)

export const GRUPOS_REGLAS = {
  clausulas: ['Cláusulas', 'Clauses'],
  dificultad: ['Dificultad', 'Difficulty'],
  variantes: ['Variantes', 'Variants']
}

export const PLANTILLAS = {
  clasico: {
    es: 'Nuzlocke clásico',
    en: 'Classic Nuzlocke',
    reglas: { regalos: true, variocolor: true, estaticos: true, gameover: true, primerRival: true },
    // Ajustes de la app: índice → valor (1 sugerencias, 2 repetidos, 3 niveles máx., 0 muerte permanente)
    ajustes: { 2: '1' }
  },
  hardcore: {
    es: 'Hardcore',
    en: 'Hardcore',
    reglas: { regalos: false, variocolor: true, estaticos: false, nivelMax: true, sinObjetos: '0', set: true, gameover: true, primerRival: true },
    ajustes: { 0: '1', 2: '2', 3: '3', 6: '1' }
  },
  extremo: {
    es: 'Extremo (10 vidas)',
    en: 'Extreme (10 lives)',
    reglas: { regalos: true, variocolor: true, vidas: '10', nivelMax: true, sinObjetos: '0', primerRival: true },
    ajustes: { 2: '1', 3: '3' }
  },
  randomlocke: {
    es: 'Randomlocke',
    en: 'Randomlocke',
    reglas: { regalos: true, variocolor: true, gameover: true, randomlocke: true, entrenadoresAleatorios: true, primerRival: true },
    // 8 = «Sin spoilers» (nivel 1): salvajes de cada ruta y equipos de entrenadores ocultos hasta que los veas en el juego
    ajustes: { 1: '0', 3: '3', 8: '1' }
  },
  libre: {
    es: 'A mi manera',
    en: 'My own rules',
    reglas: {},
    ajustes: {}
  }
}

export const leerReglas = (id) => {
  if (typeof window === 'undefined' || !id) return {}
  try {
    const r = JSON.parse(localStorage.getItem(clave(id)) || '{}') || {}
    // «Sin objetos en combate» era un sí/no: ahora es «Objetos en combate» con límite (true = prohibidos)
    if (r.sinObjetos === true) r.sinObjetos = '0'
    // Si la ROM de la run es de Lockedex, ella manda: los niveles de los jefes y las evoluciones sin intercambiar se
    // leen de los ajustes con los que se hizo (la ROM aleatoria o la de «Dificultad»), y no de una regla aparte que
    // pudiera contradecirla. El editor de reglas tampoco las pide en ese caso (Reglas.svelte, «sinPedir»)
    try {
      const rom = JSON.parse(localStorage.getItem(`lockedex.random.${id}`) || 'null')
      const dif = JSON.parse(localStorage.getItem(`lockedex.mejoras.${id}`) || 'null')?.dificultad
      const ent = (rom || dif)?.ajustes?.entrenadores
      if (ent) r.nivelesJefes = +ent.subirNivel > 0 ? String(+ent.subirNivel) : ''
      // «Evoluciones fáciles» ya cambió las evoluciones en la ROM: la regla del .sav sobra
      if (romYaEvoluciona(rom)) r.evoIntercambio = ''
    } catch {}
    return r
  } catch {
    return {}
  }
}

/**
 * ¿La ROM ya trae todo lo que haría la regla del .sav? Las ROM de DS anteriores a la 1.70.0 dejaban a Feebas pidiendo
 * belleza: en esas la regla sigue disponible, que es su única salida sin rehacer la ROM
 */
export const romYaEvoluciona = (rom) =>
  !!rom?.ajustes?.evoluciones?.imposibles && !(rom.formato === 'nds' && !(rom.evoluciones || []).some((e) => e.de === 'feebas'))

export const guardarReglas = (id, reglas) => {
  localStorage.setItem(clave(id), JSON.stringify(reglas))
  // para lo que ya está abierto (la ficha del .sav mira la regla de evoluciones por intercambio)
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('lx:reglas', { detail: { id } }))
}

export const aplicarAjustes = (ajustes = '', plantilla) => {
  const lista = (ajustes || '').split('')
  for (const [i, v] of Object.entries(PLANTILLAS[plantilla]?.ajustes || {})) lista[+i] = v
  return lista.map((x) => (x === undefined ? '0' : x)).join('')
}

// Recordatorios cortos para el asistente de combate
export const limiteObjetos = (reglas) => (reglas?.sinObjetos === true || reglas?.sinObjetos === '0' ? 0 : +reglas?.sinObjetos || null)
export const recordatorios = (reglas) =>
  [
    limiteObjetos(reglas) === 0 && (es() ? 'Sin objetos en combate' : 'No items in battle'),
    limiteObjetos(reglas) > 0 && (es() ? `Máx. ${limiteObjetos(reglas)} objeto${limiteObjetos(reglas) > 1 ? 's' : ''} por combate` : `Max ${limiteObjetos(reglas)} item${limiteObjetos(reglas) > 1 ? 's' : ''} per battle`),
    reglas.set && (es() ? 'Modo Set' : 'Set mode'),
    reglas.wedlocke && (es() ? 'Wedlocke: de cada pareja solo combate uno' : 'Wedlocke: only one of each pair fights'),
    reglas.nivelMax && (es() ? 'Nivel máximo obligatorio' : 'Hard level caps'),
    reglas.sacrificio && (es() ? 'Sacrificio tras cada medalla' : 'Sacrifice after each badge'),
    reglas.ruleta && (es() ? `Ruleta de premio por medalla${reglas.ruletaCruel ? ' (cruel)' : ''}` : `Badge prize wheel${reglas.ruletaCruel ? ' (cruel)' : ''}`)
  ].filter(Boolean)

// Comprueba la run contra sus reglas y devuelve avisos
export const comprobarReglas = async ({ partida, resumen, liga, pokedex }) => {
  const reglas = leerReglas(partida?.id)
  const avisos = []
  if (!partida || !resumen) return avisos

  if (reglas.gameover && resumen.muertos.length && !resumen.vivos.length) {
    avisos.push({
      nivel: 'error',
      texto: es()
        ? 'Game over: no te queda ningún Pokémon vivo. Puedes empezar un nuevo intento desde el menú de la partida.'
        : 'Game over: no Pokémon left alive. Start a new attempt from the run menu.'
    })
  }

  // Egglocke / Wonderlocke: capturas que aún no se han cambiado
  if (reglas.egglocke || reglas.wonderlocke) {
    // la misma cuenta que la Caja (pendienteDeCambio de cambios.js): sin el inicial y sin los ya marcados
    // como salidos del huevo (sin importar cambios.js, que importa este archivo)
    const pend = Object.entries(partida.datos || {}).filter(
      ([k, e]) => !k.startsWith('__') && e && typeof e === 'object' && e.pokemon && [1, 6].includes(+e.status) && !e.cambio && k !== 'Starter' && e.location !== 'Starter'
    )
    if (pend.length)
      avisos.push({
        nivel: 'info',
        lugares: pend.map(([k]) => k),
        texto: reglas.egglocke
          ? es()
            ? `${pend.length} ${pend.length > 1 ? 'huevos sin abrir' : 'huevo sin abrir'}: apunta qué ha salido en la Caja (detalle del PC).`
            : `${pend.length} unhatched egg${pend.length > 1 ? 's' : ''}: log what hatched in the Box (PC detail).`
          : es()
          ? `${pend.length} ${pend.length > 1 ? 'capturas' : 'captura'} sin mandar por Intercambio Prodigioso: apunta qué te ha llegado en la Caja.`
          : `${pend.length} catch${pend.length > 1 ? 'es' : ''} not Wonder Traded yet: log what you got in the Box.`
      })
  }

  if (reglas.nivelMax && resumen.siguienteJefe && liga) {
    const cap = capTramo(resumen.jefes, posicionJefe(resumen.jefes, resumen.siguienteJefe.value), liga, reglas)?.nivel
    let sav = null
    try {
      sav = JSON.parse(localStorage.getItem(claveSav(partida.id)) || 'null')
    } catch {}
    if (cap && sav?.equipo?.length) {
      const pasados = sav.equipo.filter((p) => p.nivel > cap)
      if (pasados.length)
        avisos.push({
          nivel: 'error',
          texto: es()
            ? `Nivel máximo ${cap} (${nombreJefe(resumen.siguienteJefe, { traducir: traducirNombre })}): ${pasados.map((p) => `${p.mote} (Nv. ${p.nivel})`).join(', ')} lo ${pasados.length > 1 ? 'superan' : 'supera'}.`
            : `Level cap ${cap} (${nombreJefe(resumen.siguienteJefe, { es: false })}): ${pasados.map((p) => `${p.mote} (Lv. ${p.nivel})`).join(', ')} over the cap.`
        })
    } else if (cap && !sav) {
      avisos.push({
        nivel: 'info',
        texto: es()
          ? `Nivel máximo ${cap} para ${nombreJefe(resumen.siguienteJefe, { traducir: traducirNombre })}. Importa tu .sav para que Lockedex vigile los niveles.`
          : `Level cap ${cap} for ${nombreJefe(resumen.siguienteJefe, { es: false })}. Import your .sav so Lockedex can watch levels.`
      })
    }
  }

  const capturados = resumen.encuentros.filter((e) => [1, 2, 3, 5, 6].includes(+e.status))

  if (reglas.sinLegendarios) {
    const esp = await especies()
    for (const e of capturados) {
      if (esp[clavePokemon(e.pokemon, esp)]?.l)
        avisos.push({
          nivel: 'aviso',
          lugares: [e.lugar],
          texto: es() ? `${e.lugar}: ${e.nickname || e.pokemon} es legendario o singular.` : `${e.lugar}: ${e.nickname || e.pokemon} is legendary or mythical.`
        })
    }
  }

  if (reglas.monotipo && pokedex) {
    for (const e of capturados) {
      const tipos = pokedex[norm(e.pokemon)]?.types || []
      if (tipos.length && !tipos.includes(reglas.monotipo))
        avisos.push({
          nivel: 'aviso',
          lugares: [e.lugar],
          texto: es()
            ? `${e.lugar}: ${e.nickname || e.pokemon} no es de tipo ${reglas.monotipo} (monotipo).`
            : `${e.lugar}: ${e.nickname || e.pokemon} is not ${reglas.monotipo} type (monotype).`
        })
    }
  }

  // Cláusula de especie: dos capturas de la misma línea evolutiva
  if (reglas.especie && pokedex) {
    const porLinea = {}
    for (const e of capturados) {
      const p = pokedex[norm(e.pokemon)]
      const linea = p?.evoline || p?.alias || norm(e.pokemon)
      ;(porLinea[linea] ||= []).push(e)
    }
    for (const lista of Object.values(porLinea))
      if (lista.length > 1)
        avisos.push({
          nivel: 'aviso',
          lugares: lista.map((e) => e.lugar),
          texto: es()
            ? `Cláusula de especie: ${lista.map((e) => `${e.nickname || e.pokemon} (${e.lugar})`).join(' y ')} son de la misma línea evolutiva.`
            : `Species clause: ${lista.map((e) => `${e.nickname || e.pokemon} (${e.lugar})`).join(' and ')} share an evolution line.`
        })
  }

  // Segundo encuentro en una zona: las filas extra («<lugar> · extra / variocolor / estático») solo valen
  // con su cláusula y si de verdad son un regalo, un shiny o un estático
  for (const e of capturados) {
    const m = String(e.lugar).match(/^(.*) · (extra|variocolor|estático)$/)
    if (!m) continue
    const [, base, tipo] = m
    const deLaZona = resumen.encuentros.filter((x) => traducirNombre(String(x.lugar)) === base || x.lugar === base)
    const nombre = e.nickname || e.pokemon
    let motivo = null
    if (tipo === 'extra') {
      if (!reglas.regalos) motivo = es() ? 'sin la cláusula de regalos' : 'without the gift clause'
      else if (+e.status !== 2 && !deLaZona.some((x) => +x.status === 2)) motivo = es() ? 'y ninguno de los dos es un regalo' : 'and neither is a gift'
    } else if (tipo === 'variocolor') {
      if (+e.status !== 6) motivo = es() ? 'por la cláusula variocolor, pero no está marcado como shiny' : 'under the shiny clause, but it is not marked shiny'
    } else if (!reglas.estaticos) motivo = es() ? 'sin la regla de estáticos aparte' : 'without the static clause'
    if (motivo)
      avisos.push({
        nivel: 'aviso',
        lugares: [e.lugar],
        texto: es() ? `Segundo encuentro en ${base} (${nombre}) ${motivo}.` : `Second encounter in ${base} (${nombre}) ${motivo}.`
      })
  }

  // Wedlocke: los del equipo sin pareja y los que se han quedado sin ella porque su pareja cayó
  if (reglas.wedlocke) {
    const parejas = leerParejas(partida.id)
    const VIVOS = [1, 2, 3, 6]
    const porLugar = Object.fromEntries(resumen.encuentros.map((e) => [e.lugar, e]))
    const nombre = (e) => e.nickname || e.pokemon
    const equipo = (partida.datos?.__team || []).map((l) => porLugar[l]).filter((e) => e && VIVOS.includes(+e.status))
    const solos = equipo.filter((e) => !parejaDe(parejas, e.lugar))
    if (solos.length)
      avisos.push({
        nivel: 'info',
        texto: es()
          ? `Wedlocke: ${solos.map(nombre).join(', ')} ${solos.length > 1 ? 'no tienen' : 'no tiene'} pareja (se elige en la Caja, en el detalle de cada Pokémon).`
          : `Wedlocke: ${solos.map(nombre).join(', ')} ${solos.length > 1 ? 'have' : 'has'} no partner (set it in the Box, in each Pokémon's details).`
      })
    for (const [a, b] of parejas) {
      const ea = porLugar[a], eb = porLugar[b]
      if (!ea || !eb) continue
      const [vivo, caido] = +ea.status === 5 && VIVOS.includes(+eb.status) ? [eb, ea] : +eb.status === 5 && VIVOS.includes(+ea.status) ? [ea, eb] : []
      if (vivo)
        avisos.push({
          nivel: 'info',
          texto: es()
            ? `Wedlocke: ${nombre(vivo)} se ha quedado sin pareja (${nombre(caido)} cayó). Puede emparejarse de nuevo en la Caja.`
            : `Wedlocke: ${nombre(vivo)} lost their partner (${nombre(caido)} fainted). They can pair up again in the Box.`
        })
    }
  }

  // Cláusula de regalos: recordar que el regalo no gasta el encuentro de la zona
  if (reglas.regalos) {
    const regalos = resumen.encuentros.filter((e) => +e.status === 2)
    // las filas extra se llaman «<lugar> · extra» (ver nombreExtra en pokemon-selector)
    const lugares = resumen.encuentros.map((e) => traducirNombre(String(e.lugar)))
    for (const e of regalos) {
      const base = traducirNombre(String(e.lugar))
      const tieneExtra = lugares.some((l) => l.startsWith(base + ' · '))
      if (!tieneExtra)
        avisos.push({
          nivel: 'info',
          texto: es()
            ? `${e.lugar}: ${e.nickname || e.pokemon} es un regalo, así que aún puedes tener tu encuentro de la zona (menú de la fila → «Encuentro extra»).`
            : `${e.lugar}: ${e.nickname || e.pokemon} is a gift, so you still get the area's encounter (row menu → «Extra encounter»).`
        })
    }
  }

  return avisos
}
