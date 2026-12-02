const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const { join } = require('path');

module.exports = {
  output: { path: join(__dirname, '../../dist/apps/express-api-outbox'), clean: true },
  plugins: [new NxAppWebpackPlugin({
    target: 'node', compiler: 'tsc', main: './src/outbox-publisher.ts',
    tsConfig: './tsconfig.app.json', optimization: false, outputHashing: 'none',
    generatePackageJson: true, runtimeDependencies: ['@prisma/client'], sourceMap: true,
  })],
};
