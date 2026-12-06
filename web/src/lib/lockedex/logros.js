// Motor de logros del Perfil.
// El catálogo es una lista de datos: cada logro dice cuánto lleva el jugador (`valor`) y cuánto
// hace falta (`meta`). Así el Perfil puede enseñar «37/100» y añadir logros sin tocar la página.
// `ctx` es un objeto plano con las estadísticas de todas las runs; lo monta el Perfil
// (perfil/+page.svelte) con lo que ya calculaba. Un logro nuevo solo necesita un campo más en `ctx`.

const CLAVE = 'lockedex.logros' // { <id>: fecha en ms de cuando se vio por primera vez conseguido }

// categoria: para agrupar en el Perfil más adelante (general, runs, capturas, jefes, reglas…)
// sprite: nombre en /lx/objetos. valor(ctx): número (los de sí/no devuelven 0 o 1). meta por defecto, 1.
export const CATALOGO = [
  { id: 'primeros-pasos', cat: 'runs', sprite: 'poke-ball', es: 'Primeros pasos', en: 'First steps', d: ['Empieza tu primera run', 'Start your first run'], valor: (c) => c.runs },
  { id: 'coleccionista', cat: 'jefes', sprite: 'medalla-trueno', es: 'Coleccionista', en: 'Collector', d: ['Consigue 8 medallas en total', 'Earn 8 badges in total'], valor: (c) => c.medallas, meta: 8 },
  { id: 'ocho-de-ocho', cat: 'jefes', sprite: 'pepita', es: 'Ocho de ocho', en: 'Full set', d: ['Todas las medallas de un juego en una misma run', 'All badges of a game in a single run'], valor: (c) => +c.todasMedallas },
  { id: 'campeon', cat: 'runs', sprite: 'champion-ribbon', es: 'Campeón', en: 'Champion', d: ['Completa una run', 'Complete a run'], valor: (c) => c.completadas },
  { id: 'intocable', cat: 'runs', sprite: 'master-ball', es: 'Intocable', en: 'Untouchable', d: ['Gana una run sin muertes', 'Win a run with no deaths'], valor: (c) => +c.sinMuertes },
  { id: 'cazajefes', cat: 'jefes', sprite: 'ataque-x', es: 'Cazajefes', en: 'Boss hunter', d: ['Vence a 25 jefes en total', 'Beat 25 bosses in total'], valor: (c) => c.jefesVencidos, meta: 25 },
  { id: 'equipo-completo', cat: 'capturas', sprite: 'super-ball', es: 'Equipo completo', en: 'Full party', d: ['Ten 6 Pokémon en el equipo de una run', 'Have 6 Pokémon in a run party'], valor: (c) => +c.equipoCompleto },
  { id: 'pokedex-andante', cat: 'capturas', sprite: 'pokedex', es: 'Pokédex andante', en: 'Walking Pokédex', d: ['Captura 100 Pokémon', 'Catch 100 Pokémon'], valor: (c) => c.capturas, meta: 100 },
  { id: 'brilla', cat: 'capturas', sprite: 'shiny-charm', es: '¡Brilla!', en: 'Shiny!', d: ['Encuentra un Pokémon variocolor', 'Find a shiny Pokémon'], valor: (c) => +c.variocolor },
  { id: 'trotamundos', cat: 'runs', sprite: 'mapa-pared', es: 'Trotamundos', en: 'Globetrotter', d: ['Juega en 3 juegos distintos', 'Play 3 different games'], valor: (c) => c.juegos, meta: 3 },
  { id: 'veterano', cat: 'runs', sprite: 'ultra-ball', es: 'Veterano', en: 'Veteran', d: ['Ten 5 runs', 'Have 5 runs'], valor: (c) => c.runs, meta: 5 },
  { id: 'a-la-suerte', cat: 'reglas', sprite: 'estuche-monedas', es: 'A la suerte', en: 'Luck of the draw', d: ['Juega una run Randomlocke', 'Play a Randomlocke run'], valor: (c) => +c.randomlocke },
  // Con menos de 20 capturas no cuenta: el valor es 0 hasta entonces
  { id: 'superviviente', cat: 'capturas', sprite: 'restaurar-todo', es: 'Superviviente', en: 'Survivor', d: ['80 % de supervivencia con 20 capturas o más', '80% survival with 20+ catches'], valor: (c) => +(c.capturas >= 20 && c.capturas - c.muertos >= c.capturas * 0.8) },
  { id: 'levantate', cat: 'runs', sprite: 'restaurar-todo', es: 'Levántate', en: 'Get back up', d: ['Pierde una run y empieza un nuevo intento', 'Lose a run and start a new attempt'], valor: (c) => +c.levantado },
  { id: 'cabezota', cat: 'runs', sprite: 'revivir', es: 'Cabezota', en: 'Stubborn', d: ['Suma 10 intentos', 'Reach 10 attempts'], valor: (c) => c.intentos, meta: 10 },
  // Ocultos: en el Perfil salen como «???» hasta conseguirlos (oculto: true)
  { id: 'a-la-primera', cat: 'runs', oculto: true, sprite: 'piedra-solar', es: 'A la primera', en: 'First try', d: ['Gana una Liga en tu primer intento', 'Win a League on your first attempt'], valor: (c) => +c.campeonPrimerIntento },
  { id: 'un-solo-tipo', cat: 'reglas', oculto: true, sprite: 'piedra-mistica', es: 'Un solo tipo', en: 'One type only', d: ['Gana una Liga con la regla Monotipo', 'Win a League with the Monotype rule'], valor: (c) => +c.monotipoCampeon },
  { id: 'sepulturero', cat: 'capturas', sprite: 'lapida', es: 'Sepulturero', en: 'Gravedigger', d: ['50 Pokémon en el cementerio', '50 Pokémon in the graveyard'], valor: (c) => c.muertos, meta: 50 }
]

