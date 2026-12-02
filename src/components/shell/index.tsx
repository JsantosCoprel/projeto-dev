import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Migalha } from "@/config/navigation";

export function PageShell({
  header,
  children,
  className,
}: {
  header?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto w-full max-w-7xl animate-fade-in px-4 py-8 sm:px-6 lg:px-8", className)}>
      {header}
      <div className="mt-8">{children}</div>
    </div>
  );
}

export function PageHeader({
  breadcrumb,
  title,
  description,
  primaryAction,
  secondaryActions,
  icon,
}: {
  breadcrumb?: Migalha[];
  title: ReactNode;
  description?: ReactNode;
  primaryAction?: ReactNode;
  secondaryActions?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <header className="space-y-2">
      {breadcrumb?.length ? (
        <nav className="flex items-center gap-1 text-xs text-muted-foreground">
          {breadcrumb.map((m, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="h-3 w-3" />}
              {m.to ? (
                <Link to={m.to} className="transition-colors hover:text-white">
                  {m.label}
                </Link>
              ) : (
                <span>{m.label}</span>
              )}
            </span>
          ))}
        </nav>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          {icon ? (
            <div className="mt-1 flex h-10 w-10 items-center justify-center rounded-xl border border-gray-800 bg-gray-900/60 text-white/80 [&_svg]:h-5 [&_svg]:w-5">
              {icon}
            </div>
          ) : null}
          <div>
            <h1 className="text-gradient pb-1 text-3xl font-medium leading-tight md:text-4xl">{title}</h1>
            {description ? <div className="mt-1 max-w-3xl text-sm text-gray-400">{description}</div> : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {secondaryActions}
          {primaryAction}
        </div>
      </div>
    </header>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-800 bg-gray-900/20 px-6 py-14 text-center",
        className,
      )}
    >
      {icon ? (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-gray-800 bg-gray-900/60 text-white/80 [&_svg]:h-6 [&_svg]:w-6">
          {icon}
        </div>
      ) : null}
      <h3 className="text-base font-medium text-white">{title}</h3>
      {description ? <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function LoadingSkeleton({ label = "Carregando…" }: { variant?: string; label?: string }) {
  return (
    <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> {label}
    </div>
  );
}
