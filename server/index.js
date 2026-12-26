const config = require('./config');
const app = require('./app');

app.listen(config.port, (err) => {
    if (err) {
        console.error(`Could not start on port ${config.port}: ${err.message}`);
        process.exit(1);
    }
    console.log(`Running at http://localhost:${config.port}`);
});
