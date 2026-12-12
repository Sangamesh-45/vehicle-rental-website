const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, 'db', 'database.db');
// Ensure db directory exists
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
}

// Open SQLite database file
const db = new sqlite3.Database(dbPath);

/**
 * Execute raw multi-line SQL statements (e.g. schemas)
 */
function exec(sql) {
    return new Promise((resolve, reject) => {
        db.exec(sql, (err) => {
            if (err) reject(err);
            else resolve();
        });
    });
}

/**
 * Run a command (INSERT, UPDATE, DELETE)
 */
function run(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function (err) {
            if (err) reject(err);
            else resolve({ lastID: this.lastID, changes: this.changes });
        });
    });
}

/**
 * Retrieve a single row
 */
function get(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => {
            if (err) reject(err);
            else resolve(row);
        });
    });
}

/**
 * Retrieve all rows matching query
 */
function all(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

/**
 * Initialize database with tables and seed records if empty
 */
async function initDatabase() {
    try {
        const schemaPath = path.join(__dirname, 'db', 'schema.sql');
        const seedPath = path.join(__dirname, 'db', 'seed.sql');

        if (fs.existsSync(schemaPath)) {
            const schema = fs.readFileSync(schemaPath, 'utf8');
            await exec(schema);
        } else {
            console.error("Schema SQL file not found!");
        }

        const vehicleColumns = await all("PRAGMA table_info(vehicles)");
        if (!vehicleColumns.some(column => column.name === 'is_listed')) {
            await run("ALTER TABLE vehicles ADD COLUMN is_listed INTEGER NOT NULL DEFAULT 1");
        }
        if (!vehicleColumns.some(column => column.name === 'mileage_range')) {
            await run("ALTER TABLE vehicles ADD COLUMN mileage_range VARCHAR(50)");
        }

        const paymentColumns = await all("PRAGMA table_info(payment_orders)");
        if (!paymentColumns.some(column => column.name === 'provider_session_id')) {
            await run("ALTER TABLE payment_orders ADD COLUMN provider_session_id VARCHAR(255)");
        }
        if (!paymentColumns.some(column => column.name === 'cancel_token')) {
            await run("ALTER TABLE payment_orders ADD COLUMN cancel_token VARCHAR(64)");
        }
        await run(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_provider_session_id ON payment_orders(provider_session_id)"
        );
        await run(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_cancel_token ON payment_orders(cancel_token)"
        );

        // Seeding database when required baseline data is missing
        const vehicleRow = await get("SELECT COUNT(*) as count FROM vehicles");
        const adminRow = await get("SELECT COUNT(*) as count FROM admin_users");
        if ((vehicleRow && vehicleRow.count === 0) || (adminRow && adminRow.count === 0)) {
            if (fs.existsSync(seedPath)) {
                const seed = fs.readFileSync(seedPath, 'utf8');
                await exec(seed);
                console.log("Sample database records seeded successfully.");
            }
        }

        const previousMileageDefaults = {
            CAR101: '19 km/l', CAR102: '513 km/charge', CAR103: '16 km/l',
            CAR104: '7 km/l', CAR105: '22 km/l', CAR106: '325 km/charge',
            CAR107: '15 km/l', CAR108: '13 km/l', CAR109: '16 km/l',
            CAR110: '20 km/l', CAR111: '20 km/l', CAR112: '22 km/l',
            CAR113: '15 km/l', BIKE201: '15 km/l', BIKE202: '20 km/l',
            BIKE203: '20 km/l', BIKE204: '35 km/l', BIKE205: '30 km/l',
            BIKE206: '27 km/l', BIKE207: '28 km/l', BIKE208: '30 km/l',
            BIKE209: '25 km/l', BIKE210: '40 km/l', SCOOT301: '40 km/l',
            SCOOT302: '50 km/l', SCOOT303: '48 km/l', SCOOT304: '126 km/charge'
        };
        // Published mileage and range figures vary by trim; preserve any admin-entered value.
        const modelMileageRanges = {
            CAR101: '25.49 kmpl',
            CAR102: '500+ km/charge',
            CAR103: '16.5 kmpl',
            CAR104: '7 kmpl (approx.)',
            CAR105: '25.35 kmpl',
            CAR106: '275-489 km/charge (variant)',
            CAR107: '15.2 kmpl',
            CAR108: '13 kmpl',
            CAR109: '14.6 kmpl',
            CAR110: '20.51 kmpl',
            CAR111: '18 kmpl (reported)',
            CAR112: '23.8 kmpl',
            CAR113: '15 kmpl (reported)',
            BIKE201: '15 kmpl (approx.)',
            BIKE202: '20 kmpl (approx.)',
            BIKE203: '18-20 kmpl (variant)',
            BIKE204: '35 kmpl (reported)',
            BIKE205: '30 kmpl (reported)',
            BIKE206: '30 kmpl (reported)',
            BIKE207: '28 kmpl (reported)',
            BIKE208: '32 kmpl (reported)',
            BIKE209: '25 kmpl (reported)',
            BIKE210: '38 kmpl (reported)',
            SCOOT301: '40 kmpl (approx.)',
            SCOOT302: '59.5 kmpl (claimed)',
            SCOOT303: '48 kmpl (approx.)',
            SCOOT304: '111-150 km/charge (variant)'
        };
        for (const [vehicleId, mileageRange] of Object.entries(modelMileageRanges)) {
            await run(
                "UPDATE vehicles SET mileage_range = ? WHERE vehicle_id = ? AND (mileage_range IS NULL OR mileage_range = '' OR mileage_range = ?)",
                [mileageRange, vehicleId, previousMileageDefaults[vehicleId]]
            );
        }

        console.log("Database initialized successfully.");
    } catch (err) {
        console.error("Failed to initialize database:", err);
    }
}

module.exports = {
    db,
    initDatabase,
    run,
    get,
    all,
    exec
};
