import { t } from '$lib/lockedex/idioma.js'
/* eslint no-undef: 0 */
import { browser } from '$app/environment'
import { writable } from 'svelte/store'

import { NuzlockeGroups } from '$lib/data/states'
import { toObj } from '$lib/utils/obj'
import { uuid } from '$lib/utils/uuid'

import { settingsDefault } from '$lib/components/Settings/_data'

/** TODO: Team state
    __teams: { [bossKey]: [id,id,id] }
    __team: [id,id,id]
*/

export const popover = writable(null)

export const readdata = (_) => {
  const active = window.localStorage.getItem(IDS.active)
  const saveData = _parse(window.localStorage.getItem(IDS.saves))
  const gameData = _read(window.localStorage.getItem(IDS.game(active))) || []
  const gameKey = saveData[active]?.game

  return [gameData, gameKey, active, saveData[active]]
}

export const IDS = {
  user: 'nuzlocke.user',
  theme: 'nuzlocke.theme',
  active: 'nuzlocke',
  saves: 'nuzlocke.saves',
  consent: 'nuzlocke.consent',
  support: 'nuzlocke.support',
  game: (id) => `nuzlocke.${id}`
}

const createWritable = (
  id,
  f = (val) => browser && val && localStorage.setItem(id, val),
  ssDefault = ''
) => {
  const store = browser ? localStorage.getItem(id) : ssDefault
  const w = writable(store)
  w.subscribe(f)
  return w
}

export const theme = createWritable(IDS.theme)
export const consent = createWritable(IDS.consent)
export const support = createWritable(IDS.support)
export const activeGame = createWritable(IDS.active)
export const savedGames = createWritable(IDS.saves)

// Todo lo que una run guarda lleva su id en la clave: «nuzlocke.<id>» y las de Lockedex (.sav, reglas, ROM
// aleatoria, diario…). Al borrarla se van todas; antes quedaban y engordaban el archivo de partidas
export const clavesDeRun = (id) =>
  id ? Object.keys(localStorage).filter((k) => k === IDS.game(id) || (k.startsWith('lockedex.') && k.endsWith(`.${id}`))) : []

export const deleteGame = (id) => {
  if (!window.confirm(t('Se borrará la run con todos sus datos. ¿Seguro?', 'This will delete the run and all its data. Are you sure?'))) return

  // si era la run activa, el programa deja de vigilar su partida
  if (id && localStorage.getItem(IDS.active) === id) window.lockedex?.vigilarSav?.(null)
  localStorage.removeItem(IDS.game(id))
  clavesDeRun(id).forEach((k) => localStorage.removeItem(k))
  savedGames.update((g) => {
    if (!id)
      return g
        .split(',')
        .filter((i) => !i.startsWith('|'))
        .join(',')

    return g
      .split(',')
      .filter((i) => !i.startsWith(id) && !i.startsWith('|'))
      .join(',')
  })
}

export const createUser = () => {
  if (!browser) return
  localStorage.setItem(IDS.user, localStorage.getItem(IDS.user) || uuid())
}

let gameStoreCache = {}
export const getGameStore = (id) => {
  if (gameStoreCache[id]) return gameStoreCache[id]
  gameStoreCache[id] = getGame(id)
  return gameStoreCache[id]
}

// La ventana principal y la compacta comparten localStorage, pero cada una tiene su copia de la run en memoria:
// cuando la otra escribe, la copia se pone al día para que la siguiente edición no deshaga lo suyo
if (browser)
  window.addEventListener('storage', (e) => {
    const store = e.key?.startsWith('nuzlocke.') && gameStoreCache[e.key.slice('nuzlocke.'.length)]
    const actual = store && localStorage.getItem(e.key)
    if (actual) store.set(actual)
  })

export const createGame =
  (name, game, initData = '{}') =>
  (payload) => {
    if (!browser) return

    const id = uuid()
    const games =
      payload === 'null' || payload === null || payload === 'undefined'
        ? []
        : payload.split(',').filter((i) => i.length)

    const gameData = format({
      id,
      created: +new Date(),
      name,
      game,
      settings: settingsDefault
    })

    localStorage.setItem(IDS.game(id), initData)
    activeGame.set(id)

    console.log(`Creating new game for ${name} ${game}`)
    return games.concat(gameData).join(',')
  }

export const updateGame = (game) => (payload) => {
  if (!browser) return

  const games =
    payload === 'null' || payload === null || payload === 'undefined'
      ? []
      : _parse(payload)

  games[game.id] = game

  return Object.values(games).map(format).join(',')
}

export const updatePokemon = ({ customId, customName, ...p } = {}) => {
  activeGame.subscribe((gameId) => {
    getGameStore(gameId).update(
      patch({
        [customId || p.location]: p
      })
    )
  })
}

export const killPokemon = ({ customId, customName, ...p }) => {
  activeGame.subscribe((gameId) => {
    getGameStore(gameId).update(
      patch({
        [customId || p.location]: { ...p, status: 5 }
      })
    )
  })
}

export const getGen = (_) =>
  new Promise((resolve) => {
    activeGame.subscribe((gameId) => {
      savedGames.subscribe(
        parse((games) => {
          resolve(games[gameId]?.game)
        })
      )
    })
  })

export const getGame = (id) =>
  createWritable(
    IDS.game(id),
    (val) => {
      if (!browser) return
      if (!val) return
      localStorage.setItem(IDS.game(id), val)
    },
    {}
  )

