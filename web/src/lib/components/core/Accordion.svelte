<script>
  import { slide } from 'svelte/transition'
  import { Chevron } from '$icons'
  import Icon from '@iconify/svelte/dist/OfflineIcon.svelte'
  import { t } from '$lib/lockedex/idioma'

  let isOpen = false
  const toggle = () => (isOpen = !isOpen)

  export let jsenabled = true,
    iconClassName = '',
    className = ''
</script>

<!-- Toda la cabecera despliega al pulsar, pero el botón es solo la flecha: dentro puede haber otros botones (VS),
     y un botón no puede llevar botones dentro. Con el teclado, el clic de la flecha sube hasta aquí -->
<!-- svelte-ignore a11y-click-events-have-key-events -->
<div on:click={toggle} class="inline-flex w-full cursor-pointer items-center {className}">
  <button class="mr-2" aria-expanded={isOpen} aria-label={t('Desplegar', 'Expand')}>
    {#if $$slots.icon}
      <slot
        name="icon"
        {isOpen}
        classes="text-base fill-current md:text-xl {iconClassName}"
      />
    {:else}
      <Icon
        inline={true}
        icon={Chevron}
        class="rotate-90 fill-current text-base md:text-xl {iconClassName}"
      />
    {/if}
  </button>
  <slot name="heading" />
</div>

{#if !jsenabled || isOpen}
  <div
    class:hidden={!isOpen}
    in:slide={{ duration: 300 }}
    >
    <slot name="item" />
  </div>
{/if}

<style lang="postcss">
  button[aria-expanded='true'] {
    transition: transform 0.2s ease;
    transform: rotate(0.25turn);
  }
</style>