const leerFechas = () => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) || '{}') || {}
  } catch {
    return {}
  }
}

// Evalúa el catálogo con las estadísticas. `progreso` va de 0 a 1 y `valor` se corta en la meta.
export const evaluarLogros = (ctx, es = true) => {
  const fechas = leerFechas()
  return CATALOGO.map((l) => {
    const meta = l.meta || 1
    const bruto = Math.max(0, Number(l.valor(ctx)) || 0)
    return {
      id: l.id,
      cat: l.cat,
      oculto: !!l.oculto,
      sprite: l.sprite,
      es: l.es,
      en: l.en,
      d: es ? l.d[0] : l.d[1],
      meta,
      valor: Math.min(bruto, meta),
      progreso: Math.min(bruto / meta, 1),
      ok: bruto >= meta,
      fecha: fechas[l.id] || null
    }
  })
}

// Apunta la fecha de los logros conseguidos que aún no la tienen y devuelve los que son nuevos.
// Se llama al abrir el Perfil y desde AvisoLogros.svelte: la fecha es la de la primera vez que Lockedex
// lo ve conseguido. Nunca se borra una fecha.
// La primera vez en una instalación (aún no existe CLAVE) los que ya estaban conseguidos se apuntan
// sin avisar: si no, al actualizar saltarían todos de golpe.
export const registrarLogros = (lista) => {
  const primera = localStorage.getItem(CLAVE) === null
  const fechas = leerFechas()
  const nuevos = []
  for (const l of lista) {
    if (l.ok && !fechas[l.id]) {
      fechas[l.id] = Date.now()
      nuevos.push(l.id)
      l.fecha = fechas[l.id]
    }
  }
  if (nuevos.length || primera) localStorage.setItem(CLAVE, JSON.stringify(fechas))
  if (nuevos.length && !primera) encolarAvisos(nuevos)
  return primera ? [] : nuevos
}

// Cola de avisos «¡Logro conseguido!» que AvisoLogros.svelte va enseñando de uno en uno.
// Va en localStorage porque la comprobación puede salir de otra ventana (la compacta).
const CLAVE_AVISOS = 'lockedex.logros.avisos'
const leerAvisos = () => {
  try {
    const a = JSON.parse(localStorage.getItem(CLAVE_AVISOS) || '[]')
    return Array.isArray(a) ? a : []
  } catch {
    return []
  }
}
const encolarAvisos = (ids) => {
  const cola = leerAvisos()
  for (const id of ids) if (!cola.includes(id)) cola.push(id)
  localStorage.setItem(CLAVE_AVISOS, JSON.stringify(cola))
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('lx:logros'))
}
export const siguienteAviso = () => {
  const cola = leerAvisos()
  const id = cola.shift()
  localStorage.setItem(CLAVE_AVISOS, JSON.stringify(cola))
  return id || null
}
