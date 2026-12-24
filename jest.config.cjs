/** Jest config for the application/scraping logic in src/.
 *  The CDK infrastructure has its own jest config under cdk/. */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  // Cheerio loads the ESM-only parse5 v8 from CommonJS.
  transformIgnorePatterns: ['/node_modules/(?!(parse5|entities)/)'],
  transform: {
    '^.+/(parse5|entities)/.+\\.js$': ['ts-jest', {
      tsconfig: { allowJs: true, isolatedModules: true, module: 'CommonJS', target: 'ES2022' },
    }],
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }],
  },
};
