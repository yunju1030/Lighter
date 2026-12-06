"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { requestRobotFlight, type FlightDestination } from "./flight-source";

export function FlightLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & { href: FlightDestination }) {
  return <Link {...props} href={href} onNavigate={event => {
    if (requestRobotFlight(href)) event.preventDefault();
  }} />;
}
