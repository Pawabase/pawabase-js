/**
 * Administer the environment's users, organizations and roles, with the environment's secret key (`pb_sk_…`).
 *
 * These are the people who sign in to *your* application, not the project's own team. Every call is scoped to one environment;
 * a user of one environment is never visible in another.
 *
 * ```ts
 * import { createClient } from "@pawabase/client";
 * import { admin } from "@pawabase/client/admin";
 *
 * const a = admin(createClient({ url, project, apiKey: "pb_sk_…", environment: "production" }));
 * await a.users.create({ email: "ada@example.com", password: "…", roles: ["editor"] });
 * await a.users.update(userId, { disabled: true });
 * await a.orgs.addMember("acme", { email: "ada@example.com", role: "admin" });
 * await a.ssoConnections.create({ name: "acme-okta", type: "oidc", organization: "acme", settings: { issuer, client_id, client_secret } });
 * ```
 */
import type { PawabaseClient } from "./client.js";
import { ConfigError } from "./errors.js";
import type { HttpClient } from "./http.js";
import { AUTH, Service, seg, type Api, type Body } from "./manage/base.js";
import { isSecretKey } from "./util.js";

class AdminService extends Service {
  protected override readonly prefix = AUTH;
}

export interface NewUser {
  email: string;
  password?: string;
  username?: string;
  name?: string;
  /** Default `true`: an operator vouches for the address. */
  emailVerified?: boolean;
  /** Visible to the user and editable by them. */
  userMetadata?: Body;
  /** Visible to your server only. */
  appMetadata?: Body;
  roles?: string[];
}

export interface UserChanges {
  name?: string;
  emailVerified?: boolean;
  /** Blocks sign-in and ends the user's sessions. */
  disabled?: boolean;
  password?: string;
  userMetadata?: Body;
  appMetadata?: Body;
  /** Replaces the user's roles. */
  roles?: string[];
  /** Clears a lockout after failed sign-ins. */
  unlock?: boolean;
}

export class Users extends AdminService {
  /** `search` matches email, username and name. `status`: `disabled`, `unverified`, `locked`, `mfa`, `no_mfa`. */
  search(options: { search?: string; status?: string; limit?: number; offset?: number } = {}): Promise<Api> {
    return this.get("/users", { limit: 50, offset: 0, ...options });
  }

  getUser(userId: string): Promise<Api> {
    return this.get(seg("users", userId));
  }

  /** Create an account without the sign-up restrictions (allow-lists; the password policy still applies). */
  create(user: NewUser): Promise<Api> {
    return this.post("/users", {
      email: user.email,
      password: user.password,
      username: user.username,
      name: user.name ?? "",
      email_verified: user.emailVerified ?? true,
      user_metadata: user.userMetadata ?? {},
      app_metadata: user.appMetadata ?? {},
      roles: user.roles ?? [],
    });
  }

  update(userId: string, changes: UserChanges): Promise<Api> {
    return this.patch(seg("users", userId), {
      name: changes.name,
      email_verified: changes.emailVerified,
      disabled: changes.disabled,
      password: changes.password,
      user_metadata: changes.userMetadata,
      app_metadata: changes.appMetadata,
      roles: changes.roles,
      unlock: changes.unlock,
    });
  }

  deleteUser(userId: string): Promise<Api> {
    return this.del(seg("users", userId));
  }

  /** The user's recent sign-ins and security events. */
  history(userId: string): Promise<Api> {
    return this.get(seg("users", userId, "history"));
  }

  /** What the user did over the last `weeks` weeks (at most 53): counts per day by kind (`signin`, `account`, `request`), totals, and a
   *  summary (last seen, failures, busiest hour, most used routes). */
  activity(userId: string, options: { weeks?: number } = {}): Promise<Api> {
    return this.get(seg("users", userId, "activity"), { weeks: options.weeks ?? 53 });
  }

  /** The user's sign-ins, account changes and requests in one feed, newest first. `type`: `signin`, `account` or `request`.
   *  Pass the answer's `next_before` as `before` for the next page. */
  timeline(userId: string, options: { type?: "signin" | "account" | "request"; limit?: number; before?: string } = {}): Promise<Api> {
    return this.get(seg("users", userId, "timeline"), { type: options.type, limit: options.limit ?? 50, before: options.before });
  }

  /** Everything the auth service holds about the user, as JSON (a data-access request). Records that the request was handled.
   *  Rows in your own tables are not included: they are your application's to export. */
  exportData(userId: string): Promise<Api> {
    return this.post(seg("users", userId, "privacy", "export"));
  }

  /** Delete the user and clear everything that could identify them (an erasure request). Final. `confirm` is their email address. */
  eraseData(userId: string, confirm: string): Promise<Api> {
    return this.post(seg("users", userId, "privacy", "erase"), { confirm });
  }

