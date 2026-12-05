module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  testPathIgnorePatterns: ['atomic-deduction.spec.ts'],
  moduleFileExtensions: ['js', 'json', 'ts'],
};
