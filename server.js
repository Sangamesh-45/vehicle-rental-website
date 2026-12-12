require('dotenv').config();
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const Stripe = require('stripe');
const QRCode = require('qrcode');
const dbHelper = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// Express configurations
app.use(express.json({
    verify: (req, res, buffer) => {
        if (req.originalUrl.startsWith('/api/payment/webhook')) {
            req.rawBody = Buffer.from(buffer);
        }
    }
}));
app.use(express.urlencoded({ extended: true }));

// Setup folders
const publicDir = path.join(__dirname, 'public');
const uploadsDir = path.join(publicDir, 'uploads');
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

// Multer storage configuration for vehicle image uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadsDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, 'vehicle-' + uniqueSuffix + path.extname(file.originalname));
    }
});
const upload = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (file.mimetype && file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('Only image files are allowed'));
        }
    }
});

function escapeXml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getLocalTodayStr() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function parseISODate(dateStr) {
    if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        return null;
    }
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (
        dt.getUTCFullYear() !== y ||
        dt.getUTCMonth() !== m - 1 ||
        dt.getUTCDate() !== d
    ) {
        return null;
    }
    return dt;
}

function isValidEmail(email) {
    return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isValidIndianMobile(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    const mobile = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    return /^[6-9]\d{9}$/.test(mobile);
}

function getSiteContactConfig() {
    return {
        phone: (process.env.CONTACT_PHONE || '+91 79969 86614').trim(),
        email: (process.env.CONTACT_EMAIL || 'sangameshneradagi@gmail.com').trim(),
        address: (process.env.CONTACT_ADDRESS || '42, 100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038').trim()
    };
}

function isSmtpConfigured() {
    return Boolean((process.env.SMTP_USER || '').trim() && (process.env.SMTP_PASS || '').trim());
}

function createMailTransporter() {
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;
    return nodemailer.createTransport({
        host: (process.env.SMTP_HOST || 'smtp.gmail.com').trim(),
        port,
        secure,
        auth: {
            user: process.env.SMTP_USER.trim(),
            pass: process.env.SMTP_PASS.trim()
        }
    });
}

async function sendRealEmail({ to, subject, text, html, replyTo }) {
    if (!isSmtpConfigured()) {
        return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
    }
    const site = getSiteContactConfig();
    const fromAddress = (process.env.MAIL_FROM || process.env.SMTP_USER || site.email).trim();
    const transporter = createMailTransporter();
    const info = await transporter.sendMail({
        from: `"DriveEase Bengaluru" <${fromAddress}>`,
        to,
        replyTo,
        subject,
        text,
        html
    });
    return { sent: true, messageId: info.messageId };
}

const PAYMENT_RESERVATION_TTL_MINUTES = 30;

function isUpiSimulationEnabled() {
    return process.env.NODE_ENV !== 'production' && process.env.ENABLE_UPI_SIMULATION === 'true';
}

function generateUpiTransactionReference() {
    return `UPI${crypto.randomInt(0, 1000000000000).toString().padStart(12, '0')}`;
}

function getStripeConfiguration() {
    const publishableKey = (process.env.STRIPE_PUBLISHABLE_KEY || '').trim();
    const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
    if (!publishableKey || !secretKey) {
        return { error: 'Stripe test keys are not configured. Add STRIPE_PUBLISHABLE_KEY and STRIPE_SECRET_KEY to .env.' };
    }
    const isTestSecretKey = secretKey.startsWith('sk_test_') || secretKey.startsWith('rk_test_');
    if (!publishableKey.startsWith('pk_test_') || !isTestSecretKey) {
        return { error: 'This app is configured for Stripe Test Mode. Use a pk_test_ key and an sk_test_ or rk_test_ key.' };
    }
    return { publishableKey, secretKey };
}

function createStripeClient() {
    const configuration = getStripeConfiguration();
    return configuration.error ? null : new Stripe(configuration.secretKey);
}

function getAppBaseUrl() {
    const baseUrl = (process.env.APP_BASE_URL || `http://localhost:${PORT}`).trim();
    const parsedUrl = new URL(baseUrl);
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        throw new Error('APP_BASE_URL must use HTTP or HTTPS.');
    }
    return parsedUrl.origin;
}

async function validateBookingRequest(body) {
    const request = body && typeof body === 'object' ? body : {};
    const cleanName = typeof request.name === 'string' ? request.name.trim() : '';
    const cleanPhone = typeof request.phone === 'string' ? request.phone.trim() : '';
    const cleanEmail = typeof request.email === 'string' ? request.email.trim().toLowerCase() : '';
    const cleanVehicleId = typeof request.vehicle_id === 'string' ? request.vehicle_id.trim() : '';
    const pickupDate = request.pickup_date;
    const returnDate = request.return_date;

    if (!cleanName || !cleanPhone || !cleanEmail || !cleanVehicleId || !pickupDate || !returnDate) {
        return { error: 'Missing required booking details', status: 400 };
    }
    if (!isValidEmail(cleanEmail)) {
        return { error: 'Please provide a valid email address', status: 400 };
    }
    if (!isValidIndianMobile(cleanPhone)) {
        return { error: 'Enter a valid 10-digit Indian mobile number.', status: 400 };
    }

    const start = parseISODate(pickupDate);
    const end = parseISODate(returnDate);
    if (!start || !end) {
        return { error: 'Invalid pickup or return date format', status: 400 };
    }
    if (end < start) {
        return { error: 'Return date must be equal to or later than the pickup date', status: 400 };
    }
    if (start < parseISODate(getLocalTodayStr())) {
        return { error: 'Pickup date cannot be in the past', status: 400 };
    }

    const vehicle = await dbHelper.get('SELECT * FROM vehicles WHERE vehicle_id = ?', [cleanVehicleId]);
    if (!vehicle) {
        return { error: 'Vehicle not found', status: 404 };
    }
    if (Number(vehicle.is_listed) !== 1) {
        return { error: 'This vehicle is not currently accepting bookings.', status: 409 };
    }

    const totalDays = Math.max(1, Math.ceil((end - start) / (1000 * 60 * 60 * 24)));
    const totalAmount = Number((totalDays * vehicle.rent_per_day).toFixed(2));
    return {
        cleanName,
        cleanPhone,
        cleanEmail,
        cleanVehicleId,
        pickupDate,
        returnDate,
        vehicle,
        totalDays,
        totalAmount,
        amountPaise: Math.round(totalAmount * 100)
    };
}

async function getRentalDetails(rentalId) {
    return dbHelper.get(
        `SELECT r.rental_id, r.pickup_date, r.return_date, r.total_days, r.total_amount, r.status,
                c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone,
                COALESCE(v.name, 'Removed Vehicle') AS vehicle_name,
                COALESCE(v.model, '') AS vehicle_model,
                COALESCE(v.vehicle_id, r.vehicle_id) AS vehicle_id,
                COALESCE(v.type, 'Vehicle') AS vehicle_type,
                COALESCE(v.rent_per_day, 0) AS rent_per_day,
                po.status AS payment_status, po.payment_method,
                po.provider_session_id, po.provider_payment_id
         FROM rentals r
         JOIN customers c ON r.customer_id = c.customer_id
         LEFT JOIN vehicles v ON r.vehicle_id = v.vehicle_id
         LEFT JOIN payment_orders po ON po.rental_id = r.rental_id
         WHERE r.rental_id = ?`,
        [rentalId]
    );
}

async function releaseVehicleIfUnreserved(vehicleId, exceptRentalId) {
    const active = await dbHelper.get(
        `SELECT COUNT(*) AS count FROM rentals
         WHERE vehicle_id = ? AND rental_id <> ? AND status IN ('Rented', 'Payment Pending')`,
        [vehicleId, exceptRentalId]
    );
    if (active.count === 0) {
        await dbHelper.run(
            "UPDATE vehicles SET status = 'Available' WHERE vehicle_id = ? AND status = 'Not Available' AND is_listed = 1",
            [vehicleId]
        );
    }
}

