# Susu & Savings Management

Status: proposal. The mock-up waits for the owner's approval. No product code exists yet. The plan with the rules (SUS-01 and following) comes after the approval, in `docs/susu-plan.md`.

## What it is

Software for susu collectors, savings clubs and small groups that lend from their own fund. Corex sells the software. It never holds, moves or lends money.

It is not for credit unions, microfinance companies or anybody who takes deposits from the public. Whether a susu business needs a license is an open question for the Central Bank of Liberia. Nothing in the product or on the website promises anything about the law.

## Words

The words are the ones of the Business Hub guide `apps/web/content/hub/guides/start-a-susu-business.mdx`: susu, round, turn, week, collection, payout, organizer's fee, reserve, box.

## Who uses it

- Owner: sees everything, decides the rules and the features, approves.
- Manager: groups, loans, late payments, approvals.
- Cashier: receives cash from the collectors and pays out.
- Collector: the round, on a phone, also without internet.
- Member: an own page by a secret link, or a paper card.

## Three ways to save

- A susu group: everybody pays the same amount, each member receives the payout once.
- A savings account: everybody saves their own amount and can ask for it back.
- A group fund with small loans: a feature, can be left off.

## Proposed money rules

- The organizer earns a fixed amount from each payout. It is fixed before the round and cannot change during it. No percentages.
- For a savings account the fee is one contribution a month, the first of the month. A month without a payment costs nothing.
- Every member reads the fee before joining and agrees to it.
- A payment fills the oldest week that is still open.
- A member who leaves before the turn gets back what they paid. Somebody takes over the place, or the place stays empty and the money is returned on the next turn. After a death the money goes to the person the member named, and two people sign.
- A member who already had the payout finishes paying.
- A group can have a reserve: one payment from everybody at the start, returned in equal parts at the end. Without it the payout is smaller and the rest comes later, or the organizer pays. The group decides this before the first payment. Nothing is covered silently.
- The system never takes money from a member's savings by itself.
- A withdrawal is asked for by one person, approved by another and paid out by the Cashier. Nobody approves what they asked for. The amount is set aside from the moment it is asked for.
- Without internet a collector can only write down that a member wants money back. The office pays.
- A loan comes only from the group fund. It has one fixed fee, known before, which does not grow when a payment is late.
- A mistake is corrected with a second line. Nothing is deleted.
- Liberian dollars and US dollars are never added together.

## Against theft and mistakes

- Every receipt has a number of the phone it came from and a check code.
- The member gets a message for each payment, and also when "does not pay today" was written down.
- Collector and Cashier both count the cash. The Cashier counts before seeing the total. A difference is owed by the collector until the Manager decides, and payments are never changed to make it fit.
- The office calls five members a day, chosen by chance.
- A lost phone is blocked. The missing receipt numbers show whom to ask.
- A check compares every payment with every balance and every cash box, to the cent, every night and at any time by hand.
