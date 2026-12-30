# Corex POS: the plan

A point of sale for shops, supermarkets and restaurants in Liberia. The first client is a shop with sizes and colors, so a shop comes first. The screens are the mock-ups on the private canvas.

Status: waiting for the owner's approval.

## On one page

**What it does.** It sells, takes the money, prints the receipt, and knows at every moment what should be on the shelf and what should be in the till.

**A sale arrives once.** Every sale gets its own number on the tablet before it is sent. The database holds one line for that number. Sending it again gives back the same receipt and changes nothing.

**Stock and money move together.** A sale, its pieces and its payments are written in one step, or not at all. Stock and cash are the sum of what came and went. Nobody can type over them.

**Two currencies.** Each product has a price in US dollars and one in Liberian dollars. Each sale keeps the rate of its moment. The two are never added without that rate.

**The till is counted blind.** The cashier counts first and only then sees what should be there. A difference needs a reason, and the Owner sees it.

**People.** Owner, Manager, Cashier, Storekeeper. A restaurant also has Waiter and Kitchen. The database decides what each one may do, not the screen.

**Two releases.** Release 1 is the shop from start to end, for the demonstration. Release 2 is everything else.

## A look of its own

- One strong indigo on a cool, pale ground, and a sun yellow used only for things that wait.
- The edge of the bill is a woven strip, like country cloth. It marks where the money is: the bill, the receipt, what was sold today.
- Bricolage Grotesque for prices and headings, Figtree for the rest. Both are free fonts, served by the app itself.
- A narrow menu at the side on tablets and computers, a bar at the bottom on phones. No other Corex product has this frame.
- The product pictures are drawn for Corex. A shop puts its own photos in their place.
- The sample shop is Sunbird Store. Corex appears only as "by Corex" on the sign-in page.

Only `apps/pos` holds this look. No shared style and no other product changes.

## Who can do what

**Owner**

- Everything: prices, costs, users, limits, the kind of business, all reports, who did what

**Manager**

- Sells, changes prices, sets the rate of the day, receives deliveries, sees costs and profit
- Approves returns, counts and corrections, but never their own
- Sets how much a customer may owe

**Cashier**

- Sells, opens and closes the own till, asks for a return, takes a payment from a customer
- Small discounts up to the limit. Never sees costs, profit or another cashier's till

**Storekeeper**

- Counts stock and the pieces of a delivery. Sees no money at all, not even in a hidden answer from the server

**Waiter and Kitchen** (release 2)

- The waiter takes orders and payments. The kitchen sees dishes and notes, no prices

## The rules

### Selling

- **POS-01. A sale arrives once.** The tablet makes the number of the sale. The same number with the same content returns the first receipt. The same number with other content is refused and shown to the Manager. _Test: the same sale sent twice, one after the other and at the same moment, leaves one sale, one stock movement and one payment._
- **POS-02. One receipt number, one sale.** Each till has its own series, such as 1-0564. The database cannot hold the same till and number twice. If a tablet was reset and a number is already used, the sale is saved under the next free number and the Manager sees both. _Test: two tills at the same moment, and one till from two devices._
- **POS-03. The database works out the total.** It takes the prices, not the total the tablet sends. A sale made without internet may use a price that was valid at that moment. Any other price is saved as paid and shown to the Manager. _Test: a changed price, a changed total and an old price._
- **POS-04. Discounts have a limit for each role.** Above the limit the sale is refused and a Manager has to make it. _Test: at the limit, one cent above it, and the same in Liberian dollars._
- **POS-05. Lines taken off are written down.** Before payment a cashier may take a line off. The product, the pieces, the time and the person are kept, also when the whole sale is dropped. The Manager sees them next to the count of that till. _Test: a line taken off and a dropped sale both appear in the list._
- **POS-06. Nothing is erased.** A sale that was paid is never changed or deleted. A mistake is put right with a return. _Test: every role is refused a change or a delete, also directly in the database._

### Paying

