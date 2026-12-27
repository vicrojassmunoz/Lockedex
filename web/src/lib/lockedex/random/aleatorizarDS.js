// Randomizer de Diamante, Perla, Platino, HeartGold y SoulSilver (4.ª gen, NDS; lo propio de estos dos, en hgssDS.js). Trabaja sobre una copia de la ROM: desmonta los paquetes
// NARC que cambia (salvajes, entrenadores, estadísticas base, evoluciones), los vuelve a montar y monta la ROM
// con ellos (nds.js). Los iniciales se cambian en los dos overlays donde están (el que te los da y la
// animación del título); el maletín dibuja los suyos con números calculados en el código, así que ese trozo se
// cambia por un bucle que pide cada uno a la función que da el elegido, y sus textos (categoría y nombre), en
// msg.narc.
//
// Formatos (pret/pokediamond y comprobados con una ROM de Perla):
//  · Estadísticas base (poketool/personal/personal.narc; Perla, poketool/personal_pearl): 44 bytes por especie;
//    PS, Ataque, Defensa, Velocidad, At. Esp., Def. Esp., tipos (2), ratio de captura (byte 8), …, habilidades (22–23).
//  · Evoluciones (poketool/personal/evo.narc): 7 × (método, parámetro, especie) de 16 bits.
//  · Movimientos por nivel (poketool/personal/wotbl.narc): (nivel << 9) | movimiento, hasta 0xFFFF.
//  · Salvajes (fielddata/encountdata/d_enc_data.narc o p_enc_data.narc): 424 bytes por tabla: ratio y 12 huecos de
//    hierba (nivel, especie: 32 bits), enjambre (2), día (2), noche (2), Pokéradar (4), 6 valores que no son
//    especies, ranura de GBA (5 juegos × 2), y surf, (golpe roca), caña vieja, buena y súper: ratio + 5 × (nivel
//    máximo, mínimo, —, especie).
//  · Entrenadores (poketool/trainer/trdata.narc, 20 bytes: tipo de equipo, clase, —, nº de Pokémon, 4 objetos…)
//    y sus equipos (trpoke.narc): por Pokémon, dificultad (→ IV), nivel, especie (10 bits; 6 de forma),
//    [objeto], [4 movimientos].
//  · Qué tabla de salvajes usa cada mapa: la tabla de cabeceras de mapa del ARM9 (24 bytes por mapa; +14 la
//    tabla de salvajes, +18 la zona), que se busca con la zona de cada mapa (gen4.json, de pret).
//
// Platino (pret/pokeplatinum) va aparte (FAMILIAS.pt): otros archivos (pl_personal, pl_enc_data, pl_msg y
// scr_seq.narc; la ROM trae además los de Diamante y Perla, que el juego no usa), cada Pokémon de trpoke acaba con
// el sello de su Poké Ball (2 bytes más), y la zona de cada tabla de salvajes, los guiones que miran tu inicial y
// lo que hace falta para reconocer los objetos, las tiendas y los regalos y Pokémon fijos salen de random-pt.json
// (herramientas/generar_random_pt.py). De Platino se cambia lo que está en los NARC, los iniciales (overlay 78, con
// el mismo código que el maletín de Perla) y las tablas del ARM9 (MT, objetos ocultos, tiendas y fósiles; tampoco
// va comprimido). Lo que sale del código (los que vagan, el inicial que nombran rival y compañero y el Bidoof de la
// demostración de captura) está en codigoDS.js.
import { crearAzar } from './azar.js'
import { ordenDelRival, especieDelRival, otraQueNoSea, sinInicialRepetido, trianguloDeTipos, sinRepetirAlRival, cambiarRefuerzos, candidatosRefuerzo, exigirDatos, completarAjustes, sinAleatorizar, hayDificultad } from './aleatorizar.js'
import { t as tx } from '../idioma.js'
import { leerNDS, escribirNDS, leerNARC, escribirNARC } from './nds.js'
import { leerTextos, escribirTextos, cambiarNombres } from './textoDS.js'
import { elegirMoveset, topeDeMedallas } from './mejorMoveset.js'
import { buscarVariocolorDS, aplicarVariocolorDS } from './variocolorDS.js'
import { buscarTextoDS, aplicarTextoInstantaneoDS } from './textoInstantaneoDS.js'
import { buscarGastoMTDS, aplicarMTInfinitasDS } from './mtDS.js'
import { buscarOlvidarMODS, aplicarOlvidarMODS } from './olvidarMO.js'
import { descomprimirBLZ } from './blz.js'
import { HUECOS_VAGANTES, buscarVagantesDS, aplicarVagantesDS, buscarNombresInicialDS, aplicarNombresInicialDS, buscarDemoDS, aplicarDemoDS, buscarCuevaVerazDS, marcarVistosDS, enseniarAntesDS } from './codigoDS.js'
import { buscarMochilaInicialDS, aplicarMochilaInicialDS, OBJETOS_MOCHILA_DS } from './mochilaDS.js'
import { actualizarMovimientosDS, RUTA_WAZA } from './movimientosDS.js'
import { JUEGOS_HGSS, CLASES_HGSS, TIPO_JEFE_HGSS, SIN_NOMBRE_HGSS, INICIALES_HGSS, soloHGSS, analizarHGSS, arm9HGSS, ponerInicialesHGSS, arm9ConParchesHGSS, salvajesHGSS, especiesSalvajesHGSS, parchearOverlayHGSS, textosInicialesHGSS, nds9HGSS, archivoHuevoHGSS, RUTA_MOVS as RUTA_MOVS_HGSS } from './hgssDS.js'
import { SUPERGUARDA, HABILIDADES_MALAS, HABILIDADES_TRAMPA, MOVIMIENTOS_MALOS, MOVIMIENTOS_INUTILES } from './constantes.js'

const NUM_ESPECIES = 494 // 1–493
// Los salvajes especiales de Sinnoh (arc/encdata_ex.narc, especies de 32 bits; pret/pokeplatinum): miembro 0, Feebas
// (feebas_fishing.c); 2–4, los árboles con miel (el 4, el de Munchlax) y 5–7, los mismos para Perla (honey_tree.c);
// 8, el Jardín Trofeo; 9 y 10, los diarios del Gran Pantano (con y sin Pokédex Nacional). El 1 y el 11 son casillas
const RUTA_ESPECIALES = 'arc/encdata_ex.narc'
const ESPECIALES = { 0: 1, 2: 6, 3: 6, 4: 6, 5: 6, 6: 6, 7: 6, 8: 16, 9: 32, 10: 32 } // miembro → nº de especies
// Dónde hay árboles con miel (honey_tree.c, sHoneyTreeMapHeaderIDs), y la probabilidad de cada hueco del árbol
const ARBOLES_MIEL = ['Route 205', 'Route 206', 'Route 207', 'Route 208', 'Route 209', 'Route 210', 'Route 211', 'Route 212', 'Route 213', 'Route 214', 'Route 215', 'Route 218', 'Route 221', 'Route 222', 'Valley Windworks', 'Eterna Forest', 'Fuego Ironworks', 'Floaroma Meadow']
const PROB_ARBOL = [40, 20, 20, 10, 5, 5]
const INICIALES_DP = [387, 390, 393] // Turtwig, Chimchar, Piplup
const TAM_ENCUENTRO = 424
const TAM_MIEMBRO = [6, 14, 8, 16] // según el tipo de equipo: sin nada, movimientos, objeto, objeto y movimientos
// Clases de entrenador de DP (include/constants/trainer_classes.h de pokediamond)
export const CLASES_DP = {
  lider: [62, 64, 74, 75, 76, 77, 78, 79],
  altoMando: [65, 66, 67, 68],
  campeon: [69],
  importante: [63, 72, 86, 87, 88, 95, 96] // Barry, comandantes y jefe Galaxia, Lucas y Maya
}
const CONTRAPARTE = [95, 96] // Lucas y Maya: te toca el del otro sexo, con el mismo equipo
// El tipo de cada gimnasio y de cada miembro del Alto Mando (Volkner, por ejemplo, lleva dos eléctricos de
// cuatro: por sus Pokémon no saldría). Índices de TIPOS_DS
const TIPO_JEFE_DP = { 62: 5, 74: 12, 76: 1, 75: 11, 77: 7, 64: 8, 78: 15, 79: 13, 65: 6, 66: 4, 67: 10, 68: 14 }
const TIPOS_DS = ['normal', 'fighting', 'flying', 'poison', 'ground', 'rock', 'bug', 'ghost', 'steel', '???', 'fire', 'water', 'grass', 'electric', 'psychic', 'ice', 'dragon', 'dark']
const MAX_MOV_DS = 467 // Mirada Roca (Rock Climb) es el último de la 4.ª gen
const NUM_MT_DS = 92
const NUM_MO_DS = 8
// Las primeras MT de la 4.ª gen (Puño Certero, Garra Dragón, Hidropulso, Paz Mental, Rugido, Tóxico, Granizo,
// Corpulencia, Recurrente, Poder Oculto): la tabla MT → movimiento del ARM9 (92 MT y 8 MO de 16 bits)
const MT_INICIO_DS = [264, 337, 352, 347, 46, 92, 258, 339, 331, 237]
// MT que se usan fuera de combate: Excavar (28), Daño Secreto (43) y Destello (70)
const MT_CAMPO_DS = [27, 42, 69]
// Habilidades que no se reparten: además de las malas del GBA, Cura Lenta (112), Zoquete (103), Rezagado (100)
// y Multitipo (121, solo de Arceus)
const HABILIDADES_MALAS_DS = [...HABILIDADES_MALAS, 112, 103, 100]
// Objetos equipados de los entrenadores (por su clave en objetos-gen4.json), como en GBA
const OBJETO_DE_TIPO_DS = {
  normal: 'silkscarf', fighting: 'blackbelt', flying: 'sharpbeak', poison: 'poisonbarb', ground: 'softsand', rock: 'hardstone', bug: 'silverpowder', ghost: 'spelltag', steel: 'metalcoat',
  fire: 'charcoal', water: 'mysticwater', grass: 'miracleseed', electric: 'magnet', psychic: 'twistedspoon', ice: 'nevermeltice', dragon: 'dragonfang', dark: 'blackglasses'
}
const BAYAS_DS = ['oranberry', 'sitrusberry', 'lumberry', 'cheriberry', 'chestoberry', 'pechaberry', 'rawstberry', 'aspearberry', 'persimberry', 'leppaberry', 'liechiberry', 'ganlonberry', 'salacberry', 'petayaberry', 'apicotberry']
const COMBATE_DS = ['leftovers', 'sitrusberry', 'lumberry', 'quickclaw', 'kingsrock', 'scopelens', 'brightpowder', 'focusband', 'shellbell', 'choiceband', 'lifeorb', 'expertbelt', 'focussash', 'choicescarf', 'choicespecs', 'wiseglasses', 'muscleband']
// Objetos del suelo: el guion común de las Poké Balls del suelo (setvar 0x8008, objeto; setvar 0x8009, cantidad)
const ES_MT_DS = (o) => o >= 328 && o <= 419
const NO_TOCAR_DS = (o) => !o || o >= 420 || o === 111 // MO, objetos clave y la Piedra Espíritu (Spiritomb)
// Lo que puede salir al azar en el suelo, en los ocultos y en los regalos, con su peso (las veces que sale en la
// lista). Fuera los objetos malos: fragmentos, setas, perlas, Polvo Estelar y demás que solo sirven para vender,
// abonos, flautas, cartas, Muñeco Poké, Cola Furia y las bayas que no hacen nada en combate
const BUENOS_DS = Object.entries({
  potion: 4, superpotion: 4, hyperpotion: 3, maxpotion: 1, fullrestore: 1, revive: 3, maxrevive: 1, fullheal: 2, antidote: 1, paralyzeheal: 1, awakening: 1, burnheal: 1, iceheal: 1, ether: 2, maxether: 1, elixir: 1, maxelixir: 1, escaperope: 1, repel: 1, superrepel: 1, maxrepel: 1,
  rarecandy: 3, ppup: 2, ppmax: 1, hpup: 1, protein: 1, iron: 1, carbos: 1, calcium: 1, zinc: 1,
  firestone: 1, waterstone: 1, thunderstone: 1, leafstone: 1, moonstone: 1, sunstone: 1, shinystone: 1, duskstone: 1, dawnstone: 1, ovalstone: 1, razorclaw: 1, razorfang: 1, protector: 1, electirizer: 1, magmarizer: 1, dubiousdisc: 1, reapercloth: 1, upgrade: 1, dragonscale: 1, deepseatooth: 1, deepseascale: 1,
  leftovers: 1, lifeorb: 1, choiceband: 1, choicespecs: 1, choicescarf: 1, focussash: 1, expertbelt: 1, shellbell: 1, quickclaw: 1, kingsrock: 1, scopelens: 1, brightpowder: 1, focusband: 1, whiteherb: 1, mentalherb: 1, wiseglasses: 1, muscleband: 1, lightclay: 1, metronome: 1, widelens: 1,
  // las dos esferas, para los de Agallas y compañía
  flameorb: 1, toxicorb: 1,
  silkscarf: 1, blackbelt: 1, sharpbeak: 1, poisonbarb: 1, softsand: 1, hardstone: 1, silverpowder: 1, spelltag: 1, metalcoat: 1, charcoal: 1, mysticwater: 1, miracleseed: 1, magnet: 1, twistedspoon: 1, nevermeltice: 1, dragonfang: 1, blackglasses: 1,
  oranberry: 2, sitrusberry: 2, lumberry: 2, cheriberry: 1, chestoberry: 1, pechaberry: 1, rawstberry: 1, aspearberry: 1, persimberry: 1, leppaberry: 1, liechiberry: 1, ganlonberry: 1, salacberry: 1, petayaberry: 1, apicotberry: 1, heartscale: 1, honey: 1
})
// Objetos malos: los que, al mezclar los del suelo, se cambian por uno de los buenos. Las Poké Balls también: no
// hacen falta (las tiendas las venden) y no salen ni en el suelo ni en los regalos; solo la Master Ball de regalo se queda
const MALOS_DS = new Set(['pokeball', 'greatball', 'ultraball', 'netball', 'diveball', 'nestball', 'repeatball', 'timerball', 'luxuryball', 'quickball', 'duskball', 'healball', 'premierball', 'redshard', 'blueshard', 'yellowshard', 'greenshard', 'tinymushroom', 'bigmushroom', 'pearl', 'bigpearl', 'stardust', 'starpiece', 'nugget', 'shoalsalt', 'shoalshell', 'growthmulch', 'dampmulch', 'stablemulch', 'gooeymulch', 'blueflute', 'redflute', 'yellowflute', 'blackflute', 'whiteflute', 'pokedoll', 'fluffytail', 'razzberry', 'blukberry', 'nanabberry', 'wepearberry', 'pinapberry', 'pomegberry', 'kelpsyberry', 'qualotberry', 'hondewberry', 'grepaberry', 'tamatoberry', 'cornnberry', 'magostberry', 'rabutaberry', 'nomelberry', 'spelonberry', 'pamtreberry', 'watmelberry', 'durinberry', 'belueberry'])
// Regalos de objetos de los personajes: setvar 0x8004, objeto; setvar 0x8005, cantidad; y después «¿cabe en la
// mochila?» (0x007D) o el guion común de dar un objeto (0x0014 0x07FC, 0x07FE, 0x07DD, 0x07DE, 0x07FF). Los que
// van seguidos de otra cosa (mirar si lo tienes, quitarlo…) no se tocan
const DAR_OBJETO_DS = [0x7fc, 0x7fe, 0x7dd, 0x7de, 0x7ff]
// De esos, solo 0x7FC da un objeto de la mochila: 0x7DD y 0x7DE dan trampas y esferas del Subsuelo, 0x7FE objetos
// del PC del Subsuelo y 0x7FF accesorios, cada uno con su propia numeración (pret/pokeplatinum,
// res/field/scripts/common.s; en DP los números son los mismos). Hasta la 1.49 se cambiaban como si fueran objetos
const NO_ES_OBJETO_DS = [0x7fe, 0x7dd, 0x7de, 0x7ff]
// En Platino, además, 0x7E0 (dar un objeto sin salto de línea)
const DAR_OBJETO_PT = [0x7fc, 0x7e0]
// Objetos para que los lleve un Pokémon (salvajes, tu inicial y los de regalo): los de combate, con los Elegidos y la
// Vidasfera, y también los que se vuelven contra quien los lleva (Llamasfera, Toxisfera, Bola Férrea, Cola Plúmbea,
// Toxiestrella, Lodo Negro y Brazal Firme)
const LLEVAR_DS = ['leftovers', 'sitrusberry', 'lumberry', 'quickclaw', 'kingsrock', 'scopelens', 'brightpowder', 'focusband', 'shellbell', 'expertbelt', 'focussash', 'wiseglasses', 'muscleband', 'choiceband', 'choicespecs', 'choicescarf', 'lifeorb', 'flameorb', 'toxicorb', 'ironball', 'laggingtail', 'stickybarb', 'blacksludge', 'machobrace',
  // y los que potencian un tipo
  'silkscarf', 'blackbelt', 'sharpbeak', 'poisonbarb', 'softsand', 'hardstone', 'silverpowder', 'spelltag', 'metalcoat', 'charcoal', 'mysticwater', 'miracleseed', 'magnet', 'twistedspoon', 'nevermeltice', 'dragonfang', 'blackglasses']
// Lo que dan los personajes conserva su clase: una MT, otra MT; una ball, otra ball distinta (de la Ultra a la
// Veloz, sin Safari ni Gloria); la Master Ball se queda como está
const MASTER_BALL_DS = 1
const BALLS_DE_REGALO_DS = [2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
// «Dar Pokémon» (orden 0x96: especie, nivel, objeto, variable de resultado). El inicial es el que va con la especie
// en una variable y al Nv. 5 (pret/pokeplatinum, res/field/maps/route_201/scripts.s; en DP, igual: guion 342)
function buscarDados(narc) {
  const out = []
  narc.archivos.forEach((b, guion) => {
    for (let o = 0; o + 10 <= b.length; o++) {
      if (h16(b, o) !== 0x96 || h16(b, o + 6) !== 0 || h16(b, o + 8) !== 0x800c) continue
      const especie = h16(b, o + 2)
      const nivel = h16(b, o + 4)
      const variable = especie >= 0x4000 && especie < 0x8100
      if (nivel >= 1 && nivel <= 100 && (variable || (especie >= 1 && especie < NUM_ESPECIES))) out.push({ guion, o: o + 6, inicial: variable && nivel === 5 })
    }
  })
  return out
}
// Fósiles (pret/pokediamond, gFossilPokemonMap del ARM9): (objeto, especie) de 16 bits; el museo de Pirita los
// revive al Nv. 20
const FOSILES_DS = [103, 142, 101, 138, 102, 140, 99, 345, 100, 347, 104, 410, 105, 408]
// Tiendas (pret/pokediamond, scrcmd_mart.c): la normal es una tabla de (objeto, medallas) que empieza por
// Poké Ball 1, Super Ball 3, Ultra Ball 4, Poción 1; las especiales, listas de objetos acabadas en 0xFFFF a las que
// apunta una tabla de 19 punteros (la primera: Carta Aérea, Curación Ball)
const TIENDA_NORMAL_DS = [4, 1, 3, 3, 2, 4, 17, 1]
const ES_CARTA_DS = (o) => o >= 137 && o <= 148
const BASICOS_DS = [4, 17] // Poké Ball y Poción
const PARA_TIENDA_DS = ['pokeball', 'greatball', 'ultraball', 'netball', 'diveball', 'nestball', 'repeatball', 'timerball', 'luxuryball', 'quickball', 'duskball', 'healball', 'potion', 'superpotion', 'hyperpotion', 'maxpotion', 'fullrestore', 'revive', 'antidote', 'paralyzeheal', 'awakening', 'burnheal', 'iceheal', 'fullheal', 'ether', 'escaperope', 'repel', 'superrepel', 'maxrepel', 'xattack', 'xdefense', 'xspeed', 'xaccuracy', 'xspatk', 'xspdef', 'direhit', 'guardspec', 'firestone', 'waterstone', 'thunderstone', 'leafstone', 'moonstone', 'sunstone', 'shinystone', 'duskstone', 'dawnstone', 'hpup', 'protein', 'iron', 'carbos', 'calcium', 'zinc', 'oranberry', 'sitrusberry', 'lumberry', 'heartscale']
const TIPOS_VALIDOS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17]

