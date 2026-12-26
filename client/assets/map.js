const REFRESH_MS = 5000;
const groupId = localStorage.getItem('activeGroupId');
const markers = new Map();
let user;
let group;
let map;
let geofenceCircle;
let hasZoomed = false;
let newPosition = null;

async function showGroup() {
    group = (await api('GET', '/groups/my-groups')).find((g) => String(g.id) === groupId);
    if (!group) {
        localStorage.removeItem('activeGroupId');
        window.location.href = 'index.html';
        return;
    }
    const isCreator = group.creator_id === user.id;
    document.getElementById('groupName').textContent = group.name;
    document.getElementById('creatorButtons').hidden = !isCreator;

    geofenceCircle?.remove();
    geofenceCircle = null;
    if (group.geofence_radius_m) {
        geofenceCircle = L.circle([group.geofence_latitude, group.geofence_longitude], {
            radius: group.geofence_radius_m, color: '#0ea5e9', weight: 2, fillOpacity: 0.08,
        }).addTo(map);
    }
    document.getElementById('removeGeofenceBtn').hidden = !geofenceCircle;
}

function showMarkers(locations) {
    for (const [id, marker] of markers) {
        if (!locations.some((l) => l.id === id)) {
            marker.remove();
            markers.delete(id);
        }
    }
    for (const { id, username, latitude, longitude } of locations) {
        if (markers.has(id)) {
            markers.get(id).setLatLng([latitude, longitude]);
            continue;
        }
        const pulse = el('div', { class: `marker-pulse ${id === user.id ? '' : 'active-pulse'}` });
        const marker = L.marker([latitude, longitude], { icon: L.divIcon({ className: '', html: pulse, iconSize: [20, 20] }), alt: username });
        marker.addTo(map).bindTooltip(el('span', {}, username), { permanent: true, direction: 'top' });
        markers.set(id, marker);
    }
    // Only the first time, so the map does not jump while somebody is looking around.
    if (!hasZoomed && locations.length > 0) {
        map.fitBounds(L.latLngBounds(locations.map((l) => [l.latitude, l.longitude])), { padding: [50, 50], maxZoom: 16 });
        hasZoomed = true;
    }
}

function memberCard(member) {
    const isMe = member.id === user.id;
    const canRemove = group.creator_id === user.id && !isMe;
    return el('div', { class: 'col-md-4' },
        el('div', { class: 'glass-card p-3 h-100 d-flex flex-column border-0' },
            el('h6', { class: 'fw-bold mb-2 text-dark text-break' }, member.username, isMe ? ' (you)' : ''),
            el('p', { class: 'small text-muted mb-3 flex-grow-1' },
                member.updated_at ? `Last seen ${new Date(member.updated_at).toLocaleString()}` : 'No location shared yet'),
            el('div', { class: 'd-flex gap-2' },
                el('button', { class: 'btn btn-outline-primary btn-sm flex-grow-1', onclick: () => openHistory(member) }, 'History'),
                canRemove ? el('button', { class: 'btn btn-outline-danger btn-sm', onclick: () => attempt(() => removeMember(member)) }, 'Remove') : null)));
}

async function showLocations() {
    let members;
    try {
        members = await api('GET', `/locations/group/${groupId}`);
    } catch (err) {
        if (err.status === 404) window.location.href = 'index.html'; // deleted, or removed from the group
        throw err;
    }
    showMarkers(members.filter((m) => m.latitude !== null));
    document.getElementById('memberList').replaceChildren(...members.map(memberCard));
}

function openHistory(member) {
    localStorage.setItem('historyUserId', member.id);
    localStorage.setItem('historyUsername', member.username);
    window.location.href = 'history.html';
}

async function removeMember(member) {
    if (!confirm(`Remove ${member.username} from the group?`)) return;
    await api('POST', `/groups/${groupId}/remove/${member.id}`);
    await showLocations();
}

function startSharing() {
    const status = document.getElementById('sharingStatus');
    if (!navigator.geolocation) {
        status.textContent = 'This browser cannot share your location';
        return;
    }
    navigator.geolocation.watchPosition(({ coords }) => {
        newPosition = { latitude: coords.latitude, longitude: coords.longitude };
        status.textContent = 'Sharing your location';
    }, (err) => {
        status.textContent = err.code === err.PERMISSION_DENIED ? 'Your location is not shared' : 'Your location is not available';
    }, { enableHighAccuracy: true });
}

async function refresh() {
    if (newPosition) {
        const position = newPosition;
        newPosition = null;
        await api('POST', '/locations/update', position);
    }
    await showLocations();
}

function closeModal(id) {
    bootstrap.Modal.getInstance(document.getElementById(id)).hide();
}

document.getElementById('inviteForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('inviteUsername');
    attempt(async () => {
        await api('POST', '/invites/send', { groupId: Number(groupId), username: input.value });
        showMessage(`Invitation sent to ${input.value}`);
        input.value = '';
        closeModal('inviteModal');
    });
});

document.getElementById('geofenceForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const center = map.getCenter().wrap();
    attempt(async () => {
        // On a map of the whole world the middle is rarely the intended place.
        if (map.getZoom() < 8) throw new Error('Zoom in to the area on the map first');
        await api('PUT', `/groups/${groupId}/geofence`, {
            latitude: center.lat,
            longitude: center.lng,
            radius: Number(document.getElementById('geofenceRadius').value),
        });
        await showGroup();
        map.fitBounds(geofenceCircle.getBounds());
        closeModal('geofenceModal');
    });
});

document.getElementById('removeGeofenceBtn').addEventListener('click', () => attempt(async () => {
    await api('DELETE', `/groups/${groupId}/geofence`);
    await showGroup();
    closeModal('geofenceModal');
}));

if (groupId) {
    attempt(async () => {
        user = await api('GET', '/auth/me');
        map = createMap('map');
        await showGroup();
        if (!group) return;
        startSharing();
        repeat(refresh, REFRESH_MS);
    });
} else {
    window.location.href = 'index.html';
}
