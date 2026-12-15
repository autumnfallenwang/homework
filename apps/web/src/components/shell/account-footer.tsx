"use client";

import { LayoutGrid } from "lucide-react";
import Link from "next/link";
import { useMe } from "@/components/auth/session-gate";
import { ROLE_LABEL } from "@/components/settings/account-settings";
import { accountPathFor } from "@/lib/api";

/**
 * Who is signed in, and the way back to the portal — every sidebar. The same two
 * lines for every role (name, then role); clicking them opens your Account
 * settings. Signing out is the portal's (ADR 0018).
 */
export function AccountFooter({
  collapsed = false,
  inline = false,
  railOnMobile = false,
}: {
  collapsed?: boolean;
  /** Inside a header bar (the child's phone layout): no top rule, no padding. */
  inline?: boolean;
  /** In a sidebar that is an icon rail on phones: hide the name there. */
  railOnMobile?: boolean;
}) {
  const me = useMe();

  return (
    <div className={`flex items-center gap-2 ${inline ? "" : "border-t px-2.5 py-2.5"}`}>
      {!collapsed && (
        <Link
          href={accountPathFor(me.user.role)}
          title="Account settings"
          className={`-mx-1 min-w-0 flex-1 rounded-md px-1 py-0.5 hover:bg-secondary/50 ${
            railOnMobile ? "hidden md:block" : ""
          }`}
          data-testid="account-link"
        >
          <p className="truncate text-[0.75rem] font-medium" data-testid="signed-in-name">
            {me.user.name}
          </p>
          <p
            className="truncate text-[0.6875rem] text-muted-foreground"
            data-testid="signed-in-role"
          >
            {ROLE_LABEL[me.user.role]}
          </p>
        </Link>
      )}
      <a
        href={me.portalUrl}
        title="Back to the portal"
        aria-label="Back to the portal"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
        data-testid="portal-link"
      >
        <LayoutGrid className="h-3.5 w-3.5" />
      </a>
    </div>
  );
}
