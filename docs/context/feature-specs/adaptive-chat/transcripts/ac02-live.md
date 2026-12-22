# AC.02 live answers, 2026-12-22

Real `gemini-3.5-flash-lite` answers through the shared `Session` and `handleAnswer`. Round 1: first prompt version. Round 2: after the one prompt revision (all answers below it are the ones used for D1 to D3). Calls refused by the provider (503) are listed in the report.

## Round 2

### Explain in detail how an online payment works, from the moment I tap Pay until the shop gets the money.

First text 5.8 s, complete 8.2 s.

#### Initiating the Payment

When you tap your phone or click **Pay** at an online checkout, the browser or app packages your encrypted payment details. This moment feels instant, but a complex chain of secure communications starts immediately to protect your funds.

Let's follow a single concrete example: you are buying a $50 pair of running shoes from an online store called `ShopFast`. You tap `Pay` using your Visa credit card on your smartphone.

#### Gateway and Acquirer Transmission

The online store's server receives your encrypted card data and sends it immediately to a **payment gateway**, which acts as a secure bridge. The gateway validates the format and forwards the request to the merchant's acquiring bank.

The acquiring bank is the financial institution that maintains the merchant's business account. It receives your transaction details and formats them into an ISO 8583 message, preparing to route them into the rigid, highly secure global payment networks.

#### Card Network Routing

The acquiring bank sends the transaction to the card network, such as **Visa**, **Mastercard**, or **Amex**. The network acts as the central highway, identifying that your card belongs to a specific issuing bank and routing the authorization request there.

Card networks handle thousands of transactions per second with strict latency requirements, usually under 200 milliseconds for this routing phase. They also run fraud-scoring algorithms on the fly to flag suspicious patterns before the request reaches your bank.

#### Issuing Bank Authorization

Your issuing bank—the institution that gave you your debit or credit card—finally receives the request. It performs critical checks: does your account have at least $50 available, is the card active, and does the billing address match?

If your bank requires **two-factor authentication** (like an OTP sent via SMS or a push notification in your banking app), a temporary hold is placed while you approve the transaction. Once approved, the bank reserves the $50 and sends an encrypted approval code back along the exact same reverse path.

#### Settlement and Payout

Authorization only locks the funds; **settlement** actually moves the money. At the end of the business day, `ShopFast`'s acquiring bank submits a batch of all approved transactions to the card network for clearing.

The card network calculates the net totals between banks. Your issuing bank transfers the $50 (minus interchange fees) to the acquiring bank, which then deposits the remaining funds into `ShopFast`'s business bank account within one to three business days.

#### What Can Go Wrong

- Insufficient funds: Your issuing bank declines the request immediately, returning a standard error code to the gateway and displaying a polite decline message on your screen.
- Network timeout: If a server drops a packet mid-transmission, the gateway performs a reconciliation check to prevent double-charging you before timing out.
- Suspected fraud: The card network or your bank might flag the transaction as anomalous, locking your card temporarily until you verify the purchase.

### Should I move my online shop from one big application to microservices? Explain everything I need to know to decide.

First text 10.9 s, complete 12.4 s.

**Stay with your monolith** unless your team has grown past twenty engineers and your deployment pipeline takes hours to run. If you have high team friction and distinct scaling bottlenecks, microservices become worth the operational pain.

#### Understanding Your Monolith

A monolithic architecture packs your entire online shop into a single codebase and deployment unit. Orders, inventory, product catalogs, and user accounts all live together in one database and server process.

- Deploying updates requires pushing the entire application at once, increasing the risk of a total outage if one small feature breaks.
- Scaling means duplicating the entire app on multiple servers, which wastes computing resources when only the product catalog is busy.

#### The Microservices Promise

Microservices break that single application apart into small, independent services communicating over a network. Each service owns its own data store and business logic, deployed entirely on its own schedule.

- Teams can work on separate features like checkout or search without stepping on each other's toes or causing merge conflicts.
- Scaling is precise: you can spin up ten instances of the payment service during a sale without touching the blog service.

#### Walking Through a Shoe Shop Example

