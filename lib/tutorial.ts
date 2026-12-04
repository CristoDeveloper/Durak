import { allCards, type Action, type Card, type Game, type Pair, type Stage } from './game.ts'
import type { Locale } from './i18n'

type Copy = [string, string]
const lessons: Record<Locale, Copy[]> = {
  en: [
    ['Ranks and suits','Ranks run from six through ace. A higher card of the same suit beats a lower one. Cover the six of clubs.'],
    ['Trump suit','A trump beats any card of another suit. Hearts are trump here. Cover the ace of spades with your six of hearts.'],
    ['Start an attack','You can lead any card. Open with the nine of diamonds and see how the bot defends.'],
    ['Defend','Cover the eight of spades with a higher spade. Save your trump for a different suit.'],
    ['Throw in','The board shows a seven and an eight. You can add a card of either rank. Throw in the eight of hearts.'],
    ['Pick up','You can take the table when you can’t or don’t want to defend. Take the cards to end your defence.'],
    ['End the bout','Every attack is covered. Pass to discard the table and let the defender attack next.'],
    ['Transfer an attack','Before covering a card, play another card of the same rank to send the attack to the next player. Transfer with the nine of clubs.'],
    ['Avoid becoming Durak','The deck is empty. Cover the last attack with your last card. The bot keeps a card and becomes Durak.'],
  ],
  it: [
    ['Valori e semi','I valori vanno dal sei all’asso. Una carta più alta dello stesso seme ne batte una più bassa. Copri il sei di fiori.'],
    ['Briscola','Una briscola batte ogni altro seme. Qui la briscola è cuori. Copri l’asso di picche con il sei di cuori.'],
    ['Apri l’attacco','Puoi iniziare con qualsiasi carta. Gioca il nove di quadri e osserva la difesa del bot.'],
    ['Difenditi','Copri l’otto di picche con una picca più alta. Conserva la briscola per un altro seme.'],
    ['Aggiungi una carta','Sul tavolo ci sono un sette e un otto. Puoi aggiungere una carta di uno dei due valori. Gioca l’otto di cuori.'],
    ['Raccogli','Quando non puoi o non vuoi difenderti, raccogli le carte sul tavolo. Raccoglile per terminare la difesa.'],
    ['Termina la mano','Tutti gli attacchi sono coperti. Passa per scartare il tavolo e lasciare al difensore il prossimo attacco.'],
    ['Trasferisci un attacco','Prima di coprire una carta, puoi aggiungere lo stesso valore per spostare l’attacco al prossimo giocatore. Gioca il nove di fiori.'],
    ['Evita di diventare Durak','Il mazzo è vuoto. Copri l’ultimo attacco con la tua ultima carta. Il bot rimane con una carta e diventa Durak.'],
  ],
  ru: [
    ['Достоинства и масти','Карты идут от шестёрки до туза. Старшая карта той же масти бьёт младшую. Побейте шестёрку треф.'],
    ['Козырь','Козырь бьёт любую карту другой масти. Здесь козыри — червы. Побейте туза пик шестёркой червей.'],
    ['Начните атаку','Первым ходом можно сыграть любую карту. Сыграйте девятку бубен.'],
    ['Защититесь','Побейте восьмёрку пик старшей картой пик. Сохраните козырь.'],
    ['Подкиньте карту','На столе семёрка и восьмёрка. Подкиньте восьмёрку червей.'],
    ['Возьмите карты','Если не можете или не хотите отбиваться, возьмите карты со стола.'],
    ['Завершите кон','Все карты побиты. Пасуйте, чтобы отправить их в отбой и передать ход.'],
    ['Переведите атаку','До первой защиты можно перевести атаку равной картой. Сыграйте девятку треф.'],
    ['Не останьтесь дураком','Колода пуста. Отбейте атаку последней картой. Бот останется с картой и проиграет.'],
  ],
  uk: [
    ['Ранги й масті','Карти йдуть від шістки до туза. Старша карта тієї самої масті б’є молодшу. Побийте шістку треф.'],
    ['Козир','Козир б’є будь-яку карту іншої масті. Козирі тут черви. Побийте туза пік шісткою черв.'],
    ['Почніть атаку','Першим ходом можна зіграти будь-яку карту. Зіграйте дев’ятку бубон.'],
    ['Захистіться','Побийте вісімку пік старшою пікою. Збережіть козир.'],
    ['Підкиньте карту','На столі сімка й вісімка. Підкиньте вісімку черв.'],
    ['Заберіть карти','Якщо не можете або не хочете відбиватися, заберіть карти зі столу.'],
    ['Закінчіть раунд','Усі карти побиті. Пасуйте, щоб скинути їх і передати хід.'],
    ['Переведіть атаку','До першого захисту можна перевести атаку картою того самого рангу. Зіграйте дев’ятку треф.'],
    ['Не залишайтеся дурнем','Колода порожня. Відбийте атаку останньою картою. Бот залишиться з картою і програє.'],
  ],
  es: [
    ['Valores y palos', 'Los valores van del seis al as. Una carta más alta del mismo palo vence a una más baja. Cubre el seis de tréboles.'],
    ['Palo de triunfo', 'Un triunfo vence a cualquier carta de otro palo. Los corazones son triunfo en esta ronda. Cubre el as de picas con tu seis de corazones.'],
    ['Inicia un ataque', 'Puedes abrir con cualquier carta. Juega el nueve de diamantes y observa cómo se defiende el bot.'],
    ['Defiéndete', 'Cubre el ocho de picas con una pica más alta. Guarda el triunfo para otro palo.'],
    ['Añade una carta', 'Hay un siete y un ocho en la mesa. Puedes añadir una carta de cualquiera de esos valores. Juega el ocho de corazones.'],
    ['Recoge las cartas', 'Si no puedes o no quieres defenderte, recoge las cartas de la mesa. Así termina tu defensa.'],
    ['Termina la ronda', 'Todos los ataques están cubiertos. Pasa para descartar las cartas de la mesa y ceder el siguiente ataque al defensor.'],
    ['Transfiere un ataque', 'Antes de cubrir una carta, puedes jugar otra del mismo valor y pasarle el ataque al siguiente jugador. Usa el nueve de tréboles.'],
    ['Evita convertirte en el Durak', 'El mazo se ha agotado. Cubre el último ataque con tu última carta. Al bot le queda una carta y se convierte en el Durak.'],
  ],
}
export const copy = (locale: Locale) => lessons[locale]
export const goals: Action[] = [
  { type:'defend', card:'c8', target:0 }, { type:'defend', card:'h6', target:0 },
  { type:'attack', cards:['d9'] }, { type:'defend', card:'s10', target:0 },
  { type:'attack', cards:['h8'] }, { type:'take' }, { type:'pass' },
  { type:'transfer', cards:['c9'] }, { type:'defend', card:'c14', target:0 },
]

