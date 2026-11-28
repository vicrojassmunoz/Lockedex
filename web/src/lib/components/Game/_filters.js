import { NuzlockeStates } from '$lib/data/states'

const normalise = (s = '') => s.toLowerCase().trim().replace(/é/g, 'e')

/** Search filter functions */
// ver = { zona(nombre), jefe(ruta) }: en modo sin spoilers no se busca por lo que sale en una zona ni por
// el nombre de un jefe oculto (encontrarlo diría dónde sale un Pokémon o quién es el jefe)
const routeSearch = (s, route, ver = {}) => {
  const { name, boss, encounters = [] } = route
  return (
    normalise(name).includes(s) ||
    ((!ver.jefe || ver.jefe(route)) && normalise(boss).includes(s)) ||
    ((!ver.zona || ver.zona(name)) && encounters.some((i) => normalise(i).includes(s)))
  )
}

const pokemonSearch = (s, item) => {
  const { pokemon, nickname, status } = item
  return (
    normalise(pokemon).includes(s) || // Search by pokemon name
    normalise(nickname).includes(s) || // Search by nickname
    normalise(NuzlockeStates[status]?.state).includes(s)
  ) // Search by status status
}

export const filterEntry = (filters, search, data, progress, ver = {}) => (route) => {
  const { main: fMain, route: fRoute } = filters
  const { origPos, name } = route

  const showUpcoming =
    fMain === 'upcoming' || (fMain === 'route' && fRoute === 'upcoming')

  if (showUpcoming && !search) return origPos >= progress
  if (!search) return true

  const entry = data[name]
  const s = normalise(search)

  const match = !entry
    ? routeSearch(s, route, ver)
    : routeSearch(s, route, ver) || pokemonSearch(s, route)

  return showUpcoming
    ? match && origPos >= progress // If displaying upcoming filter greater than upcoming
    : match
}
