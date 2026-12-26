const { emptyDatabase } = require('./setup');
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const migrate = require('../server/migrate');
const db = require('../server/db');
const app = require('../server/app');
const { clerk } = require('../server/clerk');
const { createToken } = require('../server/auth');
const { distance } = require('../server/groups');

let server;

before(async () => {
    await emptyDatabase();
    await migrate();
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
});

beforeEach(async () => {
    await db.query('DELETE FROM users');
});

after(async () => {
    server.closeAllConnections();
    server.close();
    await db.close();
});

async function request(method, path, { token, body } = {}) {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
        body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
}

async function createUser(username, role = 'user') {
    const [{ insertId }] = await db.query('INSERT INTO users (username, email, password, role) VALUES (?, ?, ?, ?)', [username, `${username}@example.test`, 'x', role]);
    const token = createToken(insertId);
    const call = (method) => (path, body) => request(method, path, { token, body });
    return { id: insertId, username, get: call('GET'), post: call('POST'), put: call('PUT'), delete: call('DELETE') };
}

async function createGroup(creator, ...members) {
    const { body: group } = await creator.post('/groups/create', { name: 'Trip' });
    for (const member of members) assert.equal((await member.post('/groups/join', { groupCode: group.group_code })).status, 200);
    return group;
}

const messages = async (user) => (await user.get('/notifications')).body.map((n) => n.message);
const today = () => {
    const day = 24 * 60 * 60 * 1000;
    return `from=${new Date(Date.now() - day / 2).toISOString()}&to=${new Date(Date.now() + day / 2).toISOString()}`;
};

test('register, log in and read the profile', async () => {
    const account = { username: 'asha', email: 'Asha@Example.test', password: 'correct horse' };
    assert.equal((await request('POST', '/auth/register', { body: account })).status, 201);
    assert.equal((await request('POST', '/auth/register', { body: account })).status, 409);

    const login = await request('POST', '/auth/login', { body: { email: 'asha@example.test', password: account.password } });
    assert.equal(login.status, 200);
    const profile = await request('GET', '/auth/me', { token: login.body.token });
    assert.deepEqual(Object.keys(profile.body).sort(), ['email', 'id', 'role', 'username']);
    assert.equal(profile.body.role, 'user');
});

test('bad registrations are refused', async () => {
    const good = { username: 'asha', email: 'asha@example.test', password: 'correct horse' };
    for (const change of [{ username: '<b>x</b>' }, { username: 'ab' }, { email: 'nope' }, { password: 'short' }, { password: 'x'.repeat(73) }, { email: { a: 1 } }]) {
        assert.equal((await request('POST', '/auth/register', { body: { ...good, ...change } })).status, 400, JSON.stringify(change));
    }
    assert.equal((await request('POST', '/auth/register')).status, 400);
});

test('wrong logins look the same, and are limited', async () => {
    await createUser('ben');
    await db.query("INSERT INTO users (username, email, clerk_id) VALUES ('google', 'google@example.test', 'c1')");
    const attempt = (email) => request('POST', '/auth/login', { body: { email, password: 'wrong password' } });
    const answers = [await attempt('ben@example.test'), await attempt('nobody@example.test'), await attempt('google@example.test')];
    for (const answer of answers) assert.deepEqual(answer, { status: 401, body: { message: 'Wrong email or password' } });

    let last;
    for (let i = 0; i < 10; i++) last = await attempt('ben@example.test');
    assert.equal(last.status, 429);
});

test('false tokens are refused', async () => {
    const user = await createUser('ben');
    const unsigned = jwt.sign({ id: user.id }, '', { algorithm: 'none' });
    const wrongKey = jwt.sign({ id: user.id }, 'another-secret-another-secret-another');
    const expired = jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: -1 });
    for (const token of [undefined, 'junk', unsigned, wrongKey, expired]) {
        assert.equal((await request('GET', '/groups/my-groups', { token })).status, 401);
    }
    await db.query('DELETE FROM users WHERE id = ?', [user.id]);
    assert.equal((await user.get('/auth/me')).status, 401);
});

test('strangers cannot see or change a group', async () => {
    const [creator, member, stranger] = [await createUser('creator'), await createUser('member'), await createUser('stranger')];
    const group = await createGroup(creator, member);
    await member.post('/locations/update', { latitude: 12.9, longitude: 77.6 });
    const fence = { latitude: 1, longitude: 1, radius: 100 };

    const attempts = [
        ['get', `/locations/group/${group.id}`],
        ['get', `/locations/history/${member.id}?${today()}`],
        ['get', `/groups/${group.id}/members`],
        ['delete', `/groups/${group.id}`],
        ['post', `/groups/${group.id}/remove/${member.id}`],
        ['put', `/groups/${group.id}/geofence`, fence],
        ['delete', `/groups/${group.id}/geofence`],
        ['post', '/invites/send', { groupId: group.id, username: 'stranger' }],
    ];
    for (const [method, path, body] of attempts) {
        assert.equal((await stranger[method](path, body)).status, 404, `${method} ${path}`);
    }
    // An ordinary member can look, but not manage.
    assert.equal((await member.get(`/locations/group/${group.id}`)).status, 200);
    for (const [method, path, body] of [attempts[3], ['post', `/groups/${group.id}/remove/${creator.id}`], attempts[5], attempts[6], attempts[7]]) {
        assert.equal((await member[method](path, body)).status, 403, `${method} ${path}`);
    }
    assert.deepEqual((await member.get('/groups/my-groups')).body.map((g) => g.id), [group.id]);
});

