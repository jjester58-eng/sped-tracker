import "./globals.css";
import "./marketing.css";
import type { Metadata } from "next";
import Navigation from "./components/Navigation";

export const metadata: Metadata = {
  title: { default: "ElevatEd | Everything connected. Every student moving forward.", template: "%s | ElevatEd" },
  description: "ElevatEd connects student information, school scheduling, and individualized support in one platform built for educators and school districts.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><Navigation />{children}</body></html>;
}
