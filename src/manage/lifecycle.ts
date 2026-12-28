import { STUDIO, Service, type Api } from "./base.js";

/** The project's definitions as `.pwa` code. An instance is one project. */
export class Environments extends Service {
  protected override readonly prefix = STUDIO;

  /** This project written as `.pwa` files, with a `revision`. `data` adds sample rows. */
  code(options: { data?: boolean } = {}): Promise<Api> {
    return this.get("/code", options.data ? { data: "true" } : undefined);
  }

  /** What deploying `files` would change, and the problems in them. */
  planCode(files: Record<string, string>, options: { variables?: Record<string, string> } = {}): Promise<Api> {
    return this.post("/code/plan", { files, variables: options.variables ?? {} });
  }

  /** Make this project match `files`. */
  deployCode(files: Record<string, string>, options: { variables?: Record<string, string>; revision?: string; allowDestructive?: boolean } = {}): Promise<Api> {
    return this.post("/code/deploy", {
      files,
      variables: options.variables ?? {},
      revision: options.revision,
      allow_destructive: options.allowDestructive ?? false,
    });
  }

  /** Build an app written in `.pwa` into this project, which must still be empty. */
  installApp(files: Record<string, string>, options: { variables?: Record<string, string> } = {}): Promise<Api> {
    return this.post("/code/install", { files, variables: options.variables ?? {} });
  }

  /** What an app declares and the variables it needs. */
  checkApp(files: Record<string, string>, options: { variables?: Record<string, string> } = {}): Promise<Api> {
    return this.post("/code/check", { files, variables: options.variables ?? {} });
  }

  /** Build this empty project from an app. */
  createFromApp(files: Record<string, string>, options: { variables?: Record<string, string> } = {}): Promise<Api> {
    return this.installApp(files, options);
  }

  /** Re-read the deployed function code now. */
  reloadCode(): Promise<Api> {
    return this.post("/code/reload");
  }
}
