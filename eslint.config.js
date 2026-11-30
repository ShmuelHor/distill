import js from '@eslint/js'
import globals from 'globals'
import hooks from 'eslint-plugin-react-hooks'
import ts from 'typescript-eslint'

export default ts.config({ ignores: ['dist', 'public'] }, js.configs.recommended, ts.configs.recommended, hooks.configs.flat.recommended, {
  languageOptions: { globals: { ...globals.browser, ...globals.node } },
})
