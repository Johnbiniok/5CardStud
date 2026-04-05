const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(path.join(__dirname, 'poker.db'));

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        balance INTEGER DEFAULT 1000,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS game_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        won INTEGER NOT NULL,
        bet_amount INTEGER NOT NULL,
        net_change INTEGER NOT NULL,
        difficulty TEXT NOT NULL,
        played_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    );
`);

const getUserByUsername = (username) =>
    db.prepare('SELECT * FROM users WHERE username = ?').get(username);

const getUserById = (id) =>
    db.prepare('SELECT * FROM users WHERE id = ?').get(id);

const createUser = (username, passwordHash) => {
    const result = db.prepare(
        'INSERT INTO users (username, password_hash) VALUES (?, ?)'
    ).run(username, passwordHash);
    return { id: result.lastInsertRowid, username, balance: 1000 };
};

const updateUserBalance = (userId, newBalance) =>
    db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(newBalance, userId);

const saveGameResult = (userId, won, betAmount, netChange, difficulty) =>
    db.prepare(
        'INSERT INTO game_results (user_id, won, bet_amount, net_change, difficulty) VALUES (?, ?, ?, ?, ?)'
    ).run(userId, won, betAmount, netChange, difficulty);

const getLeaderboardByWins = () =>
    db.prepare(`
        SELECT u.username,
               COUNT(*) AS total_games,
               SUM(r.won) AS wins,
               ROUND(100.0 * SUM(r.won) / COUNT(*), 1) AS win_percentage,
               SUM(r.net_change) AS total_earnings,
               u.balance
        FROM users u
        JOIN game_results r ON u.id = r.user_id
        GROUP BY u.id, u.username
        HAVING total_games >= 1
        ORDER BY win_percentage DESC, total_games DESC
        LIMIT 20
    `).all();

const getLeaderboardByMoney = () =>
    db.prepare(`
        SELECT u.username,
               COUNT(*) AS total_games,
               SUM(r.won) AS wins,
               ROUND(100.0 * SUM(r.won) / COUNT(*), 1) AS win_percentage,
               SUM(r.net_change) AS total_earnings,
               u.balance
        FROM users u
        JOIN game_results r ON u.id = r.user_id
        GROUP BY u.id, u.username
        HAVING total_games >= 1
        ORDER BY total_earnings DESC
        LIMIT 20
    `).all();

module.exports = {
    getUserByUsername,
    getUserById,
    createUser,
    updateUserBalance,
    saveGameResult,
    getLeaderboardByWins,
    getLeaderboardByMoney
};
