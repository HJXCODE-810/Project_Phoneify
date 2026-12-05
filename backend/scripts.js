#!/usr/bin/env node
require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
const path = require('path');

const script = process.argv[2];
if (!script) {
  console.error('Usage: node scripts.js <scriptName>');
  console.error('Available: processJobs');
  process.exit(1);
}

const map = {
  processJobs: './scripts/processJobs.js',
  'processJobs.js': './scripts/processJobs.js',
};

const rel = map[script];
if (!rel) {
  console.error(`Unknown script: ${script}`);
  process.exit(1);
}

const target = path.resolve(__dirname, rel);
try {
  require(target);
} catch (err) {
  console.error('Failed to run script:', err);
  process.exit(1);
}
