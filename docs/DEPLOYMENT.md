# Deployment

These steps use [Render](https://render.com) for the app. Any host that runs Node.js works.

## 1. Database

Create a MySQL 8 database at a provider such as TiDB Cloud or Aiven, and note its host, port, user, password and database name.

## 2. App

Create a web service from the GitHub repository with:

- Build command: `npm ci`
- Start command: `npm run migrate && npm start`

`npm run migrate` creates the tables, and updates the tables of an older version. Make a backup before you run it on a database that is already in use.

## 3. Settings

Add these as environment variables at the host. Never put them in the repository.

| Name | Value |
| --- | --- |
| `JWT_SECRET` | A random text of at least 32 characters. `.env.example` shows how to create one |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | From step 1 |
| `DB_SSL` | `true` |
| `TRUST_PROXY` | `1` on Render, so that login limits count each visitor separately |
| `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Optional, for Google sign-in |
