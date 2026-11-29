export function projectMigrationTarget(value: string, profile: string): string {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('Invalid project migration target'); }
  const database = profile === 'test' ? 'archloom_test' : profile === 'local' ? 'archloom' : '';
  if (!database || !['postgres:', 'postgresql:'].includes(url.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || (url.port && url.port !== '5432') || url.username !== 'archloom_local' || url.pathname !== `/${database}` || [...url.searchParams.keys()].some((key) => ['host','hostaddr','port','dbname','service','options'].includes(key.toLowerCase()))) throw new Error('Invalid project migration target');
  return value;
}
