// Nx loads apps/tutor-service/.env.local into every task: tests must never see the developer's real provider settings or key.
for (const name of Object.keys(process.env)) if (name.startsWith('LLM_') || name.startsWith('TUTOR_EDIT_') || name === 'TUTOR_PROVIDER_CALLS') delete process.env[name]; // C3 §4.8: tests never see the switch
module.exports = { displayName: 'tutor-service', preset: '../../jest.preset.js', testEnvironment: 'node', testTimeout: 60000, transform: { '^.+\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }] }, moduleFileExtensions: ['ts', 'js'] };
