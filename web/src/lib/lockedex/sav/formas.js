// Formas alternativas de los Pokémon leídos del .sav: de qué entrada de la Pokédex (alias de PokéAPI) es cada una.
//
// En el .sav el número de especie es siempre el de la forma base (Rotom 479, Wormadam 413…); la forma va en un
// campo aparte. En 4.ª gen es el byte de forma/sexo del bloque B (bits 3–7; los bits 0–2 son sexo y «sin
// sexo»): pret/pokeplatinum, include/struct_defs/pokemon.h (campo «form») y src/pokemon.c (MON_DATA_FORM).
// Los valores de cada especie siguen el orden de las formas de PokéAPI (/pokemon-form, form_order):
//   Deoxys: 0 normal, 1 ataque, 2 defensa, 3 velocidad.   Burmy y Wormadam: 0 planta, 1 arena, 2 basura.
//   Shaymin: 0 tierra, 1 cielo.   Giratina: 0 modificada, 1 origen.   Rotom: 0 normal, 1 calor, 2 lavado,
//   3 frío, 4 ventilador, 5 corte.
// Unown (28 letras) y Castform (solo en combate) no cambian tipos ni stats: no se tocan.
//
// La clave de cada tabla es `esp.p` (el nombre que da lx/gen3.json y lx/gen4.json a la especie base) y los valores
// son los alias de la Pokédex de la app (routes/api/pokemon.json). Ojo: para Deoxys, Wormadam y Giratina la base
// de gen*.json se llama «deoxys-normal», «wormadam-plant» y «giratina-altered», pero en la Pokédex de la app son
// «deoxys», «wormadam» y «giratina», así que sin esta tabla esos tres ni siquiera se encontraban.
const FORMAS = {
  'deoxys-normal': ['deoxys', 'deoxys-attack', 'deoxys-defense', 'deoxys-speed'],
  burmy: ['burmy', 'burmy-sandy', 'burmy-trash'],
  'wormadam-plant': ['wormadam', 'wormadam-sandy', 'wormadam-trash'],
  'shaymin-land': ['shaymin-land', 'shaymin-sky'],
  'giratina-altered': ['giratina', 'giratina-origin'],
  rotom: ['rotom', 'rotom-heat', 'rotom-wash', 'rotom-frost', 'rotom-fan', 'rotom-mow']
}

/** Alias de la Pokédex para la especie y forma dadas, o null si no tiene formas con datos distintos (o la forma no existe) */
export const aliasDeForma = (especie, forma = 0) => FORMAS[especie]?.[forma] ?? null

// 3.ª gen: Deoxys no guarda forma, la decide el juego (todos los Deoxys de un cartucho son de esa forma):
// pret/pokeemerald, src/data/pokemon/species_info.h (Esmeralda: stats de Velocidad; RojoFuego: Ataque y
// VerdeHoja: Defensa, según pret/pokefirered; Rubí y Zafiro: normal). De RojoFuego/VerdeHoja el lector solo
// sabe que es «rfvh», no cuál de los dos, así que ahí se queda la forma normal.
export const formaDeoxysGen3 = (juego) => (juego === 'esmeralda' ? 3 : 0)
