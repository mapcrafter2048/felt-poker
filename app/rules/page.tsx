import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, BookOpen } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Texas Hold’em rules',
  description: 'A table reference for dealing, betting, hand rankings, side pots, and Felt’s house rules.',
};

const ranks = [
  ['Royal flush', 'A♠ K♠ Q♠ J♠ 10♠', 'An ace-high straight flush.'],
  ['Straight flush', '9♣ 8♣ 7♣ 6♣ 5♣', 'Five consecutive cards of one suit. The highest top card wins.'],
  ['Four of a kind', 'Q♠ Q♥ Q♦ Q♣ A♠', 'Compare the four matching cards first, then the kicker.'],
  ['Full house', 'J♠ J♥ J♦ 5♣ 5♦', 'Compare the three matching cards first, then the pair.'],
  ['Flush', 'A♦ J♦ 8♦ 6♦ 3♦', 'Five cards of one suit. Compare cards from highest to lowest.'],
  ['Straight', '9♠ 8♥ 7♣ 6♦ 5♠', 'Five consecutive ranks. A–2–3–4–5 is a five-high straight.'],
  ['Three of a kind', '7♠ 7♥ 7♣ K♦ 9♠', 'Compare the three matching cards, then the two kickers in order.'],
  ['Two pair', 'J♠ J♥ 4♣ 4♦ A♠', 'Compare the higher pair, then the lower pair, then the kicker.'],
  ['One pair', '10♠ 10♥ A♣ J♦ 7♠', 'Compare the pair, then the three kickers in order.'],
  ['High card', 'A♠ Q♥ 9♣ 6♦ 3♠', 'Compare all five cards from highest to lowest.'],
];

const sections = [
  ['deal', 'Dealing & positions'],
  ['betting', 'Betting & all-ins'],
  ['hands', 'Hand rankings'],
  ['payout', 'Showdown & pots'],
  ['room-rules', 'Felt house rules'],
  ['sources', 'Published rules'],
];

