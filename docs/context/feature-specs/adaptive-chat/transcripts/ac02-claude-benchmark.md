# AC.02: Claude's own answers against the app's answers

Written on 2026-12-22 by Claude, the coding assistant, with no Gemini call. The app's answers are from [the model comparison](ac02-model-comparison.md) (Gemini 3.5 Flash-Lite, the current model).

This is not a blind test: Claude had read the app's and Helium's answers before writing, and it judges its own work here. Use it to see what is missing, not as a score.

## What the app's answers miss

| Question | In Claude's answer, missing from the app's |
|---|---|
| Online payment | What the shop keeps ($48.25 of $50) and who takes the rest; capture as a separate step; cancelling, refunding and disputing; the unique key that makes a retry safe (the app says only to check first) |
| Microservices | The middle option (a modular monolith); a way for the reader to check their own situation (the app gives only a team size); what to do instead for each problem; how to move safely, one part at a time |
| Opening a website | What waits for what, and so where the time goes; what blocks the first paint; when the page becomes usable |

Four habits explain most of the gap:

1. **It names a step but not its reason.** "The gateway strips the sensitive wrapping" says something happens. It does not say what problem that solves.
2. **It stops at the happy ending.** Undoing, repeating and disputing are left out.
3. **It lists options without a test.** The reader cannot tell which case is theirs.
4. **It spends words on praise and scale** ("complex chain", "invisible journey", "fantastic") instead of facts.

The app's answers are already good at structure: opening, order, one example, a diagram and a failure section.

## 1. Explain in detail how an online payment works, from the moment I tap Pay until the shop gets the money.

Tapping Pay gets a **promise** of money in about two seconds; the money itself moves days later. Most confusing things about card payments, such as pending charges and slow refunds, come from that gap.

*Diagram: You → Payment provider → Shop's bank → Card network → Your bank, then the answer comes back the same way*

#### Your card number skips the shop

You buy $50 shoes. The card form usually belongs to a payment provider such as Stripe or Adyen, even when it looks like part of the shop. Your number goes straight to the provider, which gives the shop a **token**, a stand-in that is useless to anyone else. The shop does this because storing real card numbers brings strict security rules and makes it a target.

#### Your bank decides

The provider passes the request to the shop's bank, which passes it to Visa or Mastercard. The network reads the first digits of the card to find your bank, the only party that knows your balance.

Your bank checks that the card is active, that $50 is available and that the purchase looks like you. If it is unsure, it asks you to confirm in your banking app. If it agrees, it **holds** $50 and returns an approval code. The shop shows "Order confirmed", but no money has moved.

#### The shop claims the money

An approval is only a reservation. The shop must **capture** it, often when the shoes ship. This is why a charge can stay pending, and why cancelling before capture is easy: the hold is released and nothing needs to be sent back.

#### The banks settle up

Captured payments are sent in batches, usually daily. The network adds up what each bank owes the others and they pay the totals, which is far cheaper than millions of $50 transfers.

Fees come out on the way. At a typical US online price of 2.9% + $0.30, the fee is $1.75 and the shop keeps **$48.25**. The largest part of the fee usually goes to your bank, a small part to the network, and the rest to the provider. The provider then pays the shop's bank account, often one to three business days after capture.

#### What can go wrong

- **Declined:** your bank says no. Nothing is captured, though a hold can linger for a few days if a later step failed.
- **Connection lost after approval:** the shop does not know the result. It repeats the request with the same unique key, so the provider returns the first result instead of charging twice.
- **Refund:** this is a new payment in the other direction, so it takes days. The shop often does not get its original fee back.
- **Chargeback:** you tell your bank the charge was wrong. The bank takes the $50 back from the shop, which must prove the sale and usually pays an extra fee. This can happen months later, so the shop's money is never quite final on payout day.

## 2. Should I move my online shop from one big application to microservices? Explain everything I need to know to decide.

**No, keep one application, and tidy it into clear modules first.** I am assuming one team of fewer than about ten developers. Change your mind if several teams keep blocking each other's releases, or if one part needs very different computing power from the rest.

#### What you would be buying

