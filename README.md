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

- **Orders**: customer, phone, items, prepayment, discount, delivery fee, and what was paid to Shein, for shipping and for tax. A known phone number fills in the customer. Each order has a receipt to print or send, and its items can be changed until it is delivered. Items ordered from Shein can have a photo (a file, a pasted picture, or the address of a Shein picture), which only the admin pages show. The boxes at the top show what still needs doing. Status: pending, ordered, arrived, delivered or cancelled.
- **Inventory**: photo, sizes, cost, shipping and tax per piece, selling price. Pieces leave stock when they are put on an order, and come back if it is cancelled. Each item has its own number for the low stock warning.
- **Expenses**: tax and other costs that belong to no single order or item, with totals by type.
- **Reports**: sales, profit, tax and stock for any dates. A sale counts on the day it is delivered. Each report is compared with the same time before.
- **Download for Excel**: on every page above, as a CSV file.

All amounts are in Br. New inventory items are hidden. Use the switch in the inventory to show them in the shop, and the switch at the bottom of that page to hide the sample products from `lib/products.ts`.

## Change the shop

Everything is in `lib/products.ts`: shop name, phone, products, prices, colours and the outfit.
Put photos in `public/photos` and add `photo: "/photos/dress.jpg"` to the product.
Set `sample: false` once the products are real.

## Languages

The shop, admin, mini app, bot, receipts and Excel files are in English and Amharic. The switch is at the top of every page, and `/language` in the bot. Each Telegram account keeps its own language.

Amharic uses the Ethiopian calendar, made with [Kenat](https://github.com/MelakuDemeke/kenat): dates, date pickers, “this month”, “this year” and report months. English uses the Gregorian one. The database always has Gregorian dates, so switching changes nothing that is saved.

English text is the key. The Amharic is in `lib/am-shop.ts` (shop) and `lib/am-admin.ts` (admin, bot and messages): change the words there. Item names, customer names and notes appear as they were typed.

## Put it online

The database is on Neon and the site runs on Render. `render.yaml` holds Render's settings, and every push to `main` updates the site.
Any other host that runs Next.js works too. Set two environment variables there:

- `ADMIN_PASSWORD`: a long password for the admin pages
- `DATABASE_URL`: a Postgres connection string. The tables are created on first use.

## Admin inside Telegram

The admin pages also run as a Telegram mini app, with the same data.

1. In Telegram, open @BotFather, send `/newbot`, and copy the token it gives.
2. Set `TELEGRAM_BOT_TOKEN` on the host and in `.env.render`, put the site online, then run `node scripts/telegram.mjs`. This connects the bot to the site.
3. Open the bot and tap the button. Each account gives the admin password once. Accounts are listed, and can be removed, under **Telegram accounts** at the bottom of every admin page.

The bot also answers in its chat: `/today`, `/orders`, `/unpaid`, `/stock`, `/report`, `/expenses`, `/excel` and `/language`, or type a name, phone, order number or item. It sends a message for every new website order. Only the accounts above get any data.

New items can be posted to a Telegram channel: make the bot an admin of the channel with permission to post, then connect it under **Telegram accounts**. A post has the photo, name, price and sizes, never costs.

Keep the token private: whoever has it controls the bot.
