'use strict';
// Starts the API with configuration from the environment / .env (the API itself only reads env vars).
const { spawn } = require('child_process');
const config = require('./config');

const env = { ...process.env, DB_CONNECTION: config.dbConnection, API_KEY: config.apiKey };
const child = spawn('dotnet', ['run', '--project', 'api/Tracker.Positions.Api'], { env, stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 1));
