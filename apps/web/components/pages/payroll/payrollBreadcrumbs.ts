import type { Hq6BreadcrumbItem } from "@/components/hq6/Hq6Breadcrumbs";
import { tenantPath } from "@/lib/utils/tenantMount";

/**
 * Home › Payroll › {group} › {action} trail for the payroll-group flow.
 * The list crumb comes from the caller so the same helper works for the
 * tenant mount (`/{code}/hrm/my-payrolls`) and VAG (`/admin/hrm/payroll`).
 */
export function payrollGroupBreadcrumbs(options: {
  tenantCode?: string | null;
  listHref: string;
  groupName?: string | null;
  /** When set, the group crumb links to the group view page. */
  viewHref?: string;
  /** Current page label (Edit / Pay). Omit on the group view page. */
  leaf?: string;
  /** Set false for pages that aren't scoped to a group (e.g. Add Payroll). */
  showGroup?: boolean;
}): Hq6BreadcrumbItem[] {
  const { tenantCode, listHref, groupName, viewHref, leaf } = options;
  const showGroup = options.showGroup ?? true;
  const crumbs: Hq6BreadcrumbItem[] = [
    {
      label: "Home",
      href: listHref.startsWith("/admin")
        ? "/admin"
        : tenantPath(tenantCode, "overview"),
    },
    { label: "Payroll", href: listHref },
  ];
  if (showGroup) {
    const groupLabel = groupName?.trim() || "Payroll group";
    crumbs.push(
      viewHref ? { label: groupLabel, href: viewHref } : { label: groupLabel },
    );
  }
  if (leaf) crumbs.push({ label: leaf });
  return crumbs;
}

/** Payroll list URL for the current mount (tenant vs VAG admin). */
export function payrollListHref(
  tenantCode: string | null | undefined,
  viewHref?: string,
): string {
  if (viewHref?.startsWith("/admin")) return "/admin/hrm/payroll";
  return tenantPath(tenantCode, "hrm/my-payrolls");
}
