// Acción de Svelte: pone el dibujo variocolor al icono (PIcon) que haya dentro del nodo. Sin alias, el normal
import hoja from '../../routes/assets/img/pokemon-shiny.png'

let tabla = null
let cargando = null
const cargar = () =>
  (cargando ||= fetch('/lx/iconos-shiny.json')
    .then((r) => r.json())
    .then((t) => (tabla = t))
    .catch(() => {
      cargando = null
      return {}
    }))

export const iconoShiny = (nodo, aliasInicial) => {
  let alias = aliasInicial
  const poner = () => {
    const i = nodo.querySelector('i')
    if (!i) return
    const pos = alias && tabla?.[alias]
    if (pos) {
      i.style.setProperty('background-image', `url(${hoja})`)
      i.style.setProperty('background-position', `-${pos[0]}px -${pos[1]}px`)
      i.dataset.lxShiny = alias
    } else {
      i.style.removeProperty('background-image')
      i.style.removeProperty('background-position')
      delete i.dataset.lxShiny
    }
  }
  // en un microtarea: el icono de dentro cambia de especie en la misma actualización
  const hacer = () => (!alias || tabla ? queueMicrotask(poner) : cargar().then(poner))
  hacer()
  return {
    update: (a) => {
      alias = a
      hacer()
    }
  }
}
