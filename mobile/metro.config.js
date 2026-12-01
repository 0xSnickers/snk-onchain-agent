const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const contractsRoot = path.resolve(projectRoot, '../packages/contracts');
const tvLibPackagesRoot = path.resolve(projectRoot, '../../snk-tradingview-lib/packages');

const PINNED_MODULES = new Set([
  'react',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'react-dom',
  'react-dom/client',
]);

const config = getDefaultConfig(projectRoot);

config.watchFolders = [
  ...(config.watchFolders ?? []),
  contractsRoot,
  tvLibPackagesRoot,
];

config.resolver = {
  ...config.resolver,
  nodeModulesPaths: [
    path.resolve(projectRoot, 'node_modules'),
    path.resolve(projectRoot, '../node_modules'),
  ],
  extraNodeModules: {
    ...(config.resolver?.extraNodeModules ?? {}),
    react: path.resolve(projectRoot, 'node_modules/react'),
    'react-dom': path.resolve(projectRoot, 'node_modules/react-dom'),
    '@snk/contracts': contractsRoot,
    '@snk-tradingview-lib/core': path.resolve(tvLibPackagesRoot, 'core'),
    '@snk-tradingview-lib/datafeed': path.resolve(tvLibPackagesRoot, 'datafeed'),
    '@snk-tradingview-lib/overlays': path.resolve(tvLibPackagesRoot, 'overlays'),
    '@snk-tradingview-lib/react': path.resolve(tvLibPackagesRoot, 'react'),
  },
  resolveRequest: (context, moduleName, platform) => {
    if (PINNED_MODULES.has(moduleName)) {
      return context.resolveRequest(
        { ...context, originModulePath: path.resolve(projectRoot, 'package.json') },
        moduleName,
        platform,
      );
    }
    return context.resolveRequest(context, moduleName, platform);
  },
};

module.exports = config;
