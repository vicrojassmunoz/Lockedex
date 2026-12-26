<script>
  // Editor de reglas de una run. En la ventana de ajustes guarda al momento;
  // al crear partida (modo "borrador") solo avisa de los cambios.
  // Como el Randomizer: a la izquierda los grupos (con cuántas reglas lleva cada uno) y a la derecha sus filas,
  // con los valores en línea y el elegido en rojo, y debajo lo que hace.
  import { createEventDispatcher } from 'svelte'
  import { REGLAS, GRUPOS_REGLAS, PLANTILLAS, leerReglas, guardarReglas } from './reglas.js'
  import { COLOR_TIPO } from './colores.js'
  import { idioma, traducirNombre } from './idioma.js'
  import ListaEvoIntercambio from './ListaEvoIntercambio.svelte'
  import Opcion from './random/Opcion.svelte'
  import { leerRandom, leerMejoras } from './random/registro.js'

  export let id = ''
  export let borrador = false
  export let reglas = borrador ? { ...PLANTILLAS.clasico.reglas, plantilla: 'clasico' } : leerReglas(id)
  // Reglas que no se piden porque salen solas: al crear la ROM con Lockedex, el Randomizer las deja puestas según lo que
  // se aleatorizó. En una run que ya tiene su ROM de Lockedex pasa lo mismo; con una ROM de otro randomizer, se ponen a mano
  export let ocultas = []
  const DE_LA_ROM = ['entrenadoresAleatorios', 'nivelesJefes', 'datosAleatorios']
  // (la ROM de Lockedex manda: los niveles y «Evolucionar sin intercambiar» se leen de sus ajustes, ver leerReglas)
  $: deLaRun = borrador ? ocultas : !id ? [] : leerRandom(id) ? [...DE_LA_ROM, ...(leerRandom(id)?.ajustes?.evoluciones?.imposibles ? ['evoIntercambio'] : [])] : leerMejoras(id)?.dificultad || leerMejoras(id)?.mejoras?.dificultad ? ['nivelesJefes'] : []
  // «Niveles de los jefes» se ajusta en «Personalizar» (bloque «Dificultad») y la run lo lee de su ROM: aquí no se
  // vuelve a pedir. Solo sale en una run sin ROM de Lockedex que ya lo tenía puesto a mano, para poder quitarlo
  $: sinPedir = +reglas.nivelesJefes ? deLaRun : [...deLaRun, 'nivelesJefes']

  const dispatch = createEventDispatcher()
  const es = idioma() === 'es'
  const TIPOS = Object.keys(COLOR_TIPO)
  const SI_NO = [
    [false, es ? 'No' : 'Off'],
    [true, es ? 'Sí' : 'On']
  ]
  const OPCIONES_TIPO = [['', es ? 'No' : 'Off'], ...TIPOS.map((tp) => [tp, traducirNombre(tp.charAt(0).toUpperCase() + tp.slice(1))])]

  const guardar = () => {
    if (!borrador && id) guardarReglas(id, reglas)
    dispatch('cambio', reglas)
  }

  const elegirPlantilla = (k) => {
    reglas = { ...PLANTILLAS[k].reglas, plantilla: k }
    // Ajustes de la app que acompañan a la plantilla (sugerencias, niveles máx…)
    for (const [indice, valor] of Object.entries(PLANTILLAS[k].ajustes)) dispatch('ajuste', { indice: +indice, valor })
    guardar()
  }

  const poner = (r, v) => {
    const antes = reglas[r.id]
    reglas[r.id] = r.tipo === 'tipo' || r.tipo === 'opciones' ? v : !!v
    if (String(antes ?? '') === String(reglas[r.id] ?? '')) return
    if (r.id === 'randomlocke') {
      if (!reglas.randomlocke) reglas.entrenadoresAleatorios = false
      dispatch('ajuste', { indice: 1, valor: reglas.randomlocke ? '0' : '1' })
      // al crear la partida, un Randomlocke empieza con los salvajes y los entrenadores ocultos (se cambia en Ajustes)
      if (borrador && reglas.randomlocke) dispatch('ajuste', { indice: 8, valor: '1' })
    }
    reglas.plantilla = 'libre'
    guardar()
  }

  const valorDe = (r) => (r.tipo === 'tipo' || r.tipo === 'opciones' ? (reglas[r.id] ?? '') : !!reglas[r.id])
  const opcionesDe = (r) => (r.tipo === 'opciones' ? r.opciones.map(([v, oes, oen]) => [v, es ? oes : oen]) : r.tipo === 'tipo' ? OPCIONES_TIPO : SI_NO)
  const activa = (r) => (r.tipo === 'tipo' || r.tipo === 'opciones' ? !!reglas[r.id] : !!reglas[r.id])

  $: grupos = Object.entries(GRUPOS_REGLAS).map(([g, nombre]) => [g, nombre, REGLAS.filter((r) => r.grupo === g && !sinPedir.includes(r.id))])
  let grupo = Object.keys(GRUPOS_REGLAS)[0]
  $: actual = grupos.find(([g]) => g === grupo)
  const resumen = (lista, _r) => {
    const n = lista.filter((r) => (!r.depende || reglas[r.depende]) && activa(r)).length
    return n ? (es ? `${n} activa${n === 1 ? '' : 's'}` : `${n} on`) : es ? 'Ninguna' : 'None'
  }
