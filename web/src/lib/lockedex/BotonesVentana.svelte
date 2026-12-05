<script>
  // Botones de ventana de Lockedex (minimizar, maximizar o restaurar y cerrar), en lugar de los de Windows.
  // Van sueltos arriba a la derecha y por encima de todo, como iban los del sistema: con una ventana
  // emergente, una escena o un aviso abiertos se sigue pudiendo minimizar y cerrar. Su tamaño no cambia,
  // para que Windows no se líe con las zonas de arrastre. En el navegador no se pintan.
  // El doble clic en la barra ya lo resuelve Windows (zona de arrastre).
  import { onMount } from 'svelte'
  import { t } from './idioma.js'

  let ventana = null
  let compacta = false
  let estado = { maximizada: false, pantallaCompleta: false, maximizable: true }

  $: restaurable = estado.maximizada || estado.pantallaCompleta

  onMount(() => {
    ventana = window.lockedex?.ventana || null
    if (!ventana) return
    compacta = !!window.lockedex.compacto
    const raiz = document.documentElement
    // la barra y la cabecera compacta reservan el hueco con esta clase (--lx-botones-ventana)
    raiz.classList.add('lx-con-botones')
    raiz.classList.toggle('lx-botones-mini', compacta)
    const aplicar = (e) => e && (estado = e)
    const quitar = ventana.alCambiar(aplicar)
    // la ventana puede haberse maximizado antes de cargar la página: se pregunta al empezar
    ventana.estado().then(aplicar)
    return () => {
      quitar()
      raiz.classList.remove('lx-con-botones', 'lx-botones-mini')
    }
  })
</script>

{#if ventana}
  <div class="lx-botones-ventana" role="group" aria-label={t('Ventana', 'Window')} data-lx-original>
    <button type="button" class="lx-minimizar" on:click={ventana.minimizar} title={t('Minimizar', 'Minimize')} aria-label={t('Minimizar', 'Minimize')}>
      <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 7h8v2H1z" /></svg>
    </button>
    {#if estado.maximizable || restaurable}
      <button
        type="button"
        class="lx-maximizar"
        on:click={ventana.alternarMaximizar}
        title={restaurable ? t('Restaurar', 'Restore') : t('Maximizar', 'Maximize')}
        aria-label={restaurable ? t('Restaurar', 'Restore') : t('Maximizar', 'Maximize')}
      >
        <svg viewBox="0 0 10 10" aria-hidden="true">
          {#if restaurable}
            <path d="M3 0h7v7H8V6h1V2H4v1H3zM0 3h7v7H0zm1 2v4h5V5z" fill-rule="evenodd" />
          {:else}
            <path d="M0 0h10v10H0zm1 3v6h8V3z" fill-rule="evenodd" />
          {/if}
        </svg>
      </button>
    {/if}
    <button type="button" class="lx-cerrar" on:click={ventana.cerrar} title={t('Cerrar', 'Close')} aria-label={t('Cerrar', 'Close')}>
      <svg viewBox="0 0 10 10" aria-hidden="true">
        <path d="M0 0h2v1h1v1h1v1h2V2h1V1h1V0h2v2H9v1H8v1H7v2h1v1h1v1h1v2H8V9H7V8H6V7H4v1H3v1H2v1H0V8h1V7h1V6h1V4H2V3H1V2H0z" />
      </svg>
    </button>
  </div>
{/if}

<style>
  /* el hueco que ocupan, para quien tenga que apartarse */
  :global(html.lx-con-botones) {
    --lx-botones-ventana: 118px;
  }
  .lx-botones-ventana {
    --ancho: 32px;
    --alto: 28px;
    --hueco: 6px;
    position: fixed;
    top: 9px;
    right: 10px;
    /* por encima de las ventanas emergentes, los avisos de error y lo que sale al pasar el ratón */
    z-index: 2147483647;
    display: flex;
    gap: var(--hueco);
    -webkit-app-region: no-drag;
  }

  /* Teclas de consola: cara clara, borde de tinta y sombra plana que se hunde al pulsar */
  button {
    flex: none;
    width: var(--ancho);
    height: var(--alto);
    display: grid;
    place-items: center;
    padding: 0;
    border: 2px solid var(--lx-negro);
    border-radius: 7px;
    background: #fbfbf7;
    color: var(--lx-negro);
    box-shadow: inset 0 -3px 0 #d2d1c8, 0 2px 0 rgba(0, 0, 0, 0.3);
    cursor: pointer;
    -webkit-app-region: no-drag;
  }
  button:hover {
    background: #bdefff;
    box-shadow: inset 0 -3px 0 #6fcdee, 0 2px 0 rgba(0, 0, 0, 0.3);
  }
  button:active {
    transform: translateY(2px);
    box-shadow: inset 0 2px 0 rgba(0, 0, 0, 0.2);
  }
  button:focus-visible {
    outline: 3px solid var(--lx-amarillo);
    outline-offset: 2px;
  }

  /* cerrar, en tinta: se distingue de los otros dos sin perderse en el rojo */
  .lx-cerrar {
    background: var(--lx-negro);
    color: #fff;
    box-shadow: inset 0 -3px 0 #000, 0 2px 0 rgba(0, 0, 0, 0.3);
  }
  .lx-cerrar:hover {
    background: var(--lx-amarillo);
    color: var(--lx-negro);
    box-shadow: inset 0 -3px 0 #d99f00, 0 2px 0 rgba(0, 0, 0, 0.3);
  }

  svg {
    width: 10px;
    height: 10px;
    margin-bottom: 2px;
    fill: currentColor;
    shape-rendering: crispEdges;
  }

  @media (max-width: 720px) {
    :global(html.lx-con-botones) {
      --lx-botones-ventana: 100px;
    }
    .lx-botones-ventana {
      --ancho: 28px;
      --alto: 26px;
      --hueco: 4px;
      top: 10px;
      right: 8px;
    }
  }

  /* la ventana compacta tiene una cabecera más baja (va después para ganar a la regla de estrechas) */
  :global(html.lx-botones-mini) .lx-botones-ventana {
    --ancho: 24px;
    --alto: 22px;
    --hueco: 4px;
    top: 5px;
    right: 6px;
  }
  :global(html.lx-con-botones.lx-botones-mini) {
    --lx-botones-ventana: 86px;
  }
</style>