const u16 = (b, o) => b[o] | (b[o + 1] << 8)
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0
const pon16 = (b, o, x) => {
  b[o] = x & 0xff
  b[o + 1] = (x >>> 8) & 0xff
}
const pon32 = (b, o, x) => {
  pon16(b, o, x & 0xffff)
  pon16(b, o + 2, (x >>> 16) & 0xffff)
}

const JUEGOS_DS = {
  ADA: { clave: 'd', nombre: 'Diamond', familia: 'dp', salvajes: 'fielddata/encountdata/d_enc_data.narc', personal: 'poketool/personal/personal.narc' },
  APA: { clave: 'p', nombre: 'Pearl', familia: 'dp', salvajes: 'fielddata/encountdata/p_enc_data.narc', personal: 'poketool/personal_pearl/personal.narc' },
  CPU: { clave: 'pt', nombre: 'Platinum', familia: 'pt', salvajes: 'fielddata/encountdata/pl_enc_data.narc', personal: 'poketool/personal/pl_personal.narc' }
}
// Lo que cambia entre Diamante/Perla y Platino. Los iniciales (387, 390, 393), las clases de los jefes y el tipo
// de cada uno son los mismos números en los dos (pret/pokeplatinum, generated/trainer_classes.txt: las comprueba
// generar_random_pt.py), y también los 20 bytes de trdata, las evoluciones, los movimientos y las estadísticas
// base (en Platino, de la 496 a la 507 son formas: no se tocan)
const FAMILIAS = {
  dp: { guiones: 'fielddata/script/scr_seq_release.narc', textos: 'msgdata/msg.narc', tamMiembro: TAM_MIEMBRO, sello: false, bancos: null, sinNombre: [] },
  pt: {
    guiones: 'fielddata/script/scr_seq.narc',
    textos: 'msgdata/pl_msg.narc',
    // (include/struct_defs/trainer_data.h) los mismos campos que en DP y, al final, el sello de la Poké Ball
    tamMiembro: [8, 16, 10, 18],
    sello: true,
    // archivos de pl_msg: nombres de especie, categorías, la escena de elegir inicial y nombres de entrenador
    bancos: { nombres: 412, categorias: 711, escena: 360, entrenadores: 618 },
    // los que luchan a tu lado (Cintia aparte: es la campeona): Malta, Quinoa, Bulgur… se quedan su nombre
    sinNombre: [90, 91, 92, 93, 94]
  },
  // HeartGold y SoulSilver (hgssDS.js): trpoke como el de Platino, con el sexo y la habilidad forzados en el 2.º byte
  hgss: {
    tamMiembro: [8, 16, 10, 18],
    sello: true,
    fuerzaSexo: true,
    bancos: { nombres: 237, entrenadores: 729 },
    sinNombre: SIN_NOMBRE_HGSS,
    clases: CLASES_HGSS,
    tipoJefe: TIPO_JEFE_HGSS,
    contrapartes: [],
    iniciales: INICIALES_HGSS
  }
}
const IDIOMAS = { E: 'en', S: 'es', F: 'fr', D: 'de', I: 'it', J: 'ja', K: 'ko' }
const ARCHIVOS = { evo: 'poketool/personal/evo.narc', aprendizaje: 'poketool/personal/wotbl.narc', trdata: 'poketool/trainer/trdata.narc', trpoke: 'poketool/trainer/trpoke.narc' }

/** ¿Parece una ROM de DS? (por la cabecera: el ARM9 empieza en 0x4000 y el código es de 4 letras) */
export const esRomDS = (datos) => {
  const b = datos instanceof Uint8Array ? datos : new Uint8Array(datos)
  return b.length >= 0x200 && u32(b, 0x20) === 0x4000 && /^[A-Z0-9]{4}$/.test(String.fromCharCode(...b.subarray(0x0c, 0x10)))
}

const h16 = (b, o) => b[o] | (b[o + 1] << 8)
// En inglés, el artículo de delante del nombre («an EEVEE» → «a GIRAFARIG»). Códigos de la tabla de la 4.ª gen:
// a 0x145, n 0x152, espacio 0x1DE; vocales mayúsculas A E I O U
const VOCALES = [0x12b, 0x12f, 0x133, 0x139, 0x13f]
const conArticulo = (viejo, nuevo, idioma) => {
  const pares = [[viejo, nuevo]]
  if (idioma === 'en' && viejo?.length && nuevo?.length) {
    const art = VOCALES.includes(nuevo[0]) ? [0x145, 0x152, 0x1de] : [0x145, 0x1de]
    pares.push([[0x145, 0x152, 0x1de, ...viejo], [...art, ...nuevo]], [[0x145, 0x1de, ...viejo], [...art, ...nuevo]])
  }
  return pares
}

// --- Movimientos huevo y de tutor, para el mejor moveset (solo se leen; están en el overlay 5, sin comprimir) ---

// pret/pokeplatinum, overlay005/daycare.c (sEggMoves; Diamante y Perla guardan la misma lista): u16, cada especie
// marcada como 20000 + su número y detrás sus movimientos; acaba en 0xFFFF. Devuelve { especie: [ids] } o null
export const buscarMovsHuevoDS = (b) => {
  for (let o = 0; o + 4 <= b.length; o += 2) {
    if (u16(b, o) !== 20001) continue
    const tabla = {}
    let especie = 0
    let n = 0
    let p = o
    for (; p + 2 <= b.length; p += 2) {
      const x = u16(b, p)
      if (x > 20000 && x < 20000 + NUM_ESPECIES) {
        if (x - 20000 <= especie) break
        especie = x - 20000
        tabla[especie] = []
        n++
      } else if (x > 0 && x <= MAX_MOV_DS && especie) tabla[especie].push(x)
      else break
    }
    if (n >= 150 && p + 2 <= b.length && u16(b, p) === 0xffff) return tabla
  }
  return null
}

// Platino (pret/pokeplatinum, scrcmd_move_tutor.c): sTeachableMoves, 38 × { movimiento u16, cuatro costes en esquirlas,
// lugar en 32 bits }, y justo detrás una máscara de 5 bytes por especie (un bit por movimiento de la tabla).
// Devuelve { movs: [38 ids], de: { especie: [ids] } } o null. Diamante y Perla no tienen estos tutores
const NUM_TUTORES_PT = 38
export const buscarTutoresPt = (b) => {
  const vale = (o) => {
    const mov = u16(b, o)
    const costes = [b[o + 2], b[o + 3], b[o + 4], b[o + 5]]
    return mov >= 1 && mov <= MAX_MOV_DS && costes.every((c) => c <= 8) && costes.some((c) => c) && !b[o + 6] && !b[o + 7] && b[o + 8] <= 2 && !b[o + 9] && !b[o + 10] && !b[o + 11]
  }
  for (let o = 0; o + NUM_TUTORES_PT * 12 + (NUM_ESPECIES - 1) * 5 <= b.length; o += 4) {
    let n = 0
    while (n <= NUM_TUTORES_PT && vale(o + n * 12)) n++
    if (n !== NUM_TUTORES_PT) continue
    const movs = Array.from({ length: n }, (_, k) => u16(b, o + k * 12))
    if (new Set(movs).size !== n) continue
    const de = {}
    for (let esp = 1; esp < NUM_ESPECIES; esp++) {
      const m = o + n * 12 + (esp - 1) * 5
      de[esp] = movs.filter((_, k) => (b[m + (k >> 3)] >> (k & 7)) & 1)
    }
    return { movs, de }
  }
  return null
}

// --- Regalos y Pokémon fijos de los guiones (fielddata/script/scr_seq_release.narc) ---
// Órdenes con la especie detrás (números de pret/pokeplatinum, iguales en DP): 0x124 combate salvaje (especie,
// nivel), 0x125 el primer combate (el Starly del Lago Veraz), 0x2BD combate de legendario, 0x96 dar Pokémon
// (especie, nivel, objeto, variable) y 0x97 dar huevo (especie, texto). Se buscan solo estos, con su especie y su
// nivel, para no tocar nada que se le parezca por casualidad. Dialga y Palkia (en Diamante y Perla la especie va en una
// variable: buscarDialgaPalkia), los que vagan y el Bidoof de la demostración de captura (codigoDS.js) solo cambian
// con la opción «vagantes». Los fósiles, de su tabla del ARM9 (FOSILES_DS).
const ESTATICOS_DP = [
  { op: 0x125, especie: 396, nivel: 2, tipo: 'primero', zona: 'Lake Verity' },
  { op: 0x124, especie: 479, nivel: 15, tipo: 'fijo', zona: 'Old Chateau' },
  { op: 0x124, especie: 442, nivel: 25, tipo: 'fijo', zona: 'Route 209' },
  { op: 0x2bd, especie: 425, nivel: 22, tipo: 'fijo', zona: 'Valley Windworks' },
  { op: 0x2bd, especie: 482, nivel: 50, tipo: 'fijo', zona: 'Lake Valor' },
  { op: 0x2bd, especie: 480, nivel: 50, tipo: 'fijo', zona: 'Lake Acuity' },
  { op: 0x2bd, especie: 485, nivel: 70, tipo: 'fijo', zona: 'Stark Mountain' },
  { op: 0x2bd, especie: 486, nivel: 70, tipo: 'fijo', zona: 'Snowpoint Temple' },
  { op: 0x2bd, especie: 487, nivel: 70, tipo: 'fijo', zona: 'Turnback Cave' },
  { op: 0x96, especie: 133, nivel: 5, tipo: 'regalo', zona: 'Hearthome City' },
  { op: 0x97, especie: 440, nivel: 1, tipo: 'huevo', zona: 'Hearthome City' },
  { op: 0x97, especie: 447, nivel: 1, tipo: 'huevo', zona: 'Iron Island' }
]
// Los guiones eligen el equipo de Barry (y otras escenas) comparando tu inicial con Turtwig, Chimchar y Piplup:
// «GetPlayerStarter 0x800C; CompareVarValue 0x800C, especie; GoToIf/CallIf…» (0x00DE, 0x0011, 0x001C/0x001D).
// Con iniciales nuevos ninguna coincide y todo cae en el caso por defecto (el de Piplup: Barry con el de Turtwig)
function buscarComparaciones(narc) {
  const out = []
  narc.archivos.forEach((b, guion) => {
    for (let o = 0; o + 8 <= b.length; o++) {
      const k = INICIALES_DP.indexOf(h16(b, o + 4))
      if (k >= 0 && h16(b, o) === 0x11 && [0x800c, 0x8008].includes(h16(b, o + 2)) && [0x1c, 0x1d].includes(h16(b, o + 6))) out.push({ guion, o: o + 4, k })
    }
  })
  return out
}
// En Platino, solo en los guiones que pret dice (random-pt.json) y solo si salen justo las veces que dice: en el
// Parque Amistad las mismas órdenes miran la especie de tu equipo
function comparacionesPt(narc, esperado) {
  const lista = Object.entries(esperado || {})
  const out = []
  for (const [g, veces] of lista) {
    const suyas = narc.archivos[+g] ? buscarComparaciones({ archivos: [narc.archivos[+g]] }) : []
    if (veces.some((n, k) => suyas.filter((x) => x.k === k).length !== n)) return []
    out.push(...suyas.map((x) => ({ ...x, guion: +g })))
  }
  return out
}
// En Platino la lista viene de pret (random-pt.json): cada uno solo si en su guion sale justo las veces que dice
function estaticosPt(narc, esperado = []) {
  const out = []
  const vistos = new Set()
  for (const e of esperado) {
    const clave = `${e.guion}/${e.op}/${e.especie}/${e.nivel}`
    if (vistos.has(clave)) continue
    vistos.add(clave)
    const b = narc.archivos[e.guion]
    if (!b) continue
    const suyos = []
    for (let o = 0; o + 6 <= b.length; o++) if (h16(b, o) === e.op && h16(b, o + 2) === e.especie && (e.op === 0x97 ? h16(b, o + 4) < 0x8000 : h16(b, o + 4) === e.nivel)) suyos.push(o)
    if (suyos.length === esperado.filter((x) => `${x.guion}/${x.op}/${x.especie}/${x.nivel}` === clave).length) out.push(...suyos.map((o) => ({ ...e, o })))
  }
  return out
}
function buscarEstaticos(narc) {
  const out = []
  narc.archivos.forEach((b, guion) => {
    for (let o = 0; o + 6 <= b.length; o++) {
      const op = h16(b, o)
      const x = ESTATICOS_DP.find((e) => e.op === op && e.especie === h16(b, o + 2) && (e.op === 0x97 ? h16(b, o + 4) < 0x8000 : e.nivel === h16(b, o + 4)))
      if (x) out.push({ ...x, guion, o })
    }
  })
  return out
}

// Dialga y Palkia en Diamante y Perla: el guion de la Columna Lanza hace «SetVar 0x8005, 483; SetVar 0x8006, 484» y
// según la versión pasa una de las dos a 0x8004, con la que hace el grito y el combate («0x2BD 0x8004, 47»).
// Devuelve { guion, sitios: [o de cada pareja] } o null
export function buscarDialgaPalkia(archivos) {
  const out = []
  archivos.forEach((b, guion) => {
    const sitios = []
    let combate = false
    for (let o = 0; o + 6 <= b.length; o++) {
      if (h16(b, o) === 0x2bd && h16(b, o + 2) === 0x8004 && h16(b, o + 4) === 47) combate = true
      if (o + 12 <= b.length && h16(b, o) === 0x28 && h16(b, o + 2) === 0x8005 && h16(b, o + 4) === 483 && h16(b, o + 6) === 0x28 && h16(b, o + 8) === 0x8006 && h16(b, o + 10) === 484) sitios.push(o)
    }
    if (combate && sitios.length) out.push({ guion, sitios })
  })
  return out.length === 1 ? out[0] : null
}

// --- Maletín de los iniciales (overlay 64 en la Perla americana; pret/pokediamond, ov64_021D7B04) ---
// La función que da el elegido (push {r3, lr}; cmp r0, #0/1/2 → ldr r0, =especie) acaba justo antes de los tres
// iniciales; los dibujos se hacen con tres bloques «mov r2, #0x81+k; lsl r2, #2; add r0, r5, r2; add r1, r5, #0;
// sub r2, #0x81+k; bl dibujar» (0x204 − 0x81 = 387, Turtwig…).
const ELEGIDO = [0xb508, 0x2800, 0xd004, 0x2801, 0xd004, 0x2802, 0xd004]
const bloqueDibujo = (k) => [0x2281 + k, 0x0092, 0x18a8, 0x1c29, 0x3a81 + k]
const destinoBL = (b, o) => {
  const hi = h16(b, o)
  const lo = h16(b, o + 2)
  if ((hi & 0xf800) !== 0xf000 || (lo & 0xf800) !== 0xf800) return null
  let d = ((hi & 0x7ff) << 12) | ((lo & 0x7ff) << 1)
  if (d & 0x400000) d -= 0x800000
  return o + 4 + d
}
const codBL = (desde, hasta) => {
  const d = hasta - (desde + 4)
  return [0xf000 | ((d >> 12) & 0x7ff), 0xf800 | ((d >> 1) & 0x7ff)]
}
function buscarMaletin(b, oIniciales, archivo) {
  const elegido = oIniciales - 0x24
  if (elegido < 0 || !ELEGIDO.every((x, k) => h16(b, elegido + k * 2) === x)) return null
  for (let o = 0; o + 42 <= b.length; o += 2) {
    if (![0, 1, 2].every((k) => bloqueDibujo(k).every((x, j) => h16(b, o + k * 14 + j * 2) === x))) continue
    const dibujar = destinoBL(b, o + 10)
    if (dibujar === null || [1, 2].some((k) => destinoBL(b, o + k * 14 + 10) !== dibujar)) continue
    return { archivo, bloques: o, elegido, dibujar }
  }
  return null
}
// Los tres bloques (42 bytes) pasan a ser: for (r4 = 0; r4 < 3; r4++) dibujar(r5 + 0x204 + 4·r4, r5, elegido(r4)).
// r4, r6 y r7 están libres ahí (justo después se vuelven a poner) y las dos funciones los guardan.
function parchearMaletin(b, m) {
  const o = m.bloques
  const cod = [0x2400, 0x1c20, ...codBL(o + 4, m.elegido), 0x1c02, 0x00a0, 0x1940, 0x2181, 0x0089, 0x1840, 0x1c29, ...codBL(o + 22, m.dibujar), 0x1c64, 0x2c03]
  cod.push(0xdb00 | (((o + 2 - (o + cod.length * 2 + 4)) >> 1) & 0xff))
  while (cod.length < 21) cod.push(0x46c0)
  cod.forEach((x, k) => {
    b[o + k * 2] = x & 0xff
    b[o + k * 2 + 1] = x >> 8
  })
}
// Textos del maletín («Tiny Leaf Pokémon TURTWIG! Will you take this Pokémon?»): la categoría y el nombre de los
// nuevos, con el color de su tipo. msg.narc: 362, nombres; 621, categorías; la escena, el archivo pequeño que
// nombra a los tres
const COLOR_TIPO = { grass: 3, bug: 3, fire: 1, water: 2, ice: 2 }
function textosMaletin(msg, iniciales, tipoDe, bancos) {
  const narc = leerNARC(msg)
  const nombres = narc.archivos[bancos?.nombres ?? 362] && leerTextos(narc.archivos[bancos?.nombres ?? 362]).textos
  const categorias = narc.archivos[bancos?.categorias ?? 621] && leerTextos(narc.archivos[bancos?.categorias ?? 621]).textos
  if (!nombres || !categorias || nombres.length < NUM_ESPECIES || categorias.length < NUM_ESPECIES) return null
  const contiene = (cs, v) => v.length > 0 && cs.some((_, i) => v.every((c, k) => cs[i + k] === c))
  const esEscena = (f) => {
    if (!f || f.length > 4000) return false
    const t = leerTextos(f).textos
    return t.length <= 16 && INICIALES_DP.every((e) => t.some((cs) => contiene(cs, nombres[e])))
  }
  const w = bancos ? (esEscena(narc.archivos[bancos.escena]) ? bancos.escena : -1) : narc.archivos.findIndex(esEscena)
  if (w < 0) return null
  const t = leerTextos(narc.archivos[w])
  let n = 0
  t.textos = t.textos.map((cs) => {
    const k = INICIALES_DP.findIndex((e) => contiene(cs, nombres[e]))
    if (k < 0) return cs
    const viejo = INICIALES_DP[k]
    const nuevo = iniciales[k]
    const r = cambiarNombres(cs, [
      [categorias[viejo], categorias[nuevo]],
      [nombres[viejo], nombres[nuevo]]
    ])
    n += r.n
    // el color (FFFE FF00, 1 parámetro, color ≠ 0) por el tipo del nuevo
    const color = tipoDe(nuevo).map((x) => COLOR_TIPO[x]).find(Boolean) || 0
    const c = r.codigos
    for (let i = 0; i + 3 < c.length; i++) if (c[i] === 0xfffe && c[i + 1] === 0xff00 && c[i + 2] === 1 && c[i + 3] !== 0) c[i + 3] = color
    return c
  })
  if (!n) return null
  narc.archivos[w] = escribirTextos(t)
  return escribirNARC(narc)
}

/**
 * Analiza una ROM de Diamante, Perla o Platino. datos = { mapasDP, lugares (gen4.json), pt (random-pt.json) }.
 * Devuelve lo que necesita el motor (números de archivo, iniciales, la tabla de mapas…) y lo que enseña el Randomizer.
 */
