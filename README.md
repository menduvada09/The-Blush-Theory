# The Blush Theory

A jewellery storefront and owner studio with a SQLite catalogue, inventory, orders, and uploaded media. Node.js 24+ is required. No package installation is needed.

## Local demo

Extract the ZIP, open a terminal in the extracted folder, and run the appropriate command.

Git Bash, macOS or Linux

```sh
DEMO=1 node server.mjs
```

Windows PowerShell

```powershell
$env:DEMO = "1"
node server.mjs
```

- Storefront at http://127.0.0.1:3000/
- Owner studio at http://127.0.0.1:3000/admin
- Demo owner password is `VelmiraDemo2026!`
- For checkout, use a test Indian mobile number and enter the demo code displayed on screen. The demo creates a simulated COD order and never takes money.
- The demo catalogue uses photo placeholders until you upload your own images. Solstice Hoops has an illustrative 3D model. The model viewer loads from jsDelivr and requires WebGL and an internet connection. Other products show a 3D control once the owner uploads an appropriate GLB.
- Use the owner studio to add or rename categories, add products, set pricing and inventory, upload up to five photos from the same product, and add a GLB. Uncheck a photo to remove it from a listing. To change the cover, remove and re-upload photos in the desired order. Products can be hidden from the storefront.
- The owner can edit the homepage cover and story, add shipping, returns and privacy text, and update fulfilment status.
- The printed receipt includes the unique order number, order status, line items and shipping. It is an order receipt. GST registration and tax-invoice fields are outside the implemented billing.

## Private setup for a public launch

Run one application instance on a Node host with HTTPS and a persistent, backed-up volume, or build the included Dockerfile. The application uses SQLite and filesystem-backed uploads, so mount the same data directory across restarts. Put merchant credentials in hosting environment secrets. Use a fresh data directory for the live store and leave demo mode disabled. Replace the generated homepage cover and add your real collection, inventory, and store policies.

| Environment variable | Value |
| --- | --- |
| APP_SECRET | A stable random secret, for example the output of `node -p "require('node:crypto').randomBytes(48).toString('hex')"` |
| ADMIN_PASSWORD | A unique strong owner password |
| HOST / PORT | Bind address and port provided by the host, for example `0.0.0.0` and `3000` |
| DATA_DIR | Absolute path to the persistent data directory |
| PUBLIC_ORIGIN | Your HTTPS origin, with no trailing slash |
| SECURE_COOKIES | Set to `1` over HTTPS |
| SHIPPING_PAISE | Nonnegative flat shipping amount in paise |
| ENABLE_COD | Set to `1` to accept cash on delivery |
| WA_SUPPORT | Support number with country code, digits only |
| WA_TOKEN / WA_PHONE_ID / WA_GRAPH_VERSION | WhatsApp Business Cloud API token, sender phone number ID and supported Graph API version, including the v prefix |
| WA_LANGUAGE | Approved template language code, defaults to `en_US` |
| WA_OTP_TEMPLATE | Approved authentication template with one code in the body and one copy-code button |
| WA_ORDER_LINK_TEMPLATE | Approved utility template with order number, order status and total, plus a dynamic URL button |
| RESEND_API_KEY / EMAIL_FROM | Resend API key and verified sender, e.g. The Blush Theory <orders@yourdomain.in> |
| SHIP_FROM | Dispatch address if this is not filled in Owner Studio |
| RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET | Razorpay credentials from an account with the UPI QR API enabled |

WhatsApp codes expire after five minutes and require a fresh request after five incorrect guesses. Order notifications are sent after opt-in, on order confirmation, payment confirmation, or an owner status change. A failed provider message is logged; the order remains in the owner panel. The UPI integration creates a fixed-value, single-use QR. Payment status is reconciled with Razorpay server-side while the buyer views the receipt and on a background timer. QR transactions depend on your account's QR entitlement. Provider calls need outbound HTTPS access.

Before opening the store to customers, verify the live provider configuration with your own account, upload accurate product imagery, and supply your business policies. A store operator handles delivery and gateway refunds through their existing shipping and payment accounts. Stock and orders are managed in The Blush Theory.

## Wishlist

The heart in the header opens `/wishlist`. Saved products are stored in the current browser. The wishlist has a dedicated empty state and a link back to the collection.

## Edit your contact details

In Owner Studio, open **Storefront content**, enter your public support phone and email, then select **Save storefront content**. The new values appear under **Contact us** on the storefront and become tap-to-call and email links. Until both fields are set, the demo shows clearly labelled sample values. Production only publishes configured contact details. Set WA_SUPPORT separately if you also want a WhatsApp support button.

