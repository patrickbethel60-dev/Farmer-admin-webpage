require('dotenv').config();
const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const session = require('express-session');
const path = require('path');

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));
app.use(session({
    secret: 'farmer-admin-secret',
    resave: false,
    saveUninitialized: false
}));

// Connect to Aiven database
const db = mysql.createConnection({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

db.connect((err) => {
  if (err) {
    console.error('Connection failed:', err);
    return;
  }
  console.log('Connected to database!');
});

// ================
// AUTH ROUTES
// ================

// Login
app.post('/login', (req, res) => {
    const { username, password } = req.body;
    db.query('SELECT * FROM admins WHERE username = ? AND password = ?',
        [username, password],
        (err, results) => {
            if (err) return res.status(500).json({ error: 'Server error' });
            if (results.length === 0) return res.status(401).json({ error: 'Invalid username or password' });
            req.session.admin = results[0];
            res.json({ message: 'Login successful' });
        }
    );
});

// Logout
app.post('/logout', (req, res) => {
    req.session.destroy();
    res.json({ message: 'Logged out' });
});

// Check session
app.get('/check-session', (req, res) => {
    if (req.session.admin) {
        res.json({ loggedIn: true });
    } else {
        res.json({ loggedIn: false });
    }
});

// ================
// COOPERATIVE ROUTES
// ================

// Get all cooperatives
app.get('/cooperatives', (req, res) => {
    db.query('SELECT * FROM cooperatives', (err, results) => {
        if (err) return res.status(500).json({ error: 'Failed to get cooperatives' });
        res.json(results);
    });
});

// Get one cooperative
app.get('/cooperatives/:id', (req, res) => {
    db.query('SELECT * FROM cooperatives WHERE id = ?', [req.params.id], (err, results) => {
        if (err) return res.status(500).json({ error: 'Failed to get cooperative' });
        res.json(results[0]);
    });
});

// Add new cooperative
app.post('/cooperatives', (req, res) => {
    const { name, region, contact_email, contact_phone } = req.body;
    db.query(
        'INSERT INTO cooperatives (name, region, contact_email, contact_phone) VALUES (?, ?, ?, ?)',
        [name, region, contact_email, contact_phone],
        (err, result) => {
            if (err) return res.status(500).json({ error: 'Failed to add cooperative' });
            res.json({ message: 'Cooperative added successfully', id: result.insertId });
        }
    );
});

// Update cooperative
app.put('/cooperatives/:id', (req, res) => {
    const { name, region, contact_email, contact_phone } = req.body;
    db.query(
        'UPDATE cooperatives SET name=?, region=?, contact_email=?, contact_phone=? WHERE id=?',
        [name, region, contact_email, contact_phone, req.params.id],
        (err) => {
            if (err) return res.status(500).json({ error: 'Failed to update cooperative' });
            res.json({ message: 'Cooperative updated successfully' });
        }
    );
});

// Delete cooperative
app.delete('/cooperatives/:id', (req, res) => {
    db.query('DELETE FROM cooperatives WHERE id = ?', [req.params.id], (err) => {
        if (err) return res.status(500).json({ error: 'Failed to delete cooperative' });
        res.json({ message: 'Cooperative deleted successfully' });
    });
});

// ================
// FARMER ROUTES
// ================

// Get all farmers
app.get('/farmers', (req, res) => {
    db.query(`
        SELECT farmers.*, cooperatives.name as cooperative_name 
        FROM farmers 
        LEFT JOIN cooperatives ON farmers.cooperative_id = cooperatives.id
    `, (err, results) => {
        if (err) return res.status(500).json({ error: 'Failed to get farmers' });
        res.json(results);
    });
});

// Get crops for a farmer — MUST be before /farmers/:id
app.get('/farmers/:id/crops', (req, res) => {
    db.query('SELECT * FROM farmer_crops WHERE farmer_id = ?', [req.params.id], (err, results) => {
        if (err) return res.status(500).json({ error: 'Failed to get crops' });
        res.json(results);
    });
});

// Get fields for a farmer — MUST be before /farmers/:id
app.get('/farmers/:id/fields', (req, res) => {
    db.query('SELECT * FROM farmer_fields WHERE farmer_id = ?', [req.params.id], (err, results) => {
        if (err) return res.status(500).json({ error: 'Failed to get fields' });
        res.json(results);
    });
});

// Add crop to a farmer — MUST be before /farmers/:id
app.post('/farmers/:id/crops', (req, res) => {
    const { crop_type, is_primary } = req.body;
    db.query(
        'INSERT INTO farmer_crops (farmer_id, crop_type, is_primary) VALUES (?, ?, ?)',
        [req.params.id, crop_type, is_primary || false],
        (err, result) => {
            if (err) return res.status(500).json({ error: 'Failed to add crop' });
            res.json({ message: 'Crop added', id: result.insertId });
        }
    );
});

// Add field to a farmer — MUST be before /farmers/:id
app.post('/farmers/:id/fields', (req, res) => {
    const { field_name, field_size, size_unit, ownership } = req.body;
    db.query(
        'INSERT INTO farmer_fields (farmer_id, field_name, field_size, size_unit, ownership) VALUES (?, ?, ?, ?, ?)',
        [req.params.id, field_name, field_size, size_unit, ownership],
        (err, result) => {
            if (err) return res.status(500).json({ error: 'Failed to add field' });
            res.json({ message: 'Field added', id: result.insertId });
        }
    );
});

// Get ONE farmer — MUST be after all /farmers/:id/anything routes
app.get('/farmers/:id', (req, res) => {
    db.query(`
        SELECT farmers.*, cooperatives.name as cooperative_name 
        FROM farmers 
        LEFT JOIN cooperatives ON farmers.cooperative_id = cooperatives.id
        WHERE farmers.id = ?
    `, [req.params.id], (err, results) => {
        if (err) return res.status(500).json({ error: 'Failed to get farmer' });
        res.json(results[0]);
    });
});

// Update farmer
app.put('/farmers/:id', (req, res) => {
    const { first_name, last_name, email, phone, region, status, crop_type, land_size, land_ownership, yield_per_hectare, annual_income, projected_annual_income } = req.body;
    db.query(
        'UPDATE farmers SET first_name=?, last_name=?, email=?, phone=?, region=?, status=?, crop_type=?, land_size=?, land_ownership=?, yield_per_hectare=?, annual_income=?, projected_annual_income=? WHERE id=?',
        [first_name, last_name, email, phone, region, status, crop_type, land_size, land_ownership, yield_per_hectare, annual_income, projected_annual_income, req.params.id],
        (err) => {
            if (err) return res.status(500).json({ error: 'Failed to update farmer' });
            res.json({ message: 'Farmer updated successfully' });
        }
    );
});

// Delete farmer
app.delete('/farmers/:id', (req, res) => {
    db.query('DELETE FROM farmers WHERE id = ?', [req.params.id], (err) => {
        if (err) return res.status(500).json({ error: 'Failed to delete farmer' });
        res.json({ message: 'Farmer deleted successfully' });
    });
});

// Add new farmer
app.post('/farmers', (req, res) => {
    const { cooperative_id, first_name, last_name, email, phone, region, status, crop_type, land_size, land_ownership, yield_per_hectare, annual_income, projected_annual_income } = req.body;
    db.query(
        'INSERT INTO farmers (cooperative_id, first_name, last_name, email, phone, region, status, crop_type, land_size, land_ownership, yield_per_hectare, annual_income, projected_annual_income) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [cooperative_id, first_name, last_name, email, phone, region, status, crop_type, land_size, land_ownership, yield_per_hectare, annual_income, projected_annual_income],
        (err, result) => {
            if (err) return res.status(500).json({ error: 'Failed to add farmer' });
            res.json({ message: 'Farmer added successfully', id: result.insertId });
        }
    );
});

// Delete crop
app.delete('/crops/:id', (req, res) => {
    db.query('DELETE FROM farmer_crops WHERE id = ?', [req.params.id], (err) => {
        if (err) return res.status(500).json({ error: 'Failed to delete crop' });
        res.json({ message: 'Crop deleted' });
    });
});

// Delete field
app.delete('/fields/:id', (req, res) => {
    db.query('DELETE FROM farmer_fields WHERE id = ?', [req.params.id], (err) => {
        if (err) return res.status(500).json({ error: 'Failed to delete field' });
        res.json({ message: 'Field deleted' });
    });
});

// ================
// ANALYTICS
// ================

// Get full analytics data
app.get('/analytics', (req, res) => {
    const queries = {
        farmersByStatus: 'SELECT status, COUNT(*) as count FROM farmers GROUP BY status',
        farmersByRegion: 'SELECT region, COUNT(*) as count FROM farmers GROUP BY region',
        farmersByOwnership: 'SELECT land_ownership, COUNT(*) as count FROM farmers GROUP BY land_ownership',
        cropBreakdown: 'SELECT crop_type, COUNT(*) as count FROM farmer_crops GROUP BY crop_type ORDER BY count DESC',
        incomeStats: 'SELECT AVG(annual_income) as avg_income, AVG(projected_annual_income) as avg_projected, MAX(annual_income) as max_income, MIN(annual_income) as min_income FROM farmers WHERE annual_income IS NOT NULL',
        yieldStats: 'SELECT AVG(yield_per_hectare) as avg_yield, MAX(yield_per_hectare) as max_yield FROM farmers WHERE yield_per_hectare IS NOT NULL',
        fieldStats: 'SELECT size_unit, SUM(field_size) as total_size, AVG(field_size) as avg_size, COUNT(*) as count FROM farmer_fields GROUP BY size_unit',
        topIncomeFarmers: 'SELECT first_name, last_name, annual_income, projected_annual_income, region FROM farmers WHERE annual_income IS NOT NULL ORDER BY annual_income DESC LIMIT 5',
    };

    const results = {};
    const keys = Object.keys(queries);
    let completed = 0;

    keys.forEach(key => {
        db.query(queries[key], (err, data) => {
            results[key] = err ? [] : data;
            completed++;
            if (completed === keys.length) res.json(results);
        });
    });
});

app.listen(3000, () => {
    console.log('Server running on port 3000');
});