async function expirePendingPayments() {
    const expiredPayments = await dbHelper.all(
        `SELECT po.payment_id, po.rental_id, po.provider_session_id, r.vehicle_id
         FROM payment_orders po
         JOIN rentals r ON r.rental_id = po.rental_id
         WHERE po.status = 'Pending'
           AND r.status = 'Payment Pending'
           AND datetime(po.created_at) <= datetime('now', ?)`,
        [`-${PAYMENT_RESERVATION_TTL_MINUTES} minutes`]
    );

    for (const payment of expiredPayments) {
        if (payment.provider_session_id) {
            const stripe = createStripeClient();
            if (!stripe) continue;
            try {
                let session = await stripe.checkout.sessions.retrieve(payment.provider_session_id);
                if (session.status === 'complete' && session.payment_status === 'paid') {
                    const details = await processPaidStripeSession(session);
                    await sendBookingConfirmation(details);
                    continue;
                }
                if (session.status === 'open') {
                    session = await stripe.checkout.sessions.expire(payment.provider_session_id);
                }
                if (session.status !== 'expired') continue;
            } catch (providerErr) {
                console.error('Could not reconcile an expired Stripe Checkout Session:', providerErr.message);
                continue;
            }
        }

        const result = await dbHelper.run(
            "UPDATE payment_orders SET status = 'Expired', updated_at = CURRENT_TIMESTAMP WHERE payment_id = ? AND status = 'Pending'",
            [payment.payment_id]
        );
        if (result.changes === 0) continue;

        await dbHelper.run(
            "UPDATE rentals SET status = 'Payment Expired' WHERE rental_id = ? AND status = 'Payment Pending'",
            [payment.rental_id]
        );
        await releaseVehicleIfUnreserved(payment.vehicle_id, payment.rental_id);
    }
}

async function updatePendingPaymentStatus(sessionId, paymentStatus, rentalStatus) {
    const payment = await dbHelper.get(
        `SELECT po.payment_id, po.rental_id, r.vehicle_id
         FROM payment_orders po JOIN rentals r ON r.rental_id = po.rental_id
         WHERE po.provider_session_id = ? AND po.status = 'Pending'`,
        [sessionId]
    );
    if (!payment) return false;

    const result = await dbHelper.run(
        "UPDATE payment_orders SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE payment_id = ? AND status = 'Pending'",
        [paymentStatus, payment.payment_id]
    );
    if (result.changes === 0) return false;

    await dbHelper.run(
        "UPDATE rentals SET status = ? WHERE rental_id = ? AND status = 'Payment Pending'",
        [rentalStatus, payment.rental_id]
    );
    await releaseVehicleIfUnreserved(payment.vehicle_id, payment.rental_id);
    return true;
}

async function processPaidStripeSession(session) {
    if (!session ||
        session.mode !== 'payment' ||
        session.status !== 'complete' ||
        session.payment_status !== 'paid' ||
        session.livemode !== false) {
        throw new Error('Stripe Checkout Session is not a paid Test Mode session.');
    }

    const payment = await dbHelper.get(
        `SELECT po.*, r.status AS rental_status, r.vehicle_id
         FROM payment_orders po JOIN rentals r ON r.rental_id = po.rental_id
         WHERE po.provider_session_id = ? AND po.provider = 'Stripe'`,
        [session.id]
    );
    if (!payment) {
        throw new Error('Stripe Checkout Session was not found.');
    }
    if (!session.metadata || session.metadata.rental_id !== String(payment.rental_id) ||
        Number(session.amount_total) !== Number(payment.amount_paise) ||
        String(session.currency).toLowerCase() !== String(payment.currency).toLowerCase()) {
        throw new Error('Stripe Checkout Session does not match the booking amount or reference.');
    }

    const paymentIntentId = typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent && session.payment_intent.id;
    const paymentMethod = Array.isArray(session.payment_method_types)
        ? session.payment_method_types.join(',').slice(0, 30)
        : 'Stripe Checkout';

    if (payment.status === 'Paid' && payment.provider_payment_id === paymentIntentId) {
        if (payment.rental_status === 'Payment Pending') {
            await dbHelper.run(
                "UPDATE rentals SET status = 'Rented' WHERE rental_id = ? AND status = 'Payment Pending'",
                [payment.rental_id]
            );
        }
        return getRentalDetails(payment.rental_id);
    }
    if (payment.status !== 'Pending' || payment.rental_status !== 'Payment Pending') {
        throw new Error('This payment reservation is no longer active. Contact support before retrying.');
    }

    const paymentUpdate = await dbHelper.run(
        `UPDATE payment_orders
         SET provider_payment_id = ?, status = 'Paid', payment_method = ?, updated_at = CURRENT_TIMESTAMP
         WHERE payment_id = ? AND status = 'Pending'`,
        [paymentIntentId, paymentMethod, payment.payment_id]
    );
    if (paymentUpdate.changes === 0) {
        const currentPayment = await dbHelper.get(
            "SELECT status, provider_payment_id FROM payment_orders WHERE payment_id = ?",
            [payment.payment_id]
        );
        if (currentPayment && currentPayment.status === 'Paid') {
            if (payment.rental_status === 'Payment Pending') {
                await dbHelper.run(
                    "UPDATE rentals SET status = 'Rented' WHERE rental_id = ? AND status = 'Payment Pending'",
                    [payment.rental_id]
                );
            }
            return getRentalDetails(payment.rental_id);
        }
        throw new Error('Payment status changed while completing the booking.');
    }

    const rentalUpdate = await dbHelper.run(
        "UPDATE rentals SET status = 'Rented' WHERE rental_id = ? AND status = 'Payment Pending'",
        [payment.rental_id]
    );
    if (rentalUpdate.changes === 0) {
        await dbHelper.run(
            "UPDATE payment_orders SET status = 'Pending', provider_payment_id = NULL, payment_method = NULL, updated_at = CURRENT_TIMESTAMP WHERE payment_id = ? AND status = 'Paid'",
            [payment.payment_id]
        );
        throw new Error('The vehicle reservation expired before payment confirmation.');
    }

    return getRentalDetails(payment.rental_id);
}

async function sendBookingConfirmation(details) {
    if (!details || !isSmtpConfigured()) return;

    const site = getSiteContactConfig();
    const vehicleDescription = `${details.vehicle_name}${details.vehicle_model ? ` (${details.vehicle_model})` : ''}`;
    sendRealEmail({
        to: details.customer_email,
        subject: `DriveEase Booking Confirmed (#${details.rental_id}) - ${details.vehicle_name}`,
        text: `Hello ${details.customer_name},\n\nYour Stripe payment is confirmed and booking #${details.rental_id} is active.\nVehicle: ${vehicleDescription}\nVehicle Number / ID: ${details.vehicle_id}\nPickup: ${details.pickup_date}\nReturn: ${details.return_date}\nDuration: ${details.total_days} day(s)\nTotal Paid: INR ${Number(details.total_amount).toFixed(2)}\nPayment ID: ${details.provider_payment_id}\nPayment method: ${details.payment_method || 'Stripe Checkout'}\n\nPickup Location: ${site.address}\nNeed help? Call ${site.phone} or email ${site.email}.`,
        html: `<h2>Booking Confirmed (#${details.rental_id})</h2><p>Hello <strong>${escapeXml(details.customer_name)}</strong>,</p><p>Your Stripe payment is confirmed and your vehicle reservation is active:</p><ul><li><strong>Vehicle:</strong> ${escapeXml(vehicleDescription)}</li><li><strong>Vehicle Number / ID:</strong> ${escapeXml(details.vehicle_id)}</li><li><strong>Pickup Date:</strong> ${escapeXml(details.pickup_date)}</li><li><strong>Return Date:</strong> ${escapeXml(details.return_date)}</li><li><strong>Total Days:</strong> ${details.total_days}</li><li><strong>Total Paid:</strong> &#8377;${Number(details.total_amount).toFixed(2)}</li><li><strong>Payment ID:</strong> ${escapeXml(details.provider_payment_id)}</li><li><strong>Payment method:</strong> ${escapeXml(details.payment_method || 'Stripe Checkout')}</li></ul><p><strong>Pickup Location:</strong> ${escapeXml(site.address)}<br><strong>Support:</strong> ${escapeXml(site.phone)} | ${escapeXml(site.email)}</p>`
    }).catch(mailErr => console.error('Booking confirmation email failed:', mailErr.message));
}

