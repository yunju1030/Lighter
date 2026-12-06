"use client";

import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";

type Checkout = { version: "unseen" | "before" | "after"; wrapped: boolean };
const OrderContext = createContext<[Checkout, Dispatch<SetStateAction<Checkout>>] | null>(null);

// The archive layout stays mounted while the checkout moves from About to its case.
export function CheckoutProvider({ children }: { children: ReactNode }) {
  const order = useState<Checkout>({ version: "unseen", wrapped: true });
  return <OrderContext.Provider value={order}>{children}</OrderContext.Provider>;
}

export function useCheckout() {
  const order = useContext(OrderContext);
  if (!order) throw new Error("CheckoutDemo requires the archive's CheckoutProvider");
  return order;
}
