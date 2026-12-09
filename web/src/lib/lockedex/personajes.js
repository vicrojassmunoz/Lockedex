// Quién desbloquea a cada personaje de la foto de perfil (avatares.js).
// El diseño, juego a juego, está en .claude/docs/PERSONAJES.md: aquí solo se aplica.
//
// Cada entrada de PERSONAJES es { acceso, ... }:
//   libre      siempre disponible (protagonistas y los dúos, que quedan fuera del sistema)
//   monotipo   ganar la Liga con la regla Monotipo = `tipo`, en un juego de una de las `regiones`
//   liga       ganar la Liga en una de las `regiones` (los rivales)
//   sinbajas   ganar la Liga en esa región sin ninguna baja (Campeones: Cynthia, Alder, Iris)
//   dosjuegos  una Liga ganada en cada uno de los dos grupos de juegos (Ghetsis)
//   reto       reto propio que aún no se comprueba (Aqua, Magma, Rocket, Galactic, Genlocke…)
//   equipo     terminar una Liga con alguno de esos Pokémon en el equipo (oculto: no se dice cuál hasta conseguirlo)
//   suelto     sin logro asignado todavía
//   reservado  solo para su dueño: necesita cuentas (Eusine)
//   fuera      no sale en el selector (dúos y variantes repetidas; se decidirá qué hacer con ellos)
// Los `reto` y `suelto` salen bloqueados con «Próximamente»: aún no se pueden conseguir. El personaje que
// ya tienes puesto siempre se conserva (lo decide el Perfil), así que al publicar nadie pierde su foto.
import Games from '$lib/data/games.json'

const libre = () => ({ acceso: 'libre' })
const lider = (tipo, regiones) => ({ acceso: 'monotipo', tipo, regiones })
const rival = (regiones) => ({ acceso: 'liga', regiones })
const campeon = (region) => ({ acceso: 'sinbajas', regiones: [region] })
const reto = (es, en) => ({ acceso: 'reto', texto: [es, en] })
const suelto = () => ({ acceso: 'suelto' })
const fuera = () => ({ acceso: 'fuera' })
const equipo = (especies) => ({ acceso: 'equipo', especies, oculto: true })
const EEVEE = ['eevee', 'vaporeon', 'jolteon', 'flareon', 'espeon', 'umbreon', 'leafeon', 'glaceon', 'sylveon']
const DRATINI = ['dratini', 'dragonair', 'dragonite']

const KANTO = ['kanto', 'johto'] // los líderes de Kanto también se pueden ganar en Oro/Plata/HGSS
const JOHTO = ['johto']
const HOENN = ['hoenn']
const SINNOH = ['sinnoh']
const TESELIA = ['unova']

const ROCKET = reto(
  'Un Pokémon típico de Rocket en tu Salón de la Fama (y con 6, Giovanni)',
  'A typical Rocket Pokémon in your Hall of Fame (and with 6, Giovanni)'
)
const GALACTIC = reto('Un Pokémon típico de Galactic en tu Salón de la Fama', 'A typical Galactic Pokémon in your Hall of Fame')

