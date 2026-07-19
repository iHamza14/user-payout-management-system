const express = require('express');
const bodyParser = require('body-parser');
const apiRoutes = require('./routes/api');
const { initDb, seedData } = require('./db/database');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(bodyParser.json());

// API Routes
app.use('/api', apiRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'OK' });
});

async function startServer() {
  try {
    // Initialize Database
    await initDb();
    await seedData();

    app.listen(PORT, () => {
      console.log(`Server is running on port \${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();
