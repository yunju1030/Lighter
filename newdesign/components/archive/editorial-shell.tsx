"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, type ReactNode } from "react";
import { LandingHeader } from "../../app/intro/landing-header";
import { CheckoutProvider } from "./checkout-order";
import { alignCaptureTransition } from "./capture-transition";
import styles from "./editorial-shell.module.css";

export function EditorialShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  useLayoutEffect(() => { alignCaptureTransition(); }, [pathname]);
  return <div className={styles.shell}>
    <LandingHeader current={pathname === "/about" ? "about" : "library"} />
    <CheckoutProvider><main data-flight-content={pathname === "/about" ? "about" : "library"}>{children}</main></CheckoutProvider>
  </div>;
}
