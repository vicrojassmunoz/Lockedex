import { browser } from '$app/environment'
import { getGen } from '$store'

import { DATA } from '$utils/rewrites'
import { normalise } from '$utils/string'
import { datosRunActiva } from '$lib/lockedex/random/datosRun.js'

const data = {}
// Lockedex: en una run con ROM aleatoria de Lockedex que cambia los tipos, la Pokédex lleva los tipos de la
// ROM (los del registro): así la Caja, el análisis de tipos, el equipo y los consejos usan los de la run
const conTiposRun = {}
const conTiposDeRun = (base, gen) => {
  const random = datosRunActiva()
  if (!base || !random?.cambiaTipos) return base
  const k = `${gen}|${random.firma}`
  if (!conTiposRun[k]) {
    const nuevo = new Map()
    const de = (d) => {
      if (!d) return d
      if (!nuevo.has(d)) {
        const t = random.tipos(d.alias) || random.tipos(d.name)
        nuevo.set(d, t ? { ...d, types: [...t] } : d)
      }
      return nuevo.get(d)
    }
    const r = { idMap: {}, aliasMap: {}, nameMap: {} }
    for (const m of Object.keys(r)) for (const [c, d] of Object.entries(base[m] || {})) r[m][c] = de(d)
    conTiposRun[k] = r
  }
  return conTiposRun[k]
}

export const fetchData = async () => {
  if (!browser) return

  const gen = await getGen()
  const uri = `${DATA}/pokemon/${gen}.json`

  if (data[gen]) return conTiposDeRun(data[gen], gen) // Return the raw data if it exists

  if (!data[uri]) {
    console.time(`data:${gen}`)
    data[uri] = fetch(uri) // "Cache" the promise rather than make a new fetch each time
      .then((res) => res.json())
      .then((data) => {
        console.timeLog(`data:${gen}`)
        let result = { idMap: {}, aliasMap: {}, nameMap: {} }
        for (const d of data) {
          result.idMap[d.num] = d
          result.aliasMap[normalise(d.alias)] = d
          result.nameMap[normalise(d.name.toLowerCase())] = d
        }
        console.timeEnd(`data:${gen}`)
        return result
      })
  }

  data[gen] = await data[uri]
  return conTiposDeRun(data[gen], gen)
}

const league = {}
export const fetchLeague = async (game, starter = 'fire') => {
  if (!browser) return

  const id = `${game}@${starter}`
  const uri = `${DATA}/league/${game}.${starter}.json`

  if (league[id]) return league[id]
  if (!league[uri]) league[uri] = fetch(uri).then((res) => res.json())

  console.time(`league:${id}`)
  league[id] = await league[uri]
  console.timeEnd(`league:${id}`)
  return league[id]
}

const route = {}
export const fetchRoute = async (game) => {
  if (!browser) return

  const uri = `/api/route/${game}.json`
  if (route[game]) return route[game]
  if (!route[uri]) route[uri] = fetch(uri).then((res) => res.json())

  console.time(`route:${game}`)
  route[game] = await route[uri]
  console.timeEnd(`route:${game}`)
  return route[game]
}

const trainers = {}
export const fetchTrainers = async (game) => {
  if (!browser) return

  const uri = `/api/${game}/trainers.json`
  if (trainers[game]) return trainers[game]
  if (!trainers[uri]) trainers[uri] = fetch(uri).then((res) => res.json())

  console.time(`trainres:${game}`)
  trainers[game] = await trainers[uri]
  console.time(`trainres:${game}`)
  return trainers[game]
}
