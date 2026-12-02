import { notFound } from "next/navigation";
import { isTenantCode } from "@/lib/registries/tenants";
import { OperationsTenantShell } from "./OperationsTenantShell";

/**
 * Real App Router tree for `/operations/{CODE}/…` — any active entity in
 * TENANT_REGISTRY (VC/VS/VKW are the generated mounts; the rest work for
 * hand-typed/bookmarked URLs). Soft client navigations do not always apply
 * next.config rewrites; without these pages, `app/operations/page.tsx`
 * claims the segment and 404s children. Middleware still rewrites when it
 * can; this tree is the reliable fallback.
 */
export default async function OperationsTenantLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  if (!isTenantCode(tenant)) {
    notFound();
  }
  return <OperationsTenantShell>{children}</OperationsTenantShell>;
}
