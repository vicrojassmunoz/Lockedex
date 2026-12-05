<script>
  // Lo que dice la partida del emulador de un Pokémon: nivel, habilidad, movimientos (con su clase según la
  // generación) e IVs. Se usa en la ficha de la Caja PC y en la pestaña «PC del juego»
  import { onMount } from 'svelte'
  import { movimientos as cargarMovs, habilidades as cargarHabs, norm } from './datos.js'
  import { claseVista, tipoVista } from './genVista.js'
  import { COLOR_TIPO } from './colores.js'
  import { t, traducirNombre, idioma } from './idioma.js'
  import { leerRandom } from './random/registro.js'
  import { cargarObjetosJuego } from './objetosJuego.js'
  import EvoIntercambio from './EvoIntercambio.svelte'
  import { movimientoConTipo } from './poderOculto.js'

  export let s = null // Pokémon del .sav
  export let gen = 3

  const es = idioma() === 'es'
  const colorTipo = (tipo) => COLOR_TIPO[String(tipo || '').toLowerCase()] || '#a8a878'
  let movs = {}
  let porId = {}
  let habs = {}
  onMount(async () => {
    ;[movs, habs] = await Promise.all([cargarMovs().catch(() => ({})), cargarHabs().catch(() => ({}))])
    porId = Object.fromEntries(Object.values(movs || {}).map((m) => [m.id, m]))
  })

  $: habilidad = s?.habilidad ? habs?.[norm(s.habilidad)] : null
  // Amistad (0–255). En la 3.ª gen evolucionan por amistad, al subir de nivel con 220 o más, Golbat, Chansey,
  // Pichu, Cleffa, Igglybuff, Togepi, Azurill y Eevee (Espeon de día, Umbreon de noche). En una ROM aleatoria
  // de Lockedex, las evoluciones que cambió el randomizer mandan (en RojoFuego, Eevee ya no va por amistad)
  const POR_AMISTAD = { golbat: ['crobat'], chansey: ['blissey'], pichu: ['pikachu'], cleffa: ['clefairy'], igglybuff: ['jigglypuff'], togepi: ['togetic'], azurill: ['marill'], eevee: ['espeon', 'umbreon'] }
  const AMISTAD = [1, 2, 3]
  const evolucionaPorAmistad = (alias) => {
    const destinos = new Set(POR_AMISTAD[alias] || [])
    try {
      for (const e of leerRandom(localStorage.getItem('nuzlocke'))?.evoluciones || []) {
        if (e.de !== alias) continue
        if (AMISTAD.includes(e.ahora?.[0])) destinos.add(e.a)
        else destinos.delete(e.a)
      }
    } catch {}
    return destinos.size > 0
  }
  $: amistad = Number.isInteger(s?.amistad) ? s.amistad : null
  // El objeto que lleva (cuenta en el cálculo de riesgo: Carbón, Cinta Elección, bayas…)
  let objs = null
  onMount(() => cargarObjetosJuego().then((o) => (objs = o)))
  $: objeto = objs && s?.objeto ? objs.deSav(s) : null
  $: porAmistad = amistad !== null && evolucionaPorAmistad(s?.especie)
  // El Poder Oculto, con el tipo y la potencia que le dan sus IVs
  $: lista = (s?.movimientos || []).map((id, i) => ({ ...(movimientoConTipo(porId[id], s?.ivs, gen) || { en: `#${id}`, es: `#${id}` }), ppActual: s?.pp?.[i] }))
  const CLASE = { physical: ['Físico', 'Physical'], special: ['Especial', 'Special'], status: ['Estado', 'Status'] }
  const IVS = [
    ['hp', 'PS', 'HP'],
    ['atk', 'Atq', 'Atk'],
    ['def', 'Def', 'Def'],
    ['spa', 'AtE', 'SpA'],
    ['spd', 'DfE', 'SpD'],
    ['spe', 'Vel', 'Spe']
  ]
</script>

