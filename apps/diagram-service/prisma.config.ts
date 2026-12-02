import { defineConfig } from 'prisma/config';
import { validateMigrationTarget } from './src/target';

const url = process.env.DIAGRAM_MIGRATION_URL;
if (url) validateMigrationTarget(url, process.env.DIAGRAM_MIGRATION_TARGET || '', process.env);

export default defineConfig({ schema: 'prisma/schema.prisma', migrations: { path: 'prisma/migrations' }, datasource: { url } });
