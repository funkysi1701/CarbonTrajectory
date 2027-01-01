import test from 'node:test';
import assert from 'node:assert/strict';
import { canImportOctopus } from '../src/CarbonTrajectory.Web/wwwroot/octopus.js';

test('Octopus import opens on the LAN HTTPS site and loopback addresses', () => {
  for (const url of ['https://carbontrajectory.funkysi1701.com/#ledger',
    'http://localhost:5187', 'http://127.0.0.1', 'http://[::1]:5187']) {
    assert.equal(canImportOctopus(new URL(url)), true, url);
  }
});

test('Octopus import stays closed on plaintext LAN and unrelated sites', () => {
  for (const url of ['http://carbontrajectory.funkysi1701.com', 'http://192.168.1.2',
    'https://carbontrajectory.funkysi1701.com.example', 'https://carbontrajectory.funkysi1701.com:8443']) {
    assert.equal(canImportOctopus(new URL(url)), false, url);
  }
});
