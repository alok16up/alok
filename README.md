# Minimalist Serum Site

## Run locally

1. Install Node.js 20.6 or newer.
2. Copy `.env.example` to `.env`.
3. Add your Razorpay **Test Mode** Key ID and Key Secret to `.env`.
4. Run `npm start` and open `http://127.0.0.1:3000`.

The PIN checker calls the public India Post lookup from the browser, so it also works when opening `index.html` directly and does not need an API token. It confirms whether a PIN exists in the postal directory; it does not confirm courier serviceability.

## Razorpay checkout

The server creates INR orders using the product price from `server.js`; the browser cannot set the amount. After checkout, the server verifies Razorpay's payment signature, checks the order and payment amount, and captures an authorized payment before confirming success. Only the Key ID is sent to the browser; keep the Key Secret in `.env` and never commit or share it. Customer contact and delivery details entered in the cart are sent to Razorpay as order notes; this app does not store them locally.

Use Razorpay Test Mode credentials first. Restart the server after changing `.env`. Checkout requires the Node server; if the site is opened from a `file://` page, it redirects to the server-hosted site. The current site verifies payment but does not maintain a durable order/fulfillment database or process webhooks. Add persistent order, shipping, and webhook handling before accepting live customer orders.