export const analizarDS = (datosRom, datos = {}) => {
  const nds = leerNDS(datosRom)
  const codigo = nds.cabecera.codigo
  const hg = JUEGOS_HGSS[codigo.slice(0, 3)]
  const j = JUEGOS_DS[codigo.slice(0, 3)]
  if (!j && !hg) throw new Error(tx('No es una ROM de Pokémon Diamante, Perla, Platino, HeartGold o SoulSilver.', 'This is not a Pokémon Diamond, Pearl, Platinum, HeartGold or SoulSilver ROM.'))
  if (codigo[3] === 'J' || codigo[3] === 'K') throw new Error(tx('Las ROM japonesas y coreanas de DS no se pueden aleatorizar (de momento).', 'Japanese and Korean DS ROMs cannot be randomized (for now).'))
  if (hg) {
    exigirDatos({ 'gen4.json': datos.mapasHG, 'gen4.json:lugares': datos.lugaresHG })
    const an = analizarHGSS(nds, datos, IDIOMAS[codigo[3]] || 'en')
    const huevo = archivoHuevoHGSS(nds)
    if (an && huevo) an.movsHuevo = buscarMovsHuevoDS(huevo)
    return an
  }
  exigirDatos(j.familia === 'dp' ? { 'gen4.json': datos.mapasDP, 'gen4.json:lugares': datos.lugares } : { 'random-pt.json': datos.pt?.zonas })
  const F = FAMILIAS[j.familia]
  // lo que se busca por su forma en el ARM9 y en los guiones solo está comprobado en Diamante y Perla
  const esDP = j.familia === 'dp'
  const id = (ruta) => {
    const k = nds.porRuta(ruta)
    if (k === null) throw new Error(tx(`No encuentro ${ruta} en la ROM.`, `${ruta} not found in the ROM.`))
    return k
  }
  const archivos = { salvajes: id(j.salvajes), personal: id(j.personal), evo: id(ARCHIVOS.evo), aprendizaje: id(ARCHIVOS.aprendizaje), trdata: id(ARCHIVOS.trdata), trpoke: id(ARCHIVOS.trpoke) }

  // Iniciales: los tres seguidos (32 bits) en los overlays (el que te los da y la escena del maletín)
  const iniciales = []
  const patron = new Uint8Array(12)
  INICIALES_DP.forEach((e, k) => pon32(patron, k * 4, e))
  let maletin = null
  for (const ov of nds.overlays) {
    const b = nds.leer(ov.archivo)
    for (let o = 0; o + 12 <= b.length; o += 4)
      if (patron.every((x, k) => b[o + k] === x)) {
        iniciales.push({ archivo: ov.archivo, o })
        if (!maletin) maletin = buscarMaletin(b, o, ov.archivo)
      }
  }

  // Zonas de cada tabla de salvajes, por la tabla de cabeceras de mapa del ARM9 (y el archivo de textos de cada
  // guion, para los diálogos de los regalos)
  const zonas = {}
  const textoDeGuion = {}
  if (!esDP) datos.pt?.zonas?.forEach((nombre, w) => nombre && (zonas[w] = [nombre]))
  const mapas = (esDP && datos.mapasDP) || []
  if (mapas.length) {
    const arm9 = nds.rom.subarray(u32(nds.rom, 0x20), u32(nds.rom, 0x20) + u32(nds.rom, 0x2c))
    const muestra = [0, 1, 2, 3, 50, 100, 300, mapas.length - 1]
    let tabla = -1
    for (let x = 0; x + mapas.length * 24 <= arm9.length && tabla < 0; x += 2)
      if (muestra.every((i) => u16(arm9, x + i * 24 + 18) === mapas[i]) && mapas.every((s, i) => u16(arm9, x + i * 24 + 18) === s)) tabla = x
    if (tabla >= 0)
      for (let i = 0; i < mapas.length; i++) {
        textoDeGuion[u16(arm9, tabla + i * 24 + 4)] ??= u16(arm9, tabla + i * 24 + 8)
        const w = u16(arm9, tabla + i * 24 + 14)
        const nombre = datos.lugares?.[mapas[i]]
        if (w !== 0xffff && nombre) (zonas[w] ||= []).includes(nombre) || zonas[w].push(nombre)
      }
  }
  const idGuiones = nds.archivos.find((x) => x.ruta === F.guiones)?.id
  const narcGuiones = idGuiones !== undefined ? leerNARC(nds.leer(idGuiones)) : null
  const estaticos = !narcGuiones ? [] : esDP ? buscarEstaticos(narcGuiones).map((x) => ({ ...x, texto: textoDeGuion[x.guion] ?? null })) : estaticosPt(narcGuiones, datos.pt?.estaticos)
  const comparaInicial = narcGuiones ? (esDP ? buscarComparaciones(narcGuiones) : comparacionesPt(narcGuiones, datos.pt?.comparaInicial)) : []
  const dados = narcGuiones ? buscarDados(narcGuiones) : []
  const regalos = []
  if (narcGuiones && (esDP || datos.pt))
    narcGuiones.archivos.forEach((b, guion) => {
      for (let o = 0; o + 16 <= b.length; o++)
        if (u16(b, o) === 0x28 && u16(b, o + 2) === 0x8004 && u16(b, o + 6) === 0x28 && u16(b, o + 8) === 0x8005) {
          const sig = u16(b, o + 12)
          const comun = sig === 0x14 ? u16(b, o + 14) : null
          const ok = (sig === 0x7d && u16(b, o + 14) === 0x8004) || (esDP ? DAR_OBJETO_DS : DAR_OBJETO_PT).includes(comun)
          // en Platino los del Subsuelo ni se miran; en DP se apuntan para gastar las mismas tiradas que antes
          if (ok && !NO_TOCAR_DS(u16(b, o + 4))) regalos.push({ guion, o: o + 4, ...(NO_ES_OBJETO_DS.includes(comun) ? { ajeno: true } : {}) })
        }
    })
  // la tabla de fósiles es la misma en Platino (pret/pokeplatinum, src/scrcmd_fossil.c)
  let fosiles = null
  if (esDP || datos.pt) {
    const a9 = nds.rom.subarray(u32(nds.rom, 0x20), u32(nds.rom, 0x20) + u32(nds.rom, 0x2c))
    for (let o = 0; o + 28 <= a9.length && !fosiles; o += 2) if (FOSILES_DS.every((x, k) => u16(a9, o + k * 2) === x)) fosiles = { o }
  }
  // Objetos ocultos: tabla del ARM9 de 8 bytes (objeto, cantidad, alcance, —, bandera); empieza por la Piedra
  // Espíritu de la Ruta 208 y una Poción
  // En Platino la tabla (include/data/field/hidden_items.h) empieza por el Elixir Máximo y tiene que medir
  // exactamente lo que dice random-pt.json
  let ocultos = null
  if (esDP || datos.pt?.ocultos) {
    const a9 = nds.rom.subarray(u32(nds.rom, 0x20), u32(nds.rom, 0x20) + u32(nds.rom, 0x2c))
    const valida = (o) => u16(a9, o) >= 1 && u16(a9, o) < 470 && a9[o + 2] >= 1 && a9[o + 2] <= 10 && (esDP || u16(a9, o + 4) === 0)
    const empieza = esDP
      ? (o) => u16(a9, o) === 111 && a9[o + 2] === 1 && u16(a9, o + 8) === 17 && a9[o + 10] === 1
      : (o) => u16(a9, o) === 41 && a9[o + 2] === 1 && a9[o + 3] === 2 && u16(a9, o + 4) === 0
    for (let o = 0; o + 16 <= a9.length && !ocultos; o += 4)
      if (empieza(o)) {
        let n = 0
        while (o + n * 8 + 8 <= a9.length && valida(o + n * 8)) n++
        if (esDP ? n > 100 : n === datos.pt.ocultos) ocultos = { o, n }
      }
  }
  // La tabla de MT del ARM9 (sin comprimir en DP y en Platino: se cambia en su sitio)
  let mt = null
  {
    const arm9 = nds.rom.subarray(u32(nds.rom, 0x20), u32(nds.rom, 0x20) + u32(nds.rom, 0x2c))
    for (let o = 0; o + 200 <= arm9.length && !mt; o += 2) if (MT_INICIO_DS.every((m, k) => u16(arm9, o + k * 2) === m)) mt = { o }
  }
  // Objetos del suelo: el guion con más «setvar 0x8008, objeto; setvar 0x8009, cantidad»
  let objetosSuelo = null
  if (narcGuiones) {
    const guiones = narcGuiones
    let mejor = null
    guiones.archivos.forEach((b, guion) => {
      const pos = []
      for (let o = 0; o + 12 <= b.length; o++) if (u16(b, o) === 0x28 && u16(b, o + 2) === 0x8008 && u16(b, o + 6) === 0x28 && u16(b, o + 8) === 0x8009) pos.push(o + 4)
      if (pos.length > 50 && (!mejor || pos.length > mejor.pos.length)) mejor = { guion, pos }
    })
    if (mejor && (esDP || mejor.guion === datos.pt?.suelo)) objetosSuelo = mejor.pos.map((o) => ({ guion: mejor.guion, o }))
  }
  // Tiendas, en el ARM9
  // 19 listas especiales en DP y 20 en Platino (include/data/mart_items.h)
  const nEspeciales = esDP ? 19 : datos.pt?.tiendas
  let tiendas = null
  if (nEspeciales) {
    const a9 = nds.rom.subarray(u32(nds.rom, 0x20), u32(nds.rom, 0x20) + u32(nds.rom, 0x2c))
    const ram = u32(nds.rom, 0x28)
    let normal = -1
    for (let o = 0; o + 80 <= a9.length && normal < 0; o += 2) if (TIENDA_NORMAL_DS.every((x, k) => u16(a9, o + k * 2) === x)) normal = o
    const lista = (ptr) => {
      const o = ptr - ram
      if (o < 0 || o + 2 > a9.length) return null
      const out = []
      for (let k = 0; k < 20; k++) {
        const x = u16(a9, o + k * 2)
        if (x === 0xffff) return out.length ? { o, n: out.length } : null
        if (!x || x > 600) return null
        out.push(x)
      }
      return null
    }
    let especiales = null
    for (let o = 0; o + nEspeciales * 4 <= a9.length && !especiales; o += 4) {
      const l0 = lista(u32(a9, o))
      if (!l0 || l0.n !== 2 || u16(a9, l0.o) !== 146 || u16(a9, l0.o + 2) !== 14) continue
      const ls = Array.from({ length: nEspeciales }, (_, k) => lista(u32(a9, o + k * 4)))
      if (ls.every(Boolean)) especiales = ls
    }
    // en Platino, si no salen las dos tablas, no se toca ninguna
    if (normal >= 0 && (esDP || especiales)) {
      let n = 0
      while (n < 40 && u16(a9, normal + n * 4) && u16(a9, normal + n * 4) < 600 && u16(a9, normal + n * 4 + 2) <= 8) n++
      tiendas = { normal: { o: normal, n }, especiales }
    }
  }
  // Mejoras de comodidad: cada una se busca por su forma y, si no sale exacta, queda en null (la ventana la apaga y
  // el motor avisa; nunca falla el análisis por esto)
  const buscar = (f) => {
    try {
      return f() || null
    } catch {
      return null
    }
  }
  const variocolor = buscar(() => buscarVariocolorDS(nds, { guiones: idGuiones }))
  const mtInfinitas = buscar(() => buscarGastoMTDS(nds, { guiones: idGuiones }))
  const olvidarMO = buscar(() => buscarOlvidarMODS(nds, nds, mtInfinitas, descomprimirBLZ))
  // Mochila inicial: los objetos llegan con las deportivas de la madre, en Pueblo Hojas (mochilaDS.js)
  const mochila = buscar(() => buscarMochilaInicialDS(nds, { guiones: idGuiones ?? null }))
  let movsHuevo = null
  let tutoresMovs = null
  for (const ov of nds.overlays) {
    if (ov.comprimido || (movsHuevo && (tutoresMovs || j.familia !== 'pt'))) continue
    const b = nds.leer(ov.archivo)
    movsHuevo ||= buscarMovsHuevoDS(b)
    if (j.familia === 'pt') tutoresMovs ||= buscarTutoresPt(b)
  }
  // Lo que va escrito en el código (codigoDS.js)
  const a9 = nds.rom.subarray(u32(nds.rom, 0x20), u32(nds.rom, 0x20) + u32(nds.rom, 0x2c))
  const vagantes = buscar(() => buscarVagantesDS(a9, j.familia))
  const nombresInicial = buscar(() => buscarNombresInicialDS(a9))
  const demo = buscar(() => buscarDemoDS(a9))
  const cuevaVeraz = !esDP && narcGuiones ? buscar(() => buscarCuevaVerazDS(narcGuiones.archivos)) : null
  const dialgaPalkia = esDP && narcGuiones ? buscar(() => buscarDialgaPalkia(narcGuiones.archivos)) : null
  const especiales = nds.porRuta(RUTA_ESPECIALES)
  const tablaMovs = nds.porRuta(RUTA_WAZA)
  // Texto instantáneo (textoInstantaneoDS.js): null = «no disponible» y la ventana lo deja apagado
  const textoGradual = buscar(() => buscarTextoDS(nds, { guiones: idGuiones }))
  const nSalvajes = leerNARC(nds.leer(archivos.salvajes)).archivos.length
  const nEntrenadores = leerNARC(nds.leer(archivos.trdata)).archivos.length
  return {
    formato: 'nds',
    juego: { codigo, clave: j.clave, nombre: j.nombre, idioma: IDIOMAS[codigo[3]] || 'en', familia: j.familia },
    archivos,
    iniciales: iniciales.length ? iniciales : null,
    maletin,
    mt,
    variocolor,
    mtInfinitas,
    olvidarMO,
    mochila,
    vagantes,
    nombresInicial,
    demo,
    cuevaVeraz,
    dialgaPalkia,
    tablaMovs,
    movsHuevo,
    tutoresMovs,
    especiales,
    textoGradual,
    objetosSuelo,
    tiendas,
    textos: nds.archivos.find((x) => x.ruta === F.textos)?.id ?? null,
    guiones: idGuiones ?? null,
    estaticos: estaticos.length ? estaticos : null,
    comparaInicial,
    dados,
    regalos: regalos.length ? regalos : null,
    ocultos,
    fosiles,
    zonas,
    salvajes: { n: nSalvajes, conZona: Object.keys(zonas).length },
    entrenadores: { n: nEntrenadores }
  }
}

/** El ARM9 de la ROM (vista, no copia) */
const arm9De = (nds) => nds.rom.subarray(u32(nds.rom, 0x20), u32(nds.rom, 0x20) + u32(nds.rom, 0x2c))

// Lee las tablas que usa el motor (también para emparejar los jefes con la ROM original)
const leerDatos = (nds, an) => {
  const F = FAMILIAS[an.juego.familia]
  const narc = (k) => leerNARC(nds.leer(an.archivos[k]))
  const personal = narc('personal')
  const evo = narc('evo')
  const apr = narc('aprendizaje')
  const trdata = narc('trdata')
  const trpoke = narc('trpoke')
  const salvajes = narc('salvajes')
  const base = personal.archivos.map((p) => (p.length >= 44 ? { stats: [p[0], p[1], p[2], p[3], p[4], p[5]], tipos: [p[6], p[7]], captura: p[8], habilidades: [p[22], p[23]] } : null))
  const evos = evo.archivos.map((e) => {
    const out = []
    for (let k = 0; k < 7 && k * 6 + 6 <= e.length; k++) {
      const [m, p, d] = [u16(e, k * 6), u16(e, k * 6 + 2), u16(e, k * 6 + 4)]
      if (m) out.push({ metodo: m, param: p, destino: d, k })
    }
    return out
  })
  const aprendizaje = apr.archivos.map((a) => {
    const out = []
    for (let o = 0; o + 2 <= a.length; o += 2) {
      const x = u16(a, o)
      if (x === 0xffff) break
      out.push([x >>> 9, x & 0x1ff])
    }
    return out
  })
  const entrenadores = trdata.archivos.map((t, i) => {
    const tipo = t[0] & 3
    const n = t[3]
    const p = trpoke.archivos[i] || new Uint8Array(0)
    const tam = F.tamMiembro[tipo]
    const miembros = []
    for (let k = 0; k < n && (k + 1) * tam <= p.length; k++) {
      const o = k * tam
      const esp = u16(p, o + 4)
      miembros.push({
        o,
        dificultad: u16(p, o),
        nivel: u16(p, o + 2),
        esp: esp & 0x3ff,
        esp0: esp & 0x3ff,
        forma: esp >>> 10,
        objeto: tipo & 2 ? u16(p, o + 6) : 0,
        movs: tipo & 1 ? [0, 1, 2, 3].map((j) => u16(p, o + (tipo & 2 ? 8 : 6) + j * 2)) : null,
        ...(F.sello ? { sello: u16(p, o + tam - 2) } : {})
      })
    }
    return { i, tipo, clase: t[1], miembros }
  })
  return { personal, evo, apr, trdata, trpoke, salvajes, base, evos, aprendizaje, entrenadores }
}

/** Los entrenadores de la ROM (sin aleatorizar), para emparejar los jefes de Lockedex: [{ equipo, clase }] */
export const entrenadoresOriginalesDS = (datosRom, an, datos) => {
  const nds = leerNDS(datosRom)
  const { entrenadores } = leerDatos(nds, an)
  const alias = (i) => datos.especies?.[i]?.p || `#${i}`
  return entrenadores.map((e) => ({ equipo: e.miembros.map((m) => ({ especie: alias(m.esp), nivel: m.nivel })), clase: e.clase }))
}

/**
 * Aleatoriza. ajustes: los del de GBA (completarAjustes); se usan salvajes, iniciales, entrenadores (modo,
 * mismaEtapa, tema, jefes, rivalInicial, sinLegendarios, subirNivel, evolucionados), capturas y evoluciones.
 * datos = { especies (gen4.json), legendarios (Set de alias), objetosGen4 (número → clave), zonasApp (nombres
 * de las zonas de la run, para el registro) }. Devuelve { rom, registro }.
 */
const UNOWN = 201
const VAGANTES_HGSS = [243, 244, 380, 381] // Raikou, Entei, Latias, Latios

