import { defineConfig } from 'prisma/config';
import { validateMigrationTarget } from './src/target';
const url = process.env.NOTIFICATION_MIGRATION_URL;
if (url) {
  const database = process.env.NOTIFICATION_MIGRATION_TARGET;
  validateMigrationTarget(url, database || '', process.env);
}
export default defineConfig({ schema: 'prisma/schema.prisma', migrations: { path: 'prisma/migrations' }, datasource: { url } });