export function lessonGame(index: number): Game {
  let hands: Card[][] = [['c8','h9','d7'], ['d10','s11','d12']]
  let pairs: Pair[] = [{ attack:'c6' }]
  let stage: Stage = 'defend'
  let attacker = 1
  if (index === 1) { hands[0] = ['h6','c8','d7']; pairs = [{ attack:'s14' }] }
  if (index === 2) { hands = [['d9','h9','c7'],['d10','s11','d12']]; pairs = []; stage = 'lead'; attacker = 0 }
  if (index === 3) { hands[0] = ['s10','h9','d7']; pairs = [{ attack:'s8' }] }
  if (index === 4 || index === 6) {
    hands[0] = ['h8','h9','d7']; pairs = [{ attack:'c7', defense:'c8' }]; stage = 'throw'; attacker = 0
  }
  if (index === 5) { pairs = [{ attack:'h14' }] }
  if (index === 7) { hands[0] = ['c9','h8','d7']; pairs = [{ attack:'s9' }] }
  if (index === 8) { hands = [['c14'], ['s6']]; pairs = [{ attack:'c13' }] }
  const face: Card = 'h10'
  const known = [...hands.flat(), ...pairs.flatMap(p => p.defense ? [p.attack,p.defense] : [p.attack])]
  const deck: Card[] = index === 8 ? [] : ['s7','d8','c11',face]
  return {
    mode:index === 7 ? 'transfer' : 'classic', hands, pairs, stage, deck,
    discard:allCards.filter(card => !known.includes(card) && !deck.includes(card)), face, trump:'h',
    attacker, original:attacker, defender:1-attacker, turn:0, dealer:1, limit:index === 8 ? 1 : 3,
    round:1, passed:[], swapOwner:null, faceOwner:null, result:null,
  }
}