export const aleatorizarDS = (datosRom, an, ajustes, datos) => {
  // en HGSS, lo que todavía no se cambia queda como está (y así se apunta)
  const esHGSS = an.juego.familia === 'hgss'
  if (esHGSS) ajustes = mejorasPosiblesDS(soloHGSS(completarAjustes(ajustes)), an)
  exigirDatos({ 'gen4.json': datos?.especies, 'especies.json': datos?.legendarios, 'movimientos.json': datos?.movimientos, 'objetos-gen4.json': datos?.objetosGen4, 'habilidades.json': datos?.habilidades })
  const nds = leerNDS(datosRom instanceof Uint8Array ? datosRom.slice() : new Uint8Array(datosRom))
  const d = leerDatos(nds, an)
  const F = FAMILIAS[an.juego.familia]
  const azar = crearAzar(ajustes.semilla)
  // HGSS busca al vagante por especie tras cualquier combate salvaje: si los que vagan son los de siempre, que no
  // salgan ni en la hierba ni quietos (vencer al otro los daría por perdidos)
  const deVagante = new Set(esHGSS && !(ajustes.estaticos?.vagantes && ajustes.estaticos.modo !== 'mantener' && an.vagantes) ? VAGANTES_HGSS : [])
  // El ARM9 de donde se leen las tablas (en HGSS va comprimido: el descomprimido, y los parches se ponen sobre él)
  const codigo9 = esHGSS ? arm9HGSS(nds)?.datos : arm9De(nds)
  const alias = (i) => datos.especies?.[i]?.p || `#${i}`
  const legendario = (i) => datos.legendarios?.has(alias(i))
  const avisos = []
  const cambiados = new Map() // archivo → datos nuevos
  const sueltos = [] // overlays que dejan de ir comprimidos (HGSS)
  const { base, evos } = d

  // --- Mejoras de comodidad (sin azar: no tocan el azar principal, así que apagadas la ROM sale igual que siempre) ---
  const mej = completarAjustes(ajustes).mejoras
  const nivelMovs = Math.max(0, Math.min(2, Math.round(+mej.movimientos || 0)))
  const nivelVario = Math.max(0, Math.min(7, Math.round(+mej.variocolores || 0)))
  const mejorasHechas = {}
  // Movimientos actualizados: antes de nada que lea potencias (los movimientos al azar y el mejor moveset). `datos` pasa
  // a ser una copia con los valores de la ROM de lo que cambia (la de la app no se toca)
  if (nivelMovs) {
    const r = an.tablaMovs !== null && an.tablaMovs !== undefined ? actualizarMovimientosDS(nds, datos.movimientos, nivelMovs, cambiados, esHGSS ? RUTA_MOVS_HGSS : undefined) : null
    // (una tabla con otro formato devuelve «vacío»: no se ha cambiado nada, así que no cuenta como hecha)
    if (r && r.archivo !== null) {
      const movimientos = { ...datos.movimientos }
      for (const [id, c] of Object.entries(r.cambios)) {
        const m = movimientos[id]
        if (m) movimientos[id] = { ...m, potencia: c.potencia, ...(nivelMovs >= 2 ? { precision: c.precision || m.precision, pp: c.pp } : {}) }
      }
      datos = { ...datos, movimientos }
      mejorasHechas.movimientos = nivelMovs
    } else avisos.push(tx('No encuentro en esta ROM la tabla de movimientos: irán como siempre.', 'Cannot find the move table in this ROM: moves will be as usual.'))
  }
  const todas = Array.from({ length: NUM_ESPECIES - 1 }, (_, i) => i + 1).filter((i) => base[i])
  const TOTAL = (i) => base[i].stats.reduce((s, x) => s + x, 0)
  const nombreTipo = (t) => TIPOS_DS[t] || 'normal'

  // Familias
  const padre = []
  const hijos = Array.from({ length: NUM_ESPECIES }, () => [])
  evos.forEach((lista, i) => {
    if (i >= NUM_ESPECIES) return
    for (const e of lista)
      if (e.destino >= 1 && e.destino < NUM_ESPECIES && padre[e.destino] === undefined) {
        padre[e.destino] = i
        if (!hijos[i].includes(e.destino)) hijos[i].push(e.destino)
      }
  })
  const raiz = (i) => {
    let r = i
    for (let n = 0; n < 5 && padre[r] !== undefined; n++) r = padre[r]
    return r
  }
  const etapa = (i) => {
    let n = 1
    for (let r = i; padre[r] !== undefined && n < 5; r = padre[r]) n++
    return n
  }
  const profundidad = (i) => (hijos[i].length ? 1 + Math.max(...hijos[i].map(profundidad)) : 1)
  const avanzar = (x, n) => {
    for (let k = 0; k < n && hijos[x].length; k++) x = azar.elegir(hijos[x])
    return x
  }
  const final = (x) => avanzar(x, 5)
  const categoria = (i) => (padre[i] === undefined ? (hijos[i].length ? 'basica' : 'unica') : hijos[i].length ? 'media' : 'final')
  const deSuEtapa = (orig, lista) => {
    const c = categoria(orig)
    const misma = lista.filter((x) => categoria(x) === c)
    if (misma.length) return misma
    const parecida = lista.filter((x) => (c === 'unica' ? categoria(x) === 'final' : c === 'final' ? categoria(x) === 'unica' : false))
    return parecida.length ? parecida : lista
  }
  const pool = (sinLeg) => todas.filter((i) => !(sinLeg && legendario(i)))
  const parecidas = (i, lista, usadas) => {
    const t = TOTAL(i)
    for (const margen of [0.1, 0.2, 0.35, 1]) {
      const c = lista.filter((x) => Math.abs(TOTAL(x) - t) <= t * margen)
      const libres = usadas ? c.filter((x) => !usadas.has(x)) : c
      if (libres.length) return libres
      if (c.length && margen === 1) return c
    }
    return lista
  }

  // --- Evoluciones imposibles sin intercambiar: por intercambio → Nv. 37; con objeto → subir de nivel de noche
  // llevándolo (el método 19 de la 4.ª gen: Onix con el Revestimiento Metálico…); Feebas, por belleza (método 15, que en
  // HGSS no se puede subir), al Nv. 20 como en GBA. Las de saber un movimiento (método 20), que con los movimientos al
  // azar puede no aprenderse nunca, por nivel: más o menos al que se aprendía; Mantyke (21, Remoraid en el equipo), al 20.
  // No usa el azar
  const registroEvos = []
  const SIN_MOVIMIENTO = { aipom: 32, bonsly: 17, 'mime-jr': 18, lickitung: 33, tangela: 33, yanma: 33, piloswine: 40 }
  if (ajustes.evoluciones?.imposibles) {
    d.evo.archivos.forEach((e, i) => {
      if (i >= NUM_ESPECIES) return
      for (const x of evos[i]) {
        let nuevo = null
        // Porygon evoluciona dos veces por intercambio: la primera, pronto; Porygon2 → Porygon-Z sigue como los de objeto
        if (alias(i) === 'porygon' && x.metodo === 6) nuevo = [4, 18]
        else if (x.metodo === 5) nuevo = [4, 37]
        else if (x.metodo === 6) nuevo = [19, x.param]
        else if (alias(i) === 'feebas' && x.metodo === 15) nuevo = [4, 20]
        else if (x.metodo === 20 && SIN_MOVIMIENTO[alias(i)]) nuevo = [4, SIN_MOVIMIENTO[alias(i)]]
        else if (alias(i) === 'mantyke' && x.metodo === 21) nuevo = [4, 20]
        if (!nuevo) continue
        pon16(e, x.k * 6, nuevo[0])
        pon16(e, x.k * 6 + 2, nuevo[1])
        registroEvos.push({ de: alias(i), a: alias(x.destino), antes: [x.metodo, x.param], ahora: nuevo })
        x.metodo = nuevo[0]
        x.param = nuevo[1]
      }
    })
    if (registroEvos.length) cambiados.set(an.archivos.evo, escribirNARC(d.evo))
  }

  // Las estadísticas base se vuelven a montar al final de cada parte que las toca
  const guardarPersonal = () => cambiados.set(an.archivos.personal, escribirNARC(d.personal))
  const arm9 = [] // [desplazamiento en el ARM9, bytes]
  // de donde leen el ARM9 las mejoras: en HGSS, una copia con él descomprimido
  let descomprimido = null
  const codigoMejoras = () => (esHGSS ? (descomprimido ||= nds9HGSS(nds)) : nds)
  // Variocolores y MT infinitas: dos cambios en el ARM9 que se buscan por su forma (variocolorDS.js, mtDS.js)
  if (nivelVario) {
    if (an.variocolor) {
      arm9.push(...aplicarVariocolorDS(codigoMejoras(), an, an.variocolor, nivelVario))
      mejorasHechas.variocolores = nivelVario
    } else avisos.push(tx('No encuentro en esta ROM dónde se decide el variocolor: saldrán como siempre.', 'Cannot find where shininess is decided in this ROM: shinies will be as usual.'))
  }
  if (mej.mtInfinitas) {
    try {
      if (!an.mtInfinitas) throw new Error('sin hallazgo')
      arm9.push(...aplicarMTInfinitasDS(codigoMejoras(), an, an.mtInfinitas))
      mejorasHechas.mtInfinitas = true
    } catch {
      avisos.push(tx('No encuentro en esta ROM dónde se gastan las MT: se gastarán como siempre.', 'Cannot find where TMs are used up in this ROM: they will be used up as usual.'))
    }
  }
  // Olvidar MO (olvidarMO.js): dos llamadas, en el ARM9 o en un overlay
  if (mej.olvidarMO) {
    if (an.olvidarMO) {
      arm9.push(...aplicarOlvidarMODS(nds, an.olvidarMO, cambiados))
      mejorasHechas.olvidarMO = true
    } else avisos.push(tx('No encuentro en esta ROM dónde se impide olvidar las MO: no se podrán olvidar.', 'Cannot find where forgetting HMs is blocked in this ROM: HMs cannot be forgotten.'))
  }
  // Texto instantáneo: reescribe en su sitio la tarea que pinta el texto (textoInstantaneoDS.js, solo ARM9)
  if (mej.textoInstantaneo) {
    try {
      if (!an.textoGradual) throw new Error('sin hallazgo')
      arm9.push(...aplicarTextoInstantaneoDS(codigoMejoras(), an, an.textoGradual))
      mejorasHechas.textoInstantaneo = true
    } catch {
      avisos.push(tx('No encuentro en esta ROM dónde se pinta el texto: saldrá como siempre.', 'Cannot find where text is printed in this ROM: it will work as usual.'))
    }
  }

  // --- Tipos (bytes 6 y 7): al azar o por líneas evolutivas, como en GBA ---
  if (ajustes.tipos?.modo && ajustes.tipos.modo !== 'mantener') {
    const nuevos = []
    const unTipo = (evitar) => {
      let t
      do t = azar.elegir(TIPOS_VALIDOS)
      while (t === evitar)
      return t
    }
    for (const i of todas) {
      const doble = base[i].tipos[0] !== base[i].tipos[1]
      if (ajustes.tipos.modo === 'azar' || padre[i] === undefined) {
        const t1 = unTipo(-1)
        nuevos[i] = [t1, doble ? unTipo(t1) : t1]
      }
    }
    if (ajustes.tipos.modo === 'linea') {
      for (const i of [...todas].sort((a, c) => etapa(a) - etapa(c))) {
        if (padre[i] === undefined) continue
        const p = nuevos[padre[i]] || base[padre[i]].tipos
        const gana = base[i].tipos[0] !== base[i].tipos[1] && base[padre[i]].tipos[0] === base[padre[i]].tipos[1]
        nuevos[i] = gana ? [p[0], unTipo(p[0])] : [...p]
      }
    }
    for (const i of todas) {
      if (!nuevos[i]) continue
      base[i].tipos = nuevos[i]
      d.personal.archivos[i][6] = nuevos[i][0]
      d.personal.archivos[i][7] = nuevos[i][1]
    }
    guardarPersonal()
  }

  // --- Habilidades (bytes 22 y 23); el segundo hueco nunca vacío ---
  const nombresHab = datos.habilidades || []
  if (ajustes.habilidades?.modo && ajustes.habilidades.modo !== 'mantener' && nombresHab.length > 1) {
    const permitidas = nombresHab.map((h, i) => (h ? i : 0)).filter((i) => i && i !== 121 && !(ajustes.habilidades.sinSuperguarda && i === SUPERGUARDA) && !(ajustes.habilidades.sinMalas && HABILIDADES_MALAS_DS.includes(i)) && !(ajustes.habilidades.sinTrampa && HABILIDADES_TRAMPA.includes(i)))
    const elegir = (n) => {
      const a = azar.elegir(permitidas)
      if (n < 2) return [a, 0]
      let c
      do c = azar.elegir(permitidas)
      while (c === a)
      return [a, c]
    }
    const nuevas = []
    for (const i of [...todas].sort((a, c) => etapa(a) - etapa(c))) {
      const n = base[i].habilidades[1] && base[i].habilidades[1] !== base[i].habilidades[0] ? 2 : 1
      if (ajustes.habilidades.modo === 'linea' && padre[i] !== undefined && nuevas[padre[i]]) {
        const p = nuevas[padre[i]]
        nuevas[i] = n === 2 ? [p[0], p[1] || elegir(2)[1]] : [p[0], p[1] || p[0]]
      } else nuevas[i] = elegir(n)
    }
    for (const i of todas) {
      if (!nuevas[i][1]) nuevas[i] = [nuevas[i][0], nuevas[i][0]]
      base[i].habilidades = nuevas[i]
      d.personal.archivos[i][22] = nuevas[i][0]
      d.personal.archivos[i][23] = nuevas[i][1]
    }
    guardarPersonal()
  }

  // --- Movimientos por nivel (wotbl: (nivel << 9) | movimiento), como en GBA ---
  const movs = Object.values(datos.movimientos || {})
    .map((m) => ({ id: +m.id, tipo: m.tipo === 'fairy' ? 'normal' : m.tipo, potencia: +m.potencia || 0, precision: +m.precision || 100 }))
    .filter((m) => m.id >= 1 && m.id <= MAX_MOV_DS && m.id !== 165)
  const movPorId = new Map(movs.map((m) => [m.id, m]))
  let aprendizajeCambiado = false
  if (ajustes.movimientos?.modo === 'azar' && movs.length) {
    const movsNivel = ajustes.movimientos.sinMalos ? movs.filter((m) => !MOVIMIENTOS_MALOS.includes(m.id)) : movs
    const danino = movsNivel.filter((m) => m.potencia > 1)
    const buenos = (nivel) => {
      const [min, max] = nivel < 20 ? [35, 75] : nivel < 35 ? [55, 100] : [70, 999]
      return danino.filter((m) => m.potencia >= min && m.potencia <= max && m.precision >= 70)
    }
    const pct = Math.max(0, Math.min(100, +ajustes.movimientos.mismoTipo || 0)) / 100
    const pctDanino = Math.max(0, Math.min(100, +ajustes.movimientos.danino || 0)) / 100
    for (const i of todas) {
      const lista = d.aprendizaje[i]
      if (!lista?.length) continue
      const tipos = base[i].tipos.map(nombreTipo)
      const usados = new Set()
      const nueva = lista.map(([nivel]) => {
        let m
        for (let k = 0; k < 20; k++) {
          let donde = movsNivel
          if (pctDanino > 0 && azar.prob(pctDanino)) donde = buenos(nivel).length ? buenos(nivel) : danino
          const l = azar.prob(pct) ? donde.filter((x) => tipos.includes(x.tipo)) : donde
          m = azar.elegir(l.length ? l : donde)
          if (!usados.has(m.id)) break
        }
        usados.add(m.id)
        return [nivel, m.id]
      })
      const primero = Math.min(...nueva.map(([n]) => n))
      if (!nueva.some(([n, id]) => n === primero && danino.some((x) => x.id === id))) {
        const delTipo = danino.filter((x) => tipos.includes(x.tipo) && x.potencia <= 60)
        const k = nueva.findIndex(([n]) => n === primero)
        nueva[k] = [primero, azar.elegir(delTipo.length ? delTipo : danino.filter((x) => x.potencia <= 60)).id]
      }
      const a = d.apr.archivos[i]
      nueva.forEach(([nivel, id], k) => pon16(a, k * 2, (nivel << 9) | id))
      d.aprendizaje[i] = nueva
    }
    cambiados.set(an.archivos.aprendizaje, escribirNARC(d.apr))
    aprendizajeCambiado = true
  }

  // --- MT (tabla del ARM9; las MO no cambian) y quién aprende cada una (bytes 28–43 de las estadísticas base) ---
  const mtMovs = an.mt ? Array.from({ length: NUM_MT_DS + NUM_MO_DS }, (_, k) => u16(codigo9, an.mt.o + k * 2)) : null
  let mtCambiadas = false
  if (mtMovs && ajustes.mt?.modo === 'azar' && movs.length) {
    const fijos = ajustes.mt.campo ? MT_CAMPO_DS : []
    const prohibidos = new Set([...mtMovs.slice(NUM_MT_DS), ...fijos.map((k) => mtMovs[k]), 165])
    const pctDanino = Math.max(0, Math.min(100, +ajustes.mt.danino || 0)) / 100
    const otros = movs.filter((m) => !prohibidos.has(m.id) && !MOVIMIENTOS_INUTILES.includes(m.id))
    const buenos = otros.filter((m) => m.potencia >= 50)
    const usados = new Set()
    for (let k = 0; k < NUM_MT_DS; k++) {
      if (fijos.includes(k)) continue
      let m
      for (let t = 0; t < 60; t++) {
        m = azar.elegir(azar.prob(pctDanino) && buenos.length ? buenos : otros)
        if (!usados.has(m.id)) break
      }
      usados.add(m.id)
      mtMovs[k] = m.id
    }
    const bytes = new Uint8Array((NUM_MT_DS + NUM_MO_DS) * 2)
    mtMovs.forEach((id, k) => pon16(bytes, k * 2, id))
    arm9.push([an.mt.o, bytes])
    mtCambiadas = true
  }
  const compat = ajustes.compat || { modo: 'mantener', mo: 'original' }
  let compatCambiada = false
  const bitsMT = Array.from({ length: NUM_ESPECIES }, (_, i) => {
    const p = d.personal.archivos[i]
    return Array.from({ length: NUM_MT_DS + NUM_MO_DS }, (_, k) => (p && p.length >= 44 ? ((p[28 + (k >> 3)] >> (k & 7)) & 1) === 1 : false))
  })
  if (mtMovs && (compat.modo !== 'mantener' || compat.mo === 'todos')) {
    const UNIVERSALES = new Set([92, 237, 182, 218, 216, 104, 263, 290, 156, 213, 164, 102, 203, 214, 173, 207, 363, 445])
    const tira = (i, id) => {
      if (compat.modo === 'total') return true
      if (compat.modo === 'azar') return azar.prob(0.45)
      const t = movPorId.get(id)?.tipo
      if (UNIVERSALES.has(id)) return azar.prob(0.9)
      if (base[i].tipos.map(nombreTipo).includes(t)) return azar.prob(0.8)
      return azar.prob(t === 'normal' ? 0.5 : 0.22)
    }
    for (const i of [...todas].sort((a, c) => etapa(a) - etapa(c))) {
      const p = padre[i]
      const deMT = (k) => (compat.modo !== 'mantener' && (k < NUM_MT_DS || compat.mo === 'igual') ? tira(i, mtMovs[k]) || (p !== undefined && bitsMT[p][k]) : bitsMT[i][k])
      bitsMT[i] = bitsMT[i].map((_, k) => (k >= NUM_MT_DS && compat.mo === 'todos' ? true : deMT(k)))
    }
    for (const i of todas) {
      const p = d.personal.archivos[i]
      for (let j = 0; j < 16; j++) p[28 + j] = 0
      bitsMT[i].forEach((x, k) => {
        if (x) p[28 + (k >> 3)] |= 1 << (k & 7)
      })
    }
    guardarPersonal()
    compatCambiada = true
  }

  // --- Capturas más fáciles: ratio mínimo (byte 8). No usa el azar
  const MINIMO_CAPTURA = { facil: 120, muyFacil: 200, maximo: 255 }[ajustes.capturas?.modo]
  if (MINIMO_CAPTURA) {
    for (const i of todas) {
      if (legendario(i) && !ajustes.capturas.legendarios) continue
      const p = d.personal.archivos[i]
      if (p[8] < MINIMO_CAPTURA) p[8] = MINIMO_CAPTURA
    }
    cambiados.set(an.archivos.personal, escribirNARC(d.personal))
  }

  // --- Objetos que llevan los Pokémon, con su propio azar (apagado, no cambia nada de lo demás) ---
  const idDeClave = new Map(Object.entries(datos.objetosGen4 || {}).map(([id, k]) => [k, +id]))
  const llevables = LLEVAR_DS.map((k) => idDeClave.get(k)).filter(Boolean)
  const claveObjeto = (id) => datos.objetosGen4?.[id] || `#${id}`
  const equipados = {}
  // Salvajes: el mismo objeto en los dos huecos de las estadísticas base (bytes 12–15) = lo llevan siempre
  // (pret/pokeplatinum, Pokemon_GiveHeldItem)
  if (ajustes.salvajes.objeto && llevables.length) {
    const azarE = crearAzar(`${ajustes.semilla}|equipados`)
    equipados.salvajes = {}
    for (const i of todas) {
      const objeto = azarE.elegir(llevables)
      pon16(d.personal.archivos[i], 12, objeto)
      pon16(d.personal.archivos[i], 14, objeto)
      equipados.salvajes[alias(i)] = claveObjeto(objeto)
    }
    cambiados.set(an.archivos.personal, escribirNARC(d.personal))
  }

  // Los 4 últimos movimientos que sabe a ese nivel
  const movimientosA = (esp, nivel) => {
    const lista = (d.aprendizaje[esp] || []).filter(([n]) => n <= nivel).map(([, id]) => id)
    const out = []
    for (let k = lista.length - 1; k >= 0 && out.length < 4; k--) if (!out.includes(lista[k])) out.unshift(lista[k])
    while (out.length < 4) out.push(0)
    return out
  }

  // --- Iniciales ---
  const INICIALES = F.iniciales || INICIALES_DP
  let iniciales = [...INICIALES]
  let inicialesTirada = null // el orden de la búsqueda, si luego se le da la vuelta
  if (ajustes.iniciales.modo !== 'mantener') {
    if (!an.iniciales) avisos.push(tx('No encuentro los iniciales en la ROM: se quedan los de siempre.', 'Starters not found in the ROM: they stay the original ones.'))
    else {
      let candidatas = pool(ajustes.iniciales.sinLegendarios)
      if (ajustes.iniciales.modo === 'tresEtapas') candidatas = candidatas.filter((i) => padre[i] === undefined && profundidad(i) === 3)
      const tiposDe = (i) => [...new Set(base[i].tipos.map(nombreTipo))]
      let elegidas = null
      if (ajustes.iniciales.triangulo === 'clasico') {
        const porTipo = ['grass', 'fire', 'water'].map((t) => candidatas.filter((i) => tiposDe(i).includes(t)))
        if (porTipo.every((l) => l.length)) {
          elegidas = porTipo.map((l) => azar.elegir(l))
          const limpias = sinInicialRepetido(elegidas, porTipo, ajustes.semilla)
          // los entrenadores se sortean con lo que salió (mismas tiradas) y al final se corrige a quien lleve el cambiado
          if (limpias.some((x, k) => x !== elegidas[k])) {
            inicialesTirada = elegidas
            elegidas = limpias
          }
        } else avisos.push(tx('No hay iniciales de Planta, Fuego y Agua con esas opciones: van al azar.', 'There are no Grass, Fire and Water starters with those options: they are random.'))
      } else if (ajustes.iniciales.triangulo === 'cualquiera') {
        const FUERTE = { fighting: ['normal', 'rock', 'steel', 'ice', 'dark'], flying: ['fighting', 'bug', 'grass'], poison: ['grass'], ground: ['poison', 'rock', 'steel', 'fire', 'electric'], rock: ['flying', 'bug', 'fire', 'ice'], bug: ['grass', 'psychic', 'dark'], ghost: ['ghost', 'psychic'], steel: ['rock', 'ice'], fire: ['bug', 'steel', 'grass', 'ice'], water: ['ground', 'rock', 'fire'], grass: ['ground', 'rock', 'water'], electric: ['flying', 'water'], psychic: ['fighting', 'poison'], ice: ['flying', 'ground', 'grass', 'dragon'], dragon: ['dragon'], dark: ['ghost', 'psychic'] }
        const gana = (x, y) => tiposDe(x).some((a) => tiposDe(y).some((c) => (FUERTE[a] || []).includes(c)))
        const repartido = ajustes.iniciales.trianguloRepartido !== false
        if (repartido) elegidas = trianguloDeTipos({ candidatas, tiposDe, semilla: ajustes.semilla })
        for (let intento = 0; !repartido && intento < 4000 && !elegidas; intento++) {
          const [x, y, z] = [azar.elegir(candidatas), azar.elegir(candidatas), azar.elegir(candidatas)]
          if (new Set([x, y, z]).size === 3 && gana(x, y) && gana(y, z) && gana(z, x) && !gana(y, x) && !gana(z, y) && !gana(x, z)) elegidas = [x, y, z]
        }
        if (!elegidas) avisos.push(tx('No encontré un triángulo de tipos con esas opciones: van al azar.', 'No type triangle found with those options: starters are random.'))
        else if (ajustes.iniciales.rivalFuerte) {
          inicialesTirada = elegidas
          elegidas = ordenDelRival(elegidas)
        }
      }
      if (!elegidas) elegidas = azar.barajar(candidatas).slice(0, 3)
      iniciales = elegidas
    }
    // HGSS: van en el código comprimido (hgssDS.js); si no caben al volver a comprimirlo, los de siempre
    if (esHGSS && an.iniciales) {
      const puestos = ponerInicialesHGSS(nds, an.iniciales, iniciales)
      if (!puestos) {
        avisos.push(tx('No he podido cambiar los iniciales en esta ROM: se quedan los de siempre.', 'Could not change the starters in this ROM: they stay the original ones.'))
        iniciales = [...INICIALES]
        inicialesTirada = null
      } else {
        arm9.push(puestos.parche)
        cambiados.set(puestos.overlay.archivo, puestos.overlay.datos)
        if (an.comparaInicial?.length) {
          const guiones = leerNARC(nds.leer(an.guiones))
          for (const x of an.comparaInicial) pon16(guiones.archivos[x.guion], x.o, iniciales[x.k])
          cambiados.set(an.guiones, escribirNARC(guiones))
        } else avisos.push(tx('No encuentro en los guiones dónde se mira tu inicial: tu rival puede llevar el mismo que tú.', 'Cannot find where scripts check your starter: your rival may carry the same one as you.'))
        const r = textosInicialesHGSS(nds.leer(an.textos), iniciales, (i) => base[i].tipos.map(nombreTipo), an.juego.idioma, datos.caracteres)
        if (r) cambiados.set(an.textos, r.msg)
        if (!r) avisos.push(tx('No encuentro los textos de las tres Poké Balls: dirán los nombres de siempre.', 'Poké Ball screen texts not found: they will say the original names.'))
        else if (r.tipoViejo) avisos.push(tx('En la pantalla de las tres Poké Balls, el tipo que dice el texto puede ser el del inicial de antes.', 'On the Poké Ball screen, the type named in the text may be the original starter’s.'))
      }
    } else if (!esHGSS && an.iniciales) {
      const porArchivo = new Map()
      for (const x of an.iniciales) {
        const b = porArchivo.get(x.archivo) || nds.leer(x.archivo)
        iniciales.forEach((e, k) => pon32(b, x.o + k * 4, e))
        porArchivo.set(x.archivo, b)
      }
      if (an.maletin) {
        const b = porArchivo.get(an.maletin.archivo) || nds.leer(an.maletin.archivo)
        parchearMaletin(b, an.maletin)
        porArchivo.set(an.maletin.archivo, b)
      } else avisos.push(tx('No encuentro el dibujo del maletín: enseñará los iniciales de siempre (te dará los nuevos).', 'Briefcase graphics not found: it will show the original starters (you still get the new ones).'))
      for (const [a, b] of porArchivo) cambiados.set(a, b)
      // las comparaciones de los guiones, con los nuevos (si no, Barry elige siempre el mismo)
      if (an.comparaInicial?.length && an.guiones !== null && an.guiones !== undefined) {
        const guiones = leerNARC(nds.leer(an.guiones))
        for (const x of an.comparaInicial) pon16(guiones.archivos[x.guion], x.o, iniciales[x.k])
        cambiados.set(an.guiones, escribirNARC(guiones))
      } else avisos.push(tx('No encuentro en los guiones dónde se mira tu inicial: Barry puede llevar el mismo que tú.', 'Cannot find where scripts check your starter: Barry may carry the same one as you.'))
      // El inicial que nombran (y usa en la demostración) tu rival y tu compañero lo calcula el ARM9 (codigoDS.js)
      if (an.nombresInicial !== null && an.nombresInicial !== undefined) arm9.push(...aplicarNombresInicialDS(arm9De(nds), an.nombresInicial, iniciales))
      else avisos.push(tx('Cuando tu rival o tu compañero digan el nombre de su inicial saldrán los de siempre. Sus equipos sí cambian.', 'When your rival or partner name their starter, the original ones will still show up. Their teams do change.'))
      const msg = an.textos !== null && an.textos !== undefined ? textosMaletin(nds.leer(an.textos), iniciales, (i) => base[i].tipos.map(nombreTipo), F.bancos) : null
      if (msg) cambiados.set(an.textos, msg)
      else avisos.push(tx('No encuentro los textos del maletín: dirán los nombres de siempre.', 'Briefcase texts not found: they will say the original names.'))
    }
  }

  // --- Salvajes ---
  // Huecos con especie (desplazamiento, ancho: 4 = de 32 bits) de cada tabla
  const HIERBA = Array.from({ length: 12 }, (_, k) => 8 + k * 8)
  const SUELTOS = [100, 104, 108, 112, 116, 120, 124, 128, 132, 136, ...Array.from({ length: 10 }, (_, k) => 164 + k * 4)]
  const AGUA = [204, 248, 292, 336, 380].flatMap((o) => Array.from({ length: 5 }, (_, k) => o + 8 + k * 8))
  const huecos = [...HIERBA, ...SUELTOS, ...AGUA]
  const registroSalvajes = []
  const registroEspeciales = []
  {
    const { modo, sinLegendarios, subirNivel, mismaEtapa } = ajustes.salvajes
    // En HGSS, Unown no puede salir en sitio de otro: sin los puzles de las Ruinas Alfa no hay combate, y en el Concurso
    // de Bichos el juego elegiría su letra de una lista vacía (pret/pokeheartgold, encounter_check.c)
    const destino = esHGSS ? pool(sinLegendarios).filter((i) => i !== UNOWN && !deVagante.has(i)) : pool(sinLegendarios)
    const mult = 1 + Math.max(0, +subirNivel || 0) / 100
    const azarMismo = crearAzar(`${ajustes.semilla}|mismo`)
    // «1 a 1» y «por fuerza»: a cada especie de antes, siempre la misma nueva en toda la ROM
    let global = null
    const repartir = (originales) => {
      global = new Map()
      const usadas = new Set()
      const barajadas = {}
      const siguiente = {}
      const turno = (o) => {
        const c = mismaEtapa ? categoria(o) : 'todas'
        barajadas[c] ||= azar.barajar(mismaEtapa ? deSuEtapa(o, destino) : destino)
        siguiente[c] = (siguiente[c] || 0) + 1
        return barajadas[c][(siguiente[c] - 1) % barajadas[c].length]
      }
      for (const o of [...originales].sort((a, b) => a - b)) {
        const n = modo === 'fuerza' ? azar.elegir(parecidas(o, mismaEtapa ? deSuEtapa(o, destino) : destino, usadas)) : turno(o)
        usadas.add(n)
        global.set(o, n)
      }
      // ninguna se queda como era (con todo repartido, para que la nueva no sea la de otra)
      for (const [o, n] of global) {
        if (n !== o) continue
        let lista = (mismaEtapa ? deSuEtapa(o, destino) : destino).filter((i) => i !== o)
        if (modo === 'fuerza') lista = parecidas(o, lista, usadas)
        const otra = otraQueNoSea(o, lista, usadas, azarMismo)
        usadas.add(otra)
        global.set(o, otra)
      }
    }
    // La especie nueva de cada una en una tabla («por zona»: la misma dentro de la tabla)
    const cambiadorDe = () => {
      const local = new Map()
      return (orig) => {
        if (modo === 'zona') {
          if (!local.has(orig)) {
            const lista = mismaEtapa ? deSuEtapa(orig, destino) : destino
            const sorteada = azar.elegir(lista)
            local.set(orig, sorteada === orig ? otraQueNoSea(orig, lista, null, azarMismo) : sorteada)
          }
          return local.get(orig)
        }
        return global ? (global.get(orig) ?? orig) : orig
      }
    }
    if (!esHGSS && (modo === 'unoAuno' || modo === 'fuerza')) {
      const originales = new Set()
      for (const t of d.salvajes.archivos) if (t.length >= TAM_ENCUENTRO) for (const o of huecos) if (u32(t, o) > 0 && u32(t, o) < NUM_ESPECIES) originales.add(u32(t, o))
      repartir(originales)
    }
    if (esHGSS) {
      const r = salvajesHGSS(nds, an, {
        tablas: d.salvajes.archivos,
        cambiados,
        cambiadorDe: modo === 'mantener' ? null : cambiadorDe,
        originales: (o) => (modo === 'unoAuno' || modo === 'fuerza') && repartir(o),
        mult,
        alias,
        zonaApp: (z) => zonaEnLaApp(z, datos.zonasApp)
      })
      registroSalvajes.push(...r.salvajes)
      registroEspeciales.push(...r.especiales)
      if (modo !== 'mantener' || mult > 1) cambiados.set(an.archivos.salvajes, escribirNARC(d.salvajes))
    } else {
    d.salvajes.archivos.forEach((t, w) => {
      if (t.length < TAM_ENCUENTRO) return
      const nuevaDe = cambiadorDe()
      const cambiar = (o) => {
        const orig = u32(t, o)
        if (!orig || orig >= NUM_ESPECIES) return orig
        const n = nuevaDe(orig)
        pon32(t, o, n)
        return n
      }
      if (modo !== 'mantener') huecos.forEach(cambiar)
      // niveles (en la hierba, uno por hueco; en el agua, máximo y mínimo)
      if (mult > 1) {
        for (const o of HIERBA) if (u32(t, o)) pon32(t, o - 4, Math.min(100, Math.round(u32(t, o - 4) * mult)))
        for (const o of AGUA)
          if (u32(t, o)) {
            const max = Math.min(100, Math.round(t[o - 4] * mult))
            t[o - 3] = Math.min(max, Math.round(t[o - 3] * mult))
            t[o - 4] = max
          }
      }
      const zonasW = (an.zonas[w] || []).map((z) => zonaEnLaApp(z, datos.zonasApp))
      const reg = { tabla: w, zonas: [...new Set(zonasW)] }
      if (u32(t, 0)) reg.tierra = HIERBA.map((o) => [u32(t, o - 4), u32(t, o - 4), alias(u32(t, o))])
      const sueltos = (desde, n) => Array.from({ length: n }, (_, k) => u32(t, desde + k * 4)).filter((x) => x > 0 && x < NUM_ESPECIES).map(alias)
      if (u32(t, 0)) {
        reg.dia = sueltos(108, 2)
        reg.noche = sueltos(116, 2)
        reg.enjambre = sueltos(100, 2)
        reg.radar = sueltos(124, 4)
      }
      const agua = (o) => (u32(t, o) ? Array.from({ length: 5 }, (_, k) => [t[o + 5 + k * 8], t[o + 4 + k * 8], alias(u32(t, o + 8 + k * 8))]) : null)
      if (agua(204)) reg.agua = agua(204)
      if (agua(248)) reg.roca = agua(248)
      const pesca = [292, 336, 380].map(agua)
      if (pesca.some(Boolean)) reg.pesca = pesca.map((x) => x || [])
      registroSalvajes.push(reg)
    })
    if (modo !== 'mantener' || mult > 1) cambiados.set(an.archivos.salvajes, escribirNARC(d.salvajes))
    }

    // --- Feebas, los árboles con miel, el Jardín Trofeo y los diarios del Gran Pantano: con el mismo modo y su azar ---
    if (modo !== 'mantener' && an.especiales !== null && an.especiales !== undefined) {
      const narc = leerNARC(nds.leer(an.especiales))
      const bien = Object.entries(ESPECIALES).every(([m, n]) => narc.archivos[m]?.length === n * 4 && Array.from({ length: n }, (_, k) => u32(narc.archivos[m], k * 4)).every((x) => x > 0 && x < NUM_ESPECIES))
      if (!bien) avisos.push(tx('No reconozco los datos de Feebas, la miel, el Jardín Trofeo y el Gran Pantano: se quedan como estaban.', 'The Feebas, honey tree, Trophy Garden and Great Marsh data look different: they are left as they were.'))
      else {
        const azarEsp = crearAzar(`${ajustes.semilla}|especiales`)
        const otra = (orig) => {
          let lista = (mismaEtapa ? deSuEtapa(orig, destino) : destino).filter((i) => i !== orig)
          if (modo === 'fuerza') lista = parecidas(orig, lista, null)
          return azarEsp.elegir(lista)
        }
        // en «1 a 1», la misma pareja que en la hierba; una especie que solo sale aquí, siempre por la misma
        const pareja = new Map(global || [])
        for (const m of Object.keys(ESPECIALES)) {
          const t = narc.archivos[m]
          const local = modo === 'zona' ? new Map() : pareja
          for (let k = 0; k < ESPECIALES[m]; k++) {
            const orig = u32(t, k * 4)
            if (!local.has(orig)) local.set(orig, otra(orig))
            pon32(t, k * 4, local.get(orig))
          }
        }
        cambiados.set(an.especiales, escribirNARC(narc))

        // al registro, para las sugerencias de cada zona: los niveles salen del juego (miel 5–15, Feebas 10–20) y, en
        // el pantano y el jardín, de los huecos de hierba de esa zona
        const especiesDe = (m) => Array.from({ length: ESPECIALES[m] }, (_, k) => alias(u32(narc.archivos[m], k * 4)))
        const enZona = (nombre) => zonaEnLaApp(nombre, datos.zonasApp)
        const nivelesDe = (zona) => {
          const n = registroSalvajes.filter((r) => r.zonas.includes(zona) && r.tierra).flatMap((r) => r.tierra.map((x) => x[0]))
          return n.length ? [Math.min(...n), Math.max(...n)] : null
        }
        const miel = an.juego.clave === 'p' ? [5, 6, 7] : [2, 3, 4]
        miel.forEach((m, i) => especiesDe(m).forEach((a, k) => registroEspeciales.push({ zonas: ARBOLES_MIEL.map(enZona), metodo: 'walk', alias: a, min: 5, max: 15, prob: i === 2 ? 1 : PROB_ARBOL[k] / 2 })))
        for (const [nombre, ms, prob] of [['Trophy Garden', [8], 10], ['Great Marsh', [9, 10], 10]]) {
          const zona = enZona(nombre)
          const niveles = nivelesDe(zona)
          if (niveles) for (const a of new Set(ms.flatMap(especiesDe))) registroEspeciales.push({ zonas: [zona], metodo: 'walk', alias: a, min: niveles[0], max: niveles[1], prob })
        }
        for (const metodo of ['old-rod', 'good-rod', 'super-rod']) registroEspeciales.push({ zonas: [enZona('Mt. Coronet')], metodo, alias: especiesDe(0)[0], min: 10, max: 20, prob: 5 })
      }
    }
  }

  // --- Regalos y fijos: cada especie pasa a ser siempre la misma; un legendario, por otro si se pide ---
  const registroEstaticos = []
  const puestosFijos = new Set() // los que han tocado en regalos, fijos y fósiles
  if (ajustes.estaticos?.modo && ajustes.estaticos.modo !== 'mantener' && an.estaticos && an.guiones !== null) {
    const guiones = cambiados.has(an.guiones) ? leerNARC(cambiados.get(an.guiones)) : leerNARC(nds.leer(an.guiones))
    const cambio = new Map()
    const usadas = new Set()
    const normales = pool(ajustes.salvajes.sinLegendarios).filter((i) => !legendario(i) && !(esHGSS && i === UNOWN) && !deVagante.has(i))
    const legendarios = todas.filter((i) => legendario(i) && !deVagante.has(i))
    // En Platino van con su propio azar: activarlos al rehacer una ROM con su semilla no cambia nada más
    const azarFijos = an.juego.familia !== 'dp' ? crearAzar(`${ajustes.semilla}|estaticos`) : azar
    for (const x of an.estaticos) {
      if (!cambio.has(x.especie)) {
        const esLeg = legendario(x.especie) && ajustes.estaticos.legendarios
        let lista = esLeg ? legendarios : normales
        if (!esLeg && ajustes.salvajes.mismaEtapa) {
          const misma = lista.filter((i) => etapa(i) === etapa(x.especie))
          if (misma.length) lista = misma
        }
        if (ajustes.estaticos.modo === 'fuerza') lista = parecidas(x.especie, lista, usadas)
        const libres = lista.filter((i) => !usadas.has(i) && i !== x.especie)
        const n = azarFijos.elegir(libres.length ? libres : lista)
        usadas.add(n)
        cambio.set(x.especie, n)
      }
      const n = cambio.get(x.especie)
      puestosFijos.add(n)
      // en HGSS la especie va escrita en varias órdenes del guion (su grito, su dibujo, lo que se compara)
      for (const o of x.sitios || [x.o + 2]) pon16(guiones.archivos[x.guion], o, n)
      // una entrada por sitio: a Giratina se la encuentra en el Mundo Distorsión y en la Cueva Retorno
      const zona = zonaEnLaApp(x.zona, datos.zonasApp)
      if (!registroEstaticos.some((r) => r.antes === alias(x.especie) && r.zona === zona))
        registroEstaticos.push({ antes: alias(x.especie), ahora: alias(n), tipo: x.tipo, nivel: x.nivel, zona })
    }
    cambiados.set(an.guiones, escribirNARC(guiones))
    // los fósiles (tabla del ARM9), con su propio azar
    if (an.fosiles) {
      const azarF = crearAzar(`${ajustes.semilla}|fosiles`)
      const bytes = new Uint8Array(28)
      FOSILES_DS.forEach((x, k) => pon16(bytes, k * 2, x))
      for (let k = 0; k < 7; k++) {
        const viejo = FOSILES_DS[k * 2 + 1]
        let lista = normales
        if (ajustes.salvajes.mismaEtapa) {
          const misma = lista.filter((i) => etapa(i) === etapa(viejo))
          if (misma.length) lista = misma
        }
        if (ajustes.estaticos.modo === 'fuerza') lista = parecidas(viejo, lista, usadas)
        const libres = lista.filter((i) => !usadas.has(i) && i !== viejo)
        const n = azarF.elegir(libres.length ? libres : lista)
        usadas.add(n)
        puestosFijos.add(n)
        pon16(bytes, k * 4 + 2, n)
        registroEstaticos.push({ antes: alias(viejo), ahora: alias(n), tipo: 'regalo', nivel: 20, zona: zonaEnLaApp(an.fosiles.zona || 'Oreburgh City', datos.zonasApp) })
      }
      if (an.fosiles.overlay !== undefined) {
        const x = parchearOverlayHGSS(nds, an.fosiles.overlay, an.fosiles.o, bytes)
        cambiados.set(x.archivo, x.datos)
        if (x.suelto) sueltos.push(x.id)
      } else arm9.push([an.fosiles.o, bytes])
    }
    // los diálogos del mapa que nombran al de antes («¡Cuida bien de EEVEE!»)
    if (an.textos !== null && an.textos !== undefined) {
      const msg = cambiados.has(an.textos) ? leerNARC(cambiados.get(an.textos)) : leerNARC(nds.leer(an.textos))
      const banco = F.bancos?.nombres ?? 362
      const nombres = msg.archivos[banco] && leerTextos(msg.archivos[banco]).textos
      if (nombres?.length >= NUM_ESPECIES) {
        let tocados = 0
        for (const w of new Set(an.estaticos.map((x) => x.texto).filter((w) => w !== null && msg.archivos[w]))) {
          const t = leerTextos(msg.archivos[w])
          const pares = an.estaticos.filter((x) => x.texto === w).flatMap((x) => conArticulo(nombres[x.especie], nombres[cambio.get(x.especie)], an.juego.idioma))
          let n = 0
          t.textos = t.textos.map((cs) => {
            const r = cambiarNombres(cs, pares)
            n += r.n
            return r.codigos
          })
          if (n) {
            msg.archivos[w] = escribirTextos(t)
            tocados++
          }
        }
        if (tocados) cambiados.set(an.textos, escribirNARC(msg))
      }
    }
  }

  // --- Lo que va en el código: los que vagan, Dialga y Palkia (DP) y la demostración de captura. Opción aparte y
  // con su propio azar: apagada, una ROM rehecha con su semilla sale como antes (y no cambia a quien ya vaga) ---
  if (ajustes.estaticos?.vagantes && ajustes.estaticos.modo !== 'mantener') {
    const familia = an.juego.familia
    const azarV = crearAzar(`${ajustes.semilla}|vagantes`)
    const normales = pool(ajustes.salvajes.sinLegendarios).filter((i) => !legendario(i) && !(esHGSS && i === UNOWN))
    const legendarios = todas.filter(legendario)
    const usadas = new Set(puestosFijos)
    // Al acabar un combate salvaje el juego busca al vagante POR ESPECIE (RoamerAfterBattle): si la suya saliera
    // además en la hierba, capturar al salvaje daría por capturado al vagante. Fuera las que salgan en algún sitio
    const enSalvajes = new Set(iniciales)
    if (esHGSS) for (const e of especiesSalvajesHGSS(nds, an, d.salvajes.archivos, cambiados)) enSalvajes.add(e)
    for (const t of d.salvajes.archivos)
      if (t.length >= TAM_ENCUENTRO) for (const o of huecos) if (u32(t, o) > 0 && u32(t, o) < NUM_ESPECIES) enSalvajes.add(u32(t, o))
    if (an.especiales !== null && an.especiales !== undefined) {
      const narc = leerNARC(cambiados.get(an.especiales) || nds.leer(an.especiales))
      for (const [m, n] of Object.entries(ESPECIALES)) for (let k = 0; k < n && k * 4 + 4 <= (narc.archivos[m]?.length || 0); k++) enSalvajes.add(u32(narc.archivos[m], k * 4))
    }
    const elegir = (viejo, sinSalvajes) => {
      let lista = legendario(viejo) && ajustes.estaticos.legendarios ? legendarios : normales
      const vale = (i) => i !== viejo && !usadas.has(i) && !(sinSalvajes && enSalvajes.has(i))
      let libres = lista.filter(vale)
      if (!libres.length) libres = todas.filter(vale)
      if (!libres.length) return viejo
      if (ajustes.estaticos.modo === 'fuerza') libres = parecidas(viejo, libres, usadas)
      const n = azarV.elegir(libres)
      usadas.add(n)
      return n
    }
    const apuntar = (viejo, nuevo, tipo, nivel, zona) => registroEstaticos.push({ antes: alias(viejo), ahora: alias(nuevo), tipo, nivel, zona })

    if (an.vagantes) {
      const huecos = HUECOS_VAGANTES[familia]
      const nuevas = huecos.map(([viejo, nivel]) => {
        if (viejo === 491) return viejo // Darkrai: de evento
        const n = elegir(viejo, true)
        if (n !== viejo) apuntar(viejo, n, 'errante', nivel, '')
        return n
      })
      arm9.push(...aplicarVagantesDS(codigo9, familia, an.vagantes, nuevas))
      if (familia === 'pt' && (!an.cuevaVeraz || an.guiones === null))
        avisos.push(tx('Ojo con la Pokédex Nacional: pide haber visto a Uxie, Mesprit, Azelf y Giratina, y al cambiarlos puede que no los llegues a ver.', 'Mind the National Pokédex: it requires having seen Uxie, Mesprit, Azelf and Giratina, and with them replaced you may never see them.'))
    } else avisos.push(tx('No encuentro en esta ROM el código de los que vagan: saldrán los de siempre.', 'Cannot find the roaming Pokémon code in this ROM: the original ones will roam.'))

    if (familia === 'dp') {
      if (an.dialgaPalkia && an.guiones !== null) {
        const guiones = cambiados.has(an.guiones) ? leerNARC(cambiados.get(an.guiones)) : leerNARC(nds.leer(an.guiones))
        const nuevos = [elegir(483, false), elegir(484, false)]
        for (const o of an.dialgaPalkia.sitios) {
          pon16(guiones.archivos[an.dialgaPalkia.guion], o + 4, nuevos[0])
          pon16(guiones.archivos[an.dialgaPalkia.guion], o + 10, nuevos[1])
        }
        cambiados.set(an.guiones, escribirNARC(guiones))
        const k = an.juego.clave === 'p' ? 1 : 0
        apuntar(483 + k, nuevos[k], 'fijo', 47, zonaEnLaApp('Spear Pillar', datos.zonasApp))
      } else avisos.push(tx('No encuentro en esta ROM el combate de Dialga y Palkia: se quedan como estaban.', 'Cannot find the Dialga and Palkia battle in this ROM: they stay as they were.'))
    }
    // El Bidoof de la demostración (con su azar): sin fantasmas, que el primer ataque de tu compañero no le daría
    if (an.demo !== null && an.demo !== undefined) {
      const lista = normales.filter((i) => i !== 399 && padre[i] === undefined && !base[i].tipos.map(nombreTipo).includes('ghost'))
      if (lista.length) arm9.push(...aplicarDemoDS(an.demo, crearAzar(`${ajustes.semilla}|demo`).elegir(lista)))
    }
  }

  // Platino: a Uxie, Azelf y Giratina solo se les apunta como vistos al combatirlos, así que si están cambiados (fijos
  // o vagantes) la Cueva Veraz los marca, para no perder la Pokédex Nacional
  const vagan = ajustes.estaticos?.vagantes && ajustes.estaticos.modo !== 'mantener' && an.vagantes
  const fijosCambiados = registroEstaticos.some((r) => ['uxie', 'azelf', 'giratina', 'giratina-altered'].includes(r.antes))
  if (an.juego.familia === 'pt' && (vagan || fijosCambiados) && an.cuevaVeraz && an.guiones !== null) {
    const guiones = cambiados.has(an.guiones) ? leerNARC(cambiados.get(an.guiones)) : leerNARC(nds.leer(an.guiones))
    const x = an.cuevaVeraz
    guiones.archivos[x.guion] = marcarVistosDS(guiones.archivos[x.guion], x.o)
    cambiados.set(an.guiones, escribirNARC(guiones))
  }

  // Diamante y Perla: lo mismo con Uxie y Azelf, que allí se apuntan enseñando su imagen antes de su combate
  if (an.juego.familia === 'dp' && an.estaticos && an.guiones !== null && cambiados.has(an.guiones)) {
    const guiones = leerNARC(cambiados.get(an.guiones))
    const lago = an.estaticos.filter((x) => x.op === 0x2bd && (x.especie === 480 || x.especie === 482) && h16(guiones.archivos[x.guion], x.o + 2) !== x.especie)
    for (const x of lago) guiones.archivos[x.guion] = enseniarAntesDS(guiones.archivos[x.guion], x.o, x.especie)
    if (lago.length) cambiados.set(an.guiones, escribirNARC(guiones))
  }

  // --- Tu inicial y los Pokémon de regalo, con un objeto: el parámetro de «dar Pokémon» en los guiones ---
  {
    const quienes = (an.dados || []).filter((x) => (x.inicial ? ajustes.iniciales.objeto : ajustes.iniciales.objetoRegalos))
    if (ajustes.iniciales.objeto && !quienes.some((x) => x.inicial)) avisos.push(tx('No encuentro dónde el juego te da el inicial: irá sin objeto.', 'Cannot find where the game gives you the starter: it will hold no item.'))
    if (quienes.length && llevables.length && an.guiones !== null) {
      const guiones = cambiados.has(an.guiones) ? leerNARC(cambiados.get(an.guiones)) : leerNARC(nds.leer(an.guiones))
      const azarR = crearAzar(`${ajustes.semilla}|regalo-equipado`)
      const azarI = crearAzar(`${ajustes.semilla}|inicial-equipado`)
      for (const x of quienes) {
        const objeto = (x.inicial ? azarI : azarR).elegir(llevables)
        pon16(guiones.archivos[x.guion], x.o, objeto)
        if (x.inicial) equipados.inicial = claveObjeto(objeto)
        else (equipados.regalos ||= []).push(claveObjeto(objeto))
      }
      cambiados.set(an.guiones, escribirNARC(guiones))
    }
  }

  // --- Objetos del suelo: mezclados (cada Poké Ball, el objeto de otra) o al azar entre los del juego ---
  const registroSuelo = []
  const azar2 = crearAzar(`${ajustes.semilla}|objetos`)
  const buenos = (() => {
    const id = new Map(Object.entries(datos.objetosGen4 || {}).map(([k, v]) => [v, +k]))
    const out = []
    for (const [k, peso] of BUENOS_DS) if (id.has(k)) for (let n = 0; n < peso; n++) out.push(id.get(k))
    // y todas las MT, una vez cada una
    for (let k = 328; k <= 419; k++) out.push(k)
    return out
  })()
  if (ajustes.objetosSuelo?.modo && ajustes.objetosSuelo.modo !== 'mantener' && an.objetosSuelo?.length && an.guiones !== null) {
    const guiones = cambiados.has(an.guiones) ? leerNARC(cambiados.get(an.guiones)) : leerNARC(nds.leer(an.guiones))
    const g = guiones.archivos[an.objetosSuelo[0].guion]
    const sitios = an.objetosSuelo.filter((x) => !NO_TOCAR_DS(u16(g, x.o)))
    const antes = sitios.map((x) => [u16(g, x.o), u16(g, x.o + 6)])
    // un sorteo por sitio, como antes de vetar los malos: lo demás sale igual con la misma semilla
    const nuevos = ajustes.objetosSuelo.modo === 'mezclar' ? azar.barajar(antes) : antes.map(([, q]) => [azar.elegir(buenos), q])
    for (const n of nuevos) if (MALOS_DS.has(datos.objetosGen4?.[n[0]])) n[0] = azar2.elegir(buenos)
    sitios.forEach((x, k) => {
      pon16(g, x.o, nuevos[k][0])
      pon16(g, x.o + 6, ES_MT_DS(nuevos[k][0]) ? 1 : nuevos[k][1])
      registroSuelo.push([antes[k][0], nuevos[k][0]])
    })
    // los que te dan los personajes
    if (ajustes.objetosSuelo.regalos && an.regalos) {
      const dadas = new Set() // las MT ya repartidas, para no dar dos veces la misma
      const repartir = (lista, azarR, azarC) => {
        const ant = lista.map((x) => u16(guiones.archivos[x.guion], x.o))
        // al mezclar se barajan las posiciones (las mismas tiradas), para saber de dónde viene cada número
        const de = ajustes.objetosSuelo.modo === 'mezclar' ? azarR.barajar(ant.map((_, k) => k)) : null
        const nue = de ? de.map((k) => ant[k]) : ant.map(() => azarR.elegir(buenos))
        // Lo del Subsuelo (ajeno) gasta su tirada como antes, para que el resto salga igual, pero no se escribe. Las MT,
        // las balls y la Master Ball se deciden aparte, con su propio azar; al mezclar, lo demás se mezcla entre sí
        const esBall = (i) => BALLS_DE_REGALO_DS.includes(i)
        const conClase = (i) => ES_MT_DS(i) || esBall(i) || i === MASTER_BALL_DS
        const normal = (k) => !lista[k].ajeno && !conClase(ant[k])
        const mezcla = de ? de.filter(normal).map((k) => ant[k]) : null
        lista.forEach((x, k) => {
          const b = guiones.archivos[x.guion]
          let n = nue[k]
          if (MALOS_DS.has(datos.objetosGen4?.[n])) n = azarR.elegir(buenos)
          if (x.ajeno) return
          const era = ant[k]
          if (era === MASTER_BALL_DS) n = era
          else if (esBall(era)) n = azarC.elegir(buenos.filter((i) => !ES_MT_DS(i))) // una ball de regalo pasa a otro objeto útil
          else if (ES_MT_DS(era)) {
            n = azarC.elegir(Array.from({ length: NUM_MT_DS }, (_, j) => 328 + j).filter((i) => i !== era && !dadas.has(i)))
            dadas.add(n)
          } else if (mezcla) {
            n = mezcla.shift()
            if (MALOS_DS.has(datos.objetosGen4?.[n])) n = azarC.elegir(buenos)
          }
          pon16(b, x.o, n)
          if (ES_MT_DS(n)) pon16(b, x.o + 6, 1)
          registroSuelo.push([ant[k], n])
        })
      }
      repartir(an.regalos.filter((x) => !x.trasMochila), azar2, crearAzar(`${ajustes.semilla}|regalos-clase`))
      // los de HGSS que miran antes la mochila, con su propio azar
      const tarde = crearAzar(`${ajustes.semilla}|regalos-mochila`)
      repartir(an.regalos.filter((x) => x.trasMochila), tarde, tarde)
    }
    cambiados.set(an.guiones, escribirNARC(guiones))
  }
  // los ocultos (tabla del ARM9)
  if (ajustes.objetosSuelo?.modo && ajustes.objetosSuelo.modo !== 'mantener' && ajustes.objetosSuelo.ocultos && an.ocultos) {
    const bytes = codigo9.slice(an.ocultos.o, an.ocultos.o + an.ocultos.n * 8)
    const ks = Array.from({ length: an.ocultos.n }, (_, k) => k).filter((k) => !NO_TOCAR_DS(u16(bytes, k * 8)))
    const ant = ks.map((k) => u16(bytes, k * 8))
    const nue = ajustes.objetosSuelo.modo === 'mezclar' ? azar2.barajar(ant) : ant.map(() => azar2.elegir(buenos))
    ks.forEach((k, j) => {
      let n = nue[j]
      if (MALOS_DS.has(datos.objetosGen4?.[n])) n = azar2.elegir(buenos)
      pon16(bytes, k * 8, n)
      if (ES_MT_DS(n)) bytes[k * 8 + 2] = 1
      registroSuelo.push([ant[j], n])
    })
    arm9.push([an.ocultos.o, bytes])
  }

  // --- Tiendas: cada objeto, otro de los que se venden (sin repetir en la misma tienda); las cartas no ---
  let tiendasCambiadas = 0
  if (ajustes.tiendas?.modo === 'azar' && an.tiendas) {
    const idObj = new Map(Object.entries(datos.objetosGen4 || {}).map(([id, k]) => [k, +id]))
    const venta = PARA_TIENDA_DS.map((k) => idObj.get(k)).filter(Boolean)
    const cambiar = (o, n, paso) => {
      const bytes = new Uint8Array(n * paso)
      bytes.set(codigo9.subarray(o, o + n * paso))
      const usados = new Set()
      for (let k = 0; k < n; k++) {
        const x = u16(bytes, k * paso)
        // en Platino, las tiendas de MT se quedan (qué enseña cada una ya se aleatoriza en «MT»)
        if (ES_CARTA_DS(x) || (ajustes.tiendas.basicos && BASICOS_DS.includes(x)) || (an.juego.familia !== 'dp' && ES_MT_DS(x))) {
          usados.add(x)
          continue
        }
        const libres = venta.filter((v) => !usados.has(v))
        const nuevo = azar.elegir(libres.length ? libres : venta)
        usados.add(nuevo)
        pon16(bytes, k * paso, nuevo)
      }
      arm9.push([o, bytes])
      tiendasCambiadas++
    }
    if (venta.length) {
      cambiar(an.tiendas.normal.o, an.tiendas.normal.n, 4)
      for (const l of an.tiendas.especiales || []) cambiar(l.o, l.n, 2)
    }
  }

  // --- Entrenadores ---
  const registroEntrenadores = []
  {
    const cfg = ajustes.entrenadores
    const CL = F.clases || CLASES_DP
    const tipoJefe = F.tipoJefe || TIPO_JEFE_DP
    const contrapartes = F.contrapartes || CONTRAPARTE
    const claseJefe = new Set([...CL.lider, ...CL.altoMando, ...CL.campeon])
    const claseImportante = new Set(CL.importante)
    const esJefe = (e) => claseJefe.has(e.clase)
    const esImportante = (e) => esJefe(e) || claseImportante.has(e.clase)
    const tiposOriginales = base.map((x) => (x ? [...x.tipos] : [0, 0]))
    const dominante = (miembros, minimo = Math.floor(miembros.length / 2) + 1) => {
      const cuenta = {}
      const primero = {}
      for (const m of miembros) {
        for (const t of new Set(tiposOriginales[m.esp])) cuenta[t] = (cuenta[t] || 0) + 1
        primero[tiposOriginales[m.esp][0]] = (primero[tiposOriginales[m.esp][0]] || 0) + 1
      }
      const [t, n] = Object.entries(cuenta).sort((x, y) => y[1] - x[1] || (primero[y[0]] || 0) - (primero[x[0]] || 0))[0] || []
      return n >= minimo ? +t : null
    }
    const temaClase = {}
    if (cfg.tema === 'clase') {
      const porClase = {}
      for (const e of d.entrenadores) if (e.miembros.length) (porClase[e.clase] ||= []).push(...e.miembros)
      for (const [c, miembros] of Object.entries(porClase)) {
        const t = dominante(miembros, Math.max(3, Math.ceil(miembros.length / 2)))
        if (t !== null) temaClase[c] = t
      }
    }
    const tipoPorClase = new Map()
    const tiposJefe = azar.barajar(TIPOS_VALIDOS)
    const temaDe = (e) => {
      if (esJefe(e)) {
        if (cfg.jefes === 'original') return tipoJefe[e.clase] ?? dominante(e.miembros)
        if (cfg.jefes === 'azar') {
          // cada líder (con sus revanchas: la misma clase) un tipo distinto mientras queden
          if (!tipoPorClase.has(e.clase)) tipoPorClase.set(e.clase, tiposJefe.length ? tiposJefe.shift() : azar.elegir(TIPOS_VALIDOS))
          return tipoPorClase.get(e.clase)
        }
        return null
      }
      if (claseImportante.has(e.clase)) return null
      if (cfg.tema === 'clase') return temaClase[e.clase] ?? (e.miembros.length >= 2 ? dominante(e.miembros) : null)
      if (cfg.tema === 'azar') {
        const k = `r${e.i}`
        if (!tipoPorClase.has(k)) tipoPorClase.set(k, azar.elegir(TIPOS_VALIDOS))
        return tipoPorClase.get(k)
      }
      return null
    }
    const { modo, rivalInicial, sinLegendarios, subirNivel, mismaEtapa } = cfg
    const gemelosEquipo = new Map()
    let trdataCambiado = false
    // Objetos que solo rinden con un tipo de ataque: Cinta Elección y Cinta Fuerte (físicos), Gafas Elección y Gafas
    // Especiales (especiales). Solo se filtra la lista, no se tira azar de más. stats: [PS, Atq, Def, Vel, AtqEsp, DefEsp]
    const objetoCuadra = (clave, st) => {
      if (clave === 'choiceband' || clave === 'muscleband') return st[1] >= st[4]
      if (clave === 'choicespecs' || clave === 'wiseglasses') return st[4] >= st[1]
      return true
    }
    const idObjeto = new Map(Object.entries(datos.objetosGen4 || {}).map(([id, k]) => [k, +id]))
    const ids = (claves) => claves.map((k) => idObjeto.get(k)).filter(Boolean)
    const bayas = ids(BAYAS_DS)
    const combate = ids(COMBATE_DS)
    const elegirObjeto = (esp, usados) => {
      let lista = bayas
      if (cfg.objetosClase !== 'bayas') {
        const delTipo = idObjeto.get(OBJETO_DE_TIPO_DS[nombreTipo(azar.elegir(base[esp].tipos))])
        if (delTipo && !usados.has(delTipo) && azar.prob(0.35)) return delTipo
        lista = combate.filter((o) => objetoCuadra(datos.objetosGen4[o], base[esp].stats))
      }
      const libres = lista.filter((o) => !usados.has(o))
      return azar.elegir(libres.length ? libres : lista.length ? lista : [0])
    }
    const destino = pool(sinLegendarios)
    const raicesIni = INICIALES.map(raiz)
    const mult = 1 + Math.max(0, +subirNivel || 0) / 100
    const evolucionados = +cfg.evolucionados || 0
    // Evolución con el nivel (pret/pokeplatinum, include/constants/pokemon.h: EVO_LEVEL 4; Tyrogue según Ataque y Defensa
    // 8, 9 y 10 (mayor, igual, menor); Wurmple a Silcoon 11 o a Cascoon 12; Nincada a Ninjask 13; Burmy a Wormadam o
    // Mothim 22 y 23 (según el sexo), Combee a Vespiquen 23). El 14 (Shedinja) es un extra de la de Nincada: no se usa.
    // Se repite mientras el nivel llegue a la siguiente. Si hay varias, Tyrogue va por sus estadísticas y el resto se
    // sortea con un azar propio (`|evoNivel`): el principal no se toca
    const METODOS_NIVEL = [4, 8, 9, 10, 11, 12, 13, 22, 23]
    const evoPorNivel = (esp, nivel, clave, tema = null) => {
      for (let paso = 0; paso < 4; paso++) {
        const c = (evos[esp] || []).filter((x) => METODOS_NIVEL.includes(x.metodo) && x.param > 0 && x.param <= nivel && base[x.destino] && (tema === null || base[x.destino].tipos.includes(tema)))
        if (!c.length) break
        let x = c[0]
        if (c.length > 1) {
          const [, atq, def] = base[esp].stats
          const metodo = atq > def ? 8 : atq < def ? 10 : 9
          x = c.find((y) => y.metodo === metodo) || crearAzar(`${ajustes.semilla}|evoNivel|${clave}|${paso}`).elegir(c)
        }
        esp = x.destino
      }
      return esp
    }
    // El nivel de cada equipo antes de subirlo: las medallas del mejor moveset se cuentan con el original
    const nivelOriginal = d.entrenadores.map((e) => (e.miembros.length ? Math.max(...e.miembros.map((m) => m.nivel)) : 0))
    // Un equipo entero en su formato (tipo de equipo: bit 0 movimientos propios, bit 1 objeto; en Platino, el sello al final)
    const montarEquipo = (e, tipo) => {
      const tam = F.tamMiembro[tipo]
      const out = new Uint8Array(e.miembros.length * tam)
      e.miembros.forEach((m, k) => {
        const o = k * tam
        pon16(out, o, m.dificultad)
        pon16(out, o + 2, m.nivel)
        pon16(out, o + 4, m.esp | ((m.esp === m.esp0 ? m.forma : 0) << 10))
        let q = o + 6
        if (tipo & 2) {
          pon16(out, q, m.objeto || 0)
          q += 2
        }
        if (tipo & 1) (m.movs || movimientosA(m.esp, m.nivel)).forEach((id, j) => pon16(out, q + j * 2, id || 0))
        if (F.sello) pon16(out, o + tam - 2, m.sello || 0)
      })
      d.trpoke.archivos[e.i] = out
      d.trdata.archivos[e.i][0] = tipo
      d.trdata.archivos[e.i][3] = e.miembros.length
      e.tipo = tipo
      return out
    }
    const gemelos = new Map()
    let cambiaAlguno = false
    for (const e of d.entrenadores) {
      if (!e.miembros.length) {
        registroEntrenadores.push(null)
        continue
      }
      const p = d.trpoke.archivos[e.i]
      const tema = temaDe(e)
      const enEquipo = new Set()
      const firma = contrapartes.includes(e.clase) ? `contraparte|${e.miembros.map((m) => `${m.esp}:${m.nivel}`).join(',')}` : null
      const gemelo = firma ? gemelos.get(firma) : null
      // el inicial que lleve (el de Barry, o el Infernape de Flint) se aparta antes: que nadie del equipo lo repita
      const delInicial = (m) => (rivalInicial && esImportante(e) ? raicesIni.indexOf(raiz(m.esp)) : -1)
      const tirada = inicialesTirada || iniciales
      const inicialDe = (m, kIni) => (ajustes.iniciales.modo !== 'mantener' ? avanzar(tirada[kIni], etapa(m.esp) - etapa(INICIALES[kIni])) : m.esp)
      const antes = e.miembros.map((m) => ({ esp: m.esp, kIni: delInicial(m) }))
      if (!gemelo)
        for (const m of e.miembros) {
          const kIni = delInicial(m)
          if (kIni >= 0) enEquipo.add(inicialDe(m, kIni))
        }
      e.miembros.forEach((m, k) => {
        let n = m.esp
        const kIniM = delInicial(m)
        if (gemelo) n = gemelo[k].esp
        else {
          const kIni = kIniM
          if (kIni >= 0) n = inicialDe(m, kIni)
          else if (modo !== 'mantener' && kIni < 0) {
            let lista = destino
            if (tema !== null) {
              const delTipo = destino.filter((x) => base[x].tipos.includes(tema))
              if (delTipo.length) lista = delTipo
            }
            if (mismaEtapa) lista = deSuEtapa(m.esp, lista)
            if (modo === 'fuerza') lista = parecidas(m.esp, lista)
            const sinRepetir = lista.filter((x) => !enEquipo.has(x))
            n = azar.elegir(sinRepetir.length ? sinRepetir : lista)
          }
        }
        let nivel = m.nivel
        if (mult > 1) nivel = Math.min(100, Math.round(m.nivel * mult))
        if (!gemelo && cfg.evoNivel) n = evoPorNivel(n, nivel, `${e.i}|${k}`, kIniM < 0 && modo !== 'mantener' ? tema : null)
        if (!gemelo && evolucionados && nivel >= evolucionados) {
          let f = final(n)
          if (tema !== null && !base[f].tipos.includes(tema)) {
            const hojas = (function recoger(x) {
              return hijos[x].length ? hijos[x].flatMap(recoger) : [x]
            })(n).filter((x) => base[x].tipos.includes(tema))
            if (hojas.length) f = azar.elegir(hojas)
          }
          n = f
        }
        const cambia = n !== m.esp || nivel !== m.nivel
        if (n !== m.esp) pon16(p, m.o + 4, n) // la forma vuelve a la normal
        // HGSS: el sexo o la habilidad forzados eran para la especie de antes
        if (F.fuerzaSexo && n !== m.esp) {
          m.dificultad &= 0xff
          pon16(p, m.o, m.dificultad)
        }
        if (nivel !== m.nivel) pon16(p, m.o + 2, nivel)
        // con movimientos propios: los que sabría a su nivel (con los de la ROM nueva, si «Qué aprenden» va al azar)
        if (m.movs && (cambia || mult > 1 || aprendizajeCambiado)) {
          m.movs = movimientosA(n, nivel)
          const om = m.o + (e.tipo & 2 ? 8 : 6)
          m.movs.forEach((id, j) => pon16(p, om + j * 2, id))
          if (aprendizajeCambiado) cambiaAlguno = true
        }
        if (cambia) cambiaAlguno = true
        m.esp = n
        m.nivel = nivel
        enEquipo.add(n)
      })
      if (firma && !gemelo) gemelos.set(firma, e.miembros.map((m) => ({ esp: m.esp })))
      const conObjetos = cfg.objetos && cfg.objetos !== 'mantener' && (cfg.objetos === 'todos' || (cfg.objetos === 'importantes' && esImportante(e)) || (cfg.objetos === 'jefes' && esJefe(e)))
      let extra = Math.max(0, +(esImportante(e) ? cfg.extraJefes : cfg.extraResto) || 0)
      const copia = firma ? gemelosEquipo.get(firma) : null
      if (copia) {
        d.trpoke.archivos[e.i] = copia.bytes.slice()
        d.trdata.archivos[e.i][0] = copia.tipo
        d.trdata.archivos[e.i][3] = copia.miembros.length
        e.miembros = copia.miembros.map((m) => ({ ...m }))
        trdataCambiado = cambiaAlguno = true
      } else if (conObjetos || extra) {
        const nivelMax = Math.max(...e.miembros.map((m) => m.nivel))
        const dif = F.fuerzaSexo ? e.miembros[0].dificultad & 0xff : e.miembros[0].dificultad
        for (; extra > 0 && e.miembros.length < 6; extra--) {
          // de una etapa que cuadre con su nivel (nada de un Glalie al Nv. 10)
          const etapaMax = nivelMax < 20 ? 1 : nivelMax < 36 ? 2 : 3
          let lista = destino.filter((x) => !enEquipo.has(x) && etapa(x) <= etapaMax)
          if (tema !== null) {
            const delTipo = lista.filter((x) => base[x].tipos.includes(tema))
            if (delTipo.length) lista = delTipo
          }
          let n = azar.elegir(lista.length ? lista : destino)
          if (cfg.evoNivel) n = evoPorNivel(n, nivelMax, `${e.i}|extra${e.miembros.length}`, tema)
          if (evolucionados && nivelMax >= evolucionados) n = final(n)
          enEquipo.add(n)
          e.miembros.push({ dificultad: dif, nivel: nivelMax, esp: n, esp0: -1, forma: 0, objeto: 0, movs: e.tipo & 1 ? movimientosA(n, nivelMax) : null })
        }
        if (conObjetos) {
          const usados = new Set()
          for (const m of e.miembros) {
            m.objeto = elegirObjeto(m.esp, usados)
            usados.add(m.objeto)
          }
        }
        const out = montarEquipo(e, e.tipo | (conObjetos ? 2 : 0))
        const tipo = e.tipo
        if (firma) gemelosEquipo.set(firma, { bytes: out, tipo, miembros: e.miembros.map((m) => ({ ...m })) })
        trdataCambiado = cambiaAlguno = true
      }
      // los Pokémon de más. Con azar de la firma en Lucas y Maya, para que sigan llevando el mismo equipo
      const refuerzo = {
        equipo: e.miembros,
        desde: antes.length,
        destino,
        leyendas: todas.filter(legendario),
        tema,
        tiposDe: (i) => base[i].tipos,
        total: TOTAL,
        legendario,
        // de una etapa que cuadre con su nivel (nada de un Glalie al Nv. 10) y sin una evolución pendiente a ese nivel
        vale: (x, k) => {
          const nivel = e.miembros[k].nivel
          return etapa(x) <= (nivel < 20 ? 1 : nivel < 36 ? 2 : 3) && (!cfg.evoNivel || evoPorNivel(x, nivel, `${e.i}|extra${k}`, tema) === x) && !(evolucionados && nivel >= evolucionados && hijos[x].length)
        }
      }
      if (e.miembros.length > antes.length) {
        const huecos = cambiarRefuerzos({
          ...refuerzo,
          azar: crearAzar(`${ajustes.semilla}|refuerzo|${firma ?? e.i}`),
          objetosDe: (esp) => (cfg.objetosClase === 'bayas' ? bayas : combate.filter((o) => objetoCuadra(datos.objetosGen4[o], base[esp].stats))),
          objetoDeTipo: (x) => idObjeto.get(OBJETO_DE_TIPO_DS[nombreTipo(x)])
        })
        if (huecos.length) {
          for (const k of huecos) if (e.miembros[k].movs) e.miembros[k].movs = movimientosA(e.miembros[k].esp, e.miembros[k].nivel)
          montarEquipo(e, d.trdata.archivos[e.i][0])
          cambiaAlguno = true
        }
      }
      // el rival se queda el inicial que gana al tuyo
      if (inicialesTirada) {
        const puestas = new Set()
        const objetosPuestos = new Set()
        // el equipo puede haberse rehecho entero (objetos, Pokémon de más o copiado de su gemelo): entonces cada uno
        // va en su sitio nuevo, con el tipo de equipo nuevo
        const escribir = (k) => {
          const m = e.miembros[k]
          const datosEq = d.trpoke.archivos[e.i]
          const tipo = d.trdata.archivos[e.i][0]
          if (m.movs) m.movs = movimientosA(m.esp, m.nivel)
          const o = datosEq !== p ? k * F.tamMiembro[tipo] : m.o
          pon16(datosEq, o + 4, m.esp)
          if (F.fuerzaSexo) {
            m.dificultad &= 0xff
            pon16(datosEq, o, m.dificultad)
          }
          if (tipo & 2 && m.objeto) pon16(datosEq, o + 6, m.objeto)
          if (tipo & 1 && m.movs) m.movs.forEach((id, j) => pon16(datosEq, o + (tipo & 2 ? 8 : 6) + j * 2, id))
          cambiaAlguno = true
        }
        antes.forEach(({ esp, kIni }, k) => {
          if (kIni < 0 || iniciales[kIni] === tirada[kIni]) return
          const m = e.miembros[k]
          const viejo = m.esp
          m.esp = especieDelRival({ semilla: ajustes.semilla, inicial: iniciales[kIni], pasos: etapa(esp) - etapa(INICIALES[kIni]), evolucionar: !!evolucionados && m.nivel >= evolucionados, tema, hijos, tiposDe: (i) => base[i].tipos })
          if (cfg.evoNivel) m.esp = evoPorNivel(m.esp, m.nivel, `${e.i}|${k}|rival`)
          // el objeto de su tipo, por el del tipo nuevo
          if (d.trdata.archivos[e.i][0] & 2 && m.objeto && base[viejo].tipos.some((x) => idObjeto.get(OBJETO_DE_TIPO_DS[nombreTipo(x)]) === m.objeto)) {
            const llevaba = m.objeto
            m.objeto = idObjeto.get(OBJETO_DE_TIPO_DS[nombreTipo(base[m.esp].tipos[0])]) || m.objeto
            if (m.objeto !== llevaba) objetosPuestos.add(m.objeto)
          }
          puestas.add(m.esp)
          escribir(k)
        })
        // que ningún compañero repita lo que se le acaba de poner (con los mismos filtros que en el sorteo). El azar va
        // con la firma en Lucas y Maya, para que sigan llevando el mismo equipo
        if (puestas.size)
          sinRepetirAlRival({
            azar: crearAzar(`${ajustes.semilla}|companero|${firma ?? e.i}`),
            equipo: e.miembros,
            rivales: new Set(antes.map((x, k) => (x.kIni >= 0 ? k : -1)).filter((k) => k >= 0)),
            puestas,
            objetosPuestos,
            sorteado: (k) => modo !== 'mantener' || k >= antes.length,
            candidatas: (k) => {
              const nivel = e.miembros[k].nivel
              if (k >= antes.length) return candidatosRefuerzo({ ...refuerzo, k })
              let lista = destino
              if (tema !== null) {
                const delTipo = lista.filter((x) => base[x].tipos.includes(tema))
                if (delTipo.length) lista = delTipo
              }
              if (mismaEtapa) lista = deSuEtapa(antes[k].esp, lista)
              if (modo === 'fuerza') lista = parecidas(antes[k].esp, lista)
              const alNivel = (l) => (cfg.evoNivel ? l.map((x) => evoPorNivel(x, nivel, `${e.i}|${k}|cand`, tema)) : l)
              if (!evolucionados || nivel < evolucionados) return alNivel(lista)
              return alNivel(lista.map((x) => especieDelRival({ semilla: ajustes.semilla, inicial: x, pasos: 0, evolucionar: true, tema, hijos, tiposDe: (i) => base[i].tipos })))
            },
            objetosDe: (esp) => (cfg.objetosClase === 'bayas' ? bayas : combate.filter((o) => objetoCuadra(datos.objetosGen4[o], base[esp].stats))),
            objetoDeTipo: (x) => idObjeto.get(OBJETO_DE_TIPO_DS[nombreTipo(x)]),
            tiposDe: (i) => base[i].tipos
          }).forEach(escribir)
      }
      registroEntrenadores.push({
        i: e.i,
        clase: e.clase,
        jefe: esJefe(e),
        ...(tema !== null ? { tipo: nombreTipo(tema) } : {}),
        equipo: e.miembros.map((m) => ({
          especie: alias(m.esp),
          nivel: m.nivel,
          // en Platino alguno trae una escala de más de 255 (el Electivire de Lectro, 2500): al riesgo, 31 como mucho
          iv: Math.min(31, Math.floor(((F.fuerzaSexo ? m.dificultad & 0xff : m.dificultad) * 31) / 255)),
          ...(m.movs ? { movimientos: m.movs.filter(Boolean) } : {}),
          ...(m.objeto ? { objeto: m.objeto, ...(datos.objetosGen4?.[m.objeto] ? { objetoClave: datos.objetosGen4[m.objeto] } : {}) } : {})
        }))
      })
    }
    // --- Mejor moveset de los jefes (sin azar), como el paso 7b del GBA ---
    // Ya con el aprendizaje, las MT y quién las aprende como van a quedar. «Jefes» = líderes, Alto Mando, Campeón, el
    // rival y el jefe del equipo malo (o todos, con «mejorMovsTodos»). Un equipo sin movimientos propios pasa al tipo
    // con ellos (bit 0 de trdata) y su entrada de trpoke crece de 8 a 16 bytes (10 a 18 en Platino): en DS cada
    // entrenador tiene su archivo en el NARC, así que no hace falta buscar sitio. Los movimientos nuevos se apuntan en el
    // registro, que es lo que lee el riesgo. Va después de todo lo que cambia especie o nivel
    if (cfg.mejorMoveset === 'tope' || cfg.mejorMoveset === 'mejor') {
      const soloNivel = !!cfg.mejorMovsSoloNivel
      const todos = !!cfg.mejorMovsTodos
      const lideres = new Set(CL.lider)
      const sinTope = new Set([...CL.altoMando, ...CL.campeon])
      // potencia y precisión, las de la ROM que sale (waza_tbl: bytes 3 y 5; con «Actualizar movimientos», las nuevas)
      const waza = an.tablaMovs !== null && an.tablaMovs !== undefined ? leerNARC(cambiados.get(an.tablaMovs) || nds.leer(an.tablaMovs)).archivos : []
      const infoMov = new Map(
        Object.values(datos.movimientos || {})
          .filter((m) => m.id >= 1 && m.id <= MAX_MOV_DS)
          .map((m) => {
            const w = waza[m.id]
            const potencia = w?.length >= 6 ? w[3] : +m.potencia || 0
            const precision = (w?.length >= 6 ? w[5] : +m.precision) || 100
            return [+m.id, { id: +m.id, en: m.en, clase: m.clase, tipo: m.tipo === 'fairy' ? 'normal' : m.tipo, potencia, precision }]
          })
      )
      // medallas que se llevan: los líderes originales (una clase por líder; las revanchas de Platino comparten clase y
      // vale la de menos nivel) con menos nivel que este entrenador
      const nivelesLideres = new Map()
      for (const e of d.entrenadores) if (e.miembros.length && lideres.has(e.clase)) nivelesLideres.set(e.clase, Math.min(nivelesLideres.get(e.clase) ?? 999, nivelOriginal[e.i] || 999))
      const lideresOrdenados = [...nivelesLideres.values()].sort((x, y) => x - y)
      const medallasDe = (e) => (sinTope.has(e.clase) ? 8 : Math.min(8, lideresOrdenados.filter((n) => n < (nivelOriginal[e.i] || 0)).length))
      const poolDe = (esp, nivel) => {
        const ids = new Set()
        for (const [n, id] of d.aprendizaje[esp] || []) if (n <= nivel) ids.add(id)
        // MT y MO que puede aprender (con la compatibilidad ya cambiada, si «MT» o «Quién aprende» van al azar), los de
        // tutor (Platino) y los huevo, suyos o de sus preevoluciones
        if (!soloNivel) {
          if (mtMovs) bitsMT[esp].forEach((si, k) => si && ids.add(mtMovs[k]))
          for (const id of an.tutoresMovs?.de[esp] || []) ids.add(id)
          for (let x = esp, k = 0; x !== undefined && k < 3; x = padre[x], k++) for (const id of an.movsHuevo?.[x] || []) ids.add(id)
        }
        return [...ids].map((id) => infoMov.get(id)).filter(Boolean)
      }
      for (const e of d.entrenadores) {
        if (!e.miembros.length || !(todos || esImportante(e))) continue
        const tope = cfg.mejorMoveset === 'tope' ? topeDeMedallas(medallasDe(e)) : Infinity
        for (const m of e.miembros) {
          m.movs = elegirMoveset({
            pool: poolDe(m.esp, m.nivel),
            tipos: base[m.esp].tipos.map(nombreTipo),
            atq: base[m.esp].stats[1],
            aep: base[m.esp].stats[4],
            tope,
            relleno: m.movs || movimientosA(m.esp, m.nivel),
            gen4: true
          })
        }
        montarEquipo(e, e.tipo | 1)
        trdataCambiado = cambiaAlguno = true
        const r = registroEntrenadores[e.i]
        if (r?.equipo) e.miembros.forEach((m, k) => r.equipo[k] && (r.equipo[k].movimientos = m.movs.filter(Boolean)))
      }
    }
    if (cambiaAlguno) cambiados.set(an.archivos.trpoke, escribirNARC(d.trpoke))
    if (trdataCambiado) cambiados.set(an.archivos.trdata, escribirNARC(d.trdata))
  }

  // --- Nombres de los entrenadores normales, mezclados (los jefes, rivales y villanos se quedan el suyo) ---
  let nombresMezclados = 0
  if (ajustes.entrenadores?.nombres && an.textos !== null && an.textos !== undefined) {
    const msg = cambiados.has(an.textos) ? leerNARC(cambiados.get(an.textos)) : leerNARC(nds.leer(an.textos))
    const nEnt = d.trdata.archivos.length
    const sonNombres = (f) => !!f && f.length > 4000 && leerTextos(f).textos.length === nEnt
    const w = F.bancos ? (sonNombres(msg.archivos[F.bancos.entrenadores]) ? F.bancos.entrenadores : -1) : msg.archivos.findIndex(sonNombres)
    if (w >= 0) {
      const t = leerTextos(msg.archivos[w])
      const CL = F.clases || CLASES_DP
      const fijos = new Set([...CL.lider, ...CL.altoMando, ...CL.campeon, ...CL.importante, ...F.sinNombre])
      const ks = d.entrenadores.filter((e) => e.miembros.length && !fijos.has(e.clase) && t.textos[e.i]?.length).map((e) => e.i)
      const azarN = crearAzar(`${ajustes.semilla}|nombres`)
      const nuevos = azarN.barajar(ks.map((k) => t.textos[k]))
      ks.forEach((k, j) => (t.textos[k] = nuevos[j]))
      msg.archivos[w] = escribirTextos(t)
      cambiados.set(an.textos, escribirNARC(msg))
      nombresMezclados = ks.length
    } else avisos.push(tx('No encuentro los nombres de los entrenadores: se quedan como estaban.', 'Trainer names not found: they stay as they were.'))
  }

  // --- Mochila inicial: la ÚLTIMA fase que toca el NARC de guiones (parte del que ya haya en `cambiados`) ---
  if (mej.pcObjetos || mej.pcCaramelos || mej.recordador) {
    const objetos = [...(mej.pcObjetos ? [[OBJETOS_MOCHILA_DS.repelenteMaximo, 999], [OBJETOS_MOCHILA_DS.velozBall, 999]] : []), ...(mej.pcCaramelos ? [[OBJETOS_MOCHILA_DS.carameloRaro, 999]] : []), ...(mej.recordador ? [[OBJETOS_MOCHILA_DS.escamaCorazon, 999]] : [])]
    try {
      if (!an.mochila) throw new Error('sin hallazgo')
      aplicarMochilaInicialDS(nds, an, an.mochila, objetos, cambiados, { idioma: an.juego.idioma, caracteres: datos?.caracteres })
      if (mej.pcObjetos) mejorasHechas.pcObjetos = true
      if (mej.pcCaramelos) mejorasHechas.pcCaramelos = true
      if (mej.recordador) mejorasHechas.recordador = true
    } catch {
      avisos.push(tx('No he podido añadir objetos a la mochila inicial en esta ROM.', 'Could not add items to the starting bag in this ROM.'))
    }
  }

  const rom = escribirNDS(nds, cambiados)
  // tabla de overlays (32 bytes cada uno): en +28, el tamaño comprimido y la marca de comprimido
  for (const id of sueltos) rom.fill(0, nds.cabecera.ovl9 + nds.overlays.findIndex((x) => x.id === id) * 32 + 28, nds.cabecera.ovl9 + nds.overlays.findIndex((x) => x.id === id) * 32 + 32)
  if (esHGSS && arm9.length) {
    // todo lo del código junto, y vuelto a comprimir en su mismo tamaño
    const nuevo = arm9ConParchesHGSS(nds, arm9)
    if (!nuevo) throw new Error(tx('El código cambiado de esta ROM no cabe al volver a comprimirlo. Prueba con otra semilla.', 'The patched code does not fit in this ROM when recompressed. Try another seed.'))
    rom.set(nuevo, u32(rom, 0x20))
  } else for (const [o, bytes] of arm9) rom.set(bytes, u32(rom, 0x20) + o)
  const registro = {
    version: 2,
    formato: 'nds',
    fecha: Date.now(),
    juego: { codigo: an.juego.codigo, clave: an.juego.clave, nombre: an.juego.nombre, idioma: an.juego.idioma },
    semilla: ajustes.semilla,
    ajustes,
    avisos,
    iniciales: iniciales.map(alias),
    salvajes: registroSalvajes,
    especiales: registroEspeciales,
    entrenadores: registroEntrenadores,
    ...(registroEstaticos.length ? { estaticos: registroEstaticos } : {}),
    ...(ajustes.habilidades?.modo && ajustes.habilidades.modo !== 'mantener' ? { habilidadesDobladas: true } : {}),
    ...(registroEvos.length ? { evoluciones: registroEvos } : {})
  }
  if ((ajustes.tipos?.modo && ajustes.tipos.modo !== 'mantener') || (ajustes.habilidades?.modo && ajustes.habilidades.modo !== 'mantener')) {
    registro.especies = {}
    for (const i of todas)
      registro.especies[alias(i)] = {
        tipos: [...new Set(base[i].tipos.map(nombreTipo))],
        habilidades: base[i].habilidades.filter(Boolean).map((h) => nombresHab[h]).filter(Boolean)
      }
  }
  if (aprendizajeCambiado) {
    registro.aprendizaje = {}
    for (const i of todas) if (d.aprendizaje[i]?.length) registro.aprendizaje[alias(i)] = d.aprendizaje[i]
  }
  if (mtCambiadas) registro.mt = mtMovs.slice(0, NUM_MT_DS)
  if (compatCambiada) {
    registro.compat = {}
    for (const i of todas) registro.compat[alias(i)] = { mt: bitsMT[i].map((x, k) => (x ? k : -1)).filter((k) => k >= 0) }
  }
  if (compatCambiada || mtCambiadas) registro.mtTodas = mtMovs
  if (registroSuelo.length) registro.objetosSuelo = registroSuelo
  if (Object.keys(equipados).length) registro.equipados = equipados
  if (Object.keys(mejorasHechas).length) registro.mejoras = mejorasHechas
  return { rom, registro }
}