- **POS-07. One currency for each sale.** All lines use the price list of that currency. The total can be paid in either or both, at the rate of that sale. Every payment keeps its own amount, currency and rate. _Test: 40 US dollars and 4,000 Liberian dollars for 56 US dollars at 190 give 960 Liberian dollars change._
- **POS-08. Only cash can be more than the total.** Change is never more than the cash received. It leaves the till in the currency in which it is given. _Test: mobile money above the total is refused, and change larger than the cash is refused._
- **POS-09. Mobile money and cards are only written down.** The reference is needed, and the same one cannot be used twice. The screen says that the system moves no money. _Test: no reference, and a used one, are refused._
- **POS-10. The rate belongs to the sale.** A new rate never changes an old sale or an old report. A rate from yesterday is shown as old when a till opens. _Test: a new rate, then the report of the day before is the same._
- **POS-11. Totals never mix currencies.** Reports show each currency apart, and one amount in US dollars worked out sale by sale. _Test: two sales at two rates give the exact sum of both._
- **POS-12. Credit has a name and a limit.** Only a customer with a limit can buy on credit, and only up to it. _Test: no customer, no limit, and one cent above the limit are refused. Two tills at the same moment cannot pass the limit together._

### The till

- **POS-13. No sale without an open till.** One person has one open till, and one till has one device. _Test: a second till, and a sale on a closed till, are refused._
- **POS-14. Count first.** What should be there is sent only after the count is saved, and the count cannot be changed after that. _Test: the cashier asks the server for the expected cash before counting and gets nothing._
- **POS-15. A difference needs a reason.** _Test: closing with a difference and no reason is refused._
- **POS-16. A till closes only when all its sales have arrived.** If a Manager closes it for a lost tablet, later sales are added, marked as late, and the difference is worked out again. _Test: a late sale after closing._
- **POS-17. Cash that goes in or out has a reason.** Change brought from the bank, cash taken to the safe. _Test: no reason is refused, and the expected cash follows._

### Stock

- **POS-18. Stock is the sum of its movements.** _Test: after 200 mixed sales, returns, deliveries and counts, the number on the shelf equals the sum for every size and color._
- **POS-19. The last piece, sold twice.** Two tills without internet both sell the last piece. Both sales are saved, stock goes to -1, and the Manager sees it as something to count. It is never hidden and never refused. _Test: both sales arrive in either order._
- **POS-20. With internet, selling at zero asks first.** The piece is in the hand, so the number is wrong, not the customer. The cashier confirms, the sale goes on, and the product joins the list to count. _Test: without the confirmation the sale is refused._
- **POS-21. Average cost.** A delivery changes the average cost, with transport and customs spread over the goods by value. The cost at the moment of a sale stays with that sale. _Test: the example of the mock-up to the cent, a delivery into negative stock, and the spread always adds up to the bill._
- **POS-22. A delivery counts what came.** Missing pieces stay on order. The same delivery cannot be put in stock twice. _Test: received twice at the same moment._
- **POS-23. Counting needs a second person.** The one who counts cannot approve. The difference is shown in pieces and in money. _Test: approving the own count is refused, and pieces sold during the count are not lost._
- **POS-24. Returns.** A return points to a sale, cannot be more than was sold, and pays back what was paid, not today's price. A second person says yes and says whether the piece can be sold again. _Test: more pieces than sold, the own request, and a damaged piece that must not come back in stock._
- **POS-25. A barcode belongs to one size and color.** Reading the same code twice within a moment counts once. Codes made by the shop start with 2 and carry a check digit. _Test: a double code, and a double reading._

### Restaurant and supermarket (release 2)

- **POS-26. One open order for each table.** Moving and joining keep every dish. _Test: two waiters open the same table at the same moment._
- **POS-27. A dish the kitchen has started** is taken off only by a Manager, with a reason. _Test: the waiter is refused._
- **POS-28. A split bill adds up.** Equal parts give the last cent to the first guest. The table is free only when all is paid. _Test: 42.50 in three parts, and one guest paid twice._
- **POS-29. Cartons and weight.** A carton is a number of pieces of the same product. Weight is kept in whole grams. _Test: a carton sold lowers the pieces, and 1,250 grams cost the exact amount._
- **POS-30. Expiry dates.** Goods past their date are shown and asked about, not silently sold. _Test: the day before, the day and the day after._

### Everywhere

- **POS-31. Each kind of business sees only its own words.** "Table" never appears in a shop. The database refuses what is switched off. _Test: every function of a part that is off._
- **POS-32. Costs and profit are for the Owner and Manager.** _Test: cashier and storekeeper read every table and every function, and no answer holds a cost._

## How the database makes this sure

