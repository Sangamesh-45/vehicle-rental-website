# DriveEase - Premium Vehicle Rental System

DriveEase is a modern, fully-responsive web application designed for renting premium vehicles (Cars, Bikes, Scooters). The application features an administrative control dashboard, real-time rental cost calculations, active rental trackers, history logs, printable receipts, and native dark mode styling.

---

## Technology Stack

* **Frontend**: HTML5, CSS3, JavaScript (ES6+), Bootstrap 5, Font Awesome, Chart.js.
* **Backend**: Node.js, Express.js.
* **Database**: SQLite (embedded, zero-configuration local DB) and a MySQL compatible `db/schema.sql` delivery script.
* **File Uploads**: Multer middleware.

---

## Key Features

1. **Responsive Cards Grid**: Displays available vehicles with transmission, fuel, seats, and pricing tags.
2. **Real-time Price Estimation**: Select pickup and return dates in the booking forms to see dynamic cost estimates (`Total Days * Rate`).
3. **Admin KPI Metrics**: Counters showing active vehicles, checkout counts, unique customer accounts, and cumulative revenue.
4. **Interactive Dashboard Charts**:
   * *Gross Monthly Revenue* (Line Chart)
   * *Fleet Inventory Ratio* (Doughnut Chart)
5. **Inventory CRUD Control**: Full controls for adding, editing, and deleting vehicles (including local image uploads).
6. **Active Returns & Ledger History**: Track active checkouts, close rentals with one click to generate settling receipts, and filter historical records with page pagination/search fields.
7. **Printable Invoices**: Customized `@media print` CSS rules hide web margins and print a professional physical customer receipt.
8. **Built-in Dark Mode**: Responsive visual themes saved to browser storage.
9. **Missing Asset Fail-Safe**: A dynamic server route automatically serving vector SVG vehicle icons if uploaded files are not yet on the disk.

---

## Quick Start Instructions

Follow these steps to launch and play with the website on your local machine:

### 1. Install Dependencies
Navigate to the project folder and run the NPM install script:
```bash
npm install
```

### 2. Start the Server
If `.env` does not exist, copy `.env.example` to `.env`; otherwise add the Stripe **test-mode** keys from `.env.example` to the existing file without replacing its other settings. `STRIPE_SECRET_KEY` can be a standard `sk_test_` key or a restricted `rk_test_` key with permission to create, retrieve, and expire Checkout Sessions. Set `APP_BASE_URL=http://localhost:3000` for local development. Never commit or share `.env`. Checkout uses Stripe-hosted payment and only confirms rentals after the server verifies a paid Checkout Session.

The UPI path is a **simulation only**: set `ENABLE_UPI_SIMULATION=true` in local development to enable it. Its QR code is not a real UPI payment request and no money is collected. The backend refuses simulated payments when `NODE_ENV=production`.

Run the startup script:
```bash
npm start
```
The server will initialize a local database, seed mock records, and listen at:
👉 **[http://localhost:3000](http://localhost:3000)**

For local webhook testing, run `stripe listen --forward-to localhost:3000/api/payment/webhook` and copy its `whsec_...` signing secret into `STRIPE_WEBHOOK_SECRET`. Subscribe the deployed webhook endpoint to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, and `checkout.session.expired`. Webhooks require a publicly reachable HTTPS server outside local Stripe CLI forwarding.

### 3. Open in Browser
Open your browser and navigate to the link above. Use the navigation links to explore the **Browse Vehicles** list and the **Admin Dashboard** panel.

---

## Directory Overview

* `db/schema.sql`: Contains the database setup queries compatible with standard MySQL.
* `database.js`: Wraps database actions inside async Promises.
* `server.js`: Connects controllers, routes uploads, and launches the Express server.
* `public/index.html`: Home page portal.
* `public/vehicles.html`: Fleet browser and checkout forms.
* `public/admin.html`: Operations control center, metrics, and logs.
* `public/css/style.css`: Custom layout stylesheet with print styling and Dark Mode.
* `public/js/app.js`: Connects listings and books vehicles.
* `public/js/admin.js`: Manages chart animations and admin tables.
