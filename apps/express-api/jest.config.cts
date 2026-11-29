module.exports = {
  displayName: 'express-api',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  moduleNameMapper: { '^@nx-learning/notification-events$': '<rootDir>/../../libs/notification-events/src/index.ts' },
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }]
  },
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../coverage/apps/express-api'
};
