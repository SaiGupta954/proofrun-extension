import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

// Permissions grow phase by phase. Phase 1 only needs settings storage,
// the side panel, and network access to the model providers.
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    name: 'Proofrun',
    description: 'AI QA tester: describe a test in plain English and watch it run in your tab.',
    permissions: ['storage', 'sidePanel', 'tabs'],
    host_permissions: [
      'https://api.anthropic.com/*',
      'https://api.openai.com/*',
      'https://generativelanguage.googleapis.com/*',
      'http://localhost:11434/*',
      'http://127.0.0.1:11434/*',
    ],
    action: { default_title: 'Open Proofrun' },
    commands: {
      _execute_action: {
        suggested_key: { default: 'Ctrl+Shift+Y', mac: 'Command+Shift+Y' },
        description: 'Open the Proofrun side panel',
      },
    },
  },
});
