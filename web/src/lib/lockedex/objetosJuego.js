// Objetos equipados: del número de la 3.ª gen (lo que guardan el .sav y el registro de la ROM aleatoria) o de
// un nombre en cualquier idioma («BAYA ZIDRA», «Charcoal») a la ficha de objetos.json, con su nombre en
// inglés para la calculadora de daño
import { objetos, objetosGen3, norm } from './datos.js'

let promesa = null
export const cargarObjetosJuego = () =>
  (promesa ||= Promise.all([objetos(), objetosGen3()])
    .then(([todos, gen3]) => {
      const porNombre = new Map()
      for (const [k, o] of Object.entries(todos || {})) {
        porNombre.set(k, k)
        if (o?.es) porNombre.set(norm(o.es), k)
        if (o?.en) porNombre.set(norm(o.en), k)
      }
      const ficha = (k) => (k && todos?.[k] ? { clave: k, es: todos[k].es, en: todos[k].en } : null)
      // en la 3.ª gen el Puerro se llamaba Stick (así lo conoce la calculadora)
      const deGen3 = (k) => (k === 'leek' && ficha(k) ? { ...ficha(k), en: 'Stick' } : ficha(k))
      return {
        deGen3: (id) => (Number.isInteger(+id) && +id > 0 ? deGen3(gen3?.[+id]) : null),
        // El objeto de un Pokémon del .sav: en la 4.ª gen el lector ya trae la clave (otra numeración)
        deSav: (s) => (s?.objetoClave ? deGen3(s.objetoClave) : Number.isInteger(+s?.objeto) && +s.objeto > 0 ? deGen3(gen3?.[+s.objeto]) : null),
        porNombre: (n) => (n ? ficha(porNombre.get(norm(n))) : null)
      }
    })
    .catch(() => {
      promesa = null
      return { deGen3: () => null, deSav: () => null, porNombre: () => null }
    }))
