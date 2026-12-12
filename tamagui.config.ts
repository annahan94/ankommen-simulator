import { createTamagui } from 'tamagui';
import { defaultConfig } from '@tamagui/config/v6';
import { animations } from '@tamagui/config/animations-css';

const config = createTamagui({
  ...defaultConfig,
  animations,
});

export type AppConfig = typeof config;

declare module 'tamagui' {
  interface TamaguiCustomConfig extends AppConfig {}
}

export default config;
