import { spawnSync } from 'node:child_process'
import type { StorybookConfig } from '@storybook/react-vite'
import tailwindcss from '@tailwindcss/vite'
import { privateRadio } from './radio'
import { pcmPlugin } from '../scripts/pcm'

const radioOnly = process.env.SHIBA_PRIVATE_RADIO === '1'

export default {
  typescript: { reactDocgen: false },
  staticDirs: [
    { from: '../public/studio', to: '/studio' },
    { from: '../public/assets/brand', to: '/assets/brand' },
    ...(radioOnly ? [] : [{ from: '../public/assets/prototypes/cinema', to: '/assets/prototypes/cinema' }]),
  ],
  stories: radioOnly ? ['../stories/radio.stories.tsx'] : ['../stories/**/*.stories.tsx'],
  framework: {
    name: '@storybook/react-vite',
    options: { builder: { viteConfigPath: null } },
  },
  viteFinal(config) {
    config.plugins = [...(config.plugins || []), pcmPlugin, tailwindcss()]
    if (radioOnly) config.plugins.push(privateRadio())
    const revision = (spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout || '').trim()
    config.define = { ...config.define, 'import.meta.env.SHIBA_REVISION': JSON.stringify(revision || 'local') }
    config.publicDir = false
    return config
  },
} satisfies StorybookConfig
