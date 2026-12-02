const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const { join } = require('path');
const { readFileSync } = require('fs');

class PackageKafkaRepair {
  apply(compiler) {
    compiler.hooks.thisCompilation.tap('PackageKafkaRepair', compilation => {
      compilation.hooks.processAssets.tap({ name: 'PackageKafkaRepair', stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_SUMMARIZE }, () => {
        const { RawSource } = compiler.webpack.sources;
        const manifest = JSON.parse(compilation.getAsset('package.json').source.source().toString());
        manifest.scripts = { ...manifest.scripts, postinstall: 'node patch-kafkajs.cjs' };
        compilation.updateAsset('package.json', new RawSource(JSON.stringify(manifest, null, 2)));
        compilation.emitAsset('patch-kafkajs.cjs', new RawSource(readFileSync(join(__dirname, '../../tools/patch-kafkajs.cjs'))));
      });
    });
  }
}

module.exports = {
  output: { path: join(__dirname, '../../dist/apps/notification-failure-publisher'), clean: true },
  plugins: [new NxAppWebpackPlugin({
    target: 'node', compiler: 'tsc', main: './src/failure-runtime.ts',
    tsConfig: './tsconfig.app.json', optimization: false, outputHashing: 'none',
    generatePackageJson: true, runtimeDependencies: ['@prisma/client'], sourceMap: true,
  }), new PackageKafkaRepair()],
};
