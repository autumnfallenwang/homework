// Everyone signs in through homeportal (ADR 0018). The portal says who is asking and whether they are a parent or a
// child here; homework keeps which student profile a child is (services/members.ts).

import {
  createPortalClient,
  type FamilyMember,
  type PortalEnv,
  portalAuth,
} from "@homeportal/client";
import type { MiddlewareHandler } from "hono";
import { config } from "./config.js";
import { log } from "./lib/logger.js";

/** What homework needs from the portal. Route tests stand in for it (test/portal.ts). */
export interface Portal {
  /** Signed in to the portal with access to homework. Otherwise 401, 403 or 503, as @homeportal/client answers. */
  check: MiddlewareHandler<PortalEnv>;
  /** Everyone with access to homework, for the "who is this child" picker. Needs HOMEPORTAL_APP_SECRET. */
  family: () => Promise<FamilyMember[]>;
  /** The portal's web address, for links to it. */
  webUrl: string;
}

export function realPortal(): Portal {
  const client = createPortalClient({ app: "homework" });
  return {
    check: portalAuth({
      app: "homework",
      client,
      // A change must come from homework's own web: the addresses CORS allows. In the cluster that is the address the
      // portal has for homework; in local development, localhost.
      origins: config.corsOrigins,
      onUnavailable: (err) =>
        log.warn({ event: "portal.unavailable", err }, "the portal couldn't be asked"),
    }),
    family: () => client.family(),
    webUrl: client.webUrl,
  };
}