// Simple in-memory session store for admin authentication
const adminSessions = new Map();
const sessionSecret = process.env.SESSION_SECRET || 'driveease-admin-secret';

function parseCookies(req) {
    const cookieHeader = req.headers.cookie || '';
    return cookieHeader.split(';').reduce((acc, part) => {
        const [key, ...value] = part.trim().split('=');
        if (key) {
            acc[key] = decodeURIComponent(value.join('='));
        }
        return acc;
    }, {});
}

function createSessionToken() {
    return crypto.randomBytes(24).toString('hex');
}

function createSessionCookie(res, token) {
    res.setHeader('Set-Cookie', `admin_session=${token}; HttpOnly; Path=/; Max-Age=86400; SameSite=Lax`);
}

function clearSessionCookie(res) {
    res.setHeader('Set-Cookie', 'admin_session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
}

function getAdminSession(req) {
    const cookies = parseCookies(req);
    const token = cookies.admin_session;
    if (!token) return null;

    const session = adminSessions.get(token);
    if (!session) return null;

    if (session.expiresAt <= Date.now()) {
        adminSessions.delete(token);
        return null;
    }

    return session;
}

function requireAdmin(req, res, next) {
    const session = getAdminSession(req);
    if (!session) {
        if (req.path.startsWith('/api/')) {
            return res.status(401).json({ error: 'Admin authentication required' });
        }
        return res.redirect('/admin-login.html');
    }

    req.admin = session;
    next();
}

// Fallback Route for Missing Upload Images
// Dynamically generates a beautiful vector (SVG) vehicle placeholder if file is not found
app.get('/uploads/:filename', (req, res, next) => {
    const filePath = path.join(uploadsDir, req.params.filename);
    if (fs.existsSync(filePath)) {
        return res.sendFile(filePath);
    }
    
    // Generate inline SVG placeholder based on filename hints
    const rawName = req.params.filename.replace(/^(car|bike|scooter)_/i, '').replace(/_/g, ' ').replace(/\.[^/.]+$/, "");
    const name = escapeXml(rawName);
    const isBike = /^(bike_|yamaha|harley|kawasaki|royal_enfield|bajaj|ktm|tvs|hero|vespa|honda_activa|suzuki_burgman|ather)/i.test(req.params.filename);
    const colors = [
        { bg: '#2563eb', fg: '#eff6ff' },
        { bg: '#059669', fg: '#ecfdf5' },
        { bg: '#d97706', fg: '#fffbeb' },
        { bg: '#dc2626', fg: '#fef2f2' },
        { bg: '#7c3aed', fg: '#f5f3ff' }
    ];
    // Hash string to pick a color
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
        hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    const color = colors[Math.abs(hash) % colors.length];

    const vehicleShape = isBike
        ? `<circle cx="145" cy="152" r="24" fill="none" stroke="${color.fg}" stroke-width="6"/>
           <circle cx="255" cy="152" r="24" fill="none" stroke="${color.fg}" stroke-width="6"/>
           <path d="M145,152 L185,112 L222,112 L255,152 M185,112 L168,94 L152,94 M215,112 L236,92 L250,96" fill="none" stroke="${color.fg}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
           <path d="M175,118 L215,118 L205,142 L170,142 Z" fill="${color.fg}" opacity="0.9"/>`
        : `<path d="M105,142 L120,122 L155,104 L235,104 L272,124 L295,134 L295,154 L105,154 Z" fill="${color.fg}" />
           <path d="M158,110 L230,110 L260,126 L142,126 Z" fill="${color.bg}" opacity="0.7"/>
           <circle cx="150" cy="156" r="18" fill="#1e293b" stroke="${color.fg}" stroke-width="3"/>
           <circle cx="250" cy="156" r="18" fill="#1e293b" stroke="${color.fg}" stroke-width="3"/>`;

    const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250" width="100%" height="100%">
        <rect width="100%" height="100%" fill="${color.bg}" />
        <circle cx="200" cy="115" r="60" fill="none" stroke="${color.fg}" stroke-width="3" opacity="0.15"/>
        ${vehicleShape}
        <text x="200" y="214" font-family="system-ui, sans-serif" font-size="16" font-weight="bold" fill="${color.fg}" text-anchor="middle" style="text-transform: uppercase;">
            ${name}
        </text>
    </svg>`;
    
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(svg);
});

// Public site contact info (read from .env so real phone/email/address update everywhere)
app.get('/api/site-info', (req, res) => {
    const site = getSiteContactConfig();
    res.json({
        ...site,
        email_configured: isSmtpConfigured()
    });
});

// Admin auth routes
app.post('/api/admin/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password) {
            return res.status(400).json({ error: 'Username and password are required' });
        }

        const adminUser = await dbHelper.get(
            'SELECT * FROM admin_users WHERE username = ? AND password_hash = ?',
            [username, crypto.createHash('sha256').update(password).digest('hex')]
        );

        if (!adminUser) {
            return res.status(401).json({ error: 'Invalid admin credentials' });
        }

        const token = createSessionToken();
        adminSessions.set(token, {
            userId: adminUser.id,
            username: adminUser.username,
            fullName: adminUser.full_name,
            expiresAt: Date.now() + 24 * 60 * 60 * 1000
        });

        createSessionCookie(res, token);
        res.json({ success: true, message: 'Admin login successful', user: { username: adminUser.username, fullName: adminUser.full_name } });
    } catch (err) {
        res.status(500).json({ error: 'Login failed: ' + err.message });
    }
});

app.post('/api/admin/logout', (req, res) => {
    const session = getAdminSession(req);
    if (session) {
        const cookies = parseCookies(req);
        adminSessions.delete(cookies.admin_session);
    }

    clearSessionCookie(res);
    res.json({ success: true, message: 'Logged out successfully' });
});

app.get('/api/admin/me', (req, res) => {
    const session = getAdminSession(req);
    if (!session) {
        return res.status(401).json({ error: 'Not authenticated' });
    }

    res.json({ authenticated: true, user: { username: session.username, fullName: session.fullName } });
});

app.get('/admin.html', requireAdmin, (req, res, next) => {
    next();
});

// Serve Static Frontend Assets
app.use(express.static(publicDir));

// ==========================================
// API ROUTES
// ==========================================

// 1. VEHICLES - Fetch all (with filters)
app.get('/api/vehicles', async (req, res) => {
    try {
        await expirePendingPayments();
        const { available, search, type, fuel_type, transmission } = req.query;
        let query = "SELECT * FROM vehicles WHERE 1=1";
        const params = [];
        const includeUnlisted = req.query.include_unlisted === 'true' && Boolean(getAdminSession(req));

        if (!includeUnlisted) {
            query += " AND is_listed = 1";
        }

        if (available === 'true') {
            query += " AND status = 'Available' AND is_listed = 1";
        }
        if (type) {
            query += " AND type = ?";
            params.push(type);
        }
        if (fuel_type) {
            query += " AND fuel_type = ?";
            params.push(fuel_type);
        }
        if (transmission) {
            query += " AND transmission = ?";
            params.push(transmission);
        }
        if (search) {
            query += " AND (name LIKE ? OR brand LIKE ? OR model LIKE ?)";
            const searchParam = `%${search}%`;
            params.push(searchParam, searchParam, searchParam);
        }

        query += " ORDER BY CASE WHEN status = 'Available' AND is_listed = 1 THEN 0 ELSE 1 END, name COLLATE NOCASE";
        const vehicles = await dbHelper.all(query, params);
        res.json(vehicles);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch vehicles: " + err.message });
    }
});

// 2. VEHICLE - Fetch single
app.get('/api/vehicles/:id', async (req, res) => {
    try {
        const vehicle = await dbHelper.get("SELECT * FROM vehicles WHERE vehicle_id = ?", [req.params.id]);
        if (!vehicle) {
            return res.status(404).json({ error: "Vehicle not found" });
        }
        if (Number(vehicle.is_listed) === 0 && !getAdminSession(req)) {
            return res.status(404).json({ error: "Vehicle not found" });
        }
        res.json(vehicle);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch vehicle: " + err.message });
    }
});

// 3. VEHICLE - Create (Admin)
app.post('/api/vehicles', requireAdmin, upload.single('image'), async (req, res) => {
    try {
        const { vehicle_id, name, type, brand, model, fuel_type, mileage_range, seats, transmission, rent_per_day } = req.body;
        const cleanId = (vehicle_id || '').trim();
        const cleanName = (name || '').trim();
        const cleanType = (type || '').trim();
        const cleanBrand = (brand || '').trim();
        const parsedRent = parseFloat(rent_per_day);
        const parsedSeats = seats !== undefined && seats !== '' ? parseInt(seats, 10) : 4;

        if (!cleanId || !cleanName || !cleanType || !cleanBrand || Number.isNaN(parsedRent) || parsedRent <= 0) {
            return res.status(400).json({ error: "Required fields missing or invalid daily rate" });
        }
        if (Number.isNaN(parsedSeats) || parsedSeats < 1) {
            return res.status(400).json({ error: "Seating capacity must be at least 1" });
        }

        // Validate uniqueness of ID
        const existing = await dbHelper.get("SELECT vehicle_id FROM vehicles WHERE vehicle_id = ?", [cleanId]);
        if (existing) {
            return res.status(400).json({ error: "A vehicle with this ID already exists" });
        }

        const imagePath = req.file ? `/uploads/${req.file.filename}` : '/uploads/default_vehicle.jpg';

        await dbHelper.run(
            `INSERT INTO vehicles (vehicle_id, name, type, brand, model, fuel_type, mileage_range, seats, transmission, rent_per_day, image, status) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Available')`,
            [cleanId, cleanName, cleanType, cleanBrand, (model || '').trim(), fuel_type || 'Petrol', (mileage_range || '').trim(), parsedSeats, transmission || 'Manual', parsedRent, imagePath]
        );

        res.status(201).json({ success: true, message: "Vehicle added successfully!" });
    } catch (err) {
        res.status(500).json({ error: "Failed to create vehicle: " + err.message });
    }
});

