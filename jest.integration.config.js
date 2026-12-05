// دستور: npm run test:integration
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: 'src',
  testRegex: 'atomic-deduction\\.spec\\.ts$',
  moduleFileExtensions: ['js', 'json', 'ts'],
};