test('members see locations and history, but no email addresses', async () => {
    const [creator, member] = [await createUser('creator'), await createUser('member')];
    const group = await createGroup(creator, member);
    await member.post('/locations/update', { latitude: 12.9, longitude: 77.6 });
    await member.post('/locations/update', { latitude: 13.1, longitude: 77.7 });

    const { body: locations } = await creator.get(`/locations/group/${group.id}`);
    assert.deepEqual(locations.map((l) => [l.username, l.latitude, l.longitude]), [['creator', null, null], ['member', 13.1, 77.7]]);
    assert.ok(Math.abs(new Date(locations[1].updated_at) - Date.now()) < 10000);

    const { body: history } = await creator.get(`/locations/history/${member.id}?${today()}`);
    assert.deepEqual(history.map((p) => p.latitude), [12.9, 13.1]);
    assert.deepEqual((await creator.get(`/locations/history/${member.id}?from=2020-01-01&to=2020-01-02`)).body, []);
    assert.equal((await creator.get(`/locations/history/${member.id}?from=2020-01-01&to=2021-01-01`)).status, 400);
    assert.equal((await creator.get(`/locations/history/${member.id}`)).status, 400);

    const { body: members } = await creator.get(`/groups/${group.id}/members`);
    assert.deepEqual(members, [{ id: creator.id, username: 'creator' }, { id: member.id, username: 'member' }]);
});

test('impossible locations are refused', async () => {
    const user = await createUser('ben');
    for (const body of [{ latitude: 91, longitude: 0 }, { latitude: 0, longitude: 181 }, { latitude: '1', longitude: 1 }, { latitude: null, longitude: 1 }, {}]) {
        assert.equal((await user.post('/locations/update', body)).status, 400);
    }
});

test('leaving a group and being removed both end access', async () => {
    const [creator, one, two] = [await createUser('creator'), await createUser('one'), await createUser('two')];
    const group = await createGroup(creator, one, two);
    assert.equal((await creator.post(`/groups/${group.id}/remove/${creator.id}`)).status, 400);
    assert.equal((await one.post(`/groups/${group.id}/remove/${one.id}`)).status, 200);
    assert.equal((await creator.post(`/groups/${group.id}/remove/${two.id}`)).status, 200);
    assert.equal((await creator.post(`/groups/${group.id}/remove/${two.id}`)).status, 404);

    for (const user of [one, two]) {
        assert.equal((await user.get(`/locations/group/${group.id}`)).status, 404);
        assert.equal((await user.get(`/locations/history/${creator.id}?${today()}`)).status, 404);
    }
    assert.equal((await messages(creator))[0], 'one left your group Trip');
    assert.deepEqual(await messages(two), ['You were removed from the group Trip']);
});

test('the geofence alerts once each time somebody leaves', async () => {
    const [creator, member] = [await createUser('creator'), await createUser('member')];
    const group = await createGroup(creator, member);
    await creator.put('/notifications/read');
    const inside = { latitude: 12.9, longitude: 77.6 };
    const outside = { latitude: 13.0, longitude: 77.6 };

    await member.post('/locations/update', outside);
    assert.deepEqual(await messages(member), [], 'no alert without a geofence');

    await member.post('/locations/update', inside);
    assert.equal((await creator.put(`/groups/${group.id}/geofence`, { ...inside, radius: 10 })).status, 400);
    assert.equal((await creator.put(`/groups/${group.id}/geofence`, { ...inside, radius: 1000 })).status, 200);
    for (const place of [inside, outside, outside, inside, outside]) await member.post('/locations/update', place);
    assert.deepEqual(await messages(member), Array(2).fill('You left the area of Trip'));

    const unread = (await creator.get('/notifications')).body.filter((n) => !n.is_read);
    assert.deepEqual(unread.map((n) => n.message), Array(2).fill('member left the area of Trip'));

    assert.equal((await creator.delete(`/groups/${group.id}/geofence`)).status, 200);
    await member.post('/locations/update', inside);
    await member.post('/locations/update', outside);
    assert.equal((await messages(member)).length, 2);
});

test('distances are right', () => {
    const [paris, london] = [{ latitude: 48.8566, longitude: 2.3522 }, { latitude: 51.5074, longitude: -0.1278 }];
    assert.ok(Math.abs(distance(paris, london) - 343500) < 1000);
    assert.ok(Math.abs(distance({ latitude: 0, longitude: 179.9 }, { latitude: 0, longitude: -179.9 }) - 22239) < 10);
});

