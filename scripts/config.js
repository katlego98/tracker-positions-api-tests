'use strict';
// Central, environment-driven configuration. Values come from real environment
// variables (CI) or an optional git-ignored .env file (local runs).
require('dotenv').config({ quiet: true });

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable ${name}. See .env.example.`);
  }
  return value;
}

module.exports = {
  get baseUrl() { return required('BASE_URL').replace(/\/+$/, ''); },
  get apiKey() { return required('API_KEY'); },
  get dbConnection() { return required('DB_CONNECTION'); },
  reportsDir: process.env.REPORTS_DIR || 'reports',
};
