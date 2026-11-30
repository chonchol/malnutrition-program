"use client";

import {
    BarChart3,
    ChevronLeft,
    ChevronRight,
    LayoutDashboard,
    LogOut,
    Menu,
    MessageCircle,
    Plus,
    TrendingUp,
    UserPlus,
    Users,
    X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const links = [
    { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
    { href: "/dashboard/reports", label: "Reports", icon: BarChart3 },
    { href: "/dashboard/charts", label: "Analytics", icon: TrendingUp },
    { href: "/patients/new", label: "New assessment", icon: Plus },
    { href: "/dashboard/chat", label: "AI Assistant", icon: MessageCircle },
    { href: "/dashboard/users", label: "Field users", icon: UserPlus, adminOnly: true, exact: true },
    { href: "/dashboard/users/report", label: "User report", icon: Users, adminOnly: true },
];

export default function AdminSidebar({
    hidden,
    onToggle,
    onLogout,
    isAdmin = false,
}) {
    const pathname = usePathname();
    const [mobileOpen, setMobileOpen] = useState(false);
    const visibleLinks = links.filter((link) => !link.adminOnly || isAdmin);

    return (
        <>
            {mobileOpen && (
                <button
                    type="button"
                    aria-label="Close sidebar"
                    onClick={() => setMobileOpen(false)}
                    className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
                />
            )}
            <button
                type="button"
                onClick={() => setMobileOpen((open) => !open)}
                className={`fixed top-4 z-50 rounded-xl border border-slate-200 bg-white/90 p-2 text-slate-700 shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 lg:hidden ${mobileOpen ? "left-[17rem]" : "left-4"}`}
                aria-label={mobileOpen ? "Close sidebar" : "Open sidebar"}
                aria-expanded={mobileOpen}
                title={mobileOpen ? "Close sidebar" : "Open sidebar"}
            >
                {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <button
                type="button"
                onClick={onToggle}
                className={`fixed top-4 z-50 hidden rounded-xl border border-slate-200 bg-white/90 p-2 text-slate-700 shadow-lg hover:border-emerald-400 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 lg:inline-flex ${hidden ? "left-4" : "left-[17rem]"}`}
                aria-label={hidden ? "Show sidebar" : "Hide sidebar"}
                title={hidden ? "Show sidebar" : "Hide sidebar"}
            >
                {hidden ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
            </button>

            <aside
                className={`glass fixed left-0 top-0 z-40 flex h-screen w-64 flex-col overflow-y-auto transition-transform duration-200 ${mobileOpen ? "translate-x-0" : "-translate-x-full"} ${hidden ? "lg:pointer-events-none lg:-translate-x-full" : "lg:translate-x-0"}`}
            >
                <div className="border-b border-slate-200 p-4 dark:border-slate-700">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-sky-500 to-emerald-400 text-sm font-bold text-white">
                            <span>H</span>
                        </div>
                        <div>
                            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-500">
                                HAEFA
                            </p>
                            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                Dashboard
                            </h2>
                        </div>
                    </div>
                </div>

                <nav className="flex-1 space-y-2 p-4">
                    {visibleLinks.map((link) => {
                        const active = link.exact
                            ? pathname === link.href
                            : pathname === link.href || pathname.startsWith(link.href + "/");
                        const Icon = link.icon;
                        return (
                            <Link
                                key={link.href}
                                href={link.href}
                                onClick={() => setMobileOpen(false)}
                                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${active
                                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-100"
                                    : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                    }`}
                            >
                                <Icon size={20} className="shrink-0" />
                                <span className="truncate">{link.label}</span>
                            </Link>
                        );
                    })}
                </nav>

                <div className="border-t border-slate-200 p-4 dark:border-slate-700">
                    {onLogout && (
                        <button
                            onClick={onLogout}
                            className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-red-50 dark:text-slate-200 dark:hover:bg-red-900/20"
                        >
                            <LogOut size={20} className="shrink-0" />
                            <span className="truncate">Logout</span>
                        </button>
                    )}
                </div>
            </aside>
        </>
    );
}