Imagine 'SoleMates', an online shoe shop experiencing rapid growth. During a flash sale, thousands of users browse the catalog while a smaller fraction actually buy items, straining the server.

- A user loads the product page; the Catalog Service handles thousands of image and price requests independently without touching orders.
- The user adds a pair to the cart; the Cart Service saves temporary state without locking the main database.
- The user checks out; the Order Service processes payment and triggers the Inventory Service to deduct one pair of shoes.

#### The Migration Strategy

Moving away from a monolith is rarely done in one giant rewrite. Successful teams use the Strangler Fig pattern to replace specific parts of the shop gradually.

- Wrap your monolith behind an API gateway that routes incoming traffic to the correct backend destination.
- Extract one low-risk domain, such as product reviews, into its own independent service and database.
- Reroute review traffic through the gateway to the new service while leaving the rest of the shop inside the monolith.

#### What Can Go Wrong

Distributed systems introduce network failures, data consistency challenges, and immense operational overhead that smaller teams struggle to manage effectively.

- Network latency piles up when a single checkout request forces the server to make synchronous calls across five different internal services.
- Debugging becomes a nightmare because a single failed order spans logs across multiple independent microservices, making root-cause analysis difficult.
- Data consistency breaks easily if the payment succeeds but the inventory update fails due to a temporary network drop.

#### Making Your Final Decision

Do not migrate for technical hype or cleaner code alone. Only migrate if organizational bottlenecks and precise scaling needs outweigh the steep operational complexity of managing distributed infrastructure.

### Walk me through what happens when I open a website.

First text 8.5 s, complete 10.8 s.

#### Stage 1: Typing the Address and Parsing the URL

When you type `https://example.com/shop` into your address bar and press Enter, your browser first checks if it already knows where to go. It scans its internal cache to see if you visited recently and if the address is still fresh.

Once it confirms this isn't cached, the browser parses the URL. It splits the string into three critical components: the protocol (`https`), the domain name (`example.com`), and the specific path (`/shop`). The protocol tells the browser it needs a secure, encrypted connection to fetch the store page.

- Protocol: Tells the browser how to communicate securely using TLS.
- Domain Name: The human-readable address pointing to the server.
- Path: The exact resource or folder requested on that server.

#### Stage 2: Resolving the Domain Name via DNS

Your computer speaks in numbers, specifically IP addresses like `93.184.216.34`, but you typed a human-friendly name. To bridge this gap, the operating system initiates a **DNS** (Domain Name System) lookup to find the server's numerical home.

The query travels in a specific hierarchy if not found locally. It asks your router, then your Internet Service Provider's recursive resolver, then root name servers, down to the Top-Level Domain (TLD) `.com` servers, and finally the authoritative name server for `example.com` which returns the exact IP address.

- Browser Cache: Checked first for any recent lookups.
- OS & Router Cache: Local operating system checks its own records.
- Recursive Resolver: Your ISP's server that does the heavy lifting if local caches miss.

#### Stage 3: Establishing the Connection (TCP and TLS)

Armed with the IP address, your browser opens a network socket to connect to the remote server. For a secure website, this requires a **TCP handshake** followed by a **TLS handshake** to encrypt all future data passing back and forth.

The TCP handshake uses a three-way message exchange (`SYN`, `SYN-ACK`, `ACK`) to establish a reliable connection. Immediately after, the TLS handshake negotiates encryption algorithms, exchanges keys, and verifies the server's digital certificate to ensure nobody is intercepting your shopping data.

#### Stage 4: Sending the HTTP Request and Receiving Data

With a secure tunnel now open, the browser sends an **HTTP GET** request to the server, asking specifically for `/shop`. It includes headers telling the server what languages it accepts, what browser is asking, and any cookies you might have stored.

The server at `example.com` receives this request, processes your session, queries its internal database for shop items, and builds an HTTP response. It sends back a status code like `200 OK` along with the raw HTML payload, CSS stylesheets, and JavaScript files.

#### Stage 5: Parsing and Rendering the Page

The browser receives the raw HTML stream and immediately begins parsing it into a tree structure called the **DOM** (Document Object Model). As it encounters links to CSS files or images, it fires off parallel requests to download those assets so styling and layout can begin.

