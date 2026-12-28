import type { HttpClient } from "./http.js";
import type { QueryValue } from "./util.js";
import { encodePath } from "./util.js";

export interface CallOptions {
  headers?: Record<string, string>;
  signal?: AbortSignal | null | undefined;
  timeoutMs?: number;
  /** Allow retrying a `POST` after a network failure. Only when running it twice is harmless. */
  idempotent?: boolean;
}

function pass(options: CallOptions): {
  headers?: Record<string, string>;
  signal?: AbortSignal | null | undefined;
  timeoutMs?: number;
  idempotent?: boolean;
} {
  return {
    ...(options.headers ? { headers: options.headers } : {}),
    signal: options.signal,
    ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
    ...(options.idempotent !== undefined ? { idempotent: options.idempotent } : {}),
  };
}

/**
 * Flows with an HTTP trigger that has no path, invoked at `/flows/v1/<name>`.
 * (Flows bound to a path are reached as routes, see {@link RoutesClient}.)
 */
export class FlowsClient {
  constructor(private readonly http: HttpClient) {}

  /**
   * Run a flow and return its response body: whatever its `response.return` block sends,
   * or `{ data: … }` with the flow's result when it has none.
   */
  run<T = unknown>(name: string, input?: unknown, options: CallOptions = {}): Promise<T> {
    return this.http.request<T>({
      method: "POST",
      path: `/flows/v1/${encodePath(name)}`,
      body: input === undefined ? undefined : input,
      ...pass(options),
    });
  }
}

export interface RouteOptions extends CallOptions {
  query?: Record<string, QueryValue | QueryValue[]>;
  body?: unknown;
}

/** Custom routes you defined, served under `/rest/v1/<path>`. */
export class RoutesClient {
  constructor(private readonly http: HttpClient) {}

  call<T = unknown>(method: string, path: string, options: RouteOptions = {}): Promise<T> {
    return this.http.request<T>({
      method,
      path: `/rest/v1/${encodePath(path.replace(/^\/+/, ""))}`,
      ...(options.query ? { query: options.query } : {}),
      ...(options.body !== undefined ? { body: options.body } : {}),
      ...pass(options),
    });
  }

  get<T = unknown>(path: string, options: Omit<RouteOptions, "body"> = {}): Promise<T> {
    return this.call<T>("GET", path, options);
  }
  post<T = unknown>(path: string, body?: unknown, options: Omit<RouteOptions, "body"> = {}): Promise<T> {
    return this.call<T>("POST", path, { ...options, body });
  }
  put<T = unknown>(path: string, body?: unknown, options: Omit<RouteOptions, "body"> = {}): Promise<T> {
    return this.call<T>("PUT", path, { ...options, body });
  }
  patch<T = unknown>(path: string, body?: unknown, options: Omit<RouteOptions, "body"> = {}): Promise<T> {
    return this.call<T>("PATCH", path, { ...options, body });
  }
  delete<T = unknown>(path: string, options: Omit<RouteOptions, "body"> = {}): Promise<T> {
    return this.call<T>("DELETE", path, options);
  }
}

export interface FunctionCallOptions extends CallOptions {
  /** Default `POST`. With `GET` or `HEAD` the body is left out. */
  method?: string;
  /** What comes after the function's name: `"orders/42"` is `/functions/v1/<name>/orders/42`. */
  path?: string;
  query?: Record<string, QueryValue>;
}

export interface QueueOptions extends CallOptions {
  /** Seconds to wait before it runs, up to 30 days. */
  delay?: number;
  /** With the same key it is queued once. */
  key?: string;
}

/** Your functions, at `/functions/v1/<name>`. The signed-in person's token goes along. */
export class FunctionsClient {
  constructor(private readonly http: HttpClient) {}

  private address(name: string, path?: string): string {
    return `/functions/v1/${encodePath(name)}${path ? `/${encodePath(path.replace(/^\/+/, ""))}` : ""}`;
  }

  /** Call a function and return its answer. An answer that is not a success throws an `ApiError`. */
  call<T = unknown>(name: string, body?: unknown, options: FunctionCallOptions = {}): Promise<T> {
    const method = (options.method ?? "POST").toUpperCase();
    return this.http.request<T>({
      method,
      path: this.address(name, options.path),
      ...(options.query ? { query: options.query } : {}),
      ...(body !== undefined && method !== "GET" && method !== "HEAD" ? { body } : {}),
      ...pass(options),
    });
  }

  /** Run a function in the background. Returns at once with the id of the run. */
  queue(name: string, body?: unknown, options: QueueOptions = {}): Promise<{ id: string; already?: boolean }> {
    return this.http.request({
      method: "POST",
      path: this.address(name),
      query: {
        queue: 1,
        ...(options.delay !== undefined ? { delay: options.delay } : {}),
        ...(options.key !== undefined ? { key: options.key } : {}),
      },
      ...(body !== undefined ? { body } : {}),
      ...pass(options),
    });
  }
}
