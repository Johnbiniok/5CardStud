const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const path = require('path');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname)));
app.use(session({
    secret: 'poker-casino-secret-key-do-not-share',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 }
}));

// ── Auth ──────────────────────────────────────────────────────────────────────

app.post('/api/auth/register', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password)
        return res.status(400).json({ error: 'Username and password are required.' });
    if (username.length < 3 || username.length > 20)
        return res.status(400).json({ error: 'Username must be 3–20 characters.' });
    if (password.length < 6)
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });

    if (db.getUserByUsername(username))
        return res.status(409).json({ error: 'Username is already taken.' });

    const hash = await bcrypt.hash(password, 10);
    const user = db.createUser(username, hash);
    req.session.userId = user.id;
    req.session.username = user.username;
    res.json({ success: true, username: user.username, balance: user.balance });
});

app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password)
        return res.status(400).json({ error: 'Username and password are required.' });

    const user = db.getUserByUsername(username);
    if (!user)
        return res.status(401).json({ error: 'Invalid username or password.' });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid)
        return res.status(401).json({ error: 'Invalid username or password.' });

    req.session.userId = user.id;
    req.session.username = user.username;
    res.json({ success: true, username: user.username, balance: user.balance });
});

app.post('/api/auth/logout', (req, res) => {
    req.session.destroy(() => res.json({ success: true }));
});

app.get('/api/auth/status', (req, res) => {
    if (req.session.userId) {
        const user = db.getUserById(req.session.userId);
        if (user)
            return res.json({ loggedIn: true, username: user.username, balance: user.balance });
    }
    res.json({ loggedIn: false });
});

// ── Game Results ──────────────────────────────────────────────────────────────

app.post('/api/game/result', (req, res) => {
    if (!req.session.userId)
        return res.status(401).json({ error: 'Not logged in.' });

    const { won, betAmount, netChange, difficulty } = req.body;
    if (typeof won !== 'boolean' || typeof netChange !== 'number' || typeof betAmount !== 'number')
        return res.status(400).json({ error: 'Invalid game result data.' });

    db.saveGameResult(req.session.userId, won ? 1 : 0, betAmount, netChange, difficulty);

    const user = db.getUserById(req.session.userId);
    const newBalance = Math.max(0, user.balance + netChange);
    db.updateUserBalance(req.session.userId, newBalance);

    res.json({ success: true, newBalance });
});

// ── Leaderboard ───────────────────────────────────────────────────────────────

app.get('/api/leaderboard', (req, res) => {
    res.json({
        byWins:  db.getLeaderboardByWins(),
        byMoney: db.getLeaderboardByMoney()
    });
});

// ── Root redirect ─────────────────────────────────────────────────────────────

app.get('/', (req, res) => res.redirect('/html/5CardStud.html'));

app.listen(PORT, () =>
    console.log(`Poor Man's Casino running at http://localhost:${PORT}`)
);
