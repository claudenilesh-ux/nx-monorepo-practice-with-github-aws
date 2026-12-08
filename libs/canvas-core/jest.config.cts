module.exports = {
  displayName: 'canvas-core',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  testTimeout: 60000, // the ported checks are whole scenarios, some wait on real timers
  extensionsToTreatAsEsm: ['.ts'],
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json', useESM: true }]
  },
  moduleFileExtensions: ['ts', 'js'],
  coverageDirectory: '../../coverage/libs/canvas-core'
};