// 4. VEHICLE - Update (Admin)
app.put('/api/vehicles/:id', requireAdmin, upload.single('image'), async (req, res) => {
    try {
        const { name, type, brand, model, fuel_type, mileage_range, seats, transmission, rent_per_day, status } = req.body;
        const vehicleId = req.params.id;

        const existing = await dbHelper.get("SELECT * FROM vehicles WHERE vehicle_id = ?", [vehicleId]);
        if (!existing) {
            return res.status(404).json({ error: "Vehicle not found" });
        }

        const parsedRent = rent_per_day !== undefined && rent_per_day !== '' ? parseFloat(rent_per_day) : existing.rent_per_day;
        const parsedSeats = seats !== undefined && seats !== '' ? parseInt(seats, 10) : existing.seats;
        if (Number.isNaN(parsedRent) || parsedRent <= 0) {
            return res.status(400).json({ error: "Daily rent must be greater than 0" });
        }
        if (Number.isNaN(parsedSeats) || parsedSeats < 1) {
            return res.status(400).json({ error: "Seating capacity must be at least 1" });
        }

        const nextStatus = status || existing.status;
        if (nextStatus === 'Available' && existing.status !== 'Available') {
            const activeRental = await dbHelper.get(
                "SELECT rental_id FROM rentals WHERE vehicle_id = ? AND status IN ('Rented', 'Payment Pending')",
                [vehicleId]
            );
            if (activeRental) {
                return res.status(400).json({ error: "Cannot mark vehicle Available while an active rental is open. Use Active Rentals -> Return Vehicle instead." });
            }
        }

        let imagePath = existing.image;
        if (req.file) {
            imagePath = `/uploads/${req.file.filename}`;
        }

        await dbHelper.run(
            `UPDATE vehicles 
             SET name = ?, type = ?, brand = ?, model = ?, fuel_type = ?, mileage_range = ?, seats = ?, transmission = ?, rent_per_day = ?, image = ?, status = ?
             WHERE vehicle_id = ?`,
            [
                (name || '').trim() || existing.name,
                type || existing.type,
                (brand || '').trim() || existing.brand,
                model !== undefined ? String(model).trim() : existing.model,
                fuel_type || existing.fuel_type,
                mileage_range !== undefined ? String(mileage_range).trim() : existing.mileage_range,
                parsedSeats,
                transmission || existing.transmission,
                parsedRent,
                imagePath,
                nextStatus,
                vehicleId
            ]
        );

        res.json({ success: true, message: "Vehicle details updated successfully!" });
    } catch (err) {
        res.status(500).json({ error: "Failed to update vehicle: " + err.message });
    }
});

app.patch('/api/vehicles/:id/listing', requireAdmin, async (req, res) => {
    try {
        const { is_listed } = req.body;
        if (typeof is_listed !== 'boolean') {
            return res.status(400).json({ error: "is_listed must be true or false" });
        }

        const result = await dbHelper.run(
            "UPDATE vehicles SET is_listed = ? WHERE vehicle_id = ?",
            [is_listed ? 1 : 0, req.params.id]
        );
        if (result.changes === 0) {
            return res.status(404).json({ error: "Vehicle not found" });
        }

        res.json({
            success: true,
            is_listed,
            message: is_listed ? "Bookings enabled for this vehicle." : "Bookings paused for this vehicle."
        });
    } catch (err) {
        res.status(500).json({ error: "Failed to update vehicle booking status: " + err.message });
    }
});

