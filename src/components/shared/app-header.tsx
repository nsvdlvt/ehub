"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { HelpCircle, LogOut, Menu, Settings, UserCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { NotificationCenter } from "@/components/shared/notification-center";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/utils/cn";
import { toast } from "sonner";

interface AppHeaderProps {
  userId: string;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  roleLabel: string;
  classNameLabel?: string;
  settingsHref?: string;
  onOpenMobileMenu: () => void;
}

export function AppHeader({
  userId,
  fullName,
  email,
  avatarUrl,
  roleLabel,
  classNameLabel,
  settingsHref = "/profile",
  onOpenMobileMenu,
}: AppHeaderProps) {
  const router = useRouter();

  const handleLogout = async () => {
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
      toast.success("Đã đăng xuất an toàn");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Không thể đăng xuất");
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-card/90 px-4 backdrop-blur-md sm:px-6">
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onOpenMobileMenu}
          className="lg:hidden"
          aria-label="Mở menu"
        >
          <Menu className="h-5 w-5" />
        </Button>
        <div className="flex items-center gap-2 min-w-0">
          <span className="hidden sm:inline-flex rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
            {roleLabel}
          </span>
          {classNameLabel ? (
            <span className="truncate max-w-[180px] sm:max-w-[280px] rounded-full border border-border bg-muted/60 px-2.5 py-1 text-xs font-semibold text-foreground">
              {classNameLabel}
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" asChild aria-label="Trợ giúp" title="Trợ giúp">
          <Link href="/help">
            <HelpCircle className="h-4 w-4" />
          </Link>
        </Button>
        <ThemeToggle />
        <NotificationCenter userId={userId} />

        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-2.5 py-1.5 text-left transition-colors hover:bg-secondary cursor-pointer"
            >
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={fullName}
                  className="h-7 w-7 rounded-lg object-cover"
                />
              ) : (
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-xs font-semibold text-primary-foreground">
                  {getInitials(fullName || email)}
                </div>
              )}
              <div className="hidden md:block max-w-[160px]">
                <p className="truncate text-xs font-semibold leading-tight">
                  {fullName || "Người dùng"}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">{email}</p>
              </div>
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={8}
              className="z-50 w-56 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl"
            >
              <div className="border-b border-border px-2.5 py-2 mb-1">
                <p className="truncate text-sm font-medium">{fullName || "Người dùng"}</p>
                <p className="truncate text-xs text-muted-foreground">{email}</p>
              </div>
              <DropdownMenu.Item asChild>
                <Link
                  href="/profile"
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none hover:bg-secondary"
                >
                  <UserCircle className="h-4 w-4 text-muted-foreground" />
                  Hồ sơ
                </Link>
              </DropdownMenu.Item>
              <DropdownMenu.Item asChild>
                <Link
                  href={settingsHref}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none hover:bg-secondary"
                >
                  <Settings className="h-4 w-4 text-muted-foreground" />
                  Cài đặt
                </Link>
              </DropdownMenu.Item>
              <DropdownMenu.Separator className="my-1 h-px bg-border" />
              <DropdownMenu.Item
                onSelect={handleLogout}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-destructive outline-none hover:bg-destructive/10"
              >
                <LogOut className="h-4 w-4" />
                Đăng xuất
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </header>
  );
}
