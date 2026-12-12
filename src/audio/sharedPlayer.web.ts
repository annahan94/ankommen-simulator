import { AudioPlayer } from './player.web';

// Module-level singleton so the brief screen and conversation screen share one AudioContext.
export const sharedPlayer = new AudioPlayer();
