import { ArchiveFlightHost } from "./intro/flight-host";
import type { Metadata } from "next";
import "@xyflow/react/dist/style.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lighter — 검토 작업 공간",
  description: "웹 프로젝트의 화면과 동선을 살펴보는 Lighter 작업 공간",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko"><body>{children}<ArchiveFlightHost /></body></html>;
}