// Qué mejoras de comodidad admite esta ROM de DS (lo que analizarDS ha encontrado por su forma). La mochila inicial
// da las dos de «objetos» (en DS van a la mochila al empezar, no al PC)
export const mejorasDisponiblesDS = (an) => ({
  mtInfinitas: !!an?.mtInfinitas,
  olvidarMO: !!an?.olvidarMO,
  pcObjetos: !!an?.mochila,
  pcCaramelos: !!an?.mochila,
  recordador: !!an?.mochila,
  textoInstantaneo: !!an?.textoGradual,
  variocolores: !!an?.variocolor,
  movimientos: an?.tablaMovs !== null && an?.tablaMovs !== undefined
})

// Los ajustes con las mejoras que esta ROM no admite apagadas (como `mejorasPosibles` de GBA): unos ajustes heredados
// de otra ROM no deben dar avisos ni quedar apuntados como puestos
export const mejorasPosiblesDS = (ajustes, an) => {
  const hay = mejorasDisponiblesDS(an)
  return { ...ajustes, mejoras: Object.fromEntries(Object.entries(completarAjustes(ajustes).mejoras).map(([k, v]) => [k, hay[k] ? (typeof v === 'number' ? v : !!v) : typeof v === 'number' ? 0 : false])) }
}

/**
 * La ROM de siempre con las mejoras de comodidad, las capturas y la dificultad, y nada más (el equivalente de
 * `crearRomMejoras` de GBA). Lo hace el propio motor con todo lo que sortea en «mantener», así que salvajes, entrenadores
 * (sin dificultad), especies y movimientos salen idénticos a la ROM original. Devuelve { rom, hechas, avisos, registro }:
 * `hechas` = lo que se ha puesto (clave y nivel) y `registro`, el del motor (con la dificultad, los equipos de los
 * entrenadores), que NO es el de una ROM aleatoria y no debe guardarse como tal.
 */