  /** Remove the user's second factors, so they can sign in with a password alone and enrol again. */
  resetMfa(userId: string): Promise<Api> {
    return this.post(seg("users", userId, "mfa", "reset"));
  }

  /** Give the user permissions directly, beyond their roles' (`posts:write`, `billing:*`). */
  grant(userId: string, permissions: string[]): Promise<Api> {
    return this.post(seg("users", userId, "permissions"), { permissions });
  }

  revoke(userId: string, permissions: string[]): Promise<Api> {
    return this.del(seg("users", userId, "permissions"), undefined, { permissions });
  }

  /** Sign the user out everywhere. */
  revokeSessions(userId: string): Promise<Api> {
    return this.post(seg("users", userId, "sessions", "revoke"));
  }

  revokeSession(userId: string, sessionId: string): Promise<Api> {
    return this.del(seg("users", userId, "sessions", sessionId));
  }

  devices(userId: string): Promise<Api> {
    return this.get(seg("users", userId, "devices"));
  }

  forgetDevice(userId: string, deviceId: string): Promise<Api> {
    return this.del(seg("users", userId, "devices", deviceId));
  }

  /** The user's own API keys (never the secrets). */
  apiKeys(userId: string): Promise<Api> {
    return this.get(seg("users", userId, "api-keys"));
  }
}

export class Privacy extends AdminService {
  /** The data requests handled so far (exports and erasures). They hold no personal data: the person's id and a hash of their address. */
  requests(options: { limit?: number } = {}): Promise<Api> {
    return this.get("/privacy/requests", { limit: options.limit ?? 50 });
  }
}

export class Roles extends AdminService {
  /** Roles with their permissions. */
  list(): Promise<Api> {
    return this.get("/roles");
  }

  /** Create or replace a role. Names are lowercase (`editor`, `org:billing`); permissions are `resource:action` patterns with `*` wildcards. */
  define(name: string, permissions: string[], options: { description?: string } = {}): Promise<Api> {
    return this.put("/roles", { name, description: options.description ?? "", permissions });
  }

  remove(name: string): Promise<Api> {
    return this.del(seg("roles", name));
  }
}

/** Organizations (tenants) and their members. A member's role is `owner`, `admin` or `member`. */
export class Orgs extends AdminService {
  list(): Promise<Api> {
    return this.get("/orgs");
  }

  getOrg(slug: string): Promise<Api> {
    return this.get(seg("orgs", slug));
  }

  create(slug: string, name: string, options: { ownerEmail?: string; metadata?: Body } = {}): Promise<Api> {
    return this.post("/orgs", { slug, name, owner_email: options.ownerEmail, metadata: options.metadata ?? {} });
  }

  /**
   * Change an organization. `metadata` and `appMetadata` replace what is there. `appMetadata` is data only your server can change
   * (a plan, a customer id). `maxMembers` sets the seats (`null` removes the limit), `requireMfa` makes members use a second factor,
   * and `suspended` stops everyone from working in it until it is set back to `false`.
   */
  update(
    slug: string,
    changes: { name?: string; metadata?: Body; appMetadata?: Body; maxMembers?: number | null; requireMfa?: boolean; suspended?: boolean },
  ): Promise<Api> {
    return this.patch(seg("orgs", slug), {
      ...(changes.name !== undefined ? { name: changes.name } : {}),
      ...(changes.metadata !== undefined ? { metadata: changes.metadata } : {}),
      ...(changes.appMetadata !== undefined ? { app_metadata: changes.appMetadata } : {}),
      ...(changes.maxMembers !== undefined ? { max_members: changes.maxMembers } : {}),
      ...(changes.requireMfa !== undefined ? { require_mfa: changes.requireMfa } : {}),
      ...(changes.suspended !== undefined ? { suspended: changes.suspended } : {}),
    });
  }

  remove(slug: string): Promise<Api> {
    return this.del(seg("orgs", slug));
  }

  /** Add an existing user straight in. */
  addMember(slug: string, member: { email: string; role?: string }): Promise<Api> {
    return this.post(seg("orgs", slug, "members"), { email: member.email, role: member.role ?? "member" });
  }

  setMemberRole(slug: string, userId: string, role: string): Promise<Api> {
    return this.patch(seg("orgs", slug, "members", userId), { role });
  }

  removeMember(slug: string, userId: string): Promise<Api> {
    return this.del(seg("orgs", slug, "members", userId));
  }

  /** Mail an invitation; `redirectTo` must be one of the environment's allowed redirect URLs. */
  invite(slug: string, invitation: { email: string; role?: string; redirectTo?: string }): Promise<Api> {
    return this.post(seg("orgs", slug, "invitations"), { email: invitation.email, role: invitation.role ?? "member", redirect_to: invitation.redirectTo });
  }
}

