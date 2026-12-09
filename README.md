# The Blush Theory

**A jewellery storefront with interactive 3D product views and an integrated order-management dashboard.**

[Visit the live storefront](https://the-blush-theory-static.vercel.app/) · [Explore the collection](https://the-blush-theory-static.vercel.app/#collection)

## Project Overview

The Blush Theory brings the customer shopping experience and the store’s day-to-day operations into one application. Customers can browse jewellery by category, explore product photos, open 3D views for supported pieces, save favourites, and build a shopping bag. The store owner uses Owner Studio to manage the catalog, update inventory, and process orders.

The application has two sides: a public storefront and a protected owner dashboard. Both use the same Node.js backend and SQLite database. Product availability, checkout totals, and order status are managed by the server.

## Customer Features

| Feature | What customers can do |
| --- | --- |
| Product catalog | Browse earrings, necklaces, rings, bracelets, hand chains, and anklets. |
| Search and category filters | Narrow the collection by category or search for a piece. |
| Product galleries | Browse available product images directly on the card. |
| Interactive 3D view | Rotate and inspect jewellery with an attached GLB model. |
| Wishlist | Save pieces and return to them later in the same browser. |
| Shopping bag | Add products, adjust quantities, and review the bag before checkout. |
| Mobile verification | Verify the checkout number through the configured SMS OTP service. |
| Delivery details | Enter a name, email address, shipping address, city, and PIN code. |
| Order receipt | Review item details, prices, shipping charges, and the order reference. |
| Order tracking | View the order timeline and courier details as the store updates them. |

## Owner Studio

Owner Studio is the store’s password-protected management area.

- **Catalog:** Create categories and manage which products appear in the storefront.
- **Product media:** Upload photos and attach a GLB model to supported products.
- **Pricing:** Set regular and sale prices from the dashboard.
- **Inventory:** Update stock quantities and mark products as unavailable.
- **Orders:** Review incoming orders and request customer confirmation.
- **Shipping:** Record the courier, tracking number, and optional courier tracking URL.
- **Fulfilment:** Update an order as it moves through processing, dispatch, and delivery.
- **Sales:** Review sales summaries across supported time periods.

## Technology Stack

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Storefront | HTML, CSS, JavaScript | Responsive browsing, product galleries, wishlist, shopping bag, and checkout UI. |
| Owner dashboard | HTML, CSS, JavaScript | Catalog, inventory, order management, and sales views. |
| 3D viewer | Google Model Viewer, GLB | Interactive product models loaded on demand. |
| Backend | Node.js | HTTP API, signed sessions, OTP verification, pricing, and order processing. |
| Database | SQLite | Catalog, inventory, order history, and notification records. |
| Media storage | Static assets and filesystem uploads | Product images, brand assets, and uploaded 3D models. |
| Verification | Twilio Verify | SMS-based customer verification when configured. |
| Payments | Razorpay UPI QR | QR generation and server-side payment confirmation when enabled. |
| Notifications | Resend and optional WhatsApp Business integration | Email receipts and supported order updates when configured. |
| Receipt rendering | Browser printing and Chromium | Printable customer receipts and PDF attachments for supported delivery flows. |
| Hosting | Vercel, Render, Docker | Frontend hosting and deployment of the Node.js backend. |
| Version control | Git and GitHub | Source history and deployment source. |

## System Architecture

```mermaid
flowchart LR
    Customer[Customer] --> Frontend[Vercel storefront]
    Owner[Store owner] --> Frontend
    Frontend -->|Catalog, checkout and admin API| Backend[Node.js service on Render]
    Frontend -->|GLB assets| Viewer[Interactive 3D viewer]
    Backend --> Database[(SQLite)]
    Backend --> Media[Product images and uploads]
    Backend -->|SMS OTP| Verify[Twilio Verify]
    Backend -->|Create QR and verify payment| Payments[Razorpay]
    Backend -->|Order receipt and tracking link| Email[Resend]
    Backend -.->|Optional PDF receipt| WhatsApp[WhatsApp Business]
```

### How the layers work together

1. **The browser renders the storefront.** Vercel serves the application and its bundled assets. Product and category data come from the backend.
2. **The API handles store operations.** Vercel routes API requests to Render. The Node.js service handles verification, checkout, catalog updates, and order status.
3. **Storage keeps catalog and order records together.** SQLite holds the catalog, stock, and orders. Product uploads are kept in the configured data directory.
4. **Providers handle external operations.** The backend calls the configured services for mobile verification, UPI payment checks, and receipt delivery. The customer-facing application sends checkout requests to the store API.

## Checkout and Order Design

### Pricing and stock validation

The shopping bag sends product identifiers and quantities to the backend. The server looks up the effective catalog price, checks availability, and calculates the subtotal, shipping charge, and order total. The stored order captures item details so later catalog edits do not change what the customer originally ordered.

### Mobile verification and access

The customer verifies the mobile number used at checkout. That verified session is also used to access the customer’s orders. Owner Studio has its own password-protected session for catalog and fulfilment actions.

### Payment confirmation

With live UPI enabled, the backend creates a Razorpay QR for the order amount. The order remains **Awaiting payment** until the backend confirms payment with the provider. The presentation flow uses a demo QR and creates a test order without charging money.

### Receipts and delivery updates

The customer can open and print a receipt with the order reference, line items, totals, delivery details, and tracking information. When a notification provider is configured, the backend queues the order message for delivery. On supported WhatsApp setups, the receipt can be sent as a branded PDF. The owner records courier and fulfilment updates, which appear in the customer's order timeline.

## Key Routes

| Route | Purpose |
| --- | --- |
| `/` | Public storefront and product collection. |
| `/wishlist` | Saved products in the current browser. |
| `/track?order=<order-id>` | Tracking and receipt access for a verified customer. |
| `/admin` | Password-protected Owner Studio. |
| `/api/store` | Product catalog, categories, and enabled checkout features. |
| `/api/otp/send` | Starts mobile verification. |
| `/api/otp/verify` | Checks the verification code. |
| `/api/orders` | Creates orders and retrieves orders for the verified customer. |

## Project Structure

```text
The-Blush-Theory/
├── static/
│   ├── index.html          # Storefront entry point
│   ├── app.js              # Storefront and Owner Studio interactions
│   ├── style.css           # Layout, styling, and responsive behaviour
│   └── catalog/            # Bundled product images and GLB models
├── server.mjs              # HTTP API, checkout, database, and order handling
├── receipt.mjs             # Receipt HTML and PDF rendering
├── Dockerfile              # Backend container configuration
├── vercel.json             # Frontend routes and backend rewrites
├── settings.example.env   # Environment configuration reference
└── README.md
```

## Live Deployment

The live storefront is hosted on **Vercel**, with catalog and order operations routed to the **Node.js service on Render**. Persistent backend storage is required to retain SQLite data and uploaded media across redeployments. The public catalog and 3D views are available through the storefront. Live UPI payments and automatic receipt delivery depend on the relevant provider configuration.

[Open The Blush Theory](https://the-blush-theory-static.vercel.app/)

## End-to-End Customer Workflow

1. **Discover a piece.** A shopper lands on the storefront, explores a category, and opens the gallery or 3D view for a product.
2. **Build the bag.** They add items and adjust quantities before proceeding to checkout.
3. **Verify the number.** The shopper verifies their mobile number using the configured OTP flow.
4. **Enter delivery details.** They provide their shipping address and the email address for their receipt.
5. **Review and pay.** The backend checks stock and calculates the total. With live UPI enabled, the shopper pays using the order’s QR code.
6. **Get the order reference.** Once payment is verified, the order moves to **Order received** and the shopper can open the receipt. A configured notification service can deliver the receipt and tracking link.
7. **Confirm and dispatch.** The owner reviews the order. After customer confirmation, the owner prepares the items, adds courier details, and marks the order as shipped.
8. **Follow the delivery.** The customer opens **My orders** or the **Track order** link, verifies the checkout number if prompted, and follows the order through delivery.