export const crearRomMejorasDS = (datosRom, an, ajustes, datos) => {
  const a = completarAjustes(ajustes)
  const r = aleatorizarDS(datosRom, an, mejorasPosiblesDS(sinAleatorizar(a), an), datos)
  const dificultad = hayDificultad(a)
  const hechas = { ...(r.registro.mejoras || {}), ...(a.capturas.modo !== 'mantener' ? { capturas: a.capturas.modo } : {}), ...(dificultad ? { dificultad: true } : {}) }
  return { rom: r.rom, hechas, avisos: r.registro.avisos || [], registro: r.registro }
}

// Nombre de la zona en la lista de la app (si se sabe), por los alias de lugares.js (inyectado: este archivo
// no importa la app para poder probarse suelto)
let zonaEnLaApp = (z) => z
export const usarZonasDeLaApp = (f) => (zonaEnLaApp = (z, lista) => (lista?.length ? f(z, lista) || z : z))

/** El registro en texto (el .log.txt al lado de la ROM), en el idioma de la app: iniciales, salvajes por zona y jefes */
export const registroEnTextoDS = (r, nombre = (a) => a, nombreZona = (z) => z, nombreMov = (id) => `#${id}`, nombreObjeto = (c) => c) => {
  const L = []
  const titulo = (es, en) => L.push('', `== ${tx(es, en)} ==`)
  L.push(`Lockedex · ${r.juego?.nombre} (${r.juego?.codigo}) · ${tx('semilla', 'seed')} ${r.semilla} · ${new Date(r.fecha).toLocaleString()}`)
  if (r.avisos?.length) L.push('', ...r.avisos.map((a) => `! ${a}`))
  titulo('INICIALES', 'STARTERS')
  L.push(r.iniciales.map(nombre).join(', '))
  if (r.equipados) {
    titulo('OBJETOS QUE LLEVAN', 'HELD ITEMS')
    if (r.equipados.inicial) L.push(`${tx('Tu inicial', 'Your starter')}: ${nombreObjeto(r.equipados.inicial)}`)
    if (r.equipados.regalos) L.push(`${tx('Pokémon de regalo', 'Gift Pokémon')}: ${r.equipados.regalos.map(nombreObjeto).join(', ')}`)
    if (r.equipados.salvajes) for (const [a, o] of Object.entries(r.equipados.salvajes)) L.push(`${tx(`${nombre(a)} salvaje`, `Wild ${nombre(a)}`)}: ${nombreObjeto(o)}`)
  }
  if (r.evoluciones?.length) {
    titulo('EVOLUCIONES SIN INTERCAMBIAR', 'EVOLUTIONS WITHOUT TRADING')
    for (const e of r.evoluciones) L.push(`${nombre(e.de)} → ${nombre(e.a)}: ${e.ahora[0] === 4 ? `${tx('Nv.', 'Lv.')} ${e.ahora[1]}` : tx('subir de nivel de noche con su objeto', 'level up at night holding its item')}`)
  }
  if (r.estaticos?.length) {
    const TIPO = { primero: tx('primer combate', 'first battle'), fijo: tx('fijo', 'static'), regalo: tx('regalo', 'gift'), huevo: tx('huevo', 'egg'), errante: tx('vaga por la región', 'roaming') }
    titulo('REGALOS Y FIJOS', 'GIFTS AND STATICS')
    for (const x of r.estaticos) L.push(`${nombre(x.antes)} → ${nombre(x.ahora)} (${TIPO[x.tipo] || x.tipo}${x.tipo === 'huevo' ? '' : `, ${tx('Nv.', 'Lv.')} ${x.nivel}`}${x.zona ? `, ${nombreZona(x.zona)}` : ''})`)
  }
  if (r.especies) {
    titulo('TIPOS Y HABILIDADES', 'TYPES AND ABILITIES')
    for (const [a, e] of Object.entries(r.especies)) L.push(`${nombre(a)}: ${e.tipos.join('/')} · ${[...new Set(e.habilidades)].join(' / ')}`)
  }
  if (r.mt?.length) {
    titulo('MT', 'TMs')
    r.mt.forEach((id, k) => L.push(`${tx('MT', 'TM')}${String(k + 1).padStart(2, '0')}: ${nombreMov(id)}`))
  }
  if (r.mejoras && Object.keys(r.mejoras).length) {
    const NOMBRES = {
      mtInfinitas: tx('MT infinitas', 'infinite TMs'),
      olvidarMO: tx('las MO se pueden olvidar', 'HMs can be forgotten'),
      pcObjetos: tx('999 Repelentes Máximos y 999 Veloz Balls en la mochila al empezar', '999 Max Repels and 999 Quick Balls in the bag at the start'),
      pcCaramelos: tx('999 Caramelos Raros en la mochila al empezar', '999 Rare Candies in the bag at the start'),
      recordador: tx('Escamas Corazón para el recordador de movimientos', 'Heart Scales for the move reminder'),
      textoInstantaneo: tx('texto instantáneo', 'instant text'),
      variocolores: tx('más variocolores', 'more shinies'),
      movimientos: tx('movimientos actualizados', 'updated moves'),
      capturas: tx('capturas más fáciles', 'easier catching'),
      dificultad: tx('dificultad', 'difficulty')
    }
    titulo('MEJORAS', 'IMPROVEMENTS')
    for (const [k, v] of Object.entries(r.mejoras)) L.push(`${NOMBRES[k] || k}${typeof v === 'number' || typeof v === 'string' ? ` (${v})` : ''}`)
  }
  if (r.especiales?.length) {
    if (['hg', 'ss'].includes(r.juego?.clave)) titulo('GOLPE CABEZA, CONCURSO DE BICHOS Y PESCA NOCTURNA', 'HEADBUTT, BUG CONTEST AND NIGHT FISHING')
    else titulo('MIEL, JARDÍN TROFEO, GRAN PANTANO Y FEEBAS', 'HONEY, TROPHY GARDEN, GREAT MARSH AND FEEBAS')
    const porSitio = new Map()
    for (const x of r.especiales) {
      const sitio = x.zonas.length > 1 ? tx('Árboles con miel', 'Honey trees') : nombreZona(x.zonas[0])
      porSitio.set(sitio, (porSitio.get(sitio) || new Set()).add(x.alias))
    }
    for (const [sitio, alias] of porSitio) L.push(`${sitio}: ${[...alias].map(nombre).join(', ')}`)
  }
  titulo('SALVAJES', 'WILD POKÉMON')
  const linea = (lista) => [...new Set((lista || []).map((x) => (Array.isArray(x) ? x[2] : x)))].map(nombre).join(', ')
  for (const s of r.salvajes || []) {
    if (!s.zonas?.length) continue
    const partes = []
    if (s.tierraDia) partes.push(`${tx('mañana', 'morning')}: ${linea(s.tierra)}`, `${tx('día', 'day')}: ${linea(s.tierraDia)}`, `${tx('noche', 'night')}: ${linea(s.tierraNoche)}`)
    else if (s.tierra) partes.push(`${tx('hierba', 'grass')}: ${linea(s.tierra)}`)
    if (s.dia?.length) partes.push(`${tx('día', 'day')}: ${linea(s.dia)}`)
    if (s.noche?.length) partes.push(`${tx('noche', 'night')}: ${linea(s.noche)}`)
    if (s.agua) partes.push(`surf: ${linea(s.agua)}`)
    if (['hg', 'ss'].includes(r.juego?.clave)) {
      if (s.roca) partes.push(`${tx('Golpe Roca', 'Rock Smash')}: ${linea(s.roca)}`)
      if (s.radio?.length) partes.push(`radio: ${linea(s.radio)}`)
      if (s.enjambre?.length) partes.push(`${tx('enjambre', 'swarm')}: ${linea(s.enjambre)}`)
    }
    if (s.pesca) partes.push(`${tx('pesca', 'fishing')}: ${linea(s.pesca.flat())}`)
    if (s.radar?.length) partes.push(`${tx('Pokéradar', 'Poké Radar')}: ${linea(s.radar)}`)
    if (partes.length) L.push(`${s.zonas.map(nombreZona).join(' / ')}: ${partes.join(' · ')}`)
  }
  titulo('JEFES', 'BOSSES')
  for (const e of r.entrenadores || []) {
    if (!e?.jefe) continue
    L.push(`#${e.i}${e.tipo ? ` (${e.tipo})` : ''}: ${e.equipo.map((m) => `${nombre(m.especie)} ${tx('Nv.', 'Lv.')} ${m.nivel}${m.movimientos?.length ? ` [${m.movimientos.map(nombreMov).join(', ')}]` : ''}`).join(' · ')}`)
  }
  return L.join('\n')
}
