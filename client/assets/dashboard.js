let user;

function fill(id, items, emptyText) {
    const empty = el('p', { class: 'text-muted small text-center py-3 mb-0' }, emptyText);
    document.getElementById(id).replaceChildren(...(items.length > 0 ? items : [empty]));
}

function groupCard(group) {
    const isCreator = group.creator_id === user.id;
    return el('div', { class: 'col-md-6' },
        el('div', { class: 'glass-card p-4 h-100 d-flex flex-column border-0' },
            el('div', { class: 'd-flex justify-content-between align-items-start mb-4' },
                el('div', {},
                    el('h6', { class: 'fw-bold mb-1 text-dark text-break' }, group.name),
                    el('span', { class: 'badge bg-primary bg-opacity-10 text-primary' }, `Code: ${group.group_code}`)),
                el('span', { class: 'small fw-bold text-muted' }, isCreator ? 'Creator' : 'Member')),
            el('div', { class: 'mt-auto d-flex gap-2' },
                el('button', { class: 'btn btn-primary btn-sm flex-grow-1 fw-bold', onclick: () => openGroup(group) }, icon('geo-alt-fill'), ' Open map'),
                el('button', { class: 'btn btn-outline-danger btn-sm px-3', onclick: () => attempt(() => (isCreator ? deleteGroup(group) : leaveGroup(group))) },
                    isCreator ? 'Delete' : 'Leave'))));
}

async function showGroups() {
    const groups = await api('GET', '/groups/my-groups');
    document.getElementById('groupCount').textContent = `${groups.length} ${groups.length === 1 ? 'group' : 'groups'}`;
    fill('groupsList', groups.map(groupCard), 'Create a group or join one with a code.');
}

function openGroup(group) {
    localStorage.setItem('activeGroupId', group.id);
    window.location.href = 'map.html';
}

async function deleteGroup(group) {
    if (!confirm(`Delete the group ${group.name} for everyone?`)) return;
    await api('DELETE', `/groups/${group.id}`);
    await showGroups();
}

async function leaveGroup(group) {
    if (!confirm(`Leave the group ${group.name}? Its members will no longer see your location.`)) return;
    await api('POST', `/groups/${group.id}/remove/${user.id}`);
    await showGroups();
}

async function showNotifications() {
    const notifications = await api('GET', '/notifications');
    document.getElementById('markReadBtn').hidden = !notifications.some((n) => !n.is_read);
    fill('notificationList', notifications.map((n) =>
        el('div', { class: `mb-3 pb-2 border-bottom ${n.is_read ? 'opacity-50' : ''}` },
            el('div', { class: `small lh-sm ${n.type === 'warning' ? 'text-danger' : 'text-dark'}` }, n.message),
            el('div', { class: 'small text-muted mt-1' }, new Date(n.created_at).toLocaleString()))), 'No notifications');
}

async function showInvites() {
    const invites = await api('GET', '/invites/pending');
    const answer = (invite, response) => attempt(async () => {
        await api('POST', '/invites/respond', { inviteId: invite.id, response });
        await Promise.all([showInvites(), showGroups()]);
    });
    fill('invitationList', invites.map((invite) =>
        el('div', { class: 'p-3 mb-2 bg-white rounded-4' },
            el('div', { class: 'small text-dark mb-2' }, el('strong', {}, invite.inviter_name), ' invited you to ', el('strong', {}, invite.group_name)),
            el('div', { class: 'd-flex gap-2' },
                el('button', { class: 'btn btn-primary btn-sm py-1 px-3', onclick: () => answer(invite, 'accepted') }, 'Accept'),
                el('button', { class: 'btn btn-outline-danger btn-sm py-1 px-3', onclick: () => answer(invite, 'declined') }, 'Decline')))), 'No invitations');
}