export const PERSONAJES = {
  // Kanto (FRLG)
  'frlg-agatha': lider('ghost', KANTO),
  'frlg-blaine': lider('fire', KANTO),
  'frlg-blue-1': fuera(),
  'frlg-blue-2': fuera(),
  'frlg-blue-3': rival(KANTO),
  'frlg-brock': lider('rock', KANTO),
  'frlg-bruno': lider('fighting', KANTO),
  'frlg-erika': lider('grass', KANTO),
  'frlg-giovanni': ROCKET,
  'frlg-jessiejames': fuera(),
  'frlg-koga': lider('poison', KANTO),
  'frlg-lance': lider('dragon', KANTO),
  'frlg-lorelei': lider('ice', KANTO),
  'frlg-misty': lider('water', KANTO),
  'frlg-sabrina': lider('psychic', KANTO),
  'frlg-surge': lider('electric', KANTO),
  // Johto (y Kanto en Oro/Plata)
  'gs-archer': ROCKET,
  'gs-ariana': ROCKET,
  'gs-petrel': ROCKET,
  'gs-proton': ROCKET,
  'gs-blaine2': lider('fire', KANTO),
  'gs-blue': rival(KANTO),
  'gs-brock2': lider('rock', KANTO),
  'gs-bruno': lider('fighting', KANTO),
  'gs-bugsy': lider('bug', JOHTO),
  'gs-chuck': lider('fighting', JOHTO),
  'gs-clair': lider('dragon', JOHTO),
  'gs-elderli': equipo(DRATINI), // el Anciano Li: una Liga con Dratini, Dragonair o Dragonite
  'gs-erika2': lider('grass', KANTO),
  'gs-eusine': { acceso: 'reservado' },
  'gs-falkner': lider('flying', JOHTO),
  'gs-janine': lider('poison', JOHTO),
  'gs-jasmine': lider('steel', JOHTO),
  'gs-karen': lider('dark', JOHTO),
  'gs-kimono': equipo(EEVEE), // la Chica Kimono: una Liga con una eeveelución
  'gs-koga': lider('poison', KANTO),
  'gs-lance': lider('dragon', KANTO),
  'gs-misty2': lider('water', KANTO),
  'gs-morty': lider('ghost', JOHTO),
  'gs-pryce': lider('ice', JOHTO),
  'gs-red': reto('Pásate Kanto en la dificultad más alta de Lockedex', 'Beat Kanto on Lockedex’s hardest difficulty'),
  'gs-sabrina2': lider('psychic', KANTO),
  'gs-silver': rival(JOHTO),
  'gs-surge2': lider('electric', KANTO),
  'gs-whitney': lider('normal', JOHTO),
  'gs-will': lider('psychic', JOHTO),
  // Hoenn
  'rs-aarune': suelto(),
  'rs-archie': reto('Termina la Liga con tu inicial de agua vivo', 'Finish the League with your Water starter alive'),
  'rs-maxie': reto('Termina la Liga con tu inicial de fuego vivo', 'Finish the League with your Fire starter alive'),
  'rs-brawly': lider('fighting', HOENN),
  'rs-brendan': libre(),
  'rs-courtney': reto('Empieza una run con el inicial de fuego', 'Start a run with the Fire starter'),
  'rs-tabitha': reto('Empieza una run con el inicial de fuego', 'Start a run with the Fire starter'),
  'rs-matt': reto('Empieza una run con el inicial de agua', 'Start a run with the Water starter'),
  'rs-shelly': reto('Empieza una run con el inicial de agua', 'Start a run with the Water starter'),
  'rs-drake': lider('dragon', HOENN),
  'rs-flannery': lider('fire', HOENN),
  'rs-glacia': lider('ice', HOENN),
  'rs-juan': lider('water', HOENN),
  'rs-wallace': lider('water', HOENN),
  'rs-maxie-courtney': fuera(),
  'rs-maxie-tabitha': fuera(),
  'rs-tabitha-courtney': fuera(),
  'rs-tate-liza': fuera(),
  'rs-may': libre(),
  'rs-norman': lider('normal', HOENN),
  'rs-phoebe': lider('ghost', HOENN),
  'rs-roxanne': lider('rock', HOENN),
  'rs-sidney': lider('dark', HOENN),
  'rs-steven': lider('steel', HOENN),
  'rs-wally': rival(HOENN),
  'rs-wattson': lider('electric', HOENN),
  'rs-winona': lider('flying', HOENN),
  // Sinnoh
  'dp-aaron': lider('bug', SINNOH),
  'dp-barry': rival(SINNOH),
  'dp-bertha': lider('ground', SINNOH),
  'dp-byron': lider('steel', SINNOH),
  'dp-candice': lider('ice', SINNOH),
  'dp-cheryl': suelto(),
  'dp-cynthia': campeon('sinnoh'),
  'dp-cyrus': GALACTIC,
  'dp-dahlia': suelto(),
  'dp-darach': suelto(),
  'dp-dawn': libre(),
  'dp-fantina': lider('ghost', SINNOH),
  'dp-flint': lider('fire', SINNOH),
  'dp-gardenia': lider('grass', SINNOH),
  'dp-jupiter': GALACTIC,
  'dp-lucas': libre(),
  'dp-lucian': lider('psychic', SINNOH),
  'dp-marley': suelto(),
  'dp-mars': GALACTIC,
  'dp-mars-jupiter': fuera(),
  'dp-maylene': lider('fighting', SINNOH),
  'dp-mira': suelto(),
  'dp-riley': suelto(),
  'dp-roark': lider('rock', SINNOH),
  'dp-saturn': GALACTIC,
  'dp-volkner': lider('electric', SINNOH),
  'dp-wake': lider('water', SINNOH),
  // Teselia
  'blwh-alder': campeon('unova'),
  'blwh-bianca': rival(TESELIA),
  'blwh-brycen': lider('ice', TESELIA),
  'blwh-burgh': lider('bug', TESELIA),
  'blwh-caitlin': lider('psychic', TESELIA),
  'blwh-ccc': suelto(),
  'blwh-charles': suelto(),
  'blwh-cheren': rival(TESELIA),
  'blwh-cheren-boss': lider('normal', TESELIA),
  'blwh-clay': lider('ground', TESELIA),
  'blwh-colress': suelto(),
  'blwh-drayden': lider('dragon', TESELIA),
  'blwh-elesa': lider('electric', TESELIA),
  'blwh-elesa-2': suelto(),
  'blwh-ghetsis': { acceso: 'dosjuegos' },
  'blwh-ghetsis-2': suelto(),
  'blwh-grimsley': lider('dark', TESELIA),
  'blwh-hugh': rival(TESELIA),
  'blwh-ingo-emmet': fuera(),
  'blwh-iris': lider('dragon', TESELIA),
  'blwh-iris-champion': campeon('unova'),
  'blwh-lenora': lider('normal', TESELIA),
  'blwh-marlon': lider('water', TESELIA),
  'blwh-marshal': lider('fighting', TESELIA),
  'blwh-n-2': reto('Pásate un Genlocke', 'Beat a Genlocke'),
  'blwh-rood': suelto(),
  'blwh-roxie': lider('poison', TESELIA),
  'blwh-shadow': suelto(),
  'blwh-shauntal': lider('ghost', TESELIA),
  'blwh-skyla': lider('flying', TESELIA),
  'blwh-zinzolin': suelto()
}