- **Once:** the number made on the tablet is the primary key of the sale. A second insert is impossible.
- **Together:** one function writes the sale, its lines, its stock movements and its payments in one transaction. At the end it checks that the lines minus the discount equal the total, and that the payments minus the change equal the total. If not, nothing is saved.
- **No second way:** no role may write to these tables. All writing goes through the functions, and the tables refuse changes and deletes even from the server.
- **Receipt numbers:** till and number together are unique.
- **Currencies:** every amount stands next to its currency, and every sale holds its rate. A check refuses a payment whose value does not follow from the amount and the rate of its own sale.
- **The same moment:** products are locked in one fixed order, then the customer, then the till. Two sales wait for each other for a moment and never block each other for good.

## Without internet

**Works:** looking for products, scanning, selling, paying in every way, the receipt, holding a sale, taking lines off. Sales wait on the tablet and are sent in order by themselves. The sign shows how many wait.

**Works with a limit:** credit, up to what the tablet last knew. If two tills pass the limit together, both sales are kept and the Manager sees it.

**Needs internet:** opening and closing a till, returns, deliveries, counts, changing products and prices, reports, the first sign-in of the day.

**What stays on the tablet:** products, prices, pictures and stock numbers, the names and limits of customers with credit, and the sales that wait. No costs, no reports. It is removed at sign-out, except sales that were not sent. The same person sends those by signing in again.

## The data, and who may read it

Nobody changes a table directly. "Office" means Owner and Manager.

- `categories`, `products`, `variants` (one for each size and color), `prices` with their history, `barcodes`, `photos`: all staff read. Office changes
- `costs`: office only, in a table of its own, so that it cannot slip into another answer
- `stock_moves`, `stock_levels` (kept by the database, checked against the movements in the tests): all staff read the number, office and storekeeper read the movements
- `counts`, `count_lines`: the storekeeper writes the own count, office approves
- `suppliers`, `deliveries`, `delivery_lines`: storekeeper sees pieces, office sees money
- `rates`: all staff read, office adds
- `tills`, `till_devices`, `shifts`, `shift_counts`, `cash_moves`: the cashier the own, office all. The expected cash only after the count
- `sales`, `sale_lines`, `payments`: the cashier the own of today and one sale by its receipt number, office all
- `taken_off`: written by the cashier's sales, read by office
- `returns`, `return_lines`: the cashier asks, office decides
- `customers`, `customer_moves`: cashier reads name, phone and what may still be bought. Office reads the account
- `expenses`: office only
- `attention`: everything that arrived and does not fit. Office only
- `tables`, `orders`, `order_lines`, `extras` (release 2): waiter and office. The kitchen reads dishes and notes through a function without prices

Users, settings, features and the activity log are the shared parts. Every table above is in the activity log.

## The blocks

Each block: database rules first, then the screens, on computer, tablet and phone. Then tests, a check for faults, a push.

### Release 1: the shop, for the demonstration

- [ ] **P1. Foundation:** the app with its own look and frame, sign-in, four roles, settings, the kind of business
- [ ] **P2. Products and stock:** sizes and colors, two prices, photos, barcodes, stock put in with its cost, movements, search with 5,000 products
- [ ] **P3. Selling and paying:** pictures, search, USB scanner, holding a sale, discounts, all ways to pay, change, receipt on paper and by WhatsApp, today's sales, a return approved by a second person. POS-01 to POS-11, POS-24
- [ ] **P4. Till and dashboard:** opening, cash in and out, counting blind, closing with a reason, the Owner's dashboard on computer and phone. POS-13 to POS-17
- [ ] **P5. The demo:** Sunbird Store with 60 products and three months of sales, one-click roles, tours, nightly reset
- [ ] **P6. Check like a thief**, `docs/audits/pos.md`, full checks, handover

**What waits for release 2 because of the date:** selling without internet, customers on credit, deliveries with transport and customs, counting stock on the phone, printing labels, the camera as scanner, expenses, lists from Excel, and the reports. The rules of the database are made for them from the first day, so nothing has to be rebuilt. Their buttons do not appear in release 1.

### Release 2: everything else