Microservices let teams release separately. That is their main benefit, and it is worth little when there is only one team. They do not make slow code fast or messy code clean: a messy application that is split up becomes a messy system with a network in the middle.

#### What it costs

Take one $50 order. Today, taking stock, charging the card and saving the order can share one database transaction for the shop's own records: if one step fails, they are all undone. Split into services, stock and orders live in different databases. If the stock step fails after the charge, nothing undoes it for you. You must write that refund logic yourself, and test it.

You also take on a release pipeline, monitoring and alerts for every service, and someone has to be on call for them. With a small team, those hours come straight out of features.

#### Match the problem to the cheapest fix

| What hurts today | Try this first | Split when |
|---|---|---|
| Pages are slow | Database indexes, caching, a bigger server | One part still needs far more power than the rest |
| Changes break unrelated things | Modules with clear borders, better tests | Rarely a reason to split |
| Releases wait for other people | Smaller, more frequent releases | Several teams still block each other |
| Checkout goes down with everything else | Move slow work, such as email, to a background queue | Checkout needs its own uptime target |

#### The middle option

A **modular monolith** is one application with firm internal borders: catalog, orders and payments each own their tables, and other modules must go through their public functions. You keep one release and one transaction. The borders are also where you would cut later, so the work is not wasted if you do split.

#### If you do split

1. Pick one part with few ties to the rest, such as email or image processing. Never start with checkout.
2. Run the new service beside the old code and send it a small share of the work.
3. Compare results, then move the rest and delete the old code.
4. Stop and look. If that one service was not worth its upkeep, the next will not be either.

#### What can go wrong

The common failure is a **distributed monolith**: services that must still be released together and all fail together. You pay both sets of costs. The warning sign is a small change that touches three services. Going back is possible but slow, because the data has to be merged again.

**To decide this week:** list your last ten delayed releases and the reason for each. If most were waiting for another team, splitting may help. If not, it won't.

## 3. Walk me through what happens when I open a website.

Your browser finds the server, agrees on encryption with it, asks for the page and then builds it from many separate files. Much of the time goes on **waiting for replies**, because each early step needs an answer before the next can start.

*Diagram: Browser → DNS resolver → Browser → Nearby copy (CDN) → Shop's own server → Browser draws the page*

#### Finding the server

You open `shop.example/shoes`. Networks deliver to numeric addresses, so the browser needs one for `shop.example`. It checks its own memory first, then asks a **DNS resolver**, often run by your internet provider. If the resolver does not know, it asks the servers in charge of `.example`, then the ones in charge of the shop's own name. The answer is stored for a set time, so the next visit skips this.

#### Opening a safe connection

The browser and server first exchange short messages to confirm both can hear each other. Then the server shows a **certificate** to prove it really is `shop.example`, and the two agree on a secret key. Without the certificate, encryption would only guarantee a private talk with a possible impostor.

These steps take about two round trips. If the server is 100 ms away and back, that is about 200 ms before the page has even been requested. This is why shops keep copies of their files in many cities.

#### Asking for the page

The browser sends `GET /shoes`, along with your language and any cookies, which is how the shop knows it is you. A nearby copy answers at once if it has the page. If not, the shop's own server looks up the shoes in its database and builds the page.

#### Building what you see

The first reply is HTML: text and structure, with links to everything else. The browser reads it as it arrives and requests the styles, scripts and pictures at the same time.

- **Styles hold up the drawing,** because showing the page without them would make it jump.
- **Ordinary scripts hold up the reading,** because they may change what comes next. Sites mark them `defer` to avoid that.
- **Pictures hold up nothing,** so they appear last.

The browser then works out where every box goes and paints it.

#### Visible is not yet usable

Buttons such as "Add to cart" often work only once their script has loaded and run. A page that looks ready but ignores your taps is in this gap, which is longer on slow phones.

#### What can go wrong

| What you see | Which step failed |
|---|---|
| "Server not found" | Finding the address: a typo, or DNS is down |
| "Your connection is not private" | The certificate expired or belongs to another name |
| 404 | The server answered, but has no such page |
| 500 or 502 | The shop's server or something behind it broke |
| Blank page, then everything at once | A slow style or script held up the drawing |

The second visit is faster because the address, and most styles, scripts and pictures, are already on your device.