// Ghetsis: una Liga en Negro/Blanco (con sus hacks) y otra en Negro 2/Blanco 2
const GRUPOS_GHETSIS = [
  ['bl', 'wh', 'blaze', 'volt'],
  ['bl2', 'wh2', 'blazevolt2']
]

const TIPOS = {
  normal: ['Normal', 'Normal'], fire: ['Fuego', 'Fire'], water: ['Agua', 'Water'], electric: ['Eléctrico', 'Electric'],
  grass: ['Planta', 'Grass'], ice: ['Hielo', 'Ice'], fighting: ['Lucha', 'Fighting'], poison: ['Veneno', 'Poison'],
  ground: ['Tierra', 'Ground'], flying: ['Volador', 'Flying'], psychic: ['Psíquico', 'Psychic'], bug: ['Bicho', 'Bug'],
  rock: ['Roca', 'Rock'], ghost: ['Fantasma', 'Ghost'], dragon: ['Dragón', 'Dragon'], dark: ['Siniestro', 'Dark'],
  steel: ['Acero', 'Steel'], fairy: ['Hada', 'Fairy']
}
const REGIONES = { kanto: ['Kanto', 'Kanto'], johto: ['Johto', 'Johto'], hoenn: ['Hoenn', 'Hoenn'], sinnoh: ['Sinnoh', 'Sinnoh'], unova: ['Teselia', 'Unova'] }

// Tipo del personaje (si su regla es un monotipo) y su nombre, para la cabecera de la carta
export const tipoDe = (id) => (PERSONAJES[skinsDe(id)[0]] || PERSONAJES[id] || {}).tipo || null
export const nombreTipo = (tipo, es = true) => TIPOS[tipo]?.[es ? 0 : 1] || ''

// ¿Cuál es el trabajo del jugador para desbloquearlo? Texto para el cartel del selector.
export const textoAcceso = (id, es = true) => {
  const p = PERSONAJES[id]
  const i = es ? 0 : 1
  if (!p || p.acceso === 'libre') return es ? 'Disponible desde el principio' : 'Available from the start'
  const donde = (p.regiones || []).map((r) => REGIONES[r]?.[i] || r).join(es ? ' o ' : ' or ')
  switch (p.acceso) {
    case 'monotipo':
      return es
        ? `Gana la Liga en ${donde} con una run Monotipo de tipo ${TIPOS[p.tipo]?.[0] || p.tipo}`
        : `Win the League in ${donde} with a ${TIPOS[p.tipo]?.[1] || p.tipo}-type Monotype run`
    case 'liga':
      return es ? `Gana la Liga en ${donde}` : `Win the League in ${donde}`
    case 'sinbajas':
      return es ? `Gana la Liga en ${donde} sin ninguna baja` : `Win the League in ${donde} with no deaths`
    case 'dosjuegos':
      return es ? 'Gana una Liga en Negro/Blanco y otra en Negro 2/Blanco 2' : 'Win a League in Black/White and another in Black 2/White 2'
    case 'reto':
      return p.texto[i]
    case 'equipo':
      return es ? 'Personaje oculto' : 'Hidden character'
    case 'reservado':
      return es ? 'Personaje reservado' : 'Reserved character'
    default:
      return es ? 'Aún sin logro asignado' : 'No achievement assigned yet'
  }
}

// `partidas`: una por run, con { juego, campeon, monotipo, bajas } (lo monta perfilDatos.js).
const regionDe = (juego) => Games[juego]?.region
const ligasEn = (partidas, regiones) => partidas.filter((r) => r.campeon && regiones.includes(regionDe(r.juego)))

