import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../context/AuthContext";
import { pendingCount } from "../api/namecards";
import { LanguageSwitcher } from "./LanguageSwitcher";
import {
  UsersIcon,
  ScanIcon,
  InboxIcon,
  CogIcon,
  LogoutIcon,
} from "./icons";

function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">
      {count > 99 ? "99+" : count}
    </span>
  );
}

export default function Layout() {
  const { t, i18n } = useTranslation();
  const isZh = i18n.resolvedLanguage?.startsWith("zh");
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const { data: countData } = useQuery({
    queryKey: ["namecard-count", "pending"],
    queryFn: pendingCount,
    refetchInterval: 30_000,
  });
  const pending = countData?.count ?? 0;

  const navItems = [
    { to: "/contacts", label: t("nav.contacts"), icon: UsersIcon },
    { to: "/import", label: t("nav.import"), icon: ScanIcon },
    { to: "/review", label: t("nav.review"), icon: InboxIcon, badge: pending },
    { to: "/settings", label: t("nav.settings"), icon: CogIcon },
  ];

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="flex h-full">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="flex h-14 items-center gap-2 border-b border-slate-100 px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
            C
          </div>
          <span className="text-base font-semibold tracking-tight">
            {t("app.name")}
          </span>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {navItems.map(({ to, label, icon: Icon, badge }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`
              }
            >
              <Icon />
              <span>{label}</span>
              {badge !== undefined && <Badge count={badge} />}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-100 p-3">
          <div className="flex items-center justify-between gap-2 px-2 py-1">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{user?.name}</p>
              <p className="truncate text-xs text-slate-400">{user?.email}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title={t("auth.logout")}
              className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <LogoutIcon />
            </button>
          </div>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 md:px-6">
          <div className="flex items-center gap-2 md:hidden">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
              C
            </div>
            <span className="text-base font-semibold tracking-tight">
              {t("app.name")}
            </span>
          </div>
          <div className="hidden md:block" />
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400 md:hidden">v{__APP_VERSION__}</span>
            <LanguageSwitcher />
            <button
              type="button"
              onClick={handleLogout}
              title={t("auth.logout")}
              className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 md:hidden"
            >
              <LogoutIcon />
            </button>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-4 pb-24 md:p-6 md:pb-6">
          <Outlet />
        </main>

        {/* Footer with version / build info */}
        <footer className="hidden shrink-0 items-center justify-between border-t border-slate-200 bg-white px-6 py-2 text-xs text-slate-400 md:flex">
          <span>{t("app.name")}</span>
          <span>
            v{__APP_VERSION__}
            {__BUILD_TIME__ &&
              ` · ${new Date(__BUILD_TIME__).toLocaleString(isZh ? "zh-CN" : "en")}`}
          </span>
        </footer>

        {/* Mobile bottom nav */}
        <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
          {navItems.map(({ to, label, icon: Icon, badge }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `relative flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors ${
                  isActive ? "text-indigo-600" : "text-slate-500"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="relative">
                    <Icon className="h-5 w-5" />
                    {badge !== undefined && badge > 0 && (
                      <span className="absolute -right-2.5 -top-1.5 inline-flex min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 py-px text-[10px] font-semibold leading-none text-white">
                        {badge > 99 ? "99+" : badge}
                      </span>
                    )}
                  </span>
                  <span className={isActive ? "text-indigo-600" : ""}>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}