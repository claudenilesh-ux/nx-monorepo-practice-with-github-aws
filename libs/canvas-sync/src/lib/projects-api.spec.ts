import { ProjectsApi } from './projects-api';

const token = async () => 'token';

test('plain http to a private Wi-Fi address only with the dev opt-in', () => {
  expect(() => new ProjectsApi('http://192.168.31.53:3001', token)).toThrow('Invalid API origin');
  expect(() => new ProjectsApi('http://192.168.31.53:3001', token, true)).not.toThrow();
  expect(() => new ProjectsApi('http://10.0.0.5:3001', token, true)).not.toThrow();
  expect(() => new ProjectsApi('http://172.20.1.1:3001', token, true)).not.toThrow();
  expect(() => new ProjectsApi('http://172.32.0.1:3001', token, true)).toThrow('Invalid API origin');
  expect(() => new ProjectsApi('http://example.com', token, true)).toThrow('Invalid API origin');
  expect(() => new ProjectsApi('http://192.168.1.1.evil.com', token, true)).toThrow('Invalid API origin');
});
