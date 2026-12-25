import { spawnSync } from 'node:child_process'
import type { StorybookConfig } from '@storybook/react-vite'
import tailwindcss from '@tailwindcss/vite'
import { pcmPlugin } from '../scripts/pcm'

export default {
  typescript: { reactDocgen: false },
  staticDirs: [{ from: '../public/assets/brand', to: '/assets/brand' }, { from: '../public/assets/prototypes/cinema', to: '/assets/prototypes/cinema' }],
  stories: ['../stories/**/*.stories.tsx'],
  framework: {
    name: '@storybook/react-vite',
    options: { builder: { viteConfigPath: null } },
  },
  viteFinal(config) {
    config.plugins = [...(config.plugins || []), pcmPlugin, tailwindcss()]
    const revision = (spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout || '').trim()
    config.define = { ...config.define, 'import.meta.env.SHIBA_REVISION': JSON.stringify(revision || 'local') }
    config.publicDir = false
    return config
  },
} satisfies StorybookConfig
