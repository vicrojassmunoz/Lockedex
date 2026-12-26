// La «personalidad» (PID) de un Pokémon de 3.ª y 4.ª gen decide su naturaleza (PID % 25), su sexo (el byte bajo
// frente a la proporción de la especie) y si es variocolor (ID ^ ID secreto ^ las dos mitades < 8). Para cambiar la
// naturaleza o volverlo variocolor hay que buscar otra que deje lo demás como estaba. La paridad también se conserva:
// en la 4.ª gen el juego vuelve a mirarla al evolucionar para elegir habilidad.
import { sexoDe } from './huevosGen4.js'

const aleatorio32 = () => crypto.getRandomValues(new Uint32Array(1))[0]

export const valorVariocolor = (pv, id32) => (id32 & 0xffff) ^ (id32 >>> 16) ^ (pv >>> 16) ^ (pv & 0xffff)

/**
 * pedido: { pv, id32, naturaleza (0–24; sin ella, la de antes), variocolor (true para volverlo), proporcion (de sexo),
 * umbral (variocolor si el valor es menor: 8, o más en una ROM con «Más variocolores») }
 */
export const nuevaPersonalidad = ({ pv, id32, naturaleza = pv % 25, variocolor = false, proporcion, umbral = 8 }) => {
  const era = valorVariocolor(pv, id32) < umbral
  const quiere = variocolor || era
  const sexo = sexoDe(proporcion, pv)
  for (let intento = 0; intento < 200000; intento++) {
    let nueva = aleatorio32()
    if (quiere) {
      const bajo = nueva & 0xffff
      const alto = ((id32 & 0xffff) ^ (id32 >>> 16) ^ bajo ^ (aleatorio32() & 7)) & 0xffff
      nueva = ((alto << 16) | bajo) >>> 0
    }
    if (nueva % 25 !== naturaleza || (nueva & 1) !== (pv & 1) || sexoDe(proporcion, nueva) !== sexo) continue
    if (!quiere && valorVariocolor(nueva, id32) < umbral) continue
    return nueva >>> 0
  }
  throw new Error('No se ha encontrado una personalidad que valga')
}
