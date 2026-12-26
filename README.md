# Group Live Location Tracker

A web app for sharing your live location with private groups, such as family on a trip.

## Features

- **Groups:** create a group and let people in with a code or an invitation. Members can leave at any time.
- **Live map:** see everyone in the group on OpenStreetMap, refreshed every 5 seconds
- **Route history:** see where a member went on a chosen day
- **Geofence:** the creator marks an area, and gets a notification when a member leaves it
- **Admin panel:** admins can delete users and groups
- **Login:** email and password, and optionally Google through Clerk

Only members of a group can see its locations. Your browser asks before it shares yours, and sharing only happens while the map page is open.

## Run it

You need [Node.js](https://nodejs.org/) 20 or newer and [Docker](https://www.docker.com/) for the database.

1. Copy `.env.example` to `.env`, then fill in `JWT_SECRET` and `DB_PASSWORD`. The file explains how to create the secret.
2. Start the database, create the tables and start the app:

   ```
   npm install
   docker compose up -d --wait
   npm run migrate
   npm start
   ```

3. Open http://localhost:5000 and create an account.

Browsers only share a location with `localhost` or an `https` address, so opening the app from another device needs `https`.

To make somebody an admin, change their row in the database:

```sql
UPDATE users SET role = 'admin' WHERE email = 'you@example.com';
```

### Google sign-in

Create an application at [Clerk](https://clerk.com/), turn on Google, and put its two keys in `.env`. Without them, the app only shows the email and password form.

## Tests

The tests need a MySQL server of their own, because they delete everything in their database.

```
docker run -d --rm --name tracker-test-db -e MYSQL_ROOT_PASSWORD=test -p 127.0.0.1:3307:3306 mysql:8.0
npm test
docker stop tracker-test-db
```

MySQL needs some seconds to start before the tests can run.

## Code

| Path | Contents |
| --- | --- |
| `client/` | The web pages, in plain HTML, CSS and JavaScript |
| `server/routes/` | One file for each part of the API |
| `server/groups.js` | Who may see a group, notifications and distances |
| `server/auth.js`, `server/clerk.js` | Login tokens and Google sign-in |
| `server/migrate.js` | Creates the tables or updates an older database |
| `database/schema.sql` | The tables |
| `tests/` | Tests of the API and the migration |

See also the [API](docs/API.md) and [deployment](docs/DEPLOYMENT.md) guides.
