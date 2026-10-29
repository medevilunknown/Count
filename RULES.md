# COUNT rulebook

COUNT plays by the rules of **CABO** (from *How to Play CABO*), dressed in woodland art, with COUNT's match lengths on top. This file is the authoritative rule set: the engine (`packages/engine`), the table host, the bots and the client all follow it, and the numbered rules have tests in `packages/engine/test`. Choices the CABO text left open are marked *(decision)* and logged in `DECISIONS.md`.

## 1. Cards

1.1 One deck has **54 cards**: the standard 52 (four woodland suits: Leaf = clubs, Acorn = spades, Berry = hearts, Toadstool = diamonds) plus **2 Jokers**. Tables of **6–8 players use two decks** (108 cards).

1.2 Values: Ace **1**, 2–10 face value, **Jack, Queen and King 10**, **Joker 0**. Suits never matter.

1.3 Powers work only when the card was **drawn from the deck and played straight onto the discard pile**:

| Rank | Power |
|---|---|
| 6, 7 | **Peek**: you may look at one of your own cards |
| 8, 9 | **Blind swap**: you must swap any two cards on the table without looking at them |
| everything else | No power |

A 6–9 that leaves your hand because you replaced it, or because someone jumped it, has no power.

## 2. Setup

2.1 2–8 players. Each round, every player is dealt **4 face-down cards in a 2×2 grid** (their hand). Grids are numbered by column: slot 0 top-left, 1 bottom-left, 2 top-right, 3 bottom-right; extra cards extend the grid to the right (slot 4 top, 5 bottom, and so on).

2.2 One card is turned face-up to start the discard pile (the "active deck"). The rest form the face-down draw deck.

2.3 The dealer rotates one seat each round; the player after the dealer takes the first turn.

2.4 **Opening peek.** All players look at their **bottom row** (2 cards) at the same time, once. Nobody may look again unless a power allows it.

2.5 After the opening peek, the first card of the discard pile can be jumped (§5). If someone jumps it, the player after the jumper begins. *(CABO: "the next player begins the game")*

## 3. A turn

3.1 At the start of your turn you either **call COUNT** (§6) or **draw the top card of the deck**. You see it; nobody else does. You can never take the discard pile.

3.2 With the drawn card you either:
- **Replace**: put it face-down in place of one of your cards (same position); the replaced card goes face-up on the discard pile. No power triggers.
- **Play** it face-up on the discard pile. If it's a 6–9, its power triggers (§4).

3.3 After the played card (and its power), the **jump window** opens (§5). When it closes, the next player's turn starts.

3.4 Taking an action out of turn, or one the current moment doesn't allow, is refused and changes nothing.

## 4. Powers

4.1 **Peek (6, 7):** choose one of your own cards; only you see it. Optional: you may skip.

4.2 **Blind swap (8, 9):** choose **any two cards on the table** (yours, an opponent's, or two from different opponents) and swap their places. Nobody sees either card; everyone sees which positions moved. It is **not optional**, unless no two cards can legally be swapped.

4.3 The COUNT caller's hand can't take part in a swap (§6.3).

## 5. Jumping

5.1 Whenever a card lands face-up on the discard pile (played, replaced, or the first card of a round), any player — including the one who just played — may **jump**: play one card from their hand with the **same rank** onto the pile. The card leaves their hand; the slot stays empty.

5.2 Only **one** card can be jumped per played card. The first valid jump wins; anyone else trying is too late, keeps their card, and has no penalty.

5.3 **Foul:** jumping with a card of a different rank. Everyone sees the card, it goes back to its position face-down, and the jumper takes a **penalty card** from the deck **without looking at it**, added to the right of their grid. A foul does not close the window.

5.4 **Online jump window** *(decision)*: jumps are taken during a **3-second window** after each played card. A player can also tap **Pass**; the window closes early when every player has passed. The COUNT caller can't jump.

5.5 **Emptying your hand** by jumping wins the round immediately (§7.3).

5.6 Grids never grow past 12 positions *(decision)*: after that a penalty card fills an empty position, or is skipped if there is none.

## 6. Calling COUNT

6.1 At the start of your turn, instead of drawing, you may call **COUNT** ("Cabo!"). That is your whole turn.

6.2 Every other player then has **exactly one more turn**, in order. Then all hands are revealed.

6.3 Once you call, your hand is **locked**: nobody can swap with it, jump it, and you can't jump.

## 7. Scoring a round

7.1 Your hand total is the sum of your cards (empty positions are 0). The **lowest total wins the round**.

7.2 **Ties:** players tied for lowest share the win, **except the COUNT caller, who loses any tie** with another player.

7.3 A player who **empties their hand** by jumping wins outright (anyone else on 0 shares it, except a caller).

7.4 *(decision, COUNT match scoring)* Round winners score **0**. Everyone else scores their hand total. A caller who doesn't win scores their total **+5**.

## 8. Running out of cards

8.1 When the deck is empty and a card is needed, the discard pile except its top card is shuffled with the round's seeded random generator and becomes the new deck.

8.2 If a turn needs to draw and there is still no card, the round ends immediately and is scored with **no caller**. A penalty card that can't be drawn is skipped.

## 9. Match length *(decision)*

9.1 The host chooses before starting: **3 rounds**, **5 rounds**, or **Classic to 100**.

9.2 3 or 5 rounds: lowest cumulative score after the last round wins; ties share.

9.3 Classic: the match ends after the round in which anyone's cumulative score goes **over 100**; lowest wins; ties share.

## 10. Variations (lobby switches, off by default)

10.1 **8/9 Peek:** an 8 or 9 played from the deck lets you **either** blind swap **or** look at one card in another player's hand.

10.2 **Super Jump:** you may jump using **another player's** card that you know matches. It goes on the pile and you give them one of your cards (face-down) in its place. A wrong guess is a foul (§5.3) against you, and their card goes back.

10.3 **2×3 grid:** deal 6 cards each (2 rows × 3); the opening peek shows the **bottom 3**.

## 11. Online timing

11.1 Turn clock: 30 seconds. On timeout the table acts for you: it draws if needed and plays the drawn card **without** its power, or skips a pending power.

11.2 Opening peek: 15 seconds. Jump window: 3 seconds.

11.3 A disconnected player keeps their seat for 60 seconds; then a bot takes it for the rest of the match.

## 12. Hidden information

12.1 The table never sends the deck, its order, the random seed, or any face-down card value to a player.

12.2 A player receives a value only when the rules show it to them: their opening peek, the card they drew, their Peek / 8-9 Peek results, fouled cards (everyone), the discard pile, and the final reveal. Penalty cards and blind-swapped cards are never shown.
