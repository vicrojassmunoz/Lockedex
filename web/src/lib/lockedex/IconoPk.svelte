<script>
  // El icono pequeño de siempre (PIcon) y, si es variocolor, con su dibujo variocolor: la misma hoja de iconos en
  // otros colores, con las posiciones de static/lx/iconos-shiny.json (herramientas/iconos_shiny.py). Los pocos que
  // no están en esa hoja salen con los colores normales
  import { PIcon } from '$c/core'
  import { iconoShiny } from './iconoShiny.js'

  export let name
  export let shiny = false
  let clase = ''
  export { clase as class }
</script>

<span class="lx-ipk" use:iconoShiny={shiny ? name : null}><PIcon class={clase} {name} /></span>

<style>
  .lx-ipk {
    display: contents;
  }
</style>