function showAdminTable(headings, rows) {
    document.getElementById('adminData').replaceChildren(
        el('table', { class: 'table table-sm align-middle mb-0' },
            el('thead', {}, el('tr', {}, ...headings.map((text) => el('th', { scope: 'col' }, text)))),
            el('tbody', {}, ...rows.map((cells) => el('tr', {}, ...cells.map((cell) => el('td', { class: 'text-break' }, cell)))))));
}

function deleteButton(question, path, refresh) {
    return el('button', {
        class: 'btn btn-outline-danger btn-sm',
        onclick: () => attempt(async () => {
            if (!confirm(question)) return;
            await api('DELETE', path);
            await Promise.all([refresh(), showGroups()]);
        }),
    }, 'Delete');
}

async function showAdminUsers() {
    const users = await api('GET', '/admin/users');
    showAdminTable(['Username', 'Email', 'Role', ''], users.map((u) => [
        u.username, u.email, u.role,
        u.id === user.id ? '' : deleteButton(`Delete ${u.username} and all their groups and locations?`, `/admin/users/${u.id}`, showAdminUsers),
    ]));
}

async function showAdminGroups() {
    const groups = await api('GET', '/admin/groups');
    showAdminTable(['Name', 'Creator', ''], groups.map((g) => [
        g.name, g.creator_name,
        deleteButton(`Delete the group ${g.name}?`, `/admin/groups/${g.id}`, showAdminGroups),
    ]));
}

function startMiniMap(groupId) {
    const container = document.getElementById('miniMapContainer');
    container.style.display = 'block';
    const map = createMap('miniMap');
    let marker;

    repeat(async () => {
        let locations;
        try {
            locations = await api('GET', `/locations/group/${groupId}`);
        } catch (err) {
            if (err.status !== 404) throw err;
            localStorage.removeItem('activeGroupId'); // deleted, or no longer a member
            container.style.display = 'none';
            return;
        }
        const located = locations.filter((l) => l.latitude !== null);
        const shown = located.find((l) => l.id === user.id) || located[0];
        if (!shown) return;
        const position = [shown.latitude, shown.longitude];
        if (marker) {
            marker.setLatLng(position);
            map.panTo(position);
        } else {
            marker = L.circleMarker(position, { radius: 6, color: '#4f46e5', weight: 3, fillOpacity: 0.8, fillColor: 'white' }).addTo(map);
            map.setView(position, 14);
        }
    }, 10000);

    const header = container.querySelector('.mini-map-header');
    const offset = { x: 0, y: 0 };
    let start = null;
    header.addEventListener('pointerdown', (e) => {
        start = { x: e.clientX - offset.x, y: e.clientY - offset.y };
        header.setPointerCapture(e.pointerId);
    });
    header.addEventListener('pointermove', (e) => {
        if (!start) return;
        offset.x = e.clientX - start.x;
        offset.y = e.clientY - start.y;
        container.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
    });
    header.addEventListener('lostpointercapture', () => { start = null; });
}

function onSubmit(formId, inputId, action) {
    document.getElementById(formId).addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById(inputId);
        attempt(async () => {
            await action(input.value);
            input.value = '';
            await showGroups();
        });
    });
}

onSubmit('createGroupForm', 'groupName', (name) => api('POST', '/groups/create', { name }));
onSubmit('joinGroupForm', 'groupCode', (groupCode) => api('POST', '/groups/join', { groupCode }));
document.getElementById('markReadBtn').addEventListener('click', () => attempt(async () => {
    await api('PUT', '/notifications/read');
    await showNotifications();
}));
document.getElementById('adminUsersBtn').addEventListener('click', () => attempt(showAdminUsers));
document.getElementById('adminGroupsBtn').addEventListener('click', () => attempt(showAdminGroups));

attempt(async () => {
    user = await api('GET', '/auth/me');
    document.getElementById('usernameDisplay').textContent = user.username;
    if (user.role === 'admin') document.getElementById('adminPanel').style.display = 'block';
    await showGroups();
    repeat(() => Promise.all([showNotifications(), showInvites()]), 10000);

    const groupId = localStorage.getItem('activeGroupId');
    if (groupId) startMiniMap(groupId);
});
