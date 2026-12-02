const path = require('node:path');
const { tests } = require('@iobroker/testing');

// Start the adapter in a fresh js-controller and check that it runs.
// Without configured devices it only waits, so no ble-gateway is needed.
// See https://github.com/ioBroker/testing for options.
tests.integration(path.join(__dirname, '..'));
