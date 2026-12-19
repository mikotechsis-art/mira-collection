import { connection } from "next/server";
import { Bag, BagButton } from "@/components/bag";
import { Hero } from "@/components/hero";
import { Outfit } from "@/components/outfit";
import { Shades } from "@/components/shades";
import { Products } from "@/components/products";
import { ShopProvider } from "@/components/shop-provider";
import { LangSwitch } from "@/components/words";
import { getWords } from "@/lib/lang";
import { SHOP, type Product } from "@/lib/products";
import { getShop } from "@/lib/shop";

export default async function Page() {
  await connection(); // always the shop as it is now, never a saved copy
  let shop: { products: Product[]; samples: boolean } = { products: [], samples: false };
  try { shop = await getShop(); } catch (e) { console.error("The shop's products could not be loaded", e); }
  const { products, samples } = shop, { t } = await getWords();
  return (
    <ShopProvider products={products}>
      <header>
        <a className="logo" href="#top">{SHOP.name}</a>
        <nav><a href="#shop">{t("Shop")}</a>{samples && <><a href="#look">{t("The outfit")}</a><a href="#shades">{t("Lip shades")}</a></>}</nav>
        <LangSwitch reload />
        <BagButton />
      </header>
      <main>
        {/* The outfit, the lip shades and the prices on the opening screen belong to the sample products. */}
        <Hero captions={samples} />
        <Products samples={samples} />
        {samples && <><Outfit /><Shades /></>}
        <section className="order band" id="order">
          <h2>{t("How ordering works")}</h2>
          <ol>
            <li><b>{t("Fill your bag")}</b>{t("Choose colours and sizes. Your bag is saved on this phone or computer.")}</li>
            <li><b>{t("Place the order")}</b>{t("Add your name, phone and address. You get an order number straight away.")}</li>
            <li><b>{t("Agree the details")}</b>{t("The shop calls you to confirm stock, payment and delivery.")}</li>
          </ol>
        </section>
      </main>
      <footer><span className="big">{SHOP.name}</span><p>{t("Clothes, bags, accessories and beauty.")}</p><a href="#top">{t("Back to the top")}</a></footer>
      <Bag />
    </ShopProvider>
  );
}