/** What a company login is set to. Provider details are `issuer`, `client_id`, `client_secret` (OIDC) or `idp_entity_id`, `idp_sso_url`, `idp_cert` (SAML). */
export interface SsoConnectionSettings {
  settings?: Body;
  /** Sign people in through it. Needs the provider details. */
  enabled?: boolean;
  /** Treat the addresses the provider sends as confirmed. Default `true`. */
  trustEmail?: boolean;
  /** The role newcomers get. Default `member`; never `owner`. */
  defaultRole?: string;
  /** The claim (OIDC) or attribute (SAML) that lists a person's groups. */
  groupsAttribute?: string;
  /** Group → role, applied at every sign-in. */
  roleMapping?: Record<string, string>;
  /** Refuse every other way in for people at the organization's verified domains. */
  required?: boolean;
}

/**
 * Company logins (enterprise SSO): each belongs to one organization and signs in the people at the email domains it verified,
 * making them members as they arrive.
 */
export class SsoConnections extends AdminService {
  list(): Promise<Api> {
    return this.get("/sso-connections");
  }

  getConnection(name: string): Promise<Api> {
    return this.get(seg("sso-connections", name));
  }

  /** Give an organization its company login. One per organization; the name is part of its addresses and cannot change. */
  create(connection: { name: string; type: "oidc" | "saml"; organization: string } & SsoConnectionSettings): Promise<Api> {
    return this.post("/sso-connections", { name: connection.name, type: connection.type, organization: connection.organization, ...wireSso(connection) });
  }

  /** Change a connection. `settings` are merged into what is stored; send an empty string to clear one. */
  update(name: string, changes: SsoConnectionSettings): Promise<Api> {
    return this.patch(seg("sso-connections", name), wireSso(changes));
  }

  /** Check the provider can be reached (OIDC discovery) or its certificate read (SAML). */
  test(name: string): Promise<Api> {
    return this.post(seg("sso-connections", name, "test"), {});
  }

  remove(name: string): Promise<Api> {
    return this.del(seg("sso-connections", name));
  }
}

function wireSso(changes: SsoConnectionSettings): Body {
  const pairs: [string, unknown][] = [
    ["settings", changes.settings],
    ["enabled", changes.enabled],
    ["trust_email", changes.trustEmail],
    ["default_role", changes.defaultRole],
    ["groups_attribute", changes.groupsAttribute],
    ["role_mapping", changes.roleMapping],
    ["required", changes.required],
  ];
  return Object.fromEntries(pairs.filter(([, value]) => value !== undefined));
}

export class Invitations extends AdminService {
  /** Pending and past invitations across organizations. */
  list(): Promise<Api> {
    return this.get("/invitations");
  }

  resend(invitationId: string, options: { redirectTo?: string } = {}): Promise<Api> {
    return this.post(seg("invitations", invitationId, "resend"), options.redirectTo ? { redirect_to: options.redirectTo } : {});
  }

  revoke(invitationId: string): Promise<Api> {
    return this.del(seg("invitations", invitationId));
  }
}

export class Sessions extends AdminService {
  /** Active sessions across users. */
  list(options: { limit?: number } = {}): Promise<Api> {
    return this.get("/sessions", options);
  }

  /** End one session (all its refresh tokens). */
  revoke(family: string): Promise<Api> {
    return this.del(seg("sessions", family));
  }
}

/** API keys users made for themselves. */
export class ApiKeys extends AdminService {
  list(options: { limit?: number } = {}): Promise<Api> {
    return this.get("/api-keys", options);
  }

  revoke(keyId: string): Promise<Api> {
    return this.del(seg("api-keys", keyId));
  }
}

export interface NewMachine {
  name: string;
  /** `agent` for an AI agent, `service` (default) for a job, backend or pipeline. */
  kind?: "service" | "agent";
  description?: string;
  /** Roles whose permissions the machine holds. */
  roles?: string[];
  /** Permissions granted directly, on top of its roles. */
  permissions?: string[];
  /** An organization the machine belongs to. */
  org?: string;
  /** Visible to your server and policies only. */
  appMetadata?: Body;
}

/**
 * Machine identities: services and AI agents that call your API as themselves, with roles and keys of their own. Turn them on in the
 * directory settings (`directory.machines.enabled`).
 */
export class Machines extends AdminService {
  list(): Promise<Api> {
    return this.get("/machines");
  }

  /** One machine, with its keys (never the secrets). */
  getMachine(machineId: string): Promise<Api> {
    return this.get(seg("machines", machineId));
  }

  create(input: NewMachine): Promise<Api> {
    const { appMetadata, ...rest } = input;
    return this.post("/machines", { ...rest, ...(appMetadata ? { app_metadata: appMetadata } : {}) });
  }

