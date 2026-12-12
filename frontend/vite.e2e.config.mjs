import { defineConfig } from 'vite';
import appConfig from './vite.config.js';

// Use real application transforms, but never load a developer's .env files.
export default defineConfig({ ...appConfig, envDir: false });