test('invitations can be declined, sent again and accepted once', async () => {
    const [creator, guest, other] = [await createUser('creator'), await createUser('guest'), await createUser('other')];
    const group = await createGroup(creator);
    const invite = () => creator.post('/invites/send', { groupId: group.id, username: 'guest' });
    const pending = async () => (await guest.get('/invites/pending')).body;

    assert.equal((await invite()).status, 201);
    assert.equal((await invite()).status, 409);
    const [first] = await pending();
    assert.equal((await other.post('/invites/respond', { inviteId: first.id, response: 'accepted' })).status, 404);
    assert.equal((await guest.post('/invites/respond', { inviteId: first.id, response: 'maybe' })).status, 400);
    assert.equal((await guest.post('/invites/respond', { inviteId: first.id, response: 'declined' })).status, 200);
    assert.equal((await guest.post('/invites/respond', { inviteId: first.id, response: 'accepted' })).status, 404);

    assert.equal((await invite()).status, 201);
    const [second] = await pending();
    assert.equal((await guest.post('/invites/respond', { inviteId: second.id, response: 'accepted' })).status, 200);
    assert.deepEqual(await pending(), []);
    assert.equal((await guest.get(`/locations/group/${group.id}`)).status, 200);
    assert.equal((await invite()).status, 409);
});

test('admin pages are only for admins', async () => {
    const [admin, user] = [await createUser('boss', 'admin'), await createUser('ben')];
    const group = await createGroup(user);
    for (const path of ['/admin/users', '/admin/groups']) {
        assert.equal((await user.get(path)).status, 403);
        assert.equal((await admin.get(path)).status, 200);
    }
    assert.equal((await user.delete(`/admin/users/${admin.id}`)).status, 403);
    assert.equal((await admin.delete(`/admin/users/${admin.id}`)).status, 400);
    assert.equal((await admin.delete(`/admin/groups/${group.id}`)).status, 200);
    assert.equal((await admin.delete(`/admin/users/${user.id}`)).status, 200);
    assert.equal((await admin.delete(`/admin/users/${user.id}`)).status, 404);
});

test('group codes cannot be guessed without limit', async () => {
    const user = await createUser('ben');
    let last;
    for (let i = 0; i < 21; i++) last = await user.post('/groups/join', { groupCode: `WRONG${i}` });
    assert.equal(last.status, 429);
});

test('Google accounts', async (t) => {
    const original = { ...clerk };
    t.after(() => Object.assign(clerk, original));
    const profiles = {
        new: { name: 'Zoë Smith', email: 'zoe@example.test', emailVerified: true },
        taken: { name: 'ben', email: 'ben@example.test', emailVerified: true },
        earlier: { name: 'x', email: 'earlier@example.test', emailVerified: true },
        unverified: { name: 'y', email: 'y@example.test', emailVerified: false },
        samename: { name: 'ben', email: 'ben2@example.test', emailVerified: true },
    };
    const signIn = (id) => request('GET', '/auth/me', { token: `${Buffer.from('{"alg":"RS256","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: id })).toString('base64url')}.x` });

    assert.equal((await signIn('new')).status, 401, 'refused while Google sign-in is off');
    Object.assign(clerk, {
        enabled: true,
        verify: async (token) => {
            const { sub } = jwt.decode(token);
            if (!profiles[sub]) throw new Error('bad token');
            return sub;
        },
        getProfile: async (id) => profiles[id],
    });

    await createUser('ben');
    await db.query("INSERT INTO users (username, email) VALUES ('earlier', 'earlier@example.test')");
    const together = await Promise.all([signIn('new'), signIn('new'), signIn('new')]);
    assert.deepEqual(together.map((r) => r.status), [200, 200, 200]);
    assert.equal(new Set(together.map((r) => r.body.id)).size, 1);
    assert.equal(together[0].body.username, 'ZoSmith');
    assert.equal((await signIn('taken')).status, 409, 'must not enter a password account');
    assert.equal((await signIn('earlier')).body.username, 'earlier');
    assert.equal((await signIn('unverified')).status, 403);
    assert.match((await signIn('samename')).body.username, /^ben\d+$/);
    assert.equal((await signIn('forged')).status, 401);
});

test('errors do not reveal details', async () => {
    const user = await createUser('ben');
    assert.deepEqual(await user.get('/nothing'), { status: 404, body: { message: 'Not found' } });
    assert.equal((await user.get('/groups/1%20OR%201/members')).status, 400);
    const query = db.query;
    const log = console.error;
    db.query = async () => { throw new Error('secret table detail'); };
    console.error = () => {};
    try {
        assert.deepEqual(await request('GET', '/health'), { status: 500, body: { message: 'Something went wrong. Please try again.' } });
    } finally {
        db.query = query;
        console.error = log;
    }
});
