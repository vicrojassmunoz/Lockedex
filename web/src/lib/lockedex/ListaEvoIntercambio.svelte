<script>
  // Reglas → «Evoluciones por intercambio desde el .sav»: la lista de quién puede y con qué condición
  // (las del juego, con los cambios del randomizer de Lockedex si la run tiene ROM aleatoria)
  import { onMount } from 'svelte'
  import { t, idioma } from './idioma.js'
  import { cargar } from './datos.js'
  import { cargarObjetosJuego } from './objetosJuego.js'
  import { evolucionesPorIntercambio } from './evoIntercambio.js'
  import { leerPartida } from './partida.js'

  export let partidaId = ''
  export let valor = ''

  const es = idioma() === 'es'
  let lista = null
  let especies = {}
  let objs = null
  onMount(async () => {
    // la de la generación de la run (sin run todavía, la de GBA)
    const gen = (partidaId && leerPartida(partidaId)?.info?.gen) || 3
    ;[lista, especies, objs] = await Promise.all([evolucionesPorIntercambio(partidaId || null, gen), cargar('especies.json'), cargarObjetosJuego()])
  })
  const nombre = (alias) => (es ? especies?.[alias]?.es : especies?.[alias]?.en) || alias
  const objeto = (id) => {
    const o = typeof id === 'string' ? objs?.deSav({ objetoClave: id }) : objs?.deGen3(id)
    return o ? (es ? o.es : o.en) : `#${id}`
  }
  $: nivel = valor === '' || valor == null ? 37 : +valor || 0
  // Por condición: primero las de nivel, luego cada objeto
  $: grupos = (() => {
    const m = new Map()
    for (const x of lista || []) {
      // las que piden además un nivel fijo (Feebas), en su propia línea
      const k = x.nivel ? `${x.objeto}|${x.nivel}` : x.objeto || ''
      if (!m.has(k)) m.set(k, [])
      m.get(k).push(x)
    }
    return [...m.entries()].sort((a, b) => (a[0] === '' ? -1 : b[0] === '' ? 1 : String(a[0]).localeCompare(String(b[0]))))
  })()
  const condicion = (objetoId, nivel) =>
    objetoId ? t(`Llevando ${objeto(objetoId)}`, `Holding ${objeto(objetoId)}`) : nivel ? t(`Desde el Nv. ${nivel}`, `From Lv. ${nivel}`) : t('A cualquier nivel', 'At any level')
</script>

{#if lista}
  <details class="lx-lei">
    <summary>{t(`Ver la lista (${lista.length})`, `See the list (${lista.length})`)}</summary>
    {#if lista.length}
      <ul>
        {#each grupos as [k, xs]}
          <li><small>{xs[0].nivel ? t(`Desde el Nv. ${xs[0].nivel} llevando ${objeto(xs[0].objeto)}`, `From Lv. ${xs[0].nivel} holding ${objeto(xs[0].objeto)}`) : condicion(xs[0].objeto || '', nivel)}</small>{xs.map((x) => `${nombre(x.de)} → ${nombre(x.a)}`).join(', ')}</li>
        {/each}
      </ul>
    {:else}
      <p>{t('En la ROM de esta run ya no hay evoluciones por intercambio: el randomizer las cambió.', 'This run’s ROM has no trade evolutions left: the randomizer changed them.')}</p>
    {/if}
  </details>
{/if}

<style>
  .lx-lei {
    margin-top: 4px;
    font-size: 12px;
  }
  .lx-lei summary {
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 2px;
    width: fit-content;
  }
  .lx-lei summary:focus-visible {
    outline: 2px solid #3868c0;
    outline-offset: 2px;
  }
  .lx-lei ul {
    display: grid;
    gap: 4px;
    margin-top: 4px;
  }
  .lx-lei li {
    line-height: 1.3;
  }
  .lx-lei li small {
    display: block;
    font-size: 11px;
    opacity: 0.7;
  }
  .lx-lei p {
    margin-top: 4px;
    opacity: 0.8;
  }
</style>
