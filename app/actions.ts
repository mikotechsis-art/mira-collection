"use server";
import { createOrder, type PlaceResult } from "@/lib/orders";

export async function placeOrder(input: unknown): Promise<PlaceResult> {
  // Hidden field that only bots fill in.
  if (typeof input === "object" && input && "website" in input && input.website) return { ok: false, error: "The order could not be sent." };
  try {
    return await createOrder(input);
  } catch (e) {
    console.error("Order could not be saved", e);
    return { ok: false, error: "The order was not saved. Please try again in a moment." };
  }
}
