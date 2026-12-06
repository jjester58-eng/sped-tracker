"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const workspaceRoutes = [
  { href: "/workspace", label: "Workspace" },
  { href: "/students", label: "Students" },
  { href: "/student-scheduler", label: "Student Scheduler" },
  { href: "/master-schedule", label: "Master Schedule" },
  { href: "/inclusion-support", label: "Inclusion" },
  { href: "/admin", label: "Admin" },
];

export default function Navigation() {
  const pathname = usePathname();
  const isPublic = pathname === "/" || pathname === "/about" || pathname === "/demo" || pathname === "/login" || pathname.startsWith("/products/");
  if (isPublic) {
    return <header className="site-nav"><div className="site-nav-inner">
      <Link href="/" className="site-brand"><span className="site-brand-mark">✦</span><span>ElevatEd</span></Link>
      <nav className="site-nav-links" aria-label="Main navigation">
        <Link href="/products/students">Students</Link><Link href="/products/scheduling">Scheduling</Link><Link href="/products/inclusion">Inclusion</Link><Link href="/about">About</Link><Link href="/demo">Demo</Link><Link href="/login" className="site-login-link">Login <span aria-hidden="true">↗</span></Link>
      </nav>
    </div></header>;
  }
  return <header className="workspace-nav"><div className="workspace-nav-inner">
    <Link href="/workspace" className="site-brand"><span className="site-brand-mark">✦</span><span>ElevatEd</span></Link>
    <nav className="workspace-nav-links" aria-label="Workspace navigation">
      {workspaceRoutes.map((route) => <Link key={route.href} href={route.href} aria-current={pathname === route.href ? "page" : undefined}>{route.label}</Link>)}
      <Link href="/" className="return-public-link">Public site ↗</Link>
    </nav>
  </div></header>;
}
