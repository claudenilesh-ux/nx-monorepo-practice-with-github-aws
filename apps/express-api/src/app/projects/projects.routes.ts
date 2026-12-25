import express, { ErrorRequestHandler, RequestHandler } from "express";
import { clerkClient, clerkMiddleware, getAuth } from "@clerk/express";
import { isPublishableKey } from "@clerk/shared/keys";
import { requiredValue } from "@nx-learning/config";
// eslint-disable-next-line @nx/enforce-module-boundaries -- Runtime TypeScript output uses relative workspace imports.
import { liveRelease } from "../../../../../libs/service-auth/src/config";
import { loadExpressLocal } from "../config/load-local";
import {
  createProject,
  changeProjectAccess,
  deleteProject,
  eligibleRecipient,
  grantProjectAccess,
  getAccessibleProject,
  listProjectCollaborators,
  listProjects,
  listSharedProjects,
  ProjectError,
  renameProject,
  revokeProjectAccess,
} from "./projects.service";

loadExpressLocal();

export function projectsRouter() {
  const origin = requiredValue("CORS_ORIGIN", process.env.CORS_ORIGIN);
  const parsed = new URL(origin);
  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    parsed.origin !== origin
  )
    throw new Error("Invalid CORS_ORIGIN");
  const publishableKey = requiredValue(
    "CLERK_PUBLISHABLE_KEY",
    process.env.CLERK_PUBLISHABLE_KEY,
  );
  const secretKey = requiredValue(
    "CLERK_SECRET_KEY",
    process.env.CLERK_SECRET_KEY,
  );
  if (
    !isPublishableKey(publishableKey) ||
    !/^sk_(test|live)_\S+$/.test(secretKey) ||
    publishableKey.split("_")[1] !== secretKey.split("_")[1]
  )
    throw new Error("Invalid Clerk configuration");
  liveRelease(process.env, { publishableKey, secretKey, origin });
  const router = express.Router();
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.vary("Origin");
    if (req.get("Origin") === origin) {
      res.set("Access-Control-Allow-Origin", origin);
      res.set(
        "Access-Control-Allow-Methods",
        "GET, POST, PATCH, DELETE, OPTIONS",
      );
      res.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    }
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });
  router.use((req, res, next) => {
    if (!/^Bearer\s+\S+$/i.test(req.get("Authorization") || "")) {
      res
        .status(401)
        .json({
          error: { code: "UNAUTHORIZED", message: "Authentication required" },
        });
      return;
    }
    delete req.headers.cookie;
    next();
  });
  // Browsers send Origin on these cross-origin calls, so the azp check stays for them. Native clients send no
  // Origin and Clerk gives their tokens no azp; a Bearer token (cookies are dropped above) is never ambient, so no CSRF.
  const browser = clerkMiddleware({ publishableKey, secretKey, authorizedParties: [origin] });
  const native = clerkMiddleware({ publishableKey, secretKey });
  router.use((req, res, next) => (req.get("Origin") === undefined ? native : browser)(req, res, next));
  router.use((req, res, next) => {
    const auth = getAuth(req, { acceptsToken: "session_token" });
    // Without Origin a token may only lack azp (native) or carry ours: a token minted for another party stays refused.
    const azp = auth.isAuthenticated ? auth.sessionClaims?.azp : undefined;
    if (!auth.isAuthenticated || !auth.userId || (azp !== undefined && azp !== origin)) {
      res
        .status(401)
        .json({
          error: { code: "UNAUTHORIZED", message: "Authentication required" },
        });
      return;
    }
    res.locals.ownerId = auth.userId;
    next();
  });
  router.use(express.json({ limit: "16kb" }));
  const validId: RequestHandler = (req, _res, next) => {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        String(req.params.projectId),
      )
    )
      return next(
        new ProjectError(400, "VALIDATION_ERROR", "Invalid project ID"),
      );
    next();
  };
  const validCollaboratorId: RequestHandler = (req, _res, next) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(req.params.collaboratorId)))
      return next(new ProjectError(400, 'VALIDATION_ERROR', 'Invalid collaborator ID'));
    next();
  };
  const lookupRecipient = async (email: string) => {
    const result = await clerkClient.users.getUserList({ emailAddress: [email], limit: 100 });
    return eligibleRecipient(email, result.data, result.totalCount);
  };
  const lookupIdentities = async (ids: string[]) => {
    const identities = new Map<string, string>();
    for (let start = 0; start < ids.length; start += 100) {
      const batch = ids.slice(start, start + 100);
      const result = await clerkClient.users.getUserList({ userId: batch, limit: 100 });
      if (result.totalCount > result.data.length) throw new Error('Incomplete identity result');
      for (const user of result.data) {
        if (!batch.includes(user.id)) continue;
        const email = user.emailAddresses.find(item => item.id === user.primaryEmailAddressId);
        if (email?.verification?.status === 'verified') identities.set(user.id, email.emailAddress);
      }
    }
    return identities;
  };
  router.get("/", async (_req, res) => {
    res.json({ projects: await listProjects(res.locals.ownerId) });
  });
  router.get("/shared", async (_req, res) => {
    res.json({ projects: await listSharedProjects(res.locals.ownerId) });
  });
  router.get("/:projectId", validId, async (req, res) => {
    res.json({ project: await getAccessibleProject(res.locals.ownerId, String(req.params.projectId)) });
  });
  router.get('/:projectId/collaborators', validId, async (req, res) => {
    res.json({ collaborators: await listProjectCollaborators(res.locals.ownerId, String(req.params.projectId), lookupIdentities) });
  });
  router.post('/:projectId/collaborators', validId, async (req, res) => {
    res.status(201).json({ collaborator: await grantProjectAccess(res.locals.ownerId, String(req.params.projectId), req.body, lookupRecipient) });
  });
  router.patch('/:projectId/collaborators/:collaboratorId', validId, validCollaboratorId, async (req, res) => {
    const collaborator = await changeProjectAccess(res.locals.ownerId, String(req.params.projectId), String(req.params.collaboratorId), req.body);
    let email: string | null = null;
    try { email = (await lookupIdentities([collaborator.userId])).get(collaborator.userId) ?? null; } catch { /* Identity unavailable. */ }
    res.json({ collaborator: { ...collaborator, email } });
  });
  router.delete('/:projectId/collaborators/:collaboratorId', validId, validCollaboratorId, async (req, res) => {
    await revokeProjectAccess(res.locals.ownerId, String(req.params.projectId), String(req.params.collaboratorId));
    res.status(204).end();
  });
  router.post("/", async (req, res) => {
    res
      .status(201)
      .json({ project: await createProject(res.locals.ownerId, req.body) });
  });
  router.patch("/:projectId", validId, async (req, res) => {
    res.json({
      project: await renameProject(
        res.locals.ownerId,
        String(req.params.projectId),
        req.body,
      ),
    });
  });
  router.delete("/:projectId", validId, async (req, res) => {
    await deleteProject(res.locals.ownerId, String(req.params.projectId));
    res.status(204).end();
  });
  const errors: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    let status = 500,
      code = "INTERNAL_ERROR",
      message = "An unexpected error occurred";
    if (error instanceof ProjectError) {
      ({ status, code, message } = error);
      if (error.retryAfter !== undefined) res.set('Retry-After', String(error.retryAfter));
    }
    else if (typeof error === "object" && error !== null) {
      const e = error as { type?: string; code?: string; name?: string };
      if (e.type === "entity.parse.failed") {
        status = 400;
        code = "VALIDATION_ERROR";
        message = "Invalid JSON";
      } else if (e.type === "entity.too.large") {
        status = 413;
        code = "PAYLOAD_TOO_LARGE";
        message = "Payload too large";
      } else if (e.code === "P2002") {
        status = 409;
        code = "SLUG_CONFLICT";
        message = "Project slug already exists";
      } else if (e.code === "P2025") {
        status = 404;
        code = "PROJECT_NOT_FOUND";
        message = "Project not found";
      } else if (
        ["P1001", "P1002", "P1017"].includes(e.code || "") ||
        e.name === "PrismaClientInitializationError"
      ) {
        status = 503;
        code = "DATABASE_UNAVAILABLE";
        message = "Database unavailable";
      }
    }
    res.status(status).json({ error: { code, message } });
  };
  router.use(errors);
  return router;
}
