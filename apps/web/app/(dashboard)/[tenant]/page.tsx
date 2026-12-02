import { notFound, redirect } from "next/navigation";
import { isTenantCode } from "@/lib/registries/tenants";
import { tenantPath } from "@/lib/utils/tenantMount";

/**
 * `/{CODE}` → that entity's canonical overview (VC/VS/VKW live under
 * /operations, everything else under the main mount). Unknown single-segment
 * paths keep 404ing here instead of falling through to a list page.
 */
export default async function TenantIndexPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  if (!isTenantCode(tenant)) {
    notFound();
  }
  redirect(tenantPath(tenant, "overview"));
}