Once the CSS is parsed into the CSSOM, the browser combines DOM and CSSOM into a render tree. It calculates the exact layout coordinates for every button and image, and finally paints the pixels onto your screen, letting you see and interact with `example.com/shop`.

#### What Can Go Wrong Along the Way

Many things can interrupt this complex journey. A **DNS failure** happens if the domain name doesn't exist or servers are unreachable, resulting in a 'Server Not Found' error.

During the TLS handshake, an expired or misconfigured SSL certificate will trigger a stark security warning, blocking access to protect you. Furthermore, if the server takes too long to query its database, a timeout error occurs before any HTML can reach your browser.

### Which should I learn first, Python or JavaScript?

First text 3.2 s, complete 3.9 s.

**Learn JavaScript first** if you want to build websites, see things move on a screen quickly, or make browser apps. **Learn Python first** if your goal is data science, machine learning, writing scripts to automate tasks, or backend server logic.

| Feature | JavaScript | Python |
|---|---|---|
| Main Domain | Web browsers, full-stack apps | Data science, AI, automation |
| Syntax style | C-style (brackets, semicolons) | Whitespace (indentation) |
| Immediate feedback | Open browser console | Run script in terminal |

_(cards: JavaScript, Python)_

### What is an API? One sentence.

First text 2.1 s, complete 2.1 s.

An API is a set of rules that lets different software applications talk to each other.

### Compare SQL and NoSQL in a table.

First text 9.3 s, complete 9.7 s.

**SQL** databases are structured and relational, while **NoSQL** databases are flexible and non-relational. Choose SQL for complex queries and strict schemas, and NoSQL for rapid growth and unstructured data.

| Feature | SQL (Relational) | NoSQL (Non-Relational) |
|---|---|---|
| Data Structure | Tables with rows and columns | Documents, key-value, or graphs |
| Schema | Strict and predefined | Dynamic and flexible |
| Scalability | Vertical (scale up hardware) | Horizontal (add more servers) |
| Best For | Complex queries and ACID transactions | High-velocity data and rapid iteration |

Many modern applications combine both approaches, using SQL for transactional data like user accounts and NoSQL for logs, activity feeds, or real-time analytics.

## Round 1

### Explain in detail how an online payment works, from the moment I tap Pay until the shop gets the money.

First text 11.0 s, complete 12.5 s.

#### 1. Initiating the Transaction

When you tap **Pay** on a merchant's checkout page, your browser or app captures your payment details and encrypts them using TLS. The merchant's frontend sends this payload to their payment gateway, such as `Stripe` or `Adyen`, along with the order amount and currency.

_(flow: Payment Routing Path)_

#### 2. Routing Through the Payment Gateway and Processor

The payment gateway acts as a secure bridge. It tokenizes or decrypts the card data and hands it to a payment processor—the backend financial institution that handles the communication. The processor routes the transaction request to the appropriate card network, such as **Visa** or **Mastercard**, based on your card number's BIN (Bank Identification Number).

#### 3. Bank Authorization and Fraud Checks

The card network forwards the request to your issuing bank. Your bank runs automated checks in milliseconds: it verifies your account balance, checks for suspicious activity using machine learning fraud models, and triggers 3D Secure (`3DS`) authentication if extra verification is required.

#### 4. The Response and Approval

If approved, your bank places a temporary hold on your funds and sends an approval code back up the chain: through the card network, processor, and gateway, finally reaching the merchant in about 1 to 3 seconds. The merchant's site displays a success screen and triggers your order confirmation.

#### 5. Settlement and Payout

Authorization is not the actual transfer of money; it is a promise. **Settlement** happens later, usually at the end of the business day. The acquiring bank and issuing bank exchange the funds in batches. The merchant's account is credited (minus gateway fees) within 1 to 3 business days (`T+2`). If something goes wrong—like a timeout or insufficient funds—the gateway catches the error code and the merchant displays a failure message.

### Should I move my online shop from one big application to microservices? Explain everything I need to know to decide.

First text 3.3 s, complete 5.0 s.

