import { defineConfig } from 'playwright/test';

const baseURL = 'http://127.0.0.1:5293';

export default defineConfig({
  webServer: {
    command: `dotnet run --project ../../src/CarbonTrajectory.Web -c Release --no-restore --no-launch-profile -- --urls ${baseURL}`,
    url: baseURL + '/healthz',
    reuseExistingServer: false,
  },
  use: {
    baseURL,
    channel: process.env.PILOT_CHANNEL,
    timezoneId: 'Europe/London',
    locale: 'en-GB',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