export const readTeam = (data) => {
  return (data.__team || []).filter((i) => i)
}

export const readTeams = (data) => {
  return data.__teams || []
}

export const readStarter = (data) => data.__starter || 'fire'

export const readBox = (data) => {
  const customIdMap = toObj(data.__custom, 'id')

  return Object.entries(data)
    .filter(([, i]) => i.pokemon)
    .filter(([, { status }]) => NuzlockeGroups.Available.includes(status))
    .map(([id, p]) => {
      // Read custom location data from data.__custom
      let custom
      if (customIdMap?.[id]) custom = customIdMap?.[id]

      return custom ? { ...p, customId: custom.id, customName: custom.name } : p
    })
}

export const getBox = (cb = () => {}) =>
  activeGame.subscribe((gameId) => {
    if (browser && !gameId) return (window.location = '/')

    getGameStore(gameId).subscribe(read((data) => cb(readBox(data))))
  })

export const patch = (payload) => (data) =>
  JSON.stringify({
    ...JSON.parse(data),
    ...payload
  })

export const addlocation = (payload) => (data) =>
  JSON.stringify({
    ...JSON.parse(data),
    __custom: (JSON.parse(data).__custom || []).concat(payload)
  })

export const removelocation = (id) => (data) =>
  JSON.stringify({
    ...JSON.parse(data),
    __custom: (JSON.parse(data).__custom || []).filter((i) => i.id !== id)
  })

export const hidelocation = (id) => (data) =>
  JSON.stringify({
    ...JSON.parse(data),
    [id]: {},
    __hidden: (JSON.parse(data).__hidden || []).concat(id)
  })

export const patchlocation = (payload) => (data) =>
  JSON.stringify({
    ...JSON.parse(data),
    __custom: JSON.parse(data).__custom.map((c) =>
      c.id === payload.id ? { ...c, ...payload } : c
    )
  })

/** Team handlers */
// FIXME: Teams a list of box indexes rather than pokemon indexs
export const getTeams = (cb = () => {}) =>
  activeGame.subscribe((gameId) => {
    getGameStore(gameId).subscribe(
      read((data) => {
        cb({
          team: data.__team || [],
          teams: data.__teams || []
        })
      })
    )
  })

const _read = (payload) => {
  if (!payload) return
  try {
    return typeof payload === 'string' ? JSON.parse(payload) : {}
  } catch (e) {
    console.error(e)
    return {}
  }
}

export const read = (cb) => (payload) => cb(_read(payload) || {})

const _parse = (gameData) =>
  (gameData || '')
    .split(',')
    .filter((i) => i.length)
    .map((i) => i.split('|'))
    .reduce((acc, [id, time, name, game, settings, attempts = 1]) => {
      const [created, updated] = time.split('>')
      return {
        ...acc,
        [id]: {
          id,
          created,
          ...(updated ? { updated } : {}),
          name: decodeURIComponent(name),
          game,
          settings,
          attempts
        }
      }
    }, {})

export const parse =
  (cb = () => {}) =>
  (gameData) =>
    cb(_parse(gameData))

export const format = (saveData) =>
  [
    saveData.id,
    saveData.updated
      ? saveData.created + '>' + saveData.updated
      : saveData.created,
    encodeURIComponent(saveData.name),
    saveData.game,
    saveData.settings,
    +saveData.attempts || 1
  ].join('|')

export const summarise =
  (cb = (_) => {}) =>
  ({ __starter, __custom, __team = [], __teams, ...data }) => {
    const pkmn = Object.values(data)
    cb({
      available: pkmn.filter(
        (i) => i?.pokemon && NuzlockeGroups.Available.includes(i?.status)
      ),
      deceased: pkmn.filter(
        (i) => i?.pokemon && NuzlockeGroups.Dead.includes(i?.status)
      ),
      team: __team.map((id) => data?.[id]?.pokemon).filter((i) => i)
    })
  }


if (typeof window !== 'undefined')
  window.nz = {
    size: function () {
      var _lsTotal = 0,
        _xLen,
        _x
      for (_x in localStorage) {
        if (!localStorage.hasOwnProperty(_x)) {
          continue
        }
        _xLen = (localStorage[_x].length + _x.length) * 2
        _lsTotal += _xLen
        console.log(
          _x.substr(0, 50) + ' = ' + (_xLen / 1024).toFixed(2) + ' KB'
        )
      }
      console.log('Total = ' + (_lsTotal / 1024).toFixed(2) + ' KB')
    },
    saves: function () {
      return [
        window.localStorage.getItem(IDS.saves),
        _parse(window.localStorage.getItem(IDS.saves))
      ]
    },
    getGame: function (id) {
      const data = JSON.parse(
        window.localStorage[`nuzlocke.${window.localStorage['nuzlocke']}`]
      )
      return id ? data[id] : data
    },
    getCustom: function () {
      const data = nz.getGame()
      const custom = data.__custom || []
      return [custom, custom.map((it) => data[it.id])]
    },
    getCaught: function () {
      const data = nz.getGame()
      return Object.values(data).filter((i) => i.status === 1)
    },
    getDead: function () {
      const data = nz.getGame()
      return Object.values(data).filter((i) => i.status === 5)
    },
    resetProgress: function () {
      const id = `nuzlocke.${window.localStorage['nuzlocke']}`
      if (!id) return 'Not sure'

      const { __teams, ...data } = JSON.parse(window.localStorage[id])
      window.localStorage.setItem(id, JSON.stringify({ ...data, __teams: [] }))
    }
  }
