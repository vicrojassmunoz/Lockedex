<script>
  // Aviso «¡Logro conseguido!» abajo a la derecha, en cualquier pantalla de la app.
  // Revisa los logros al abrir, al volver a la ventana y cada minuto mientras está a la vista; los nuevos
  // van a una cola (logros.js) y se enseñan de uno en uno. Los ocultos se revelan aquí por primera vez.
  import { onMount } from 'svelte'
  import { calcularPerfil } from './perfilDatos.js'
  import { CATALOGO, registrarLogros, siguienteAviso } from './logros.js'
  import { idioma } from './idioma.js'

  const es = idioma() === 'es'
  let actual = null
  let saliendo = false
  let ocupado = false // un solo cálculo a la vez
  let mostrando = false

  const revisar = async () => {
    if (ocupado || document.visibilityState !== 'visible') return
    ocupado = true
    try {
      const { est } = await calcularPerfil(es)
      registrarLogros(est.logros)
    } catch (e) {
      console.error('[logros] no se pudieron revisar', e)
    } finally {
      ocupado = false
    }
    enseñar()
  }

  const enseñar = () => {
    if (mostrando || document.visibilityState !== 'visible') return
    const id = siguienteAviso()
    const l = id && CATALOGO.find((x) => x.id === id)
    if (!l) return
    mostrando = true
    saliendo = false
    actual = l
    // 5 s a la vista, 0,4 s de salida y, si hay más en la cola, el siguiente
    setTimeout(() => (saliendo = true), 5000)
    setTimeout(() => {
      actual = null
      mostrando = false
      enseñar()
    }, 5400)
  }

  onMount(() => {
    const inicio = setTimeout(revisar, 2500)
    const cada = setInterval(revisar, 60000)
    window.addEventListener('focus', revisar)
    window.addEventListener('lx:logros', enseñar)
    return () => {
      clearTimeout(inicio)
      clearInterval(cada)
      window.removeEventListener('focus', revisar)
      window.removeEventListener('lx:logros', enseñar)
    }
  })
</script>

{#if actual}
  <div class="lx-aviso-logro" class:lx-sale={saliendo} role="status" aria-live="polite">
    <img src="/lx/objetos/{actual.sprite}.png" alt="" />
    <div>
      <small>{es ? '¡LOGRO CONSEGUIDO!' : 'ACHIEVEMENT UNLOCKED!'}</small>
      <b>{es ? actual.es : actual.en}</b>
      <span>{es ? actual.d[0] : actual.d[1]}</span>
    </div>
  </div>
{/if}

<style>
  .lx-aviso-logro {
    position: fixed;
    right: 16px;
    bottom: 16px;
    z-index: 10000; /* por encima de las ventanas (9999) */
    display: flex;
    align-items: center;
    gap: 10px;
    max-width: 320px;
    padding: 10px 14px;
    border: 2px solid #1b1b1f;
    border-radius: 12px;
    background: linear-gradient(180deg, #fff7d1, #ffe680);
    color: #1b1b1f;
    box-shadow: 0 6px 0 rgba(0, 0, 0, 0.35);
    pointer-events: none;
    animation: lx-logro-entra 0.45s cubic-bezier(0.2, 1.3, 0.4, 1) both;
  }
  .lx-aviso-logro.lx-sale {
    animation: lx-logro-sale 0.4s ease-in both;
  }
  .lx-aviso-logro img {
    width: 48px;
    height: 48px;
    object-fit: contain;
    image-rendering: pixelated;
    animation: lx-logro-brilla 0.9s ease-out 0.3s both;
  }
  .lx-aviso-logro div {
    display: flex;
    flex-direction: column;
    line-height: 1.15;
  }
  .lx-aviso-logro small {
    font-size: 10px;
    letter-spacing: 0.08em;
    opacity: 0.7;
  }
  .lx-aviso-logro b {
    font-family: 'VT323', monospace;
    font-size: 22px;
  }
  .lx-aviso-logro span {
    font-size: 11px;
    opacity: 0.8;
  }
  @keyframes lx-logro-entra {
    from {
      transform: translateX(120%);
      opacity: 0;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }
  @keyframes lx-logro-sale {
    to {
      transform: translateY(30px);
      opacity: 0;
    }
  }
  @keyframes lx-logro-brilla {
    0% {
      transform: scale(0.6) rotate(-12deg);
      filter: brightness(2);
    }
    60% {
      transform: scale(1.25) rotate(6deg);
      filter: brightness(1.4);
    }
    100% {
      transform: scale(1) rotate(0);
      filter: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .lx-aviso-logro,
    .lx-aviso-logro.lx-sale,
    .lx-aviso-logro img {
      animation: none;
    }
  }
</style>
