// Moved to @nx-learning/canvas-sync (V2.03B unit 08a, M1). The web keeps its configuration check: the origin comes from
// NEXT_PUBLIC_API_URL and an empty one is reported under that name.
import { requiredValue } from '@nx-learning/config';
import { ProjectsApi as SharedProjectsApi } from '@nx-learning/canvas-sync';

export {
  ProjectsApiError,
  type AccessRole, type AccessibleProject, type ApiErrorCode, type ApiProject, type Collaborator, type CollaboratorRole,
} from '@nx-learning/canvas-sync';

export class ProjectsApi extends SharedProjectsApi {
  constructor(origin: string, token: () => Promise<string | null>) { super(requiredValue('NEXT_PUBLIC_API_URL', origin), token); }
}
