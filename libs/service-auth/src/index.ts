/**
 * Server-only auth for Archloom microservices that act for a signed-in user on one project (Diagram Service, tutor-service):
 * a verified Clerk Bearer session, then the Project Service's answer for that user, project and action. Extracted from
 * the Diagram Service (V2.03 unit 03, T1) without behaviour change; each service supplies its own token signer and errors.
 */
export * from './errors';
export * from './guards';
export * from './access-client';
export * from './config';
