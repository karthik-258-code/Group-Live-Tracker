# API

Requests and answers are JSON. Except for registering, logging in, health and config, every request needs the header `Authorization: Bearer <token>`.

Errors have a `message`. A group that you are not in gives 404, the same as a group that does not exist.

## Accounts

| Request | Purpose |
| --- | --- |
| `POST /api/auth/register` | Create an account with `username`, `email` and `password` |
| `POST /api/auth/login` | Log in with `email` and `password`. Gives a `token` that lasts 12 hours |
| `GET /api/auth/me` | Your profile |

## Groups

| Request | Purpose |
| --- | --- |
| `POST /api/groups/create` | Create a group with a `name` |
| `POST /api/groups/join` | Join with a `groupCode` |
| `GET /api/groups/my-groups` | Your groups |
| `GET /api/groups/:groupId/members` | Members of a group |
| `POST /api/groups/:groupId/remove/:memberId` | Remove a member (creator), or leave with your own id |
| `DELETE /api/groups/:groupId` | Delete a group (creator) |
| `PUT /api/groups/:groupId/geofence` | Set the area with `latitude`, `longitude` and `radius` in metres (creator) |
| `DELETE /api/groups/:groupId/geofence` | Remove the area (creator) |

## Invitations

| Request | Purpose |
| --- | --- |
| `POST /api/invites/send` | Invite a `username` to a `groupId` (creator) |
| `GET /api/invites/pending` | Your open invitations |
| `POST /api/invites/respond` | Answer an `inviteId` with the `response` `accepted` or `declined` |

## Locations

| Request | Purpose |
| --- | --- |
| `POST /api/locations/update` | Send your `latitude` and `longitude` |
| `GET /api/locations/group/:groupId` | Every member with their last location, if they shared one |
| `GET /api/locations/history/:userId?from=&to=` | Locations of yourself or somebody in one of your groups. `from` and `to` are ISO times, at most two days apart |

## Notifications

| Request | Purpose |
| --- | --- |
| `GET /api/notifications` | Your last 50 notifications |
| `PUT /api/notifications/read` | Mark all as read |

## Admin

| Request | Purpose |
| --- | --- |
| `GET /api/admin/users` | All users |
| `GET /api/admin/groups` | All groups |
| `DELETE /api/admin/users/:userId` | Delete a user with their groups and locations |
| `DELETE /api/admin/groups/:groupId` | Delete a group |

## Server

| Request | Purpose |
| --- | --- |
| `GET /api/health` | Checks that the server and database work |
| `GET /api/config` | Public settings for the web pages |