// 5. VEHICLE - Delete (Admin)
app.delete('/api/vehicles/:id', requireAdmin, async (req, res) => {
    try {
        const vehicleId = req.params.id;
        
        // Prevent deletion if currently rented
        const vehicle = await dbHelper.get("SELECT status FROM vehicles WHERE vehicle_id = ?", [vehicleId]);
        if (!vehicle) {
            return res.status(404).json({ error: "Vehicle not found" });
        }
        const activeRental = await dbHelper.get("SELECT rental_id FROM rentals WHERE vehicle_id = ? AND status IN ('Rented', 'Payment Pending')", [vehicleId]);
        if (vehicle.status !== 'Available' || activeRental) {
            return res.status(400).json({ error: "Cannot delete vehicle while it is rented/unavailable" });
        }

        await dbHelper.run("DELETE FROM vehicles WHERE vehicle_id = ?", [vehicleId]);
        res.json({ success: true, message: "Vehicle deleted successfully!" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete vehicle: " + err.message });
    }
});

app.post('/api/payment/upi-qr', async (req, res) => {
    if (!isUpiSimulationEnabled()) {
        return res.status(403).json({ error: 'UPI simulation is disabled outside an explicitly enabled development sandbox.' });
    }

    const request = req.body && typeof req.body === 'object' ? req.body : {};
    const amount = Number(request.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) {
        return res.status(400).json({ error: 'Enter a valid UPI demo amount.' });
    }

    try {
        const transactionReference = generateUpiTransactionReference();
        const qrPayload = [
            'DriveEase UPI Sandbox - DEMO ONLY',
            `Amount: INR ${amount.toFixed(2)}`,
            `Reference: ${transactionReference}`,
            'No payment will be collected'
        ].join('\n');
        const qrDataUrl = await QRCode.toDataURL(qrPayload, {
            errorCorrectionLevel: 'M',
            margin: 1,
            width: 240
        });
        res.json({ qr_data_url: qrDataUrl, transaction_reference: transactionReference, simulation: true });
    } catch (err) {
        console.error('UPI demo QR generation failed:', err.message);
        res.status(500).json({ error: 'Could not generate the UPI demo QR code.' });
    }
});

app.post('/api/payment/upi-simulate', async (req, res) => {
    if (!isUpiSimulationEnabled()) {
        return res.status(403).json({ error: 'UPI simulation is disabled outside an explicitly enabled development sandbox.' });
    }

    try {
        const request = req.body && typeof req.body === 'object' ? req.body : {};
        const bookingRequest = await validateBookingRequest(request);
        if (bookingRequest.error) {
            return res.status(bookingRequest.status).json({ error: bookingRequest.error });
        }

        const allowedApps = ['Google Pay', 'PhonePe', 'Paytm', 'BHIM', 'UPI ID'];
        const paymentApp = typeof request.payment_app === 'string' ? request.payment_app.trim() : '';
        const upiId = typeof request.upi_id === 'string' ? request.upi_id.trim() : '';
        if (!allowedApps.includes(paymentApp)) {
            return res.status(400).json({ error: 'Choose a supported UPI app.' });
        }
        if (!/^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/.test(upiId)) {
            return res.status(400).json({ error: 'Enter a valid UPI ID, such as username@upi or number@ybl.' });
        }

        const requestedReference = typeof request.transaction_reference === 'string'
            ? request.transaction_reference.trim()
            : '';
        if (requestedReference && !/^UPI\d{12}$/.test(requestedReference)) {
            return res.status(400).json({ error: 'Invalid UPI demo transaction reference.' });
        }
        const transactionReference = requestedReference || generateUpiTransactionReference();
        const paymentMethod = `UPI (${paymentApp})`;
        const {
            cleanName,
            cleanPhone,
            cleanEmail,
            cleanVehicleId,
            vehicle,
            pickupDate,
            returnDate,
            totalDays,
            totalAmount,
            amountPaise
        } = bookingRequest;

        if (vehicle.status !== 'Available') {
            return res.status(409).json({ error: 'Vehicle is currently not available for rent.' });
        }
        const lockResult = await dbHelper.run(
            "UPDATE vehicles SET status = 'Not Available' WHERE vehicle_id = ? AND status = 'Available' AND is_listed = 1",
            [cleanVehicleId]
        );
        if (lockResult.changes === 0) {
            return res.status(409).json({ error: 'Vehicle was just reserved by another customer. Please choose another vehicle.' });
        }

        let rentalId;
        let paymentId;
        try {
            let customer = await dbHelper.get(
                'SELECT customer_id FROM customers WHERE LOWER(email) = ?',
                [cleanEmail]
            );
            let customerId;
            if (!customer) {
                const customerResult = await dbHelper.run(
                    'INSERT INTO customers (name, phone, email) VALUES (?, ?, ?)',
                    [cleanName, cleanPhone, cleanEmail]
                );
                customerId = customerResult.lastID;
            } else {
                customerId = customer.customer_id;
                await dbHelper.run(
                    'UPDATE customers SET name = ?, phone = ? WHERE customer_id = ?',
                    [cleanName, cleanPhone, customerId]
                );
            }

            const rentalResult = await dbHelper.run(
                `INSERT INTO rentals (customer_id, vehicle_id, pickup_date, return_date, total_days, total_amount, status)
                 VALUES (?, ?, ?, ?, ?, ?, 'Rented')`,
                [customerId, cleanVehicleId, pickupDate, returnDate, totalDays, totalAmount]
            );
            rentalId = rentalResult.lastID;

            const paymentResult = await dbHelper.run(
                `INSERT INTO payment_orders
                    (rental_id, provider, provider_payment_id, amount_paise, currency, status, payment_method)
                 VALUES (?, 'UPI Simulation', ?, ?, 'inr', 'Paid', ?)`,
                [rentalId, transactionReference, amountPaise, paymentMethod]
            );
            paymentId = paymentResult.lastID;
        } catch (dbErr) {
            if (rentalId) {
                await dbHelper.run(
                    "UPDATE rentals SET status = 'Payment Failed' WHERE rental_id = ?",
                    [rentalId]
                );
            }
            if (paymentId) {
                await dbHelper.run(
                    "UPDATE payment_orders SET status = 'Failed', updated_at = CURRENT_TIMESTAMP WHERE payment_id = ?",
                    [paymentId]
                );
            }
            await releaseVehicleIfUnreserved(cleanVehicleId, rentalId || 0);
            throw dbErr;
        }

        res.status(201).json({
            success: true,
            simulation: true,
            transaction_reference: transactionReference,
            booking: await getRentalDetails(rentalId)
        });
    } catch (err) {
        console.error('UPI sandbox booking failed:', err);
        res.status(500).json({ error: 'Could not complete the UPI simulation. Please retry.' });
    }
});

app.post('/api/payment/checkout-sessions', async (req, res) => {
    try {
        const configuration = getStripeConfiguration();
        if (configuration.error) {
            return res.status(503).json({ error: configuration.error });
        }
        const stripe = new Stripe(configuration.secretKey);
        await expirePendingPayments();

        const bookingRequest = await validateBookingRequest(req.body);
        if (bookingRequest.error) {
            return res.status(bookingRequest.status).json({ error: bookingRequest.error });
        }
        const {
            cleanName,
            cleanPhone,
            cleanEmail,
            cleanVehicleId,
            pickupDate: pickup_date,
            returnDate: return_date,
            vehicle,
            totalDays,
            totalAmount,
            amountPaise
        } = bookingRequest;

        const existingPending = await dbHelper.get(
            `SELECT po.provider_session_id, po.amount_paise, r.rental_id
             FROM payment_orders po
             JOIN rentals r ON r.rental_id = po.rental_id
             JOIN customers c ON c.customer_id = r.customer_id
             WHERE LOWER(c.email) = ? AND r.vehicle_id = ?
               AND r.pickup_date = ? AND r.return_date = ?
               AND r.status = 'Payment Pending' AND po.status = 'Pending'
               AND po.provider = 'Stripe' AND po.provider_session_id IS NOT NULL`,
            [cleanEmail, cleanVehicleId, pickup_date, return_date]
        );
        if (existingPending) {
            const existingSession = await stripe.checkout.sessions.retrieve(existingPending.provider_session_id);
            if (existingSession.status === 'complete' && existingSession.payment_status === 'paid') {
                const booking = await processPaidStripeSession(existingSession);
                await sendBookingConfirmation(booking);
                return res.json({ success: true, paid: true, booking });
            }
            if (existingSession.status !== 'open' || !existingSession.url) {
                return res.status(409).json({ error: 'This checkout session is no longer available. Please start a new booking.' });
            }
            return res.json({
                success: true,
                session_id: existingSession.id,
                url: existingSession.url,
                checkout_url: existingSession.url,
                amount: existingPending.amount_paise,
                currency: 'INR',
                booking: await getRentalDetails(existingPending.rental_id)
            });
        }
        if (vehicle.status !== 'Available') {
            return res.status(409).json({ error: 'Vehicle is currently not available for rent.' });
        }

        const lockResult = await dbHelper.run(
            "UPDATE vehicles SET status = 'Not Available' WHERE vehicle_id = ? AND status = 'Available' AND is_listed = 1",
            [cleanVehicleId]
        );
        if (lockResult.changes === 0) {
            return res.status(409).json({ error: 'Vehicle was just reserved by another customer. Please choose another vehicle.' });
        }

        const cancelToken = crypto.randomBytes(32).toString('hex');
        let rentalId;
        let paymentId;
        try {
            let customer = await dbHelper.get("SELECT customer_id FROM customers WHERE LOWER(email) = ?", [cleanEmail]);
            let customerId;
            if (!customer) {
                const customerResult = await dbHelper.run(
                    "INSERT INTO customers (name, phone, email) VALUES (?, ?, ?)",
                    [cleanName, cleanPhone, cleanEmail]
                );
                customerId = customerResult.lastID;
            } else {
                customerId = customer.customer_id;
                await dbHelper.run(
                    "UPDATE customers SET name = ?, phone = ? WHERE customer_id = ?",
                    [cleanName, cleanPhone, customerId]
                );
            }

            const rentalResult = await dbHelper.run(
                `INSERT INTO rentals (customer_id, vehicle_id, pickup_date, return_date, total_days, total_amount, status)
                 VALUES (?, ?, ?, ?, ?, ?, 'Payment Pending')`,
                [customerId, cleanVehicleId, pickup_date, return_date, totalDays, totalAmount]
            );
            rentalId = rentalResult.lastID;

            const paymentResult = await dbHelper.run(
                `INSERT INTO payment_orders (rental_id, provider, cancel_token, amount_paise, currency, status)
                 VALUES (?, 'Stripe', ?, ?, 'inr', 'Pending')`,
                [rentalId, cancelToken, amountPaise]
            );
            paymentId = paymentResult.lastID;
        } catch (dbErr) {
            if (rentalId) {
                await dbHelper.run("UPDATE rentals SET status = 'Payment Failed' WHERE rental_id = ?", [rentalId]);
            }
            if (paymentId) {
                await dbHelper.run("UPDATE payment_orders SET status = 'Failed', updated_at = CURRENT_TIMESTAMP WHERE payment_id = ?", [paymentId]);
            }
            await releaseVehicleIfUnreserved(cleanVehicleId, rentalId || 0);
            throw dbErr;
        }

        let stripeSession;
        try {
            const checkoutBaseUrl = getAppBaseUrl();
            const sessionMetadata = {
                rental_id: String(rentalId),
                vehicle_id: cleanVehicleId
            };
            stripeSession = await stripe.checkout.sessions.create({
                mode: 'payment',
                payment_method_types: ['card'],
                line_items: [{
                    price_data: {
                        currency: 'inr',
                        product_data: {
                            name: vehicle.name,
                            description: `${totalDays} rental day(s), vehicle ID ${cleanVehicleId}`
                        },
                        unit_amount: amountPaise
                    },
                    quantity: 1
                }],
                customer_email: cleanEmail,
                client_reference_id: String(rentalId),
                metadata: sessionMetadata,
                payment_intent_data: { metadata: sessionMetadata },
                success_url: `${checkoutBaseUrl}/vehicles.html?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
                cancel_url: `${checkoutBaseUrl}/vehicles.html?checkout=cancelled&cancel_token=${cancelToken}`,
                expires_at: Math.floor(Date.now() / 1000) + (PAYMENT_RESERVATION_TTL_MINUTES + 1) * 60
            });
            if (!stripeSession.id || !stripeSession.url || Number(stripeSession.amount_total) !== amountPaise) {
                throw new Error('Stripe returned an invalid Checkout Session.');
            }
        } catch (providerErr) {
            await dbHelper.run(
                "UPDATE payment_orders SET status = 'Failed', updated_at = CURRENT_TIMESTAMP WHERE payment_id = ? AND status = 'Pending'",
                [paymentId]
            );
            await dbHelper.run(
                "UPDATE rentals SET status = 'Payment Failed' WHERE rental_id = ? AND status = 'Payment Pending'",
                [rentalId]
            );
            await releaseVehicleIfUnreserved(cleanVehicleId, rentalId);
            console.error('Stripe Checkout Session creation failed:', providerErr.message);
            return res.status(502).json({ error: 'Could not start secure checkout. Please try again.' });
        }

        await dbHelper.run(
            "UPDATE payment_orders SET provider = 'Stripe', provider_session_id = ?, updated_at = CURRENT_TIMESTAMP WHERE payment_id = ?",
            [stripeSession.id, paymentId]
        );
        res.status(201).json({
            success: true,
            session_id: stripeSession.id,
            url: stripeSession.url,
            checkout_url: stripeSession.url,
            amount: amountPaise,
            currency: 'INR',
            booking: await getRentalDetails(rentalId)
        });
    } catch (err) {
        console.error('Payment order creation failed:', err);
        res.status(500).json({ error: 'Could not create the payment order. Please try again.' });
    }
});

app.post('/api/payment/verify-session', async (req, res) => {
    try {
        const configuration = getStripeConfiguration();
        if (configuration.error) {
            return res.status(503).json({ error: configuration.error });
        }
        const sessionId = (req.body.session_id || '').trim();
        if (!sessionId) {
            return res.status(400).json({ error: 'Missing Stripe Checkout Session ID.' });
        }

        const stripe = new Stripe(configuration.secretKey);
        const payment = await dbHelper.get(
            "SELECT status FROM payment_orders WHERE provider_session_id = ? AND provider = 'Stripe'",
            [sessionId]
        );
        if (!payment) {
            return res.status(404).json({ error: 'Stripe Checkout Session was not found.' });
        }

        const session = await stripe.checkout.sessions.retrieve(sessionId);
        if (session.status === 'complete' && session.payment_status !== 'paid') {
            return res.status(202).json({ success: false, pending: true, message: 'Payment is still processing.' });
        }
        if (session.status !== 'complete' || session.payment_status !== 'paid') {
            return res.status(409).json({ error: 'Stripe has not confirmed payment for this session.' });
        }

        const details = await processPaidStripeSession(session);
        if (payment.status !== 'Paid') {
            await sendBookingConfirmation(details);
        }
        res.json({ success: true, booking: details });
    } catch (err) {
        console.error('Stripe Checkout Session verification failed:', err.message);
        res.status(502).json({ error: 'Could not verify the payment yet. Check My Bookings before retrying.' });
    }
});

app.post('/api/payment/cancel', async (req, res) => {
    try {
        const configuration = getStripeConfiguration();
        if (configuration.error) {
            return res.status(503).json({ error: configuration.error });
        }
        const cancelToken = typeof req.body.cancel_token === 'string' ? req.body.cancel_token.trim() : '';
        if (!/^[a-f0-9]{64}$/i.test(cancelToken)) {
            return res.status(400).json({ error: 'Invalid checkout cancellation reference.' });
        }
        const payment = await dbHelper.get(
            `SELECT po.status, po.provider_session_id, r.rental_id
             FROM payment_orders po JOIN rentals r ON r.rental_id = po.rental_id
             WHERE po.cancel_token = ? AND po.provider = 'Stripe'`,
            [cancelToken]
        );
        if (!payment) {
            return res.status(404).json({ error: 'Payment reservation was not found.' });
        }
        if (payment.status === 'Paid') {
            return res.json({ success: true, paid: true, booking: await getRentalDetails(payment.rental_id) });
        }
        if (payment.status === 'Pending') {
            const stripe = new Stripe(configuration.secretKey);
            let session = await stripe.checkout.sessions.retrieve(payment.provider_session_id);
            if (session.status === 'complete' && session.payment_status === 'paid') {
                const details = await processPaidStripeSession(session);
                await sendBookingConfirmation(details);
                return res.json({ success: true, paid: true, booking: details });
            }
            if (session.status === 'complete') {
                return res.status(202).json({ success: true, pending: true });
            }
            if (session.status === 'open') {
                session = await stripe.checkout.sessions.expire(session.id);
            }
            if (session.status === 'expired') {
                await updatePendingPaymentStatus(session.id, 'Cancelled', 'Payment Cancelled');
            } else {
                return res.status(409).json({ error: 'The checkout session could not be cancelled safely.' });
            }
        }
        res.json({ success: true });
    } catch (err) {
        console.error('Payment cancellation update failed:', err);
        res.status(500).json({ error: 'Could not update the cancelled payment.' });
    }
});

app.post('/api/payment/webhook', async (req, res) => {
    const configuration = getStripeConfiguration();
    const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
    if (configuration.error || !webhookSecret) {
        return res.status(503).json({ error: 'Stripe test-mode API and webhook keys are not configured.' });
    }

    const signature = req.get('stripe-signature');
    if (!req.rawBody || !signature) {
        return res.status(400).json({ error: 'Missing Stripe webhook signature or body.' });
    }

    let event;
    try {
        event = new Stripe(configuration.secretKey).webhooks.constructEvent(
            req.rawBody,
            signature,
            webhookSecret
        );
    } catch (err) {
        console.error('Stripe webhook signature verification failed:', err.message);
        return res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
    }

    if (event.livemode) {
        return res.status(400).json({ error: 'Live-mode Stripe events are not accepted by this test-mode app.' });
    }

    try {
        const session = event.data && event.data.object;
        if (event.type === 'checkout.session.completed' ||
            event.type === 'checkout.session.async_payment_succeeded') {
            if (session && session.payment_status === 'paid') {
                const previousPayment = await dbHelper.get(
                    "SELECT status FROM payment_orders WHERE provider_session_id = ?",
                    [session.id]
                );
                const booking = await processPaidStripeSession(session);
                if (!previousPayment || previousPayment.status !== 'Paid') {
                    await sendBookingConfirmation(booking);
                }
            }
        } else if (event.type === 'checkout.session.async_payment_failed') {
            await updatePendingPaymentStatus(session.id, 'Failed', 'Payment Failed');
        } else if (event.type === 'checkout.session.expired') {
            await updatePendingPaymentStatus(session.id, 'Expired', 'Payment Expired');
        }
        res.json({ received: true });
    } catch (err) {
        console.error('Stripe webhook processing failed:', err.message);
        res.status(500).json({ error: 'Stripe webhook processing failed.' });
    }
});

// Keep the old URL from creating unpaid rentals.
app.post('/api/rent', (req, res) => {
    res.status(410).json({ error: 'Bookings require verified payment. Use /api/payment/checkout-sessions.' });
});

// 6b. CUSTOMER BOOKING LOOKUP
app.get('/api/bookings/lookup', async (req, res) => {
    try {
        await expirePendingPayments();
        const email = (req.query.email || '').trim().toLowerCase();
        const bookingId = (req.query.booking_id || '').trim();

        if (!isValidEmail(email)) {
            return res.status(400).json({ error: "Please enter a valid email address to look up bookings" });
        }

        let query = `
            SELECT r.rental_id, r.pickup_date, r.return_date, r.total_days, r.total_amount, r.status,
                   COALESCE(po.status, 'Not Required') AS payment_status,
                   po.payment_method, po.provider_session_id, po.provider_payment_id,
                   c.name as customer_name, c.email as customer_email, c.phone as customer_phone,
                   COALESCE(v.name, 'Removed Vehicle') as vehicle_name,
                   COALESCE(v.model, '') as vehicle_model,
                   COALESCE(v.vehicle_id, r.vehicle_id) as vehicle_id,
                   COALESCE(v.type, 'Vehicle') as vehicle_type,
                   COALESCE(v.rent_per_day, 0) as rent_per_day
            FROM rentals r
            JOIN customers c ON r.customer_id = c.customer_id
            LEFT JOIN vehicles v ON r.vehicle_id = v.vehicle_id
            LEFT JOIN payment_orders po ON po.rental_id = r.rental_id
            WHERE LOWER(c.email) = ?
        `;
        const params = [email];

        if (bookingId) {
            const parsedId = parseInt(bookingId.replace(/^#/, ''), 10);
            if (Number.isNaN(parsedId)) {
                return res.status(400).json({ error: "Booking ID must be a valid number" });
            }
            query += " AND r.rental_id = ?";
            params.push(parsedId);
        }

        query += " ORDER BY r.rental_id DESC";
        const bookings = await dbHelper.all(query, params);
        res.json(bookings);
    } catch (err) {
        res.status(500).json({ error: "Failed to look up bookings: " + err.message });
    }
});

// 7. RETURN VEHICLE
app.post('/api/return/:rental_id', requireAdmin, async (req, res) => {
    try {
        const rentalId = req.params.rental_id;
        const rental = await dbHelper.get("SELECT * FROM rentals WHERE rental_id = ?", [rentalId]);

        if (!rental) {
            return res.status(404).json({ error: "Rental booking record not found." });
        }
        if (rental.status === 'Returned') {
            return res.status(400).json({ error: "Vehicle already returned for this rental record." });
        }
        if (rental.status !== 'Rented') {
            return res.status(400).json({ error: 'Only a paid active rental can be returned.' });
        }

        // Mark rental as Returned
        await dbHelper.run("UPDATE rentals SET status = 'Returned' WHERE rental_id = ?", [rentalId]);

        // Restore Vehicle availability
        await dbHelper.run("UPDATE vehicles SET status = 'Available' WHERE vehicle_id = ?", [rental.vehicle_id]);

        // Get details for generating final bill
        const invoice = await dbHelper.get(
            `SELECT r.rental_id, r.pickup_date, r.return_date, r.total_days, r.total_amount, 
                    COALESCE(v.name, 'Removed Vehicle') as vehicle_name,
                    COALESCE(v.rent_per_day, 0) as rent_per_day,
                    COALESCE(c.name, 'Customer') as customer_name,
                    COALESCE(c.email, '') as email
             FROM rentals r
             LEFT JOIN vehicles v ON r.vehicle_id = v.vehicle_id
             LEFT JOIN customers c ON r.customer_id = c.customer_id
             WHERE r.rental_id = ?`,
            [rentalId]
        );

        res.json({
            success: true,
            message: "Vehicle returned successfully!",
            invoice: invoice
        });
    } catch (err) {
        res.status(500).json({ error: "Return transaction failed: " + err.message });
    }
});

// 8. RENTAL HISTORY
app.get('/api/rentals', requireAdmin, async (req, res) => {
    try {
        await expirePendingPayments();
        const query = `
            SELECT r.rental_id, r.pickup_date, r.return_date, r.total_days, r.total_amount, r.status,
                   COALESCE(po.status, 'Not Required') AS payment_status,
                   po.payment_method, po.provider_session_id, po.provider_payment_id,
                   COALESCE(c.name, 'Unknown Customer') as customer_name,
                   COALESCE(c.phone, '') as customer_phone,
                   COALESCE(c.email, '') as customer_email,
                   COALESCE(v.name, 'Removed Vehicle') as vehicle_name,
                   COALESCE(v.type, 'N/A') as vehicle_type,
                   COALESCE(v.rent_per_day, 0) as rent_per_day
            FROM rentals r
            LEFT JOIN customers c ON r.customer_id = c.customer_id
            LEFT JOIN vehicles v ON r.vehicle_id = v.vehicle_id
            LEFT JOIN payment_orders po ON po.rental_id = r.rental_id
            ORDER BY r.rental_id DESC
        `;
        const rentals = await dbHelper.all(query);
        res.json(rentals);
    } catch (err) {
        res.status(500).json({ error: "Failed to load rental history: " + err.message });
    }
});

app.get('/api/customers', requireAdmin, async (req, res) => {
    try {
        const customers = await dbHelper.all(`
            SELECT c.customer_id, c.name, c.phone, c.email,
                   COUNT(r.rental_id) AS rental_count,
                   MAX(r.pickup_date) AS latest_pickup
            FROM customers c
            LEFT JOIN rentals r ON r.customer_id = c.customer_id
            GROUP BY c.customer_id, c.name, c.phone, c.email
            ORDER BY c.customer_id DESC
        `);
        res.json(customers);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch customers: " + err.message });
    }
});

// 8b. CONTACT & NEWSLETTER ROUTES
app.post('/api/contact', async (req, res) => {
    try {
        const { name, email, subject, message } = req.body;
        const cleanName = (name || '').trim();
        const cleanEmail = (email || '').trim().toLowerCase();
        const cleanSubject = (subject || '').trim();
        const cleanMessage = (message || '').trim();

        if (!cleanName || !cleanEmail || !cleanSubject || !cleanMessage) {
            return res.status(400).json({ error: "All contact form fields are required" });
        }
        if (!isValidEmail(cleanEmail)) {
            return res.status(400).json({ error: "Please enter a valid email address" });
        }

        const result = await dbHelper.run(
            "INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)",
            [cleanName, cleanEmail, cleanSubject, cleanMessage]
        );

        const site = getSiteContactConfig();
        let emailSent = false;
        let emailReason = null;

        try {
            const mailResult = await sendRealEmail({
                to: site.email,
                replyTo: cleanEmail,
                subject: `[DriveEase Inquiry #${result.lastID}] ${cleanSubject}`,
                text: `New customer inquiry from DriveEase:\n\nName: ${cleanName}\nEmail: ${cleanEmail}\nSubject: ${cleanSubject}\n\nMessage:\n${cleanMessage}`,
                html: `<h3>New Customer Inquiry (#${result.lastID})</h3><p><strong>Name:</strong> ${escapeXml(cleanName)}<br><strong>Email:</strong> ${escapeXml(cleanEmail)}<br><strong>Subject:</strong> ${escapeXml(cleanSubject)}</p><p><strong>Message:</strong><br>${escapeXml(cleanMessage).replace(/\n/g, '<br>')}</p>`
            });
            emailSent = mailResult.sent;
            emailReason = mailResult.reason || null;

            if (emailSent) {
                await sendRealEmail({
                    to: cleanEmail,
                    subject: `We received your inquiry (#${result.lastID}) - DriveEase`,
                    text: `Hi ${cleanName},\n\nThank you for contacting DriveEase Bengaluru. We have received your message regarding "${cleanSubject}" and our team will respond shortly.\n\nPhone: ${site.phone}\nAddress: ${site.address}`,
                    html: `<p>Hi <strong>${escapeXml(cleanName)}</strong>,</p><p>Thank you for contacting DriveEase Bengaluru. We have received your inquiry regarding <strong>${escapeXml(cleanSubject)}</strong> and will get back to you shortly.</p><p><strong>Phone:</strong> ${escapeXml(site.phone)}<br><strong>Address:</strong> ${escapeXml(site.address)}</p>`
                }).catch(() => {});
            }
        } catch (mailErr) {
            console.error('Contact email delivery error:', mailErr.message);
            emailReason = mailErr.message;
        }

        const responseMessage = emailSent
            ? "Thank you! Your message has been emailed to our team and saved."
            : emailReason === 'SMTP_NOT_CONFIGURED'
                ? "Message saved! Configure SMTP_USER and SMTP_PASS in .env to enable live email delivery."
                : "Message saved to our inbox, though live email delivery failed. Please check SMTP settings.";

        res.status(201).json({
            success: true,
            message_id: result.lastID,
            email_sent: emailSent,
            email_configured: isSmtpConfigured(),
            message: responseMessage
        });
    } catch (err) {
        res.status(500).json({ error: "Failed to submit contact message: " + err.message });
    }
});

app.post('/api/newsletter', async (req, res) => {
    try {
        const cleanEmail = (req.body.email || '').trim().toLowerCase();
        if (!isValidEmail(cleanEmail)) {
            return res.status(400).json({ error: "Please enter a valid email address" });
        }

        const result = await dbHelper.run(
            "INSERT OR IGNORE INTO newsletter_subscribers (email) VALUES (?)",
            [cleanEmail]
        );

        if (result.changes === 0) {
            return res.json({ success: true, alreadySubscribed: true, message: "You are already subscribed to DriveEase updates!" });
        }

        res.status(201).json({ success: true, alreadySubscribed: false, message: "Subscribed! Watch your inbox for fleet updates and offers." });
    } catch (err) {
        res.status(500).json({ error: "Newsletter subscription failed: " + err.message });
    }
});

app.get('/api/admin/messages', requireAdmin, async (req, res) => {
    try {
        const messages = await dbHelper.all("SELECT * FROM contact_messages ORDER BY message_id DESC");
        res.json(messages);
    } catch (err) {
        res.status(500).json({ error: "Failed to load contact messages: " + err.message });
    }
});

app.patch('/api/admin/messages/:id/read', requireAdmin, async (req, res) => {
    try {
        const msg = await dbHelper.get("SELECT status FROM contact_messages WHERE message_id = ?", [req.params.id]);
        if (!msg) {
            return res.status(404).json({ error: "Message not found" });
        }
        const nextStatus = req.body.status || (msg.status === 'Unread' ? 'Read' : 'Unread');
        await dbHelper.run("UPDATE contact_messages SET status = ? WHERE message_id = ?", [nextStatus, req.params.id]);
        res.json({ success: true, status: nextStatus });
    } catch (err) {
        res.status(500).json({ error: "Failed to update message status: " + err.message });
    }
});

app.delete('/api/admin/messages/:id', requireAdmin, async (req, res) => {
    try {
        const result = await dbHelper.run("DELETE FROM contact_messages WHERE message_id = ?", [req.params.id]);
        if (result.changes === 0) {
            return res.status(404).json({ error: "Message not found" });
        }
        res.json({ success: true, message: "Message deleted" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete message: " + err.message });
    }
});

// ==========================================
// DASHBOARD & ANALYTICS API
// ==========================================

// 9. METRICS
app.get('/api/dashboard/stats', requireAdmin, async (req, res) => {
    try {
        await expirePendingPayments();
        const vehiclesCount = await dbHelper.get("SELECT COUNT(*) as total FROM vehicles");
        const availableCount = await dbHelper.get("SELECT COUNT(*) as total FROM vehicles WHERE status = 'Available' AND is_listed = 1");
        const rentedCount = await dbHelper.get("SELECT COUNT(*) as total FROM vehicles WHERE status = 'Not Available'");
        const customersCount = await dbHelper.get("SELECT COUNT(*) as total FROM customers");
        const revenueSum = await dbHelper.get("SELECT SUM(total_amount) as total FROM rentals WHERE status IN ('Rented', 'Returned')");
        const unreadMessages = await dbHelper.get("SELECT COUNT(*) as total FROM contact_messages WHERE status = 'Unread'");

        res.json({
            total_vehicles: vehiclesCount.total,
            available_vehicles: availableCount.total,
            rented_vehicles: rentedCount.total,
            total_customers: customersCount.total,
            total_revenue: revenueSum.total || 0,
            unread_messages: unreadMessages ? unreadMessages.total : 0
        });
    } catch (err) {
        res.status(500).json({ error: "Failed to aggregate statistics: " + err.message });
    }
});

// 10. REVENUE BY MONTH (For Chart.js)
app.get('/api/dashboard/revenue-chart', requireAdmin, async (req, res) => {
    try {
        // Aggregates monthly revenue for the latest 12 months in chronological order
        const query = `
            SELECT month, amount FROM (
                SELECT strftime('%Y-%m', pickup_date) as month, SUM(total_amount) as amount 
                FROM rentals
                WHERE status IN ('Rented', 'Returned')
                GROUP BY month 
                ORDER BY month DESC 
                LIMIT 12
            )
            ORDER BY month ASC
        `;
        const rows = await dbHelper.all(query);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: "Failed to compile revenue analytics: " + err.message });
    }
});

// 11. VEHICLE TYPE DISTRIBUTION
app.get('/api/dashboard/type-stats', requireAdmin, async (req, res) => {
    try {
        const query = `
            SELECT type, COUNT(*) as count 
            FROM vehicles 
            GROUP BY type
        `;
        const rows = await dbHelper.all(query);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: "Failed to compile inventory ratios: " + err.message });
    }
});

// Upload & general error middleware
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError || err.message === 'Only image files are allowed') {
        return res.status(400).json({ error: err.message });
    }
    next(err);
});

// ==========================================
// START SERVER
// ==========================================
dbHelper.initDatabase().then(() => {
    app.listen(PORT, () => {
        console.log(`Vehicle Rental Server listening at http://localhost:${PORT}`);
    });
});