- [ ] **P7. Without internet:** POS-02, POS-16, POS-19 on real browsers without a connection
- [ ] **P8. Stock, complete:** suppliers, deliveries, counts, labels, the camera, Excel. POS-21 to POS-23, POS-25
- [ ] **P9. Credit, expenses and reports:** POS-12, paying a supplier, reports as PDF and Excel, who did what
- [ ] **P10. Supermarket:** cartons, weight, expiry dates, low stock, several tills. POS-29, POS-30
- [ ] **P11. Restaurant:** tables, orders, kitchen, extras, moving, joining, splitting, finished today. POS-26 to POS-28
- [ ] **P12. Website and Corex Admin:** product page, quote form, client records, handbook. Stops at the prices until the owner has approved them
- [ ] **P13. Audit** of everything, full checks, handover
- [ ] **Last. The owner's part:** the demo's address and settings, a real tablet, receipt printer and scanner

## Not in this version

Pharmacy, wholesale, several warehouses, customers who order by themselves, and charging mobile money or cards. No link to the tax authority. Corex gives no tax advice.

## Risks

- **The date.** Release 1 also has to be checked, merged and put online by another session before the demonstration. If time gets short, the tours and the Owner's dashboard on the phone go first. Tests and security stay.
- **Receipt printers.** The browser prints on any printer the tablet knows, at 80 or 58 mm. Not every cheap Bluetooth printer works with every tablet. The client's own model has to be tried before a promise.
- **Starting from paper.** The first count of the stock is the largest piece of work for the client. They can start with the products they sell most.
- **The tablet's clock.** A wrong date could put a sale in the wrong day. The server's time decides when there is internet. Without it, a sale with an impossible time is kept and shown to the Manager.

## Open decisions, with my suggestion

Approving the plan approves these suggestions. Each can be changed later.

1. **Tax on the price?** One rate, set by the Owner, and it starts at zero. It is **inside** the price: the customer pays what the label says, and the receipt shows the tax that is in it.
2. **May a cashier take a line off?** Yes, until payment, because customers change their mind. Every line taken off is written down, and the Manager sees them next to that till's count. After payment only a return.
3. **Who may sell on credit?** Every cashier, but only to a customer to whom the Manager has given a limit. Above the limit nobody.
4. **Does a restaurant pay before or after eating?** After, at a table. Before, for take away and delivery. The restaurant can change both.
5. **What is rounded in Liberian dollars?** A total that comes from US dollars, and the change, go to the nearest 5. The few dollars of rounding are written on the sale, so the till still adds up. US dollars are never rounded.
6. **Selling at zero with internet?** The cashier is asked and may go on (POS-20). The Owner can switch this to "refuse".
7. **In which currency does a customer owe?** US dollars. A sale or payment in Liberian dollars is turned into US dollars at the rate of that day.
8. **First limits:** discounts up to 5% for cashiers and 20% for Managers.
9. **How long a sign-in lasts:** 12 hours, with username and password, as in Hotel. No short PIN, because a PIN is easy to watch at a counter.
10. **The camera as scanner:** the package `barcode-detector` (MIT, free, with `zxing-wasm`, also MIT). Phones that can read barcodes themselves use that, the others use the package. It runs inside the app, and no picture leaves the device. It needs one extra line in the security header of `apps/pos` only (`wasm-unsafe-eval`, which allows this kind of program and no other scripts).

Nothing here costs money. The demo needs one more free Vercel project, which the owner creates.

## For developers

- **App:** `apps/pos`, bound to `@corex/product` like the others. Product name `pos`, `packages/db/pos/migrations` from `0001`, demo schema `demo_pos`, port 3023.
- **Look:** `apps/pos/app/globals.css` sets the color names of `packages/ui` again. The contrast test is copied for them. `components/frame.tsx` replaces `AppShell` and keeps its duties: skip link, online sign with the count, user menu, sign-out that clears the device, demo bar, `print:hidden`.
- **Roles:** `admin` (shown as Owner), `manager`, `cashier`, `storekeeper`, `waiter`, `kitchen`.
- **Functions:** `security definer`, empty `search_path`, role and feature checked inside. `sell(sale jsonb)` is the only way to a sale, with and without internet.
- **Money:** `bigint`, cents for both currencies, rate in hundredths of L$ for one US$. Rounding half up, in one function.
- **Same sale, other content:** a hash of the content is stored with the sale and compared.
- **Search:** trigram index on name, code and size. The tablet holds the list in Dexie and searches there. Lists are paged.
- **Offline:** the shared outbox, as described in `docs/offline.md`. `cacheOnNavigation={false}` from the start.
- **Shared files that get additions:** the same places where Hotel is wired in. None changes how another product works. The full list goes into the handover.