**No**, you should not move your online shop to microservices if it is currently a monolith that a small team can still manage. A distributed architecture trades code complexity for operational complexity, which will slow down feature delivery until you hit major scaling bottlenecks.

#### The Monolith Baseline

A monolithic architecture packs your entire e-commerce app—product catalog, cart, checkout, and user accounts—into a single deployment unit sharing one database. For most growing shops, this is the most productive setup because transactions are simple and debugging is straightforward.

- Single database keeps inventory and orders consistent with ACID transactions.
- Code reuse is trivial; any function can call any other directly.
- Deployments are all-or-nothing: one bug in the review system can take down the checkout.

#### When Microservices Make Sense

Microservices split the monolith into independent services owned by separate teams, communicating over the network. You should only consider this when specific organizational or technical limits of the monolith start hurting your business.

- Your team has grown so large that people constantly step on each other's toes in the same codebase.
- Specific parts of the app, like the product catalog during a flash sale, need 10x more CPU than the rest.
- You need to isolate failures so a crash in product recommendations never stops a customer from paying.

#### The Hidden Costs

Moving to microservices introduces severe distributed systems problems that do not exist in a monolith. You must solve network latency, eventual consistency, and complex debugging across service boundaries.

| Challenge | Monolith | Microservices |
|---|---|---|
| Deployment | One easy build | десятки independent pipelines |
| Data integrity | Single database transactions | Distributed sagas or eventual consistency |
| Debugging | Local stack traces | Distributed tracing like OpenTelemetry |

> **The Distributed Monolith Trap** A common mistake is splitting code into microservices while keeping them tied to a single shared database and requiring synchronized deployments. This gives you all the complexity of microservices with none of the autonomy.

### Walk me through what happens when I open a website.

First text 9.3 s, complete 10.2 s.

#### Step 1: URL breakdown and DNS lookup

When you type a URL into your browser bar and press Enter, your browser parses the protocol, domain, and path. If it does not already know where the domain lives, it queries a **DNS** server to translate the human-readable name into a numeric IP address.

#### Step 2: TCP handshake and TLS encryption

Armed with the IP address, your browser initiates a **TCP** handshake to establish a reliable network connection with the remote server. Next, it performs a TLS handshake to negotiate cryptographic keys, ensuring all data sent between you and the server remains encrypted and secure.

#### Step 3: HTTP request and backend processing

Your browser then sends an **HTTP** request asking for the webpage. The remote web server receives this request, routes it through application code, queries databases for any necessary user data or content, and assembles the raw HTML, CSS, and JavaScript response.

#### Step 4: Parsing and rendering

The server streams the response back to your device in packets. As chunks arrive, the browser parses the HTML to build the DOM tree, fetches external assets, executes scripts, and finally **paints** the pixels onto your screen so you can interact with the website.

_(flow: From URL to Screen)_

### Which should I learn first, Python or JavaScript?

First text 5.1 s, complete 5.1 s.

**Python** is the best first language for most beginners because its syntax reads like plain English. This holds if you want to learn core programming logic smoothly or explore data science; you should choose JavaScript instead if your heart is set on building interactive websites immediately.

### What is an API? One sentence.

First text 3.3 s, complete 3.3 s.

An **API** is a messenger that takes requests from one software system and delivers them to another, bringing the response back.

### Compare SQL and NoSQL in a table.

First text 5.1 s, complete 5.8 s.

Choosing between **SQL and NoSQL** depends entirely on whether your data has strict relationships or needs extreme flexibility at scale.

| Feature | SQL (Relational) | NoSQL (Non-Relational) |
|---|---|---|
| Data Structure | Tables with rows and columns (schema-based) | Documents, key-value, graphs, or wide-column (schema-less) |
| Scaling | Typically vertical (bigger server) | Typically horizontal (more servers) |
| Query Language | Structured Query Language (SQL) | API-driven, varies by database |
| Best Used For | Complex queries and transactional integrity (ACID) | Rapid development, high throughput, and unstructured data |

Use **SQL** when data consistency and complex joins are your top priorities, like in financial systems. Choose **NoSQL** when you need to handle massive volumes of rapidly changing data with high write speeds, such as in real-time chat apps or user activity feeds.
