import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

// <all_urls> is needed to inject the observer and take screenshots on the
// sites you test, and to call model providers. The agent itself only ever acts
// on domains in your allow list (checked before every action).
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    name: 'Proofrun',
    description: 'AI QA tester: describe a test in plain English and watch it run in your tab.',
    permissions: [
      'storage',
      'sidePanel',
      'tabs',
      'scripting',
      'debugger',
      'tabCapture',
      'offscreen',
      'unlimitedStorage',
      'tts',
    ],
    host_permissions: ['<all_urls>'],
    action: { default_title: 'Open Proofrun' },
    commands: {
      _execute_action: {
        suggested_key: { default: 'Ctrl+Shift+Y', mac: 'Command+Shift+Y' },
        description: 'Open the Proofrun side panel',
      },
    },
  },
});
