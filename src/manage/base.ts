import type { HttpClient } from "../http.js";
import type { QueryValue } from "../util.js";

/** What the management plane answers: a JSON document (lists are `{ data: [...] }`). */
export type Api = Record<string, any>;
export type Query = Record<string, QueryValue | QueryValue[]>;
export type Body = Record<string, unknown>;

export const REST = "/rest/v1/manage";
export const STORAGE = "/storage/v1/manage";
export const REALTIME = "/realtime/v1/manage";
export const FLOWS = "/flows/v1/manage";
export const AUTH = "/auth/v1/manage";
export const PLATFORM = "/platform/v1";
export const MAIL = "/mail/v1/manage";
export const OPS = "/ops/v1/manage";
export const STUDIO = "/studio/v1/manage";
export const AI = "/ai/v1/manage";

/** URL path segments, each encoded: `seg("flows", name, "run")` → `/flows/<name>/run`. */
export function seg(...parts: Array<string | number>): string {
  return "/" + parts.map((part) => encodeURIComponent(String(part))).join("/");
}

/** Everything a management service shares: the service prefix a call is for, and the five verbs. */
export class Service {
  protected readonly prefix: string = "";

  constructor(
    protected readonly http: HttpClient,
    private readonly environmentName: string,
  ) {}

  /** Kept so older callers that still read `environment` do not break; the instance has one environment. */
  get environment(): string {
    return this.environmentName;
  }

  protected path(suffix = ""): string {
    return `${this.prefix}${suffix}`;
  }

  protected get<T = Api>(suffix = "", query?: Query): Promise<T> {
    return this.http.request<T>({ path: this.path(suffix), ...(query ? { query } : {}) });
  }

  protected post<T = Api>(suffix = "", body?: unknown, query?: Query): Promise<T> {
    return this.http.request<T>({ method: "POST", path: this.path(suffix), body, ...(query ? { query } : {}) });
  }

  protected put<T = Api>(suffix: string, body?: unknown, query?: Query): Promise<T> {
    return this.http.request<T>({ method: "PUT", path: this.path(suffix), body, ...(query ? { query } : {}) });
  }

  protected patch<T = Api>(suffix: string, body?: unknown, query?: Query): Promise<T> {
    return this.http.request<T>({ method: "PATCH", path: this.path(suffix), body, ...(query ? { query } : {}) });
  }

  protected del<T = Api>(suffix: string, query?: Query, body?: unknown): Promise<T> {
    return this.http.request<T>({ method: "DELETE", path: this.path(suffix), ...(query ? { query } : {}), ...(body !== undefined ? { body } : {}) });
  }

  /** A call whose path is already complete. */
  protected call<T = Api>(method: string, path: string, options: { body?: unknown; query?: Query; parse?: "json" | "text" | "response" } = {}): Promise<T> {
    return this.http.request<T>({ method, path, ...options });
  }
}

/**
 * A kind of definition the instance holds (`flows`, `policies`, `webhooks`…): list, get, create, replace, remove.
 * A definition is addressed by its name
 * (inbound hooks: their slug).
 */
export class Definitions extends Service {
  protected readonly kind: string = "";

  list(): Promise<Api> {
    return this.get(seg(this.kind));
  }

  getOne(key: string): Promise<Api> {
    return this.get(seg(this.kind, key));
  }

  create(body: Body): Promise<Api> {
    return this.post(seg(this.kind), body);
  }

  replace(key: string, body: Body): Promise<Api> {
    return this.put(seg(this.kind, key), body);
  }

  remove(key: string): Promise<Api> {
    return this.del(seg(this.kind, key));
  }
}
