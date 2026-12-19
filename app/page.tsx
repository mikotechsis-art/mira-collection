import { connection } from "next/server";
import { Bag, BagButton } from "@/components/bag";
import { Hero } from "@/components/hero";
import { Outfit } from "@/components/outfit";
import { Shades } from "@/components/shades";
import { Products } from "@/components/products";
import { ShopProvider } from "@/components/shop-provider";
import { SHOP, type Product } from "@/lib/products";
import { getShop } from "@/lib/shop";

export default async function Page() {
  await connection(); // always the shop as it is now, never a saved copy
  let shop: { products: Product[]; samples: boolean } = { products: [], samples: false };
  try { shop = await getShop(); } catch (e) { console.error("The shop's products could not be loaded", e); }
  const { products, samples } = shop;
  return (
    <ShopProvider products={products}>
      <header>
        <a className="logo" href="#top">{SHOP.name}</a>
        <nav><a href="#shop">Shop</a>{samples && <><a href="#look">The outfit</a><a href="#shades">Lip shades</a></>}</nav>
        <BagButton />
      </header>
      <main>
        {/* The outfit, the lip shades and the prices on the opening screen belong to the sample products. */}
        <Hero captions={samples} />
        <Products samples={samples} />
        {samples && <><Outfit /><Shades /></>}
        <section className="order band" id="order">
          <h2>How ordering works</h2>
          <ol>
            <li><b>Fill your bag</b>Choose colours and sizes. Your bag is saved on this phone or computer.</li>
            <li><b>Place the order</b>Add your name, phone and address. You get an order number straight away.</li>
            <li><b>Agree the details</b>The shop calls you to confirm stock, payment and delivery.</li>
          </ol>
        </section>
      </main>
      <footer><span className="big">{SHOP.name}</span><p>Clothes, bags, accessories and beauty.</p><a href="#top">Back to the top</a></footer>
      <Bag />
    </ShopProvider>
  );
}
