const app = require('./app.json');

// EXPO_BASE_URL is a production-export prefix only (leave unset for local Expo).
// Use no trailing slash; Expo experiments.baseUrl trims trailing '/' before joining assets.
const baseUrl = process.env.EXPO_BASE_URL || '';

module.exports = {
  expo: {
    ...app.expo,
    experiments: {
      ...(app.expo.experiments || {}),
      ...(baseUrl ? { baseUrl } : {}),
    },
  },
};
