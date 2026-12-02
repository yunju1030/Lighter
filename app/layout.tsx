import type { Metadata } from "next";
import "@fontsource-variable/noto-sans-kr";
import "@fontsource-variable/red-hat-mono";
import "@fontsource/space-mono/400.css";
import "@fontsource/space-mono/700.css";
import "material-symbols/outlined.css";
import "./style.css";
import "./stitch.css";
import { AccountProvider } from "./account";

export const metadata: Metadata = {
  title: "Lighter",
  description: "소비자의 선택을 어렵게 하는 디자인을 찾아보세요",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko"><body><AccountProvider>{children}</AccountProvider></body></html>;
}

