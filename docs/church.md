# Corex Church

Church management for one church, or for a church with branches. Members, check-in at the door, giving, pledges, expenses, soul-winning, events, messages, the Bible and certificates.

**Last updated:** 23 December 2026

## Where we stand

- [x] Look at the church demo the owner built earlier
- [x] The owner's decisions
- [x] Mock-ups: 20 screens on a private design canvas
- [x] The owner approved the mock-ups and the price (23 December 2026)
- [x] Detailed plan, block by block: [church-plan.md](church-plan.md)
- [x] Build, block by block, each one tested
- [x] Security audit and fixes: [report](audits/church.md)
- [ ] The owner puts the demo online

## What the owner decided (23 December 2026)

1. **A real product**, with a public demo to try, like Corex Loyalty.
2. **The demo shows one church**, called Corex Community Church.
3. **Branches are built in from the start**, because churches with branches will be clients soon. The branch choices appear only when a church has more than one.
4. **Each member gets a page of their own:** QR code, giving, pledges and events.
5. **Simple expenses:** record, approve, report.
6. **The Bible page is included:** King James Version, by book and chapter, with search.
7. **Two people confirm every offering count.** After a day is closed, only a dated correction with a reason is possible.
8. **Real pledges:** promised, paid and left.
9. **An Usher role** that only checks people in, with QR codes.
10. **Certificates** for baptism, child dedication and marriage, and a yearly giving statement for each member.
11. **Left out from the earlier demo:** the church switcher, the platform operator, support access and SMS credits. Corex Admin already looks after clients.

## Prices

- **Yearly, hosted:** $950 the first year with setup included, then $450 a year.
- **Monthly, hosted:** $70 a month, plus $200 setup.
- **One-time, they host:** $2,200.
- **Maintenance, optional:** $400 a year or $40 a month.
- **Extras:** each extra branch $20 a month or $200 a year; SMS connection $100 once. The church pays the SMS provider directly.

Why these: Church does more than Loyalty ($600 the first year) and is simpler than Finance ($1,200) or High School ($1,800).

## What Claude chose, for review

- **The pastor sees totals, not who gave what.** A church can change this in its settings. The treasurer and the member see the member's own giving.
- **The secretary sees no giving at all**, except the totals of an offering they counted.
- **The second person counts without seeing the first count.** Corex compares the two.
- **Giving on a member's phone is opened by the treasurer**, because the secretary sends the links.
- **Department heads see their own members only.**
- **Whoever asks for money cannot approve it.**
- **"I sent mobile money":** a member can report a payment from their phone. The treasurer checks it before it counts, the same way as in the School demo.
- **Liberian and US dollars are never added together.**
- **Check-in works without internet.** Names are saved on the usher's phone and sent when the connection is back.
- **A branch sees only itself.** The head pastor and head treasurer see every branch. A member who moves keeps their history.
- **Messages through WhatsApp first**, with SMS as an option, the same way as in Corex Loyalty.

## Found in the earlier demo, to fix while building

- The treasurer alone counts, records and closes the day.
- A mistake found after closing cannot be corrected.
- Reports, Events, Bible and Settings are empty pages.
- Everything is saved in the visitor's browser only; there is no database.
