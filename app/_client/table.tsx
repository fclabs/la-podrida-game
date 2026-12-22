import type { ReactNode } from 'react';
import type { ScoreBoard } from '@/src/domain/types';
import { Banner } from './banner';
import { BiddingBoard } from './bidding-board';
import { CardBack } from './card-back';
import { cardsInDeck } from './cards';
import { CardView } from './card-view';
import { COPY } from './copy';
import type { DisplayModel } from './display';
import { Seat } from './seat';
import { seatSlots } from './seat-layout';
import styles from './table.module.css';
import { TrickPile } from './trick-pile';

interface TableProps {
  model: DisplayModel;
  /** The seat to act, from the adopted view; `null` while events play (FR-937). */
  toAct: number | null;
  deck: string | undefined;
  /** Replaces the plain hand list (the page passes the interactive `Hand`, FR-913/FR-915). */
  hand?: ReactNode;
  /** The bid bar, rendered in the hand region below the hand (FR-1307); absent when not bidding. */
  bidBar?: ReactNode;
  /** A transient notice, drawn as an overlay on the felt (FR-1334). */
  notice?: ReactNode;
  /** The adopted view's scoreboard, for the hand banner's points and totals. */
  scoreboard?: ScoreBoard | null;
}

/**
 * The table (FR-925): a felt with seats, trump, the trick drop spots and the overlays (hand line, banner,
 * notice; all out of flow, FR-1334), then the hand region (bid bar and
 * hand) as its sibling after the felt (FR-1307). The last trick is a dialog, not part of the table.
 */
export function Table({ model, toAct, deck, hand, bidBar, notice, scoreboard }: TableProps) {
  const slots = seatSlots(model.seats.length, model.you ?? 0);
  // The display model has no event kind, only `highlightSeat` while an event plays. A `bid-made`
  // is the one event that highlights a seat with an empty trick and no finished trick in the hand.
  const bidEventPlaying =
    model.highlightSeat !== null && model.currentTrick.length === 0 && model.lastTrick === null;

  // Play phase: every bid is in, so each seat's `won / bid` can be judged (met or not).
  const playing = model.dealt && !model.over && model.seats.every((s) => s.bid !== null);

  // The trump slot exists for a trump card or, on a dealt no-trump hand, its label (FR-1504).
  const hasTrumpSlot = model.trumpCard !== null || (model.dealt && !model.over);

  const deckLeft = cardsInDeck(
    deck,
    model.seats.length,
    model.handPlan[model.handIndex] ?? 0,
    model.trumpCard !== null && !model.trumpCardInDealerHand,
  );

  // Bidding phase: a compact board (names and bids small, trump and trick total large) so the
  // board, the hand and the bid bar fit one phone screen without scrolling.
  const bidding =
    model.dealt &&
    !model.over &&
    !playing &&
    model.banner === null &&
    model.currentTrick.length === 0 &&
    model.lastTrick === null;

  return (
    <section className={styles.table}>
      {bidding ? (
        <div className={styles.biddingWrap} data-part="bidding-board">
          <BiddingBoard
            model={model}
            toAct={toAct}
            deck={deck}
            deckLeft={deckLeft}
            bidEventPlaying={bidEventPlaying}
          />
          {notice}
        </div>
      ) : (
        <div className={styles.felt} data-part="felt">
          {model.dealt && (
            <h2 className={styles.handLine} data-part="hand-line">
              {COPY.handLine(
                model.handIndex,
                model.handPlan.length,
                model.seats.reduce((sum, s) => sum + (s.bid ?? 0), 0),
                model.handPlan[model.handIndex] ?? 0,
              )}
            </h2>
          )}
          <ul className={styles.seats} role="list">
            {model.seats.map((s) => (
              <Seat
                key={s.seat}
                seat={s.seat}
                name={s.name}
                slot={slots[s.seat] ?? 'top'}
                cardCount={s.cardCount}
                bid={s.bid}
                tricksWon={s.tricksWon}
                playing={playing}
                isDealer={model.dealt && model.dealer === s.seat}
                isTurn={toAct === s.seat}
                highlighted={model.highlightSeat === s.seat}
                popping={bidEventPlaying && model.highlightSeat === s.seat}
              />
            ))}
          </ul>

          <div
            className={styles.center}
            data-part="center"
            data-has-trump={hasTrumpSlot ? 'true' : undefined}
          >
            {hasTrumpSlot && (
              <div className={styles.trump} data-part="trump">
                <div className={styles.trumpCol}>
                  {model.trumpCard !== null ? (
                    <>
                      <span>{COPY.trumpLabel}</span>
                      <CardView card={model.trumpCard} deck={deck} />
                      {model.trumpCardInDealerHand && <span>{COPY.trumpInDealerHand}</span>}
                    </>
                  ) : (
                    <span>{COPY.noTrump}</span>
                  )}
                </div>
                <div className={styles.trumpCol} data-part="deck-pile">
                  <span>{COPY.deckCount(deckLeft)}</span>
                  <CardBack empty={deckLeft === 0} />
                </div>
              </div>
            )}

            <div className={styles.pile} data-part="trick-pile">
              <TrickPile
                plays={model.currentTrick}
                seats={model.seats}
                you={model.you}
                deck={deck}
                enteringSeat={model.highlightSeat}
                leader={model.leader}
              />
            </div>
          </div>

          {model.banner !== null && (
            <Banner
              banner={model.banner}
              seats={model.seats}
              scoreboard={scoreboard}
              you={model.you}
            />
          )}
          {notice}
        </div>
      )}

      <div className={styles.handRegion} data-part="hand-region">
        <div className={styles.hand}>
          <h3 className={styles.handTitle}>{COPY.yourHandLabel}</h3>
          {hand ?? (
            <ul className={styles.cards}>
              {model.yourHand.map((c, i) => (
                <li key={`${c.rank}${c.suit}-${i}`}>
                  <CardView card={c} deck={deck} />
                </li>
              ))}
            </ul>
          )}
        </div>
        {/* Below the cards, in a slot kept even when empty, so the hand does not move between bidding and playing. */}
        <div className={styles.bidSlot} data-part="bid-slot">
          {bidBar}
        </div>
      </div>
    </section>
  );
}
