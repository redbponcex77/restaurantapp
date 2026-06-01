require('dotenv').config();
const express = require('express');
const mysql = require('mysql2');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// MySQL connection
const db = mysql.createConnection(process.env.DATABASE_URL || {
  host: 'localhost',
  user: 'root',
  password: '',
  database: 'restaurantapp'
});

db.connect((err) => {
  if (err) {
    console.error('Database connection error:', err.message);
  } else {
    console.log('Connected to MySQL database');
    initDB();
  }
});

function initDB() {
  const createUsers = `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(255) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`;
  const createItems = `CREATE TABLE IF NOT EXISTS food_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    cost DECIMAL(10,2) NOT NULL,
    selling_price DECIMAL(10,2) NOT NULL,
    category VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`;
  db.query(createUsers, (err) => { if (err) console.error('Error creating users table:', err.message); });
  db.query(createItems, (err) => { if (err) console.error('Error creating food_items table:', err.message); });
}

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'Restaurant Food Cost App is running!', timestamp: new Date() });
});

// Register
app.post('/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
  const hashed = await bcrypt.hash(password, 10);
  db.query('INSERT INTO users (username, password) VALUES (?, ?)', [username, hashed], (err) => {
    if (err) return res.status(400).json({ error: 'Username already exists' });
    res.json({ message: 'User registered successfully' });
  });
});

// Login
app.post('/login', (req, res) => {
  const { username, password } = req.body;
  db.query('SELECT * FROM users WHERE username = ?', [username], async (err, results) => {
    if (err || results.length === 0) return res.status(401).json({ error: 'Invalid credentials' });
    const valid = await bcrypt.compare(password, results[0].password);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });
    const token = jwt.sign({ id: results[0].id, username }, process.env.JWT_SECRET || 'secret', { expiresIn: '24h' });
    res.json({ token, message: 'Login successful' });
  });
});

// Auth middleware
function auth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token provided' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET || 'secret');
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

// Get all food items
app.get('/items', auth, (req, res) => {
  db.query('SELECT *, ROUND(((selling_price - cost) / selling_price) * 100, 2) AS margin_percent FROM food_items ORDER BY created_at DESC', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

// Add food item
app.post('/items', auth, (req, res) => {
  const { name, cost, selling_price, category } = req.body;
  if (!name || !cost || !selling_price) return res.status(400).json({ error: 'Name, cost and selling_price required' });
  db.query('INSERT INTO food_items (name, cost, selling_price, category) VALUES (?, ?, ?, ?)', [name, cost, selling_price, category || ''], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id: result.insertId, message: 'Item added successfully' });
  });
});

// Update food item
app.put('/items/:id', auth, (req, res) => {
  const { name, cost, selling_price, category } = req.body;
  db.query('UPDATE food_items SET name=?, cost=?, selling_price=?, category=? WHERE id=?', [name, cost, selling_price, category, req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: 'Item updated successfully' });
  });
});

// Delete food item
app.delete('/items/:id', auth, (req, res) => {
  db.query('DELETE FROM food_items WHERE id=?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: 'Item deleted successfully' });
  });
});

// Summary stats
app.get('/summary', auth, (req, res) => {
  db.query('SELECT COUNT(*) as total_items, AVG((selling_price - cost) / selling_price * 100) as avg_margin, SUM(cost) as total_cost, SUM(selling_price) as total_revenue FROM food_items', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results[0]);
  });
});

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
