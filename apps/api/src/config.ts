/**
 * Centralized environment configuration.
 *
 * Dev reads `apps/api/.env` via `tsx --env-file`; prod relies on env vars
 * injected by the container runtime (Helm chart in M07). Same code, different
 * values at runtime.
 */
export const config = {
  /** Postgres connection string. Optional until M02 wires the DB client. */
  databaseUrl: process.env.DATABASE_URL,
  /** HTTP server port. */
  apiPort: Number(process.env.API_PORT ?? 3001),
  /** Log verbosity. */
  logLevel: process.env.LOG_LEVEL ?? "info",
  /** Origins allowed by CORS. */
  corsOrigins: (process.env.CORS_ORIGINS ?? "http://localhost:3000")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  /**
   * IANA timezone for the scheduler's fire times and the digest's "today".
   * Node reads `TZ` natively for local Date math; we also pass it to node-cron.
   * Defaults to America/New_York (set TZ on the M07 Deployment).
   */
  tz: process.env.TZ ?? "America/New_York",
  /**
   * The key the stored TeacherEase and SMTP passwords are sealed with
   * (lib/credentials.ts, ADR 0010). Required: index.ts refuses to start without
   * it. It holds the same value BETTER_AUTH_SECRET did until homework moved to
   * the portal (ADR 0018), so nothing had to be sealed again. Tests get a fixed one.
   */
  credentialsSecret:
    process.env.CREDENTIALS_SECRET ??
    (process.env.NODE_ENV === "test" ? "test-only-credentials-secret-0123456789" : undefined),
  /**
   * llmgw, the cluster's LLM gateway (ADR 0014). The in-cluster name also works
   * on arch, where /etc/hosts points it at the Service IP.
   */
  llmGatewayUrl: process.env.LLM_GATEWAY_URL?.trim() || "http://llmgw.llmgw.svc.cluster.local",
  /** The web's address, for links in emails: the first CORS origin. */
  webUrl: (process.env.CORS_ORIGINS ?? "http://localhost:3000").split(",")[0]?.trim() ?? "",
} as const;
