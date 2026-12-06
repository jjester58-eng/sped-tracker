import ModuleAccessGuard from "@/app/components/ModuleAccessGuard";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <ModuleAccessGuard moduleKey="scheduling">{children}</ModuleAccessGuard>;
}