The Blush Theory shows its change-of-mind final-sale policy on catalogue cards, in product details and at checkout. The full policy is available from the footer and the FAQ and includes statutory remedies. Additional policy text can be edited under **Storefront content**.

## Upgrade an existing The Blush Theory project

Stop the server with Ctrl+C and extract this ZIP beside your old project. Copy the new `server.mjs` and `static` folder into your existing The Blush Theory project and accept replacement of the matching code and asset files. Keep the old `data` directory in place. It contains your database and uploaded media. Restart the server from your existing project folder and refresh the browser. Previously uploaded homepage imagery and the saved story remain active. Bundled demo photos are no longer displayed or included. Clear the story in Owner Studio to use the new default. If an old custom cover is set, upload a replacement in Owner Studio.

## Sale prices and bag controls

In Owner Studio, edit a product, check **Put this product on sale**, enter a sale price below the regular price, and save. Clear the checkbox to restore the regular price. The bag and checkout use the active sale price, and existing orders keep their original line-item amounts.

The plus button adds the first unit from the product card. The card and bag then show minus, quantity, and plus. Removing the final unit restores the add button. The store enforces the available stock and checkout calculates all prices on the server.

## Order messages, printing and tracking

- Enter the customer's own email at checkout. The confirmation and subsequent dispatch/delivery emails include purchased items, line prices, total, dispatch address, delivery address and a private tracking/receipt link. COD is confirmed immediately. Online UPI gets a confirmation after Razorpay verifies payment.
- Customers who opt in to WhatsApp receive an order summary plus a button to open their bill and tracking page. This button opens the receipt on The Blush Theory. The receipt can be printed or saved as a PDF from the browser.
- In **Owner Studio → Storefront content**, add your dispatch address. In **Orders**, enter the courier name and tracking number to mark an order shipped. Add the HTTPS courier URL when available. Store tracking shows the store's fulfilment history. The courier link opens the carrier's own tracking page.
- When opening a tracking link, customers verify the phone number they used at checkout. A different phone number cannot view the order. The tracking link itself does not contain personal information.
- Owner Studio shows whether the email, WhatsApp receipt and WhatsApp OTP integrations are configured. A delivery attempt marked “accepted” was accepted by the provider. It does not confirm inbox delivery or that a customer read the message.
- Demo mode shows the verification code in the browser and never sends real WhatsApp messages or emails.

### Public link for Instagram

Deploy the included Dockerfile to a public Node.js host with an HTTPS origin and a persistent writable volume mounted at `/data`. Keep the instance count at one. Set environment variables privately in the host dashboard, using `settings.example.env` as a reference. Disable demo mode, set the exact HTTPS origin in `PUBLIC_ORIGIN` and add your real products, dispatch address and payment settings. Your Instagram bio should use that public storefront URL.

### Provider setup

1. In WhatsApp Business Cloud API, approve a **copy-code authentication template** and set its name as `WA_OTP_TEMPLATE`. Select the same locale in the approved template and `WA_LANGUAGE`.
2. Approve a **utility template** with this body parameter order: order number, order status, total. Example body: “The Blush Theory order {{1}} is {{2}}. Order total: {{3}}. Open your receipt for items and tracking.” Add the first URL button with the label **View receipt & tracking**, using the dynamic URL `https://YOUR-PUBLIC-HOST/track?order={{1}}`. Set its approved name as `WA_ORDER_LINK_TEMPLATE`. Use the same locale as the OTP template configuration.
3. Verify your sender domain in Resend and set `RESEND_API_KEY` and `EMAIL_FROM`. With both providers configured, place a small test order using your own WhatsApp number and email. Confirm the code, email and WhatsApp receipt link arrive, then dispatch the test order and verify the tracking update.

Provider configuration requires your own verified accounts, credentials and public host. A previous static or Sites deployment does not run this application's Node/SQLite backend.

### Owner approval and shipping workflow

New orders are shown as **Order received** once COD is submitted or UPI is captured. Owner Studio polls for newly received orders every 15 seconds. Select **Refresh orders** to load the newest order cards. Set `OWNER_ORDER_EMAIL` to receive new-order email alerts through Resend.

Choose **Approve and request customer confirmation**. The customer receives a tracking link by configured email and by WhatsApp if they opted in. They use their checkout mobile to open it and select **Confirm my order**. That moves it to **In process** and unlocks the dispatch form. Add the courier and tracking number to mark it shipped, then record **Out for delivery** and **Delivered** as they happen. Courier updates are entered by the owner. Previously accepted orders can continue through dispatch.

Demo mode tests the flow with on-screen OTP and simulated cash on delivery. To deliver emails to Gmail or other addresses, configure a verified Resend sender. For live WhatsApp, configure the approved authentication and utility templates. UPI appears when the production app has Razorpay keys and the Razorpay account supports the QR API. Use HTTPS hosting for a public storefront.

