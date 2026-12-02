import { redirect } from "next/navigation";
import { APP_BASE_PATH } from "@/lib/utils/basePath";

/**
 * `/operations/{CODE}` → `/operations/{CODE}/overview`.
 * The layout gate has already validated the tenant code. Staying on the ops
 * mount (tenantPath would bounce non-ops tenants to the main mount); when the
 * whole app already lives at basePath=/operations the ops tree itself is the
 * double-mounted path, so target the plain tenant mount instead.
 */
export default async function OperationsTenantIndexPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;
  const prefix = APP_BASE_PATH === "/operations" ? "" : "/operations";
  redirect(`${prefix}/${tenant}/overview`);
}
