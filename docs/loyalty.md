# Corex Loyalty

A stamp card for restaurants, and later for other businesses. Guests scan a QR code at the table, collect a stamp for each visit and come back for a reward.

**Last updated:** 23 December 2026

## Where we stand

- [x] Look at the restaurant loyalty system the owner built earlier
- [x] The owner's six decisions
- [x] Mock-ups: 15 screens on a private design canvas
- [x] The owner approved the mock-ups and the price (23 December 2026)
- [x] Detailed plan, block by block: [loyalty-plan.md](loyalty-plan.md)
- [x] Build, security audit and fixes ([report](audits/loyalty.md))
- [ ] The owner puts the demo online and tries it on a real phone: [owner-todo.md](owner-todo.md), part 4

## What the owner decided (23 December 2026)

1. **A real product**, with a public demo to try.
2. **Restaurants first**, built so that other kinds of business can use it.
3. **A stamp card:** the 5th visit is 50% off and the 10th is 90% off. Each business can change this.
4. **Messages through WhatsApp**, with the option to connect an SMS provider.
5. **The menu assistant** uses better built-in answers in the demo, and live AI for clients.
6. **Two ways to buy:** hosted by Corex, paid monthly or yearly; or a one-time fee with optional maintenance.
7. **Demo name:** Corex Restaurant and Bar.
8. **A real database**, so that scanning the QR codes and everything else works for real.

## Prices

- **Monthly, hosted:** $45 a month, plus $150 setup.
- **Yearly, hosted:** $600 the first year with setup included, then $450 a year.
- **One-time, they host:** $1,500.
- **Maintenance, optional:** $300 a year or $30 a month.
- **Extras:** each extra branch $20 a month; SMS connection $100 once. The client pays the SMS provider directly.

## What Claude chose, for review

- **A fourth Corex product:** same sign-in, security, nightly demo reset and Corex Admin as School, Clinic and Finance. The earlier system's guest screens, rules and presenter mode are reused; its database and sign-in are rebuilt.
- **A limit on each discount:** the owner of the business sets the most they give, so a large table cannot turn 90% off into a big loss.
- **Rules against cheating:** one stamp a day, a smallest bill, and the waiter's name on every stamp.
- **Google reviews:** every guest sees the button, whatever their rating. Google does not allow asking only happy guests.
- **Permission first:** guests say yes to messages when they join and can stop at any time.
- **Honest demo:** the assistant says "Demo answers from a sample menu".

## Found in the earlier system, to fix while building

- Typing someone else's phone number opens their rewards.
- Using the welcome code on the first day counts as a second visit.
- If two guests draw the same code, the second one cannot join.
- Anyone can choose the Owner role, which is fine in a demo only.
