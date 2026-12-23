// Leer cualquier partida que entienda Lockedex: GBA (3.ª gen) o DS (4.ª gen: Diamante, Perla y Platino).
// Carga las tablas que hagan falta; devuelve lo mismo que los lectores, con gen: 3 o 4.
import { t } from '../idioma.js'
import { cargar } from '../datos.js'
import { leerPartidaGen3 } from './gen3.js'
import { leerPartidaGen4, juegoDeDS } from './gen4.js'

const TAM_DS = 0x80000

export const tablasGen4 = async () => {
  const [t, objetos] = await Promise.all([cargar('gen4.json'), cargar('objetos-gen4.json')])
  return { ...t, objetos }
}

export const leerPartidaSav = async (buffer) => {
  if (juegoDeDS(buffer)) return leerPartidaGen4(buffer, await tablasGen4())
  if (buffer.byteLength >= TAM_DS) throw new Error(t('Parece una partida de DS, pero no la reconozco: de momento Lockedex lee Diamante, Perla y Platino.', 'This looks like a DS save, but I don\'t recognise it: for now Lockedex reads Diamond, Pearl and Platinum.'))
  return { gen: 3, ...leerPartidaGen3(buffer, await cargar('gen3.json')) }
}
