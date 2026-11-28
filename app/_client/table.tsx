import type { PlayerView } from '@/src/domain/types';
import type { ReactNode } from 'react';
import { Banner } from './banner';
import { CardView } from './card-view';
import { COPY } from './copy';
import type { DisplayModel } from './display';
import { Seat } from './seat';
import { seatSlots } from './seat-layout';
import styles from './table.module.css';

type Play = PlayerView['currentTrick'][number];

interface TableProps {
  model: DisplayModel;
  /** The seat to act, from the adopted view; `null` while events play (FR-937). */
  toAct: number | null;
  deck: string | undefined;
  /** Replaces the plain hand list (the page passes the interactive `Hand`, FR-913/FR-915). */
  hand?: ReactNode;
}

/** The table (FR-925): a felt with seats, trump and the current trick, then the hand outside it. */
export function Table({ model, toAct, deck, hand }: TableProps) {
  const nameOf = (seat: number): string =>
    model.seats.find((s) => s.seat === seat)?.name ?? COPY.seatFallback(seat);

  const slots = seatSlots(model.seats.length, model.you ?? 0);

  const plays = (list: Play[]) => (
    <ul className={styles.plays}>
      {list.map((p, i) => (
        <li key={`${p.seat}-${i}`} className={styles.play}>
          <span className={styles.playSeat}>{nameOf(p.seat)}</span>
          <CardView card={p.card} deck={deck} />
        </li>
      ))}
    </ul>
  );

  return (
    <section className={styles.table}>
      {model.dealt && (
        <h2 className={styles.handLine}>
          {COPY.handLine(
            model.handIndex,
            model.handPlan.length,
            model.handPlan[model.handIndex] ?? 0,
          )}
        </h2>
      )}

      {model.banner !== null && <Banner banner={model.banner} seats={model.seats} />}

      <div className={styles.felt} data-part="felt">
        <ul className={styles.seats} role="list">
          {model.seats.map((s) => (
            <Seat
              key={s.seat}
              seat={s.seat}
              name={s.name}
              isYou={model.you === s.seat}
              slot={slots[s.seat] ?? 'top'}
              cardCount={s.cardCount}
              bid={s.bid}
              tricksWon={s.tricksWon}
              isDealer={model.dealt && model.dealer === s.seat}
              isTurn={toAct === s.seat}
              highlighted={model.highlightSeat === s.seat}
            />
          ))}
        </ul>

        <div className={styles.center} data-part="center">
          {model.trumpCard !== null && (
            <div className={styles.trump} data-part="trump">
              <span>{COPY.trumpLabel}</span>
              <CardView card={model.trumpCard} deck={deck} />
              {model.trumpCardInDealerHand && <span>{COPY.trumpInDealerHand}</span>}
            </div>
          )}

          <div className={styles.pile} data-part="trick-pile">
            <h3>{COPY.currentTrickLabel}</h3>
            {plays(model.currentTrick)}
          </div>
        </div>
      </div>

      {model.lastTrick !== null && (
        <div className={styles.trick}>
          <h3>{COPY.lastTrickLabel}</h3>
          <p>{COPY.lastTrickWinner(nameOf(model.lastTrick.winner))}</p>
          {plays(model.lastTrick.plays)}
        </div>
      )}

      <div className={styles.hand}>
        <h3>{COPY.yourHandLabel}</h3>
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
    </section>
  );
}