// { ok: puede usarlo, pendiente: aún no se comprueba (se deja libre), texto }
export const estadoPersonaje = (id, partidas = [], es = true) => {
  const p = PERSONAJES[id]
  const texto = textoAcceso(id, es)
  if (!p || p.acceso === 'libre') return { ok: true, pendiente: false, texto }
  if (p.acceso === 'reto' || p.acceso === 'suelto' || p.acceso === 'fuera') return { ok: false, pendiente: true, texto: es ? `${texto} (próximamente)` : `${texto} (coming soon)` }
  if (p.acceso === 'equipo') {
    const ok = partidas.some((r) => r.campeon && (r.equipo || []).some((e) => p.especies.includes(e)))
    return { ok, pendiente: false, oculto: !ok, texto: ok ? (es ? 'Conseguido: una Liga con el Pokémon adecuado' : 'Unlocked: a League with the right Pokémon') : es ? 'Personaje oculto: descúbrelo jugando' : 'Hidden character: find out by playing' }
  }  let ok = false
  if (p.acceso === 'reservado') ok = false
  else if (p.acceso === 'liga') ok = ligasEn(partidas, p.regiones).length > 0
  else if (p.acceso === 'monotipo') ok = ligasEn(partidas, p.regiones).some((r) => r.monotipo === p.tipo)
  else if (p.acceso === 'sinbajas') ok = ligasEn(partidas, p.regiones).some((r) => r.bajas === 0)
  else if (p.acceso === 'dosjuegos') ok = GRUPOS_GHETSIS.every((g) => partidas.some((r) => r.campeon && g.includes(r.juego)))
  return { ok, pendiente: false, texto }
}

// Grupo con el que el selector del Perfil agrupa a los personajes (null = no sale)
const PROTAGONISTAS = ['rs-brendan', 'rs-may', 'dp-lucas', 'dp-dawn']
const ALTO_MANDO = [
  'frlg-agatha', 'frlg-bruno', 'frlg-lorelei', 'frlg-lance', 'gs-bruno', 'gs-karen', 'gs-lance', 'gs-will',
  'rs-sidney', 'rs-phoebe', 'rs-glacia', 'rs-drake', 'rs-steven', 'dp-aaron', 'dp-bertha', 'dp-flint', 'dp-lucian',
  'blwh-shauntal', 'blwh-grimsley', 'blwh-caitlin', 'blwh-marshal'
]
const EQUIPOS = [
  'frlg-giovanni', 'gs-archer', 'gs-ariana', 'gs-petrel', 'gs-proton', 'rs-archie', 'rs-maxie', 'rs-courtney',
  'rs-tabitha', 'rs-matt', 'rs-shelly', 'dp-cyrus', 'dp-jupiter', 'dp-mars', 'dp-saturn', 'blwh-ghetsis',
  'blwh-zinzolin', 'blwh-rood', 'blwh-shadow', 'blwh-colress'
]
// Skins: un mismo personaje con dos diseños (el de FRLG y el de Oro/Plata). El selector enseña una sola
// carta por personaje, con la primera de cada grupo como base, y las demás se eligen dentro de la carta.
// Todas las skins de un personaje comparten la regla de desbloqueo.
export const SKINS = [
  ['frlg-brock', 'gs-brock2'],
  ['frlg-misty', 'gs-misty2'],
  ['frlg-blue-3', 'gs-blue'],
  ['frlg-blaine', 'gs-blaine2'],
  ['frlg-erika', 'gs-erika2'],
  ['frlg-sabrina', 'gs-sabrina2'],
  ['frlg-surge', 'gs-surge2'],
  ['frlg-koga', 'gs-koga'],
  ['frlg-lance', 'gs-lance'],
  ['frlg-bruno', 'gs-bruno']
]
// Todas las skins del personaje al que pertenece `id` (si no tiene, solo él mismo)
export const skinsDe = (id) => SKINS.find((g) => g.includes(id)) || [id]
const esSkinExtra = (id) => SKINS.some((g) => g.indexOf(id) > 0)

export const categoriaDe = (id) => {
  const p = PERSONAJES[id]
  if (!p || p.acceso === 'fuera' || esSkinExtra(id)) return null
  if (PROTAGONISTAS.includes(id)) return 'protagonistas'
  if (p.acceso === 'sinbajas' || ALTO_MANDO.includes(id)) return 'altomando'
  if (p.acceso === 'liga') return 'rivales'
  if (EQUIPOS.includes(id)) return 'equipos'
  if (p.acceso === 'monotipo') return 'lideres'
  return 'otros'
}
export const CATEGORIAS = [
  ['protagonistas', 'Protagonistas', 'Protagonists'],
  ['lideres', 'Líderes de gimnasio', 'Gym Leaders'],
  ['altomando', 'Alto Mando y Campeones', 'Elite Four & Champions'],
  ['rivales', 'Rivales', 'Rivals'],
  ['equipos', 'Equipos malvados', 'Villain teams'],
  ['otros', 'Otros', 'Others']
]
