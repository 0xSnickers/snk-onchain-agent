/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/src/test/setupTests.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@snk/contracts$': '<rootDir>/../packages/contracts/src/index.ts',
    '^@snk-tradingview-lib/core$':
      '<rootDir>/../../snk-tradingview-lib/packages/core/dist/index.cjs',
    '^@snk-tradingview-lib/datafeed$':
      '<rootDir>/../../snk-tradingview-lib/packages/datafeed/dist/index.cjs',
    '^@snk-tradingview-lib/overlays$':
      '<rootDir>/../../snk-tradingview-lib/packages/overlays/dist/index.cjs',
    '^@snk-tradingview-lib/react$':
      '<rootDir>/../../snk-tradingview-lib/packages/react/dist/index.cjs',
  },
  testPathIgnorePatterns: ['/node_modules/', '/.expo/'],
};
