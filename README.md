# Boutique website

A Next.js shop: live silk, recolourable products, lipstick tester, bag, and private admin pages for orders, inventory, expenses and reports.

## Run it on this computer

```
npm install
npm run dev
```

- Shop: http://localhost:3000
- Admin: http://localhost:3000/admin (the password is `ADMIN_PASSWORD` in `.env.local`)

Everything saved on this computer is in the `.data` folder. Copy that folder somewhere safe to back it up.

## Run the business

- **Orders**: customer, phone, items, prepayment, and what was paid to Shein, for shipping and for tax. Status: pending, ordered, arrived, delivered or cancelled.
- **Inventory**: photo, sizes, cost, shipping and tax per piece, selling price. Pieces leave stock when they are put on an order, and come back if it is cancelled.
- **Expenses**: tax and other costs that belong to no single order or item.
- **Reports**: sales, profit, tax and stock for any dates. A sale counts on the day it is delivered.

All amounts are in Br. New inventory items are hidden. Use the switch in the inventory to show them in the shop, and the switch at the bottom of that page to hide the sample products from `lib/products.ts`.

## Change the shop

Everything is in `lib/products.ts`: shop name, phone, products, prices, colours and the outfit.
Put photos in `public/photos` and add `photo: "/photos/dress.jpg"` to the product.
Set `sample: false` once the products are real.

## Put it online

The database is on Neon and the site runs on Render. `render.yaml` holds Render's settings, and every push to `main` updates the site.
Any other host that runs Next.js works too. Set two environment variables there:

- `ADMIN_PASSWORD`: a long password for the admin pages
- `DATABASE_URL`: a Postgres connection string. The tables are created on first use.
