import { createRequire } from 'node:module';
import { ENGINE_VERSION } from '../../shared/detection/index.mjs';

const require = createRequire(import.meta.url);
const { version } = require('../package.json');

export function getReleaseInfo(publicOrigin, env = process.env) {
  const commit = env.RENDER_GIT_COMMIT || env.VERCEL_GIT_COMMIT_SHA || '';
  return {
    appVersion: version,
    engineVersion: ENGINE_VERSION,
    commit: /^[0-9a-f]{40}$/i.test(commit) ? commit.toLowerCase() : null,
    ...(env.PUBLIC_BETA === 'true' ? { channel: 'public-beta' } : {}),
    staging: publicOrigin === 'https://futurex-lab-staging.onrender.com'
  };
}