### Sales summary

In Owner Studio, choose Today, This week, This month or All time. Totals use India time and weeks start on Monday. Online orders count at payment and cash-on-delivery orders count at delivery. Cancelled orders are excluded. The sales total includes shipping, which is also shown separately. For legacy completed orders with no matching status history, the order date is used.

### Demo message inbox and product availability

In demo mode, request the on-screen OTP, place a simulated cash-on-delivery order, then open **Owner Studio → Orders → Refresh orders**. The **Demo message inbox** shows sample email and WhatsApp receipt and status messages. Actual email, WhatsApp, and payment services remain off in demo mode.

Edit any product to change its regular price, activate a sale price, or select **Mark as out of stock**. This blocks new checkout for that product without changing the inventory count. Clear the checkbox to restore availability when inventory remains.

### Test the live booking notification

Use production mode (`DEMO=0`) on the public host. Set the checkout mobile to your own WhatsApp number for the first test. In live mode, the verification API never returns the OTP to the browser. Use the code from WhatsApp to verify and place a test order with your own email. After COD booking or successful UPI capture, look for **Your order has been booked**. The email includes order items, totals, dispatch and destination addresses, and the private tracking and printable receipt link. In Owner Studio, an accepted notification means the provider accepted it. Confirm actual delivery on the test device and inbox before sharing the store link.

Update the approved WhatsApp utility template and Meta display name if they still use an older brand. Copy secrets only into the hosting provider's environment settings.

### Send the full bill as a WhatsApp PDF

In Meta WhatsApp Manager, approve a utility template with a **Document** header. Use the same three body parameters and URL button as the receipt-link template. Upload a sample PDF when Meta asks for the header example. Set the approved template name in `WA_ORDER_DOCUMENT_TEMPLATE`; it takes priority over `WA_ORDER_LINK_TEMPLATE`. The supplied Dockerfile installs Chromium for on-demand PDF rendering. On a non-Docker host, install Chromium and set `CHROMIUM_BIN` to its executable.

After a customer opts in and books an order, the server uploads the PDF to Meta and sends it using the approved document template. The PDF includes the order number, item quantities and prices, total, dispatch and delivery addresses, and tracking information available at send time. The private tracking button reflects later updates. With only the link template configured, WhatsApp opens the full online receipt instead.

For the live launch, turn off demo mode on your HTTPS host and configure the WhatsApp Cloud API sender and approved authentication template. The live verification code is sent through Meta and is not displayed in the website. Provider tokens belong in the host dashboard.

### Client presentation

Run the storefront with `DEMO=1 CLIENT_PREVIEW=1 node server.mjs` in Git Bash or macOS/Linux. This mode enables browsing, wishlist, and the bag while checkout is closed. Use a standalone preview database by setting `DATA_DIR` if needed. The catalogue ships with six illustrative product photographs and matching interactive 3D representations. Review pricing, stock, descriptions and product imagery against real inventory before opening sales. Replace photographs and GLB files from Owner Studio. For a brand-new production database, set `CATALOG_STARTER=1` if you want to import these six entries for editing.

### SMS OTP and order notifications (without a Meta account)

1. In Twilio Console, make a **Verify Service** named The Blush Theory for six-digit SMS verification codes. Enable India in Verify Geo Permissions and copy its `VA…` SID. Get the account SID `AC…` and create a Standard API key `SK…` with its secret. Use a test destination allowed for your Twilio account.
2. Create a **Messaging Service** for transactional order notifications, add an eligible SMS sender, and copy its `MG…` SID. Follow [Twilio’s India routing and sender rules](https://www.twilio.com/en-us/guidelines/in/sms), including DLT registration and consent requirements where applicable. Reuse the approved message format if required by your sender configuration. The current app sends: `The Blush Theory: <order-id> - <status>. Total INR <total>. Track: <public-origin>/track?order=<order-id>`.
3. Put the five `TWILIO_…` values from `settings.example.env` in private host environment settings. Set `OTP_CHANNEL=sms`, `DEMO=0`, `CLIENT_PREVIEW=0` and the deployed `PUBLIC_ORIGIN` (HTTPS, no trailing slash). The SMS channel then replaces the WhatsApp channel at checkout. Keep Resend configured for email receipts.
4. Restart. On the deployed store, choose **Send SMS code** and verify with the six digits from your phone. Select **Send my order confirmation and tracking updates by SMS** at checkout. Place a test COD order and check your SMS inbox, the tracking link, and the email receipt. SMS contains the order number, status, total and receipt/tracking link. It does not contain a PDF attachment.
