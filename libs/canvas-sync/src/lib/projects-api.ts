/** The project as the Projects API returns it (structurally @nx-learning/project-data Project plus times). */
export interface ApiProject {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
}
export type AccessRole = 'OWNER' | 'EDITOR' | 'VIEWER';
export interface AccessibleProject extends ApiProject { accessRole: AccessRole }
export type CollaboratorRole = 'EDITOR' | 'VIEWER';
export interface Collaborator { id: string; userId: string; role: CollaboratorRole; email: string | null }
export type ApiErrorCode =
  | "UNAUTHORIZED"
  | "VALIDATION_ERROR"
  | "PROJECT_NOT_FOUND"
  | "SLUG_CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "FORBIDDEN"
  | "MEMBERSHIP_CONFLICT"
  | "COLLABORATOR_NOT_FOUND"
  | "RECIPIENT_UNAVAILABLE"
  | "LOOKUP_RATE_LIMITED"
  | "RATE_LIMIT_UNAVAILABLE"
  | "UNAVAILABLE";
export class ProjectsApiError extends Error {
  constructor(public readonly code: ApiErrorCode) {
    super(code);
  }
}
function project(value: unknown): value is ApiProject {
  if (!value || typeof value !== "object") return false;
  const p = value as Record<string, unknown>;
  return (
    typeof p.id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      p.id,
    ) &&
    typeof p.name === "string" &&
    typeof p.slug === "string" &&
    typeof p.createdAt === "string" &&
    Number.isFinite(Date.parse(p.createdAt)) &&
    new Date(p.createdAt).toISOString() === p.createdAt &&
    typeof p.updatedAt === "string" &&
    Number.isFinite(Date.parse(p.updatedAt)) &&
    new Date(p.updatedAt).toISOString() === p.updatedAt
  );
}
function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
function accessibleProject(value: unknown): value is AccessibleProject {
  if (!project(value)) return false;
  const role = (value as ApiProject & { accessRole?: unknown }).accessRole;
  return role === 'OWNER' || role === 'EDITOR' || role === 'VIEWER';
}
function collaborator(value: unknown): value is Collaborator {
  const item = record(value);
  return !!item && typeof item.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id) &&
    typeof item.userId === 'string' && !!item.userId && (item.role === 'EDITOR' || item.role === 'VIEWER') &&
    (typeof item.email === 'string' || item.email === null);
}
const PRIVATE_LAN = /^(10\.\d{1,3}|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$/;
export class ProjectsApi {
  private readonly origin: string;
  constructor(
    origin: string,
    private readonly token: () => Promise<string | null>,
    // Dev-only opt-in (mobile app in __DEV__, phone in Expo Go): plain http also to a private Wi-Fi address.
    allowPrivateLanHttp = false,
  ) {
    if (!origin?.trim()) throw new Error("API origin is required");
    const url = new URL(origin);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.origin !== origin ||
      url.username ||
      url.password ||
      (url.protocol === "http:" &&
        !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
        !(allowPrivateLanHttp && PRIVATE_LAN.test(url.hostname)))
    )
      throw new Error("Invalid API origin");
    this.origin = origin;
  }
  private async request(
    method: string,
    path: string,
    body?: unknown,
    signal?: AbortSignal,
  ): Promise<unknown> {
    let token: string | null;
    try {
      token = await this.token();
    } catch {
      throw new ProjectsApiError("UNAUTHORIZED");
    }
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (!token) throw new ProjectsApiError("UNAUTHORIZED");
    let response: Response;
    try {
      response = await fetch(`${this.origin}/api/projects${path}`, {
        method,
        signal,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ProjectsApiError("UNAVAILABLE");
    }
    if (!response.ok) {
      let body: Record<string, unknown> | null = null;
      try {
        body = record(await response.json());
      } catch {
        /* Invalid error response. */
      }
      const code = record(body?.error)?.code;
      const expected: Record<number, ApiErrorCode> = {
        400: "VALIDATION_ERROR",
        401: "UNAUTHORIZED",
        404: "PROJECT_NOT_FOUND",
        409: "SLUG_CONFLICT",
        413: "PAYLOAD_TOO_LARGE",
      };
      const mapped = expected[response.status];
      const sharingCodes: ApiErrorCode[] = ['FORBIDDEN', 'MEMBERSHIP_CONFLICT', 'COLLABORATOR_NOT_FOUND', 'RECIPIENT_UNAVAILABLE', 'LOOKUP_RATE_LIMITED', 'RATE_LIMIT_UNAVAILABLE'];
      const sharingStatus: Record<string, number> = { FORBIDDEN: 403, MEMBERSHIP_CONFLICT: 409, COLLABORATOR_NOT_FOUND: 404, RECIPIENT_UNAVAILABLE: 422, LOOKUP_RATE_LIMITED: 429, RATE_LIMIT_UNAVAILABLE: 503 };
      throw new ProjectsApiError(
        response.status === 401
          ? "UNAUTHORIZED"
          : typeof code === 'string' && sharingCodes.includes(code as ApiErrorCode) && sharingStatus[code] === response.status
            ? code as ApiErrorCode
          : mapped && code === mapped
            ? mapped
            : "UNAVAILABLE",
      );
    }
    const status = method === "POST" ? 201 : method === "DELETE" ? 204 : 200;
    if (response.status !== status) throw new ProjectsApiError("UNAVAILABLE");
    if (status === 204) return null;
    try {
      return await response.json();
    } catch {
      throw new ProjectsApiError("UNAVAILABLE");
    }
  }
  async list(signal?: AbortSignal): Promise<ApiProject[]> {
    const body = record(await this.request("GET", "", undefined, signal));
    if (!Array.isArray(body?.projects) || !body.projects.every(project))
      throw new ProjectsApiError("UNAVAILABLE");
    return body.projects;
  }
  async listShared(signal?: AbortSignal): Promise<AccessibleProject[]> {
    const body = record(await this.request('GET', '/shared', undefined, signal));
    if (!Array.isArray(body?.projects) || !body.projects.every((item: unknown) => accessibleProject(item) && item.accessRole !== 'OWNER'))
      throw new ProjectsApiError('UNAVAILABLE');
    return body.projects;
  }
  async detail(id: string, signal?: AbortSignal): Promise<AccessibleProject> {
    const body = record(await this.request('GET', `/${encodeURIComponent(id)}`, undefined, signal));
    if (!accessibleProject(body?.project) || body.project.id !== id) throw new ProjectsApiError('UNAVAILABLE');
    return body.project;
  }
  async collaborators(id: string, signal?: AbortSignal): Promise<Collaborator[]> {
    const body = record(await this.request('GET', `/${encodeURIComponent(id)}/collaborators`, undefined, signal));
    if (!Array.isArray(body?.collaborators) || !body.collaborators.every(collaborator)) throw new ProjectsApiError('UNAVAILABLE');
    return body.collaborators;
  }
  private async collaboratorMutation(method: string, path: string, input: unknown, signal?: AbortSignal): Promise<Collaborator> {
    const body = record(await this.request(method, path, input, signal));
    if (!collaborator(body?.collaborator)) throw new ProjectsApiError('UNAVAILABLE');
    return body.collaborator;
  }
  grant(id: string, email: string, role: CollaboratorRole, signal?: AbortSignal) {
    return this.collaboratorMutation('POST', `/${encodeURIComponent(id)}/collaborators`, { email, role }, signal);
  }
  changeRole(id: string, memberId: string, role: CollaboratorRole, signal?: AbortSignal) {
    return this.collaboratorMutation('PATCH', `/${encodeURIComponent(id)}/collaborators/${encodeURIComponent(memberId)}`, { role }, signal);
  }
  async revoke(id: string, memberId: string, signal?: AbortSignal) {
    await this.request('DELETE', `/${encodeURIComponent(id)}/collaborators/${encodeURIComponent(memberId)}`, undefined, signal);
  }
  private async mutation(
    method: string,
    path: string,
    name: string,
    signal?: AbortSignal,
  ): Promise<ApiProject> {
    const body = record(await this.request(method, path, { name }, signal));
    if (!project(body?.project)) throw new ProjectsApiError("UNAVAILABLE");
    return body.project;
  }
  create(name: string, signal?: AbortSignal) {
    return this.mutation("POST", "", name, signal);
  }
  rename(id: string, name: string, signal?: AbortSignal) {
    return this.mutation("PATCH", `/${encodeURIComponent(id)}`, name, signal);
  }
  async delete(id: string, signal?: AbortSignal) {
    await this.request(
      "DELETE",
      `/${encodeURIComponent(id)}`,
      undefined,
      signal,
    );
  }
}
