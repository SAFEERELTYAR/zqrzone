# Z ONE Smart — Full Platform Starter

A runnable Node.js storefront and lightweight business backend for Z ONE Smart.

## Included
- Responsive Arabic storefront for desktop, tablets and mobile phones.
- Product catalog, category filters, cart, checkout and stock-aware ordering.
- Admin product management: create, edit, delete, prices, images by URL, stock and visibility.
- Customer inquiries and full order details in the admin dashboard.
- Shipping zones, delivery estimates and configurable fees.
- Customer order tracking at `/track` using order ID + matching phone number.
- WhatsApp quick-contact panel: write a message and continue to WhatsApp with the text prefilled.
- Floating side shortcuts for WhatsApp, order tracking and returning to the top.
- InstaPay and Egyptian mobile-wallet manual transfer instructions (not automatic payment confirmation).
- Acrylic stand configurator and business lead form.
- QR landing-page creation and scan counter.
- Admin dashboard for orders, payment verification, leads, products, shipping zones and QR pages.
- Legacy enhanced HTML and original source retained in the project root.

## Requirements
- Node.js 18 or newer.
- No npm packages required.

## Tests
- Run `npm test` for focused concurrency, stock, database integrity, XSS, and admin authentication checks.

## Run on Windows
1. Install Node.js 18+.
2. Copy `.env.example` to `.env`.
3. Change `ADMIN_PASSWORD` to a strong private password.
4. Set `WHATSAPP_NUMBER` to your real number in international format (Egypt: `20` + number, without `+` or leading `0`).
5. Add your real `INSTAPAY_HANDLE` and `WALLET_NUMBER`.
6. Open Command Prompt in this folder and run `npm start`.
7. Open `http://localhost:3000`.
8. Admin: `http://localhost:3000/admin.html`.
9. Order tracking: `http://localhost:3000/track`.

## Admin features
- **Orders:** customer details, purchased items, address, shipping, payment and order status updates.
- **Products:** add/edit/delete, price, stock, image URL, category and visibility.
- **Customers & leads:** review inquiries and open a WhatsApp conversation with a prepared message.
- **Shipping:** add/remove areas, delivery fees and estimated delivery times.
- **QR pages:** create QR redirect pages and view scan counts.

## WhatsApp setup
The floating WhatsApp shortcut opens a message composer. When the visitor presses “متابعة إلى واتساب”, WhatsApp opens with the configured business number and the visitor's message prefilled. The visitor still presses Send inside WhatsApp. Set `WHATSAPP_NUMBER` in `.env` before publishing.

## Payment safety and production notes
- InstaPay and wallet orders are created as `pending_verification`.
- The app does not claim that scanning a QR or uploading a screenshot proves payment.
- An administrator must verify incoming transfers and mark the order as paid.
- For automatic confirmation, onboard with a licensed Egyptian payment provider/bank and implement its official hosted checkout/API + signed webhook. Never put provider secrets in frontend code.
- Before public production deployment, use HTTPS, configure backups, rate limiting, privacy/terms pages, and a production database. The included JSON file database is a local starter, not a high-availability database.
- Configure real company contact details and legal/business information before publishing.
- Replace sample product content and image URLs with approved product names, prices and photos.
- Customer tracking requires both the exact order ID and the phone number used at checkout.

## API overview
- `GET /api/products`
- `GET /api/config`
- `POST /api/orders`
- `POST /api/track`
- `POST /api/leads`
- `POST /api/admin/login`
- `GET /api/admin/overview`
- `GET|POST /api/admin/products`
- `PATCH|DELETE /api/admin/products/:id`
- `GET|PUT /api/admin/shipping`
- `PATCH /api/admin/orders/:id`
- `GET|POST /api/admin/qr-pages`
- `GET /p/:slug`

## Notes
- The initial six products and shipping zones are editable demo data.
- Product photos are configured using public image URLs; image file uploads are not included in this version.
- English localization is not active yet; Arabic is the active interface.