  /** Change what is given. `roles` and `permissions` replace the existing lists. `org: null` removes the organization. */
  update(
    machineId: string,
    input: { name?: string; description?: string; roles?: string[]; permissions?: string[]; org?: string | null; appMetadata?: Body; disabled?: boolean },
  ): Promise<Api> {
    const { appMetadata, ...rest } = input;
    return this.patch(seg("machines", machineId), { ...rest, ...(appMetadata ? { app_metadata: appMetadata } : {}) });
  }

  /** Stop every key of the machine at once. */
  disable(machineId: string): Promise<Api> {
    return this.update(machineId, { disabled: true });
  }

  enable(machineId: string): Promise<Api> {
    return this.update(machineId, { disabled: false });
  }

  delete(machineId: string): Promise<Api> {
    return this.del(seg("machines", machineId));
  }

  /** Make a key for the machine. The secret is in the answer once (`key`) and never again; `client_id` is the machine's id. */
  createKey(machineId: string, input: { name?: string; scopes?: string[]; expiresInDays?: number } = {}): Promise<Api> {
    return this.post(seg("machines", machineId, "keys"), {
      name: input.name ?? "",
      scopes: input.scopes ?? [],
      ...(input.expiresInDays ? { expires_in_days: input.expiresInDays } : {}),
    });
  }

  revokeKey(machineId: string, keyId: string): Promise<Api> {
    return this.del(seg("machines", machineId, "keys", keyId));
  }
}

export class Devices extends AdminService {
  /** Recent devices people signed in from. */
  list(options: { limit?: number } = {}): Promise<Api> {
    return this.get("/devices", options);
  }
}

/** Events, statistics, identity backup and the hosted pages. */
export class Insight extends AdminService {
  /** Authentication events (sign-ins, sign-ups, resets, MFA…). `failed` for failures only. */
  events(options: { kind?: string; failed?: boolean; limit?: number } = {}): Promise<Api> {
    return this.get("/events", { kind: options.kind, failed: options.failed ? "true" : undefined, limit: options.limit ?? 100 });
  }

  /** Counts of users, sign-ins, MFA use and failures. */
  stats(): Promise<Api> {
    return this.get("/stats");
  }

  /** Sign-ins over a period: who got in, who was refused and why. */
  insights(options: { minutes?: number } = {}): Promise<Api> {
    return this.get("/insights", { minutes: options.minutes ?? 60 });
  }

  /** Every identity (users, organizations, roles, factors) as a document. */
  backup(): Promise<Api> {
    return this.get("/backup");
  }

  /** Apply the `identities` of a backup. `dryRun` reports what would change. */
  restore(identities: Body, options: { replace?: boolean; dryRun?: boolean } = {}): Promise<Api> {
    return this.post("/restore", { identities, replace: options.replace ?? false, dry_run: options.dryRun ?? false });
  }

  /** The HTML a hosted sign-in page is served as for the branding being edited (the saved branding when omitted). */
  /** The claims a token profile would put in a token for this user (and organization), without issuing one. */
  previewTokenProfile(profile: Body, userId: string, options: { org?: string } = {}): Promise<Api> {
    return this.post("/token-profiles/preview", { profile, user_id: userId, ...(options.org ? { org: options.org } : {}) });
  }

  hostedSource(page: string, options: { branding?: Body; form?: Body } = {}): Promise<Api> {
    return this.post("/hosted-source", { page, branding: options.branding, form: options.form });
  }
}

export class Admin {
  readonly users: Users;
  readonly roles: Roles;
  readonly orgs: Orgs;
  readonly ssoConnections: SsoConnections;
  readonly invitations: Invitations;
  readonly sessions: Sessions;
  readonly apiKeys: ApiKeys;
  readonly machines: Machines;
  readonly devices: Devices;
  readonly insight: Insight;
  readonly privacy: Privacy;

  constructor(
    private readonly http: HttpClient,
    readonly environment: string,
  ) {
    this.users = new Users(http, environment);
    this.roles = new Roles(http, environment);
    this.orgs = new Orgs(http, environment);
    this.ssoConnections = new SsoConnections(http, environment);
    this.invitations = new Invitations(http, environment);
    this.sessions = new Sessions(http, environment);
    this.apiKeys = new ApiKeys(http, environment);
    this.machines = new Machines(http, environment);
    this.devices = new Devices(http, environment);
    this.insight = new Insight(http, environment);
    this.privacy = new Privacy(http, environment);
  }

  /** The same services for another environment the key may manage. */
  withEnvironment(name: string): Admin {
    return new Admin(this.http, name);
  }
}

/** User administration for the client's environment (or `environment`). Needs a secret key. */
export function admin(client: PawabaseClient<any>, environment?: string): Admin {
  if (!isSecretKey(client.options.apiKey)) {
    throw new ConfigError("User administration needs a secret key (pb_sk_…).");
  }
  return new Admin(client.http, environment ?? client.options.environment ?? "development");
}
