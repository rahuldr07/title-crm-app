const { defineConfig } = require('eslint/config')
const expo = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expo,
  { ignores: ['dist/*', 'src/api/schema.ts'] },
  { files: ['src/**'], ignores: ['src/ui/haptics.ts'], rules: { 'no-restricted-imports': ['error', { paths: [{ name: 'expo-haptics', message: 'Use feel() from @/ui/haptics.' }] }] } },
])