export default function RulesPage() {
  return <main className="shell rules-page">
    <Link className="back-link" href="/"><ArrowLeft size={16} /> Home</Link>
    <div className="rules-heading">
      <p className="eyebrow"><BookOpen size={15} /> TABLE REFERENCE</p>
      <h1>Texas Hold’em rules</h1>
      <p className="muted">How to deal the physical cards, play each betting round, and settle the pot at a Felt table.</p>
    </div>
    <div className="rules-layout">
      <nav aria-label="Rules sections" className="rules-nav"><ul>{sections.map(([id, label]) => <li key={id}><a href={`#${id}`}>{label}</a></li>)}</ul></nav>
      <article className="rules-content">
        <section id="deal">
          <h2>Dealing &amp; positions</h2>
          <p>Use one shuffled 52-card deck. With three or more players, the small blind is immediately clockwise from the dealer button and the big blind is next. The blinds are posted before the deal. Deal one face-down card at a time clockwise, starting with the first player left of the button, until each player has two.</p>
          <ol className="street-list">
            <li><strong>Preflop</strong><span>The first player left of the big blind acts first. The big blind can check or raise when action returns without a raise.</span></li>
            <li><strong>Flop</strong><span>Burn one card face down and turn over three community cards. Betting starts with the first eligible player clockwise from the button.</span></li>
            <li><strong>Turn</strong><span>Burn one card and reveal a fourth community card. Use the same action order as on the flop.</span></li>
            <li><strong>River</strong><span>Burn one card and reveal the fifth community card. Complete the final betting round.</span></li>
          </ol>
          <p><strong>Heads-up.</strong> The button posts the small blind, receives the last card, acts first before the flop, and acts last on later streets. Adjust the button as necessary when play becomes heads-up so a player avoids posting consecutive big blinds.</p>
        </section>

        <section id="betting">
          <h2>Betting &amp; all-ins</h2>
          <dl className="rule-definitions">
            <div><dt>Check</dt><dd>Pass the action when you owe zero chips.</dd></div>
            <div><dt>Fold</dt><dd>Give up the hand. Chips you already committed remain in play.</dd></div>
            <div><dt>Call</dt><dd>Match the amount owed, up to the chips left in your stack.</dd></div>
            <div><dt>Bet or raise</dt><dd>Open for at least one big blind, or increase the current wager by at least the last full bet or raise. A raise amount is your total for that street.</dd></div>
            <div><dt>All-in</dt><dd>Commit your remaining stack. You stay eligible for the part of each pot your wager covers.</dd></div>
          </dl>
          <p><strong>Minimum raise.</strong> If someone bets 20 and the next player raises to 60, the raise was 40. The next full raise must reach at least 100. A player facing a short all-in can call it. After a short opening all-in of 10 on the flop with a 20 big blind, a full raise starts at 30.</p>
          <p><strong>Reopening action.</strong> If you have already acted, one or more short all-ins reopen your right to raise only once the total increase you face reaches a full raise. The minimum increment remains the last full bet or raise. For example, after you bet 100, all-ins to 150 and 200 together reopen betting to you. Your minimum raise is to 300.</p>
          <p><strong>Short big blind.</strong> In multiway action, the nominal big blind still sets the preflop bring-in and minimum raise. When only one player can still act, that player can owe a call up to the largest actual live wager. Once everyone who can act has matched the wager, checked, or folded, end the round. With no possible further betting, finish dealing the board.</p>
        </section>

        <section id="hands">
          <h2>Hand rankings</h2>
          <p>Make the best five-card hand using any combination of your two hole cards and the five board cards. You may use both, one, or zero hole cards. A kicker is a side card used to break a tie. Suits have equal rank. Identical best five-card hands tie, including when the board plays for both players.</p>
          <div className="rank-table"><table>
            <caption className="sr-only">Hold’em hands, strongest to weakest</caption>
            <thead><tr><th scope="col">Hand</th><th scope="col">Example</th><th scope="col">How to compare</th></tr></thead>
            <tbody>{ranks.map(([name, example, description]) => <tr key={name}>
              <th scope="row">{name}</th><td className="card-example">{example}</td><td>{description}</td>
            </tr>)}</tbody>
          </table></div>
        </section>

        <section id="payout">
          <h2>Showdown &amp; pots</h2>
          <p>When every other player folds, the last live hand wins without showing its cards. At a contested showdown, table both hole cards to claim a pot. In tournament play, when an all-in has ended all betting, turn all live hands face up. At a showdown without an all-in, the last aggressor on the river shows first. If the river checked through, start with the first live hand clockwise from the button.</p>
          <p><strong>Side pots.</strong> If three players contribute 100, 250, and 250, the main pot is 300 and all three can win it. The two larger stacks contest a 300 side pot. Folded contributions stay in their pot, and folded players lose eligibility. Return any unmatched part of a bet to the player who made it.</p>
          <p><strong>Ties and odd chips.</strong> Split each pot independently. If two winners split 101 chips, award 51 to the first tied winner clockwise from the dealer button and 50 to the other.</p>
        </section>

        <section id="room-rules">
          <h2>Felt house rules</h2>
          <ul>
            <li>Play one board with whole-number chips, a small blind, and a big blind. Submit betting actions on your own device. The host confirms each physical deal and selects the winners from the eligible seats.</li>
            <li>Fixed-blind tables use a moving button and allow the host to approve late seats, sit-outs, and chip top-ups between completed hands. Returning players re-enter the rotation with their current stack.</li>
            <li>Tournaments use the dead button, so the button or small blind can occupy an empty seat after an elimination. A blind-level change takes effect at the next new hand. A redeal uses the original level.</li>
            <li>The host can record a fold on an unavailable player’s turn. For a misdeal, the host can redeal before substantial preflop action. Substantial action means two in-turn actions with at least one chip commitment, or three in-turn actions. Posting blinds does not count.</li>
            <li>If a duplicate or other invalid card fouls the deck, the host can return wagers before settlement. Resolve disagreements about the physical cards at the table before confirming a payout. Felt records chips and payouts in chips.</li>
          </ul>
        </section>

        <section id="sources">
          <h2>Published rules</h2>
          <ul className="source-links">
            <li><a href="https://www.pokertda.com/view-poker-tda-rules/" target="_blank" rel="noreferrer">Official Poker TDA tournament rules · 2026 v1.1 <ArrowUpRight size={15} /></a></li>
            <li><a href="https://www.pokertda.com/poker-tda-rules/" target="_blank" rel="noreferrer">Poker TDA procedures and illustration addendum <ArrowUpRight size={15} /></a></li>
            <li><a href="https://www.pagat.com/docs/RobsPkrRules11.pdf#page=39" target="_blank" rel="noreferrer">Robert’s Rules of Poker · No-limit betting <ArrowUpRight size={15} /></a></li>
            <li><a href="https://www.pokerstars.com/poker/games/rules/hand-rankings/" target="_blank" rel="noreferrer">PokerStars · Hand rankings and tie-breaks <ArrowUpRight size={15} /></a></li>
          </ul>
        </section>
      </article>
    </div>
  </main>;
}
