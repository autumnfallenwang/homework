"use client";

import { ExternalLink } from "lucide-react";
import { useMe } from "@/components/auth/session-gate";
import { SettingsSection } from "@/components/settings/section";
import { portalAccountUrl } from "@/lib/api";

export const ROLE_LABEL = { parent: "Parent", child: "Child" } as const;

/**
 * Your own account (ADR 0018) — the same page for both roles. You sign in to the portal, so your name, email and
 * password are the portal's and change there; homework shows them, with your role here.
 */
export function AccountSettings() {
  const me = useMe();
  const rows: Array<[string, string]> = [
    ["Name", me.user.name],
    ["Email", me.user.email],
    ["Role", ROLE_LABEL[me.user.role]],
    ...(me.child ? ([["Student profile", me.child.displayName]] as Array<[string, string]>) : []),
  ];
  return (
    <div className="space-y-5">
      <SettingsSection
        title="Profile"
        help="You sign in to the portal: your name, email and password are changed there."
      >
        <dl className="space-y-0.5">
          {rows.map(([label, value]) => (
            <div
              key={label}
              className="flex items-baseline justify-between gap-3 py-1.5 text-[0.8125rem]"
            >
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="truncate font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <a
          href={portalAccountUrl(me)}
          className="mt-3 inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-primary hover:underline"
        >
          Change them in the portal
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </SettingsSection>
    </div>
  );
}
