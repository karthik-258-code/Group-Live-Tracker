const dateInput = document.getElementById('historyDate');
let map;
let route;

async function showRoute(userId) {
    // The day starts and ends at midnight where the viewer is.
    const [year, month, day] = dateInput.value.split('-').map(Number);
    const from = new Date(year, month - 1, day);
    const to = new Date(year, month - 1, day + 1);
    const points = await api('GET', `/locations/history/${userId}?from=${from.toISOString()}&to=${to.toISOString()}`);

    route?.remove();
    if (points.length === 0) {
        showMessage('No locations were recorded on this day');
        return;
    }
    const path = points.map((p) => [p.latitude, p.longitude]);
    const label = (position, text, color) => L.circleMarker(position, { radius: 7, color, fillOpacity: 0.9 })
        .bindTooltip(text, { permanent: true, direction: 'top' });
    const time = (point) => new Date(point.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    route = L.featureGroup([
        L.polyline(path, { color: '#4f46e5', weight: 6, opacity: 0.7, lineJoin: 'round' }),
        label(path[0], `Start ${time(points[0])}`, '#198754'),
        label(path.at(-1), `End ${time(points.at(-1))}`, '#dc3545'),
    ]).addTo(map);
    map.fitBounds(route.getBounds(), { padding: [40, 40], maxZoom: 16 });
}

attempt(async () => {
    const user = await api('GET', '/auth/me');
    const userId = localStorage.getItem('historyUserId') || user.id;
    const username = localStorage.getItem('historyUsername') || user.username;
    document.getElementById('historyTitle').textContent = `Route history of ${username}`;

    const now = new Date();
    dateInput.value = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    map = createMap('map');
    document.getElementById('historyForm').addEventListener('submit', (e) => {
        e.preventDefault();
        attempt(() => showRoute(userId));
    });
    await showRoute(userId);
});