{#if s}
  <div class="lx-fs" data-lx-original>
    <div class="lx-fs-fila">
      <span class="lx-fs-etq">{t('Nivel', 'Level')}</span>
      <b>{s.nivel ?? '—'}</b>
      {#if habilidad || s.habilidad}
        <span class="lx-fs-etq">{t('Habilidad', 'Ability')}</span>
        <b class="cursor-help" data-lx-hab={habilidad?.en || s.habilidad}>{habilidad ? (es ? habilidad.es : habilidad.en) : traducirNombre(s.habilidad)}</b>
      {/if}
      {#if objeto}
        <span class="lx-fs-etq">{t('Objeto', 'Item')}</span>
        <b title={t('Cuenta en el cálculo de riesgo', 'Counted in the risk calculation')}>{es ? objeto.es : objeto.en}</b>
      {/if}
    </div>
    {#if amistad !== null}
      <div class="lx-fs-fila lx-fs-amistad" title={t('Amistad de la partida (0–255). Sube al pasear con él, subir de nivel y darle vitaminas; baja si se debilita.', 'Friendship from your save (0–255). It rises when walking, levelling up and with vitamins; it drops when it faints.')}>
        <span class="lx-fs-etq">{t('Amistad', 'Friendship')}</span>
        <b>{amistad}</b><small>/255</small>
        <span class="lx-fs-barra" style="--p:{(amistad / 255) * 100}%" class:lx-fs-lista={porAmistad && amistad >= 220}>
          {#if porAmistad}<i style="left:{(220 / 255) * 100}%" />{/if}
        </span>
        {#if porAmistad}
          <small>{amistad >= 220 ? t('¡Evoluciona al subir de nivel!', 'Evolves on its next level up!') : t(`Evoluciona con 220 (le faltan ${220 - amistad})`, `Evolves at 220 (${220 - amistad} to go)`)}</small>
        {/if}
      </div>
    {/if}
    <EvoIntercambio {s} {gen} />
    {#if lista.length}
      <ul class="lx-fs-movs">
        {#each lista as m}
          {@const tipo = tipoVista(m.en, m.tipo, gen)}
          {@const clase = claseVista(m.clase, tipo, gen)}
          <li>
            <span class="lx-fs-tipo" style="--c:{colorTipo(tipo)}">{traducirNombre((tipo || '').charAt(0).toUpperCase() + (tipo || '').slice(1))}</span>
            {#if m.poderOculto}
              <!-- el tipo ya sale en la etiqueta: el nombre, sin él (si no, no cabe) -->
              <span class="lx-fs-mov cursor-help" data-lx-mov="Hidden Power" data-lx-pot={m.potencia} title={t(`Tipo y potencia según sus IVs`, `Type and power from its IVs`)}>{t('Poder Oculto', 'Hidden Power')}</span>
            {:else}
              <span class="lx-fs-mov cursor-help" data-lx-mov={m.en} data-lx-pot={m.potencia || ''}>{es ? m.es : m.en}</span>
            {/if}
            <small class="lx-fs-clase lx-fs-{clase}">{CLASE[clase] ? t(...CLASE[clase]) : ''}</small>
            <small class="lx-fs-pot">{m.potencia || '—'}</small>
            {#if m.ppActual != null}<small class="lx-fs-pp">{m.ppActual}/{m.pp ?? '?'} PP</small>{/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if s.ivs}
      <div class="lx-fs-ivs" title={t('IVs (0–31) de la partida', 'IVs (0–31) from your save')}>
        <span class="lx-fs-etq">IVs</span>
        {#each IVS as [k, e, n]}
          <span class:lx-fs-alto={s.ivs[k] >= 26} class:lx-fs-bajo={s.ivs[k] <= 5}><small>{t(e, n)}</small>{s.ivs[k]}</span>
        {/each}
      </div>
    {/if}
  </div>
{/if}

<style>
  .lx-fs {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 8px;
    padding: 8px;
    border: 2px solid var(--lx-tinta);
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.35);
    font-size: 0.9em;
  }
  :global(html.dark) .lx-fs {
    background: rgba(255, 255, 255, 0.04);
  }
  .lx-fs-fila {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 8px;
  }
  .lx-fs-etq {
    font-size: 0.8em;
    opacity: 0.7;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  .lx-fs-barra {
    position: relative;
    flex: 1 1 80px;
    max-width: 140px;
    height: 8px;
    align-self: center;
    border: 2px solid var(--lx-tinta);
    border-radius: 4px;
    background: linear-gradient(90deg, #f080a8 var(--p), transparent var(--p));
  }
  .lx-fs-barra.lx-fs-lista {
    background: linear-gradient(90deg, #e03070 var(--p), transparent var(--p));
  }
  .lx-fs-barra i {
    position: absolute;
    top: -3px;
    bottom: -3px;
    width: 2px;
    background: var(--lx-tinta);
  }
  .lx-fs-movs {
    display: grid;
    gap: 3px;
  }
  .lx-fs-movs li {
    display: grid;
    grid-template-columns: 62px minmax(0, 1fr) auto auto auto;
    align-items: center;
    gap: 6px;
  }
  .lx-fs-tipo {
    padding: 0 4px;
    border-radius: 4px;
    background: var(--c, #888);
    color: #fff;
    font-size: 0.75em;
    text-align: center;
    text-shadow: 0 1px 0 rgba(0, 0, 0, 0.4);
  }
  .lx-fs-mov {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lx-fs-clase {
    font-size: 0.72em;
    opacity: 0.8;
  }
  .lx-fs-physical {
    color: #c03028;
  }
  .lx-fs-special {
    color: #3868c0;
  }
  :global(html.dark) .lx-fs-special {
    color: #7aa2f0;
  }
  :global(html.dark) .lx-fs-physical {
    color: #f07a72;
  }
  .lx-fs-pot,
  .lx-fs-pp {
    font-size: 0.75em;
    opacity: 0.75;
    text-align: right;
  }
  .lx-fs-ivs {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 8px;
  }
  .lx-fs-ivs span small {
    margin-right: 2px;
    font-size: 0.75em;
    opacity: 0.7;
  }
  .lx-fs-alto {
    color: #2f9e44;
    font-weight: bold;
  }
  .lx-fs-bajo {
    color: #c03028;
  }
</style>