</script>

<section class="lx-reglas" data-lx-original>
  <div class="lx-r-cab">
    <h3>{es ? 'Reglas de la run' : 'Run rules'}</h3>
    <div class="lx-r-plantillas" role="radiogroup" aria-label={es ? 'Plantillas' : 'Templates'}>
      {#each Object.entries(PLANTILLAS) as [k, p]}
        <button role="radio" aria-checked={reglas.plantilla === k} class:lx-sel={reglas.plantilla === k} on:click={() => elegirPlantilla(k)}>{es ? p.es : p.en}</button>
      {/each}
    </div>
  </div>

  <div class="lx-r-editor">
    <nav class="lx-r-menu" aria-label={es ? 'Grupos de reglas' : 'Rule groups'}>
      {#each grupos as [g, nombre, lista]}
        <button class:lx-sel={grupo === g} class:lx-cambia={lista.some((r) => (!r.depende || reglas[r.depende]) && activa(r))} aria-current={grupo === g ? 'true' : undefined} on:click={() => (grupo = g)}>
          <span>{es ? nombre[0] : nombre[1]}</span>
          <small>{resumen(lista, reglas)}</small>
        </button>
      {/each}
    </nav>

    <div class="lx-r-panel">
      {#if actual}
        <h4>{es ? actual[1][0] : actual[1][1]}</h4>
        {#each actual[2] as r (r.id)}
          {#if !r.depende || reglas[r.depende]}
            <div class="lx-r-fila" class:lx-r-hija={r.depende}>
              <Opcion etiqueta={es ? r.es : r.en} opciones={opcionesDe(r)} value={valorDe(r, reglas)} ayuda={es ? r.desc[0] : r.desc[1]} on:cambio={(e) => poner(r, e.detail)} />
              {#if r.lista === 'evoIntercambio'}<div class="lx-r-extra"><ListaEvoIntercambio partidaId={id} valor={reglas[r.id]} /></div>{/if}
            </div>
          {/if}
        {/each}
      {/if}
    </div>
  </div>
</section>

<style>
  /* La paleta del Randomizer (opciones de los juegos de GBA) */
  .lx-reglas {
    --papel: #f8f8f0;
    --tinta: #283850;
    --texto: #303840;
    --rosa: #c04870;
    --lateral: #e6eaf2;
    --rojo: #d83030;
    display: flex;
    flex-direction: column;
    gap: 10px;
    color: var(--texto);
    font-family: 'LX Pixel', 'VT323', monospace;
    font-size: 18px;
    line-height: 22px;
  }
  :global(.dark) .lx-reglas {
    --papel: #1c2430;
    --tinta: #8090a8;
    --texto: #e0e6ee;
    --lateral: #232d3b;
    --rojo: #ff7070;
  }
  .lx-r-cab {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  h3 {
    font-size: 26px;
    line-height: 1;
  }
  .lx-r-plantillas {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .lx-r-plantillas button {
    padding: 2px 12px;
    border: 2px solid var(--tinta);
    border-radius: 999px;
    background: transparent;
    color: var(--texto);
    font: inherit;
  }
  .lx-r-plantillas button.lx-sel {
    background: var(--tinta);
    color: var(--papel);
  }
  .lx-r-plantillas button:focus-visible {
    outline: 2px solid var(--rojo);
    outline-offset: 2px;
  }
  .lx-r-editor {
    display: grid;
    grid-template-columns: 190px minmax(0, 1fr);
    min-height: 320px;
    border: 3px solid var(--tinta);
    border-radius: 10px;
    overflow: hidden;
    background: #fff;
  }
  :global(.dark) .lx-r-editor {
    background: #18202b;
  }
  .lx-r-menu {
    display: flex;
    flex-direction: column;
    padding: 6px 0;
    background: var(--lateral);
    border-right: 3px solid var(--tinta);
  }
  .lx-r-menu button {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    padding: 6px 10px 6px 26px;
    border: 0;
    background: transparent;
    color: var(--texto);
    text-align: left;
    font: inherit;
  }
  .lx-r-menu button small {
    color: #8090a4;
  }
  .lx-r-menu button.lx-cambia small {
    color: var(--rosa);
  }
  :global(.dark) .lx-r-menu button.lx-cambia small {
    color: #f08cb0;
  }
  .lx-r-menu button:hover {
    background: rgba(40, 56, 80, 0.07);
  }
  .lx-r-menu button.lx-sel {
    background: #fff;
  }
  :global(.dark) .lx-r-menu button.lx-sel {
    background: #18202b;
  }
  /* el cursor ▶ del menú del juego, en el grupo abierto */
  .lx-r-menu button.lx-sel::before {
    content: '';
    position: absolute;
    left: 10px;
    top: 11px;
    border-left: 9px solid var(--rojo);
    border-top: 6px solid transparent;
    border-bottom: 6px solid transparent;
  }
  .lx-r-menu button:focus-visible {
    outline: 2px solid var(--tinta);
    outline-offset: -3px;
  }
  .lx-r-panel {
    padding: 10px 18px 14px;
    min-width: 0;
  }
  .lx-r-panel h4 {
    margin-bottom: 2px;
    padding-bottom: 6px;
    border-bottom: 3px solid var(--tinta);
    font-size: 22px;
    line-height: 26px;
  }
  .lx-r-fila {
    border-bottom: 2px dotted #c8d0dc;
  }
  .lx-r-fila:last-child {
    border-bottom: 0;
  }
  :global(.dark) .lx-r-fila {
    border-bottom-color: #3a4658;
  }
  /* la línea de puntos ya la pone la fila: la de Opcion, fuera */
  .lx-r-fila :global(.lx-op) {
    border-bottom: 0;
  }
  .lx-r-hija {
    padding-left: 18px;
    border-left: 3px solid var(--lateral);
  }
  .lx-r-extra {
    padding: 0 0 8px;
    font-family: system-ui, sans-serif;
    font-size: 14px;
    line-height: 18px;
  }
  @media (max-width: 640px) {
    .lx-r-editor {
      grid-template-columns: 1fr;
    }
    .lx-r-menu {
      flex-direction: row;
      overflow-x: auto;
      border-right: 0;
      border-bottom: 3px solid var(--tinta);
    }
    .lx-r-menu button {
      flex: none;
    }
  }
</style>
