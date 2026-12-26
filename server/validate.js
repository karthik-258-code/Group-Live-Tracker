class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function text(value, label, { min = 1, max }) {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (trimmed.length < min || trimmed.length > max) {
        throw new HttpError(400, `${label} must be ${min} to ${max} characters long`);
    }
    return trimmed;
}

function id(value) {
    if (!/^[1-9]\d{0,9}$/.test(String(value))) throw new HttpError(400, 'Invalid id');
    return Number(value);
}

function coordinates(body) {
    const { latitude, longitude } = body;
    const valid = (value, limit) => typeof value === 'number' && Math.abs(value) <= limit;
    if (!valid(latitude, 90) || !valid(longitude, 180)) throw new HttpError(400, 'Invalid coordinates');
    return { latitude, longitude };
}

module.exports = { HttpError, text, id, coordinates };
