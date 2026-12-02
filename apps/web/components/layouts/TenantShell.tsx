"use client";

import { useEffect, useMemo, useRef } from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getTenantConfig } from "@/lib/api";
import { canAccessTenant } from "@/lib/utils/authRedirect";
import { isAuthSkipped } from "@/lib/utils/devAccess";
import { getTenantByCode, isTenantCode } from "@/lib/registries/tenants";
import { tenantAccentStyle, uposThemeVars } from "@/lib/registries/tenantAccents";
import { getTenantConfigByCode } from "@/lib/registries/tenantConfigs";
import { useAuthStore } from "@/stores/authStore";
import { useTenantStore } from "@/stores/tenantStore";
import { useUiStore } from "@/stores/uiStore";
import { dateRangePresetToApiBounds } from "@/lib/utils/dateRange";
import { isHq6Tenant, isUposShellTenant } from "@/lib/utils/isHq6Tenant";
import { Hq6UposStyles } from "@/components/hq6/Hq6UposStyles";
import { prefetchTenantShell } from "@/lib/prefetch/routePrefetchRegistry";
import { stripBasePath } from "@/lib/utils/basePath";
import { tenantBasePath, tenantPath } from "@/lib/utils/tenantMount";

export function TenantShell({ children }: { children: React.ReactNode }) {
  const params = useParams<{ tenant: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const previousTenantCode = useRef<string | null>(null);
  const hydrated = useAuthStore((state) => state.hydrated);
  const role = useAuthStore((state) => state.role);
  const userTenantId = useAuthStore((state) => state.tenantId);
  const allowedTenantCodes = useAuthStore((state) => state.allowedTenantCodes);
  const tenantRoleName = useAuthStore((state) => state.tenantRoleName);
  const setTenantConfig = useTenantStore((state) => state.setTenantConfig);
  const clearTenant = useTenantStore((state) => state.clearTenant);
  const dateRange = useUiStore((state) => state.dateRange);
  const customDateRange = useUiStore((state) => state.customDateRange);
  const dateBounds = useMemo(
    () => dateRangePresetToApiBounds(dateRange, new Date(), customDateRange),
    [customDateRange, dateRange],
  );

  const skipAuth = isAuthSkipped();
  const tenantCode = params.tenant;
  const pathname = usePathname();
  const registryEntry = isTenantCode(tenantCode)
    ? getTenantByCode(tenantCode)
    : null;

  // Keep a real sidebar during entity switches: apply static nav config immediately
  // instead of clearing to null (which used to flash PageShellSkeleton).
  useEffect(() => {
    const fallback = getTenantConfigByCode(tenantCode);
    if (fallback) {
      setTenantConfig(fallback);
    } else {
      const stored = useTenantStore.getState().tenantConfig;
      if (stored && stored.code !== tenantCode) clearTenant();
    }
    if (registryEntry?.tenantId) {
      useTenantStore.getState().setActiveTenant(registryEntry.tenantId);
    }
  }, [tenantCode, clearTenant, setTenantConfig, registryEntry?.tenantId]);

  useEffect(() => {
    if (
      previousTenantCode.current &&
      previousTenantCode.current !== tenantCode
    ) {
      // Drop cached entity data so the next tenant never shows stale rows/KPIs.
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== "tenantConfig",
      });
    }
    previousTenantCode.current = tenantCode;
  }, [tenantCode, queryClient]);

  // Ultimate POS header/logo/button chrome reads --theme-* on <html>.
  useEffect(() => {
    const theme = uposThemeVars(tenantCode);
    const root = document.documentElement;
    for (const [key, value] of Object.entries(theme)) {
      root.style.setProperty(key, value);
    }
  }, [tenantCode]);

  const configQuery = useQuery({
    queryKey: ["tenantConfig", registryEntry?.tenantId],
    queryFn: () => getTenantConfig(registryEntry!.tenantId),
    enabled: Boolean(registryEntry?.tenantId),
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (skipAuth) return;

    if (!hydrated) return;

    if (!registryEntry) {
      router.replace("/admin/overview");
      return;
    }
    if (!role) return;

    if (
      registryEntry.tenantId &&
      !canAccessTenant(
        role,
        userTenantId,
        registryEntry.tenantId,
        tenantRoleName,
        allowedTenantCodes,
      )
    ) {
      router.replace("/admin/overview");
    }
  }, [
    skipAuth,
    hydrated,
    registryEntry,
    role,
    userTenantId,
    tenantRoleName,
    allowedTenantCodes,
    router,
  ]);

  useEffect(() => {
    if (configQuery.data) {
      const fallback = getTenantConfigByCode(tenantCode);
      const apiLocs = configQuery.data.businessLocations ?? [];
      const merged =
        apiLocs.length > 0
          ? configQuery.data
          : {
              ...configQuery.data,
              businessLocations:
                fallback?.businessLocations ?? apiLocs,
              itemCategories:
                configQuery.data.itemCategories?.length
                  ? configQuery.data.itemCategories
                  : (fallback?.itemCategories ?? []),
              storageLocations:
                configQuery.data.storageLocations?.length
                  ? configQuery.data.storageLocations
                  : (fallback?.storageLocations ?? []),
            };
      setTenantConfig(merged);
      return;
    }
    if (skipAuth && registryEntry) {
      const fallbackConfig = getTenantConfigByCode(tenantCode);
      if (fallbackConfig) setTenantConfig(fallbackConfig);
    }
  }, [configQuery.data, skipAuth, registryEntry, tenantCode, setTenantConfig]);

  useEffect(() => {
    if (!registryEntry?.tenantId) return;
    if (!isTenantCode(tenantCode)) return;
    const warm = () =>
      prefetchTenantShell(
        queryClient,
        tenantCode,
        registryEntry.tenantId,
        dateBounds,
      );
    // On the overview the warm shares the page's own query — run immediately.
    // Anywhere else (e.g. a payroll form) a cold DB round trip for hq6-home
    // just competes with the page's critical requests, so wait for idle.
    const current = stripBasePath(pathname ?? "/").replace(/\/+$/, "");
    const overviewPath = tenantPath(tenantCode, "overview");
    if (current === overviewPath || current === tenantBasePath(tenantCode)) {
      warm();
      return;
    }
    // Non-overview hard load: let the page's request burst settle first so the
    // overview warm never queues against it on slow networks / cold Neon.
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tryWarm = () => {
      if (cancelled) return;
      if (queryClient.isFetching() > 0 && attempts < 6) {
        attempts += 1;
        timer = globalThis.setTimeout(tryWarm, 2000);
        return;
      }
      warm();
    };
    timer = globalThis.setTimeout(tryWarm, 2500);
    return () => {
      cancelled = true;
      if (timer) globalThis.clearTimeout(timer);
    };
  }, [
    tenantCode,
    registryEntry?.tenantId,
    queryClient,
    dateBounds,
    pathname,
  ]);

  // Unknown route tenant — AuthGuard / redirect handles navigation.
  if (!registryEntry) {
    return null;
  }

  // Persist hydrate — AuthGuard gates private routes; avoid spinner flash.
  if (!skipAuth && !hydrated) {
    return null;
  }

  // While tenant config fetches, keep the real sidebar/top bar; TopProgressBar
  // covers data. Static registry config already drives nav.
  const hq6 = isHq6Tenant(tenantCode);
  const uposShell = isUposShellTenant(tenantCode);
  return (
    <div
      data-tenant={tenantCode}
      data-hq6={hq6 ? "true" : undefined}
      data-upos-shell={uposShell ? "true" : undefined}
      style={tenantAccentStyle(tenantCode)}
    >
      {/* UposAppShell loads its own styles; keep for non-shell HQ6 if any. */}
      {hq6 && !uposShell ? <Hq6UposStyles /> : null}
      {children}
    </div>
  );
}
